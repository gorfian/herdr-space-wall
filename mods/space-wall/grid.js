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
  const seenTerms = new Set();

  for (const slot of slots ?? []) {
    if (slot?.empty && slot.key) {
      if (seenKeys.has(slot.key)) continue;
      seenKeys.add(slot.key);
      result.push({
        key: String(slot.key),
        name: slot.name || "New tile",
        empty: true,
        donorKey: slot.donorKey ?? null,
        spaceId: null,
        spaceIds: [],
        terminal: null,
      });
      continue;
    }
    if (slot?.perTerminal && slot.terminal) {
      if (seenTerms.has(slot.terminal)) continue;
      const grp = groups.find((g) => g.spaceIds.some((id) => slotOwnsSpace(slot, id)));
      const items = grp ? terminalsForGroup(grp.spaces, paneList, agentList) : [];
      const liveItem = items.find((i) => i.terminal === slot.terminal);
      if (!grp || !liveItem) continue;
      seenTerms.add(slot.terminal);
      result.push({
        key: `term:${slot.terminal}`,
        name: grp.name,
        spaceId: liveItem.spaceId ?? grp.spaceIds[0],
        spaceIds: grp.spaceIds,
        terminal: slot.terminal,
        perTerminal: true,
      });
      continue;
    }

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
    seenTerms.add(liveTerm);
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
  return slots.some((s) => !s?.empty && s?.terminal && !live.has(s.terminal));
}

// ============================================================================
// Arbitrary N-ary H/V Split Tree (split / move / merge / resize / 2D nav)
// ============================================================================

export const SPLIT_UNIT = 1000;
export const MAX_SPLIT_DEPTH = 3; // keeps Herdr layout.set JSON depth <= 15 (strictly < 16)
export const MAX_WALL_TILES = 12;

export function slotKeyOf(slot) {
  return slot?.key ?? slot?.spaceId ?? null;
}

export function cloneSplitTree(node) {
  if (!node || typeof node !== "object") return null;
  if (node.kind === "run") {
    return {
      kind: "run",
      id: String(node.id),
      dir: node.dir === "row" ? "row" : "column",
      weight: typeof node.weight === "number" && node.weight > 0 ? node.weight : SPLIT_UNIT,
      children: (node.children ?? []).map(cloneSplitTree).filter(Boolean),
    };
  }
  if (node.kind === "leaf") {
    return {
      kind: "leaf",
      id: String(node.id),
      slotKey: String(node.slotKey),
      weight: typeof node.weight === "number" && node.weight > 0 ? node.weight : SPLIT_UNIT,
    };
  }
  return null;
}

function collectSplitIds(node, out = new Set()) {
  if (!node) return out;
  if (node.id) out.add(String(node.id));
  if (node.kind === "run") {
    for (const ch of node.children ?? []) collectSplitIds(ch, out);
  }
  return out;
}

