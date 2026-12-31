// Pure grid, cross-machine space merging, Focus-mode, cat-companion, self-healing, and WM helpers for space-wall (tested with node --test).

export const MAX_PER_ROW = 3;
export const DEFAULT_FONT_SIZE = 11;
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 16;
const TARGET_ASPECT = 1.15;

export const STATUS_RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

export const CAT_BREEDS = ["matcha", "marmalade", "mochi", "lilac", "tuxedo", "calico"];

export const COMPANION_PACKS = [
  { id: "cats", label: "Cats", dockTitle: "Cat Lounge", dir: "cats", characters: ["matcha", "marmalade", "mochi", "lilac", "tuxedo", "calico"] },
  { id: "critters", label: "Critters", dockTitle: "Critter Lounge", dir: "companions/critters", characters: ["frog", "fox", "penguin", "owl", "shiba", "axolotl"] },
  { id: "bots", label: "Bots", dockTitle: "Bot Bay", dir: "companions/bots", characters: ["crt", "astro", "visor", "ufo", "mecha", "orb"] },
  { id: "studio", label: "Studio", dockTitle: "Studio Lounge", dir: "companions/studio", characters: ["sprout", "sun", "cloud", "ghost", "bot", "planet"] },
  { id: "minimal", label: "Minimal", dockTitle: "Agent Dock", dir: "companions/minimal", characters: ["hex", "diamond", "ring", "star", "prism", "orbit"] },
];

const PACK_BY_ID = new Map(COMPANION_PACKS.map((p) => [p.id, p]));
const CHARACTER_LOOKUP = new Map();
for (const pack of COMPANION_PACKS) {
  for (const ch of pack.characters) {
    CHARACTER_LOOKUP.set(ch, { pack, character: ch });
    CHARACTER_LOOKUP.set(`${pack.id}/${ch}`, { pack, character: ch });
  }
}

export function normalizePack(raw, legacyCats = true) {
  if (typeof raw === "string") {
    const key = raw.trim().toLowerCase();
    if (key === "off" || key === "none") return "off";
    if (PACK_BY_ID.has(key)) return key;
  }
  return legacyCats === false ? "off" : "cats";
}

export function packMeta(packId) {
  return PACK_BY_ID.get(packId) ?? COMPANION_PACKS[0];
}

export function sanitizeAvatarPath(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().replace(/\\/g, "/");
  if (!cleaned || cleaned.length > 80 || cleaned.includes("..") || cleaned.includes(":")) return "";
  if (!/^avatars\/[a-z0-9][a-z0-9._/-]*\.(?:png|jpe?g|webp|svg)$/i.test(cleaned)) return "";
  return cleaned;
}

export function resolveCompanionAvatar({ pack = "cats", breed = "marmalade", status = "idle", avatarLabel = "", isRemote = false, wallId = "space-wall" } = {}) {
  const normPack = normalizePack(pack, true);
  if (normPack === "off") return null;
  const st = catStateFor(status);
  const rawAvatar = typeof avatarLabel === "string" ? avatarLabel.trim() : "";
  if (rawAvatar) {
    if (!isRemote) {
      const customPath = sanitizeAvatarPath(rawAvatar);
      if (customPath) return { kind: "custom", path: customPath, state: st };
    }
    const hit = CHARACTER_LOOKUP.get(rawAvatar.toLowerCase());
    if (hit) {
      return {
        kind: "builtin",
        pack: hit.pack.id,
        character: hit.character,
        path: `mods/${wallId}/${hit.pack.dir}/${hit.character}-${st}.svg`,
      };
    }
  }
  const meta = packMeta(normPack);
  const breedIdx = CAT_BREEDS.indexOf(String(breed));
  const idx = breedIdx >= 0 ? breedIdx : Math.abs(Math.trunc(Number(breed) || 0)) % meta.characters.length;
  const character = meta.characters[idx] ?? meta.characters[0];
  return {
    kind: "builtin",
    pack: meta.id,
    character,
    path: `mods/${wallId}/${meta.dir}/${character}-${st}.svg`,
  };
}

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

// Only display the labels explicitly offered to the wall. Addresses include
// the peer prefix, so two machines can both have a terminal called t1.
export function wallLabels(terminals) {
  const labels = new Map();
  const clean = (value, limit) => typeof value === "string"
    ? [...value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim()].slice(0, limit).join("")
    : "";
  for (const t of terminals) {
    const name = clean(t.labels?.["space-wall.name"], 40);
    const info = clean(t.labels?.["space-wall.info"], 100);
    const avatar = clean(t.labels?.["space-wall.avatar"], 80);
    const rawLead = clean(t.labels?.["space-wall.lead"], 40);
    const lead = rawLead && !["0", "false", "no", "off"].includes(rawLead.toLowerCase())
      ? (rawLead.toLowerCase().startsWith("lock") ? "locked" : "fluid")
      : "";
    if (t.address && (name || info || avatar || lead)) {
      const entry = { name, info };
      if (avatar) entry.avatar = avatar;
      if (lead) entry.lead = lead;
      labels.set(t.address, entry);
    }
  }
  return labels;
}

/**
 * What to call each agent: its label, else the name someone gave its pane or tab, else its space.
 * Agents that would share a name get "#1", "#2" in terminal order, so a number never moves to another
 * agent when a status changes.
 */
export function agentNames(agents, labels = new Map()) {
  const named = (value) => {
    const s = String(value ?? "").trim();
    return /^\d+$/.test(s) ? "" : s; // an unnamed tab is called by its position
  };
  const base = (a) => labels.get(a.address)?.name || named(a.pane_name) || named(a.tab_name) || a.space_name || a.address;
  const order = (a, b) => a.address.length - b.address.length || (a.address < b.address ? -1 : a.address > b.address ? 1 : 0);
  const groups = new Map();
  for (const a of [...(agents ?? [])].filter((x) => x?.address).sort(order)) {
    const name = base(a);
    groups.set(name, [...(groups.get(name) ?? []), a.address]);
  }
  const out = new Map();
  for (const [name, list] of groups) list.forEach((address, i) => out.set(address, list.length > 1 ? `${name} #${i + 1}` : name));
  return out;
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
    for (const { terminal, view } of slots) {
      if (!byAddress.has(terminal)) continue;
      live.push(withView(terminalSlot(byAddress.get(terminal), terminal), view));
      byAddress.delete(terminal);
    }
    return live;
  }
  const groups = groupSpacesForWall(spaceList, { mergeByName });
  const groupByKey = new Map(groups.map((g) => [g.key, g]));
  const spaceById = new Map((spaceList ?? []).map((s) => [s.id, s]));
  const isolatedIds = new Set((slots ?? []).filter((s) => s?.isolated && s.spaceId).map((s) => s.spaceId));
  const ownTile = new Set((slots ?? []).filter((s) => s?.perTerminal && s.terminal).map((s) => s.terminal));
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
        restoreWeights: slot.restoreWeights ?? null,
        spaceId: null,
        spaceIds: [],
        terminal: null,
      });
      continue;
    }
    if (slot?.isolated && slot.spaceId) {
      const sp = spaceById.get(slot.spaceId);
      if (!sp) continue;
      const isoKey = `space:${sp.id}`;
      if (seenKeys.has(isoKey)) continue;
      const items = terminalsForSpace(sp, paneList, agentList);
      if (!items.length) continue;
      const free = items.filter((i) => !seenTerms.has(i.terminal) && !ownTile.has(i.terminal));
      const lead = leadTerminalForGroup([sp], paneList, agentList);
      const liveTerm = (free.find((i) => i.terminal === slot.terminal) ?? free.find((i) => i.terminal === lead) ?? free[0])?.terminal;
      if (!liveTerm) continue;
      seenKeys.add(isoKey);
      seenTerms.add(liveTerm);
      result.push(withView({
        key: isoKey,
        name: sp.name,
        spaceId: sp.id,
        spaceIds: [sp.id],
        terminal: liveTerm,
        isolated: true,
      }, slot.view));
      continue;
    }
    if (slot?.perTerminal && slot.terminal) {
      if (seenTerms.has(slot.terminal)) continue;
      const grp = groups.find((g) => g.spaceIds.some((id) => slotOwnsSpace(slot, id)));
      const items = grp ? terminalsForGroup(grp.spaces, paneList, agentList) : [];
      const liveItem = items.find((i) => i.terminal === slot.terminal);
      if (!grp || !liveItem) continue;
      seenTerms.add(slot.terminal);
      result.push(withView({
        key: `term:${slot.terminal}`,
        name: grp.name,
        spaceId: liveItem.spaceId ?? grp.spaceIds[0],
        spaceIds: grp.spaceIds,
        terminal: slot.terminal,
        perTerminal: true,
      }, slot.view));
      continue;
    }

    const slotKey = slot.key ?? slot.spaceId;
    const grp =
      groupByKey.get(slotKey) ??
      groups.find((g) => g.spaceIds.some((id) => !isolatedIds.has(id) && slotOwnsSpace(slot, id)));
    if (!grp || seenKeys.has(grp.key)) continue;

    const nonIsoSpaces = grp.spaces.filter((s) => !isolatedIds.has(s.id));
    const effectiveSpaces = nonIsoSpaces.length ? nonIsoSpaces : grp.spaces;
    const effectiveIds = effectiveSpaces.map((s) => s.id);
    const items = terminalsForGroup(effectiveSpaces, paneList, agentList);
    if (!items.length) continue;

    // A tab kept as its own tile stays there: this tile shows another of its tabs, or goes.
    const free = items.filter((i) => !seenTerms.has(i.terminal) && !ownTile.has(i.terminal));
    const lead = leadTerminalForGroup(effectiveSpaces, paneList, agentList);
    const liveTerm = (free.find((i) => i.terminal === slot.terminal) ?? free.find((i) => i.terminal === lead) ?? free[0])?.terminal;
    if (!liveTerm) continue;

    seenKeys.add(grp.key);
    seenTerms.add(liveTerm);
    const nextSlot = { spaceId: effectiveIds[0], terminal: liveTerm };
    if (mergeByName || effectiveIds.length > 1) {
      nextSlot.key = grp.key;
      nextSlot.name = grp.name;
      nextSlot.spaceIds = effectiveIds;
    }
    result.push(withView(nextSlot, slot.view));
  }
  return result;
}

const withView = (slot, view) => (typeof view === "string" && view ? { ...slot, view } : slot);

/**
 * View tabs other mods offer for tiles: `[{ id, label, mod }]`, published as `space-wall.tile_views`.
 * Anything malformed is dropped, so a bad entry never reaches the layout. None published = no view tabs.
 */
export function normalizeTileViews(raw, { selfMod = "space-wall", max = 4 } = {}) {
  const out = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const id = typeof v?.id === "string" ? v.id.trim() : "";
    const mod = typeof v?.mod === "string" ? v.mod.trim() : "";
    if (!id || !/^[\w-]+$/.test(mod) || mod === selfMod || out.some((x) => x.id === id)) continue;
    const label = (typeof v.label === "string" && v.label.trim()) || id;
    out.push({ id, label: [...label].slice(0, 16).join(""), mod });
    if (out.length >= max) break;
  }
  return out;
}

/** The view a tile shows in place of its terminal, or null. A view nobody publishes any more falls back to the terminal. */
export function slotViewOf(slot, views) {
  if (!slot?.view || slot.empty || !slot.terminal) return null;
  return (views ?? []).find((v) => v.id === slot.view) ?? null;
}

/** Show a view in a tile (`viewId`), or its terminal again (null). */
export function setSlotView(slots, slotIndex, viewId = null) {
  const idx = Number(slotIndex);
  const slot = Number.isInteger(idx) ? slots[idx] : null;
  if (!slot || slot.empty || (slot.view ?? null) === (viewId || null)) return slots;
  const { view: _old, ...rest } = slot;
  return slots.map((s, i) => (i === idx ? withView(rest, viewId) : s));
}

/**
 * Build default wall slots for the requested filter, optional maxTiles cap, and mergeByName mode.
 */
export function buildSpaceSlots(
  spaceList,
  paneList,
  agentList,
  { filter = "agents", maxTiles = null, activeSpaceId = null, mergeByName = false, fillToTarget = false } = {},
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
  const result = chosen.map((c) => c.slot);
  if (fillToTarget && maxTiles && result.length < maxTiles) {
    // 1. Auto-fill remaining slots with other live spaces (e.g. off-wall shell spaces in Agent spaces mode)
    const usedKeys = new Set(chosen.map((c) => c.key));
    for (const item of all) {
      if (result.length >= maxTiles) break;
      if (usedKeys.has(item.key)) continue;
      usedKeys.add(item.key);
      result.push(item.slot);
    }
    // 2. If total live spaces still fall short of the explicit grid size, pad with inline Empty Tiles
    while (result.length < maxTiles) {
      result.push(makeEmptySlot(result));
    }
  }
  return result;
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
  // Asking for a terminal always shows it, so a view in that tile steps aside.
  const plain = setSlotView(slots, idx, null);
  if (plain[idx].terminal === newTerminal) return plain;
  return plain.map((s, i) => (i === idx ? { ...s, terminal: newTerminal } : s));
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

/** Return true while a pending in-wall tab/space spawn request is still within its TTL. */
export function isPendingSpawnLive(pending, now = Date.now(), ttlMs = 15000) {
  return Boolean(pending && typeof pending === "object" && typeof pending.at === "number" && now - pending.at <= ttlMs);
}

/**
 * Resolve a pending in-wall tab or space creation intent once the newly spawned terminal appears.
 * Returns:
 *   - { kind: "tab", slotIdx, spaceId, terminal } when a new terminal spawns in pending.spaceId
 *   - { kind: "space", slotTarget, space, terminal } when a new space spawns with a live terminal
 *   - null if expired or not yet spawned
 */
export function findSpawnedTerminal(pending, spaceList, paneList, agentList, now = Date.now(), ttlMs = 15000) {
  if (!isPendingSpawnLive(pending, now, ttlMs)) return null;

  if (pending.kind === "space") {
    const beforeSpaces = new Set(Array.isArray(pending.beforeSpaces) ? pending.beforeSpaces : []);
    const wantName = typeof pending.expectedName === "string" && pending.expectedName.trim() ? normalizeSpaceName(pending.expectedName) : null;
    const hasWantMachine = typeof pending.expectedMachine === "string";
    const candidates = [];
    for (const sp of spaceList ?? []) {
      if (!sp?.id || beforeSpaces.has(sp.id)) continue;
      if (hasWantMachine && (sp.machine || "") !== pending.expectedMachine) continue;
      const items = terminalsForSpace(sp, paneList, agentList);
      if (items.length) candidates.push({ space: sp, terminal: items[0].terminal });
    }
    if (!candidates.length) return null;
    const picked = wantName
      ? candidates.find((c) => normalizeSpaceName(c.space.name) === wantName) ?? null
      : candidates[0];
    if (!picked) return null;
    return {
      kind: "space",
      slotTarget: pending.slotTarget ?? "add",
      space: picked.space,
      terminal: picked.terminal,
    };
  }

  const targetSpace = (spaceList ?? []).find((s) => s.id === pending.spaceId);
  if (!targetSpace) return null;
  const before = new Set(Array.isArray(pending.before) ? pending.before : []);
  const items = terminalsForSpace(targetSpace, paneList, agentList);
  const spawned = items.find((it) => it.terminal && !before.has(it.terminal));
  if (!spawned) return null;
  const res = {
    kind: "tab",
    slotIdx: Number(pending.slotIdx),
    spaceId: targetSpace.id,
    terminal: spawned.terminal,
  };
  if (typeof pending.slotKey === "string" && pending.slotKey) res.slotKey = pending.slotKey;
  return res;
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

function roundWeight(v) {
  return Math.round(v * 100) / 100;
}

function normalizeRunWeights(run) {
  const n = run.children.length;
  if (!n) return;
  const total = run.children.reduce((acc, ch) => acc + (ch.weight > 0 ? ch.weight : 0), 0);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    let v = total <= 0 ? roundWeight(SPLIT_UNIT / n) : roundWeight((run.children[i].weight / total) * SPLIT_UNIT);
    if (i === n - 1) v = roundWeight(SPLIT_UNIT - acc);
    run.children[i].weight = Math.max(1, v);
    acc = roundWeight(acc + run.children[i].weight);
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

export function makeEmptySlot(slots = [], { donorKey = null, restoreWeights = null } = {}) {
  const used = new Set((slots ?? []).map((s) => slotKeyOf(s)));
  let i = 1;
  while (used.has(`empty:e${i}`)) i++;
  return {
    key: `empty:e${i}`,
    name: "New tile",
    empty: true,
    donorKey: donorKey ?? null,
    restoreWeights: restoreWeights ?? null,
    spaceId: null,
    spaceIds: [],
    terminal: null,
  };
}

/**
 * Remove `leafId` and collapse its parent run so neighboring tiles seamlessly expand (merge).
 * Restores removed weight using `restoreWeights` when present:
 * - `{ mode: "proportional" }` (outer-edge append): drops the leaf so remaining siblings re-normalize
 *   back to their exact pre-append ratios.
 * - `{ mode: "pair", leftId, rightId, leftShare, rightShare }` (seam insert): returns weight to both
 *   original neighboring nodes (leaves or sub-runs) in their carved proportions, leaving other siblings intact.
 * Otherwise falls back to `donorKey` (if a sibling) or an adjacent sibling.
 */
export function removeLeafInTree(tree, leafId, { donorKey = null, restoreWeights = null } = {}) {
  const leaves = listTreeLeaves(tree);
  if (leaves.length <= 1) return { ok: false, reason: "last" };
  const copy = cloneSplitTree(tree);
  const hit = findSplitNode(copy, leafId);
  if (!hit || hit.node.kind !== "leaf" || !hit.parent) return { ok: false, reason: "missing" };
  const parent = hit.parent;
  const removedWeight = hit.node.weight > 0 ? hit.node.weight : 0;

  if (restoreWeights?.mode === "proportional") {
    // Let normalizeSplitTree restore all remaining siblings' exact relative proportions.
  } else if (restoreWeights?.mode === "pair" && removedWeight > 0) {
    const leftChild = parent.children.find((ch, i) => i !== hit.index && ch.id === restoreWeights.leftId) ?? null;
    const rightChild = parent.children.find((ch, i) => i !== hit.index && ch.id === restoreWeights.rightId) ?? null;
    const leftShare = Number(restoreWeights.leftShare) > 0 ? Number(restoreWeights.leftShare) : 0;
    const rightShare = Number(restoreWeights.rightShare) > 0 ? Number(restoreWeights.rightShare) : 0;
    if (leftChild && rightChild && leftShare + rightShare > 0) {
      const backLeft = Math.round((removedWeight * leftShare) / (leftShare + rightShare));
      const backRight = Math.max(0, removedWeight - backLeft);
      leftChild.weight = (leftChild.weight > 0 ? leftChild.weight : 0) + backLeft;
      rightChild.weight = (rightChild.weight > 0 ? rightChild.weight : 0) + backRight;
    } else {
      const fallback = leftChild ?? rightChild ?? parent.children[hit.index - 1] ?? parent.children[hit.index + 1] ?? null;
      if (fallback) fallback.weight = (fallback.weight > 0 ? fallback.weight : 0) + removedWeight;
    }
  } else {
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
  const origA = a.weight > 0 ? a.weight : 1;
  const origB = b.weight > 0 ? b.weight : 1;
  const pairWeight = origA + origB;
  // Carve a fair 1/3 share from the adjacent pair (leaving any 3rd sibling untouched!)
  const takeA = Math.max(1, Math.round(origA / 3));
  const takeB = Math.max(1, Math.round(origB / 3));
  a.weight = Math.max(1, origA - takeA);
  b.weight = Math.max(1, origB - takeB);
  const actualTakeA = Math.max(1, origA - a.weight);
  const actualTakeB = Math.max(1, origB - b.weight);
  const insertedWeight = Math.max(1, pairWeight - a.weight - b.weight);
  const leafId = nextSplitId(copy, "l");
  const leaf = makeSplitLeaf(newSlotKey, insertedWeight, leafId);
  run.children.splice(index + 1, 0, leaf);
  const next = normalizeSplitTree(collapseSplitTree(copy));
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
  return {
    ok: true,
    tree: next,
    leafId,
    restoreWeights: {
      mode: "pair",
      leftId: a.id,
      rightId: b.id,
      leftShare: actualTakeA,
      rightShare: actualTakeB,
    },
  };
}

function spanCountAlong(node, wantDir) {
  if (!node) return 1;
  if (node.kind === "leaf") return 1;
  if (node.dir === wantDir) {
    return (node.children ?? []).reduce((sum, ch) => sum + spanCountAlong(ch, wantDir), 0) || 1;
  }
  return Math.max(1, ...(node.children ?? []).map((ch) => spanCountAlong(ch, wantDir)));
}

/** Append a new leaf onto the outer edge (`left`, `right`, `top`, or `bottom`) of the entire wall tree. */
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
    const existingSpan = spanCountAlong(copy, wantDir);
    const leafShare = Math.max(1, Math.round(SPLIT_UNIT / (existingSpan + 1)));
    const leaf = makeSplitLeaf(newSlotKey, leafShare, leafId);
    const existing = { ...copy, weight: Math.max(1, SPLIT_UNIT - leafShare) };
    next = normalizeSplitTree(collapseSplitTree(makeSplitRun(wantDir, before ? [leaf, existing] : [existing, leaf], SPLIT_UNIT, runId)));
  }
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
  return { ok: true, tree: next, leafId, restoreWeights: { mode: "proportional" } };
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
      let inserted = insertLeafInTree(next, anchor, "right", k);
      // Too deep there: any spot beside a tile will do, so a slot is never left without one.
      for (const side of ["right", "bottom"]) {
        for (const leaf of [...leaves].reverse()) {
          if (!inserted.ok) inserted = insertLeafInTree(next, leaf.id, side, k);
        }
      }
      if (!inserted.ok) inserted = insertLeafAtOuterEdge(next, "right", k);
      if (!inserted.ok) return normalizeSplitTree(buildSplitTreeFromSlots(slots, { density, size }));
      next = inserted.tree;
    }
  }
  return next ? normalizeSplitTree(next) : buildSplitTreeFromSlots(slots, { density, size });
}

