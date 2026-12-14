// space-wall: multi-space tiled wall for Herdr.
// - Hides global sidebar & single-space tab bar while active, reclaiming the full window.
// - Cross-machine unified spaces (Merge toggle, ON by default): merges same-name spaces across peered machines
//   into one tile with color-coded machine badges and per-machine grouped tab/agent bars inside the card.
// - Resizable split panes: drag any horizontal or vertical divider between tiles; dragged proportions persist
//   across tab changes, with 1-click Equalize (=) to snap splits back to even weights.
// - Built-in tile window management: Maximize/Restore in-wall (□/▣), Reorder (‹/›), Promote to Hero (★),
//   Zoom to normal Herdr (⤢), Hide tile (×), plus palette/keybindable commands.
// - Toggleable pixel-art Cat Companions on every card + interactive Cat Lounge bottom dock.
// Pure JS + local vector pixel-art SVGs, zero network/exec.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents,
  checking,
  closeOverlay,
  focused,
  knownAgents,
  layout,
  nextCommand,
  notify,
  openOverlay,
  panes,
  props,
  run,
  setAgentOrder,
  setShared,
  shared,
  spaces,
  terminals,
  theme,
  window,
} from "herdr";
import {
  DEFAULT_FONT_SIZE,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  SPLIT_UNIT,
  applySpaceSwap,
  breedForColor,
  buildSpaceSlots,
  buildSplitTreeFromSlots,
  catStateFor,
  clampFontSize,
  cloneSplitTree,
  columnsFor,
  cycleAttention,
  densityMaxTiles,
  equalizeSplitTree,
  extractNodeWeights,
  findLeafBySlotKey,
  findSpawnedTerminal,
  formatElapsed,
  groupItemsByMachine,
  groupSpacesByMachine,
  groupSpacesForWall,
  groupUrgentStatus,
  hasDeadSlotTerminal,
  hasMergeableSpaces,
  insertLeafInTree,
  isDarkHex,
  labelTab,
  leadTerminalForGroup,
  listTreeLeaves,
  machineColorHex,
  machineLabel,
  moveLeafInTree,
  moveSlot,
  normalizeDensity,
  promoteToHero,
  reconcileSlots,
  reconcileSplitTree,
  removeLeafInTree,
  removeSlot,
  resizeTreePair,
  rowSizes,
  slotKeyOf,
  slotOwnsSpace,
  switchCardTerminal,
  syncTreeWeights,
  terminalSlot,
  terminalsForGroup,
  terminalsForSpace,
  toggleMaximizeKey,
  treeNavTarget,
  wallLabels,
  wallNavTarget,
} from "./grid.js";

const WALL_ID = "space-wall";
const BAR_ID = `${WALL_ID}-bar`;
const GRID_ID = `${WALL_ID}-grid`;
const FOCUS_SIDE_ID = `${WALL_ID}-focus-side`;
const LOUNGE_ID = `${WALL_ID}-lounge`;
const STATE_KEY = "space-wall.saved";
const SIZE_KEY = "space-wall.size";
const PREFS_KEY = "space-wall.prefs";
const PENDING_TAB_KEY = "space-wall.pending-tab";
const HISTORY_KEY = "space-wall.history";
const KNOWN_AGENTS_KEY = "new-menu.agents";
const MAX_HISTORY = 30;

// Invisible at rest so tiles stay airy; lights up in accent color on hover/drag.
const SPLIT_DIVIDER = { width: 2, color: "#00000000", hover: "accent", active: "accent" };

// High-contrast space accents matching Herdr's shipped sheet-side palette (light & dark).
const STRONG = {
  ansi6: "#1b8a7e",
  ansi3: "#c8653a",
  ansi4: "#3f74d9",
  ansi5: "#7461e0",
  ansi2: "#2f8f55",
  ansi1: "#c24f84",
};
const STRONG_KEYS = Object.keys(STRONG);

const stop = (_e, cx) => cx.stop_propagation();

function hashIdx(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h) % STRONG_KEYS.length;
}

function withAlpha(color, alphaHex) {
  if (typeof color !== "string") return color;
  if (/^#[0-9a-f]{6}$/i.test(color)) return color + alphaHex;
  if (/^#[0-9a-f]{8}$/i.test(color)) return color.slice(0, 7) + alphaHex;
  return color;
}

function spaceColorInfo(space) {
  const custom = (shared("space.colors") ?? {})[space?.id];
  const fallbackIdx = hashIdx(space?.name || space?.id || "space");
  if (typeof custom === "string") {
    if (/^#[0-9a-f]{6}$/i.test(custom)) {
      return { hex: custom, breed: breedForColor(custom, fallbackIdx) };
    }
    if (STRONG[custom]) {
      return { hex: STRONG[custom], breed: breedForColor(custom, fallbackIdx) };
    }
  }
  const key = STRONG_KEYS[fallbackIdx];
  return { hex: STRONG[key], breed: breedForColor(key, fallbackIdx) };
}

function catSpritePath(breed, status) {
  return `mods/${WALL_ID}/cats/${breed}-${catStateFor(status)}.svg`;
}

function spaceGlyph(name) {
  const first = [...String(name || "?")][0] ?? "?";
  return /^[a-z]$/i.test(first) ? first.toUpperCase() : first;
}

function getHistory() {
  const raw = shared(HISTORY_KEY);
  return {
    undo: Array.isArray(raw?.undo) ? raw.undo : [],
    redo: Array.isArray(raw?.redo) ? raw.redo : [],
  };
}

function clearHistory() {
  setShared(HISTORY_KEY, null);
}

function currentSyncedTree(saved, liveTree = null) {
  if (!saved?.slots?.length) return null;
  const prefs = getPrefs();
  const base =
    saved.splitTree ??
    buildSplitTreeFromSlots(saved.slots, { density: prefs.density, size: shared(SIZE_KEY) });
  if (!liveTree || saved.maximizedKey) return base;
  return syncTreeWeights(base, extractNodeWeights(liveTree), WALL_ID);
}

function pushUndoSnapshot(label, saved, liveTree) {
  if (!label || !saved?.slots?.length) return;
  const hist = getHistory();
  const snap = {
    label,
    slots: saved.slots.map((s) => ({ ...s })),
    splitTree: cloneSplitTree(currentSyncedTree(saved, liveTree)),
    customTree: Boolean(saved.customTree),
  };
  const nextUndo = [...hist.undo, snap].slice(-MAX_HISTORY);
  setShared(HISTORY_KEY, { undo: nextUndo, redo: [] });
}

function resolveSlotSpaces(slot, allSpaces) {
  if (!slot) return [];
  const ids = Array.isArray(slot.spaceIds) && slot.spaceIds.length ? slot.spaceIds : [slot.spaceId];
  const byId = new Map(allSpaces.map((s) => [s.id, s]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

function getPrefs() {
  const raw = shared(PREFS_KEY) ?? {};
  const density = normalizeDensity(raw.density ?? raw.maxTiles);
  return {
    fontSize: clampFontSize(raw.fontSize ?? DEFAULT_FONT_SIZE),
    filter: raw.filter === "all" ? "all" : "agents",
    density,
    cats: raw.cats !== false,
    merge: raw.merge !== false,
  };
}

function setPrefs(patch) {
  const next = { ...getPrefs(), ...patch };
  next.fontSize = clampFontSize(next.fontSize);
  next.density = normalizeDensity(next.density);
  next.cats = next.cats !== false;
  next.merge = next.merge !== false;
  setShared(PREFS_KEY, next);
  return next;
}

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

const probe = (side) => ({
  id: `${WALL_ID}-probe-${side}`,
  type: "block",
  size: { px: 0 },
  content: { mod: WALL_ID, props: { probe: side } },
});

function buildCardNode(
  slot,
  idx,
  allSpaces,
  allPanes,
  allAgents,
  { cardId = null, leafId = null, defaultWeight = 1, isFocus = false, maximized = false } = {},
) {
  const resolvedId = cardId || `${WALL_ID}-card-${idx}`;
  const groupSpaces = resolveSlotSpaces(slot, allSpaces);
  const items = terminalsForGroup(groupSpaces, allPanes, allAgents);
  const urgent = groupUrgentStatus(groupSpaces, items);
  const blocked = urgent === "blocked";

  const node = {
    id: resolvedId,
    type: "column",
    resizable: false,
    background: "background",
    radius: 10,
    shadow: "sm",
    min: maximized ? 200 : isFocus && idx === 0 ? 220 : 140,
    border: { width: blocked ? 2 : 1, color: blocked ? "blocked" : "border" },
    focus: { border: { width: 2, color: "accent" } },
    children: [
      {
        id: `${WALL_ID}-head-${idx}`,
        type: "block",
        size: { px: 34 },
        content: {
          mod: WALL_ID,
          props: {
            card: true,
            slot: idx,
            leafId: leafId ?? "",
            spaceId: slot.spaceId,
            terminal: slot.terminal,
            focusMode: isFocus,
            maximized,
          },
        },
      },
      {
        id: `${WALL_ID}-term-${idx}`,
        type: "block",
        content: { terminal: slot.terminal },
      },
    ],
  };
  if (!maximized && defaultWeight !== null) node.size = { weight: Math.max(0.01, defaultWeight) };
  return node;
}

function buildWallTree(baseRoot, slots, prefs, size, { splitTree = null, customTree = false, maximizedKey = null } = {}) {
  const allSpaces = spaces();
  const allPanes = panes();
  const allAgents = agents();

  const maxIdx = maximizedKey ? slots.findIndex((s) => slotKeyOf(s) === maximizedKey) : -1;
  const isMaximized = maxIdx >= 0;

  let gridNode;
  if (isMaximized) {
    gridNode = {
      id: GRID_ID,
      type: "column",
      resizable: false,
      children: [buildCardNode(slots[maxIdx], maxIdx, allSpaces, allPanes, allAgents, { defaultWeight: null, maximized: true })],
    };
  } else {
    const activeTree =
      reconcileSplitTree(splitTree, slots, { density: prefs.density, size }) ??
      buildSplitTreeFromSlots(slots, { density: prefs.density, size });
    const slotIndexByKey = new Map(slots.map((s, i) => [slotKeyOf(s), i]));
    const isFocusMode = !customTree && prefs.density === "focus" && slots.length > 1;

    const renderSplitNode = (n, isRoot) => {
      if (!n) return null;
      if (n.kind === "leaf") {
        const idx = slotIndexByKey.get(n.slotKey);
        if (idx === undefined) return null;
        return buildCardNode(slots[idx], idx, allSpaces, allPanes, allAgents, {
          cardId: `${WALL_ID}-leaf-${n.id}`,
          leafId: n.id,
          defaultWeight: isRoot ? null : Math.max(0.01, (n.weight || SPLIT_UNIT) / SPLIT_UNIT),
          isFocus: isFocusMode,
        });
      }
      const children = (n.children ?? []).map((ch) => renderSplitNode(ch, false)).filter(Boolean);
      if (!children.length) return null;
      const runNode = {
        id: isRoot ? GRID_ID : `${WALL_ID}-run-${n.id}`,
        type: n.dir === "row" ? "row" : "column",
        resizable: true,
        gap: 6,
        min: n.dir === "row" ? 140 : 110,
        divider: SPLIT_DIVIDER,
        children,
      };
      if (!isRoot) runNode.size = { weight: Math.max(0.01, (n.weight || SPLIT_UNIT) / SPLIT_UNIT) };
      return runNode;
    };

    if (activeTree?.kind === "leaf") {
      const only = renderSplitNode(activeTree, true);
      gridNode = {
        id: GRID_ID,
        type: "column",
        resizable: false,
        children: only ? [only] : [],
      };
    } else {
      gridNode = renderSplitNode(activeTree, true);
    }
  }

  const next = { ...baseRoot };
  delete next.options;
  next.type = "column";
  next.background = "chrome";
  next.font_size = prefs.fontSize;
  next.terminal_padding = [3, 8];

  const rootChildren = [
    {
      id: BAR_ID,
      type: "block",
      size: { px: 36 },
      window_drag: true,
      content: { mod: WALL_ID, props: { bar: true, nav: true } },
    },
    {
      id: WALL_ID,
      type: "row",
      resizable: false,
      padding: [4, 10],
      children: [probe("h"), gridNode],
    },
  ];

  if (prefs.cats) {
    rootChildren.push({
      id: LOUNGE_ID,
      type: "block",
      size: { px: 38 },
      content: { mod: WALL_ID, props: { lounge: true } },
    });
  }

  next.children = rootChildren;
  return next;
}

function terminalOfCard(card) {
  return (card?.children ?? []).find((c) => c.content?.terminal)?.content?.terminal ?? null;
}

function gridGeometry(tree) {
  const grid = findNode(tree, GRID_ID);
  const sideNode = findNode(grid, FOCUS_SIDE_ID);
  if (grid && sideNode) {
    const hero = terminalOfCard(grid.children?.[0]);
    const side = (sideNode.children ?? []).map(terminalOfCard).filter(Boolean);
    return { mode: "focus", focus: { hero, side }, rows: [] };
  }
  const rows = (grid?.children ?? [])
    .filter((row) => row.type === "row")
    .map((row) => (row.children ?? []).map(terminalOfCard).filter(Boolean));
  return { mode: "grid", rows, focus: null };
}

function applyWallSlots(
  slots,
  {
    focusTerminal = null,
    prefs = null,
    preserveWeights = true,
    maximizedKey = undefined,
    splitTree = undefined,
    customTree = undefined,
    undoLabel = null,
  } = {},
) {
  const tree = layout();
  const saved = shared(STATE_KEY);
  if (!tree || !saved || !findNode(tree, WALL_ID)) return;
  if (undoLabel) pushUndoSnapshot(undoLabel, saved, tree);

  const activePrefs = prefs ?? getPrefs();
  const finalSlots = reconcileSlots(slots, spaces(), panes(), agents(), {
    mergeByName: activePrefs.merge,
    perTerminal: saved.mode === "space" || saved.mode === "all",
  });
  if (!finalSlots.length) return exitWall();

  const nextMaxKey = maximizedKey !== undefined ? maximizedKey : (saved.maximizedKey ?? null);
  const validMaxKey = nextMaxKey && finalSlots.some((s) => slotKeyOf(s) === nextMaxKey) ? nextMaxKey : null;
  const nextCustom = customTree !== undefined ? Boolean(customTree) : Boolean(saved.customTree);

  let nextSplitTree;
  if (splitTree === null) {
    nextSplitTree = buildSplitTreeFromSlots(finalSlots, { density: activePrefs.density, size: shared(SIZE_KEY) });
  } else if (splitTree !== undefined) {
    nextSplitTree = reconcileSplitTree(splitTree, finalSlots, { density: activePrefs.density, size: shared(SIZE_KEY) });
  } else {
    const synced = preserveWeights && !validMaxKey ? currentSyncedTree(saved, tree) : saved.splitTree;
    nextSplitTree = reconcileSplitTree(synced, finalSlots, { density: activePrefs.density, size: shared(SIZE_KEY) });
  }

  const nextSaved = {
    ...saved,
    slots: finalSlots,
    splitTree: nextSplitTree,
    customTree: nextCustom,
    maximizedKey: validMaxKey,
  };
  setShared(STATE_KEY, nextSaved);
  const nextTree = buildWallTree(tree, finalSlots, activePrefs, shared(SIZE_KEY), {
    splitTree: nextSplitTree,
    customTree: nextCustom,
    maximizedKey: validMaxKey,
  });
  run("layout.set", { layout: nextTree });

  let wantFocus = focusTerminal && finalSlots.some((s) => s.terminal === focusTerminal) ? focusTerminal : finalSlots[0]?.terminal;
  if (validMaxKey) {
    const maxSlot = finalSlots.find((s) => slotKeyOf(s) === validMaxKey);
    if (maxSlot) wantFocus = maxSlot.terminal;
  }
  if (wantFocus) run("pane.focus", { terminal: wantFocus });
}

function relayout() {
  const tree = layout();
  const saved = shared(STATE_KEY);
  if (!tree || !saved?.slots?.length || !findNode(tree, WALL_ID)) return;
  if (saved.maximizedKey || saved.customTree) return;
  const prefs = getPrefs();
  if (prefs.density === "focus") return;
  const maxCols = prefs.density === "2x2" ? 2 : 3;
  const wantTree = buildSplitTreeFromSlots(saved.slots, { density: prefs.density, size: shared(SIZE_KEY) });
  const curRowCounts =
    saved.splitTree?.kind === "run" && saved.splitTree.dir === "column"
      ? saved.splitTree.children.map((ch) => (ch.kind === "run" ? ch.children.length : 1))
      : [saved.slots.length];
  const wantRowCounts =
    wantTree?.kind === "run" && wantTree.dir === "column"
      ? wantTree.children.map((ch) => (ch.kind === "run" ? ch.children.length : 1))
      : [saved.slots.length];
  if (wantRowCounts.join() === curRowCounts.join()) return;
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    prefs,
    preserveWeights: false,
    splitTree: wantTree,
    customTree: false,
  });
}

function report(side, size) {
  const value = Math.round(side === "w" ? size.width : size.height);
  if (!value) return;
  const known = shared(SIZE_KEY) ?? {};
  const key = side === "w" ? "width" : "height";
  if (known[key] === value) return;
  setShared(SIZE_KEY, { ...known, [key]: value });
  relayout();
}

function exitWall(targetPane = null) {
  const tree = layout();
  const saved = shared(STATE_KEY);
  if (!tree || !saved?.children) throw new Error("Original layout was lost; switch layouts to recover.");
  const inWall = focused()?.terminal;
  const focusPane = targetPane ?? panes().find((p) => inWall && p.terminal === inWall)?.pane ?? saved.pane;

  const restored = { ...tree };
  restored.type = saved.type ?? "row";
  restored.children = saved.children;
  if (saved.options) restored.options = saved.options;
  else delete restored.options;
  if (saved.hasFontSize) restored.font_size = saved.fontSize;
  else delete restored.font_size;
  if (saved.hasTerminalPadding) restored.terminal_padding = saved.terminalPadding;
  else delete restored.terminal_padding;
  if (saved.hasBackground) restored.background = saved.background;
  else delete restored.background;

  run("layout.set", { layout: restored });
  setShared(STATE_KEY, null);
  setShared(PENDING_TAB_KEY, null);
  clearHistory();
  if (focusPane) run("pane.focus", { pane: focusPane });
}

function selectInitialSlots(mode, f, prefs) {
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  if (mode === "space" || mode === "all") {
    return ag.filter((a) => mode === "all" || a.space === f?.space).map((a) => terminalSlot(a.space, a.address));
  }
  const slots = buildSpaceSlots(sp, ps, ag, {
    filter: prefs.filter,
    maxTiles: densityMaxTiles(prefs.density),
    activeSpaceId: f?.space ?? null,
    mergeByName: prefs.merge,
  });
  if (prefs.density === "focus" && f?.space) {
    const idx = slots.findIndex((s) => slotOwnsSpace(s, f.space));
    if (idx > 0) return promoteToHero(slots, idx);
  }
  return slots;
}

function toggle(mode = "spaces") {
  const tree = layout();
  if (!tree || typeof tree !== "object") throw new Error("No layout is shown.");

  if (findNode(tree, WALL_ID)) {
    exitWall();
    return;
  }

  const prefs = getPrefs();
  const f = focused();
  const slots = selectInitialSlots(mode, f, prefs);
  if (!slots.length) {
    notify({ title: "Space Wall", body: mode === "space" ? "No agents in this space." : "No live terminals to tile.", level: "info" });
    return;
  }

  const initialTree = buildSplitTreeFromSlots(slots, { density: prefs.density, size: shared(SIZE_KEY) });
  clearHistory();
  setShared(STATE_KEY, {
    type: tree.type,
    children: tree.children,
    options: tree.options ?? null,
    hasFontSize: Object.prototype.hasOwnProperty.call(tree, "font_size"),
    fontSize: tree.font_size,
    hasTerminalPadding: Object.prototype.hasOwnProperty.call(tree, "terminal_padding"),
    terminalPadding: tree.terminal_padding,
    hasBackground: Object.prototype.hasOwnProperty.call(tree, "background"),
    background: tree.background,
    pane: f?.pane ?? null,
    mode,
    slots,
    splitTree: initialTree,
    customTree: false,
    maximizedKey: null,
  });

  const nextTree = buildWallTree(tree, slots, prefs, shared(SIZE_KEY), { splitTree: initialTree, customTree: false });
  run("layout.set", { layout: nextTree });
  const focusAddr = f?.terminal && slots.some((s) => s.terminal === f.terminal) ? f.terminal : slots[0].terminal;
  run("pane.focus", { terminal: focusAddr });
}

function refreshWallFromPrefs(patch) {
  const prevPrefs = getPrefs();
  const nextPrefs = setPrefs(patch);
  const saved = shared(STATE_KEY);
  if (!saved) return;
  const structural =
    "filter" in patch ||
    "merge" in patch ||
    "density" in patch;
  if (structural) {
    const slots = selectInitialSlots(saved.mode || "spaces", focused(), nextPrefs);
    if (!slots.length) return;
    const label = "density" in patch ? `preset ${nextPrefs.density}` : "filter" in patch ? `filter ${nextPrefs.filter}` : "toggle merge";
    applyWallSlots(slots, {
      focusTerminal: focused()?.terminal,
      prefs: nextPrefs,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: null,
      customTree: false,
      undoLabel: label,
    });
  } else {
    applyWallSlots(saved.slots, { focusTerminal: focused()?.terminal, prefs: nextPrefs, preserveWeights: true });
  }
}

function equalizeWall() {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length) return;
  const synced = currentSyncedTree(saved, layout());
  const nextTree = saved.customTree && synced ? equalizeSplitTree(synced) : null;
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: nextTree,
    undoLabel: "equalize splits",
  });
}