export function nextSplitId(tree, prefix = "n") {
  const used = collectSplitIds(tree);
  let i = 1;
  while (used.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

export function makeSplitRun(dir, children, weight = SPLIT_UNIT, id = "r1") {
  return {
    kind: "run",
    id: String(id),
    dir: dir === "row" ? "row" : "column",
    weight: typeof weight === "number" && weight > 0 ? weight : SPLIT_UNIT,
    children: children ?? [],
  };
}

export function makeSplitLeaf(slotKey, weight = SPLIT_UNIT, id = "l1") {
  return {
    kind: "leaf",
    id: String(id),
    slotKey: String(slotKey),
    weight: typeof weight === "number" && weight > 0 ? weight : SPLIT_UNIT,
  };
}

export function splitTreeDepth(node) {
  if (!node) return 0;
  if (node.kind !== "run") return 0;
  let maxChild = 0;
  for (const ch of node.children ?? []) {
    const d = splitTreeDepth(ch);
    if (d > maxChild) maxChild = d;
  }
  return 1 + maxChild;
}

export function listTreeLeaves(node, out = []) {
  if (!node) return out;
  if (node.kind === "leaf") {
    out.push(node);
    return out;
  }
  if (node.kind === "run") {
    for (const ch of node.children ?? []) listTreeLeaves(ch, out);
  }
  return out;
}

export function findSplitNode(node, id, parent = null) {
  if (!node) return null;
  if (node.id === id) return { node, parent, index: parent ? parent.children.indexOf(node) : -1 };
  if (node.kind === "run") {
    for (const ch of node.children ?? []) {
      const hit = findSplitNode(ch, id, node);
      if (hit) return hit;
    }
  }
  return null;
}

export function findLeafBySlotKey(node, slotKey) {
  if (!node) return null;
  if (node.kind === "leaf") return node.slotKey === slotKey ? node : null;
  if (node.kind === "run") {
    for (const ch of node.children ?? []) {
      const hit = findLeafBySlotKey(ch, slotKey);
      if (hit) return hit;
    }
  }
  return null;
}

function normalizeRunWeights(run) {
  const n = run.children.length;
  if (!n) return;
  const total = run.children.reduce((acc, ch) => acc + (ch.weight > 0 ? ch.weight : 0), 0);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    let v = total <= 0 ? Math.round(SPLIT_UNIT / n) : Math.round((run.children[i].weight / total) * SPLIT_UNIT);
    if (i === n - 1) v = SPLIT_UNIT - acc;
    run.children[i].weight = Math.max(1, v);
    acc += run.children[i].weight;
  }
}

export function normalizeSplitTree(node) {
  if (!node) return null;
  if (node.kind !== "run") return node;
  normalizeRunWeights(node);
  for (const ch of node.children) normalizeSplitTree(ch);
  return node;
}

/**
 * Collapse empty runs, unwrap 1-child runs (preserving weight), and flatten
 * nested same-direction runs (scaling child weights proportionally into the
 * parent run's share so nothing jumps visually and nesting stays shallow).
 */
export function collapseSplitTree(node) {
  if (!node) return null;
  if (node.kind === "leaf") return node;
  const collapsed = [];
  for (const ch of node.children ?? []) {
    const c = collapseSplitTree(ch);
    if (!c) continue;
    if (c.kind === "run" && c.dir === node.dir) {
      const innerTotal = c.children.reduce((acc, g) => acc + (g.weight > 0 ? g.weight : 1), 0) || 1;
      for (const g of c.children) {
        const share = ((g.weight > 0 ? g.weight : 1) / innerTotal) * (c.weight > 0 ? c.weight : SPLIT_UNIT);
        collapsed.push({ ...g, weight: Math.max(1, share) });
      }
    } else {
      collapsed.push(c);
    }
  }
  if (collapsed.length === 0) return null;
  if (collapsed.length === 1) {
    return { ...collapsed[0], weight: node.weight };
  }
  return { ...node, children: collapsed };
}

/** Build the canonical H/V split tree for a preset (`auto`, `2x2`, `3x2`, `focus`). */
export function buildSplitTreeFromSlots(slots, { density = "auto", size = null } = {}) {
  if (!Array.isArray(slots) || !slots.length) return null;
  const leaves = slots.map((s, i) => makeSplitLeaf(slotKeyOf(s), SPLIT_UNIT, `l${i + 1}`));
  if (leaves.length === 1) return leaves[0];

  if (density === "focus") {
    const hero = { ...leaves[0], weight: 623 };
    const sideLeaves = leaves.slice(1).map((l) => ({ ...l, weight: Math.round(SPLIT_UNIT / (leaves.length - 1)) }));
    const right =
      sideLeaves.length === 1
        ? { ...sideLeaves[0], weight: 377 }
        : makeSplitRun("column", sideLeaves, 377, "r2");
    return normalizeSplitTree(collapseSplitTree(makeSplitRun("row", [hero, right], SPLIT_UNIT, "r1")));
  }

  const maxCols = density === "2x2" ? 2 : 3;
  const cols = columnsFor(leaves.length, size, maxCols);
  const sizes = rowSizes(leaves.length, cols);
  let cursor = 0;
  let runSeq = 2;
  const rows = sizes.map((count) => {
    const slice = leaves.slice(cursor, (cursor += count));
    if (slice.length === 1) return { ...slice[0], weight: SPLIT_UNIT };
    return makeSplitRun("row", slice, SPLIT_UNIT, `r${runSeq++}`);
  });
  const root = rows.length === 1 ? rows[0] : makeSplitRun("column", rows, SPLIT_UNIT, "r1");
  return normalizeSplitTree(collapseSplitTree(root));
}

function attachInPlace(root, nodeObj, targetLeafId, side) {
  const wantDir = side === "left" || side === "right" ? "row" : "column";
  const before = side === "left" || side === "top";
  if (!root) return nodeObj;

  const hit = targetLeafId ? findSplitNode(root, targetLeafId) : null;
  if (!hit) {
    if (root.kind === "run" && root.dir === wantDir) {
      const avg = Math.max(1, Math.round(SPLIT_UNIT / (root.children.length + 1)));
      const child = { ...nodeObj, weight: avg };
      if (before) root.children.unshift(child);
      else root.children.push(child);
      return root;
    }
    const runId = nextSplitId(root, "r");
    const a = { ...nodeObj, weight: 500 };
    const b = { ...root, weight: 500 };
    return makeSplitRun(wantDir, before ? [a, b] : [b, a], SPLIT_UNIT, runId);
  }

  const { node: target, parent, index } = hit;
  if (parent && parent.dir === wantDir) {
    // Split target's own share cleanly in half so unrelated siblings keep their exact sizes
    const orig = target.weight > 0 ? target.weight : Math.round(SPLIT_UNIT / parent.children.length);
    const half = Math.max(1, Math.round(orig / 2));
    target.weight = Math.max(1, orig - half);
    const inserted = { ...nodeObj, weight: half };
    parent.children.splice(before ? index : index + 1, 0, inserted);
    return root;
  }

  const runId = nextSplitId(root, "r");
  const inserted = { ...nodeObj, weight: 500 };
  const existing = { ...target, weight: 500 };
  const wrapped = makeSplitRun(wantDir, before ? [inserted, existing] : [existing, inserted], target.weight, runId);
  if (!parent) return wrapped;
  parent.children[index] = wrapped;
  return root;
}

/** Insert a new tile leaf onto `left` | `right` | `top` | `bottom` of `targetLeafId`. */
export function insertLeafInTree(tree, targetLeafId, side, newSlotKey) {
  if (!["left", "right", "top", "bottom"].includes(side)) return { ok: false, reason: "side" };
  if (listTreeLeaves(tree).length >= MAX_WALL_TILES) return { ok: false, reason: "limit" };
  const copy = cloneSplitTree(tree);
  const leafId = nextSplitId(copy, "l");
  const leaf = makeSplitLeaf(newSlotKey, SPLIT_UNIT, leafId);
  const attached = attachInPlace(copy, leaf, targetLeafId, side);
  const next = normalizeSplitTree(collapseSplitTree(attached));
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) {
    return { ok: false, reason: "depth" };
  }
  return { ok: true, tree: next, leafId };
}