/**
 * Compute exact 2D bounding rectangles for all leaves and internal splitters
 * in an arbitrary nested H/V split tree.
 * When `gap > 0`, reserves `gap` px per internal seam so returned leaf & splitter
 * coordinates match Herdr's fixed-pixel seam layout without cumulative drift.
 */
export function computeTreeRects(tree, x = 0, y = 0, w = 1, h = 1, gap = 0) {
  const leaves = [];
  const splitters = [];
  const g = Math.max(0, Number(gap) || 0);
  const walk = (n, rx, ry, rw, rh) => {
    if (!n) return;
    if (n.kind === "leaf") {
      leaves.push({ id: n.id, slotKey: n.slotKey, x: rx, y: ry, w: rw, h: rh, weight: n.weight });
      return;
    }
    const ch = n.children ?? [];
    if (!ch.length) return;
    const total = ch.reduce((acc, c) => acc + (c.weight > 0 ? c.weight : 1), 0) || 1;
    const totalGap = g * Math.max(0, ch.length - 1);
    const usableW = Math.max(0, rw - totalGap);
    const usableH = Math.max(0, rh - totalGap);
    let offset = 0;
    let usedUsable = 0;
    for (let i = 0; i < ch.length; i++) {
      const cw = ch[i].weight > 0 ? ch[i].weight : 1;
      const frac = cw / total;
      if (n.dir === "row") {
        const segW = i === ch.length - 1 ? Math.max(0, usableW - usedUsable) : usableW * frac;
        walk(ch[i], rx + offset, ry, segW, rh);
        usedUsable += segW;
        offset += segW;
        if (i < ch.length - 1) {
          splitters.push({
            runId: n.id,
            dir: "row",
            index: i,
            x: rx + offset,
            y: ry,
            w: g,
            h: rh,
            aWeight: cw,
            bWeight: ch[i + 1].weight > 0 ? ch[i + 1].weight : 1,
            totalWeight: total,
          });
          offset += g;
        }
      } else {
        const segH = i === ch.length - 1 ? Math.max(0, usableH - usedUsable) : usableH * frac;
        walk(ch[i], rx, ry + offset, rw, segH);
        usedUsable += segH;
        offset += segH;
        if (i < ch.length - 1) {
          splitters.push({
            runId: n.id,
            dir: "column",
            index: i,
            x: rx,
            y: ry + offset,
            w: rw,
            h: g,
            aWeight: cw,
            bWeight: ch[i + 1].weight > 0 ? ch[i + 1].weight : 1,
            totalWeight: total,
          });
          offset += g;
        }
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
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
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

/** Move `fromLeafId` onto the outer edge (`left` | `right` | `top` | `bottom`) of the entire wall tree. */
export function moveLeafToOuterEdge(tree, fromLeafId, side) {
  if (!["left", "right", "top", "bottom"].includes(side)) return { ok: false, reason: "side" };
  if (!tree || !fromLeafId) return { ok: false, reason: "missing" };
  const copy = cloneSplitTree(tree);
  const srcHit = findSplitNode(copy, fromLeafId);
  if (!srcHit || srcHit.node.kind !== "leaf") return { ok: false, reason: "missing" };
  if (!srcHit.parent) return { ok: false, reason: "single" };
  const movedLeaf = srcHit.node;
  srcHit.parent.children.splice(srcHit.index, 1);
  const detached = collapseSplitTree(copy);
  if (!detached) return { ok: false, reason: "single" };
  const wantDir = side === "left" || side === "right" ? "row" : "column";
  const before = side === "left" || side === "top";
  let next;
  if (detached.kind === "run" && detached.dir === wantDir) {
    const share = Math.max(1, Math.round(SPLIT_UNIT / (detached.children.length + 1)));
    const leaf = { ...movedLeaf, weight: share };
    if (before) detached.children.unshift(leaf);
    else detached.children.push(leaf);
    next = normalizeSplitTree(collapseSplitTree(detached));
  } else {
    const runId = nextSplitId(detached, "r");
    const existingSpan = spanCountAlong(detached, wantDir);
    const leafShare = Math.max(1, Math.round(SPLIT_UNIT / (existingSpan + 1)));
    const leaf = { ...movedLeaf, weight: leafShare };
    const existing = { ...detached, weight: Math.max(1, SPLIT_UNIT - leafShare) };
    next = normalizeSplitTree(collapseSplitTree(makeSplitRun(wantDir, before ? [leaf, existing] : [existing, leaf], SPLIT_UNIT, runId)));
  }
  if (splitTreeDepth(next) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
  return { ok: true, tree: next };
}

/**
 * Unified Visual Studio / Windows 11 Snap hit-tester for both:
 * - Floating `+ New Space` placeholder drag (`fromLeafId: null`, `allowSwap: false`): splits any hovered tile L/R/T/B or the whole canvas L/R/T/B.
 * - Existing space title-bar drag (`fromLeafId`, `allowSwap: true`): swaps on tile center, splits any tile L/R/T/B, or splits the whole canvas L/R/T/B.
 *
 * Pre-simulates the drop so `ok`/`reason` reflect real depth & tile limits and `rect` matches
 * the exact landing area in `bounds` coordinates (accounting for `gap`).
 * Returns `null` when `(px, py)` is outside `bounds` (off-canvas cancels the drag).
 */
export function hitTestDockDrop(
  tree,
  px,
  py,
  bounds,
  { fromLeafId = null, allowSwap = undefined, gap = 0, outerEdgePx = 28 } = {},
) {
  if (!tree || !bounds || bounds.w <= 0 || bounds.h <= 0) return null;
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  if (px < bounds.x || px > bounds.x + bounds.w || py < bounds.y || py > bounds.y + bounds.h) {
    return null;
  }

  const swapAllowed = allowSwap !== undefined ? Boolean(allowSwap) : Boolean(fromLeafId);
  const g = Math.max(0, Number(gap) || 0);
  const PREVIEW_KEY = "__dock_preview__";

  const landingRectFor = (simTree, targetIdOrKey, byLeafId) => {
    const { leaves: simLeaves } = computeTreeRects(simTree, bounds.x, bounds.y, bounds.w, bounds.h, g);
    const found = byLeafId
      ? simLeaves.find((l) => l.id === targetIdOrKey)
      : simLeaves.find((l) => l.slotKey === targetIdOrKey);
    return found ? { x: found.x, y: found.y, w: found.w, h: found.h } : null;
  };

  const edgePx = Math.max(12, Math.min(outerEdgePx, bounds.w * 0.08, bounds.h * 0.08));
  const cLeft = px - bounds.x;
  const cRight = bounds.x + bounds.w - px;
  const cTop = py - bounds.y;
  const cBottom = bounds.y + bounds.h - py;
  const minCanvas = Math.min(cLeft, cRight, cTop, cBottom);
  if (minCanvas <= edgePx) {
    let side = "right";
    if (minCanvas === cLeft) side = "left";
    else if (minCanvas === cRight) side = "right";
    else if (minCanvas === cTop) side = "top";
    else side = "bottom";

    const sim = fromLeafId
      ? moveLeafToOuterEdge(tree, fromLeafId, side)
      : insertLeafAtOuterEdge(tree, side, PREVIEW_KEY);

    const stripW = Math.round(bounds.w * 0.28);
    const stripH = Math.round(bounds.h * 0.28);
    const fallbackRect =
      side === "left"
        ? { x: bounds.x, y: bounds.y, w: stripW, h: bounds.h }
        : side === "right"
          ? { x: bounds.x + bounds.w - stripW, y: bounds.y, w: stripW, h: bounds.h }
          : side === "top"
            ? { x: bounds.x, y: bounds.y, w: bounds.w, h: stripH }
            : { x: bounds.x, y: bounds.y + bounds.h - stripH, w: bounds.w, h: stripH };

    const rect = sim.ok
      ? (landingRectFor(sim.tree, fromLeafId ? fromLeafId : PREVIEW_KEY, Boolean(fromLeafId)) ?? fallbackRect)
      : fallbackRect;

    return {
      kind: "canvas",
      side,
      leafId: "",
      slotKey: "",
      zone: `canvas-${side}`,
      rect,
      previewRect: rect,
      ok: Boolean(sim.ok),
      reason: sim.ok ? "" : String(sim.reason || "invalid"),
    };
  }

  const { leaves } = computeTreeRects(tree, bounds.x, bounds.y, bounds.w, bounds.h, g);
  const hit =
    leaves.find((l) => px >= l.x && px <= l.x + l.w && py >= l.y && py <= l.y + l.h) ??
    leaves.reduce((best, l) => {
      const cx = Math.max(l.x, Math.min(l.x + l.w, px));
      const cy = Math.max(l.y, Math.min(l.y + l.h, py));
      const d = Math.hypot(px - cx, py - cy);
      return !best || d < best.d ? { d, l } : best;
    }, null)?.l;
  if (!hit) return null;

  if (fromLeafId && hit.id === fromLeafId) {
    return {
      kind: "self",
      side: null,
      leafId: hit.id,
      slotKey: hit.slotKey,
      zone: "self",
      rect: null,
      previewRect: null,
      ok: false,
      reason: "self",
    };
  }

  const rx = hit.w > 0 ? (px - hit.x) / hit.w : 0.5;
  const ry = hit.h > 0 ? (py - hit.y) / hit.h : 0.5;
  const dLeft = rx;
  const dRight = 1 - rx;
  const dTop = ry;
  const dBottom = 1 - ry;
  const minEdge = Math.min(dLeft, dRight, dTop, dBottom);

  if (swapAllowed && minEdge >= 0.26) {
    const rect = { x: hit.x, y: hit.y, w: hit.w, h: hit.h };
    return {
      kind: "tile",
      side: null,
      leafId: hit.id,
      slotKey: hit.slotKey,
      zone: "swap",
      rect,
      previewRect: rect,
      ok: true,
      reason: "",
    };
  }

  let side = "right";
  if (minEdge === dLeft) side = "left";
  else if (minEdge === dRight) side = "right";
  else if (minEdge === dTop) side = "top";
  else side = "bottom";

  const sim = fromLeafId
    ? moveLeafInTree(tree, fromLeafId, hit.id, side)
    : insertLeafInTree(tree, hit.id, side, PREVIEW_KEY);

  const fallbackRect =
    side === "left"
      ? { x: hit.x, y: hit.y, w: hit.w / 2, h: hit.h }
      : side === "right"
        ? { x: hit.x + hit.w / 2, y: hit.y, w: hit.w / 2, h: hit.h }
        : side === "top"
          ? { x: hit.x, y: hit.y, w: hit.w, h: hit.h / 2 }
          : { x: hit.x, y: hit.y + hit.h / 2, w: hit.w, h: hit.h / 2 };

  const rect = sim.ok
    ? (landingRectFor(sim.tree, fromLeafId ? fromLeafId : PREVIEW_KEY, Boolean(fromLeafId)) ?? fallbackRect)
    : fallbackRect;

  return {
    kind: "tile",
    side,
    leafId: hit.id,
    slotKey: hit.slotKey,
    zone: side,
    rect,
    previewRect: rect,
    ok: Boolean(sim.ok),
    reason: sim.ok ? "" : String(sim.reason || "invalid"),
  };
}

/**
 * Recursively factor a guillotine partition of axis-aligned items `{ x, y, w, h, node }`
 * inside `bounds` into a valid `row`/`column` split tree while preserving leaf IDs.
 * Returns `null` if the partition is non-guillotine (e.g. a pinwheel).
 */
function factorRectsToTree(items, bounds, allocRunId, preferredAxis = null) {
  const EPS = 1.8;
  if (!items.length) return null;
  if (items.length === 1) {
    return { ...items[0].node, weight: SPLIT_UNIT };
  }

  const tryAxis = (axis) => {
    const isRow = axis === "row";
    const start = isRow ? bounds.x : bounds.y;
    const span = isRow ? bounds.w : bounds.h;
    const end = start + span;
    const rawCoords = [];
    for (const it of items) {
      const c = isRow ? it.x + it.w : it.y + it.h;
      if (c > start + EPS && c < end - EPS) rawCoords.push(c);
    }
    rawCoords.sort((a, b) => a - b);
    const cuts = [];
    for (const c of rawCoords) {
      if (cuts.length && Math.abs(c - cuts[cuts.length - 1]) <= EPS) continue;
      const straddles = items.some((it) => {
        const a0 = isRow ? it.x : it.y;
        const a1 = isRow ? it.x + it.w : it.y + it.h;
        return a0 < c - EPS && a1 > c + EPS;
      });
      if (!straddles) cuts.push(c);
    }
    if (!cuts.length) return null;

    const edges = [start, ...cuts, end];
    const children = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const s0 = edges[i];
      const s1 = edges[i + 1];
      const segSpan = s1 - s0;
      const slice = items.filter((it) => {
        const mid = isRow ? it.x + it.w / 2 : it.y + it.h / 2;
        return mid >= s0 - EPS && mid <= s1 + EPS;
      });
      if (!slice.length) return null;
      const subBounds = isRow
        ? { x: s0, y: bounds.y, w: segSpan, h: bounds.h }
        : { x: bounds.x, y: s0, w: bounds.w, h: segSpan };
      const subNode = factorRectsToTree(slice, subBounds, allocRunId, null);
      if (!subNode) return null;
      subNode.weight = Math.max(1, Math.round((segSpan / Math.max(1, span)) * SPLIT_UNIT));
      children.push(subNode);
    }
    return makeSplitRun(axis, children, SPLIT_UNIT, allocRunId());
  };

  const axes = preferredAxis === "row" ? ["row", "column"] : preferredAxis === "column" ? ["column", "row"] : ["row", "column"];
  for (const ax of axes) {
    const built = tryAxis(ax);
    if (built) return built;
  }
  return null;
}

function rectsMatchWithin(leavesA, leavesB, tol = 2.5) {
  if (leavesA.length !== leavesB.length) return false;
  const byId = new Map(leavesB.map((l) => [l.id, l]));
  for (const a of leavesA) {
    const b = byId.get(a.id);
    if (!b || b.slotKey !== a.slotKey) return false;
    if (
      Math.abs(a.x - b.x) > tol ||
      Math.abs(a.y - b.y) > tol ||
      Math.abs(a.w - b.w) > tol ||
      Math.abs(a.h - b.h) > tol
    ) {
      return false;
    }
  }
  return true;
}

function runSpanUnitsFor(tree, runId, dir) {
  const { leaves } = computeTreeRects(tree, 0, 0, SPLIT_UNIT, SPLIT_UNIT);
  const hit = findSplitNode(tree, runId);
  if (!hit || hit.node.kind !== "run") return SPLIT_UNIT;
  const ids = new Set(listTreeLeaves(hit.node).map((l) => l.id));
  const boxes = leaves.filter((b) => ids.has(b.id));
  if (!boxes.length) return SPLIT_UNIT;
  if (dir === "row") {
    return Math.max(1, Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x)));
  }
  return Math.max(1, Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)));
}