function resetWallSlots() {
  const saved = shared(STATE_KEY);
  if (!saved) return;
  const prefs = getPrefs();
  const slots = selectInitialSlots(saved.mode || "spaces", focused(), prefs);
  if (slots.length) {
    applyWallSlots(slots, {
      focusTerminal: focused()?.terminal,
      prefs,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: null,
      customTree: false,
      undoLabel: "reset wall",
    });
  }
}

function undoWall() {
  const saved = shared(STATE_KEY);
  if (!saved || !findNode(layout(), WALL_ID)) return;
  const hist = getHistory();
  if (!hist.undo.length) {
    notify({ title: "Space Wall", body: "Nothing to undo.", level: "info" });
    return;
  }
  const snap = hist.undo[hist.undo.length - 1];
  const currentSnap = {
    label: snap.label,
    slots: saved.slots.map((s) => ({ ...s })),
    splitTree: cloneSplitTree(currentSyncedTree(saved, layout())),
    customTree: Boolean(saved.customTree),
  };
  setShared(HISTORY_KEY, {
    undo: hist.undo.slice(0, -1),
    redo: [...hist.redo, currentSnap].slice(-MAX_HISTORY),
  });
  applyWallSlots(snap.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: snap.splitTree,
    customTree: snap.customTree,
  });
  notify({ title: "Space Wall", body: `Undid: ${snap.label}`, level: "info" });
}

function redoWall() {
  const saved = shared(STATE_KEY);
  if (!saved || !findNode(layout(), WALL_ID)) return;
  const hist = getHistory();
  if (!hist.redo.length) {
    notify({ title: "Space Wall", body: "Nothing to redo.", level: "info" });
    return;
  }
  const snap = hist.redo[hist.redo.length - 1];
  const currentSnap = {
    label: snap.label,
    slots: saved.slots.map((s) => ({ ...s })),
    splitTree: cloneSplitTree(currentSyncedTree(saved, layout())),
    customTree: Boolean(saved.customTree),
  };
  setShared(HISTORY_KEY, {
    undo: [...hist.undo, currentSnap].slice(-MAX_HISTORY),
    redo: hist.redo.slice(0, -1),
  });
  applyWallSlots(snap.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: snap.splitTree,
    customTree: snap.customTree,
  });
  notify({ title: "Space Wall", body: `Redid: ${snap.label}`, level: "info" });
}

function splitTileWithSlot(targetLeafId, side, newSlot, label = null) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const newKey = slotKeyOf(newSlot);
  const existingLeaf = findLeafBySlotKey(synced, newKey);

  if (existingLeaf) {
    if (existingLeaf.id === targetLeafId) return false;
    const moved = moveLeafInTree(synced, existingLeaf.id, targetLeafId, side);
    if (!moved.ok) {
      if (moved.reason === "depth") {
        notify({ title: "Space Wall", body: "Max split depth reached (3 levels). Move or merge a tile first.", level: "warning" });
      }
      return false;
    }
    applyWallSlots(saved.slots, {
      focusTerminal: newSlot.terminal,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: moved.tree,
      customTree: true,
      undoLabel: label || `move ${newSlot.name || "tile"} ${side}`,
    });
    return true;
  }

  const inserted = insertLeafInTree(synced, targetLeafId, side, newKey);
  if (!inserted.ok) {
    const msg =
      inserted.reason === "depth"
        ? "Max split depth reached (3 levels) so Herdr stays fast and safe."
        : inserted.reason === "limit"
          ? "Space Wall holds up to 12 tiles at once."
          : "Could not split that tile.";
    notify({ title: "Space Wall", body: msg, level: "warning" });
    return false;
  }
  const nextSlots = [...saved.slots, newSlot];
  applyWallSlots(nextSlots, {
    focusTerminal: newSlot.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: inserted.tree,
    customTree: true,
    undoLabel: label || `split ${side} with ${newSlot.name || "space"}`,
  });
  return true;
}

function moveTileInWall(fromLeafId, targetLeafId, side, label = null) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const moved = moveLeafInTree(synced, fromLeafId, targetLeafId, side);
  if (!moved.ok) {
    if (moved.reason === "depth") {
      notify({ title: "Space Wall", body: "Max split depth reached (3 levels). Try another edge.", level: "warning" });
    }
    return false;
  }
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: moved.tree,
    customTree: true,
    undoLabel: label || `move tile ${side}`,
  });
  return true;
}

function removeTileFromWall(leafId, label = null) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const targetLeaf = listTreeLeaves(synced).find((l) => l.id === leafId);
  if (!targetLeaf) return false;
  const removed = removeLeafInTree(synced, leafId);
  if (!removed.ok) return false;
  const nextSlots = saved.slots.filter((s) => slotKeyOf(s) !== targetLeaf.slotKey);
  if (!nextSlots.length) return false;
  applyWallSlots(nextSlots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: removed.tree,
    customTree: true,
    undoLabel: label || "merge / close tile",
  });
  return true;
}

function resizeSplitBoundary(runId, index, deltaUnits) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const resized = resizeTreePair(synced, runId, index, deltaUnits);
  if (!resized.ok) return false;
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: resized.tree,
    customTree: saved.customTree,
    undoLabel: "resize split",
  });
  return true;
}

function openArrangeDialog({ selectedLeafId = "", movingLeafId = "" } = {}) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) {
    notify({ title: "Space Wall", body: "Open Space Wall first to arrange tiles.", level: "info" });
    return;
  }
  // Snapshot live dragged divider weights into saved.splitTree before opening Arrange
  const synced = currentSyncedTree(saved, layout());
  if (synced) setShared(STATE_KEY, { ...saved, splitTree: synced });
  openOverlay({
    mod: WALL_ID,
    kind: "dialog",
    width: 780,
    height: 520,
    props: { arrange: true, selectedLeafId, movingLeafId },
  });
}

function openSplitMenu(slotIdx) {
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const idx = Number.isInteger(slotIdx) && slotIdx >= 0 && slotIdx < slots.length ? slotIdx : focusedSlotIndex();
  if (idx < 0 || !slots[idx]) {
    notify({ title: "Space Wall", body: "Open Space Wall first to split a tile.", level: "info" });
    return;
  }
  const synced = currentSyncedTree(saved, layout());
  const leaf = findLeafBySlotKey(synced, slotKeyOf(slots[idx]));
  openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: 248,
    props: { splitMenu: true, slot: idx, leafId: leaf?.id ?? "" },
  });
}

