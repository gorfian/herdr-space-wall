// Pure grid, cross-machine space merging, Focus-mode, cat-companion, self-healing, and WM helpers for space-wall (tested with node --test).

export const MAX_PER_ROW = 3;
export const DEFAULT_FONT_SIZE = 11;
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 16;
const TARGET_ASPECT = 1.15;

export const STATUS_RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

export const CAT_BREEDS = ["matcha", "marmalade", "mochi", "lilac", "tuxedo", "calico"];

const COLOR_TO_BREED = {
  ansi6: "matcha",
  "#1b8a7e": "matcha",
  ansi3: "marmalade",
  "#c8653a": "marmalade",
  ansi4: "mochi",
  "#3f74d9": "mochi",
  ansi5: "lilac",
  "#7461e0": "lilac",
  ansi2: "tuxedo",
  "#2f8f55": "tuxedo",
  ansi1: "calico",
  "#c24f84": "calico",
};

export const LOCAL_MACHINE_COLOR_LIGHT = "#1b8a7e";
export const LOCAL_MACHINE_COLOR_DARK = "#4fd1c5";
const REMOTE_MACHINE_COLORS_LIGHT = ["#7461e0", "#c8653a", "#3f74d9", "#c24f84", "#2f8f55"];
const REMOTE_MACHINE_COLORS_DARK = ["#a78bfa", "#f59e0b", "#60a5fa", "#f472b6", "#4ade80"];

/** Return true if a #rrggbb / #rrggbbaa color is perceptually dark. */
export function isDarkHex(hex) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6,8}$/i.test(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
}

export function machineLabel(machine) {
  return machine ? String(machine) : "local";
}

// Only display the two labels explicitly offered to the wall. Addresses include
// the peer prefix, so two machines can both have a terminal called t1.
export function wallLabels(terminals) {
  const labels = new Map();
  const clean = (value, limit) => typeof value === "string"
    ? [...value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim()].slice(0, limit).join("")
    : "";
  for (const t of terminals) {
    const name = clean(t.labels?.["space-wall.name"], 40);
    const info = clean(t.labels?.["space-wall.info"], 100);
    if (t.address && (name || info)) labels.set(t.address, { name, info });
  }
  return labels;
}

export function labelTab(item, labels) {
  const tag = labels.get(item.terminal);
  if (!tag) return item;
  const tabName = item.named ? item.tabName : tag.name || item.tabName;
  const detail = [...new Set([tag.name, item.tabName, tag.info, item.title])].filter((s) => s && s !== tabName);
  return { ...item, tabName, title: detail.join(" · ") };
}

export function machineColorHex(machine, dark = false) {
  if (!machine) return dark ? LOCAL_MACHINE_COLOR_DARK : LOCAL_MACHINE_COLOR_LIGHT;
  const s = String(machine);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  const palette = dark ? REMOTE_MACHINE_COLORS_DARK : REMOTE_MACHINE_COLORS_LIGHT;
  return palette[Math.abs(h) % palette.length];
}

export function normalizeSpaceName(name) {
  return String(name ?? "").trim().toLowerCase();
}

/** True when any two spaces share a normalized name (so the cross-machine Merge toggle has an effect). */
export function hasMergeableSpaces(spaceList) {
  const seen = new Set();
  for (const s of spaceList ?? []) {
    const norm = normalizeSpaceName(s?.name);
    if (!norm) continue;
    if (seen.has(norm)) return true;
    seen.add(norm);
  }
  return false;
}

export function clampFontSize(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_FONT_SIZE;
  return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, v));
}

export function normalizeDensity(raw) {
  if (raw === "2x2" || raw === "3x2" || raw === "focus" || raw === "auto") return raw;
  if (raw === 4) return "2x2";
  if (raw === 6) return "3x2";
  return "auto";
}

export function densityMaxTiles(density) {
  if (density === "2x2") return 4;
  if (density === "3x2") return 6;
  if (density === "focus") return 5;
  return null;
}

export function breedForColor(colorKeyOrHex, fallbackIdx = 0) {
  if (typeof colorKeyOrHex === "string") {
    const mapped = COLOR_TO_BREED[colorKeyOrHex.toLowerCase()];
    if (mapped) return mapped;
  }
  const idx = Math.abs(Math.trunc(Number(fallbackIdx) || 0)) % CAT_BREEDS.length;
  return CAT_BREEDS[idx];
}

export function catStateFor(status) {
  if (status === "working" || status === "blocked" || status === "done") return status;
  return "idle";
}