/** Move `fromLeafId` onto `left` | `right` | `top` | `bottom` of `targetLeafId` (collapsing its old slot). */
export function moveLeafInTree(tree, fromLeafId, targetLeafId, side) {
  if (!["left", "right", "top", "bottom"].includes(side)) return { ok: false, reason: "side" };
  if (!fromLeafId || !targetLeafId || fromLeafId === targetLeafId) return { ok: false, reason: "noop" };
  const copy = cloneSplitTree(tree);
  const srcHit = findSplitNode(copy, fromLeafId);
  const dstHit = findSplitNode(copy, targetLeafId);
  if (!srcHit || srcHit.node.kind !== "leaf" || !dstHit || dstHit.node.kind !== "leaf") {
    return { ok: false, reason: "missing" };
  }
  const movedLeaf = srcHit.node;
  let detached;
  if (!srcHit.parent) {
    return { ok: false, reason: "single" };
  }
  srcHit.parent.children.splice(srcHit.index, 1);
  detached = collapseSplitTree(copy);
  const attached = attachInPlace(detached, movedLeaf, targetLeafId, side);
  const next = normalizeSplitTree(collapseSplitTree(attached));
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) {
    return { ok: false, reason: "depth" };
  }
  return { ok: true, tree: next };
}

export function makeEmptySlot(slots = [], { donorKey = null } = {}) {
  const used = new Set((slots ?? []).map((s) => slotKeyOf(s)));
  let i = 1;
  while (used.has(`empty:e${i}`)) i++;
  return {
    key: `empty:e${i}`,
    name: "New tile",
    empty: true,
    donorKey: donorKey ?? null,
    spaceId: null,
    spaceIds: [],
    terminal: null,
  };
}

/**
 * Remove `leafId` and collapse its parent run so neighboring tiles seamlessly expand (merge).
 * Returns the removed child's weight directly to `donorKey` (if a sibling) or an adjacent sibling
 * so unrelated siblings in 3+ child runs keep their exact original proportions.
 */
export function removeLeafInTree(tree, leafId, { donorKey = null } = {}) {
  const leaves = listTreeLeaves(tree);
  if (leaves.length <= 1) return { ok: false, reason: "last" };
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, leafId);
  if (!hit || hit.node.kind !== "leaf" || !hit.parent) return { ok: false, reason: "missing" };
  const parent = hit.parent;
  const removedWeight = hit.node.weight > 0 ? hit.node.weight : 0;
  let recipient = null;
  if (donorKey) {
    recipient = parent.children.find((ch, i) => i !== hit.index && ch.kind === "leaf" && ch.slotKey === donorKey) ?? null;
  }
  if (!recipient) {
    recipient = parent.children[hit.index - 1] ?? parent.children[hit.index + 1] ?? null;
  }
  if (recipient && removedWeight > 0) {
    recipient.weight = (recipient.weight > 0 ? recipient.weight : 0) + removedWeight;
  }
  parent.children.splice(hit.index, 1);
  const next = normalizeSplitTree(collapseSplitTree(copy));
  return { ok: true, tree: next };
}

/** Insert a new leaf directly at a seam between `children[index]` and `children[index + 1]` in `runId`. */
export function insertLeafAtSeam(tree, runId, index, newSlotKey) {
  if (listTreeLeaves(tree).length >= MAX_WALL_TILES) return { ok: false, reason: "limit" };
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, runId);
  if (!hit || hit.node.kind !== "run") return { ok: false, reason: "missing" };
  const run = hit.node;
  if (!Number.isInteger(index) || index < 0 || index + 1 >= run.children.length) {
    return { ok: false, reason: "index" };
  }
  const a = run.children[index];
  const b = run.children[index + 1];
  const pairWeight = (a.weight > 0 ? a.weight : 1) + (b.weight > 0 ? b.weight : 1);
  // Carve a fair 1/3 share from the adjacent pair (leaving any 3rd sibling untouched!)
  const takeA = Math.max(1, Math.round(a.weight / 3));
  const takeB = Math.max(1, Math.round(b.weight / 3));
  a.weight = Math.max(1, a.weight - takeA);
  b.weight = Math.max(1, b.weight - takeB);
  const insertedWeight = Math.max(1, pairWeight - a.weight - b.weight);
  const leafId = nextSplitId(copy, "l");
  const leaf = makeSplitLeaf(newSlotKey, insertedWeight, leafId);
  run.children.splice(index + 1, 0, leaf);
  const next = normalizeSplitTree(collapseSplitTree(copy));
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
  return { ok: true, tree: next, leafId };
}