function openSplitPickerFor(leafId, side, slotIdx = -1) {
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  let targetLeaf = leafId;
  if (!targetLeaf) {
    const idx = slotIdx >= 0 ? slotIdx : focusedSlotIndex();
    const synced = currentSyncedTree(saved, layout());
    targetLeaf = (idx >= 0 && slots[idx] ? findLeafBySlotKey(synced, slotKeyOf(slots[idx]))?.id : null) ?? listTreeLeaves(synced)[0]?.id;
  }
  if (!targetLeaf) {
    notify({ title: "Space Wall", body: "Open Space Wall first to split a tile.", level: "info" });
    return;
  }
  openOverlay({
    mod: WALL_ID,
    kind: "dialog",
    width: 440,
    height: 500,
    props: { picker: true, slot: "split", splitLeafId: targetLeaf, splitSide: side },
  });
}

function focusedSlotIndex() {
  const saved = shared(STATE_KEY);
  const curTerm = focused()?.terminal;
  if (!saved?.slots?.length || !curTerm) return -1;
  return saved.slots.findIndex((s) => s.terminal === curTerm);
}

function toggleMaximizeForSlot(slotIdx) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length) return;
  const idx = slotIdx >= 0 ? slotIdx : focusedSlotIndex();
  if (idx < 0 || idx >= saved.slots.length) return;
  const targetSlot = saved.slots[idx];
  const nextMax = toggleMaximizeKey(saved.maximizedKey ?? null, slotKeyOf(targetSlot));
  applyWallSlots(saved.slots, {
    focusTerminal: targetSlot.terminal,
    preserveWeights: !nextMax,
    maximizedKey: nextMax,
  });
}

function swapTreeSlotKeys(tree, keyA, keyB) {
  if (!tree || !keyA || !keyB || keyA === keyB) return tree;
  const copy = cloneSplitTree(tree);
  const walk = (n) => {
    if (!n) return;
    if (n.kind === "leaf") {
      if (n.slotKey === keyA) n.slotKey = keyB;
      else if (n.slotKey === keyB) n.slotKey = keyA;
      return;
    }
    for (const ch of n.children ?? []) walk(ch);
  };
  walk(copy);
  return copy;
}

function moveWallSlot(slotIdx, delta) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length) return;
  const idx = slotIdx >= 0 ? slotIdx : focusedSlotIndex();
  if (idx < 0) return;
  const target = idx + delta;
  if (target < 0 || target >= saved.slots.length) return;
  const moved = moveSlot(saved.slots, idx, delta);
  if (moved !== saved.slots) {
    const synced = currentSyncedTree(saved, layout());
    const swappedTree = swapTreeSlotKeys(synced, slotKeyOf(saved.slots[idx]), slotKeyOf(saved.slots[target]));
    applyWallSlots(moved, {
      focusTerminal: saved.slots[idx].terminal,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: swappedTree,
      undoLabel: delta < 0 ? "move tile earlier" : "move tile later",
    });
  }
}

function promoteWallSlot(slotIdx) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length) return;
  const idx = slotIdx >= 0 ? slotIdx : focusedSlotIndex();
  if (idx <= 0) return;
  const promoted = promoteToHero(saved.slots, idx);
  if (promoted !== saved.slots) {
    const synced = currentSyncedTree(saved, layout());
    const swappedTree = swapTreeSlotKeys(synced, slotKeyOf(saved.slots[0]), slotKeyOf(saved.slots[idx]));
    applyWallSlots(promoted, {
      focusTerminal: saved.slots[idx].terminal,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: swappedTree,
      undoLabel: "promote tile to hero",
    });
  }
}

function jumpToAgent(agent) {
  if (!agent) return;
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length) return;
  const exact = saved.slots.findIndex((s) => s.terminal === agent.address);
  const idx = exact >= 0 ? exact : saved.slots.findIndex((s) => slotOwnsSpace(s, agent.space));
  if (idx >= 0) {
    const slot = saved.slots[idx];
    const clearMax = saved.maximizedKey && saved.maximizedKey !== slotKeyOf(slot) ? null : saved.maximizedKey;
    if (slot.terminal === agent.address && clearMax === saved.maximizedKey) {
      run("pane.focus", { terminal: agent.address });
      return;
    }
    const next = switchCardTerminal(saved.slots, idx, agent.address);
    applyWallSlots(next, { focusTerminal: agent.address, preserveWeights: true, maximizedKey: clearMax });
    return;
  }
  // Off-wall agent: respect Merge preference when constructing the new slot
  const prefs = getPrefs();
  const allSpaces = spaces();
  const groups = groupSpacesForWall(allSpaces, { mergeByName: prefs.merge });
  const grp = groups.find((g) => g.spaceIds.includes(agent.space));
  const targetSlot = grp
    ? { key: grp.key, name: grp.name, spaceId: grp.spaceIds[0], spaceIds: grp.spaceIds, terminal: agent.address }
    : { spaceId: agent.space, spaceIds: [agent.space], terminal: agent.address };
  const slotTarget = saved.slots.length < 6 ? "add" : saved.slots.length - 1;
  const next = applySpaceSwap(saved.slots, slotTarget, targetSlot);
  applyWallSlots(next, { focusTerminal: agent.address, preserveWeights: false, maximizedKey: null });
}

function go(direction) {
  const tree = layout();
  const wall = findNode(tree, WALL_ID);
  const current = focused()?.terminal;
  const saved = shared(STATE_KEY);
  if (!wall || !current || !saved?.slots?.length) {
    run("pane.go", { direction });
    return;
  }
  const curSlot = saved.slots.find((s) => s.terminal === current);
  const synced = currentSyncedTree(saved, tree);
  if (curSlot && synced) {
    const targetKey = treeNavTarget(direction, slotKeyOf(curSlot), synced);
    const targetSlot = targetKey ? saved.slots.find((s) => slotKeyOf(s) === targetKey) : null;
    if (targetSlot?.terminal) {
      run("pane.focus", { terminal: targetSlot.terminal });
      return;
    }
  }
  const geom = gridGeometry(tree);
  const target = wallNavTarget(direction, current, geom);
  if (target) run("pane.focus", { terminal: target });
}

function openNewTabMenu(slotIdx, spaceId = null) {
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const idx = Number.isInteger(slotIdx) && slotIdx >= 0 && slotIdx < slots.length ? slotIdx : focusedSlotIndex(slots);
  if (idx < 0 || !slots[idx]) {
    notify({ title: "Space Wall", body: "Open Space Wall first to create a tab in a tile.", level: "info" });
    return;
  }
  const slotObj = slots[idx];
  const sp = spaces();
  const groupSpaces = resolveSlotSpaces(slotObj, sp);
  const ps = panes();
  const ag = agents();
  const items = terminalsForGroup(groupSpaces, ps, ag);
  const activeItem = items.find((i) => i.terminal === slotObj.terminal) ?? items[0];
  const targetSpaceId = spaceId ?? activeItem?.spaceId ?? groupSpaces[0]?.id ?? slotObj.spaceId;
  openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: 260,
    props: { newTab: true, slot: idx, spaceId: targetSpaceId },
  });
}

function applySpawned(found) {
  const saved = shared(STATE_KEY);
  const pending = shared(PENDING_TAB_KEY);
  setShared(PENDING_TAB_KEY, null);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) return;
  if (found.kind === "space") {
    const prefs = getPrefs();
    const groups = groupSpacesForWall(spaces(), { mergeByName: prefs.merge });
    const grp = groups.find((g) => g.spaceIds.includes(found.space.id));
    const targetSlot = grp
      ? { key: grp.key, name: grp.name, spaceId: grp.spaceIds[0], spaceIds: grp.spaceIds, terminal: found.terminal }
      : { spaceId: found.space.id, spaceIds: [found.space.id], terminal: found.terminal };
    if (pending?.splitLeafId && pending?.splitSide) {
      splitTileWithSlot(pending.splitLeafId, pending.splitSide, targetSlot, `split ${pending.splitSide} with new space`);
      return;
    }
    const next = applySpaceSwap(saved.slots, found.slotTarget, targetSlot);
    applyWallSlots(next, { focusTerminal: found.terminal, preserveWeights: found.slotTarget !== "add", maximizedKey: null, undoLabel: "add new space" });
    return;
  }
  const idx = found.slotIdx;
  if (idx >= 0 && idx < saved.slots.length) {
    const next = switchCardTerminal(saved.slots, idx, found.terminal);
    applyWallSlots(next, { focusTerminal: found.terminal, preserveWeights: true });
  }
}

const COMMANDS = {
  toggle: () => toggle("spaces"),
  new_tab: () => openNewTabMenu(-1),
  arrange: () => openArrangeDialog(),
  split_right: () => openSplitPickerFor("", "right"),
  split_down: () => openSplitPickerFor("", "bottom"),
  undo: () => undoWall(),
  redo: () => redoWall(),
  space: () => toggle("space"),
  all: () => toggle("all"),
  focus: () => {
    const prefs = getPrefs();
    const nextDensity = prefs.density === "focus" ? "auto" : "focus";
    if (!findNode(layout(), WALL_ID)) {
      setPrefs({ density: nextDensity });
      toggle("spaces");
    } else {
      refreshWallFromPrefs({ density: nextDensity });
    }
  },
  cats: () => refreshWallFromPrefs({ cats: !getPrefs().cats }),
  maximize: () => toggleMaximizeForSlot(-1),
  equalize: () => equalizeWall(),
  promote: () => promoteWallSlot(-1),
  move_left: () => moveWallSlot(-1, -1),
  move_right: () => moveWallSlot(-1, 1),
  left: () => go("left"),
  right: () => go("right"),
  up: () => go("up"),
  down: () => go("down"),
};

function attempt(fn) {
  try {
    fn();
  } catch (e) {
    notify({ title: "Space Wall", body: String(e?.message ?? e), level: "error" });
  }
}

// ── UI Pieces ───────────────────────────────────────────────────────────────

function statusBadge(t, status, compact = true) {
  if (status === "working") {
    return svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
  }
  if (status === "blocked") {
    return h_flex()
      .flex_none()
      .px(compact ? 4 : 6)
      .h(16)
      .rounded(4)
      .bg(withAlpha(t.blocked, "28"))
      .items_center()
      .text_size(10)
      .font_bold()
      .text_color(t.blocked)
      .child(compact ? "!" : "Needs you");
  }
  if (status === "done") {
    return div().size(7).flex_none().rounded(4).bg(t.done);
  }
  if (status === "idle") {
    return div().size(7).flex_none().rounded(4).border(1.5).border_color(t.dim);
  }
  return div().size(5).flex_none().rounded(3).bg(t.border);
}

function programIcon(t, prog, size = 12) {
  if (!prog?.icon) return null;
  return prog.tint ? svg(prog.icon).size(size).flex_none().text_color(t.muted) : image(prog.icon).w(size).h(size).flex_none();
}

function machineChip(machine, dark = false, compact = true) {
  const color = machineColorHex(machine, dark);
  const label = machineLabel(machine);
  return h_flex()
    .px(compact ? 4 : 5)
    .h(compact ? 15 : 16)
    .gap(3)
    .rounded(4)
    .bg(withAlpha(color, dark ? "26" : "1f"))
    .border(1)
    .border_color(withAlpha(color, dark ? "55" : "44"))
    .items_center()
    .flex_none()
    .child(div().size(5).rounded(3).bg(color))
    .child(div().text_size(9.5).font_semibold().text_color(color).child(label));
}