export function formatElapsed(sinceMs, nowMs = Date.now()) {
  if (typeof sinceMs !== "number" || !Number.isFinite(sinceMs) || sinceMs <= 0) return "";
  const sec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

// Splits n tiles into rows of at most `cols`, as even as possible, wider rows last
// (e.g. 3 cols: 2 -> [2], 3 -> [3], 4 -> [2, 2], 5 -> [2, 3], 6 -> [3, 3]).
export function rowSizes(n, cols = MAX_PER_ROW) {
  if (n <= 0) return [];
  const c = Math.max(1, Math.min(cols, n));
  const rows = Math.ceil(n / c);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i >= rows - extra ? 1 : 0));
}

// Picks 1..min(n, maxCols) columns whose cells come closest to TARGET_ASPECT for the window size.
export function columnsFor(n, size, maxCols = MAX_PER_ROW) {
  const most = Math.min(n, Math.max(1, maxCols));
  if (most <= 1 || !size?.width || !size?.height) return most;
  const aspect = size.width / size.height;
  if (n === 4 && most >= 2 && aspect >= 1.0 && aspect < 2.6) return 2;
  let best = most;
  let bestScore = Infinity;
  for (let cols = 1; cols <= most; cols++) {
    const sizes = rowSizes(n, cols);
    const rowHeight = size.height / sizes.length;
    const score =
      sizes.reduce((sum, count) => sum + count * Math.abs(Math.log(size.width / count / rowHeight / TARGET_ASPECT)), 0) / n;
    if (score < bestScore - 1e-9) {
      best = cols;
      bestScore = score;
    }
  }
  return best;
}

/**
 * List all live terminal entries belonging to a single space, ordered by tab order,
 * carrying tab metadata + live agent status + `since` timestamp + machine identity.
 */
export function terminalsForSpace(space, paneList, agentList) {
  if (!space) return [];
  const tabs = space.tabs ?? [];
  const panesByTab = new Map();
  for (const p of paneList ?? []) {
    if (!p?.terminal) continue;
    let arr = panesByTab.get(p.tab);
    if (!arr) {
      arr = [];
      panesByTab.set(p.tab, arr);
    }
    arr.push(p);
  }
  const agentByAddr = new Map((agentList ?? []).map((a) => [a.address, a]));
  const items = [];
  const seen = new Set();
  const machine = space.machine || null;
  for (const tab of tabs) {
    const tabPanes = panesByTab.get(tab.id) ?? [];
    for (const p of tabPanes) {
      if (seen.has(p.terminal)) continue;
      seen.add(p.terminal);
      const ag = agentByAddr.get(p.terminal);
      items.push({
        terminal: p.terminal,
        pane: p.pane,
        spaceId: space.id,
        machine,
        cwd: p.cwd || space.folder || null,
        tabId: tab.id,
        named: tab.named,
        tabName: tab.named ? tab.name : (p.program?.name || tab.name || String(tab.index)),
        tabIndex: tab.index,
        tabActive: Boolean(tab.active),
        focused: Boolean(p.focused),
        status: ag?.status ?? p.status ?? null,
        since: typeof ag?.since === "number" ? ag.since : null,
        isAgent: Boolean(ag || p.program?.agent || p.status),
        program: ag?.program ?? p.program ?? null,
        title: p.title || ag?.title || "",
      });
    }
  }
  for (const a of agentList ?? []) {
    if (a.space === space.id && a.address && !seen.has(a.address)) {
      seen.add(a.address);
      items.push({
        terminal: a.address,
        pane: a.pane ?? null,
        spaceId: space.id,
        machine,
        cwd: space.folder || null,
        tabId: a.tab ?? null,
        named: tabs.find((tab) => tab.id === a.tab)?.named,
        tabName: a.tab_name || a.program?.name || a.app || "Agent",
        tabIndex: a.tab_index ?? 99,
        tabActive: false,
        focused: Boolean(a.focused),
        status: a.status ?? null,
        since: typeof a.since === "number" ? a.since : null,
        isAgent: true,
        program: a.program ?? null,
        title: a.title || "",
      });
    }
  }
  return items;
}

/**
 * Group spaces for the wall.
 * - mergeByName === true: spaces sharing the same normalized name across machines combine into one tile
 *   (local space ordered first, then remote machines alphabetically).
 * - mergeByName === false: every space stays its own separate tile.
 */