/**
 * Symmetric local-first geometry planner for seam dragging.
 *
 * Given a hovered/dragged seam `(runId, index)` and normalized pointer position along the seam's
 * cross axis (`pointerCrossFrac` in `[0, 1]`):
 * - Computes the minimal valid sub-box containing the local tile pair under the pointer.
 * - If staggered T-junctions prevent moving just that pair independently, automatically expands
 *   to include adjacent collinear tiles until a clean guillotine boundary closes.
 * - Losslessly refactors the split tree (exact rectangle-set equality before any drag delta) so
 *   horizontal and vertical splitters behave symmetrically.
 * - With `fullChain: true` (e.g. Shift+drag), starts from the entire contiguous collinear seam.
 */
export function findLocalResizePlan(
  tree,
  runId,
  index,
  pointerCrossFrac = 0.5,
  { fullChain = false, idPrefix = "space-wall" } = {},
) {
  if (!tree || tree.kind !== "run") return { ok: false, reason: "missing" };
  const EPS = 1.8;
  const { leaves, splitters } = computeTreeRects(tree, 0, 0, SPLIT_UNIT, SPLIT_UNIT);
  const seam = splitters.find((s) => s.runId === runId && s.index === index);
  if (!seam) return { ok: false, reason: "missing" };

  const dir = seam.dir === "row" ? "row" : "column";
  const isRow = dir === "row";
  const seamMain = isRow ? seam.x : seam.y;
  const seamCross0 = isRow ? seam.y : seam.x;
  const seamCross1 = isRow ? seam.y + seam.h : seam.x + seam.w;
  const clampedFrac = Math.max(0, Math.min(1, Number.isFinite(Number(pointerCrossFrac)) ? Number(pointerCrossFrac) : 0.5));
  const pCross = seamCross0 + clampedFrac * (seamCross1 - seamCross0);

  const m0 = (r) => (isRow ? r.x : r.y);
  const m1 = (r) => (isRow ? r.x + r.w : r.y + r.h);
  const c0 = (r) => (isRow ? r.y : r.x);
  const c1 = (r) => (isRow ? r.y + r.h : r.x + r.w);
  const nodeIdOf = (n) => (n.kind === "run" ? `${idPrefix}-run-${n.id}` : `${idPrefix}-leaf-${n.id}`);

  const origHit = findSplitNode(tree, runId);
  if (!origHit || origHit.node.kind !== "run") return { ok: false, reason: "missing" };
  const origA = origHit.node.children[index];
  const origB = origHit.node.children[index + 1];
  if (!origA || !origB) return { ok: false, reason: "index" };

  const fallbackPlan = () => ({
    ok: true,
    dir,
    segment: { dir, coord: seamMain, crossStart: seamCross0, crossEnd: seamCross1 },
    seamCrossStart: seamCross0,
    seamCrossEnd: seamCross1,
    coupledLeafIds: [...listTreeLeaves(origA).map((l) => l.id), ...listTreeLeaves(origB).map((l) => l.id)],
    isLocalSubsegment: false,
    needsRefactor: false,
    refactoredTree: cloneSplitTree(tree),
    targetRunId: runId,
    targetIndex: index,
    targetANodeId: nodeIdOf(origA),
    targetBNodeId: nodeIdOf(origB),
    startA: origA.weight,
    startB: origB.weight,
    runSpanUnits: runSpanUnitsFor(tree, runId, dir),
  });

  // Collect all leaves immediately bordering the collinear line main = seamMain
  const sideAAll = leaves.filter((r) => Math.abs(m1(r) - seamMain) <= EPS);
  const sideBAll = leaves.filter((r) => Math.abs(m0(r) - seamMain) <= EPS);

  const pickCovering = (arr) =>
    arr.find((r) => pCross >= c0(r) - EPS && pCross <= c1(r) + EPS) ??
    arr.reduce((best, r) => {
      const d = pCross < c0(r) ? c0(r) - pCross : pCross > c1(r) ? pCross - c1(r) : 0;
      return !best || d < best.d ? { d, r } : best;
    }, null)?.r ??
    null;

  const seedA = pickCovering(sideAAll);
  const seedB = pickCovering(sideBAll);
  if (!seedA || !seedB) return fallbackPlan();

  const inBox = new Set();
  if (fullChain) {
    // Expand across contiguous collinear tiles along main = seamMain starting from [seedA, seedB]
    let span0 = Math.min(c0(seedA), c0(seedB));
    let span1 = Math.max(c1(seedA), c1(seedB));
    inBox.add(seedA);
    inBox.add(seedB);
    let grew = true;
    while (grew) {
      grew = false;
      for (const r of [...sideAAll, ...sideBAll]) {
        if (inBox.has(r)) continue;
        if (c0(r) <= span1 + EPS && c1(r) >= span0 - EPS) {
          inBox.add(r);
          span0 = Math.min(span0, c0(r));
          span1 = Math.max(span1, c1(r));
          grew = true;
        }
      }
    }
  } else {
    inBox.add(seedA);
    inBox.add(seedB);
  }

  // Iterative bounding-box closure: include any leaf intersecting the box's interior
  // until no leaf straddles any of the 4 walls of [bm0, bm1] x [bc0, bc1].
  let bm0 = Infinity;
  let bm1 = -Infinity;
  let bc0 = Infinity;
  let bc1 = -Infinity;
  let changed = true;
  while (changed) {
    changed = false;
    bm0 = Infinity;
    bm1 = -Infinity;
    bc0 = Infinity;
    bc1 = -Infinity;
    for (const r of inBox) {
      if (m0(r) < bm0) bm0 = m0(r);
      if (m1(r) > bm1) bm1 = m1(r);
      if (c0(r) < bc0) bc0 = c0(r);
      if (c1(r) > bc1) bc1 = c1(r);
    }
    for (const r of leaves) {
      if (inBox.has(r)) continue;
      const overlapsMain = m0(r) < bm1 - EPS && m1(r) > bm0 + EPS;
      const overlapsCross = c0(r) < bc1 - EPS && c1(r) > bc0 + EPS;
      if (overlapsMain && overlapsCross) {
        inBox.add(r);
        changed = true;
      }
    }
  }

  // Verify the cut line main = seamMain cleanly splits inBox (no leaf in inBox straddles seamMain)
  for (const r of inBox) {
    if (m0(r) < seamMain - EPS && m1(r) > seamMain + EPS) {
      return fallbackPlan();
    }
  }

  const groupA = [...inBox].filter((r) => m1(r) <= seamMain + EPS);
  const groupB = [...inBox].filter((r) => m0(r) >= seamMain - EPS);
  if (!groupA.length || !groupB.length) return fallbackPlan();

  // Check if the original seam already isolates this exact leaf set (zero refactor needed!)
  const origSetA = new Set(listTreeLeaves(origA).map((l) => l.id));
  const origSetB = new Set(listTreeLeaves(origB).map((l) => l.id));
  const sameAsOrig =
    groupA.length === origSetA.size &&
    groupB.length === origSetB.size &&
    groupA.every((r) => origSetA.has(r.id)) &&
    groupB.every((r) => origSetB.has(r.id));
  if (sameAsOrig) {
    return fallbackPlan();
  }

  // Build lossless refactored tree preserving all existing leaf IDs
  const leafIds = new Set(leaves.map((l) => l.id));
  let runSeq = 1;
  const allocRunId = () => {
    while (leafIds.has(`r${runSeq}`)) runSeq++;
    return `r${runSeq++}`;
  };

  const toItem = (r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, node: makeSplitLeaf(r.slotKey, SPLIT_UNIT, r.id) });
  const boundsA = isRow
    ? { x: bm0, y: bc0, w: seamMain - bm0, h: bc1 - bc0 }
    : { x: bc0, y: bm0, w: bc1 - bc0, h: seamMain - bm0 };
  const boundsB = isRow
    ? { x: seamMain, y: bc0, w: bm1 - seamMain, h: bc1 - bc0 }
    : { x: bc0, y: seamMain, w: bc1 - bc0, h: bm1 - seamMain };

  const nodeA = factorRectsToTree(groupA.map(toItem), boundsA, allocRunId, isRow ? "column" : "row");
  const nodeB = factorRectsToTree(groupB.map(toItem), boundsB, allocRunId, isRow ? "column" : "row");
  if (!nodeA || !nodeB) return fallbackPlan();

  const spanA = Math.max(1, seamMain - bm0);
  const spanB = Math.max(1, bm1 - seamMain);
  nodeA.weight = Math.max(1, Math.round((spanA / (spanA + spanB)) * SPLIT_UNIT));
  nodeB.weight = Math.max(1, SPLIT_UNIT - nodeA.weight);

  const macroRun = makeSplitRun(dir, [nodeA, nodeB], SPLIT_UNIT, allocRunId());
  const macroItem = isRow
    ? { x: bm0, y: bc0, w: bm1 - bm0, h: bc1 - bc0, node: macroRun }
    : { x: bc0, y: bm0, w: bc1 - bc0, h: bm1 - bm0, node: macroRun };

  const outsideItems = leaves.filter((r) => !inBox.has(r)).map(toItem);
  const rawTree = factorRectsToTree(
    [...outsideItems, macroItem],
    { x: 0, y: 0, w: SPLIT_UNIT, h: SPLIT_UNIT },
    allocRunId,
    isRow ? "column" : "row",
  );
  if (!rawTree) return fallbackPlan();

  const finalTree = normalizeSplitTree(collapseSplitTree(rawTree));
  if (!finalTree || splitTreeDepth(finalTree) > MAX_SPLIT_DEPTH) return fallbackPlan();

  const { leaves: finalLeaves, splitters: finalSplitters } = computeTreeRects(finalTree, 0, 0, SPLIT_UNIT, SPLIT_UNIT);
  if (!rectsMatchWithin(leaves, finalLeaves, 2.8)) return fallbackPlan();

  // Locate the exact splitter in finalTree matching (dir, seamMain, [bc0, bc1])
  const matchedSeam = finalSplitters.find((s) => {
    if (s.dir !== dir) return false;
    const sm = isRow ? s.x : s.y;
    const sc0 = isRow ? s.y : s.x;
    const sc1 = isRow ? s.y + s.h : s.x + s.w;
    return Math.abs(sm - seamMain) <= 2.8 && Math.abs(sc0 - bc0) <= 2.8 && Math.abs(sc1 - bc1) <= 2.8;
  });
  if (!matchedSeam) return fallbackPlan();

  const finalHit = findSplitNode(finalTree, matchedSeam.runId);
  if (!finalHit || finalHit.node.kind !== "run") return fallbackPlan();
  const finalA = finalHit.node.children[matchedSeam.index];
  const finalB = finalHit.node.children[matchedSeam.index + 1];
  if (!finalA || !finalB) return fallbackPlan();

  return {
    ok: true,
    dir,
    segment: { dir, coord: seamMain, crossStart: bc0, crossEnd: bc1 },
    seamCrossStart: seamCross0,
    seamCrossEnd: seamCross1,
    coupledLeafIds: [...inBox].map((r) => r.id),
    isLocalSubsegment: bc1 - bc0 < seamCross1 - seamCross0 - EPS,
    needsRefactor: true,
    refactoredTree: finalTree,
    targetRunId: matchedSeam.runId,
    targetIndex: matchedSeam.index,
    targetANodeId: nodeIdOf(finalA),
    targetBNodeId: nodeIdOf(finalB),
    startA: finalA.weight,
    startB: finalB.weight,
    runSpanUnits: runSpanUnitsFor(finalTree, matchedSeam.runId, dir),
  };
}

function calibrateTreeWeightsFromPx(tree, pxLeafById) {
  if (!tree || !pxLeafById || !pxLeafById.size) return tree;
  const copy = cloneSplitTree(tree);
  const boxOf = (n) => {
    if (n.kind === "leaf") {
      const r = pxLeafById.get(n.id);
      return r ? { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h } : null;
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const ch of n.children ?? []) {
      const b = boxOf(ch);
      if (!b) continue;
      if (b.x0 < x0) x0 = b.x0;
      if (b.y0 < y0) y0 = b.y0;
      if (b.x1 > x1) x1 = b.x1;
      if (b.y1 > y1) y1 = b.y1;
    }
    return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
  };
  const walk = (n) => {
    if (!n || n.kind !== "run") return;
    const isRow = n.dir === "row";
    const spans = n.children.map((ch) => {
      const b = boxOf(ch);
      return b ? Math.max(1, isRow ? b.x1 - b.x0 : b.y1 - b.y0) : 1;
    });
    const total = spans.reduce((acc, s) => acc + s, 0) || 1;
    for (let i = 0; i < n.children.length; i++) {
      n.children[i].weight = Math.max(1, roundWeight((spans[i] / total) * SPLIT_UNIT));
      walk(n.children[i]);
    }
  };
  walk(copy);
  return normalizeSplitTree(copy);
}

/**
 * Pixel-accurate seam drag resolver for `space-wall/main.js`.
 *
 * Maps window coordinates `(px, py)` inside `bounds` (accounting for fixed `gap` seams)
 * to the minimal coupled boundary via `findLocalResizePlan`, returning:
 * - `tree`: the losslessly refactored tree (or the exact same `tree` reference if no refactor is needed)
 * - `runId`, `index`: the boundary to resize inside `tree`
 * - `segments`: exact pixel rectangles `[{ x, y, w, h }]` in `bounds` coordinates to highlight while hovering/dragging
 * - plus `targetANodeId`, `targetBNodeId`, `startA`, `startB`, `runSpanUnits`, `needsRefactor`, `coupledLeafIds`.
 */
export function resolveSeamDrag(
  tree,
  runId,
  index,
  { px = 0, py = 0, bounds = null, gap = 0, chain = false, idPrefix = "space-wall" } = {},
) {
  if (!tree || tree.kind !== "run") return { ok: false, reason: "missing" };
  const b = bounds && bounds.w > 0 && bounds.h > 0 ? bounds : { x: 0, y: 0, w: SPLIT_UNIT, h: SPLIT_UNIT };
  const g = Math.max(0, Number(gap) || 0);
  const { leaves: origPxLeaves, splitters: pxSplitters } = computeTreeRects(tree, b.x, b.y, b.w, b.h, g);
  const pxSeam = pxSplitters.find((s) => s.runId === runId && s.index === index);
  if (!pxSeam) return { ok: false, reason: "missing" };

  const isRow = pxSeam.dir === "row";
  const crossStartPx = isRow ? pxSeam.y : pxSeam.x;
  const crossSpanPx = Math.max(1, isRow ? pxSeam.h : pxSeam.w);
  const ptrCrossPx = isRow ? py : px;
  const pointerCrossFrac = Number.isFinite(ptrCrossPx)
    ? Math.max(0, Math.min(1, (ptrCrossPx - crossStartPx) / crossSpanPx))
    : 0.5;

  const plan = findLocalResizePlan(tree, runId, index, pointerCrossFrac, {
    fullChain: Boolean(chain),
    idPrefix,
  });
  if (!plan.ok) return { ok: false, reason: plan.reason };

  let resultTree = plan.needsRefactor ? plan.refactoredTree : tree;
  if (plan.needsRefactor && g > 0) {
    const pxById = new Map(origPxLeaves.map((l) => [l.id, l]));
    resultTree = calibrateTreeWeightsFromPx(resultTree, pxById);
  }

  let startA = plan.startA;
  let startB = plan.startB;
  const finalHit = findSplitNode(resultTree, plan.targetRunId);
  if (finalHit && finalHit.node.kind === "run") {
    const fa = finalHit.node.children?.[plan.targetIndex];
    const fb = finalHit.node.children?.[plan.targetIndex + 1];
    if (fa && fb) {
      startA = fa.weight;
      startB = fb.weight;
    }
  }

  const { splitters: outSplitters } = computeTreeRects(resultTree, b.x, b.y, b.w, b.h, g);
  const outSeam = outSplitters.find((s) => s.runId === plan.targetRunId && s.index === plan.targetIndex);
  const segRect = outSeam
    ? { x: outSeam.x, y: outSeam.y, w: Math.max(g, outSeam.w), h: Math.max(g, outSeam.h) }
    : { x: pxSeam.x, y: pxSeam.y, w: Math.max(g, pxSeam.w), h: Math.max(g, pxSeam.h) };

  return {
    ok: true,
    dir: plan.dir,
    tree: resultTree,
    runId: plan.targetRunId,
    index: plan.targetIndex,
    needsRefactor: plan.needsRefactor,
    isLocalSubsegment: plan.isLocalSubsegment,
    coupledLeafIds: plan.coupledLeafIds,
    targetANodeId: plan.targetANodeId,
    targetBNodeId: plan.targetBNodeId,
    startA,
    startB,
    runSpanUnits: runSpanUnitsFor(resultTree, plan.targetRunId, plan.dir),
    segment: plan.segment,
    segments: [segRect],
  };
}

/**
 * Magnetic border snapping: while dragging seam `(runId, index)` to `proposedMainPx` (center coordinate
 * along the movement axis in `bounds` pixels), snap to any parallel border in neighboring columns/rows
 * within `snapPx` pixels (unless `bypass` is true, e.g. Alt held).
 *
 * Returns `{ snapped, coordPx, deltaPx, snapTargetPx, guideSegments: [{ x, y, w, h }] }`.
 */