function renderTopBar() {
  const t = theme();
  const w = window();
  const mac = w?.platform === "macos";
  const windows = w?.platform === "windows";
  const prefs = getPrefs();
  const saved = shared(STATE_KEY);
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const curTerm = focused()?.terminal ?? null;
  const slots = saved?.slots ?? [];
  const showMergeToggle = hasMergeableSpaces(sp);

  // Publish visual wall order so Herdr's agent.next / agent.prev / agent.select follow Space Wall
  if (slots.length && ag.length && !checking()) {
    const onWall = slots.map((s) => s.terminal).filter((addr) => ag.some((a) => a.address === addr));
    const rest = ag.map((a) => a.address).filter((addr) => !onWall.includes(addr));
    setAgentOrder([...onWall, ...rest]);
  }

  const groups = groupSpacesForWall(sp, { mergeByName: prefs.merge });
  const offWallCount = groups.filter(
    (g) => !slots.some((s) => slotKeyOf(s) === g.key || g.spaceIds.some((id) => slotOwnsSpace(s, id))) && terminalsForGroup(g.spaces, ps, ag).length > 0,
  ).length;

  const blocked = ag.filter((a) => a.status === "blocked");
  const workingCount = ag.filter((a) => a.status === "working").length;
  const done = ag.filter((a) => a.status === "done");

  const nextBlocked = cycleAttention(blocked, curTerm);
  const nextDone = cycleAttention(done, curTerm);
  const isMaximized = Boolean(saved?.maximizedKey);

  const pillBtn = (id, label, active, onClick, tip = "") =>
    h_flex()
      .id(id)
      .h(22)
      .px(7)
      .rounded(6)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(11.5)
      .when(active, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
      .when(!active, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .child(label);

  const segGroup = (children) =>
    h_flex().p(2).gap(2).rounded(7).bg(t.raised).border(1).border_color(t.border).items_center().flex_none().children(children);

  const winIcon = (name) => svg(`mods/tabs/win-${name}.svg`).size(windows ? 15 : 13);
  const winBtn = (id, icon, tip, action) =>
    h_flex()
      .id(id)
      .size(windows ? 28 : 22)
      .rounded(6)
      .items_center()
      .justify_center()
      .flex_none()
      .cursor_pointer()
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click(() => run(action))
      .child(icon);

  const brandBadge = prefs.cats
    ? image(catSpritePath("marmalade", blocked.length ? "blocked" : workingCount ? "working" : "done")).w(22).h(22).flex_none()
    : div()
        .size(18)
        .rounded(5)
        .bg(t.accent)
        .flex()
        .items_center()
        .justify_center()
        .text_size(10)
        .font_bold()
        .text_color("#ffffff")
        .child("⊞");

  return h_flex()
    .id("space-wall-topbar")
    .size_full()
    .on_size_change((sz) => attempt(() => report("w", sz)))
    .pl(mac ? 82 : 12)
    .pr(10)
    .gap(7)
    .items_center()
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    // Left: Brand + tile count + attention chips (shrinks cleanly on narrow windows)
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(7)
        .items_center()
        .overflow_hidden()
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .flex_none()
            .child(brandBadge)
            .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child("Space Wall"))
            .child(
              div()
                .px(6)
                .py(1)
                .rounded(99)
                .bg(t.raised)
                .text_size(11)
                .text_color(t.muted)
                .child(`${slots.length} ${slots.length === 1 ? "tile" : "tiles"}`),
            ),
        )
        // In-wall maximize banner pill
        .when(isMaximized, (el) =>
          el.child(
            h_flex()
              .id("wall-restore-max")
              .h(22)
              .px(8)
              .gap(4)
              .rounded(99)
              .bg(withAlpha(t.accent, "24"))
              .border(1)
              .border_color(withAlpha(t.accent, "66"))
              .items_center()
              .flex_none()
              .cursor_pointer()
              .hover((s) => s.bg(withAlpha(t.accent, "38")))
              .tooltip("Restore full multi-tile wall")
              .on_mouse_down("left", stop)
              .on_click(() => attempt(() => equalizeWall()))
              .child(div().text_size(11).font_semibold().text_color(t.accent).child("▣ Restore grid")),
          ),
        )
        // Cycling attention chips
        .when(blocked.length > 0, (el) =>
          el.child(
            h_flex()
              .id("wall-jump-blocked")
              .h(22)
              .px(8)
              .gap(5)
              .rounded(99)
              .bg(withAlpha(t.blocked, "24"))
              .border(1)
              .border_color(withAlpha(t.blocked, "66"))
              .items_center()
              .flex_none()
              .cursor_pointer()
              .hover((s) => s.bg(withAlpha(t.blocked, "38")))
              .tooltip(`Cycle blocked → ${nextBlocked?.space_name ?? "agent"}`)
              .on_mouse_down("left", stop)
              .on_click(() => attempt(() => jumpToAgent(nextBlocked)))
              .child(div().size(6).rounded(3).bg(t.blocked))
              .child(div().text_size(11).font_semibold().text_color(t.blocked).child(`${blocked.length} needs you`)),
          ),
        )
        .when(workingCount > 0, (el) =>
          el.child(
            h_flex()
              .gap(4)
              .items_center()
              .flex_none()
              .text_size(11)
              .text_color(t.muted)
              .child(svg("mods/workspace-chrome/spinner.svg").size(11).text_color(t.working).spin(900))
              .child(`${workingCount} working`),
          ),
        )
        .when(done.length > 0, (el) =>
          el.child(
            h_flex()
              .id("wall-jump-done")
              .h(22)
              .px(7)
              .gap(4)
              .rounded(99)
              .items_center()
              .flex_none()
              .cursor_pointer()
              .bg(withAlpha(t.done, "1a"))
              .hover((s) => s.bg(withAlpha(t.done, "30")))
              .tooltip(`Cycle done → ${nextDone?.space_name ?? "agent"}`)
              .on_mouse_down("left", stop)
              .on_click(() => attempt(() => jumpToAgent(nextDone)))
              .child(div().size(6).rounded(3).bg(t.done))
              .child(div().text_size(11).font_medium().text_color(t.done).child(`${done.length} done`)),
          ),
        ),
    )
    // Right controls: Filter, Density (+Focus +Equalize +Arrange +Undo/Redo), Font, Merge, Cats, + Space, Exit
    .child(
      segGroup([
        pillBtn("wall-f-agents", "Agents", prefs.filter === "agents", () => refreshWallFromPrefs({ filter: "agents" }), "Show spaces with live agents"),
        pillBtn("wall-f-all", "All", prefs.filter === "all", () => refreshWallFromPrefs({ filter: "all" }), "Show all spaces including bare shells"),
      ]),
    )
    .child(
      (() => {
        const isCustom = Boolean(saved?.customTree);
        const hist = getHistory();
        const canUndo = hist.undo.length > 0;
        const canRedo = hist.redo.length > 0;
        const lastUndo = canUndo ? hist.undo[hist.undo.length - 1].label : "";
        const lastRedo = canRedo ? hist.redo[hist.redo.length - 1].label : "";
        return segGroup([
          pillBtn("wall-d-auto", "Auto", !isCustom && prefs.density === "auto", () => refreshWallFromPrefs({ density: "auto" }), "Show all matching spaces"),
          pillBtn("wall-d-4", "2×2", !isCustom && prefs.density === "2x2", () => refreshWallFromPrefs({ density: "2x2" }), "4 roomy tiles"),
          pillBtn("wall-d-6", "3×2", !isCustom && prefs.density === "3x2", () => refreshWallFromPrefs({ density: "3x2" }), "6 tiles max"),
          pillBtn("wall-d-focus", "Focus", !isCustom && prefs.density === "focus", () => refreshWallFromPrefs({ density: "focus" }), "Hero left tile + stacked side tiles"),
          pillBtn("wall-arrange", "Arrange", isCustom, () => openArrangeDialog(), "Arrange, split, move, resize, or merge tiles"),
          pillBtn("wall-equalize", "=", false, () => equalizeWall(), "Equalize split sizes"),
          ...(canUndo ? [pillBtn("wall-undo", "↩", false, () => undoWall(), `Undo ${lastUndo}`)] : []),
          ...(canRedo ? [pillBtn("wall-redo", "↪", false, () => redoWall(), `Redo ${lastRedo}`)] : []),
        ]);
      })(),
    )
    .child(
      segGroup([
        pillBtn(
          "wall-font-down",
          "A−",
          false,
          () => refreshWallFromPrefs({ fontSize: Math.max(MIN_FONT_SIZE, prefs.fontSize - 1) }),
          "Smaller terminal font",
        ),
        div().px(3).text_size(11).text_color(t.muted).child(`${prefs.fontSize}`),
        pillBtn(
          "wall-font-up",
          "A+",
          false,
          () => refreshWallFromPrefs({ fontSize: Math.min(MAX_FONT_SIZE, prefs.fontSize + 1) }),
          "Larger terminal font",
        ),
      ]),
    )
    .when(showMergeToggle, (el) =>
      el.child(
        h_flex()
          .id("wall-merge-toggle")
          .h(24)
          .px(7)
          .gap(4)
          .rounded(7)
          .border(1)
          .items_center()
          .flex_none()
          .cursor_pointer()
          .text_size(11.5)
          .when(prefs.merge, (el2) => el2.bg(t.selected).border_color(withAlpha(t.accent, "66")).text_color(t.foreground).font_medium())
          .when(!prefs.merge, (el2) => el2.bg(t.raised).border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
          .tooltip(prefs.merge ? "Merged same-name spaces across machines (click to split)" : "Separate tiles per machine (click to merge same-name spaces)")
          .on_mouse_down("left", stop)
          .on_click(() => attempt(() => refreshWallFromPrefs({ merge: !prefs.merge })))
          .child("⇄ Merge"),
      ),
    )
    .child(
      h_flex()
        .id("wall-cats-toggle")
        .h(24)
        .px(7)
        .gap(4)
        .rounded(7)
        .border(1)
        .items_center()
        .flex_none()
        .cursor_pointer()
        .text_size(11.5)
        .when(prefs.cats, (el) => el.bg(t.selected).border_color(withAlpha(t.accent, "66")).text_color(t.foreground).font_medium())
        .when(!prefs.cats, (el) => el.bg(t.raised).border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .tooltip(prefs.cats ? "Hide pixel-cat companions & Cat Lounge" : "Show pixel-cat companions & Cat Lounge")
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => refreshWallFromPrefs({ cats: !prefs.cats })))
        .child(image(catSpritePath("mochi", "done")).w(16).h(16).flex_none())
        .child("Cats"),
    )
    .when(offWallCount > 0, (el) =>
      el.child(
        h_flex()
          .id("wall-add-space")
          .h(24)
          .px(7)
          .gap(4)
          .rounded(7)
          .bg(t.raised)
          .border(1)
          .border_color(t.border)
          .items_center()
          .flex_none()
          .cursor_pointer()
          .text_size(11.5)
          .text_color(t.foreground)
          .hover((s) => s.bg(t.hover))
          .tooltip(`Add one of ${offWallCount} off-wall spaces`)
          .on_mouse_down("left", stop)
          .on_click(() =>
            openOverlay({
              mod: WALL_ID,
              kind: "dialog",
              width: 440,
              height: 500,
              props: { picker: true, slot: "add" },
            }),
          )
          .child(svg("mods/workspace-chrome/plus.svg").size(11))
          .child(`Space (${offWallCount})`),
      ),
    )
    .child(
      h_flex()
        .id("wall-exit")
        .h(24)
        .px(10)
        .rounded(7)
        .bg(withAlpha(t.accent, "22"))
        .border(1)
        .border_color(withAlpha(t.accent, "66"))
        .items_center()
        .flex_none()
        .cursor_pointer()
        .text_size(11.5)
        .font_semibold()
        .text_color(t.accent)
        .hover((s) => s.bg(withAlpha(t.accent, "36")))
        .tooltip("Exit Space Wall (Ctrl+Shift+A)")
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => exitWall()))
        .child("Exit"),
    )
    .when(Boolean(w?.buttons), (el) =>
      el.child(
        h_flex()
          .ml(4)
          .gap(4)
          .flex_none()
          .child(winBtn("wall-win-min", winIcon("min"), "Minimize", "window.minimize"))
          .child(winBtn("wall-win-max", winIcon(w?.maximized ? "restore" : "max"), w?.maximized ? "Restore" : "Maximize", "window.maximize"))
          .child(winBtn("wall-win-close", winIcon("close"), "Close window", "window.close")),
      ),
    );
}