export function groupSpacesForWall(spaceList, { mergeByName = true } = {}) {
  if (!mergeByName) {
    return (spaceList ?? []).map((s) => ({
      key: s.id,
      name: s.name || s.id,
      spaces: [s],
      spaceIds: [s.id],
      machines: [s.machine || null],
    }));
  }

  const byName = new Map();
  const order = [];
  for (const s of spaceList ?? []) {
    const norm = normalizeSpaceName(s?.name);
    const key = norm ? `name:${norm}` : s.id;
    let entry = byName.get(key);
    if (!entry) {
      entry = { key, name: s.name || s.id, spaces: [] };
      byName.set(key, entry);
      order.push(entry);
    }
    entry.spaces.push(s);
  }

  return order.map((entry) => {
    const sortedSpaces = [...entry.spaces].sort((a, b) => {
      const ma = a.machine || "";
      const mb = b.machine || "";
      if (!ma && mb) return -1;
      if (ma && !mb) return 1;
      return ma.localeCompare(mb);
    });
    const machines = [];
    for (const sp of sortedSpaces) {
      const m = sp.machine || null;
      if (!machines.includes(m)) machines.push(m);
    }
    return {
      key: entry.key,
      name: sortedSpaces[0]?.name || entry.name,
      spaces: sortedSpaces,
      spaceIds: sortedSpaces.map((s) => s.id),
      machines,
    };
  });
}

/** List all terminals across a merged space group, ordered by machine (local first) then tab order. */
export function terminalsForGroup(groupSpaces, paneList, agentList) {
  const items = [];
  const seen = new Set();
  for (const sp of groupSpaces ?? []) {
    for (const item of terminalsForSpace(sp, paneList, agentList)) {
      if (seen.has(item.terminal)) continue;
      seen.add(item.terminal);
      items.push(item);
    }
  }
  return items;
}

/** Group a tile's terminal items by machine (local first, then remote machines in sorted order). */
export function groupItemsByMachine(items, dark = false) {
  const map = new Map();
  for (const it of items ?? []) {
    const key = it.machine || "";
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    arr.push(it);
  }
  const result = [];
  if (map.has("")) {
    result.push({
      key: "",
      machine: null,
      label: "local",
      color: machineColorHex(null, dark),
      items: map.get(""),
    });
    map.delete("");
  }
  for (const key of [...map.keys()].sort()) {
    result.push({
      key,
      machine: key,
      label: key,
      color: machineColorHex(key, dark),
      items: map.get(key),
    });
  }
  return result;
}

/** Pick the single best lead terminal for a space or merged space group. */
export function leadTerminalForGroup(groupSpaces, paneList, agentList, activeSpaceId = null) {
  const items = terminalsForGroup(groupSpaces, paneList, agentList);
  if (!items.length) return null;
  const activeSpaceItems = activeSpaceId ? items.filter((i) => i.spaceId === activeSpaceId) : [];
  const activeTabItems = items.filter((i) => i.tabActive);
  return (
    activeSpaceItems.find((i) => i.focused && i.isAgent)?.terminal ??
    activeSpaceItems.find((i) => i.tabActive && i.isAgent)?.terminal ??
    activeTabItems.find((i) => i.focused && i.isAgent)?.terminal ??
    items.find((i) => i.status === "blocked")?.terminal ??
    activeTabItems.find((i) => i.isAgent)?.terminal ??
    items.find((i) => i.isAgent)?.terminal ??
    activeSpaceItems.find((i) => i.focused)?.terminal ??
    activeTabItems.find((i) => i.focused)?.terminal ??
    activeTabItems[0]?.terminal ??
    items[0]?.terminal ??
    null
  );
}

/** Single-space convenience wrapper. */
export function leadTerminalForSpace(space, paneList, agentList) {
  return leadTerminalForGroup(space ? [space] : [], paneList, agentList);
}

/** Highest urgency status across a group of spaces & their live terminals. */
export function groupUrgentStatus(groupSpaces, items, activeItem = null) {
  let best = null;
  let bestRank = 0;
  for (const it of items ?? []) {
    const r = STATUS_RANK[it.status] ?? 0;
    if (r > bestRank) {
      best = it.status;
      bestRank = r;
    }
  }
  for (const sp of groupSpaces ?? []) {
    const r = STATUS_RANK[sp?.status] ?? 0;
    if (r > bestRank) {
      best = sp.status;
      bestRank = r;
    }
  }
  return best ?? activeItem?.status ?? null;
}