export function snapBorderDrag(
  tree,
  runId,
  index,
  proposedMainPx,
  { bounds = null, gap = 0, snapPx = 14, bypass = false, ignore = null, minRatio = 0.12 } = {},
) {
  const b = bounds && bounds.w > 0 && bounds.h > 0 ? bounds : { x: 0, y: 0, w: SPLIT_UNIT, h: SPLIT_UNIT };
  const g = Math.max(0, Number(gap) || 0);
  const { leaves, splitters } = computeTreeRects(tree, b.x, b.y, b.w, b.h, g);
  const cur = splitters.find((s) => s.runId === runId && s.index === index);
  if (!cur || !Number.isFinite(proposedMainPx)) {
    return { snapped: false, coordPx: proposedMainPx, deltaPx: 0, snapTargetPx: null, guideSegments: [] };
  }
  const isRow = cur.dir === "row";
  const curCenter = isRow ? cur.x + cur.w / 2 : cur.y + cur.h / 2;
  const curC0 = isRow ? cur.y : cur.x;
  const curC1 = isRow ? cur.y + cur.h : cur.x + cur.w;

  if (bypass || !Number.isFinite(snapPx) || snapPx <= 0) {
    return {
      snapped: false,
      coordPx: proposedMainPx,
      deltaPx: proposedMainPx - curCenter,
      snapTargetPx: null,
      guideSegments: [],
    };
  }

  // Clampable pixel range for this border's sibling pair (prevents snapping past minRatio clamp)
  let minAllowedPx = -Infinity;
  let maxAllowedPx = Infinity;
  const curHit = findSplitNode(tree, runId);
  if (curHit && curHit.node.kind === "run") {
    const aChild = curHit.node.children?.[index];
    const bChild = curHit.node.children?.[index + 1];
    if (aChild && bChild) {
      const aIds = new Set(listTreeLeaves(aChild).map((l) => l.id));
      const bIds = new Set(listTreeLeaves(bChild).map((l) => l.id));
      const aBoxes = leaves.filter((l) => aIds.has(l.id));
      const bBoxes = leaves.filter((l) => bIds.has(l.id));
      if (aBoxes.length && bBoxes.length) {
        const pairStart = isRow ? Math.min(...aBoxes.map((l) => l.x)) : Math.min(...aBoxes.map((l) => l.y));
        const pairEnd = isRow ? Math.max(...bBoxes.map((l) => l.x + l.w)) : Math.max(...bBoxes.map((l) => l.y + l.h));
        const usablePair = Math.max(0, pairEnd - pairStart - g);
        const effMinRatio = Number.isFinite(minRatio) ? Math.max(0.01, Math.min(0.49, minRatio)) : 0.12;
        const pad = usablePair * effMinRatio;
        minAllowedPx = pairStart + pad + g / 2 - 0.5;
        maxAllowedPx = pairEnd - pad - g / 2 + 0.5;
      }
    }
  }

  const ignoredSet = new Set(
    Array.isArray(ignore) ? ignore.map((it) => `${it?.runId ?? ""}:${it?.index ?? ""}`) : [],
  );
  ignoredSet.add(`${runId}:${index}`);

  let best = null;
  for (const other of splitters) {
    if (other.dir !== cur.dir) continue;
    if (ignoredSet.has(`${other.runId}:${other.index}`)) continue;
    const othC0 = isRow ? other.y : other.x;
    const othC1 = isRow ? other.y + other.h : other.x + other.w;
    // Only snap to borders in other columns/rows (non-overlapping cross-axis spans)
    const crossGap = Math.max(curC0 - othC1, othC0 - curC1);
    if (crossGap < -(g + 4)) continue;

    const othCenter = isRow ? other.x + other.w / 2 : other.y + other.h / 2;
    if (othCenter < minAllowedPx || othCenter > maxAllowedPx) continue;
    const dist = Math.abs(proposedMainPx - othCenter);
    if (dist > snapPx) continue;
    const adjacent = crossGap <= g + 8;
    if (
      !best ||
      dist < best.dist - 0.5 ||
      (Math.abs(dist - best.dist) <= 0.5 && adjacent && !best.adjacent)
    ) {
      best = { dist, targetPx: othCenter, adjacent };
    }
  }

  if (!best) {
    return {
      snapped: false,
      coordPx: proposedMainPx,
      deltaPx: proposedMainPx - curCenter,
      snapTargetPx: null,
      guideSegments: [],
    };
  }

  // Build continuous visual snap guide spanning dragged border + all aligned neighbor borders
  let minC = curC0;
  let maxC = curC1;
  for (const other of splitters) {
    if (other.dir !== cur.dir) continue;
    const othCenter = isRow ? other.x + other.w / 2 : other.y + other.h / 2;
    if (Math.abs(othCenter - best.targetPx) <= 2.5) {
      const othC0 = isRow ? other.y : other.x;
      const othC1 = isRow ? other.y + other.h : other.x + other.w;
      if (othC0 < minC) minC = othC0;
      if (othC1 > maxC) maxC = othC1;
    }
  }

  const guideRect = isRow
    ? { x: best.targetPx - 1, y: minC, w: 2, h: Math.max(2, maxC - minC) }
    : { x: minC, y: best.targetPx - 1, w: Math.max(2, maxC - minC), h: 2 };

  return {
    snapped: true,
    coordPx: best.targetPx,
    deltaPx: best.targetPx - curCenter,
    snapTargetPx: best.targetPx,
    guideSegments: [guideRect],
  };
}

/**
 * Find all unique corner intersections (4-way crosses and T-junctions) where vertical and
 * horizontal window borders meet in `bounds` pixel coordinates.
 */
export function findBorderIntersections(tree, bounds, { gap = 0 } = {}) {
  if (!tree || tree.kind !== "run") return [];
  const b = bounds && bounds.w > 0 && bounds.h > 0 ? bounds : { x: 0, y: 0, w: SPLIT_UNIT, h: SPLIT_UNIT };
  const g = Math.max(0, Number(gap) || 0);
  const { splitters } = computeTreeRects(tree, b.x, b.y, b.w, b.h, g);
  const vList = splitters.filter((s) => s.dir === "row");
  const hList = splitters.filter((s) => s.dir === "column");
  if (!vList.length || !hList.length) return [];

  const tol = g + 3;
  const rawPts = [];
  for (const v of vList) {
    const vx = v.x + v.w / 2;
    for (const h of hList) {
      const hy = h.y + h.h / 2;
      if (vx >= h.x - tol && vx <= h.x + h.w + tol && hy >= v.y - tol && hy <= v.y + v.h + tol) {
        rawPts.push({ x: vx, y: hy, v, h });
      }
    }
  }

  // Merge coincident hits (e.g. a 4-way cross where top & bottom vertical seams meet a horizontal seam)
  const corners = [];
  const mergeTol = Math.max(4, Math.round(g * 0.5) + 3);
  for (const pt of rawPts) {
    let bucket = corners.find((c) => Math.hypot(c.x - pt.x, c.y - pt.y) <= mergeTol);
    if (!bucket) {
      bucket = { x: pt.x, y: pt.y, vSeams: [], hSeams: [] };
      corners.push(bucket);
    }
    if (!bucket.vSeams.some((s) => s.runId === pt.v.runId && s.index === pt.v.index)) {
      bucket.vSeams.push(pt.v);
    }
    if (!bucket.hSeams.some((s) => s.runId === pt.h.runId && s.index === pt.h.index)) {
      bucket.hSeams.push(pt.h);
    }
  }

  return corners.map((c, idx) => {
    const xAvg = c.vSeams.reduce((acc, s) => acc + s.x + s.w / 2, 0) / c.vSeams.length;
    const yAvg = c.hSeams.reduce((acc, s) => acc + s.y + s.h / 2, 0) / c.hSeams.length;
    const vSpansBoth =
      c.vSeams.length >= 2 ||
      c.vSeams.some((s) => s.y < yAvg - tol && s.y + s.h > yAvg + tol);
    const hSpansBoth =
      c.hSeams.length >= 2 ||
      c.hSeams.some((s) => s.x < xAvg - tol && s.x + s.w > xAvg + tol);
    return {
      id: `corner-${idx}`,
      x: xAvg,
      y: yAvg,
      kind: vSpansBoth && hSpansBoth ? "cross" : "t-junction",
      vSeams: c.vSeams.map((s) => ({ runId: s.runId, index: s.index, x: s.x, y: s.y, w: s.w, h: s.h })),
      hSeams: c.hSeams.map((s) => ({ runId: s.runId, index: s.index, x: s.x, y: s.y, w: s.w, h: s.h })),
    };
  });
}

/** Hit-test `(px, py)` against border intersections within `radiusPx` (returns closest corner or `null`). */
export function hitTestCornerHandle(tree, px, py, bounds, { gap = 0, radiusPx = 14 } = {}) {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  const corners = findBorderIntersections(tree, bounds, { gap });
  let best = null;
  for (const c of corners) {
    const d = Math.hypot(px - c.x, py - c.y);
    if (d <= radiusPx && (!best || d < best.d)) {
      best = { d, corner: c };
    }
  }
  return best ? best.corner : null;
}

/**
 * Resolve simultaneous 2D corner drag handles for all vertical & horizontal seams meeting at `corner`.
 * Every handle maps directly to an existing `(runId, index)` sibling pair in `tree` (zero refactor needed),
 * so the UI can resize both axes at 60fps in lockstep while snapping X and Y independently.
 */
export function resolveCornerDrag(tree, corner, { bounds = null, gap = 0, idPrefix = "space-wall" } = {}) {
  if (!tree || !corner) return { ok: false, reason: "missing" };
  const b = bounds && bounds.w > 0 && bounds.h > 0 ? bounds : { x: 0, y: 0, w: SPLIT_UNIT, h: SPLIT_UNIT };
  const g = Math.max(0, Number(gap) || 0);
  const nodeIdOf = (n) => (n.kind === "run" ? `${idPrefix}-run-${n.id}` : `${idPrefix}-leaf-${n.id}`);
  const { leaves: pxLeaves } = computeTreeRects(tree, b.x, b.y, b.w, b.h, g);

  const buildHandles = (seamList, dir) => {
    const isRow = dir === "row";
    const out = [];
    for (const s of seamList ?? []) {
      const hit = findSplitNode(tree, s.runId);
      if (!hit || hit.node.kind !== "run") continue;
      const a = hit.node.children?.[s.index];
      const bNode = hit.node.children?.[s.index + 1];
      if (!a || !bNode) continue;
      const runLeafIds = new Set(listTreeLeaves(hit.node).map((l) => l.id));
      const runBoxes = pxLeaves.filter((l) => runLeafIds.has(l.id));
      const seamGapPx = g * Math.max(0, hit.node.children.length - 1);
      let runSpanPx;
      if (runBoxes.length) {
        const rawSpan = isRow
          ? Math.max(...runBoxes.map((l) => l.x + l.w)) - Math.min(...runBoxes.map((l) => l.x))
          : Math.max(...runBoxes.map((l) => l.y + l.h)) - Math.min(...runBoxes.map((l) => l.y));
        runSpanPx = Math.max(120, rawSpan - seamGapPx);
      } else {
        const runSpanUnits = runSpanUnitsFor(tree, s.runId, dir);
        runSpanPx = Math.max(120, (runSpanUnits / SPLIT_UNIT) * (isRow ? b.w : b.h) - seamGapPx);
      }
      out.push({
        runId: s.runId,
        index: s.index,
        dir,
        aNodeId: nodeIdOf(a),
        bNodeId: nodeIdOf(bNode),
        startA: a.weight,
        startB: bNode.weight,
        pairTotal: a.weight + bNode.weight,
        runSpanPx,
        centerPx: isRow ? s.x + s.w / 2 : s.y + s.h / 2,
        segment: { x: s.x, y: s.y, w: Math.max(g, s.w), h: Math.max(g, s.h) },
      });
    }
    return out;
  };

  const vHandles = buildHandles(corner.vSeams, "row");
  const hHandles = buildHandles(corner.hSeams, "column");
  if (!vHandles.length && !hHandles.length) return { ok: false, reason: "missing" };
  return {
    ok: true,
    corner,
    vHandles,
    hHandles,
    segments: [...vHandles.map((h) => h.segment), ...hHandles.map((h) => h.segment)],
  };
}

/**
 * Convenience helper: plan + refactor + resize a seam in one atomic pure step (great for tests & keyboard resize).
 */