function renderCardHeader(p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const saved = shared(STATE_KEY);
  const f = focused();
  const now = Date.now();
  const slots = saved?.slots ?? [];
  const showMergeToggle = hasMergeableSpaces(sp);

  // Publish visual wall order so Herdr's agent.next / agent.prev / agent.select follow Space Wall
  if (slots.length && ag.length && !checking()) {
    const onWall = slots.map((s) => s.terminal).filter((addr) => ag.some((a) => a.address === addr));
    const rest = ag.map((a) => a.address).filter((addr) => !onWall.includes(addr));
    setAgentOrder([...onWall, ...rest]);
  }
  const slotIdx = Number(p.slot);
  const totalSlots = slots.length;

  const slotObj = slots[slotIdx] ?? { spaceId: p.spaceId, spaceIds: [p.spaceId], terminal: p.terminal };
  const groupSpaces = resolveSlotSpaces(slotObj, sp);
  const primarySpace = groupSpaces[0] ?? sp.find((s) => s.id === p.spaceId);
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const items = terminalsForGroup(groupSpaces, ps, ag).map((item) => labelTab(item, labels));
  const machineGroups = groupItemsByMachine(items, dark);
  const isMultiMachine = machineGroups.length > 1;

  const activeItem = items.find((i) => i.terminal === p.terminal) ?? items[0];
  const isFocused = f?.terminal === p.terminal;
  const { hex: accent, breed } = spaceColorInfo(primarySpace ?? { id: p.spaceId, name: slotObj.name });

  const urgentStatus = groupUrgentStatus(groupSpaces, items, activeItem);
  const topStripeColor = urgentStatus === "blocked" ? t.blocked : isFocused ? t.accent : accent;
  const isMaximized = Boolean(p.maximized);
  const canRemove = totalSlots > 1 && !isMaximized;
  const canMoveLeft = slotIdx > 0 && !isMaximized;
  const canMoveRight = slotIdx >= 0 && slotIdx < totalSlots - 1 && !isMaximized;
  const canPromote = Boolean(p.focusMode && slotIdx > 0 && !isMaximized);

  const headerBg =
    urgentStatus === "blocked"
      ? withAlpha(t.blocked, "1a")
      : prefs.cats
        ? isFocused
          ? withAlpha(accent, "24")
          : withAlpha(accent, "12")
        : isFocused
          ? t.raised
          : t.chrome;

  const openPicker = () =>
    openOverlay({
      mod: WALL_ID,
      kind: "dialog",
      width: 440,
      height: 500,
      props: { picker: true, slot: slotIdx },
    });

  const zoomIntoCard = () => {
    const paneId = activeItem?.pane ?? ps.find((x) => x.terminal === p.terminal)?.pane ?? null;
    exitWall(paneId);
  };

  const dismissCard = () => {
    const state = shared(STATE_KEY);
    const cur = state?.slots ?? [];
    const targetLeafId = p.leafId || findLeafBySlotKey(currentSyncedTree(state, layout()), slotKeyOf(slotObj))?.id;
    if (targetLeafId && removeTileFromWall(targetLeafId, `merge / close ${displayName}`)) return;
    const next = removeSlot(cur, slotIdx);
    if (next.length !== cur.length) applyWallSlots(next, { preserveWeights: false, maximizedKey: null, undoLabel: `close ${displayName}` });
  };

  const pickTab = (termAddr) => {
    const state = shared(STATE_KEY);
    const cur = state?.slots ?? [];
    const existing = cur.find((s) => s.terminal === termAddr);
    if (existing) {
      applyWallSlots(cur, { focusTerminal: termAddr, maximizedKey: state.maximizedKey ? slotKeyOf(existing) : null });
      return;
    }
    const next = switchCardTerminal(cur, slotIdx, termAddr);
    applyWallSlots(next, { focusTerminal: termAddr, preserveWeights: true });
  };

  const renderTabPill = (item, pillKey, nameCounts, maxLen) => {
    const selected = item.terminal === p.terminal;
    const iconEl = programIcon(t, item.program);
    const rawLabel = (nameCounts.get(item.tabName) ?? 0) > 1 ? `${item.tabName} #${item.tabIndex}` : item.tabName;
    const chars = [...rawLabel];
    const label = chars.length > maxLen ? `${chars.slice(0, maxLen - 1).join("")}…` : rawLabel;
    const elapsed = item.isAgent && (selected || item.status === "blocked" || item.status === "working") ? formatElapsed(item.since, now) : "";
    const tipBase = `${machineLabel(item.machine)} · ${item.title ? `${item.tabName} — ${item.title}` : item.tabName}`;
    return h_flex()
      .id(pillKey)
      .h(20)
      .px(5)
      .gap(4)
      .rounded(5)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(11)
      .when(selected, (el) => el.bg(t.selected).text_color(t.foreground).font_medium().border(1).border_color(t.border))
      .when(!selected, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(item.tabId ? `${tipBase} (double-click rename · right-click menu)` : tipBase)
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        if (e.click_count === 2 && item.tabId) run("tab.rename", { id: item.tabId });
      })
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        if (item.tabId) {
          openOverlay({
            mod: "menu",
            kind: "popup",
            width: 200,
            props: { tab: "tab", target: { id: item.tabId, space: item.spaceId } },
          });
        }
      })
      .on_click(() => attempt(() => pickTab(item.terminal)))
      .child(statusBadge(t, item.status, true))
      .when(Boolean(iconEl), (el) => el.child(iconEl))
      .child(label)
      .when(Boolean(elapsed), (el) => el.child(div().text_size(9.5).text_color(t.dim).child(elapsed)))
      .when(Boolean(selected && item.tabId), (el) =>
        el.child(
          h_flex()
            .id(`${pillKey}-close`)
            .size(14)
            .rounded(3)
            .items_center()
            .justify_center()
            .flex_none()
            .text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Close tab")
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              cx.stop_propagation();
              attempt(() => run("tab.close", { id: item.tabId }));
            })
            .child(svg("mods/pane/close.svg").size(9)),
        ),
      );
  };

  let tabAreaChildren;
  if (isMultiMachine) {
    // Group tabs visibly by machine inside the unified tile
    tabAreaChildren = machineGroups.map((mg, gIdx) => {
      const counts = new Map();
      for (const it of mg.items) counts.set(it.tabName, (counts.get(it.tabName) ?? 0) + 1);
      const hasActive = mg.items.some((it) => it.terminal === p.terminal);
      const shown = mg.items.slice(0, 4);
      const extra = mg.items.length - shown.length;
      return h_flex()
        .id(`wall-mg-${slotIdx}-${gIdx}`)
        .h(24)
        .px(4)
        .gap(3)
        .rounded(6)
        .items_center()
        .flex_none()
        .bg(withAlpha(mg.color, hasActive ? "1c" : "0e"))
        .border(1)
        .border_color(withAlpha(mg.color, hasActive ? "88" : "33"))
        .child(
          h_flex()
            .gap(3)
            .px(2)
            .items_center()
            .flex_none()
            .child(div().size(5).rounded(3).bg(mg.color))
            .child(div().text_size(9.5).font_semibold().text_color(mg.color).child(mg.label)),
        )
        .children(shown.map((it, i) => renderTabPill(it, `wall-mpill-${slotIdx}-${gIdx}-${i}`, counts, 12)))
        .when(extra > 0, (el) => el.child(div().text_size(9.5).text_color(t.dim).child(`+${extra}`)));
    });
  } else {
    const counts = new Map();
    for (const it of items) counts.set(it.tabName, (counts.get(it.tabName) ?? 0) + 1);
    const shown = items.slice(0, 6);
    tabAreaChildren = shown.map((it, i) => renderTabPill(it, `wall-pill-${slotIdx}-${i}`, counts, 15));
    if (items.length > 6) {
      tabAreaChildren.push(div().text_size(10).text_color(t.dim).child(`+${items.length - 6}`));
    }
  }

  const displayName = primarySpace?.name ?? slotObj.name ?? p.spaceId;
  // In-tile "+" button to launch a new terminal or agent tab directly inside this tile's space
  const targetNewTabSpaceId = activeItem?.spaceId ?? primarySpace?.id ?? p.spaceId;
  tabAreaChildren.push(
    h_flex()
      .id(`wall-newtab-${slotIdx}`)
      .size(20)
      .rounded(5)
      .items_center()
      .justify_center()
      .flex_none()
      .cursor_pointer()
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(isMultiMachine ? `New tab in ${displayName} (pick machine & agent)` : `New tab in ${displayName}`)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(() => openNewTabMenu(slotIdx, targetNewTabSpaceId)))
      .child(svg("mods/workspace-chrome/plus.svg").size(12)),
  );

  const iconAction = (id, label, tip, onClick, active = false) =>
    h_flex()
      .id(id)
      .size(19)
      .rounded(5)
      .items_center()
      .justify_center()
      .flex_none()
      .cursor_pointer()
      .text_size(11)
      .when(active, (el) => el.bg(withAlpha(t.accent, "28")).text_color(t.accent).font_semibold())
      .when(!active, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .child(label);

  const spaceAvatar = prefs.cats
    ? image(catSpritePath(breed, urgentStatus)).w(22).h(22).flex_none()
    : h_flex()
        .size(16)
        .rounded(4)
        .bg(accent)
        .items_center()
        .justify_center()
        .flex_none()
        .text_size(10)
        .font_bold()
        .text_color("#ffffff")
        .child(spaceGlyph(displayName));

  return v_flex()
    .id(`wall-card-hdr-${slotIdx}`)
    .size_full()
    .bg(headerBg)
    .border_b(1)
    .border_color(t.border)
    // Top 2px signature color / blocked glow stripe
    .child(div().w_full().h(2).flex_none().bg(topStripeColor))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .px(7)
        .gap(5)
        .items_center()
        // Space switcher trigger (click to swap space into/out of this tile)
        .child(
          h_flex()
            .id(`wall-swap-${slotIdx}`)
            .h(24)
            .px(4)
            .gap(5)
            .rounded(6)
            .items_center()
            .flex_none()
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .tooltip(isMultiMachine ? `Unified across ${machineGroups.map((g) => g.label).join(" + ")} — click to switch tile` : "Switch or swap space in this tile")
            .on_mouse_down("left", stop)
            .on_click(openPicker)
            .child(spaceAvatar)
            .child(
              div()
                .max_w(115)
                .truncate()
                .text_size(12)
                .font_semibold()
                .text_color(t.foreground)
                .child(displayName),
            )
            // Hero badge in Focus mode
            .when(Boolean(p.focusMode && slotIdx === 0 && !isMaximized), (el) =>
              el.child(div().text_size(10).text_color(t.accent).child("★")),
            )
            // Single-machine remote pill (color-coded) OR multi-machine dot indicator
            .when(!isMultiMachine && Boolean(primarySpace?.machine), (el) => el.child(machineChip(primarySpace.machine, dark, true)))
            .when(isMultiMachine, (el) =>
              el.child(
                h_flex()
                  .gap(2)
                  .px(4)
                  .h(15)
                  .rounded(99)
                  .bg(t.raised)
                  .border(1)
                  .border_color(t.border)
                  .items_center()
                  .flex_none()
                  .children(machineGroups.map((mg) => div().size(5).rounded(3).bg(mg.color))),
              ),
            )
            .child(div().text_size(10).text_color(t.dim).child("▾")),
        )
        // Divider
        .child(div().w(1).h(12).flex_none().bg(t.border))
        // Per-space (or per-machine grouped) live tab & agent pills
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(4)
            .items_center()
            .overflow_hidden()
            .children(tabAreaChildren),
        )
        // Right window-management actions: Split ◫, Move ‹/›, Promote ★, Maximize □/▣, Zoom ⤢, Merge/Hide ×
        .child(
          h_flex()
            .gap(1)
            .flex_none()
            .items_center()
            .when(!isMaximized, (el) =>
              el.child(iconAction(`wall-split-${slotIdx}`, "◫", "Split, move, or merge this tile", () => openSplitMenu(slotIdx))),
            )
            .when(canMoveLeft, (el) => el.child(iconAction(`wall-ml-${slotIdx}`, "‹", "Move tile earlier", () => moveWallSlot(slotIdx, -1))))
            .when(canMoveRight, (el) => el.child(iconAction(`wall-mr-${slotIdx}`, "›", "Move tile later", () => moveWallSlot(slotIdx, 1))))
            .when(canPromote, (el) => el.child(iconAction(`wall-hero-${slotIdx}`, "★", "Promote tile to Hero", () => promoteWallSlot(slotIdx))))
            .when(totalSlots > 1 || isMaximized, (el) =>
              el.child(
                iconAction(
                  `wall-max-${slotIdx}`,
                  isMaximized ? "▣" : "□",
                  isMaximized ? "Restore multi-tile grid" : "Maximize tile inside Space Wall",
                  () => toggleMaximizeForSlot(slotIdx),
                  isMaximized,
                ),
              ),
            )
            .child(iconAction(`wall-zoom-${slotIdx}`, "⤢", "Open in normal Herdr view", zoomIntoCard))
            .when(canRemove, (el) =>
              el.child(iconAction(`wall-rm-${slotIdx}`, svg("mods/pane/close.svg").size(11), "Merge / close tile", dismissCard)),
            ),
        ),
    );
}

function renderCatLounge() {
  const t = theme();
  const dark = isDarkHex(t.background);
  const sp = spaces();
  const ag = agents();
  const saved = shared(STATE_KEY);
  const f = focused();
  const now = Date.now();

  const spaceById = new Map(sp.map((s) => [s.id, s]));
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const spaceOrder = new Map(sp.map((s, i) => [s.id, i]));
  const onWallTerms = new Set((saved?.slots ?? []).map((s) => s.terminal));

  const sorted = [...ag].sort((a, b) => (spaceOrder.get(a.space) ?? 999) - (spaceOrder.get(b.space) ?? 999));

  const workingCount = sorted.filter((a) => a.status === "working").length;
  const blockedCount = sorted.filter((a) => a.status === "blocked").length;

  const chips = sorted.map((agent, idx) => {
    const space = spaceById.get(agent.space);
    const { hex: accent, breed } = spaceColorInfo(space ?? { id: agent.space, name: agent.space_name });
    const mColor = machineColorHex(space?.machine, dark);
    const isFocused = f?.terminal === agent.address;
    const isBlocked = agent.status === "blocked";
    const onWall = onWallTerms.has(agent.address);
    const elapsed = formatElapsed(agent.since, now);
    const iconEl = programIcon(t, agent.program, 11);
    const tag = labels.get(agent.address);
    const spaceName = space?.name ?? agent.space_name ?? "space";
    const rawName = tag?.name || spaceName;
    const label = [...rawName].length > 13 ? `${[...rawName].slice(0, 12).join("")}…` : rawName;
    const description = [tag?.name, spaceName, tag?.info].filter(Boolean).join(" · ");
    const stateText =
      agent.status === "blocked" ? "needs you!" : agent.status === "working" ? "coding" : agent.status === "done" ? "done" : "napping";

    return h_flex()
      .id(`wall-cat-${idx}`)
      .h(28)
      .px(6)
      .gap(5)
      .rounded(8)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .border(1)
      .when(isBlocked, (el) => el.bg(withAlpha(t.blocked, "22")).border_color(withAlpha(t.blocked, "88")))
      .when(!isBlocked && isFocused, (el) => el.bg(withAlpha(accent, "28")).border_color(t.accent))
      .when(!isBlocked && !isFocused && onWall, (el) => el.bg(t.raised).border_color(t.border))
      .when(!isBlocked && !isFocused && !onWall, (el) => el.bg(t.chrome).border_color(t.border).opacity(0.8))
      .hover((s) => s.bg(t.hover).opacity(1))
      .tooltip(`${description} (${machineLabel(space?.machine)}) · ${agent.program?.name ?? agent.app ?? "agent"} · ${stateText}${elapsed ? ` (${elapsed})` : ""}`)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(() => jumpToAgent(agent)))
      .child(image(catSpritePath(breed, agent.status)).w(24).h(24).flex_none())
      .when(Boolean(iconEl), (el) => el.child(iconEl))
      .child(
        div()
          .text_size(11)
          .when(isFocused || isBlocked, (el) => el.font_semibold().text_color(isBlocked ? t.blocked : t.foreground))
          .when(!isFocused && !isBlocked, (el) => el.font_medium().text_color(t.foreground))
          .child(label),
      )
      .when(Boolean(space?.machine), (el) =>
        el.child(div().text_size(9.5).font_medium().text_color(mColor).child(`@${space.machine}`)),
      )
      .when(Boolean(elapsed), (el) => el.child(div().text_size(9.5).text_color(t.dim).child(elapsed)));
  });

  const summaryParts = [`${sorted.length} ${sorted.length === 1 ? "cat" : "cats"}`];
  if (workingCount) summaryParts.push(`${workingCount} coding`);
  if (blockedCount) summaryParts.push(`${blockedCount} meowing`);

  return h_flex()
    .id("space-wall-cat-lounge")
    .size_full()
    .px(10)
    .gap(8)
    .items_center()
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .child(
      h_flex()
        .gap(5)
        .items_center()
        .flex_none()
        .child(div().text_size(11).font_semibold().text_color(t.muted).child("Cat Lounge"))
        .child(div().w(1).h(12).bg(t.border)),
    )
    .child(
      h_flex()
        .id("space-wall-lounge-strip")
        .flex_1()
        .min_w(0)
        .gap(5)
        .items_center()
        .overflow_x_scrollbar()
        .children(chips)
        .when(!chips.length, (el) => el.child(div().text_size(11).text_color(t.dim).child("All quiet — no live agents yet."))),
    )
    .child(
      div()
        .flex_none()
        .px(7)
        .py(2)
        .rounded(99)
        .bg(t.raised)
        .text_size(10.5)
        .text_color(t.muted)
        .child(summaryParts.join(" · ")),
    );
}