/** Check whether a wall slot owns a given spaceId (supports both single and merged slots). */
export function slotOwnsSpace(slot, spaceId) {
  if (!slot || !spaceId) return false;
  if (Array.isArray(slot.spaceIds) && slot.spaceIds.length) return slot.spaceIds.includes(spaceId);
  return slot.spaceId === spaceId;
}

// The two agent views intentionally show multiple terminals in the same space.
// Give each terminal an independent maximize target, even after a tab change.
export function terminalSlot(spaceId, terminal) {
  return { key: `terminal:${terminal}`, spaceId, spaceIds: [spaceId], terminal };
}

/**
 * Self-heal active wall slots against the latest live spaces/panes/agents:
 * - Refreshes merged `spaceIds` if a same-name space opened on another machine.
 * - Replaces a slot's `terminal` if that terminal closed while other terminals remain in the group.
 * - Drops slots whose spaces/terminals are completely gone.
 */
export function reconcileSlots(slots, spaceList, paneList, agentList, { mergeByName = true, perTerminal = false } = {}) {
  if (perTerminal) {
    const byAddress = new Map();
    for (const space of spaceList) {
      for (const item of terminalsForSpace(space, paneList, agentList)) {
        byAddress.set(item.terminal, space.id);
      }
    }
    const live = [];
    for (const { terminal } of slots) {
      if (!byAddress.has(terminal)) continue;
      live.push(terminalSlot(byAddress.get(terminal), terminal));
      byAddress.delete(terminal);
    }
    return live;
  }
  const groups = groupSpacesForWall(spaceList, { mergeByName });
  const groupByKey = new Map(groups.map((g) => [g.key, g]));
  const result = [];
  const seenKeys = new Set();

  for (const slot of slots ?? []) {
    const slotKey = slot.key ?? slot.spaceId;
    const grp =
      groupByKey.get(slotKey) ??
      groups.find((g) => g.spaceIds.some((id) => slotOwnsSpace(slot, id)));
    if (!grp || seenKeys.has(grp.key)) continue;

    const items = terminalsForGroup(grp.spaces, paneList, agentList);
    if (!items.length) continue;

    const liveTerm = items.some((i) => i.terminal === slot.terminal)
      ? slot.terminal
      : leadTerminalForGroup(grp.spaces, paneList, agentList);
    if (!liveTerm) continue;

    seenKeys.add(grp.key);
    const nextSlot = { spaceId: grp.spaceIds[0], terminal: liveTerm };
    if (mergeByName || grp.spaceIds.length > 1) {
      nextSlot.key = grp.key;
      nextSlot.name = grp.name;
      nextSlot.spaceIds = grp.spaceIds;
    }
    result.push(nextSlot);
  }
  return result;
}

/**
 * Build default wall slots for the requested filter, optional maxTiles cap, and mergeByName mode.
 */
export function buildSpaceSlots(
  spaceList,
  paneList,
  agentList,
  { filter = "agents", maxTiles = null, activeSpaceId = null, mergeByName = false } = {},
) {
  const groups = groupSpacesForWall(spaceList, { mergeByName });
  const all = [];
  for (const g of groups) {
    const items = terminalsForGroup(g.spaces, paneList, agentList);
    if (!items.length) continue;
    const hasAgent = items.some((i) => i.isAgent);
    const terminal = leadTerminalForGroup(g.spaces, paneList, agentList, activeSpaceId);
    if (!terminal) continue;
    const urgent = groupUrgentStatus(g.spaces, items);
    const slot = {
      spaceId: g.spaceIds[0],
      terminal,
    };
    if (mergeByName || g.spaceIds.length > 1) {
      slot.key = g.key;
      slot.name = g.name;
      slot.spaceIds = g.spaceIds;
    }
    all.push({
      slot,
      key: g.key,
      hasAgent,
      rank: STATUS_RANK[urgent] ?? 0,
      active: Boolean(activeSpaceId && g.spaceIds.includes(activeSpaceId)),
    });
  }
  let chosen = filter === "agents" ? all.filter((s) => s.hasAgent) : all;
  if (!chosen.length) chosen = all;
  if (maxTiles && chosen.length > maxTiles) {
    const byPriority = [...chosen].sort((a, b) => Number(b.active) - Number(a.active) || b.rank - a.rank);
    const keepKeys = new Set(byPriority.slice(0, maxTiles).map((s) => s.key));
    chosen = chosen.filter((s) => keepKeys.has(s.key));
  }
  return chosen.map((c) => c.slot);
}