/** Append a new leaf onto the outer edge (`right` or `bottom`) of the entire wall tree. */
export function insertLeafAtOuterEdge(tree, side, newSlotKey) {
  if (side !== "right" && side !== "bottom" && side !== "left" && side !== "top") {
    return { ok: false, reason: "side" };
  }
  if (listTreeLeaves(tree).length >= MAX_WALL_TILES) return { ok: false, reason: "limit" };
  const copy = cloneSplitTree(tree);
  const leafId = nextSplitId(copy, "l");
  const wantDir = side === "left" || side === "right" ? "row" : "column";
  const before = side === "left" || side === "top";
  let next;
  if (!copy) {
    next = makeSplitLeaf(newSlotKey, SPLIT_UNIT, leafId);
  } else if (copy.kind === "run" && copy.dir === wantDir) {
    const share = Math.max(1, Math.round(SPLIT_UNIT / (copy.children.length + 1)));
    const leaf = makeSplitLeaf(newSlotKey, share, leafId);
    if (before) copy.children.unshift(leaf);
    else copy.children.push(leaf);
    next = normalizeSplitTree(collapseSplitTree(copy));
  } else {
    const runId = nextSplitId(copy, "r");
    const leaf = makeSplitLeaf(newSlotKey, 350, leafId);
    const existing = { ...copy, weight: 650 };
    next = normalizeSplitTree(collapseSplitTree(makeSplitRun(wantDir, before ? [leaf, existing] : [existing, leaf], SPLIT_UNIT, runId)));
  }
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
  return { ok: true, tree: next, leafId };
}

/** Swap adjacent siblings `children[index]` and `children[index + 1]` inside `runId`. */
export function swapRunSiblings(tree, runId, index) {
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, runId);
  if (!hit || hit.node.kind !== "run") return { ok: false, reason: "missing" };
  const run = hit.node;
  if (!Number.isInteger(index) || index < 0 || index + 1 >= run.children.length) {
    return { ok: false, reason: "index" };
  }
  const tmp = run.children[index];
  run.children[index] = run.children[index + 1];
  run.children[index + 1] = tmp;
  return { ok: true, tree: normalizeSplitTree(copy) };
}

/**
 * Merge across a seam between `children[index]` ("a") and `children[index + 1]` ("b").
 * Keeps `keepSide` ("a" or "b") with its entire internal sub-tree intact, removes the other branch,
 * and hands the removed branch's exact weight straight to the survivor (sibling C stays untouched).
 */
export function mergeSeamBranch(tree, runId, index, keepSide = "a") {
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, runId);
  if (!hit || hit.node.kind !== "run") return { ok: false, reason: "missing" };
  const run = hit.node;
  if (!Number.isInteger(index) || index < 0 || index + 1 >= run.children.length) {
    return { ok: false, reason: "index" };
  }
  const dropIdx = keepSide === "b" ? index : index + 1;
  const keepIdx = keepSide === "b" ? index + 1 : index;
  const dropped = run.children[dropIdx];
  const kept = run.children[keepIdx];
  const removedSlotKeys = listTreeLeaves(dropped).map((l) => l.slotKey);
  kept.weight = (kept.weight > 0 ? kept.weight : 0) + (dropped.weight > 0 ? dropped.weight : 0);
  run.children.splice(dropIdx, 1);
  const next = normalizeSplitTree(collapseSplitTree(copy));
  return { ok: true, tree: next, removedSlotKeys };
}

/** Replace a leaf's `slotKey` in place (used when filling an empty placeholder tile). */
export function replaceLeafSlotKey(tree, leafId, nextSlotKey) {
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, leafId);
  if (!hit || hit.node.kind !== "leaf") return { ok: false, reason: "missing" };
  hit.node.slotKey = String(nextSlotKey);
  return { ok: true, tree: copy };
}

/** Resize adjacent siblings `children[index]` and `children[index + 1]` inside `runId`. */
export function resizeTreePair(tree, runId, index, deltaUnits, minRatio = 0.14) {
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, runId);
  if (!hit || hit.node.kind !== "run") return { ok: false, reason: "missing" };
  const run = hit.node;
  if (!Number.isInteger(index) || index < 0 || index + 1 >= run.children.length) {
    return { ok: false, reason: "index" };
  }
  const a = run.children[index];
  const b = run.children[index + 1];
  const pairTotal = a.weight + b.weight;
  const floor = Math.max(1, Math.round(pairTotal * minRatio));
  const clamped = Math.max(floor - a.weight, Math.min(b.weight - floor, Math.round(deltaUnits)));
  if (clamped === 0) return { ok: false, reason: "clamped" };
  a.weight += clamped;
  b.weight -= clamped;
  return { ok: true, tree: normalizeSplitTree(copy) };
}