function renderSpacePicker(p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const showMergeToggle = hasMergeableSpaces(sp);

  // Publish visual wall order so Herdr's agent.next / agent.prev / agent.select follow Space Wall
  if (slots.length && ag.length && !checking()) {
    const onWall = slots.map((s) => s.terminal).filter((addr) => ag.some((a) => a.address === addr));
    const rest = ag.map((a) => a.address).filter((addr) => !onWall.includes(addr));
    setAgentOrder([...onWall, ...rest]);
  }
  const isAdd = p.slot === "add";
  const isSplit = p.slot === "split" && Boolean(p.splitLeafId && p.splitSide);
  const splitTargetLeaf = isSplit ? listTreeLeaves(saved?.splitTree).find((l) => l.id === p.splitLeafId) : null;
  const splitTargetSlot = splitTargetLeaf ? slots.find((s) => slotKeyOf(s) === splitTargetLeaf.slotKey) : null;
  const splitTargetName = splitTargetSlot?.name || sp.find((s) => s.id === splitTargetSlot?.spaceId)?.name || "tile";
  const currentKey = isSplit ? splitTargetLeaf?.slotKey ?? null : isAdd ? null : slotKeyOf(slots[p.slot]);

  const findSlotIdx = (key, spaceIds) =>
    slots.findIndex((s) => !s.perTerminal && (slotKeyOf(s) === key || spaceIds.some((id) => slotOwnsSpace(s, id))));

  const listChildren = [];

  const renderPickerRow = ({ key, name, groupSpaces, machines }) => {
    const items = terminalsForGroup(groupSpaces, ps, ag);
    if (!items.length) return null;
    const lead = leadTerminalForGroup(groupSpaces, ps, ag);
    const spaceIds = groupSpaces.map((s) => s.id);
    const agentCount = items.filter((i) => i.isAgent).length;
    const slotIdx = findSlotIdx(key, spaceIds);
    const isCurrent = Boolean(currentKey && (key === currentKey || spaceIds.includes(currentKey)));
    const { hex: accent, breed } = spaceColorInfo(groupSpaces[0]);
    const urgent = groupUrgentStatus(groupSpaces, items);

    const badgeText = isCurrent
      ? "Target"
      : isSplit
        ? slotIdx >= 0
          ? "Move here"
          : "Split"
        : slotIdx >= 0
          ? `Swap #${slotIdx + 1}`
          : isAdd
            ? "Add"
            : "Load";
    const disabled = isCurrent || (isAdd && slotIdx >= 0);

    const choose = () => {
      if (disabled) return;
      const targetSlot = { key, name, spaceId: spaceIds[0], spaceIds, terminal: lead };
      closeOverlay(p.overlay);
      if (isSplit) {
        splitTileWithSlot(p.splitLeafId, p.splitSide, targetSlot, `${slotIdx >= 0 ? "move" : "split"} ${name} ${p.splitSide}`);
        return;
      }
      const next = applySpaceSwap(slots, p.slot, targetSlot);
      const synced = currentSyncedTree(saved, layout());
      let nextTree;
      if (!isAdd && synced) {
        const oldKey = slotKeyOf(slots[p.slot]);
        if (slotIdx >= 0) {
          nextTree = swapTreeSlotKeys(synced, oldKey, slotKeyOf(slots[slotIdx]));
        } else {
          const copy = cloneSplitTree(synced);
          const leaf = findLeafBySlotKey(copy, oldKey);
          if (leaf) leaf.slotKey = key;
          nextTree = copy;
        }
      }
      applyWallSlots(next, {
        focusTerminal: lead,
        preserveWeights: !isAdd,
        maximizedKey: null,
        splitTree: nextTree,
        undoLabel: isAdd ? `add ${name}` : `switch tile to ${name}`,
      });
    };

    const subtitle =
      agentCount > 0
        ? `${agentCount} ${agentCount === 1 ? "agent" : "agents"} · ${items.length} ${items.length === 1 ? "tab" : "tabs"}${machines.length > 1 ? ` · ${machines.length} machines` : ""}`
        : `shell only · ${items.length} ${items.length === 1 ? "tab" : "tabs"}`;

    const avatar = prefs.cats
      ? image(catSpritePath(breed, urgent)).w(28).h(28).flex_none()
      : h_flex()
          .size(24)
          .rounded(6)
          .bg(accent)
          .items_center()
          .justify_center()
          .flex_none()
          .text_size(12)
          .font_bold()
          .text_color("#ffffff")
          .child(spaceGlyph(name));

    return h_flex()
      .id(`wall-pick-${key}`)
      .w_full()
      .h(46)
      .px(10)
      .gap(10)
      .rounded(8)
      .items_center()
      .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(disabled, (el) => el.opacity(0.5))
      .on_click(() => attempt(choose))
      .child(avatar)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(
            h_flex()
              .gap(5)
              .items_center()
              .child(div().truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(name))
              .children(machines.map((m) => machineChip(m, dark, true))),
          )
          .child(div().truncate().text_size(11).text_color(t.muted).child(subtitle)),
      )
      .child(statusBadge(t, urgent, false))
      .child(
        div()
          .px(8)
          .py(3)
          .rounded(6)
          .flex_none()
          .text_size(11)
          .font_medium()
          .when(slotIdx < 0 && !isCurrent, (el) => el.bg(withAlpha(t.accent, "22")).text_color(t.accent))
          .when(slotIdx >= 0 || isCurrent, (el) => el.bg(t.raised).text_color(t.muted))
          .child(badgeText),
      );
  };

  if (prefs.merge) {
    const wallGroups = groupSpacesForWall(sp, { mergeByName: true });
    for (const g of wallGroups) {
      const row = renderPickerRow({ key: g.key, name: g.name, groupSpaces: g.spaces, machines: g.machines });
      if (row) listChildren.push(row);
    }
  } else {
    const liveSpaces = sp.filter((s) => terminalsForGroup([s], ps, ag).length > 0);
    const byMachine = groupSpacesByMachine(liveSpaces);
    for (const group of byMachine) {
      if (byMachine.length > 1) {
        listChildren.push(
          div()
            .px(6)
            .pt(listChildren.length ? 8 : 2)
            .pb(2)
            .text_size(10.5)
            .font_semibold()
            .text_color(t.dim)
            .child(group.label.toUpperCase()),
        );
      }
      for (const space of group.spaces) {
        const row = renderPickerRow({ key: space.id, name: space.name, groupSpaces: [space], machines: [space.machine || null] });
        if (row) listChildren.push(row);
      }
    }
  }

  return v_flex()
    .id("space-wall-picker")
    .size_full()
    .bg(t.popover)
    .p(12)
    .gap(8)
    .child(
      v_flex()
        .gap(3)
        .pb(6)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .gap(8)
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(13.5)
                .font_semibold()
                .text_color(t.foreground)
                .child(
                  isSplit
                    ? `Split ${p.splitSide} of ${splitTargetName}`
                    : isAdd
                      ? "Add Space to Wall"
                      : `Switch Space in Tile #${Number(p.slot) + 1}`,
                ),
            )
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .flex_none()
                .child(
                  h_flex()
                    .id("wall-picker-newspace")
                    .h(24)
                    .px(8)
                    .gap(4)
                    .rounded(6)
                    .bg(withAlpha(t.accent, "1c"))
                    .border(1)
                    .border_color(withAlpha(t.accent, "55"))
                    .items_center()
                    .flex_none()
                    .cursor_pointer()
                    .text_size(11)
                    .font_medium()
                    .text_color(t.accent)
                    .hover((s) => s.bg(withAlpha(t.accent, "2e")))
                    .tooltip("Create a new space and add it to the wall")
                    .on_click(() =>
                      attempt(() => {
                        const beforeSpaces = sp.map((s) => s.id);
                        setShared(PENDING_TAB_KEY, {
                          kind: "space",
                          slotTarget: p.slot,
                          splitLeafId: isSplit ? p.splitLeafId : null,
                          splitSide: isSplit ? p.splitSide : null,
                          beforeSpaces,
                          at: Date.now(),
                        });
                        closeOverlay(p.overlay);
                        run("space.new", { focus: false });
                      }),
                    )
                    .child(svg("mods/workspace-chrome/plus.svg").size(11))
                    .child("New space"),
                )
                .child(
                  h_flex()
                    .id("wall-picker-reset")
                    .h(24)
                    .px(8)
                    .rounded(6)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .items_center()
                    .flex_none()
                    .cursor_pointer()
                    .text_size(11)
                    .text_color(t.muted)
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .tooltip("Restore default auto-picked wall slots & equal sizes")
                    .on_click(() =>
                      attempt(() => {
                        closeOverlay(p.overlay);
                        resetWallSlots();
                      }),
                    )
                    .child("Reset wall"),
                )
                .child(
                  h_flex()
                    .id("wall-picker-close")
                    .size(24)
                    .rounded(6)
                    .items_center()
                    .justify_center()
                    .flex_none()
                    .cursor_pointer()
                    .text_color(t.muted)
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .on_click(() => closeOverlay(p.overlay))
                    .child(svg("mods/pane/close.svg").size(13)),
                ),
            ),
        )
        .child(
          div()
            .text_size(11)
            .text_color(t.muted)
            .child("Pick an off-wall space to load it, or an on-wall space to swap."),
        ),
    )
    .child(v_flex().flex_1().min_h(0).gap(3).overflow_y_scrollbar().children(listChildren));
}

function renderLauncherButton() {
  const t = theme();
  const prefs = getPrefs();
  const ag = agents();
  const blocked = ag.some((a) => a.status === "blocked");
  const working = ag.some((a) => a.status === "working");
  const icon = prefs.cats
    ? image(catSpritePath("marmalade", blocked ? "blocked" : working ? "working" : "done")).w(18).h(18).flex_none()
    : div().text_size(13).font_semibold().text_color(blocked ? t.blocked : t.muted).child("⊞");

  return h_flex()
    .id("space-wall-launcher")
    .size_full()
    .items_center()
    .justify_center()
    .child(
      h_flex()
        .id("space-wall-launch-btn")
        .size(24)
        .rounded(6)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .tooltip("Open Space Wall (Ctrl+Shift+A)")
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => toggle("spaces")))
        .child(icon),
    );
}

function renderNewTabMenu(view, p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const slotIdx = Number(p.slot);
  const slotObj = slots[slotIdx] ?? { spaceId: p.spaceId, spaceIds: [p.spaceId] };
  const groupSpaces = resolveSlotSpaces(slotObj, sp);
  const targetSpace = groupSpaces.find((s) => s.id === view.selectedSpaceId) ?? groupSpaces[0] ?? sp.find((s) => s.id === p.spaceId);
  const machine = targetSpace?.machine || null;
  const where = machine ?? "";
  const agentList = view.agentsByMachine?.[where] ?? shared(KNOWN_AGENTS_KEY)?.[where] ?? [];
  const installed = agentList.filter((a) => a.installed);
  const failed = Boolean(view.failedByMachine?.[where]);

  const activeItems = targetSpace ? terminalsForSpace(targetSpace, ps, ag) : [];
  const activeInSpace = activeItems.find((i) => i.terminal === slotObj.terminal) ?? activeItems[0];
  const targetFolder = activeInSpace?.cwd || targetSpace?.folder || null;

  const launchTab = (argv) => {
    if (!targetSpace) return;
    const before = terminalsForSpace(targetSpace, ps, ag).map((i) => i.terminal);
    setShared(PENDING_TAB_KEY, { kind: "tab", slotIdx, spaceId: targetSpace.id, before, at: Date.now() });
    closeOverlay(p.overlay);
    const args = { space: targetSpace.id, focus: false };
    if (targetFolder) args.folder = targetFolder;
    if (argv) args.argv = argv;
    run("tab.new", args);
  };

  const row = (id, icon, name, onClick, hint = "") =>
    h_flex()
      .id(id)
      .h(30)
      .px(9)
      .gap(9)
      .rounded(7)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_color(t.foreground)
      .hover((s) => s.bg(t.selected))
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .child(icon)
      .child(div().flex_1().truncate().child(name))
      .when(Boolean(hint), (el) => el.child(div().text_size(11).text_color(t.dim).child(hint)));

  const headerH = groupSpaces.length > 1 ? 54 : 30;
  const totalH = Math.min(460, headerH + 74 + Math.max(1, installed.length) * 30);

  return v_flex()
    .id("space-wall-new-tab")
    .track_focus(view.handle)
    .w_full()
    .h(totalH)
    .bg(t.popover)
    .p(6)
    .gap(2)
    .text_size(12.5)
    .on_key_down((e) => {
      if (e.key === "escape") {
        closeOverlay(p.overlay);
        return;
      }
      if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
      const agent = /^[1-9]$/.test(e.key) ? installed[Number(e.key) - 1] : null;
      if (agent) attempt(() => launchTab(agent.run));
    })
    .child(
      v_flex()
        .px(7)
        .pt(3)
        .pb(4)
        .gap(5)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .child(
              div()
                .truncate()
                .text_size(11.5)
                .font_semibold()
                .text_color(t.muted)
                .child(`New tab in ${targetSpace?.name ?? "space"}`),
            )
            .when(Boolean(machine && groupSpaces.length <= 1), (el) => el.child(machineChip(machine, dark, true))),
        )
        .when(groupSpaces.length > 1, (el) =>
          el.child(
            h_flex()
              .gap(4)
              .items_center()
              .children(
                groupSpaces.map((gs) => {
                  const m = gs.machine || null;
                  const mc = machineColorHex(m, dark);
                  const active = gs.id === targetSpace?.id;
                  return h_flex()
                    .id(`wall-nt-m-${gs.id}`)
                    .h(20)
                    .px(7)
                    .gap(4)
                    .rounded(5)
                    .items_center()
                    .cursor_pointer()
                    .text_size(10.5)
                    .when(active, (b) => b.bg(withAlpha(mc, "28")).border(1).border_color(mc).text_color(mc).font_semibold())
                    .when(!active, (b) => b.bg(t.raised).border(1).border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover)))
                    .on_mouse_down("left", stop)
                    .on_click((_e, cx) => {
                      view.selectedSpaceId = gs.id;
                      view.ensureAgentsFor(m, cx);
                      cx.notify();
                    })
                    .child(div().size(5).rounded(3).bg(mc))
                    .child(machineLabel(m));
                }),
              ),
          ),
        ),
    )
    .child(row("wall-nt-shell", svg("icons/shell.svg").size(14).text_color(t.foreground), "Terminal", () => launchTab(null)))
    .child(div().px(9).pt(6).pb(2).text_size(10.5).font_semibold().text_color(t.dim).child("Start an agent"))
    .child(
      v_flex()
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .children(
          installed.map((a, i) =>
            row(
              `wall-nt-ag-${a.key}`,
              a.tint ? svg(a.icon).size(14).text_color(t.foreground) : image(a.icon).size(14),
              a.name,
              () => launchTab(a.run),
              i < 9 ? String(i + 1) : "",
            ),
          ),
        )
        .when(installed.length === 0, (el) =>
          el.child(
            div()
              .px(9)
              .py(6)
              .text_size(11.5)
              .text_color(t.dim)
              .child(failed ? "Could not check installed agents" : "Checking installed agents…"),
          ),
        ),
    );
}