export function resizeLocalSeam(tree, runId, index, pointerCrossFrac, deltaUnits, { fullChain = false, minRatio = 0.12 } = {}) {
  const plan = findLocalResizePlan(tree, runId, index, pointerCrossFrac, { fullChain });
  if (!plan.ok) return { ok: false, reason: plan.reason };
  const resized = resizeTreePair(plan.refactoredTree, plan.targetRunId, plan.targetIndex, deltaUnits, minRatio);
  if (!resized.ok) return { ok: false, reason: resized.reason, plan };
  return { ok: true, tree: resized.tree, plan };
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

/** Return high-contrast foreground (`#ffffff` or `#111111`) for text rendered over `bgHex`. */
export function contrastTextOn(bgHex) {
  return isDarkHex(bgHex) ? "#ffffff" : "#111111";
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

const KNOWN_LAYOUT_NAMES = new Set(["auto", "focus", "2x2", "3x2", "2x2-right", "left-2x2", "top-3", "hero/3", "cols-3", "3cols"]);

function looksLikeLayoutSpec(raw) {
  const s = String(raw || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return false;
  if (KNOWN_LAYOUT_NAMES.has(s)) return true;
  if (/^\d+[x×]\d+$/.test(s)) return true;
  if (s.includes("|")) {
    return s.split("|").every((part) => /^\d+([x×]\d+)?$/.test(part));
  }
  return false;
}

/**
 * Parse a `nextCommand()` string, supporting both plain commands (`"toggle"`) and
 * parameterized CLI/agent commands:
 *   - `"set:2x2:ops,api,docs,web"` -> `{ name: "set", layoutSpec: "2x2", itemSpecs: ["ops","api","docs","web"] }`
 *   - `"set:2x2|1x1:A,B,C,D,empty"` -> `{ name: "set", layoutSpec: "2x2|1x1", itemSpecs: [...] }`
 *   - `"set:A,B,C,D"` -> `{ name: "set", layoutSpec: "auto", itemSpecs: ["A","B","C","D"] }`
 *   - `"save:Morning"` -> `{ name: "save", arg: "Morning" }`
 *   - `"preset:Morning"` -> `{ name: "preset", arg: "Morning" }`
 *   - `"focus:Trail API"` -> `{ name: "focus", arg: "Trail API" }`
 *   - `"theme:dark"` / `"theme:toggle"` -> `{ name: "theme", arg: "dark" }`
 */
export function parseWallCommand(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return { name: "", arg: "" };
  const colon = text.indexOf(":");
  if (colon < 0) return { name: text, arg: "" };
  const name = text.slice(0, colon).trim().toLowerCase();
  const rest = text.slice(colon + 1).trim();
  if (name !== "set" && name !== "show" && name !== "open") {
    return { name, arg: safeDecode(rest) };
  }
  const secondColon = rest.indexOf(":");
  if (secondColon >= 0) {
    const layoutSpec = safeDecode(rest.slice(0, secondColon).trim());
    const itemsRaw = rest.slice(secondColon + 1).trim();
    const itemSpecs = itemsRaw ? itemsRaw.split(",").map((s) => safeDecode(s.trim())) : [];
    return { name: "set", layoutSpec: layoutSpec || "auto", itemSpecs };
  }
  if (rest.includes(",")) {
    const itemSpecs = rest.split(",").map((s) => safeDecode(s.trim()));
    return { name: "set", layoutSpec: "auto", itemSpecs };
  }
  const decoded = safeDecode(rest);
  if (looksLikeLayoutSpec(decoded)) {
    return { name: "set", layoutSpec: decoded, itemSpecs: [] };
  }
  return { name: "set", layoutSpec: "1x1", itemSpecs: decoded ? [decoded] : [] };
}

/**
 * Build a normalized split tree + slot list from a layout expression such as
 * `"2x2"`, `"3x2"`, `"1x3"`, `"focus"`, `"auto"`, `"2x2|1x1"`, `"2x2|2x1"`,
 * `"1x1|2x2"`, `"hero/3"`, `"cols-3"`, or a saved snapshot name.
 */
export function buildTreeFromLayoutSpec(layoutSpec, slots = [], { size = null, snapshots = [] } = {}) {
  const raw = String(layoutSpec ?? "auto").trim();
  const norm = raw.toLowerCase().replace(/\s+/g, "");
  const cleanSlots = (slots ?? []).map((s) => ({ ...s }));

  // Check saved snapshots first by exact case-insensitive name
  const snapMatch = (snapshots ?? []).find((sn) => sn?.name && sn.name.trim().toLowerCase() === raw.toLowerCase());
  if (snapMatch) {
    return { ok: true, snapshotMatch: snapMatch };
  }

  // Known aliases to built-in templates
  const templateAlias = {
    "2x2-right": "2x2-right",
    "left-2x2": "left-2x2",
    "top-3": "top-3",
    "hero/3": "top-3",
    "cols-3": "cols-3",
    "3cols": "cols-3",
  }[norm];
  if (templateAlias) {
    const built = buildTemplateWall(templateAlias, cleanSlots);
    return built ? { ok: true, ...built, customTree: true } : { ok: false, reason: "invalid" };
  }

  if (norm === "auto" || norm === "focus") {
    const list = cleanSlots.length ? cleanSlots : [makeEmptySlot([])];
    const capped = list.slice(0, MAX_WALL_TILES);
    const tree = buildSplitTreeFromSlots(capped, { density: norm, size });
    return { ok: true, slots: capped, splitTree: tree, customTree: false, density: norm };
  }

  const ensureSlots = (needed) => {
    const out = cleanSlots.slice(0, needed);
    while (out.length < needed) out.push(makeEmptySlot(out));
    return out;
  };

  let leafSeq = 1;
  let runSeq = 2;
  const buildGridBlock = (cols, rows, slotSlice, weight) => {
    let cursor = 0;
    const rowNodes = [];
    for (let r = 0; r < rows; r++) {
      const cells = [];
      for (let c = 0; c < cols; c++) {
        const slot = slotSlice[cursor++];
        cells.push(makeSplitLeaf(slotKeyOf(slot), Math.round(SPLIT_UNIT / cols), `l${leafSeq++}`));
      }
      rowNodes.push(cells.length === 1 ? { ...cells[0], weight: Math.round(SPLIT_UNIT / rows) } : makeSplitRun("row", cells, Math.round(SPLIT_UNIT / rows), `r${runSeq++}`));
    }
    return rowNodes.length === 1 ? { ...rowNodes[0], weight } : makeSplitRun("column", rowNodes, weight, `r${runSeq++}`);
  };

  // Single CxR grid (e.g., 2x2, 3x2, 2x1, 1x3)
  const gridMatch = /^(\d+)[x×](\d+)$/.exec(norm);
  if (gridMatch) {
    const cols = Number(gridMatch[1]);
    const rows = Number(gridMatch[2]);
    const total = cols * rows;
    if (cols < 1 || rows < 1 || total > MAX_WALL_TILES) {
      return { ok: false, reason: "limit" };
    }
    const finalSlots = ensureSlots(total);
    const tree = normalizeSplitTree(collapseSplitTree(buildGridBlock(cols, rows, finalSlots, SPLIT_UNIT)));
    if (splitTreeDepth(tree) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
    return { ok: true, slots: finalSlots, splitTree: tree, customTree: !(cols === 2 && rows === 2) && !(cols === 3 && rows === 2) };
  }

  // Horizontal column composition with `|` (e.g., 2x2|1x1, 2x2|2x1, 1x2|2x2, 1x1|1x2|1x1)
  if (norm.includes("|")) {
    const parts = norm.split("|").filter(Boolean);
    const specs = [];
    let total = 0;
    for (const part of parts) {
      const m = /^(\d+)(?:[x×](\d+))?$/.exec(part);
      if (!m) return { ok: false, reason: "syntax" };
      const cols = m[2] ? Number(m[1]) : 1;
      const rows = m[2] ? Number(m[2]) : Number(m[1]);
      if (cols < 1 || rows < 1) return { ok: false, reason: "syntax" };
      specs.push({ cols, rows, count: cols * rows });
      total += cols * rows;
    }
    if (!specs.length || total > MAX_WALL_TILES) return { ok: false, reason: "limit" };
    const finalSlots = ensureSlots(total);
    const totalColWeight = specs.reduce((acc, sp) => acc + sp.cols, 0) || 1;
    let cursor = 0;
    const colNodes = specs.map((sp) => {
      const slice = finalSlots.slice(cursor, (cursor += sp.count));
      const w = Math.max(1, Math.round((sp.cols / totalColWeight) * SPLIT_UNIT));
      return buildGridBlock(sp.cols, sp.rows, slice, w);
    });
    const root = colNodes.length === 1 ? colNodes[0] : makeSplitRun("row", colNodes, SPLIT_UNIT, "r1");
    const tree = normalizeSplitTree(collapseSplitTree(root));
    if (splitTreeDepth(tree) > MAX_SPLIT_DEPTH) return { ok: false, reason: "depth" };
    return { ok: true, slots: finalSlots, splitTree: tree, customTree: true };
  }

  return { ok: false, reason: "syntax" };
}

/**
 * Resolve human/agent space specifiers into concrete live wall slots:
 *   - `"empty"` / `"_"` / `"-"` -> inline empty placeholder tile
 *   - `"Trail API"` -> space by exact ID, exact name, prefix, or substring (case-insensitive)
 *   - `"api@box2"` -> space filtered to machine `box2` (`@local` for this machine)
 *   - `"Compass/Nova"` or `"Compass#t1"` -> space targeting a specific tab/callsign or terminal address
 *   - Repeating the same space with different tabs automatically emits a `perTerminal: true` sibling tile!
 *   - Bare agent callsign (`"Nova"`) or terminal address (`"t1"`) also resolves cleanly.
 */
export function resolveSpaceSpecList(
  itemSpecs,
  spaceList,
  paneList,
  agentList,
  labels = new Map(),
  { mergeByName = true } = {},
) {
  const groups = groupSpacesForWall(spaceList ?? [], { mergeByName });
  const result = [];
  const unmatched = [];
  const usedSpaceKeys = new Set();

  const allTerminalEntries = [];
  for (const sp of spaceList ?? []) {
    for (const rawItem of terminalsForSpace(sp, paneList ?? [], agentList ?? [])) {
      const labeled = labelTab(rawItem, labels);
      allTerminalEntries.push({ space: sp, item: labeled });
    }
  }

  const pickTabInSpaces = (candSpaces, tabQuery, hashTerm) => {
    const items = terminalsForGroup(candSpaces, paneList ?? [], agentList ?? []).map((it) => labelTab(it, labels));
    if (!items.length) return null;
    if (hashTerm) {
      const exactTerm = items.find((i) => i.terminal.toLowerCase() === hashTerm.toLowerCase());
      if (exactTerm) return exactTerm;
    }
    if (tabQuery) {
      const tq = tabQuery.toLowerCase();
      const labelNameOf = (i) => (labels.get(i.terminal)?.name || "").toLowerCase();
      return (
        items.find((i) => labelNameOf(i) === tq) ??
        items.find((i) => (i.tabName || "").toLowerCase() === tq) ??
        items.find((i) => labelNameOf(i).includes(tq) || (i.tabName || "").toLowerCase().includes(tq)) ??
        items[0]
      );
    }
    const leadAddr = leadTerminalForGroup(candSpaces, paneList ?? [], agentList ?? []);
    return items.find((i) => i.terminal === leadAddr) ?? items[0];
  };

  for (const rawSpec of itemSpecs ?? []) {
    const spec = String(rawSpec ?? "").trim();
    if (!spec || spec.toLowerCase() === "empty" || spec === "_" || spec === "-") {
      result.push(makeEmptySlot(result));
      continue;
    }

    // Parse optional #terminal, /tab, and @machine qualifiers
    let base = spec;
    let hashTerm = "";
    let tabQuery = "";
    let machineFilter = null;

    const hashIdx = base.indexOf("#");
    if (hashIdx >= 0) {
      hashTerm = base.slice(hashIdx + 1).trim();
      base = base.slice(0, hashIdx).trim();
    }
    const slashIdx = base.indexOf("/");
    if (slashIdx >= 0) {
      tabQuery = base.slice(slashIdx + 1).trim();
      base = base.slice(0, slashIdx).trim();
    }
    const atIdx = base.lastIndexOf("@");
    if (atIdx > 0) {
      machineFilter = base.slice(atIdx + 1).trim().toLowerCase();
      base = base.slice(0, atIdx).trim();
    }

    const q = base.toLowerCase();
    const matchesMachine = (sp) => {
      if (machineFilter === null) return true;
      const m = (sp.machine || "").toLowerCase();
      if (machineFilter === "local" || machineFilter === "this") return m === "";
      return m === machineFilter;
    };

    // Match against merged groups (unless machineFilter narrows to a specific machine)
    let matchedGroup = null;
    let matchedSpaces = null;
    if (machineFilter !== null) {
      const filtered = (spaceList ?? []).filter(matchesMachine);
      const spHit =
        filtered.find((s) => s.id.toLowerCase() === q) ??
        filtered.find((s) => (s.name || "").toLowerCase() === q) ??
        filtered.find((s) => (s.name || "").toLowerCase().startsWith(q)) ??
        filtered.find((s) => (s.name || "").toLowerCase().includes(q));
      if (spHit) {
        matchedSpaces = [spHit];
        matchedGroup = { key: spHit.id, name: spHit.name, spaceIds: [spHit.id] };
      }
    } else {
      const grpHit =
        groups.find((g) => g.spaceIds.some((id) => id.toLowerCase() === q)) ??
        groups.find((g) => g.name.toLowerCase() === q) ??
        groups.find((g) => g.name.toLowerCase().startsWith(q)) ??
        groups.find((g) => g.name.toLowerCase().includes(q));
      if (grpHit) {
        matchedGroup = grpHit;
        matchedSpaces = grpHit.spaces;
      }
    }

    if (matchedGroup && matchedSpaces?.length) {
      const chosenItem = pickTabInSpaces(matchedSpaces, tabQuery, hashTerm);
      if (chosenItem) {
        const key = matchedGroup.key;
        if (usedSpaceKeys.has(key)) {
          // Same space requested twice -> side-by-side perTerminal tile!
          result.push({
            key: `term:${chosenItem.terminal}`,
            name: matchedGroup.name,
            spaceId: chosenItem.spaceId ?? matchedGroup.spaceIds[0],
            spaceIds: matchedGroup.spaceIds,
            terminal: chosenItem.terminal,
            perTerminal: true,
          });
        } else {
          usedSpaceKeys.add(key);
          const slot = {
            spaceId: chosenItem.spaceId ?? matchedGroup.spaceIds[0],
            terminal: chosenItem.terminal,
          };
          if (mergeByName || matchedGroup.spaceIds.length > 1 || machineFilter === null) {
            slot.key = key;
            slot.name = matchedGroup.name;
            slot.spaceIds = matchedGroup.spaceIds;
          }
          result.push(slot);
        }
        continue;
      }
    }

    // Fallback: bare agent callsign or bare terminal address (e.g. "Nova" or "t1")
    const termHit =
      allTerminalEntries.find((e) => e.item.terminal.toLowerCase() === spec.toLowerCase()) ??
      allTerminalEntries.find((e) => (labels.get(e.item.terminal)?.name || "").toLowerCase() === q) ??
      allTerminalEntries.find((e) => (e.item.tabName || "").toLowerCase() === q);
    if (termHit) {
      const sp = termHit.space;
      const grp = groups.find((g) => g.spaceIds.includes(sp.id));
      const key = grp?.key ?? sp.id;
      if (usedSpaceKeys.has(key)) {
        result.push({
          key: `term:${termHit.item.terminal}`,
          name: grp?.name ?? sp.name,
          spaceId: sp.id,
          spaceIds: grp?.spaceIds ?? [sp.id],
          terminal: termHit.item.terminal,
          perTerminal: true,
        });
      } else {
        usedSpaceKeys.add(key);
        result.push({
          key,
          name: grp?.name ?? sp.name,
          spaceId: sp.id,
          spaceIds: grp?.spaceIds ?? [sp.id],
          terminal: termHit.item.terminal,
        });
      }
      continue;
    }

    unmatched.push(spec);
    result.push(makeEmptySlot(result));
  }

  return { slots: result, unmatched };
}

/**
 * Pick a Herdr theme name from `allThemes` (`themes()`) given a selector:
 *   - `"toggle"`: flips light <-> dark (prefers `"paper"` / `"graphite"`)
 *   - `"light"` / `"dark"`: prefers `"paper"` / `"graphite"`, else first matching theme
 *   - exact or substring name match (supports built-in and custom `themes/*.json`)
 */
export function pickThemeName(allThemes, currentBgHex, selector = "toggle") {
  const list = Array.isArray(allThemes) ? allThemes : [];
  const q = String(selector ?? "toggle").trim().toLowerCase();
  const curDark = isDarkHex(currentBgHex);

  const pickByLight = (wantLight) => {
    const preferred = wantLight ? "paper" : "graphite";
    const exact = list.find((th) => String(th?.name || "").toLowerCase() === preferred);
    if (exact) return exact.name;
    const any = list.find((th) => Boolean(th?.light) === wantLight);
    return any?.name ?? preferred;
  };

  if (!q || q === "toggle") return pickByLight(curDark);
  if (q === "light") return pickByLight(true);
  if (q === "dark") return pickByLight(false);

  const exact = list.find((th) => String(th?.name || "").toLowerCase() === q);
  if (exact) return exact.name;
  const sub = list.find((th) => String(th?.name || "").toLowerCase().includes(q));
  return sub?.name ?? null;
}

/**
 * Construct the wall slot for a newly spawned space (`space.new`).
 * When Merge-by-name is on and `space.new` inherits the focused terminal's folder
 * (producing the same auto-name as a space already on the wall), keep the newly
 * spawned space in its own `isolated: true` tile (`space:<id>`) instead of colliding
 * with and collapsing into the existing same-name tile!
 */
export function makeSpawnedSpaceSlot(space, terminal, existingSlots, spaceList, { mergeByName = true } = {}) {
  if (!space?.id || !terminal) return null;
  const groups = groupSpacesForWall(spaceList ?? [space], { mergeByName });
  const grp = groups.find((g) => g.spaceIds.includes(space.id));
  const candidateKey = grp ? grp.key : space.id;
  const collidesOnWall = (existingSlots ?? []).some((s) => !s?.empty && slotKeyOf(s) === candidateKey);
  if (collidesOnWall) {
    return {
      key: `space:${space.id}`,
      name: space.name,
      spaceId: space.id,
      spaceIds: [space.id],
      terminal,
      isolated: true,
    };
  }
  return grp
    ? { key: grp.key, name: grp.name, spaceId: grp.spaceIds[0], spaceIds: grp.spaceIds, terminal }
    : { spaceId: space.id, spaceIds: [space.id], terminal };
}

/**
 * Pick a readable, case-insensitively unique default name for a new space across all machines.
 * Uses the focused folder's basename when sensible (e.g. `"ops"` -> `"ops 2"` if taken),
 * falling back to `"space"` / `"space 2"` when no basename is available.
 */
export function suggestUniqueSpaceName(spaceList, cwdOrHint = "") {
  const taken = new Set((spaceList ?? []).map((s) => normalizeSpaceName(s?.name)).filter(Boolean));
  const cleaned = String(cwdOrHint ?? "")
    .trim()
    .replace(/[\\/]+$/, "");
  const parts = cleaned.split(/[\\/]+/).filter(Boolean);
  let base = parts.length ? parts[parts.length - 1] : "";
  if (!base || /^[a-z]:$/i.test(base)) base = "space";
  base = base.slice(0, 26).trim() || "space";
  if (!taken.has(normalizeSpaceName(base))) return base;
  const stem = base.replace(/\s+\d+$/, "").trim() || base;
  let n = 2;
  while (taken.has(normalizeSpaceName(`${stem} ${n}`))) n++;
  return `${stem} ${n}`;
}

/**
 * Pick the next agent needing attention: cycles blocked agents first, then triaged done/unread agents.
 * Respects Lounge Attention Triage (Settle, Snooze, 2s done-debounce, Mark Unread) and skips pinned-only
 * idle entries. Returns null if no agent currently needs attention.
 */
export function nextAttentionTarget(
  agentList,
  currentTerminal,
  { triageMap = null, doneSinceMap = null, nowMs = Date.now(), doneGraceMs = 2000 } = {},
) {
  const list = Array.isArray(agentList) ? agentList : [];
  const blocked = [];
  const attention = [];
  for (const a of list) {
    if (!a) continue;
    const tr = evaluateAgentTriage(a, triageMap?.[a.address], nowMs, {
      doneGraceMs,
      doneSinceMs: doneSinceMap?.[a.address],
    });
    if (tr.effectiveStatus === "blocked") {
      blocked.push(a);
    } else if (tr.needsAttention) {
      attention.push(a);
    }
  }
  if (blocked.length) return cycleAttention(blocked, currentTerminal);
  if (attention.length) return cycleAttention(attention, currentTerminal);
  return null;
}

/**
 * Compute how many tab pills fit comfortably inside a tile header of `tileWidthPx`
 * after reserving space for the space title, new-tab `+` button, and right-side actions.
 */
export function pillBudgetForWidth(tileWidthPx, { merged = false, remoteChip = false } = {}) {
  const width = Number(tileWidthPx);
  if (!Number.isFinite(width) || width <= 0) return merged ? 4 : 4;
  const reserved = (merged ? 300 : 250) + (remoteChip ? 52 : 0);
  const avail = Math.max(0, width - reserved);
  const perPill = merged ? 104 : 108;
  return Math.max(1, Math.min(24, Math.floor(avail / perPill) || 1));
}

/**
 * Estimate a single tab pill's rendered pixel width (including inter-pill gap) from its label length.
 */
export function estimateTabPillWidth(labelLen, { selected = false, showElapsed = false, hasClose = false } = {}) {
  const chars = Math.max(1, Math.min(18, Math.trunc(Number(labelLen) || 4)));
  return Math.ceil(48 + chars * 7.2 + (selected && showElapsed ? 28 : 0) + (hasClose ? 18 : 0));
}

/**
 * Compute per-group visible tab caps from actual available strip width so tiles only collapse
 * into `+N ▾` overflow when horizontal space actually runs out.
 */
export function fitTabBudgetsForWidth(availablePx, groups, { activeGroupIdx = -1, showElapsed = false, overflowBtnPx = 48 } = {}) {
  const list = Array.isArray(groups) ? groups : [];
  if (!list.length) return [];
  const avail = Math.max(0, Number(availablePx) || 0);
  const multi = list.length > 1;
  const groupChromePx = (g, idx) => {
    if (!multi) return 0;
    const lbl = Math.max(2, Math.min(14, Math.trunc(Number(g?.labelLen) || 5)));
    return (idx > 0 ? 9 : 0) + 18 + Math.ceil(lbl * 6.8) + 8;
  };
  const pillWidths = list.map((g) =>
    (g?.items ?? []).map((it) =>
      estimateTabPillWidth(it?.labelLen ?? 6, {
        selected: Boolean(it?.selected),
        showElapsed,
        hasClose: Boolean(it?.hasClose),
      }),
    ),
  );

  let totalAll = 0;
  for (let i = 0; i < list.length; i++) {
    totalAll += groupChromePx(list[i], i);
    for (const w of pillWidths[i]) totalAll += w;
  }
  if (totalAll <= avail) return list.map((g) => (g?.items ?? []).length);

  const sizes = pillWidths.map((ws) => ws.length);
  const alloc = sizes.map((n) => (n > 0 ? 1 : 0));

  const costFor = (counts) => {
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      total += groupChromePx(list[i], i);
      const ws = pillWidths[i];
      const cap = counts[i];
      if (!ws.length || cap <= 0) continue;
      if (cap >= ws.length) {
        for (const w of ws) total += w;
      } else {
        const activeIdx = (list[i]?.items ?? []).findIndex((it) => it?.selected);
        if (activeIdx >= cap) {
          for (let j = 0; j < cap - 1; j++) total += ws[j];
          total += ws[activeIdx];
        } else {
          for (let j = 0; j < cap; j++) total += ws[j];
        }
        total += overflowBtnPx;
      }
    }
    return total;
  };

  for (;;) {
    let best = -1;
    for (let i = 0; i < sizes.length; i++) {
      if (alloc[i] >= sizes[i]) continue;
      if (
        best < 0 ||
        alloc[i] < alloc[best] ||
        (alloc[i] === alloc[best] && i === activeGroupIdx && best !== activeGroupIdx)
      ) {
        best = i;
      }
    }
    if (best < 0) break;
    const trial = [...alloc];
    trial[best] += 1;
    if (costFor(trial) <= avail) {
      alloc[best] += 1;
    } else {
      let fittedOther = false;
      for (let i = 0; i < sizes.length; i++) {
        if (i === best || alloc[i] >= sizes[i]) continue;
        const alt = [...alloc];
        alt[i] += 1;
        if (costFor(alt) <= avail) {
          alloc[i] += 1;
          fittedOther = true;
          break;
        }
      }
      if (!fittedOther) break;
    }
  }
  return alloc;
}

/**
 * Water-fill pill budget across merged machine groups so smaller machines
 * never waste unused pill slots while larger machines overflow needlessly.
 */
export function distributeMachinePillBudgets(groupSizes, totalBudget, activeGroupIdx = -1) {
  const sizes = (groupSizes ?? []).map((n) => Math.max(0, Math.trunc(Number(n) || 0)));
  if (!sizes.length) return [];
  const budget = Math.max(sizes.filter((n) => n > 0).length, Math.trunc(Number(totalBudget) || 0));
  const alloc = sizes.map((n) => (n > 0 ? 1 : 0));
  let used = alloc.reduce((a, b) => a + b, 0);
  while (used < budget) {
    let best = -1;
    for (let i = 0; i < sizes.length; i++) {
      if (alloc[i] >= sizes[i]) continue;
      if (
        best < 0 ||
        alloc[i] < alloc[best] ||
        (alloc[i] === alloc[best] && i === activeGroupIdx && best !== activeGroupIdx)
      ) {
        best = i;
      }
    }
    if (best < 0) break;
    alloc[best] += 1;
    used += 1;
  }
  return alloc;
}

/**
 * Summarize the highest-priority status among tabs hidden behind a tile's `+N ▾` overflow pill.
 * Priority: blocked > done > working > null.
 */
export function hiddenUrgentStatus(allItems, shownItems = []) {
  const shownSet = new Set((shownItems ?? []).map((it) => it?.terminal).filter(Boolean));
  let blocked = 0;
  let done = 0;
  let working = 0;
  let hiddenCount = 0;
  for (const it of allItems ?? []) {
    if (!it || (it.terminal && shownSet.has(it.terminal))) continue;
    hiddenCount += 1;
    if (it.status === "blocked") blocked += 1;
    else if (it.status === "done") done += 1;
    else if (it.status === "working") working += 1;
  }
  const status = blocked > 0 ? "blocked" : done > 0 ? "done" : working > 0 ? "working" : null;
  return { status, blocked, done, working, hiddenCount };
}

/**
 * Step forward (+1) or backward (-1) through a tile's ordered tab list with wraparound.
 */
export function cycleSlotTerminal(items, currentTerminal, delta = 1) {
  const list = (items ?? []).filter((it) => it?.terminal);
  if (!list.length) return null;
  if (list.length === 1) return list[0].terminal;
  const step = Math.trunc(Number(delta) || 1) || 1;
  const idx = list.findIndex((it) => it.terminal === currentTerminal);
  if (idx < 0) return step >= 0 ? list[0].terminal : list[list.length - 1].terminal;
  const nextIdx = (((idx + step) % list.length) + list.length) % list.length;
  return list[nextIdx].terminal;
}

/**
 * Filter and rank Quick Jump entries (agents, tabs, spaces) against a multi-token query.
 * Every whitespace-separated token must match at least one searchable field.
 */
export function filterQuickJumpItems(entries, query = "") {
  const list = Array.isArray(entries) ? entries : [];
  const raw = String(query ?? "").trim().toLowerCase();
  if (!raw) return [...list];
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [...list];

  const statusRank = (st) => (st === "blocked" ? 0 : st === "done" ? 1 : st === "working" ? 2 : st === "idle" ? 3 : 4);
  const kindRank = (k) => (k === "agent" ? 0 : k === "space" ? 1 : 2);
  const scored = [];

  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!entry) continue;
    const name = String(entry.name || "").toLowerCase();
    const tabName = String(entry.tabName || "").toLowerCase();
    const spaceName = String(entry.spaceName || "").toLowerCase();
    const info = String(entry.info || "").toLowerCase();
    const machine = String(entry.machine || "").toLowerCase();
    const program = String(entry.program || "").toLowerCase();
    const title = String(entry.title || "").toLowerCase();
    const status = String(entry.status === "blocked" ? "blocked needs you" : entry.status || "").toLowerCase();
    const haystack = `${name} ${tabName} ${spaceName} ${info} ${machine} ${program} ${title} ${status}`;

    let score = 0;
    let matched = true;
    for (const tok of tokens) {
      if (!haystack.includes(tok)) {
        matched = false;
        break;
      }
      if (name === tok || (tabName && tabName === tok)) score += 120;
      else if (spaceName === tok) score += 95;
      else if (name.startsWith(tok) || (tabName && tabName.startsWith(tok))) score += 75;
      else if (spaceName.startsWith(tok)) score += 55;
      else if (name.includes(tok) || (tabName && tabName.includes(tok))) score += 40;
      else if (spaceName.includes(tok)) score += 32;
      else if (machine.startsWith(tok)) score += 28;
      else if (info.includes(tok) || program.includes(tok) || status.includes(tok)) score += 22;
      else score += 12;
    }
    if (!matched) continue;
    if (name === raw || (tabName && tabName === raw)) score += 80;
    else if (name.startsWith(raw) || (tabName && tabName.startsWith(raw))) score += 40;
    scored.push({ entry, score, idx: i });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const kr = kindRank(a.entry.kind) - kindRank(b.entry.kind);
    if (kr !== 0) return kr;
    const sr = statusRank(a.entry.status) - statusRank(b.entry.status);
    if (sr !== 0) return sr;
    return a.idx - b.idx;
  });
  return scored.map((s) => s.entry);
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

// ── Background 0px helper mods, Quota dashboard, and Titlebar stage helpers ──

/**
 * Collect non-wall 0px background helper blocks (e.g. desktop-notifications,
 * quota-feed, stage-feed) from a Herdr layout tree so Space Wall keeps them
 * mounted while active.
 */
export function extractZeroPxMods(rootNode, excludeModId = "space-wall") {
  const out = [];
  const seen = new Set();
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "block" &&
      node.size?.px === 0 &&
      typeof node.content?.mod === "string" &&
      node.content.mod &&
      node.content.mod !== excludeModId
    ) {
      const key = `${node.id ?? ""}:${node.content.mod}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          id: node.id || `${node.content.mod}-bg`,
          type: "block",
          size: { px: 0 },
          content: node.content.props
            ? { mod: node.content.mod, props: { ...node.content.props } }
            : { mod: node.content.mod },
        });
      }
      return;
    }
    for (const child of node.children ?? []) walk(child);
  }
  walk(rootNode);
  return out;
}

export function formatQuotaCountdown(resetsEpoch, nowMs = Date.now()) {
  if (resetsEpoch === null || resetsEpoch === undefined || !Number.isFinite(Number(resetsEpoch))) {
    return "—";
  }
  const sec = Math.floor(Number(resetsEpoch) - nowMs / 1000);
  if (sec <= 0) return "resetting";
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hrs > 0) parts.push(`${hrs}h`);
  if (mins > 0 || !parts.length) parts.push(`${mins}m`);
  return `in ${parts.slice(0, 2).join(" ")}`;
}

export function formatQuotaResetLocal(resetsEpoch) {
  if (resetsEpoch === null || resetsEpoch === undefined || !Number.isFinite(Number(resetsEpoch))) {
    return "";
  }
  const d = new Date(Number(resetsEpoch) * 1000);
  if (Number.isNaN(d.getTime())) return "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const h24 = d.getHours();
  const ap = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${days[d.getDay()]} ${h12}:${mm} ${ap}`;
}

export function formatAgeShort(epochSec, nowMs = Date.now()) {
  if (epochSec === null || epochSec === undefined || !Number.isFinite(Number(epochSec))) return "";
  const sec = Math.max(0, Math.floor(nowMs / 1000 - Number(epochSec)));
  if (sec < 45) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export function resolveLiveQuotaWindow(win, nowMs = Date.now()) {
  if (!win || typeof win !== "object") return null;
  const resetsEpoch =
    win.resets_epoch !== null && win.resets_epoch !== undefined && Number.isFinite(Number(win.resets_epoch))
      ? Number(win.resets_epoch)
      : null;
  const expired = Boolean(win.expired) || (resetsEpoch !== null && resetsEpoch * 1000 <= nowMs);
  let remaining =
    win.remaining_pct !== null && win.remaining_pct !== undefined && Number.isFinite(Number(win.remaining_pct))
      ? Number(win.remaining_pct)
      : win.used_pct !== null && win.used_pct !== undefined && Number.isFinite(Number(win.used_pct))
        ? 100 - Number(win.used_pct)
        : null;
  let used =
    win.used_pct !== null && win.used_pct !== undefined && Number.isFinite(Number(win.used_pct))
      ? Number(win.used_pct)
      : remaining !== null
        ? 100 - remaining
        : null;
  if (expired) {
    remaining = 100;
    used = 0;
  }
  if (remaining !== null) remaining = Math.max(0, Math.min(100, Math.round(remaining * 10) / 10));
  if (used !== null) used = Math.max(0, Math.min(100, Math.round(used * 10) / 10));
  const tone =
    remaining === null ? "stale" : remaining <= 15 ? "crit" : remaining <= 35 ? "warn" : "ok";
  return {
    id: String(win.id ?? ""),
    label: String(win.label ?? win.id ?? "Limit"),
    remainingPct: remaining,
    usedPct: used,
    resetsEpoch,
    expired,
    secondary: Boolean(win.secondary),
    delta1h: Number.isFinite(Number(win.delta_1h)) ? Number(win.delta_1h) : null,
    tone,
  };
}

/**
 * Summarize `shared("space-wall.quota")` into compact bottom-right pills.
 * Picks the tightest (lowest remaining %) primary window per provider.
 */
export function summarizeQuotaBadges(quotaPayload, nowMs = Date.now()) {
  const providers = Array.isArray(quotaPayload?.providers) ? quotaPayload.providers : [];
  const badges = [];
  for (const prov of providers) {
    if (!prov || typeof prov !== "object") continue;
    const rawWins = Array.isArray(prov.windows) ? prov.windows : [];
    const liveWins = rawWins.map((w) => resolveLiveQuotaWindow(w, nowMs)).filter(Boolean);
    const primaryWins = liveWins.filter((w) => !w.secondary && w.remainingPct !== null);
    const pool = primaryWins.length ? primaryWins : liveWins.filter((w) => w.remainingPct !== null);
    const tightest = pool.length
      ? pool.reduce((best, cur) => (cur.remainingPct < best.remainingPct ? cur : best), pool[0])
      : null;

    const short = String(prov.short || prov.id || "?").slice(0, 4).toUpperCase();
    const label = String(prov.label || short);
    const accent = typeof prov.accent === "string" && /^#[0-9a-f]{6}$/i.test(prov.accent) ? prov.accent : "#64748b";
    const tipLines = [`${label}${prov.meta ? ` (${prov.meta})` : ""}`];
    if (liveWins.length) {
      for (const w of liveWins) {
        if (w.secondary && w.remainingPct === 100 && w.resetsEpoch === null) continue;
        const resetBit = w.resetsEpoch ? ` · resets ${formatQuotaResetLocal(w.resetsEpoch)} (${formatQuotaCountdown(w.resetsEpoch, nowMs)})` : "";
        tipLines.push(`  ${w.label}: ${Math.round(w.remainingPct ?? 0)}% left (${Math.round(w.usedPct ?? 0)}% used)${resetBit}`);
      }
    } else {
      tipLines.push("  No data yet — click to refresh");
    }

    badges.push({
      id: String(prov.id || short.toLowerCase()),
      short,
      label,
      accent,
      status: String(prov.status || (tightest ? "ok" : "stale")),
      remainingPct: tightest ? Math.round(tightest.remainingPct) : null,
      usedPct: tightest ? Math.round(tightest.usedPct) : null,
      windowId: tightest?.id ?? null,
      resetsEpoch: tightest?.resetsEpoch ?? null,
      tone: tightest ? tightest.tone : "stale",
      windows: liveWins,
      meta: prov.meta ? String(prov.meta) : null,
      source: prov.source ? String(prov.source) : "",
      observedEpoch: Number.isFinite(Number(prov.observed_epoch)) ? Number(prov.observed_epoch) : null,
      tooltip: tipLines.join("\n"),
    });
  }
  return badges;
}

/**
 * Deterministic frame selector for `shared("space-wall.stage")` acts.
 * Enforces reducedMotion (`still` frame) and calm inter-loop `pause_ms` rests.
 */
export function selectStageFrame(act, elapsedMs = 0, { reducedMotion = false } = {}) {
  if (!act || typeof act !== "object") return null;
  const frames = Array.isArray(act.frames) && act.frames.length ? act.frames : null;
  const still = act.still || (frames ? frames[0] : null);
  if (!still) return null;
  if (reducedMotion || !frames || frames.length <= 1) return still;

  const fps = Math.max(0.5, Math.min(8, Number(act.fps) || 2));
  const frameMs = Math.round(1000 / fps);
  const pauseMs = Math.max(0, Math.min(60000, Number(act.pause_ms) || 0));
  const activeMs = frames.length * frameMs;
  const cycleMs = activeMs + pauseMs;
  if (cycleMs <= 0) return still;

  const t = ((Math.floor(Number(elapsedMs) || 0) % cycleMs) + cycleMs) % cycleMs;
  if (t >= activeMs) return still;
  const idx = Math.min(frames.length - 1, Math.floor(t / frameMs));
  return frames[idx] ?? still;
}

/**
 * Merge consecutive identical-color pixels in a row into run-length spans
 * so GPUI renders pixel-art flipbooks with minimal element overhead.
 */
export function compressPixelRuns(row, palette = {}) {
  const str = String(row ?? "");
  const runs = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const color = typeof palette[ch] === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(palette[ch]) ? palette[ch] : null;
    const prev = runs[runs.length - 1];
    if (prev && prev.color === color) {
      prev.len += 1;
    } else {
      runs.push({ color, len: 1 });
    }
  }
  return runs;
}

// ── v1.11.0: Sticky Quick Jump, Constellations, Visit/Compare, Triage, Telemetry & Ground Control ──

/**
 * Resolve Quick Jump selection by stable `entry.key` so live urgency reorders
 * never launch a different agent when the user presses Enter.
 */
export function resolveQuickJumpSelection(filtered, selectedKey = null, fallbackIdx = 0) {
  const list = Array.isArray(filtered) ? filtered : [];
  if (!list.length) return { index: 0, key: null, item: null, disappeared: Boolean(selectedKey) };
  if (selectedKey) {
    const exactIdx = list.findIndex((it) => it?.key === selectedKey);
    if (exactIdx >= 0) {
      return { index: exactIdx, key: selectedKey, item: list[exactIdx], disappeared: false };
    }
    const clamped = Math.max(0, Math.min(Number(fallbackIdx) || 0, list.length - 1));
    return { index: clamped, key: list[clamped]?.key ?? null, item: list[clamped], disappeared: true };
  }
  const clamped = Math.max(0, Math.min(Number(fallbackIdx) || 0, list.length - 1));
  return { index: clamped, key: list[clamped]?.key ?? null, item: list[clamped], disappeared: false };
}

/**
 * Constellations: returns true if a tab/agent/space item matches a starred query.
 */
export function matchConstellation(query, item) {
  const q = String(query ?? "").trim();
  if (!q || !item) return false;
  return filterQuickJumpItems([item], q).length > 0;
}

/**
 * Push a visited terminal onto a bounded Back/Forward navigation ring.
 */
export function pushFocusHistory(history, entry, maxLen = 24) {
  const term = entry?.terminal;
  if (!term) return history ?? { entries: [], index: -1 };
  const curEntries = Array.isArray(history?.entries) ? history.entries : [];
  const curIdx = Number.isInteger(history?.index) ? history.index : curEntries.length - 1;
  const current = curIdx >= 0 && curIdx < curEntries.length ? curEntries[curIdx] : null;
  if (current && current.terminal === term) {
    return { entries: curEntries, index: curIdx };
  }
  const trimmed = curEntries.slice(0, Math.max(0, curIdx + 1));
  trimmed.push({ terminal: term, spaceId: entry.spaceId ?? null });
  const capped = trimmed.slice(-Math.max(2, maxLen));
  return { entries: capped, index: capped.length - 1 };
}

/**
 * Step Back (-1) or Forward (+1) through focus history, skipping dead terminals.
 */
export function stepFocusHistory(history, delta, liveTerminals) {
  const entries = Array.isArray(history?.entries) ? history.entries : [];
  if (!entries.length) return { target: null, history: { entries: [], index: -1 } };
  const liveSet = liveTerminals instanceof Set ? liveTerminals : new Set(liveTerminals ?? []);
  const step = delta < 0 ? -1 : 1;
  let idx = Number.isInteger(history?.index) ? history.index : entries.length - 1;
  while (true) {
    idx += step;
    if (idx < 0 || idx >= entries.length) {
      return { target: null, history };
    }
    const cand = entries[idx];
    if (cand?.terminal && (!liveSet.size || liveSet.has(cand.terminal))) {
      return { target: cand, history: { entries, index: idx } };
    }
  }
}

/**
 * Build a non-destructive "Visit" layout borrowing an empty tile first,
 * otherwise the focused tile, while preserving a single Return snapshot.
 */
export function buildVisitState(saved, targetSlot, { focusedSlotKey = null, focusTerminal = null, label = "" } = {}) {
  if (!saved?.slots?.length || !targetSlot) return null;
  const returnTo = saved.visitReturnTo ?? {
    slots: saved.slots.map((s) => ({ ...s })),
    splitTree: cloneSplitTree(saved.splitTree),
    customTree: Boolean(saved.customTree),
    maximizedKey: saved.maximizedKey ?? null,
    focusTerminal: focusTerminal ?? null,
    mode: saved.mode ?? "spaces",
  };

  const targetKey = slotKeyOf(targetSlot);
  const existingIdx = saved.slots.findIndex((s) => slotKeyOf(s) === targetKey);
  if (existingIdx >= 0) {
    const nextSlots = switchCardTerminal(saved.slots, existingIdx, targetSlot.terminal).map((s) => ({ ...s }));
    return {
      slots: nextSlots,
      splitTree: cloneSplitTree(saved.splitTree),
      customTree: Boolean(saved.customTree),
      maximizedKey: null,
      visitReturnTo: returnTo,
      visitBanner: label || `Visiting ${targetSlot.name || "agent"}`,
    };
  }

  let borrowIdx = saved.slots.findIndex((s) => s.empty);
  if (borrowIdx < 0 && focusedSlotKey) {
    borrowIdx = saved.slots.findIndex((s) => slotKeyOf(s) === focusedSlotKey);
  }
  if (borrowIdx < 0) borrowIdx = saved.slots.length - 1;

  const borrowedKey = slotKeyOf(saved.slots[borrowIdx]);
  const nextSlots = saved.slots.map((s, i) => (i === borrowIdx ? { ...targetSlot } : { ...s }));
  // Only the borrowed tile's name changes, so every size stays as it was. Without a matching tile the caller builds
  // a fresh tree from the slots.
  const leaf = listTreeLeaves(saved.splitTree).find((l) => l.slotKey === borrowedKey);
  const swapped = leaf ? replaceLeafSlotKey(saved.splitTree, leaf.id, targetKey) : null;
  const nextTree = swapped?.ok ? swapped.tree : null;
  return {
    slots: nextSlots,
    splitTree: nextTree,
    customTree: Boolean(saved.customTree),
    maximizedKey: null,
    visitReturnTo: returnTo,
    visitBanner: label || `Visiting ${targetSlot.name || "agent"}`,
  };
}

/**
 * Build a temporary 50/50 side-by-side "Compare Two" wall for any two agents
 * (even two tabs in the same space), with one-click Back restore.
 */
export function buildCompareState(saved, slotA, slotB, { focusTerminal = null, label = "" } = {}) {
  if (!saved?.slots?.length || !slotA || !slotB) return null;
  const returnTo = saved.visitReturnTo ?? {
    slots: saved.slots.map((s) => ({ ...s })),
    splitTree: cloneSplitTree(saved.splitTree),
    customTree: Boolean(saved.customTree),
    maximizedKey: saved.maximizedKey ?? null,
    focusTerminal: focusTerminal ?? null,
    mode: saved.mode ?? "spaces",
  };
  const keyA = slotKeyOf(slotA);
  const keyB = slotKeyOf(slotB);
  const safeSlotB = keyA === keyB ? { ...slotB, key: `${keyB}#compare` } : { ...slotB };
  const splitTree = {
    kind: "run",
    id: "r0",
    dir: "row",
    weight: SPLIT_UNIT,
    children: [
      { kind: "leaf", id: "l0", slotKey: slotKeyOf(slotA), weight: 500 },
      { kind: "leaf", id: "l1", slotKey: slotKeyOf(safeSlotB), weight: 500 },
    ],
  };
  return {
    slots: [{ ...slotA }, safeSlotB],
    splitTree,
    customTree: true,
    maximizedKey: null,
    visitReturnTo: returnTo,
    visitBanner: label || `Comparing ${slotA.name || "A"} vs ${safeSlotB.name || "B"}`,
  };
}

/**
 * Evaluate Lounge Attention Triage (Settle, Snooze, Pin, Mark Unread) plus
 * a ~2s `done`-debounce so brief tool-call gaps never flicker false urgency.
 */
export function evaluateAgentTriage(agent, triageEntry, nowMs = Date.now(), { doneGraceMs = 2000, doneSinceMs = null } = {}) {
  const rawStatus = agent?.status || "idle";
  const turn = Number(agent?.turn) || 0;
  const entry = triageEntry && typeof triageEntry === "object" ? triageEntry : {};

  // 2s done-debounce: treat brand-new "done" as "working" until stable
  let effectiveStatus = rawStatus;
  if (rawStatus === "done" && doneGraceMs > 0 && Number.isFinite(Number(doneSinceMs))) {
    if (nowMs - Number(doneSinceMs) < doneGraceMs) {
      effectiveStatus = "working";
    }
  }

  // Settled auto-wakes on blocked, working, or a later finish: the time its state last changed, or a turn count
  // where the caller has one (Herdr's agents() has none).
  const settledActive =
    Boolean(entry.settled) &&
    effectiveStatus === "done" &&
    turn <= (Number(entry.settledTurn) || 0) &&
    (!entry.settledSince || Number(agent?.since) === Number(entry.settledSince));

  // Snooze auto-wakes on expiry or blocked
  const snoozedActive =
    Number(entry.snoozeUntil) > nowMs &&
    effectiveStatus !== "blocked";

  const pinned = Boolean(entry.pinned);
  const unread = Boolean(entry.unread) && effectiveStatus === "idle";

  const needsAttention =
    effectiveStatus === "blocked" ||
    unread ||
    (effectiveStatus === "done" && !settledActive && !snoozedActive);

  return {
    effectiveStatus,
    settled: settledActive,
    snoozed: snoozedActive,
    pinned,
    unread,
    needsAttention,
  };
}

/**
 * Shapes-only "Since You Left" detector: returns terminal addresses whose
 * status changed into `done` or `blocked` while the window was unseen.
 */
export function computeSinceYouLeft(beforeSnap, curAgents) {
  if (!beforeSnap || typeof beforeSnap !== "object") return [];
  const changed = [];
  for (const a of curAgents ?? []) {
    if (!a?.address) continue;
    const prev = beforeSnap[a.address];
    const cur = a.status || "idle";
    if ((cur === "done" || cur === "blocked") && prev !== cur) {
      changed.push(a.address);
    }
  }
  return changed;
}

/**
 * Extract per-terminal context & activity telemetry from `shared("space-wall.telemetry")`.
 */
export function resolveTerminalTelemetry(payload, terminalAddr) {
  if (!payload || typeof payload !== "object" || !terminalAddr) return null;
  const map = payload.terminals && typeof payload.terminals === "object" ? payload.terminals : null;
  if (!map) return null;
  const raw = map[terminalAddr] ?? map[String(terminalAddr).replace(/^local\//, "")];
  if (!raw || typeof raw !== "object") return null;
  const ctxPct =
    raw.ctx_pct !== null && raw.ctx_pct !== undefined && Number.isFinite(Number(raw.ctx_pct))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.ctx_pct))))
      : null;
  const tone = ctxPct === null ? "ok" : ctxPct >= 90 ? "crit" : ctxPct >= 75 ? "warn" : "ok";
  return {
    ctxPct,
    tone,
    model: raw.model ? String(raw.model) : "",
    activity: raw.activity ? String(raw.activity) : "",
    compacted: Boolean(raw.compacted),
    subagents: Math.max(0, Math.min(9, Number(raw.subagents) || 0)),
  };
}