/** Back-compat helper returning just terminal addresses. */
export function pickSpaceTerminals(spaceList, paneList, agentList, opts = { filter: "all" }) {
  return buildSpaceSlots(spaceList, paneList, agentList, opts).map((s) => s.terminal);
}

/**
 * Swap or load a space (or merged space group object) into `slotIndex` (or append when `slotIndex === "add"`).
 */
export function applySpaceSwap(slots, slotIndex, targetOrId, targetTerminal = null) {
  const targetSlot =
    typeof targetOrId === "object" && targetOrId !== null
      ? { ...targetOrId }
      : { spaceId: targetOrId, terminal: targetTerminal };
  if (!targetSlot.spaceId || !targetSlot.terminal) return slots;

  const next = slots.map((s) => ({ ...s }));
  const targetKey = targetSlot.key ?? targetSlot.spaceId;
  const existingIdx = next.findIndex((s) => (s.key ?? s.spaceId) === targetKey || slotOwnsSpace(s, targetSlot.spaceId));

  if (slotIndex === "add") {
    if (existingIdx >= 0) return next;
    next.push(targetSlot);
    return next;
  }

  const idx = Number(slotIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= next.length) return next;
  if (existingIdx === idx) return next;

  if (existingIdx >= 0) {
    const tmp = next[idx];
    next[idx] = next[existingIdx];
    next[existingIdx] = tmp;
    return next;
  }

  next[idx] = targetSlot;
  return next;
}

/** Promote `slotIndex` into Hero slot #0 (swapping cleanly with current Hero). */
export function promoteToHero(slots, slotIndex) {
  const idx = Number(slotIndex);
  if (!Array.isArray(slots) || !Number.isInteger(idx) || idx <= 0 || idx >= slots.length) return slots;
  const next = slots.map((s) => ({ ...s }));
  const tmp = next[0];
  next[0] = next[idx];
  next[idx] = tmp;
  return next;
}

/** Move a tile earlier (`delta = -1`) or later (`delta = +1`) in the wall. */
export function moveSlot(slots, slotIndex, delta) {
  const idx = Number(slotIndex);
  const target = idx + Number(delta);
  if (!Array.isArray(slots) || !Number.isInteger(idx) || !Number.isInteger(target)) return slots;
  if (idx < 0 || idx >= slots.length || target < 0 || target >= slots.length || idx === target) return slots;
  const next = slots.map((s) => ({ ...s }));
  const tmp = next[idx];
  next[idx] = next[target];
  next[target] = tmp;
  return next;
}

/** Toggle maximized tile key inside Space Wall. */
export function toggleMaximizeKey(currentKey, targetKey) {
  if (!targetKey) return null;
  return currentKey === targetKey ? null : targetKey;
}

/** Extract user-dragged `size.weight` values from a Herdr layout tree by node id. */
export function extractNodeWeights(tree) {
  const weights = {};
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (typeof node.id === "string" && typeof node.size?.weight === "number" && Number.isFinite(node.size.weight) && node.size.weight > 0) {
      weights[node.id] = node.size.weight;
    }
    for (const child of node.children ?? []) walk(child);
  }
  walk(tree);
  return weights;
}

/** Measure max JSON object/array nesting depth (Herdr host arguments reject depth > 16). */
export function maxJsonDepth(value) {
  if (!value || typeof value !== "object") return 0;
  let deepest = 0;
  const vals = Array.isArray(value) ? value : Object.values(value);
  for (const v of vals) {
    const d = maxJsonDepth(v);
    if (d > deepest) deepest = d;
  }
  return 1 + deepest;
}

/** Cycle through an attention list (blocked/done agents), wrapping cleanly after `currentTerminal`. */
export function cycleAttention(list, currentTerminal) {
  if (!Array.isArray(list) || !list.length) return null;
  const idx = list.findIndex((a) => a?.address === currentTerminal);
  return list[(idx + 1) % list.length];
}

/** Switch which terminal/tab is displayed inside a single wall card without changing its space slot. */
export function switchCardTerminal(slots, slotIndex, newTerminal) {
  const idx = Number(slotIndex);
  if (!newTerminal || !Number.isInteger(idx) || idx < 0 || idx >= slots.length) return slots;
  if (slots[idx].terminal === newTerminal) return slots;
  return slots.map((s, i) => (i === idx ? { ...s, terminal: newTerminal } : s));
}

/** Remove one tile from the wall (always keeps at least 1 tile). */
export function removeSlot(slots, slotIndex) {
  const idx = Number(slotIndex);
  if (slots.length <= 1 || !Number.isInteger(idx) || idx < 0 || idx >= slots.length) return slots;
  return slots.filter((_, i) => i !== idx);
}