function renderSplitMenu(p) {
  const t = theme();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const slotIdx = Number(p.slot);
  const slotObj = slots[slotIdx];
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  if (!slotObj) return div().bg(t.popover).p(10).text_size(12).text_color(t.muted).child("Tile no longer active.");

  const groupSpaces = resolveSlotSpaces(slotObj, sp);
  const primarySpace = groupSpaces[0] ?? sp.find((s) => s.id === slotObj.spaceId);
  const displayName = primarySpace?.name ?? slotObj.name ?? "tile";
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const items = terminalsForGroup(groupSpaces, ps, ag).map((item) => labelTab(item, labels));
  const onWallTerms = new Set(slots.map((s) => s.terminal));
  const extraTabs = items.filter((it) => it.terminal && !onWallTerms.has(it.terminal)).slice(0, 4);
  const synced = currentSyncedTree(saved, layout());
  const leafId = p.leafId || findLeafBySlotKey(synced, slotKeyOf(slotObj))?.id || "";
  const canMerge = slots.length > 1 && Boolean(leafId);

  const dirBtn = (side, glyph, label) =>
    h_flex()
      .id(`wall-sm-dir-${side}`)
      .flex_1()
      .h(28)
      .px(8)
      .gap(5)
      .rounded(6)
      .bg(t.raised)
      .border(1)
      .border_color(t.border)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_size(11.5)
      .font_medium()
      .text_color(t.foreground)
      .hover((s) => s.bg(withAlpha(t.accent, "22")).border_color(t.accent).text_color(t.accent))
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          openSplitPickerFor(leafId, side, slotIdx);
        }),
      )
      .child(glyph)
      .child(label);

  const splitWithTab = (it, side) => {
    const spaceIds = groupSpaces.map((s) => s.id);
    const newSlot = {
      key: `term:${it.terminal}`,
      name: displayName,
      spaceId: it.spaceId ?? primarySpace?.id ?? slotObj.spaceId,
      spaceIds: spaceIds.length ? spaceIds : [slotObj.spaceId],
      terminal: it.terminal,
      perTerminal: true,
    };
    closeOverlay(p.overlay);
    splitTileWithSlot(leafId, side, newSlot, `split ${side} with ${it.tabName}`);
  };

  const tabSectionH = extraTabs.length ? 26 + extraTabs.length * 30 : 0;
  const totalH = 178 + tabSectionH + (canMerge ? 32 : 0);

  return v_flex()
    .id("space-wall-split-menu")
    .w_full()
    .h(totalH)
    .bg(t.popover)
    .p(8)
    .gap(6)
    .child(
      div()
        .px(4)
        .pb(4)
        .border_b(1)
        .border_color(t.border)
        .truncate()
        .text_size(11.5)
        .font_semibold()
        .text_color(t.muted)
        .child(`Split / arrange · ${displayName}`),
    )
    .child(div().px(4).text_size(10.5).font_semibold().text_color(t.dim).child("Split with a space"))
    .child(h_flex().gap(6).child(dirBtn("left", "←", "Left")).child(dirBtn("right", "→", "Right")))
    .child(h_flex().gap(6).child(dirBtn("top", "↑", "Above")).child(dirBtn("bottom", "↓", "Below")))
    .when(extraTabs.length > 0, (el) =>
      el.child(
        v_flex()
          .gap(3)
          .pt(4)
          .border_t(1)
          .border_color(t.border)
          .child(div().px(4).text_size(10.5).font_semibold().text_color(t.dim).child("Split with tab in this space"))
          .children(
            extraTabs.map((it, i) => {
              const iconEl = programIcon(t, it.program, 11);
              return h_flex()
                .id(`wall-sm-tab-${i}`)
                .h(26)
                .px(6)
                .gap(5)
                .rounded(6)
                .items_center()
                .hover((s) => s.bg(t.hover))
                .child(statusBadge(t, it.status, true))
                .when(Boolean(iconEl), (rowEl) => rowEl.child(iconEl))
                .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.foreground).child(it.tabName))
                .child(
                  h_flex()
                    .id(`wall-sm-tab-r-${i}`)
                    .size(20)
                    .rounded(4)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .text_size(11)
                    .text_color(t.muted)
                    .hover((s) => s.bg(withAlpha(t.accent, "24")).border_color(t.accent).text_color(t.accent))
                    .tooltip(`Split ${it.tabName} to the right`)
                    .on_mouse_down("left", stop)
                    .on_click(() => attempt(() => splitWithTab(it, "right")))
                    .child("→"),
                )
                .child(
                  h_flex()
                    .id(`wall-sm-tab-b-${i}`)
                    .size(20)
                    .rounded(4)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .text_size(11)
                    .text_color(t.muted)
                    .hover((s) => s.bg(withAlpha(t.accent, "24")).border_color(t.accent).text_color(t.accent))
                    .tooltip(`Split ${it.tabName} below`)
                    .on_mouse_down("left", stop)
                    .on_click(() => attempt(() => splitWithTab(it, "bottom")))
                    .child("↓"),
                );
            }),
          ),
      ),
    )
    .child(
      v_flex()
        .gap(3)
        .pt(4)
        .border_t(1)
        .border_color(t.border)
        .child(
          h_flex()
            .id("wall-sm-arrange")
            .h(28)
            .px(8)
            .gap(6)
            .rounded(6)
            .items_center()
            .cursor_pointer()
            .text_size(11.5)
            .text_color(t.foreground)
            .hover((s) => s.bg(t.selected))
            .on_mouse_down("left", stop)
            .on_click(() =>
              attempt(() => {
                closeOverlay(p.overlay);
                openArrangeDialog({ selectedLeafId: leafId, movingLeafId: slots.length > 1 ? leafId : "" });
              }),
            )
            .child("◫")
            .child(slots.length > 1 ? "Move / dock in Arrange…" : "Open Arrange canvas…"),
        )
        .when(canMerge, (el) =>
          el.child(
            h_flex()
              .id("wall-sm-merge")
              .h(28)
              .px(8)
              .gap(6)
              .rounded(6)
              .items_center()
              .cursor_pointer()
              .text_size(11.5)
              .text_color(t.muted)
              .hover((s) => s.bg(withAlpha(t.blocked, "1c")).text_color(t.blocked))
              .on_mouse_down("left", stop)
              .on_click(() =>
                attempt(() => {
                  closeOverlay(p.overlay);
                  removeTileFromWall(leafId, `merge / close ${displayName}`);
                }),
              )
              .child(svg("mods/pane/close.svg").size(11))
              .child("Merge / close tile"),
          ),
        ),
    );
}