/**
 * Extract per-machine hardware vitals from `shared("space-wall.telemetry")`.
 */
export function resolveMachineVitals(payload, machineName = "local") {
  if (!payload || typeof payload !== "object") return null;
  const map = payload.machines && typeof payload.machines === "object" ? payload.machines : null;
  if (!map) return null;
  const key = String(machineName || "local").toLowerCase();
  const raw = map[key] ?? (key === "local" ? map[payload.local_host?.toLowerCase?.() ?? ""] : null);
  if (!raw || typeof raw !== "object") return null;
  const parts = [];
  if (Number.isFinite(Number(raw.cpu_pct))) parts.push(`CPU ${Math.round(Number(raw.cpu_pct))}%`);
  if (Number.isFinite(Number(raw.ram_pct))) parts.push(`RAM ${Math.round(Number(raw.ram_pct))}%`);
  if (Number.isFinite(Number(raw.gpu_pct))) {
    const tStr = Number.isFinite(Number(raw.temp_c)) ? ` ${Math.round(Number(raw.temp_c))}°C` : "";
    parts.push(`GPU ${Math.round(Number(raw.gpu_pct))}%${tStr}`);
  }
  return {
    cpuPct: Number.isFinite(Number(raw.cpu_pct)) ? Math.round(Number(raw.cpu_pct)) : null,
    ramPct: Number.isFinite(Number(raw.ram_pct)) ? Math.round(Number(raw.ram_pct)) : null,
    gpuPct: Number.isFinite(Number(raw.gpu_pct)) ? Math.round(Number(raw.gpu_pct)) : null,
    tempC: Number.isFinite(Number(raw.temp_c)) ? Math.round(Number(raw.temp_c)) : null,
    summary: parts.join(" · "),
  };
}