/**
 * Compute directional focus target across either a standard grid (`rows = [[t0, t1], [t2, t3]]`)
 * or Focus mode (`mode === "focus"`, `focus = { hero: t0, side: [t1, t2, ...] }`).
 */
export function wallNavTarget(direction, current, { mode = "grid", rows = [], focus = null } = {}) {
  if (!current) return null;
  if (mode === "focus" && focus) {
    const { hero, side = [] } = focus;
    if (current === hero) {
      if (direction === "right" || direction === "down") return side[0] ?? null;
      return null;
    }
    const si = side.indexOf(current);
    if (si < 0) return null;
    if (direction === "left") return hero ?? null;
    if (direction === "up") return si > 0 ? side[si - 1] : null;
    if (direction === "down") return si < side.length - 1 ? side[si + 1] : null;
    return null;
  }

  const r = rows.findIndex((row) => row.includes(current));
  if (r < 0) return null;
  const c = rows[r].indexOf(current);
  if (direction === "left") return rows[r][c - 1] ?? null;
  if (direction === "right") return rows[r][c + 1] ?? null;
  if (direction === "up" || direction === "down") {
    const next = rows[r + (direction === "up" ? -1 : 1)];
    if (!next?.length) return null;
    const center = (c + 0.5) / rows[r].length;
    return next[Math.min(next.length - 1, Math.floor(center * next.length))] ?? null;
  }
  return null;
}

/** Group spaces by machine label: local spaces ("This computer") first, then remote machines alphabetically. */
export function groupSpacesByMachine(spaceList) {
  const groups = new Map();
  for (const s of spaceList ?? []) {
    const key = s?.machine || "";
    let arr = groups.get(key);
    if (!arr) {
      arr = [];
      groups.set(key, arr);
    }
    arr.push(s);
  }
  const result = [];
  if (groups.has("")) {
    result.push({ key: "", label: "This computer", spaces: groups.get("") });
    groups.delete("");
  }
  for (const key of [...groups.keys()].sort()) {
    result.push({ key, label: key, spaces: groups.get(key) });
  }
  return result;
}

/**
 * Resolve a pending in-wall tab or space creation intent once the newly spawned terminal appears.
 * Returns:
 *   - { kind: "tab", slotIdx, spaceId, terminal } when a new terminal spawns in pending.spaceId
 *   - { kind: "space", slotTarget, space, terminal } when a new space spawns with a live terminal
 *   - null if expired or not yet spawned
 */
export function findSpawnedTerminal(pending, spaceList, paneList, agentList, now = Date.now(), ttlMs = 15000) {
  if (!pending || typeof pending !== "object") return null;
  if (typeof pending.at !== "number" || now - pending.at > ttlMs) return null;

  if (pending.kind === "space") {
    const beforeSpaces = new Set(Array.isArray(pending.beforeSpaces) ? pending.beforeSpaces : []);
    for (const sp of spaceList ?? []) {
      if (!sp?.id || beforeSpaces.has(sp.id)) continue;
      const items = terminalsForSpace(sp, paneList, agentList);
      if (items.length) {
        return {
          kind: "space",
          slotTarget: pending.slotTarget ?? "add",
          space: sp,
          terminal: items[0].terminal,
        };
      }
    }
    return null;
  }

  const targetSpace = (spaceList ?? []).find((s) => s.id === pending.spaceId);
  if (!targetSpace) return null;
  const before = new Set(Array.isArray(pending.before) ? pending.before : []);
  const items = terminalsForSpace(targetSpace, paneList, agentList);
  const spawned = items.find((it) => it.terminal && !before.has(it.terminal));
  if (!spawned) return null;
  return {
    kind: "tab",
    slotIdx: Number(pending.slotIdx),
    spaceId: targetSpace.id,
    terminal: spawned.terminal,
  };
}

/** Return true if any wall slot references a terminal that no longer exists in live spaces/panes/agents. */
export function hasDeadSlotTerminal(slots, spaceList, paneList, agentList) {
  if (!Array.isArray(slots) || !slots.length) return false;
  const live = new Set();
  for (const sp of spaceList ?? []) {
    for (const it of terminalsForSpace(sp, paneList, agentList)) {
      if (it.terminal) live.add(it.terminal);
    }
  }
  return slots.some((s) => s?.terminal && !live.has(s.terminal));
}