/** Reset every run's children back to equal weights while keeping the custom split topology intact. */
export function equalizeSplitTree(tree) {
  const copy = cloneSplitTree(tree);
  const walk = (n) => {
    if (!n) return;
    n.weight = SPLIT_UNIT;
    if (n.kind === "run") {
      for (const ch of n.children) walk(ch);
    }
  };
  walk(copy);
  return normalizeSplitTree(copy);
}

/** Sync live Herdr dragged weights (`extractNodeWeights(layout())`) back into the split tree. */
export function syncTreeWeights(tree, nodeWeights, idPrefix = "space-wall") {
  if (!tree || !nodeWeights || typeof nodeWeights !== "object") return tree;
  const copy = cloneSplitTree(tree);
  const walk = (n) => {
    if (!n) return;
    const key = n.kind === "run" ? `${idPrefix}-run-${n.id}` : `${idPrefix}-leaf-${n.id}`;
    const w = nodeWeights[key];
    if (typeof w === "number" && Number.isFinite(w) && w > 0) {
      n.weight = w * SPLIT_UNIT;
    }
    if (n.kind === "run") {
      for (const ch of n.children) walk(ch);
    }
  };
  walk(copy);
  return normalizeSplitTree(copy);
}

/** Reconcile a split tree against the latest reconciled `slots` list, preserving custom topology. */
export function reconcileSplitTree(tree, slots, { density = "auto", size = null } = {}) {
  if (!Array.isArray(slots) || !slots.length) return null;
  if (!tree) return buildSplitTreeFromSlots(slots, { density, size });

  const validKeys = new Set(slots.map(slotKeyOf));
  const seenKeys = new Set();

  const prune = (n) => {
    if (!n) return null;
    if (n.kind === "leaf") {
      if (!validKeys.has(n.slotKey) || seenKeys.has(n.slotKey)) return null;
      seenKeys.add(n.slotKey);
      return { ...n };
    }
    if (n.kind === "run") {
      const kept = (n.children ?? []).map(prune).filter(Boolean);
      if (!kept.length) return null;
      return { ...n, children: kept };
    }
    return null;
  };

  let next = collapseSplitTree(prune(cloneSplitTree(tree)));
  for (const slot of slots) {
    const k = slotKeyOf(slot);
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    if (!next) {
      next = makeSplitLeaf(k, SPLIT_UNIT, "l1");
    } else {
      const leaves = listTreeLeaves(next);
      const anchor = leaves[leaves.length - 1]?.id ?? null;
      const inserted = insertLeafInTree(next, anchor, "right", k);
      next = inserted.ok ? inserted.tree : next;
    }
  }
  return next ? normalizeSplitTree(next) : buildSplitTreeFromSlots(slots, { density, size });
}

/**
 * Compute exact 2D bounding rectangles for all leaves and internal splitters
 * in an arbitrary nested H/V split tree.
 */
export function computeTreeRects(tree, x = 0, y = 0, w = 1, h = 1) {
  const leaves = [];
  const splitters = [];
  const walk = (n, rx, ry, rw, rh) => {
    if (!n) return;
    if (n.kind === "leaf") {
      leaves.push({ id: n.id, slotKey: n.slotKey, x: rx, y: ry, w: rw, h: rh, weight: n.weight });
      return;
    }
    const ch = n.children ?? [];
    if (!ch.length) return;
    const total = ch.reduce((acc, c) => acc + (c.weight > 0 ? c.weight : 1), 0) || 1;
    let offset = 0;
    for (let i = 0; i < ch.length; i++) {
      const cw = ch[i].weight > 0 ? ch[i].weight : 1;
      const frac = cw / total;
      if (n.dir === "row") {
        const segW = i === ch.length - 1 ? rw - offset : rw * frac;
        walk(ch[i], rx + offset, ry, segW, rh);
        if (i < ch.length - 1) {
          splitters.push({
            runId: n.id,
            dir: "row",
            index: i,
            x: rx + offset + segW,
            y: ry,
            w: 0,
            h: rh,
            aWeight: cw,
            bWeight: ch[i + 1].weight > 0 ? ch[i + 1].weight : 1,
            totalWeight: total,
          });
        }
        offset += segW;
      } else {
        const segH = i === ch.length - 1 ? rh - offset : rh * frac;
        walk(ch[i], rx, ry + offset, rw, segH);
        if (i < ch.length - 1) {
          splitters.push({
            runId: n.id,
            dir: "column",
            index: i,
            x: rx,
            y: ry + offset + segH,
            w: rw,
            h: 0,
            aWeight: cw,
            bWeight: ch[i + 1].weight > 0 ? ch[i + 1].weight : 1,
            totalWeight: total,
          });
        }
        offset += segH;
      }
    }
  };
  walk(tree, x, y, w, h);
  return { leaves, splitters };
}

/**
 * Choose which existing internal seams can host the outer-right ("add column")
 * and outer-bottom ("add row") `+` buttons so we reclaim outer margin space
 * whenever a matching directional gutter reaches that window edge.
 *
 * - `rightHost`: a horizontal (`dir === "column"`) splitter whose right end
 *   touches the wall's right edge (`x + w >= 999`), closest to vertical center.
 * - `bottomHost`: a vertical (`dir === "row"`) splitter whose bottom end
 *   touches the wall's bottom edge (`y + h >= 999`), closest to horizontal center.
 */