const JUMP_KEYS = ["A", "S", "D", "F", "J", "K", "L", "G", "H", "Q", "W", "E"];

/**
 * Instant deterministic parser for Ground Control ("Major Tom").
 * Executes common Space Wall actions in <5ms with 0 LLM tokens;
 * returns `{ handled: false }` for free-form natural language so an optional
 * fast-LLM backend (`mayor-feed`) can answer and return safe actions.
 */
/**
 * Decide what to do with the newest mayor-feed reply. Pure, so it can be tested.
 * Returns null when there is nothing new, else `{ id, reply, actions }`. Actions of a
 * reply older than `maxActionAgeMs` are dropped: the wall must not jump long after the ask.
 */
export function nextMayorReply(res, doneId, nowMs, maxActionAgeMs = 60000) {
  if (!res || typeof res !== "object" || !res.id || res.id === doneId) return null;
  const age = nowMs - (Number(res.at) || 0);
  const fresh = age <= maxActionAgeMs;
  return {
    id: res.id,
    reply: typeof res.reply === "string" && age <= 10 * 60000 ? res.reply : "", // older: nobody is waiting
    actions: fresh && Array.isArray(res.actions) ? res.actions : [],
  };
}

/**
 * "hi, pls set up 3x3 equally spaced grid", "3x3 pls!" -> "3x3". A lone grid size is taken as
 * the ask; "" for questions, negations, other commands and anything naming several sizes
 * without a clear "to <size>".
 */
function gridSizeInSentence(low) {
  if (low.includes("?") || low.includes("|")) return "";
  if (/\b(?:not|no|never|don'?t|isn'?t|can'?t|won'?t|didn'?t|why|how|what|which|when|who)\b/.test(low)) return "";
  if (/^(?:visit|compare|star|save|preset|theme|pack|focus|snooze|settle|pin|unread|find|search)\b/.test(low)) return "";
  const size = /\b(\d+)\s*(?:x|×|by)\s*(\d+)\b/g;
  const hits = [...low.matchAll(size)];
  const target = hits.length === 1 ? hits[0] : hits.length === 2 && /\b(?:to|into)\s+(?:an?\s+)?$/.test(low.slice(0, hits[1].index)) ? hits[1] : null;
  if (!target) return "";
  const [cols, rows] = [Number(target[1]), Number(target[2])];
  return cols >= 1 && rows >= 1 && cols * rows <= MAX_WALL_TILES ? `${cols}x${rows}` : "";
}

export function parseMayorCommand(rawInput) {
  const raw = String(rawInput ?? "").trim();
  if (!raw) return { handled: false };
  const low = raw.toLowerCase();

  // Direct grid/layout shortcuts: 2x2, 3x2, 2x1, 1x3, 2x2|1x1, hero/3, 3cols, focus, auto
  if (/^\d+x\d+(?:\|\d+x\d+)?$/.test(low) || low === "hero/3" || low === "3cols") {
    return {
      handled: true,
      actions: [{ kind: "wallCmd", cmd: `set:${low}:` }],
      reply: `Roger that — switching the wall to ${low}.`,
    };
  }
  const spoken = gridSizeInSentence(low);
  if (spoken) {
    return {
      handled: true,
      actions: [{ kind: "wallCmd", cmd: `set:${spoken}:` }],
      reply: `Roger that — switching the wall to an even ${spoken}.`,
    };
  }
  if (low === "focus" || low === "focus mode") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "focus" }], reply: "Focus mode engaged — hero tile front and center." };
  }
  if (low === "auto" || low === "auto grid") {
    return { handled: true, actions: [{ kind: "setDensity", density: "auto" }], reply: "Back to calm Auto grid." };
  }
  if (low === "equalize" || low === "eq" || low === "balance") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "equalize" }], reply: "All split seams balanced evenly." };
  }
  if (low === "undo") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "undo" }], reply: "Rewound the last layout change." };
  }
  if (low === "redo") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "redo" }], reply: "Redid that layout change." };
  }
  if (low === "back" || low === "return") {
    return { handled: true, actions: [{ kind: "visitBack" }], reply: "Returning you to your prior wall." };
  }
  if (low === "keep") {
    return { handled: true, actions: [{ kind: "visitKeep" }], reply: "Locked this arrangement in." };
  }
  if (low === "jump" || low === "letters") {
    return { handled: true, actions: [{ kind: "openJump" }], reply: "Type a name to jump." };
  }
  if (low === "hide files" || low === "close files" || low === "files off") {
    return { handled: true, actions: [{ kind: "setFilesDrawer", mode: "off" }], reply: "Closed the in-wall Files & Changes drawer." };
  }
  if (low === "diff" || low === "changes") {
    return { handled: true, actions: [{ kind: "setFilesDrawer", mode: "changes" }], reply: "Opened the in-wall Changes drawer." };
  }
  if (low === "files") {
    return { handled: true, actions: [{ kind: "toggleFiles" }], reply: "Toggled the in-wall Files & Changes drawer." };
  }
  if (low === "quota" || low === "usage" || low === "limits") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "quota" }], reply: "Pulling up Provider Quota & reset countdowns." };
  }
  if (low === "arrange" || low === "editor") {
    return { handled: true, actions: [], reply: "Arrange right on the wall: drag a tile by its title bar, drag a border to resize, or use + Space to add one." };
  }
  if (low === "next" || low === "lap" || low === "answer lap") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "next_attention" }], reply: "On to whoever has waited longest." };
  }
  if (low === "ask" || low === "ask many" || low === "ask all") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "ask" }], reply: "Pick who should get it." };
  }
  if (low === "sky" || low === "constellation") {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: "sky" }], reply: "Lights down." };
  }
  if (low === "reset" || low === "reset wall") {
    return { handled: true, actions: [{ kind: "resetWall" }], reply: "Wall reset to fresh auto defaults." };
  }
  if (low === "dark" || low === "light" || low === "toggle theme") {
    const mode = low === "toggle theme" ? "toggle" : low;
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `theme:${mode}` }], reply: `Theme flipped (${mode}).` };
  }
  if (/^theme\s+(.+)$/i.test(raw)) {
    const name = raw.replace(/^theme\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `theme:${name}` }], reply: `Switching theme to ${name}.` };
  }
  if (["cats", "critters", "bots", "studio", "minimal"].includes(low)) {
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `pack:${low}` }], reply: `Swapped companion crew to ${low}.` };
  }
  if (/^pack\s+(.+)$/i.test(raw)) {
    const name = raw.replace(/^pack\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `pack:${name}` }], reply: `Companion pack set to ${name}.` };
  }
  if (/^save\s+(.+)$/i.test(raw)) {
    const name = raw.replace(/^save\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `save:${name}` }], reply: `Saved current layout preset "${name}".` };
  }
  if (/^preset\s+(.+)$/i.test(raw)) {
    const name = raw.replace(/^preset\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `preset:${name}` }], reply: `Loading preset "${name}".` };
  }
  if (/^(?:visit|peek)\s+(.+)$/i.test(raw)) {
    const target = raw.replace(/^(?:visit|peek)\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "visit", target }], reply: `Dropping in on ${target} — hit Back anytime to return.` };
  }
  if (/^(?:go|focus|find)\s+(.+)$/i.test(raw)) {
    const target = raw.replace(/^(?:go|focus|find)\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "wallCmd", cmd: `focus:${target}` }], reply: `Jumping straight to ${target}.` };
  }
  if (/^(?:compare|vs)\s+(.+?)\s+(?:and|vs|with|&|,)\s+(.+)$/i.test(raw)) {
    const m = raw.match(/^(?:compare|vs)\s+(.+?)\s+(?:and|vs|with|&|,)\s+(.+)$/i);
    return {
      handled: true,
      actions: [{ kind: "compare", a: m[1].trim(), b: m[2].trim() }],
      reply: `Putting ${m[1].trim()} and ${m[2].trim()} side-by-side (50/50). Hit Back to restore.`,
    };
  }
  if (/^(?:compare|vs)\s+(\S+)\s+(\S+)$/i.test(raw)) {
    const m = raw.match(/^(?:compare|vs)\s+(\S+)\s+(\S+)$/i);
    return {
      handled: true,
      actions: [{ kind: "compare", a: m[1].trim(), b: m[2].trim() }],
      reply: `Putting ${m[1].trim()} and ${m[2].trim()} side-by-side (50/50). Hit Back to restore.`,
    };
  }
  if (/^stage(?:\s+(.+))?$/i.test(raw)) {
    const arg = (raw.match(/^stage(?:\s+(.+))?$/i)?.[1] ?? "").trim().toLowerCase();
    if (!arg) {
      return { handled: true, actions: [{ kind: "wallCmd", cmd: "stage" }], reply: "Opening the Titlebar Cinema Stage menu." };
    }
    return { handled: true, actions: [{ kind: "stageSet", value: arg }], reply: `Titlebar stage → ${arg}.` };
  }
  if (/^star\s+(.+)$/i.test(raw)) {
    const q = raw.replace(/^star\s+/i, "").trim();
    return { handled: true, actions: [{ kind: "constellation", query: q }], reply: `Constellation lit for "${q}" (Esc or "clear stars" to clear).` };
  }
  if (low === "clear stars" || low === "unstar") {
    return { handled: true, actions: [{ kind: "constellation", query: "" }], reply: "Cleared constellation stars." };
  }
  if (/^(?:settle|snooze|pin|unread)\s+(.+)$/i.test(raw)) {
    const m = raw.match(/^(settle|snooze|pin|unread)\s+(.+)$/i);
    return {
      handled: true,
      actions: [{ kind: "triage", op: m[1].toLowerCase(), target: m[2].trim() }],
      reply: `${m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()} applied to ${m[2].trim()}.`,
    };
  }
  if (low === "help" || low === "?") {
    return {
      handled: true,
      actions: [],
      reply: "Try: 2x2 · 3x2 · focus · dark/light · visit <name> · compare <a> <b> · back · keep · next · ask · sky · jump · files · quota · stage <act|still|off> · star <query> · settle/snooze/pin <name> · save <preset> — or ask anything in plain English!",
    };
  }
  return { handled: false };
}

/**
 * Choose the highest-priority same-space Compare pair for Major Tom's suggestion chip.
 * Prioritizes `blocked` and triaged attention (`done`/`unread`) agents first so a 3+ agent
 * space never proposes two `working` agents while ignoring the one that actually finished.
 */
export function pickMayorComparePair(
  agentList,
  { labels = null, triageMap = null, doneSinceMap = null, nowMs = Date.now(), doneGraceMs = 2000 } = {},
) {
  const bySpace = new Map();
  for (const a of agentList ?? []) {
    if (!a?.space || !a?.address) continue;
    const list = bySpace.get(a.space) ?? [];
    list.push(a);
    bySpace.set(a.space, list);
  }
  const rankOf = (a) => {
    const tr = evaluateAgentTriage(a, triageMap?.[a.address], nowMs, {
      doneGraceMs,
      doneSinceMs: doneSinceMap?.[a.address],
    });
    if (tr.effectiveStatus === "blocked") return 0;
    if (tr.needsAttention) return 1;
    if (tr.effectiveStatus === "done") return 2;
    if (tr.effectiveStatus === "working") return 3;
    return 4;
  };
  const nameOf = (a) => {
    const tag = labels instanceof Map ? labels.get(a.address) : labels?.[a.address];
    return tag?.name || a.space_name || a.address;
  };
  let best = null;
  let bestRank = Infinity;
  for (const list of bySpace.values()) {
    if (list.length < 2) continue;
    const scored = list.map((a, idx) => ({ a, idx, rank: rankOf(a) }));
    scored.sort((x, y) => (x.rank !== y.rank ? x.rank - y.rank : x.idx - y.idx));
    if (scored[0].rank > 1) continue;
    if (scored[0].rank < bestRank) {
      bestRank = scored[0].rank;
      const first = scored[0].a;
      const second = scored[1].a;
      best = {
        a: nameOf(first),
        b: nameOf(second),
        terminalA: first.address,
        spaceIdA: first.space,
        terminalB: second.address,
        spaceIdB: second.space,
      };
      if (bestRank === 0) break;
    }
  }
  return best;
}

/**
 * Context-aware 1-click chips for Ground Control ("Major Tom") so users
 * discover power features organically at the moment they actually help.
 * Every chip carries a typed `action` so clicking a UI chip ALWAYS executes
 * deterministically and NEVER silently falls through to an LLM request.
 */