function renderArrangeDialog(view, p, cx) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const hist = getHistory();
  const canUndo = hist.undo.length > 0;
  const canRedo = hist.redo.length > 0;
  const lastUndo = canUndo ? hist.undo[hist.undo.length - 1].label : "";
  const lastRedo = canRedo ? hist.redo[hist.redo.length - 1].label : "";

  const activeTree =
    reconcileSplitTree(saved?.splitTree, slots, { density: prefs.density, size: shared(SIZE_KEY) }) ??
    buildSplitTreeFromSlots(slots, { density: prefs.density, size: shared(SIZE_KEY) });
  const leaves = listTreeLeaves(activeTree);
  const slotByKey = new Map(slots.map((s, i) => [slotKeyOf(s), { slot: s, idx: i }]));

  // Keep selected / moving leaf IDs valid after live tree mutations or undo/redo
  if (!leaves.some((l) => l.id === view.selectedLeafId)) {
    view.selectedLeafId = leaves[0]?.id ?? "";
  }
  if (view.movingLeafId && !leaves.some((l) => l.id === view.movingLeafId)) {
    view.movingLeafId = "";
  }

  const describeLeaf = (leafId) => {
    const leaf = leaves.find((l) => l.id === leafId);
    const entry = leaf ? slotByKey.get(leaf.slotKey) : null;
    if (!entry) return { name: "Tile", tabLabel: "", accent: t.accent, breed: "mochi", urgent: "idle", idx: -1, slot: null };
    const { slot, idx } = entry;
    const groupSpaces = resolveSlotSpaces(slot, sp);
    const primary = groupSpaces[0] ?? sp.find((s) => s.id === slot.spaceId);
    const items = terminalsForGroup(groupSpaces, ps, ag).map((it) => labelTab(it, labels));
    const active = items.find((i) => i.terminal === slot.terminal) ?? items[0];
    const { hex: accent, breed } = spaceColorInfo(primary ?? { id: slot.spaceId, name: slot.name });
    const urgent = groupUrgentStatus(groupSpaces, items, active);
    return {
      name: primary?.name ?? slot.name ?? "space",
      tabLabel: active?.tabName ?? "",
      accent,
      breed,
      urgent,
      idx,
      slot,
      machine: primary?.machine || null,
    };
  };

  const selInfo = describeLeaf(view.selectedLeafId);
  const moveInfo = view.movingLeafId ? describeLeaf(view.movingLeafId) : null;
  const canRemoveSel = leaves.length > 1 && Boolean(view.selectedLeafId);

  const actionBtn = (id, label, onClick, { accent = false, danger = false, disabled = false, tip = "" } = {}) =>
    h_flex()
      .id(id)
      .h(24)
      .px(8)
      .gap(4)
      .rounded(6)
      .border(1)
      .items_center()
      .flex_none()
      .text_size(11)
      .when(disabled, (el) => el.bg(t.raised).border_color(t.border).text_color(t.dim).opacity(0.45))
      .when(!disabled && accent, (el) =>
        el
          .cursor_pointer()
          .bg(withAlpha(t.accent, "24"))
          .border_color(t.accent)
          .text_color(t.accent)
          .font_semibold()
          .hover((s) => s.bg(withAlpha(t.accent, "36"))),
      )
      .when(!disabled && danger, (el) =>
        el
          .cursor_pointer()
          .bg(t.raised)
          .border_color(t.border)
          .text_color(t.muted)
          .hover((s) => s.bg(withAlpha(t.blocked, "1f")).border_color(t.blocked).text_color(t.blocked)),
      )
      .when(!disabled && !accent && !danger, (el) =>
        el
          .cursor_pointer()
          .bg(t.raised)
          .border_color(t.border)
          .text_color(t.foreground)
          .hover((s) => s.bg(t.hover)),
      )
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", stop)
      .when(!disabled, (el) => el.on_click(() => attempt(onClick)))
      .child(label);

  const renderSplitter = (runNode, index) => {
    const isRow = runNode.dir === "row";
    const step = 100;
    const nudgeBtn = (dirSign, glyph, tip) =>
      h_flex()
        .id(`wall-arr-sp-${runNode.id}-${index}-${dirSign > 0 ? "p" : "m"}`)
        .size(14)
        .rounded(3)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_size(9.5)
        .text_color(t.dim)
        .hover((s) => s.bg(withAlpha(t.accent, "2a")).text_color(t.accent))
        .tooltip(tip)
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => resizeSplitBoundary(runNode.id, index, dirSign * step)))
        .child(glyph);

    return (isRow ? v_flex() : h_flex())
      .id(`wall-arr-sep-${runNode.id}-${index}`)
      .when(isRow, (el) => el.w(16).h_full())
      .when(!isRow, (el) => el.h(16).w_full())
      .flex_none()
      .gap(2)
      .items_center()
      .justify_center()
      .child(nudgeBtn(-1, isRow ? "‹" : "▲", isRow ? "Shrink left / grow right" : "Shrink top / grow bottom"))
      .child(nudgeBtn(1, isRow ? "›" : "▼", isRow ? "Grow left / shrink right" : "Grow top / shrink bottom"));
  };

  const renderCanvasNode = (node, siblingTotal = SPLIT_UNIT) => {
    if (!node) return div();
    if (node.kind === "run") {
      const ch = node.children ?? [];
      const sum = ch.reduce((acc, c) => acc + (c.weight > 0 ? c.weight : 1), 0) || 1;
      const isRow = node.dir === "row";
      const kids = [];
      for (let i = 0; i < ch.length; i++) {
        kids.push(
          div()
            .flex()
            .flex_grow(Math.max(1, ch[i].weight || 1))
            .flex_basis(0)
            .when(isRow, (el) => el.h_full())
            .when(!isRow, (el) => el.w_full())
            .min_w(0)
            .min_h(0)
            .child(renderCanvasNode(ch[i], sum)),
        );
        if (i < ch.length - 1) kids.push(renderSplitter(node, i));
      }
      return (isRow ? h_flex() : v_flex()).size_full().items_stretch().min_w(0).min_h(0).children(kids);
    }

    const info = describeLeaf(node.id);
    const isSelected = view.selectedLeafId === node.id;
    const isMovingThis = view.movingLeafId === node.id;
    const isDropTarget = Boolean(view.movingLeafId && !isMovingThis);
    const pct = Math.round(((node.weight || SPLIT_UNIT) / Math.max(1, siblingTotal)) * 100);

    const avatar = prefs.cats
      ? image(catSpritePath(info.breed, info.urgent)).w(26).h(26).flex_none()
      : h_flex()
          .size(22)
          .rounded(5)
          .bg(info.accent)
          .items_center()
          .justify_center()
          .flex_none()
          .text_size(11)
          .font_bold()
          .text_color("#ffffff")
          .child(spaceGlyph(info.name));

    const edgePlus = (side) => {
      const vert = side === "left" || side === "right";
      let el = h_flex()
        .id(`wall-arr-plus-${node.id}-${side}`)
        .absolute()
        .when(vert, (b) => b.w(20).h(28))
        .when(!vert, (b) => b.w(28).h(20))
        .rounded(5)
        .bg(withAlpha(t.accent, "26"))
        .border(1)
        .border_color(t.accent)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_size(12)
        .font_bold()
        .text_color(t.accent)
        .hover((s) => s.bg(t.accent).text_color("#ffffff"))
        .tooltip(`Split a space to the ${side} of ${info.name}`)
        .on_mouse_down("left", stop)
        .on_click(() =>
          attempt(() => {
            closeOverlay(p.overlay);
            openSplitPickerFor(node.id, side, info.idx);
          }),
        )
        .child("+");
      if (side === "left") el = el.left(5);
      else if (side === "right") el = el.right(5);
      else if (side === "top") el = el.top(5);
      else if (side === "bottom") el = el.bottom(5);
      return el;
    };

    const dropEdge = (side, label) => {
      const vert = side === "left" || side === "right";
      let el = h_flex()
        .id(`wall-arr-drop-${node.id}-${side}`)
        .absolute()
        .when(vert, (b) => b.top(4).bottom(4).w(34))
        .when(!vert, (b) => b.left(38).right(38).h(24))
        .rounded(6)
        .bg(withAlpha(t.accent, "16"))
        .border(1)
        .border_color(withAlpha(t.accent, "66"))
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_size(10)
        .font_semibold()
        .text_color(t.accent)
        .hover((s) => s.bg(withAlpha(t.accent, "44")).border_color(t.accent))
        .tooltip(`Dock ${moveInfo?.name ?? "tile"} to the ${side} of ${info.name}`)
        .on_mouse_down("left", stop)
        .on_click(() =>
          attempt(() => {
            const fromId = view.movingLeafId;
            const ok = moveTileInWall(fromId, node.id, side, `move ${moveInfo?.name ?? "tile"} ${side} of ${info.name}`);
            if (ok) {
              view.selectedLeafId = fromId;
              view.movingLeafId = "";
              cx.notify();
            }
          }),
        )
        .child(label);
      if (side === "left") el = el.left(4);
      else if (side === "right") el = el.right(4);
      else if (side === "top") el = el.top(4);
      else if (side === "bottom") el = el.bottom(4);
      return el;
    };

    return h_flex()
      .id(`wall-arr-leaf-${node.id}`)
      .relative()
      .size_full()
      .min_w(0)
      .min_h(0)
      .rounded(10)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .when(isMovingThis, (el) =>
        el.bg(withAlpha(t.accent, "24")).border(2).border_color(t.accent).opacity(0.75),
      )
      .when(!isMovingThis && isSelected, (el) =>
        el.bg(withAlpha(info.accent, dark ? "24" : "18")).border(2).border_color(t.accent),
      )
      .when(!isMovingThis && !isSelected, (el) =>
        el
          .bg(withAlpha(info.accent, dark ? "14" : "0d"))
          .border(1)
          .border_color(t.border)
          .hover((s) => s.border_color(withAlpha(t.accent, "88"))),
      )
      .on_mouse_down("left", stop)
      .on_click(() => {
        if (isMovingThis) {
          view.movingLeafId = "";
        } else if (!view.movingLeafId) {
          view.selectedLeafId = node.id;
        }
        cx.notify();
      })
      .child(
        v_flex()
          .items_center()
          .justify_center()
          .gap(3)
          .px(12)
          .max_w_full()
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(avatar)
              .child(div().truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(info.name)),
          )
          .when(Boolean(info.tabLabel), (el) =>
            el.child(div().truncate().text_size(10.5).text_color(t.muted).child(info.tabLabel)),
          )
          .child(
            div()
              .px(6)
              .py(1)
              .rounded(99)
              .bg(t.raised)
              .text_size(9.5)
              .text_color(t.dim)
              .child(isMovingThis ? "Moving — pick an edge" : `${pct}%`),
          ),
      )
      .when(isSelected && !view.movingLeafId, (el) =>
        el.child(edgePlus("left")).child(edgePlus("right")).child(edgePlus("top")).child(edgePlus("bottom")),
      )
      .when(isDropTarget, (el) =>
        el
          .child(dropEdge("left", "←"))
          .child(dropEdge("right", "→"))
          .child(dropEdge("top", "↑ Top"))
          .child(dropEdge("bottom", "↓ Bottom")),
      );
  };

  return v_flex()
    .id("space-wall-arrange")
    .track_focus(view.handle)
    .size_full()
    .bg(t.popover)
    .p(12)
    .gap(8)
    .on_key_down((e) => {
      if (e.key === "escape") {
        if (view.movingLeafId) {
          view.movingLeafId = "";
          cx.notify();
        } else {
          closeOverlay(p.overlay);
        }
      }
    })
    .child(
      v_flex()
        .gap(3)
        .pb(6)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .gap(8)
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(13.5)
                .font_semibold()
                .text_color(t.foreground)
                .child("Arrange Space Wall"),
            )
            .child(
              h_flex()
                .gap(5)
                .items_center()
                .flex_none()
                .child(actionBtn("wall-arr-eq", "= Equalize", () => equalizeWall(), { tip: "Reset all split weights evenly" }))
                .child(
                  actionBtn("wall-arr-undo", "↩ Undo", () => undoWall(), {
                    disabled: !canUndo,
                    tip: canUndo ? `Undo ${lastUndo}` : "Nothing to undo",
                  }),
                )
                .child(
                  actionBtn("wall-arr-redo", "↪ Redo", () => redoWall(), {
                    disabled: !canRedo,
                    tip: canRedo ? `Redo ${lastRedo}` : "Nothing to redo",
                  }),
                )
                .child(
                  h_flex()
                    .id("wall-arr-close")
                    .size(24)
                    .rounded(6)
                    .items_center()
                    .justify_center()
                    .flex_none()
                    .cursor_pointer()
                    .text_color(t.muted)
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .on_click(() => closeOverlay(p.overlay))
                    .child(svg("mods/pane/close.svg").size(13)),
                ),
            ),
        )
        .child(
          div()
            .text_size(11)
            .text_color(view.movingLeafId ? t.accent : t.muted)
            .child(
              view.movingLeafId
                ? `Moving "${moveInfo?.name ?? "tile"}" — click any Left / Right / Top / Bottom edge on another tile to dock it (Esc to cancel).`
                : "Click any tile to split its 4 edges (+), move/dock it onto another tile, nudge splitters, or merge tiles back together.",
            ),
        ),
    )
    .child(
      h_flex()
        .h(30)
        .px(8)
        .gap(6)
        .rounded(7)
        .bg(t.chrome)
        .border(1)
        .border_color(t.border)
        .items_center()
        .flex_none()
        .child(div().text_size(11).font_semibold().text_color(t.foreground).child(selInfo.name))
        .child(div().w(1).h(12).bg(t.border))
        .child(
          actionBtn(
            "wall-arr-move",
            view.movingLeafId ? "Cancel move" : "Move tile",
            () => {
              view.movingLeafId = view.movingLeafId ? "" : view.selectedLeafId;
              cx.notify();
            },
            {
              accent: Boolean(view.movingLeafId),
              disabled: leaves.length <= 1,
              tip: "Click an edge on another tile to dock this tile there",
            },
          ),
        )
        .child(
          actionBtn(
            "wall-arr-swap",
            "Swap space",
            () => {
              closeOverlay(p.overlay);
              openOverlay({
                mod: WALL_ID,
                kind: "dialog",
                width: 440,
                height: 500,
                props: { picker: true, slot: selInfo.idx },
              });
            },
            { disabled: selInfo.idx < 0, tip: "Switch which space lives in this tile" },
          ),
        )
        .child(
          actionBtn(
            "wall-arr-merge",
            "Merge / remove",
            () => {
              removeTileFromWall(view.selectedLeafId, `merge / close ${selInfo.name}`);
              view.movingLeafId = "";
              cx.notify();
            },
            { danger: true, disabled: !canRemoveSel, tip: "Remove this tile and expand neighbors into its space" },
          ),
        )
        .child(div().flex_1())
        .child(div().text_size(10.5).text_color(t.dim).child("Split:"))
        .child(
          actionBtn(
            "wall-arr-sl",
            "+ ←",
            () => {
              closeOverlay(p.overlay);
              openSplitPickerFor(view.selectedLeafId, "left", selInfo.idx);
            },
            { tip: "Split left of selected tile" },
          ),
        )
        .child(
          actionBtn(
            "wall-arr-sr",
            "+ →",
            () => {
              closeOverlay(p.overlay);
              openSplitPickerFor(view.selectedLeafId, "right", selInfo.idx);
            },
            { tip: "Split right of selected tile" },
          ),
        )
        .child(
          actionBtn(
            "wall-arr-st",
            "+ ↑",
            () => {
              closeOverlay(p.overlay);
              openSplitPickerFor(view.selectedLeafId, "top", selInfo.idx);
            },
            { tip: "Split above selected tile" },
          ),
        )
        .child(
          actionBtn(
            "wall-arr-sb",
            "+ ↓",
            () => {
              closeOverlay(p.overlay);
              openSplitPickerFor(view.selectedLeafId, "bottom", selInfo.idx);
            },
            { tip: "Split below selected tile" },
          ),
        ),
    )
    .child(
      v_flex()
        .flex_1()
        .min_h(0)
        .w_full()
        .h(378)
        .p(6)
        .rounded(10)
        .bg(t.background)
        .border(1)
        .border_color(t.border)
        .child(renderCanvasNode(activeTree)),
    );
}

export default class SpaceWall extends View {
  ensureAgentsFor(machine, cx) {
    const where = machine ?? "";
    if (this.loadingByMachine[where]) return;
    this.loadingByMachine[where] = true;
    cx.spawn(async (cx) => {
      try {
        const list = await knownAgents({ on: machine });
        this.agentsByMachine[where] = list;
        this.failedByMachine[where] = false;
        setShared(KNOWN_AGENTS_KEY, { ...(shared(KNOWN_AGENTS_KEY) ?? {}), [where]: list });
      } catch {
        this.failedByMachine[where] = true;
      } finally {
        this.loadingByMachine[where] = false;
        cx.notify();
      }
    });
  }

  init(_props, cx) {
    const p = props() ?? {};
    this.probe = p.probe ?? null;
    this._syncSig = null;
    if (this.probe || checking()) return;
    if (p.arrange) {
      this.selectedLeafId = p.selectedLeafId || "";
      this.movingLeafId = p.movingLeafId || "";
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.newTab) {
      this.selectedSpaceId = p.spaceId ?? null;
      this.agentsByMachine = { ...(shared(KNOWN_AGENTS_KEY) ?? {}) };
      this.failedByMachine = {};
      this.loadingByMachine = {};
      this.handle = cx.focus_handle();
      this.handle.focus();
      const target = spaces().find((s) => s.id === this.selectedSpaceId);
      this.ensureAgentsFor(target?.machine || null, cx);
      return;
    }
    if (p.nav) {
      cx.spawn(async () => {
        for (;;) {
          const command = COMMANDS[await nextCommand()];
          if (command) attempt(command);
        }
      });
    }
    if (p.bar || p.lounge || p.card) {
      cx.timer.every(30000, (cx) => {
        if (window()?.visible && agents().length) cx.notify();
      });
      return;
    }
    if (p.nav || p.picker || p.button || p.splitMenu) return;
    cx.spawn(async () => {
      attempt(() => toggle("spaces"));
      if (p.overlay) closeOverlay(p.overlay);
    });
  }

  render(cx) {
    const p = props() ?? {};
    if (this.probe) {
      const side = this.probe;
      return div()
        .id(`probe-${side}`)
        .size_full()
        .on_size_change((size) => attempt(() => report(side, size)));
    }
    if (p.bar) {
      if (!checking()) {
        const sp = spaces();
        const ps = panes();
        const ag = agents();
        const pending = shared(PENDING_TAB_KEY);
        const spawned = findSpawnedTerminal(pending, sp, ps, ag, Date.now());
        if (spawned) {
          const sig = `spawn:${spawned.kind}:${spawned.terminal}`;
          if (this._syncSig !== sig) {
            this._syncSig = sig;
            cx.spawn(async () => attempt(() => applySpawned(spawned)));
          }
        } else {
          const saved = shared(STATE_KEY);
          if (saved?.slots?.length && hasDeadSlotTerminal(saved.slots, sp, ps, ag)) {
            const sig = `heal:${saved.slots.map((s) => s.terminal).join(",")}:${ps.length}`;
            if (this._syncSig !== sig) {
              this._syncSig = sig;
              cx.spawn(async () => attempt(() => applyWallSlots(saved.slots, { focusTerminal: focused()?.terminal, preserveWeights: true })));
            }
          }
        }
      }
      return renderTopBar();
    }
    if (p.card) return renderCardHeader(p);
    if (p.lounge) return renderCatLounge();
    if (p.picker) return renderSpacePicker(p);
    if (p.newTab) return renderNewTabMenu(this, p);
    if (p.splitMenu) return renderSplitMenu(p);
    if (p.arrange) return renderArrangeDialog(this, p, cx);
    if (p.button) return renderLauncherButton();
    return div();
  }
}