export function pickOuterPlusHostSeams(tree) {
  if (!tree || tree.kind !== "run") {
    return { rightHost: null, bottomHost: null };
  }
  const { splitters } = computeTreeRects(tree, 0, 0, SPLIT_UNIT, SPLIT_UNIT);
  const edgeEps = 1.5;
  const center = SPLIT_UNIT / 2;

  let rightHost = null;
  let bestRightDist = Infinity;
  let bottomHost = null;
  let bestBottomDist = Infinity;

  for (const s of splitters) {
    if (s.dir === "column" && s.x + s.w >= SPLIT_UNIT - edgeEps) {
      const dist = Math.abs(s.y - center);
      if (dist < bestRightDist - 0.01) {
        bestRightDist = dist;
        rightHost = { runId: s.runId, index: s.index };
      }
    } else if (s.dir === "row" && s.y + s.h >= SPLIT_UNIT - edgeEps) {
      const dist = Math.abs(s.x - center);
      if (dist < bestBottomDist - 0.01) {
        bestBottomDist = dist;
        bottomHost = { runId: s.runId, index: s.index };
      }
    }
  }
  return { rightHost, bottomHost };
}

/**
 * Hit-test window coordinates `(px, py)` against a split tree mapped into `bounds`
 * (`{ x, y, w, h }`) for direct tile-header drag-and-drop swap / edge docking.
 *
 * Returns `{ leafId, slotKey, zone }` where `zone` is `"swap"` (center 56%×56%)
 * or `"left"` | `"right"` | `"top"` | `"bottom"` (outer 22% edge strips), or `null`
 * if outside the wall or over `fromLeafId`.
 */
export function hitTestTileDrop(tree, px, py, bounds, fromLeafId = null) {
  if (!tree || !bounds || bounds.w <= 0 || bounds.h <= 0) return null;
  if (px < bounds.x || px > bounds.x + bounds.w || py < bounds.y || py > bounds.y + bounds.h) {
    return null;
  }
  const { leaves } = computeTreeRects(tree, bounds.x, bounds.y, bounds.w, bounds.h);
  const hit = leaves.find((l) => px >= l.x && px <= l.x + l.w && py >= l.y && py <= l.y + l.h);
  if (!hit || (fromLeafId && hit.id === fromLeafId)) return null;
  const rx = hit.w > 0 ? (px - hit.x) / hit.w : 0.5;
  const ry = hit.h > 0 ? (py - hit.y) / hit.h : 0.5;
  const edge = 0.22;
  const dLeft = rx;
  const dRight = 1 - rx;
  const dTop = ry;
  const dBottom = 1 - ry;
  const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
  let zone = "swap";
  if (minEdge < edge) {
    if (minEdge === dLeft) zone = "left";
    else if (minEdge === dRight) zone = "right";
    else if (minEdge === dTop) zone = "top";
    else zone = "bottom";
  }
  return { leafId: hit.id, slotKey: hit.slotKey, zone };
}

/** Produce a compact human-readable topology badge for any split tree (e.g. "2×2", "2×2 | 1×1"). */
export function describeTreeTopology(tree) {
  if (!tree) return "Empty";
  if (tree.kind === "leaf") return "1×1";
  const count = listTreeLeaves(tree).length;
  if (tree.dir === "column") {
    const allLeaves = tree.children.every((c) => c.kind === "leaf");
    if (allLeaves) return `1×${tree.children.length}`;
    const rowLens = tree.children.map((c) => (c.kind === "leaf" ? 1 : c.dir === "row" && c.children.every((g) => g.kind === "leaf") ? c.children.length : null));
    if (rowLens.every((n) => n !== null)) {
      if (rowLens.every((n) => n === rowLens[0])) return `${rowLens[0]}×${rowLens.length}`;
      return rowLens.join(" / ");
    }
  } else if (tree.dir === "row") {
    const allLeaves = tree.children.every((c) => c.kind === "leaf");
    if (allLeaves) return `${tree.children.length} cols`;
    const parts = tree.children.map((c) => {
      if (c.kind === "leaf") return "1×1";
      if (c.dir === "column" && c.children.every((g) => g.kind === "leaf")) return `1×${c.children.length}`;
      return describeTreeTopology(c);
    });
    if (parts.length <= 3) return parts.join(" | ");
  }
  return `${count} tiles`;
}

/** Built-in asymmetric starter templates for the Presets popup. */
export const WALL_TEMPLATES = [
  { id: "2x2-right", name: "2×2 | 1×1", subtitle: "Four-tile grid + tall right column", count: 5 },
  { id: "left-2x2", name: "1×1 | 2×2", subtitle: "Tall left hero + four-tile grid", count: 5 },
  { id: "top-3", name: "Hero / 3", subtitle: "Wide top pane over 3 columns", count: 4 },
  { id: "cols-3", name: "3 Columns", subtitle: "Three tall side-by-side panes", count: 3 },
];