export function suggestMayorChips({
  visiting = false,
  constellation = "",
  blockedAgents = [],
  comparePair = null,
  tileCount = 0,
  hasQuota = false,
  dark = false,
  filesOpen = false,
} = {}) {
  const chips = [];
  const push = (id, label, cmd, action, accent = false) => {
    if (chips.length >= 6 || chips.some((c) => c.id === id)) return;
    chips.push({ id, label, cmd, action, accent });
  };

  if (visiting) {
    push("back", "← Back", "back", { kind: "visitBack" }, true);
    push("keep", "Keep layout", "keep", { kind: "visitKeep" }, false);
  }
  if (constellation) {
    push("unstar", "Clear ★", "clear stars", { kind: "constellation", query: "" }, false);
  }
  if (Array.isArray(blockedAgents) && blockedAgents.length) {
    const top = blockedAgents[0];
    const name = String(top?.name || top?.terminal || "").trim();
    if (name) {
      push(
        "visit-blocked",
        `Visit ${name.slice(0, 12)} (!)`,
        `visit ${name}`,
        { kind: "visit", target: name, terminal: top?.terminal || null, spaceId: top?.spaceId || null },
        true,
      );
    }
  }
  if (comparePair && (comparePair.terminalA || comparePair.a) && (comparePair.terminalB || comparePair.b)) {
    const aLbl = String(comparePair.a || comparePair.terminalA).slice(0, 8);
    const bLbl = String(comparePair.b || comparePair.terminalB).slice(0, 8);
    push(
      "cmp-pair",
      `Compare ${aLbl} vs ${bLbl}`,
      `compare ${aLbl} vs ${bLbl}`,
      {
        kind: "compare",
        a: String(comparePair.a || ""),
        b: String(comparePair.b || ""),
        terminalA: comparePair.terminalA || null,
        spaceIdA: comparePair.spaceIdA || null,
        terminalB: comparePair.terminalB || null,
        spaceIdB: comparePair.spaceIdB || null,
      },
      false,
    );
  }
  if (tileCount !== 4) push("2x2", "2×2", "2x2", { kind: "wallCmd", cmd: "set:2x2:" }, false);
  if (tileCount !== 6) push("3x2", "3×2", "3x2", { kind: "wallCmd", cmd: "set:3x2:" }, false);
  if (tileCount !== 9) push("3x3", "3×3", "3x3", { kind: "wallCmd", cmd: "set:3x3:" }, false);
  push("focus", "Focus", "focus", { kind: "wallCmd", cmd: "focus" }, false);
  push(
    "files",
    filesOpen ? "Hide Files" : "Files",
    filesOpen ? "hide files" : "files",
    { kind: "setFilesDrawer", mode: filesOpen ? "off" : "files" },
    false,
  );
  if (hasQuota) push("quota", "Quota", "quota", { kind: "wallCmd", cmd: "quota" }, false);
  push("theme", dark ? "Light" : "Dark", dark ? "light" : "dark", { kind: "wallCmd", cmd: `theme:${dark ? "light" : "dark"}` }, false);
  return chips.slice(0, 6);
}

// ── Working with many agents: Answer Lap, Ask Many, Pass the Baton, goals ─────────

/** Agents that want the person, longest wait first: blocked ones before finished ones. */
export function attentionQueue(agentList, { triageMap = null, doneSinceMap = null, nowMs = Date.now(), doneGraceMs = 2000 } = {}) {
  const rows = [];
  for (const a of Array.isArray(agentList) ? agentList : []) {
    if (!a?.address) continue;
    const tr = evaluateAgentTriage(a, triageMap?.[a.address], nowMs, { doneGraceMs, doneSinceMs: doneSinceMap?.[a.address] });
    if (!tr.needsAttention) continue;
    const since = Number(a.since);
    rows.push({ address: a.address, blocked: tr.effectiveStatus === "blocked", since: since > 0 ? since : Infinity });
  }
  rows.sort((a, b) => Number(b.blocked) - Number(a.blocked) || (a.since === b.since ? 0 : a.since - b.since));
  return rows;
}

/**
 * One step of a lap. A lap only ever moves when the person asks it to: moving the keyboard on its own could send
 * half a sentence to the wrong agent.
 *
 * `lap` is `{ kind, seen, at, label, only? }`. An "attention" lap asks for the live queue every time, so agents that
 * start waiting halfway through are included and answered ones drop out. An "answers" lap walks the fixed list `only`.
 * Returns `{ lap, target, left }`; `lap` is null once nobody is left.
 */
export function stepLap(lap, queue, liveAddresses) {
  const live = liveAddresses instanceof Set ? liveAddresses : new Set(liveAddresses ?? []);
  const seen = Array.isArray(lap?.seen) ? lap.seen : [];
  const pool =
    lap?.kind === "answers"
      ? (lap.only ?? [])
      : lap?.kind === "blocked"
        ? (queue ?? []).filter((q) => q.blocked).map((q) => q.address)
        : (queue ?? []).map((q) => q.address);
  const waiting = pool.filter((a) => live.has(a) && !seen.includes(a));
  if (!waiting.length) return { lap: null, target: null, left: 0 };
  const target = waiting[0];
  return { lap: { ...lap, seen: [...seen, target], at: target }, target, left: waiting.length - 1 };
}

/** How many stops come after the current one, for "2 more". */
export function lapLeft(lap, queue, liveAddresses) {
  if (!lap) return 0;
  const step = stepLap(lap, queue, liveAddresses);
  return step.target ? step.left + 1 : 0;
}

export const HUB_FRESH_MS = 90000; // the helper announces itself every 30 s

/** True while the optional user-hub helper is running and offers `capability`. */
export function hubOffers(ready, capability, nowMs = Date.now()) {
  if (!ready || typeof ready !== "object" || !Array.isArray(ready.capabilities)) return false;
  const age = nowMs - Number(ready.updatedAt);
  return age > -HUB_FRESH_MS && age < HUB_FRESH_MS && ready.capabilities.includes(capability);
}

export const ASK_MAX = 256;
export const ASK_WARN_COUNT = 16;

/** Compute a safe wait budget (ms) for a broadcast queued 4-at-a-time per machine. */
export function broadcastWaitMs(targets, { baseMs = 30000, perBatchMs = 7000, padMs = 5000, concurrency = 4 } = {}) {
  const counts = new Map();
  for (const item of Array.isArray(targets) ? targets : []) {
    const addr = String(typeof item === "string" ? item : item?.address || item?.terminal || "").trim();
    if (!addr) continue;
    const machine = addr.includes("/") ? addr.split("/")[0] : "__local__";
    counts.set(machine, (counts.get(machine) ?? 0) + 1);
  }
  const busiest = counts.size ? Math.max(...counts.values()) : 0;
  const batches = busiest > 0 ? Math.ceil(busiest / Math.max(1, concurrency)) : 0;
  return Math.max(baseMs, batches * perBatchMs + padMs);
}

/** Splits chosen agents into those a message can go to now and those it can't, with the reason in plain words. */
export function planAsk(agentList, chosen, { max = ASK_MAX } = {}) {
  const want = new Set(chosen ?? []);
  const targets = [];
  const held = [];
  for (const a of agentList ?? []) {
    if (!a?.address || !want.has(a.address)) continue;
    if (a.status === "blocked") held.push({ address: a.address, reason: "waiting for your answer" });
    else if (max > 0 && targets.length >= max) held.push({ address: a.address, reason: `over the limit of ${max}` });
    else targets.push(a.address);
  }
  return { targets, held };
}

/**
 * Where each agent stands after a message went out. `ask` is `{ since: { address: since }, results }`, with `since`
 * as it was just before sending. "answered" needs a state change after that, so an agent that was already idle
 * never counts as an answer. (Looking at a finished agent leaves its `since` alone.)
 */
export function askProgress(ask, agentList) {
  const byAddr = new Map((agentList ?? []).map((a) => [a.address, a]));
  const rows = (ask?.results ?? []).map((r) => {
    const a = byAddr.get(r.address);
    const base = { address: r.address, name: r.name || r.address, detail: r.detail || "" };
    if (r.skipped) return { ...base, state: "skipped" };
    if (!r.ok) return { ...base, state: r.status === "waiting" || r.status === "pending" ? "waiting" : "failed" };
    if (!a) return { ...base, state: "gone" };
    if (a.status === "blocked") return { ...base, state: "blocked" };
    if (a.status === "working") return { ...base, state: "working" };
    const moved = Number(a.since) > 0 && Number(a.since) !== Number(ask?.since?.[r.address] ?? 0);
    return { ...base, state: moved ? "answered" : "sent" };
  });
  const count = (s) => rows.filter((r) => r.state === s).length;
  return { rows, answered: count("answered"), working: count("working"), blocked: count("blocked"), delivered: rows.filter((r) => !["skipped", "failed", "waiting"].includes(r.state)).length };
}

const BATON_MAX = 6000;

/** The newest published outline entry for a terminal, or null. */
export function outlineOf(result, terminal) {
  if (!terminal || !result?.byKey || typeof result.byKey !== "object") return null;
  const hits = Object.values(result.byKey).filter((e) => e?.available && String(e.key || "").endsWith(`|${terminal}`));
  return hits.sort((a, b) => (Number(b.fetchedAt) || 0) - (Number(a.fetchedAt) || 0))[0] ?? null;
}

/** The text to hand from one agent to the next: a structured hand-off when one was published, else the screen's tail. */
export function batonText(handoff, screenText = "") {
  const clean = (v) => String(v ?? "").replace(/\r\n?/g, "\n").trim();
  const brief = clean(handoff?.baton?.briefText);
  if (brief) return brief.slice(0, BATON_MAX);
  const summary = clean(handoff?.lastSummary);
  if (summary) {
    const files = (Array.isArray(handoff.editedFiles) ? handoff.editedFiles : [])
      .map((f) => clean(typeof f === "string" ? f : f?.path))
      .filter(Boolean)
      .slice(0, 12);
    return (summary + (files.length ? `\n\nFiles changed:\n${files.map((f) => `- ${f}`).join("\n")}` : "")).slice(0, BATON_MAX);
  }
  return clean(screenText).slice(-BATON_MAX);
}

export const GOAL_MAX = 120;

/** Sets or clears one terminal's goal. Goals of terminals that are gone are dropped when `live` is given. */
export function setGoalIn(goals, terminal, text, live = null) {
  const next = {};
  const alive = live ? new Set(live) : null;
  for (const [k, v] of Object.entries(goals && typeof goals === "object" ? goals : {})) {
    if (typeof v === "string" && v.trim() && (!alive || alive.has(k))) next[k] = v;
  }
  const goal = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, GOAL_MAX);
  if (!terminal) return next;
  if (goal) next[terminal] = goal;
  else delete next[terminal];
  return next;
}

export function goalOf(goals, terminal) {
  const g = goals && typeof goals === "object" ? goals[terminal] : "";
  return typeof g === "string" ? g.trim().slice(0, GOAL_MAX) : "";
}

// ── Constellation: every agent as a star, each space as a cluster ────────────────

function hash01(str, salt = 0) {
  let h = 2166136261 ^ salt;
  for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Places clusters and stars inside `w` x `h`. A star's spot comes from its own address, so stars don't move when
 * others come and go; only a clash with one placed before it nudges a star to its next spot.
 * `groups` is `[{ key, name, stars: [{ address, ... }] }]`.
 */
export function layoutConstellation(groups, w, h, { minGap = 30, pad = 24 } = {}) {
  const list = (groups ?? []).filter((g) => g?.stars?.length);
  const n = list.length;
  if (!n || !(w > 0) || !(h > 0)) return [];
  // Rows of cells rather than one ring: a ring wastes the middle and crowds with many spaces.
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const size = Math.min((w - pad * 2) / cols, (h - pad * 2) / Math.ceil(n / cols));
    if (size > best.size + 0.01) best = { cols, size };
  }
  const rows = Math.ceil(n / best.cols);
  const cellW = (w - pad * 2) / best.cols;
  const cellH = (h - pad * 2) / rows;
  return list.map((g, i) => {
    const row = Math.floor(i / best.cols);
    const inRow = row === rows - 1 ? n - row * best.cols : best.cols;
    const shift = ((best.cols - inRow) * cellW) / 2;
    const cx = pad + shift + ((i % best.cols) + 0.5) * cellW + (hash01(g.key, 7) - 0.5) * cellW * 0.12;
    const cy = pad + (row + 0.5) * cellH + (hash01(g.key, 11) - 0.5) * cellH * 0.1;
    const rx = Math.max(8, Math.min(cellW * 0.34, 190));
    const ry = Math.max(8, Math.min(cellH * 0.28, 130));
    const placed = [];
    for (const s of [...g.stars].sort((a, b) => String(a.address).localeCompare(String(b.address), "en", { numeric: true }))) {
      let spot = null;
      let far = -1;
      for (let k = 0; k < 24; k++) {
        const ang = hash01(s.address, 101 + k) * Math.PI * 2;
        const rad = g.stars.length === 1 ? 0.25 : Math.sqrt(0.08 + 0.92 * hash01(s.address, 501 + k));
        const x = cx + Math.cos(ang) * rad * rx;
        const y = cy + Math.sin(ang) * rad * ry;
        const near = placed.reduce((m, q) => Math.min(m, Math.hypot(q.x - x, (q.y - y) * 1.6)), Infinity);
        if (near > far) {
          far = near;
          spot = { x, y };
        }
        if (near >= minGap) break;
      }
      placed.push({ ...s, x: spot.x, y: spot.y });
    }
    return { key: g.key, name: g.name, x: cx, y: cy, rx, ry, stars: placed };
  });
}

const YOLO_FLAGS_BY_KEY = {
  claude: ["--dangerously-skip-permissions"],
  antigravity: ["--dangerously-skip-permissions"],
  agy: ["--dangerously-skip-permissions"],
  codex: ["--dangerously-bypass-approvals-and-sandbox"],
  gemini: ["--yolo"],
  amp: ["--dangerously-allow-all"],
  cursor: ["--yolo"],
};

const EXISTING_YOLO_FLAGS = new Set([
  "--dangerously-skip-permissions",
  "--dangerously-bypass-approvals-and-sandbox",
  "--dangerously-allow-all",
  "--yolo",
]);

/** Return the permission-skipping CLI flags for a known agent, or [] if none is defined. */
export function yoloFlagsForAgent(agent) {
  if (!agent || typeof agent !== "object") return [];
  const key = String(agent.key || "").trim().toLowerCase();
  if (key && YOLO_FLAGS_BY_KEY[key]) return [...YOLO_FLAGS_BY_KEY[key]];
  const binRaw = Array.isArray(agent.run) && agent.run.length ? String(agent.run[0] || "") : "";
  const bin = binRaw.split(/[\\/]/).pop().replace(/\.(?:exe|cmd|bat|ps1)$/i, "").toLowerCase();
  if (bin && YOLO_FLAGS_BY_KEY[bin]) return [...YOLO_FLAGS_BY_KEY[bin]];
  return [];
}

/** Return the agent's launch argv, appending its verified YOLO flag when `yolo` is enabled. */
export function applyYoloArgs(agent, yolo = false) {
  const base = Array.isArray(agent?.run) ? agent.run.map(String).filter(Boolean) : [];
  if (!yolo || !base.length) return base;
  if (base.some((arg) => EXISTING_YOLO_FLAGS.has(arg))) return base;
  const extra = yoloFlagsForAgent(agent);
  return extra.length ? [...base, ...extra] : base;
}

const LOUNGE_SORTS = new Set(["space", "az", "status", "mru", "lru"]);

export function normalizeLoungeSort(raw) {
  const s = String(raw || "").trim().toLowerCase();
  return LOUNGE_SORTS.has(s) ? s : "space";
}

function cmpNatural(a, b) {
  return String(a || "").localeCompare(String(b || ""), "en", { numeric: true, sensitivity: "base" });
}

/**
 * Sort Cat Lounge agents stably by `"space"` (default: Space A-Z with group dividers, Agent A-Z inside),
 * `"az"` (Agent A-Z across all Spaces), `"status"` (triage rank first),
 * `"mru"` (most recently used/active first), or `"lru"` (least recently used/active first).
 * Returns `[{ agent, groupKey }]` so the UI can draw subtle dividers between Space groups.
 */
export function sortLoungeAgents(
  agentsList,
  { sort = "space", spaceById = new Map(), names = new Map(), mergeByName = true, rankOf = null, lastUsedOf = null } = {},
) {
  const mode = normalizeLoungeSort(sort);
  const list = Array.isArray(agentsList) ? [...agentsList] : [];
  const meta = new Map();
  for (const a of list) {
    const sp = spaceById instanceof Map ? spaceById.get(a.space) : spaceById?.[a.space];
    const rawSpaceName = String(sp?.name ?? a.space_name ?? "").trim();
    const isUnnamed = sp?.named === false || !rawSpaceName;
    const spaceLower = rawSpaceName.toLowerCase();
    const machine = String(sp?.machine || "");
    const displayName = String((names instanceof Map ? names.get(a.address) : names?.[a.address]) ?? (rawSpaceName || a.address || ""));
    const groupKey = isUnnamed
      ? "__unnamed__"
      : mergeByName
        ? `name:${spaceLower}`
        : `id:${spaceLower}\0${machine}`;
    const rawUsed = typeof lastUsedOf === "function" ? lastUsedOf(a) : a?.since;
    const usedAt = typeof rawUsed === "number" && Number.isFinite(rawUsed) && rawUsed > 0 ? rawUsed : 0;
    meta.set(a.address, { rawSpaceName, isUnnamed, machine, displayName, groupKey, usedAt });
  }

  const cmpSpace = (ma, mb) => {
    if (ma.isUnnamed !== mb.isUnnamed) return ma.isUnnamed ? 1 : -1;
    const sd = cmpNatural(ma.rawSpaceName, mb.rawSpaceName);
    if (sd !== 0) return sd;
    if (!mergeByName) {
      if (!ma.machine !== !mb.machine) return !ma.machine ? -1 : 1; // local first
      const md = cmpNatural(ma.machine, mb.machine);
      if (md !== 0) return md;
    }
    return 0;
  };

  list.sort((a, b) => {
    const ma = meta.get(a.address);
    const mb = meta.get(b.address);
    if (mode === "mru" || mode === "lru") {
      const ud = mode === "mru" ? mb.usedAt - ma.usedAt : ma.usedAt - mb.usedAt;
      if (ud !== 0) return ud;
    }
    if (mode === "status" && typeof rankOf === "function") {
      const rd = rankOf(a) - rankOf(b);
      if (rd !== 0) return rd;
    }
    if (mode === "space" || mode === "status") {
      const sc = cmpSpace(ma, mb);
      if (sc !== 0) return sc;
    }
    const nd = cmpNatural(ma.displayName, mb.displayName);
    if (nd !== 0) return nd;
    if (mode === "az" || mode === "mru" || mode === "lru") {
      const sc = cmpSpace(ma, mb);
      if (sc !== 0) return sc;
    }
    return cmpNatural(a.address, b.address);
  });

  return list.map((agent) => ({
    agent,
    groupKey: mode === "space" ? meta.get(agent.address).groupKey : "",
  }));
}