/** Build a clean split tree and slot list for a built-in template, padding with empty placeholders if needed. */
export function buildTemplateWall(templateId, slots = []) {
  const baseSlots = (slots ?? []).filter((s) => !s?.empty).map((s) => ({ ...s }));
  const ensureCount = (n) => {
    const out = baseSlots.slice(0, n);
    while (out.length < n) out.push(makeEmptySlot(out));
    return out;
  };
  let finalSlots;
  let tree;
  if (templateId === "2x2-right") {
    finalSlots = ensureCount(5);
    const k = finalSlots.map(slotKeyOf);
    tree = makeSplitRun(
      "row",
      [
        makeSplitRun(
          "column",
          [
            makeSplitRun("row", [makeSplitLeaf(k[0], 500, "l1"), makeSplitLeaf(k[1], 500, "l2")], 500, "r3"),
            makeSplitRun("row", [makeSplitLeaf(k[2], 500, "l3"), makeSplitLeaf(k[3], 500, "l4")], 500, "r4"),
          ],
          660,
          "r2",
        ),
        makeSplitLeaf(k[4], 340, "l5"),
      ],
      SPLIT_UNIT,
      "r1",
    );
  } else if (templateId === "left-2x2") {
    finalSlots = ensureCount(5);
    const k = finalSlots.map(slotKeyOf);
    tree = makeSplitRun(
      "row",
      [
        makeSplitLeaf(k[0], 380, "l1"),
        makeSplitRun(
          "column",
          [
            makeSplitRun("row", [makeSplitLeaf(k[1], 500, "l2"), makeSplitLeaf(k[2], 500, "l3")], 500, "r3"),
            makeSplitRun("row", [makeSplitLeaf(k[3], 500, "l4"), makeSplitLeaf(k[4], 500, "l5")], 500, "r4"),
          ],
          620,
          "r2",
        ),
      ],
      SPLIT_UNIT,
      "r1",
    );
  } else if (templateId === "top-3") {
    finalSlots = ensureCount(4);
    const k = finalSlots.map(slotKeyOf);
    tree = makeSplitRun(
      "column",
      [
        makeSplitLeaf(k[0], 520, "l1"),
        makeSplitRun(
          "row",
          [makeSplitLeaf(k[1], 334, "l2"), makeSplitLeaf(k[2], 333, "l3"), makeSplitLeaf(k[3], 333, "l4")],
          480,
          "r2",
        ),
      ],
      SPLIT_UNIT,
      "r1",
    );
  } else if (templateId === "cols-3") {
    finalSlots = ensureCount(3);
    const k = finalSlots.map(slotKeyOf);
    tree = makeSplitRun(
      "row",
      [makeSplitLeaf(k[0], 334, "l1"), makeSplitLeaf(k[1], 333, "l2"), makeSplitLeaf(k[2], 333, "l3")],
      SPLIT_UNIT,
      "r1",
    );
  } else {
    return null;
  }
  return { slots: finalSlots, splitTree: normalizeSplitTree(collapseSplitTree(tree)) };
}

/** Create a JSON-serializable snapshot of the current wall layout and slot bindings. */
export function createWallSnapshot(name, slots, splitTree, existing = []) {
  const cleanTree = normalizeSplitTree(cloneSplitTree(splitTree));
  if (!cleanTree) return null;
  const usedIds = new Set((existing ?? []).map((s) => s?.id));
  let seq = 1;
  while (usedIds.has(`snap-${seq}`)) seq++;
  const topology = describeTreeTopology(cleanTree);
  const cleanName = String(name ?? "").trim().slice(0, 32) || topology;
  const leafKeys = listTreeLeaves(cleanTree).map((l) => l.slotKey);
  const slotByKey = new Map((slots ?? []).map((s) => [slotKeyOf(s), s]));
  const slotNames = leafKeys
    .map((k) => {
      const s = slotByKey.get(k);
      if (!s || s.empty) return null;
      return s.name || s.spaceId || null;
    })
    .filter(Boolean);
  return {
    id: `snap-${seq}`,
    name: cleanName,
    topology,
    tileCount: leafKeys.length,
    slotNames,
    tree: cleanTree,
    savedAt: Date.now(),
  };
}

/**
 * Restore a saved snapshot onto the currently live spaces/terminals:
 * - Matches each leaf's saved slotKey to its live space/terminal when open.
 * - Falls back to remaining open spaces (preferring current wall spaces, then off-wall spaces).
 * - Fills any leftover leaves with inline empty placeholders so the saved geometry stays intact.
 */
export function resolveSnapshotToLive(snapshot, currentSlots, spaceList, paneList, agentList, { mergeByName = true } = {}) {
  if (!snapshot?.tree) return null;
  const tree = normalizeSplitTree(cloneSplitTree(snapshot.tree));
  if (!tree) return null;
  const leaves = listTreeLeaves(tree);
  if (!leaves.length) return null;

  // Build candidate pool of live slots: live space groups + live current wall slots
  const groups = groupSpacesForWall(spaceList, { mergeByName });
  const liveByKey = new Map();
  const allLiveSlots = [];
  for (const g of groups) {
    const items = terminalsForGroup(g.spaces, paneList, agentList);
    if (!items.length) continue;
    const lead = leadTerminalForGroup(g.spaces, paneList, agentList);
    if (!lead) continue;
    const slot = {
      key: g.key,
      name: g.name,
      spaceId: g.spaceIds[0],
      spaceIds: g.spaceIds,
      terminal: lead,
    };
    liveByKey.set(g.key, slot);
    for (const sid of g.spaceIds) {
      if (!liveByKey.has(sid)) liveByKey.set(sid, slot);
    }
    allLiveSlots.push(slot);
  }
  const curValid = reconcileSlots(currentSlots ?? [], spaceList, paneList, agentList, { mergeByName }).filter((s) => !s.empty);
  for (const s of curValid) {
    const k = slotKeyOf(s);
    if (k && !liveByKey.has(k)) liveByKey.set(k, s);
  }

  // Pass 1: claim exact live matches for saved leaf keys
  const assigned = new Map();
  const usedKeys = new Set();
  for (const leaf of leaves) {
    if (leaf.slotKey.startsWith("empty:")) continue;
    const match = liveByKey.get(leaf.slotKey);
    if (match) {
      const mk = slotKeyOf(match);
      if (!usedKeys.has(mk)) {
        usedKeys.add(mk);
        assigned.set(leaf.id, match);
      }
    }
  }

  // Pass 2: fill unmatched leaves from remaining current-wall slots, then other live spaces, then empty placeholders
  const fallbackPool = [
    ...curValid.filter((s) => !usedKeys.has(slotKeyOf(s))),
    ...allLiveSlots.filter((s) => !usedKeys.has(slotKeyOf(s))),
  ];
  const seenFallback = new Set(usedKeys);
  const uniqueFallback = [];
  for (const s of fallbackPool) {
    const k = slotKeyOf(s);
    if (!k || seenFallback.has(k)) continue;
    seenFallback.add(k);
    uniqueFallback.push(s);
  }
  let fbIdx = 0;
  const resultSlots = [];
  const leafSlotKeyMap = new Map();
  for (const leaf of leaves) {
    let slot = assigned.get(leaf.id) ?? null;
    if (!slot && !leaf.slotKey.startsWith("empty:") && fbIdx < uniqueFallback.length) {
      slot = uniqueFallback[fbIdx++];
    }
    if (!slot) {
      slot = makeEmptySlot(resultSlots);
    }
    resultSlots.push(slot);
    leafSlotKeyMap.set(leaf.id, slotKeyOf(slot));
  }

  const rebind = (n) => {
    if (!n) return;
    if (n.kind === "leaf") {
      n.slotKey = leafSlotKeyMap.get(n.id) ?? n.slotKey;
      return;
    }
    for (const ch of n.children ?? []) rebind(ch);
  };
  rebind(tree);
  return { slots: resultSlots, splitTree: normalizeSplitTree(tree) };
}

/**
 * 2D geometric directional navigation across any arbitrary nested H/V split tree.
 * Picks the adjacent tile in `direction` with the tightest edge gap and best center alignment.
 */
export function treeNavTarget(direction, currentSlotKey, tree) {
  if (!tree || !currentSlotKey) return null;
  const { leaves } = computeTreeRects(tree, 0, 0, 1000, 1000);
  const cur = leaves.find((l) => l.slotKey === currentSlotKey);
  if (!cur) return null;
  const curCx = cur.x + cur.w / 2;
  const curCy = cur.y + cur.h / 2;
  const eps = 2;

  let best = null;
  let bestScore = Infinity;
  for (const cand of leaves) {
    if (cand.slotKey === currentSlotKey) continue;
    let gap;
    let overlap;
    let perpDist;
    if (direction === "right") {
      if (cand.x < cur.x + cur.w - eps) continue;
      gap = Math.max(0, cand.x - (cur.x + cur.w));
      overlap = Math.min(cur.y + cur.h, cand.y + cand.h) - Math.max(cur.y, cand.y);
      perpDist = Math.abs(cand.y + cand.h / 2 - curCy);
    } else if (direction === "left") {
      if (cand.x + cand.w > cur.x + eps) continue;
      gap = Math.max(0, cur.x - (cand.x + cand.w));
      overlap = Math.min(cur.y + cur.h, cand.y + cand.h) - Math.max(cur.y, cand.y);
      perpDist = Math.abs(cand.y + cand.h / 2 - curCy);
    } else if (direction === "down") {
      if (cand.y < cur.y + cur.h - eps) continue;
      gap = Math.max(0, cand.y - (cur.y + cur.h));
      overlap = Math.min(cur.x + cur.w, cand.x + cand.w) - Math.max(cur.x, cand.x);
      perpDist = Math.abs(cand.x + cand.w / 2 - curCx);
    } else if (direction === "up") {
      if (cand.y + cand.h > cur.y + eps) continue;
      gap = Math.max(0, cur.y - (cand.y + cand.h));
      overlap = Math.min(cur.x + cur.w, cand.x + cand.w) - Math.max(cur.x, cand.x);
      perpDist = Math.abs(cand.x + cand.w / 2 - curCx);
    } else {
      continue;
    }
    if (overlap <= eps) continue;
    const score = gap * 100 + perpDist;
    if (score < bestScore) {
      bestScore = score;
      best = cand.slotKey;
    }
  }
  return best;
}
