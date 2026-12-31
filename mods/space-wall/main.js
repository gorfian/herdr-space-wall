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

import { PathBuilder, View, div, image, svg } from "gpui-kit";
import { Input, InputState, ScrollHandle, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import {
  agents,
  checking,
  closeOverlay,
  focused,
  knownAgents,
  keys as appKeys,
  layout,
  nextCommand,
  notify,
  openOverlay,
  panes,
  props,
  run,
  setAgentOrder,
  setShared,
  settings,
  shared,
  spaces,
  terminals,
  theme as herdrTheme,
  themes,
  window,
} from "herdr";
import {
  ASK_WARN_COUNT,
  COMPANION_PACKS,
  DEFAULT_FONT_SIZE,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  SPLIT_UNIT,
  WALL_TEMPLATES,
  applySpaceSwap,
  applyYoloArgs,
  breedForColor,
  broadcastWaitMs,
  buildCompareState,
  buildSpaceSlots,
  buildSplitTreeFromSlots,
  buildTemplateWall,
  buildTreeFromLayoutSpec,
  buildVisitState,
  clampFontSize,
  cloneSplitTree,
  compressPixelRuns,
  computeSinceYouLeft,
  computeTreeRects,
  contrastTextOn,
  createWallSnapshot,
  cycleAttention,
  cycleSlotTerminal,
  densityMaxTiles,
  describeTreeTopology,
  equalizeSplitTree,
  evaluateAgentTriage,
  extractNodeWeights,
  extractZeroPxMods,
  filterQuickJumpItems,
  findLeafBySlotKey,
  findSpawnedTerminal,
  findSplitNode,
  fitTabBudgetsForWidth,
  formatAgeShort,
  formatElapsed,
  formatQuotaCountdown,
  formatQuotaResetLocal,
  groupItemsByMachine,
  groupSpacesByMachine,
  groupSpacesForWall,
  groupUrgentStatus,
  hasDeadSlotTerminal,
  hasMergeableSpaces,
  hiddenUrgentStatus,
  hitTestCornerHandle,
  hitTestDockDrop,
  insertLeafAtOuterEdge,
  insertLeafInTree,
  isDarkHex,
  isPendingSpawnLive,
  labelTab,
  leadTerminalForGroup,
  listTreeLeaves,
  machineColorHex,
  machineLabel,
  makeEmptySlot,
  makeSpawnedSpaceSlot,
  matchConstellation,
  mergeSeamBranch,
  moveLeafInTree,
  moveLeafToOuterEdge,
  moveSlot,
  normalizeDensity,
  normalizeLoungeSort,
  normalizePack,
  normalizeTileViews,
  packMeta,
  nextMayorReply,
  parseMayorCommand,
  parseWallCommand,
  pickMayorComparePair,
  pickThemeName,
  pillBudgetForWidth,
  promoteToHero,
  pushFocusHistory,
  reconcileSlots,
  reconcileSplitTree,
  removeLeafInTree,
  removeSlot,
  replaceLeafSlotKey,
  resizeTreePair,
  resolveSeamDrag,
  resolveCompanionAvatar,
  resolveCornerDrag,
  resolveMachineVitals,
  resolveQuickJumpSelection,
  resolveSnapshotToLive,
  resolveSpaceSpecList,
  resolveTerminalTelemetry,
  selectStageFrame,
  slotKeyOf,
  slotOwnsSpace,
  snapBorderDrag,
  sortLoungeAgents,
  stepFocusHistory,
  suggestMayorChips,
  suggestUniqueSpaceName,
  summarizeQuotaBadges,
  swapRunSiblings,
  setSlotView,
  slotViewOf,
  switchCardTerminal,
  syncTreeWeights,
  terminalSlot,
  terminalsForGroup,
  terminalsForSpace,
  toggleMaximizeKey,
  treeNavTarget,
  wallLabels,
  wallNavTarget,
  yoloFlagsForAgent,
  agentNames,
  askProgress,
  attentionQueue,
  batonText,
  goalOf,
  hubOffers,
  lapLeft,
  layoutConstellation,
  outlineOf,
  planAsk,
  setGoalIn,
  stepLap,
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
const SNAPSHOTS_KEY = "space-wall.snapshots";
const LAST_WALL_KEY = "space-wall.last-wall";
const ACTIVE_POPUP_KEY = "space-wall.active-popup";
const DOCK_KEY = "space-wall.dock"; // overlay id of the open docking or seam-drag layer
const SEAM_HOVER_KEY = "space-wall.seam-hover"; // window rects of the seam segments a drag would move
const PANEL_W_KEY = "space-wall.panel.width"; // side panel width in px, shared with side-panel mods; null = default
const QUOTA_KEY = "space-wall.quota";
const QUOTA_REFRESH_KEY = "space-wall.quota.refresh";
const QUOTA_BUSY_KEY = "space-wall.quota.busy";
const STAGE_KEY = "space-wall.stage";
const STAGE_SELECT_KEY = "space-wall.stage.select";
const TELEMETRY_KEY = "space-wall.telemetry";
const TRIAGE_KEY = "space-wall.triage";
const DONE_SINCE_KEY = "space-wall.done-since";
const SINCE_LEFT_KEY = "space-wall.since-left";
const CONSTELLATION_KEY = "space-wall.constellation";
const FOCUS_HIST_KEY = "space-wall.focus-history";
const LAST_USED_KEY = "space-wall.last-used"; // { terminal: epochMs } for Cat Lounge MRU/LRU sort
const MAYOR_PROFILE_KEY = "space-wall.mayor.profile";
const MAYOR_CHAT_KEY = "space-wall.mayor.chat";
const MAYOR_REQ_KEY = "space-wall.mayor.req";
const MAYOR_RES_KEY = "space-wall.mayor.res";
const MAYOR_BUSY_KEY = "space-wall.mayor.busy";
const MAYOR_DONE_KEY = "space-wall.mayor.done"; // id of the last reply collected into the chat
const MAYOR_LOG_ROWS = 24;
const MAYOR_SEEN_KEY = "space-wall.mayor.seen"; // `at` of the last message shown in an open popup
const COMMS_KEY = "space-wall.comms";
const COMMS_ACTION_KEY = "space-wall.comms.action";
const COMMS_BUSY_KEY = "space-wall.comms.busy";
const LAP_KEY = "space-wall.lap"; // the Answer Lap under way, or null
const ASK_KEY = "space-wall.ask"; // the last message sent to several agents, with its report
const GOALS_KEY = "space-wall.goals"; // { terminal: one-line goal }
const HUB_READY_KEY = "space-wall.hub.ready";
const HUB_REQ_KEY = "space-wall.hub.req";
const HUB_RES_KEY = "space-wall.hub.res";
const HUB_PEEK_KEY = "space-wall.hub.peek";
const HUB_DRAFT_KEY = "space-wall.hub.relay_draft";
const HUB_WAIT_MS = 30000; // the helper gives up on a send after 6.5 s, so by now it has stopped
const OUTLINE_KEY = "space-wall.outline.result"; // published by an optional helper mod
const COCKPIT_SEARCH_REQ_KEY = "space-wall.search.request";
const COCKPIT_SEARCH_RES_KEY = "space-wall.search.result";
const COCKPIT_VIEWER_TARGET_KEY = "space-wall.viewer.target";
const TILE_VIEWS_KEY = "space-wall.tile_views"; // [{ id, label, mod }] from other mods: extra tabs for tiles
const PANEL_EXTRA_KEY = "space-wall.panel_extra"; // optional { header?, tabs? } mounted inside #panel only while Space Wall is active
const VIEW_FOCUS_KEY = "space-wall.view-focus"; // bumped when a tile showing a view gets the focus
const KNOWN_AGENTS_KEY = "new-menu.agents";
const MAX_HISTORY = 30;
const MAX_SNAPSHOTS = 12;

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

// Mission Control is a look, not a theme: it recolours only what Space Wall itself draws, so terminals keep the
// person's own colours and switching back leaves nothing behind.
const LOOKS = [
  { id: "studio", label: "Studio", about: "Calm and rounded" },
  { id: "mission", label: "Mission Control", about: "Amber, square corners and brackets" },
];
const isMission = () => shared(PREFS_KEY)?.look === "mission";

function theme() {
  const t = herdrTheme();
  if (!isMission()) return t;
  return isDarkHex(t.background)
    ? { ...t, accent: "#ffb454", chrome: "#0b0f16", raised: "#151c28", border: "#2c3647", selected: "#ffb45426", hover: "#ffffff12" }
    : { ...t, accent: "#a85a00", selected: "#a85a001f" };
}

function closeActiveWallPopup() {
  const prev = shared(ACTIVE_POPUP_KEY);
  if (prev) {
    setShared(ACTIVE_POPUP_KEY, null);
    try {
      closeOverlay(prev);
    } catch {}
  }
}

function dismissPopup(overlayId) {
  if (overlayId && shared(ACTIVE_POPUP_KEY) === overlayId) setShared(ACTIVE_POPUP_KEY, null);
  if (overlayId) closeOverlay(overlayId);
}

// Publish visual wall order so Herdr's agent.next / agent.prev / agent.select follow Space Wall.
function syncAgentOrder(slots, ag) {
  if (!slots?.length || !ag?.length || checking()) return;
  const onWall = slots.map((s) => s.terminal).filter((addr) => ag.some((a) => a.address === addr));
  const rest = ag.map((a) => a.address).filter((addr) => !onWall.includes(addr));
  setAgentOrder([...onWall, ...rest]);
}

function startNewSpaceRequest(pendingMeta, rawDraft, fallbackName, sp, { onSubmitted = null } = {}) {
  if (isPendingSpawnLive(shared(PENDING_TAB_KEY), Date.now())) {
    notify({ title: "Space Wall", body: "Still creating the previous tab or space — please wait a moment.", level: "info" });
    return false;
  }
  const trimmed = String(rawDraft ?? "").trim();
  const taken = new Set((sp ?? []).map((s) => String(s?.name ?? "").trim().toLowerCase()).filter(Boolean));
  const fallback = String(fallbackName ?? "").trim();
  const finalName = trimmed || (fallback && !taken.has(fallback.toLowerCase()) ? fallback : suggestUniqueSpaceName(sp, fallback));
  const beforeSpaces = (sp ?? []).map((s) => s.id);
  setShared(PENDING_TAB_KEY, {
    kind: "space",
    ...pendingMeta,
    expectedName: finalName,
    expectedMachine: "",
    beforeSpaces,
    at: Date.now(),
  });
  if (onSubmitted) onSubmitted();
  run("space.new", { name: finalName, focus: false });
  return true;
}

function defaultNewSpacePlaceholder() {
  const sp = spaces();
  const saved = shared(STATE_KEY);
  return suggestUniqueSpaceName(sp, focused()?.cwd || primarySpaceOfSlots(saved?.slots ?? [], sp));
}

function readInputDraft(input, fallback = "") {
  if (!input) return fallback;
  try {
    return String(input.value() ?? "");
  } catch {
    return fallback;
  }
}

function renderNewSpaceBar({
  idPrefix,
  input = null,
  draft = "",
  placeholder,
  active = false,
  pending = false,
  t,
  onClear,
  onSubmit,
  width = null,
  height = 28,
  submitTip = "",
}) {
  const effectiveName = draft.trim() || placeholder;
  const inputBox = h_flex()
    .id(`${idPrefix}-newname`)
    .when(Boolean(width), (el) => el.w(width))
    .when(!width, (el) => el.flex_1().min_w(0))
    .h(height)
    .px(8)
    .gap(4)
    .rounded(6)
    .bg(t.raised)
    .border(1)
    .border_color(active ? t.accent : t.border)
    .items_center()
    .tooltip(`Type a name or press Enter for "${placeholder}"`)
    .child(
      input
        ? Input.new(input).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground)
        : div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(12)
            .text_color(draft ? t.foreground : t.dim)
            .child(draft || placeholder),
    )
    .when(Boolean(draft), (el) =>
      el.child(
        h_flex()
          .id(`${idPrefix}-newname-clear`)
          .size(16)
          .rounded(4)
          .items_center()
          .justify_center()
          .flex_none()
          .cursor_pointer()
          .text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Clear name")
          .on_mouse_down("left", stop)
          .on_click((_e, clickCx) => {
            clickCx.stop_propagation();
            if (onClear) onClear(clickCx);
          })
          .child(wallIcon("close", 10)),
      ),
    );

  const submitBtn = h_flex()
    .id(`${idPrefix}-newspace`)
    .h(height)
    .px(10)
    .gap(4)
    .rounded(6)
    .bg(withAlpha(t.accent, pending ? "12" : "1e"))
    .border(1)
    .border_color(withAlpha(t.accent, pending ? "33" : "66"))
    .items_center()
    .flex_none()
    .cursor_pointer()
    .text_size(12)
    .font_semibold()
    .text_color(pending ? t.muted : t.accent)
    .hover((s) => s.bg(withAlpha(t.accent, "30")))
    .tooltip(pending ? "Creating space…" : submitTip || `Create space "${effectiveName}"`)
    .on_mouse_down("left", stop)
    .on_click(() => attempt(onSubmit))
    .child(svg("mods/workspace-chrome/plus.svg").size(11))
    .child(pending ? "Creating…" : "New space");

  return h_flex().gap(6).items_center().child(inputBox).child(submitBtn);
}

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

function companionAvatarEl(breed, status, size = 22, { pack = null, avatarLabel = "", isRemote = false } = {}) {
  const activePack = pack ?? getPrefs().pack;
  const res = resolveCompanionAvatar({ pack: activePack, breed, status, avatarLabel, isRemote, wallId: WALL_ID });
  if (!res) return null;
  const img = image(res.path).w(size).h(size).flex_none();
  if (res.kind !== "custom") return img;
  const t = theme();
  const st = res.state;
  const badgeColor = st === "blocked" ? t.blocked : st === "working" ? t.working : st === "done" ? t.done : null;
  const radius = Math.max(4, Math.round(size / 4));
  return div()
    .relative()
    .w(size)
    .h(size)
    .rounded(radius)
    .bg(t.raised)
    .border(1)
    .border_color(t.border)
    .flex_none()
    .child(img.rounded(radius))
    .when(Boolean(badgeColor), (el) =>
      el.child(
        div()
          .absolute()
          .right(-1)
          .bottom(-1)
          .size(Math.max(6, Math.round(size * 0.3)))
          .rounded(99)
          .bg(badgeColor)
          .border(1)
          .border_color(t.background),
      ),
    );
}

function wallIcon(name, size = 14) {
  return svg(`mods/${WALL_ID}/icons/${name}.svg`).size(size).flex_none();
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
  const loungeMode = raw.loungeMode === "attention" || raw.loungeMode === "off" ? raw.loungeMode : "all";
  const pack = normalizePack(raw.pack, raw.cats !== false);
  const lastPack = normalizePack(raw.lastPack, true);
  const quotaDisplay = raw.quotaDisplay === "used" ? "used" : "remaining";
  const stageMotion = raw.stageMotion === "still" || raw.stageMotion === "off" ? raw.stageMotion : "auto";
  const filesDrawer = raw.filesDrawer === "files" || raw.filesDrawer === "changes" ? raw.filesDrawer : "off";
  return {
    look: raw.look === "mission" ? "mission" : "studio",
    fontSize: clampFontSize(raw.fontSize ?? DEFAULT_FONT_SIZE),
    filter: raw.filter === "all" ? "all" : "agents",
    density,
    pack,
    lastPack: lastPack === "off" ? "cats" : lastPack,
    cats: pack !== "off",
    loungeMode,
    loungeSort: normalizeLoungeSort(raw.loungeSort),
    merge: raw.merge !== false,
    quotaDisplay,
    stageMotion,
    filesDrawer,
    yolo: raw.yolo === true,
  };
}

function setPrefs(patch) {
  const cur = getPrefs();
  const next = { ...cur, ...patch };
  if (patch.pack !== undefined) {
    next.pack = normalizePack(patch.pack, true);
    next.cats = next.pack !== "off";
    if (next.pack !== "off") next.lastPack = next.pack;
  } else if (patch.cats !== undefined) {
    next.cats = Boolean(patch.cats);
    next.pack = next.cats ? (cur.lastPack || "cats") : "off";
  } else {
    next.pack = normalizePack(next.pack, next.cats !== false);
    next.cats = next.pack !== "off";
  }
  next.lastPack = normalizePack(next.lastPack, true);
  if (next.lastPack === "off") next.lastPack = "cats";
  next.fontSize = clampFontSize(next.fontSize);
  next.density = normalizeDensity(next.density);
  next.loungeMode = next.loungeMode === "attention" || next.loungeMode === "off" ? next.loungeMode : "all";
  next.merge = next.merge !== false;
  next.quotaDisplay = next.quotaDisplay === "used" ? "used" : "remaining";
  next.stageMotion = next.stageMotion === "still" || next.stageMotion === "off" ? next.stageMotion : "auto";
  next.filesDrawer = next.filesDrawer === "files" || next.filesDrawer === "changes" ? next.filesDrawer : "off";
  next.look = next.look === "mission" ? "mission" : "studio";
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

function findNodeWhere(node, test) {
  if (!node || typeof node !== "object") return null;
  if (test(node)) return node;
  for (const child of node.children ?? []) {
    const found = findNodeWhere(child, test);
    if (found) return found;
  }
  return null;
}

const tileViews = () => normalizeTileViews(shared(TILE_VIEWS_KEY));

/** Switch one tile between its terminal and a view tab. `viewId` null shows the terminal. */
function showTileView(slotIdx, viewId) {
  const saved = shared(STATE_KEY);
  const slot = saved?.slots?.[slotIdx];
  if (!slot) return;
  const next = setSlotView(saved.slots, slotIdx, viewId);
  if (next === saved.slots && viewId) return;
  applyWallSlots(next, { focusTerminal: slot.terminal, preserveWeights: true });
}

// Focus a tile by its terminal. When a view covers that terminal, the tile's header takes the keyboard instead.
function focusTerminalTile(terminal, slots = shared(STATE_KEY)?.slots) {
  run("pane.focus", { terminal });
  if (slotViewOf(slots?.find((s) => s.terminal === terminal), tileViews())) setShared(VIEW_FOCUS_KEY, (Number(shared(VIEW_FOCUS_KEY)) || 0) + 1);
}

/**
 * A terminal covered by a view must never receive typing nobody can see. Herdr still counts it as the focused pane,
 * so whenever focus lands on it the tile's header takes the keyboard. Only then: a field inside the view keeps it.
 */
function guardCoveredTerminal(view, p, cx) {
  if (checking() || !view.handle) return;
  const f = p.view ? focused() : null;
  const key = f?.pane && f.terminal === p.terminal ? `${p.view}:${p.terminal}:${shared(VIEW_FOCUS_KEY) ?? 0}` : "";
  if (key === view.guardKey) return;
  view.guardKey = key;
  if (key) cx.timer.after(20, () => view.guardKey === key && view.handle.focus()); // not allowed while drawing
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

  if (slot?.empty) {
    const emptyNode = {
      id: resolvedId,
      type: "column",
      resizable: false,
      background: "background",
      radius: 10,
      shadow: "sm",
      min: 140,
      border: { width: 1, color: "accent" },
      children: [
        {
          id: `${WALL_ID}-empty-${idx}`,
          type: "block",
          content: {
            mod: WALL_ID,
            props: {
              emptyTile: true,
              slot: idx,
              leafId: leafId ?? "",
              emptyKey: slot.key,
            },
          },
        },
      ],
    };
    if (!maximized && defaultWeight !== null) emptyNode.size = { weight: Math.max(0.01, defaultWeight) };
    return emptyNode;
  }

  const groupSpaces = resolveSlotSpaces(slot, allSpaces);
  const items = terminalsForGroup(groupSpaces, allPanes, allAgents);
  const urgent = groupUrgentStatus(groupSpaces, items);
  const blocked = urgent === "blocked";
  const view = slotViewOf(slot, tileViews());
  const mission = isMission();
  const goal = goalOf(shared(GOALS_KEY), slot.terminal);

  const node = {
    id: resolvedId,
    type: "column",
    resizable: false,
    background: "background",
    radius: mission ? 2 : 10,
    shadow: "sm",
    min: maximized ? 200 : isFocus && idx === 0 ? 220 : 140,
    border: { width: blocked ? 2 : 1, color: blocked ? "blocked" : "border" },
    focus: { border: { width: 1, color: mission ? theme().accent : "accent" } },
    children: [
      {
        id: `${WALL_ID}-head-${idx}`,
        type: "block",
        size: { px: goal ? 54 : 34 },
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
            view: view?.id ?? "",
          },
        },
      },
      view
        ? {
            id: `${WALL_ID}-view-${idx}`,
            type: "block",
            content: {
              mod: view.mod,
              props: {
                embedded: true,
                tileId: leafId ?? "",
                spaceId: items.find((i) => i.terminal === slot.terminal)?.spaceId ?? slot.spaceId ?? "",
                spaceIds: groupSpaces.map((s) => s.id).filter(Boolean).join(","),
                spaceName: groupSpaces[0]?.name ?? slot.name ?? "",
                terminalId: slot.terminal,
              },
            },
          }
        : {
            id: `${WALL_ID}-term-${idx}`,
            type: "block",
            content: { terminal: slot.terminal },
          },
    ],
  };
  if (!maximized && defaultWeight !== null) node.size = { weight: Math.max(0.01, defaultWeight) };
  return node;
}

// Layout and mod sizes are written for zoom 1, but events and measured sizes arrive in window px.
// Everything geometric here runs in zoom-1 px: convert once, where a position or size comes in.
const zoomOf = () => Number(settings()?.zoom) || 1;
const pointOf = (e) => ({ x: e.position.x / zoomOf(), y: e.position.y / zoomOf() });

const SEAM_PX = 8; // a window border you can grab, not a gutter
const CORNER_PX = 14;
const SNAP_PX = 14;
const MAX_WALL_TILES = 12;
const MIN_TILE_W = 140;
const MIN_TILE_H = 110;

// ── Side panel: one resize sash, living inside the panel so it hides with it ─────
const PANEL_SASH_ID = "panel-sash";
const PANEL_SASH_PX = 8;
const PANEL_DEFAULT_PX = 368;
const PANEL_MIN_PX = 280;
const PANEL_MAX_SHARE = 0.75;

function clampPanelPx(px) {
  const winW = (Number(shared(SIZE_KEY)?.width) || 1600) / zoomOf();
  const saved = shared(STATE_KEY);
  const tilesMin = saved?.splitTree && !saved.maximizedKey ? minBranchPx(saved.splitTree, "row") : 400;
  const max = Math.max(PANEL_MIN_PX, Math.floor(Math.min(winW * PANEL_MAX_SHARE, winW - tilesMin - 8)));
  const want = Number(px);
  return Math.round(Math.max(PANEL_MIN_PX, Math.min(max, want > 0 ? want : PANEL_DEFAULT_PX)));
}

function panelWithSash(panel) {
  const next = JSON.parse(JSON.stringify(panel));
  if (next.type === "column" && !findNode(next, PANEL_SASH_ID)) {
    next.children = [
      { id: PANEL_SASH_ID, type: "block", size: { px: PANEL_SASH_PX }, content: { mod: WALL_ID, props: { panelSash: true } } },
      { id: "panel-main", type: "column", resizable: false, children: next.children ?? [] },
    ];
    next.type = "row";
    next.resizable = false;
  }
  const extra = shared(PANEL_EXTRA_KEY);
  const panelMain = next.children?.find((c) => c?.id === "panel-main");
  if (extra && typeof extra === "object" && panelMain && Array.isArray(panelMain.children)) {
    const hdr = extra.header;
    if (hdr && typeof hdr.id === "string" && typeof hdr.mod === "string" && !panelMain.children.some((c) => c?.id === hdr.id)) {
      panelMain.children.unshift({
        id: hdr.id,
        type: "block",
        size: { px: Math.max(20, Math.min(60, Number(hdr.px) || 30)) },
        resizable: false,
        content: { mod: hdr.mod, ...(hdr.props && typeof hdr.props === "object" ? { props: hdr.props } : {}) },
      });
    }
    const body = findNode(panelMain, "panel-body");
    if (body && Array.isArray(body.children) && Array.isArray(extra.tabs)) {
      for (const tab of extra.tabs) {
        if (!tab || typeof tab.id !== "string" || typeof tab.mod !== "string") continue;
        if (body.children.some((c) => c?.id === tab.id)) continue;
        body.children.push({
          id: tab.id,
          type: "block",
          content: { mod: tab.mod, ...(tab.props && typeof tab.props === "object" ? { props: tab.props } : {}) },
        });
      }
    }
  }
  if (!findNode(next, PANEL_SASH_ID)) return next;
  next.min = PANEL_MIN_PX;
  next.max = 6000; // the real limit is a share of the window: clampPanelPx
  next.size = { px: clampPanelPx(shared(PANEL_W_KEY) ?? next.size?.px) };
  return next;
}

// The same panel without the sash. Outside the wall the panel sits deeper in the layout, and Herdr refuses a
// layout.set nested past 16 levels, so there it keeps its own shape and Herdr's own divider resizes it.
function panelWithoutSash(panel, basePanel = null) {
  const main = panel?.children?.find((c) => c?.id === "panel-main");
  if (basePanel && basePanel !== panel) {
    const restored = JSON.parse(JSON.stringify(basePanel));
    if (typeof panel?.hidden === "boolean") restored.hidden = panel.hidden;
    if (panel?.size) restored.size = panel.size;
    const liveBody = findNode(panel, "panel-body");
    const restBody = findNode(restored, "panel-body");
    if (restBody && Array.isArray(restBody.children)) {
      const liveActive = liveBody?.active;
      const validIds = new Set(restBody.children.map((c) => c?.id).filter(Boolean));
      if (liveActive && validIds.has(liveActive)) restBody.active = liveActive;
      else if (!restBody.active || !validIds.has(restBody.active)) restBody.active = restBody.children[0]?.id ?? "files";
    }
    delete restored.resizable;
    const winW = (Number(shared(SIZE_KEY)?.width) || 1600) / zoomOf();
    restored.max = Math.max(480, Math.floor(winW * PANEL_MAX_SHARE));
    return restored;
  }
  if (!main) return panel;
  const next = { ...panel, type: "column", children: main.children ?? [] };
  delete next.resizable;
  const winW = (Number(shared(SIZE_KEY)?.width) || 1600) / zoomOf();
  next.max = Math.max(480, Math.floor(winW * PANEL_MAX_SHARE));
  return next;
}

// A layout's children with the panel in its plain shape: preserves the resting panel's stock tabs on Exit.
function withPlainPanel(children, panel = null) {
  return (children ?? []).map((node) => {
    if (!node || typeof node !== "object") return node;
    if (node.id === "panel") return panel ? panelWithoutSash(panel, panelWithoutSash(node)) : panelWithoutSash(node);
    if (!Array.isArray(node.children) || !findNode(node, "panel")) return node;
    const next = { ...node, children: withPlainPanel(node.children, panel) };
    const own = node.children.find((c) => c?.id === "panel");
    if (own && findNode(own, PANEL_SASH_ID)) delete next.resizable; // give Herdr's divider back
    return next;
  });
}

// A wall that was open while the mod updated keeps its old layout: lay it out again once, sizes intact.
function upgradeOpenWall() {
  const tree = layout();
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(tree, WALL_ID)) return;
  const panel = findNode(tree, "panel");
  const oldPanel = panel?.type === "column" && !findNode(panel, PANEL_SASH_ID);
  const seam = findNodeWhere(tree, (n) => n.content?.props?.seam);
  const oldSeams = seam && Number(seam.size?.px) !== SEAM_PX;
  if (!oldPanel && !oldSeams && !findNode(tree, `${WALL_ID}-edge-right`) && !findNode(tree, `${WALL_ID}-edge-bottom`)) return;
  applyWallSlots(saved.slots, { focusTerminal: focused()?.terminal, preserveWeights: true });
}

function sidePanelState(liveTree = layout()) {
  const panel = findNode(liveTree, "panel");
  const body = findNode(panel, "panel-body");
  return {
    tabs: (body?.children ?? []).map((c) => c.id),
    open: Boolean(panel && !panel.hidden),
    active: body?.active ?? body?.children?.[0]?.id ?? "",
  };
}

// Show one side panel tab, or hide the panel when that tab is already showing.
function toggleSidePanelTab(tab) {
  const state = sidePanelState();
  if (!state.tabs.includes(tab)) return false;
  if (state.open && state.active === tab) {
    run("layout.hide", { id: "panel" });
  } else {
    run("layout.select", { stack: "panel-body", child: tab });
    run("layout.show", { id: "panel" });
  }
  return true;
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
      children: [buildCardNode(slots[maxIdx], maxIdx, allSpaces, allPanes, allAgents, {
        leafId: findLeafBySlotKey(splitTree, maximizedKey)?.id ?? null,
        defaultWeight: null,
        maximized: true,
      })],
    };
  } else {
    const activeTree =
      reconcileSplitTree(splitTree, slots, { density: prefs.density, size }) ??
      buildSplitTreeFromSlots(slots, { density: prefs.density, size });
    const slotIndexByKey = new Map(slots.map((s, i) => [slotKeyOf(s), i]));
    const isFocusMode = !customTree && prefs.density === "focus" && slots.length > 1;
    const nodeIdOf = (node) => (node.kind === "run" ? `${WALL_ID}-run-${node.id}` : `${WALL_ID}-leaf-${node.id}`);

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
      const rawChildren = (n.children ?? []).filter((ch) => ch.kind === "run" || slotIndexByKey.has(ch.slotKey));
      if (!rawChildren.length) return null;
      const rendered = [];
      for (let i = 0; i < rawChildren.length; i++) {
        const chNode = renderSplitNode(rawChildren[i], false);
        if (!chNode) continue;
        if (rendered.length > 0) {
          const prevRaw = rawChildren[i - 1];
          const curRaw = rawChildren[i];
          const seamIdx = i - 1;
          rendered.push({
            id: `${WALL_ID}-seam-${n.id}-${seamIdx}`,
            type: "block",
            size: { px: SEAM_PX },
            content: {
              mod: WALL_ID,
              props: {
                seam: true,
                runId: n.id,
                index: seamIdx,
                dir: n.dir === "row" ? "row" : "column",
                aNodeId: nodeIdOf(prevRaw),
                bNodeId: nodeIdOf(curRaw),
                aLeafId: prevRaw.kind === "leaf" ? prevRaw.id : "",
                bLeafId: curRaw.kind === "leaf" ? curRaw.id : "",
                siblings: rawChildren.length,
              },
            },
          });
        }
        rendered.push(chNode);
      }
      if (!rendered.length) return null;
      const runNode = {
        id: isRoot ? GRID_ID : `${WALL_ID}-run-${n.id}`,
        type: n.dir === "row" ? "row" : "column",
        resizable: false,
        gap: 0,
        min: n.dir === "row" ? 140 : 110,
        children: rendered,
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
  next.background = prefs.look === "mission" ? theme().chrome : "chrome";
  next.font_size = prefs.fontSize;
  next.terminal_padding = [3, 8];

  const wallRowChildren = [probe("h"), gridNode];
  // Keep the layout's own side panel (Files / Changes / Viewer / Outline / Board), so links and tabs work the
  // same with Space Wall on or off. Layouts without one get a plain Files/Changes drawer from the View menu.
  const savedLayout = shared(STATE_KEY);
  const bgSource = savedLayout?.children ? { children: savedLayout.children } : baseRoot;
  const panelNode = findNode(baseRoot, "panel") || findNode(bgSource, "panel");
  if (panelNode) {
    wallRowChildren.push(panelWithSash(panelNode));
  } else if (prefs.filesDrawer === "files" || prefs.filesDrawer === "changes") {
    wallRowChildren.push({
      id: `${WALL_ID}-drawer`,
      type: "column",
      size: { px: 340 },
      min: 240,
      max: 680,
      background: "background",
      radius: 10,
      border: { width: 1, color: "border" },
      children: [
        {
          id: `${WALL_ID}-drawer-body`,
          type: "block",
          content: { mod: prefs.filesDrawer, props: { bare: true } },
        },
      ],
    });
  }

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
      padding: [4, 4],
      children: wallRowChildren,
    },
  ];

  if (prefs.cats && prefs.loungeMode !== "off") {
    rootChildren.push({
      id: LOUNGE_ID,
      type: "block",
      size: { px: 34 },
      content: { mod: WALL_ID, props: { lounge: true } },
    });
  }

  // Keep 0px background helper mods (e.g. desktop-notifications, quota-feed, stage-feed, cockpit-feed) alive while Space Wall is active.
  for (const bgMod of extractZeroPxMods(bgSource, WALL_ID)) {
    rootChildren.push(bgMod);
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
    const synced = preserveWeights && !saved.maximizedKey ? currentSyncedTree(saved, tree) : saved.splitTree;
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
  try {
    run("layout.set", { layout: nextTree });
  } catch (e) {
    setShared(STATE_KEY, saved);
    throw e;
  }

  let wantFocus = focusTerminal && finalSlots.some((s) => s.terminal === focusTerminal) ? focusTerminal : finalSlots[0]?.terminal;
  if (validMaxKey) {
    const maxSlot = finalSlots.find((s) => slotKeyOf(s) === validMaxKey);
    if (maxSlot) wantFocus = maxSlot.terminal;
  }
  if (wantFocus) focusTerminalTile(wantFocus, finalSlots);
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
  const livePanel = findNode(tree, "panel");
  restored.children = withPlainPanel(saved.children, livePanel);
  if (saved.options) restored.options = saved.options;
  else delete restored.options;
  if (saved.hasFontSize) restored.font_size = saved.fontSize;
  else delete restored.font_size;
  if (saved.hasTerminalPadding) restored.terminal_padding = saved.terminalPadding;
  else delete restored.terminal_padding;
  if (saved.hasBackground) restored.background = saved.background;
  else delete restored.background;

  if (saved.mode === "spaces" && saved.slots?.length) {
    // During a Visit, Compare or borrowed lap stop, the wall to remember is the one it will go back to.
    const own = saved.visitReturnTo;
    const syncedTree = own ? own.splitTree : saved.maximizedKey ? saved.splitTree : currentSyncedTree(saved, tree);
    setShared(LAST_WALL_KEY, {
      slots: (own ?? saved).slots.map((s) => ({ ...s })),
      splitTree: cloneSplitTree(syncedTree),
      customTree: Boolean((own ?? saved).customTree),
      savedAt: Date.now(),
    });
  }
  try {
    run("layout.set", { layout: restored });
  } catch (e) {
    // Never trap anyone in the wall: the layout as it was before is known to fit.
    console.log(`Space Wall: exit fell back to the saved layout (${e?.message ?? e})`);
    run("layout.set", { layout: { ...restored, children: saved.children } });
  }
  closeActiveWallPopup();
  setShared(STATE_KEY, null);
  setShared(LAP_KEY, null);
  setShared(PENDING_TAB_KEY, null);
  closeDockLayer();
  setShared(SEAM_HOVER_KEY, null);
  clearHistory();
  if (focusPane && panes().some((p) => p.pane === focusPane)) run("pane.focus", { pane: focusPane });
}

function selectInitialSlots(mode, f, prefs) {
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  if (mode === "space" || mode === "all") {
    return ag.filter((a) => mode === "all" || a.space === f?.space).map((a) => terminalSlot(a.space, a.address));
  }
  const fillToTarget = prefs.density === "2x2" || prefs.density === "3x2";
  const slots = buildSpaceSlots(sp, ps, ag, {
    filter: prefs.filter,
    maxTiles: densityMaxTiles(prefs.density),
    activeSpaceId: f?.space ?? null,
    mergeByName: prefs.merge,
    fillToTarget,
  });
  if (prefs.density === "focus" && f?.space) {
    const idx = slots.findIndex((s) => slotOwnsSpace(s, f.space));
    if (idx > 0) return promoteToHero(slots, idx);
  }
  return slots;
}

function enterWallWith(tree, slots, splitTree, { customTree = false, mode = "spaces", prefs = getPrefs(), focusTerminal = null } = {}) {
  const f = focused();
  clearHistory();
  setShared(STATE_KEY, {
    type: tree.type,
    children: withPlainPanel(tree.children),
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
    splitTree,
    customTree,
    maximizedKey: null,
  });
  const nextTree = buildWallTree(tree, slots, prefs, shared(SIZE_KEY), { splitTree, customTree });
  run("layout.set", { layout: nextTree });
  const focusAddr =
    (focusTerminal && slots.some((s) => s.terminal === focusTerminal) ? focusTerminal : null) ??
    (f?.terminal && slots.some((s) => s.terminal === f.terminal) ? f.terminal : null) ??
    slots.find((s) => s.terminal)?.terminal;
  if (focusAddr) focusTerminalTile(focusAddr, slots);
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
  if (mode === "spaces") {
    const remembered = shared(LAST_WALL_KEY);
    if (remembered?.slots?.length && remembered?.splitTree) {
      const reconciled = reconcileSlots(remembered.slots, spaces(), panes(), agents(), {
        mergeByName: prefs.merge,
        perTerminal: false,
      });
      if (reconciled.some((s) => !s.empty)) {
        const restoredTree = reconcileSplitTree(remembered.splitTree, reconciled, {
          density: prefs.density,
          size: shared(SIZE_KEY),
        });
        enterWallWith(tree, reconciled, restoredTree, {
          customTree: Boolean(remembered.customTree),
          mode,
          prefs,
        });
        return;
      }
    }
  }

  const slots = selectInitialSlots(mode, f, prefs);
  if (!slots.length) {
    notify({ title: "Space Wall", body: mode === "space" ? "No agents in this space." : "No live terminals to tile.", level: "info" });
    return;
  }

  const initialTree = buildSplitTreeFromSlots(slots, { density: prefs.density, size: shared(SIZE_KEY) });
  enterWallWith(tree, slots, initialTree, { customTree: false, mode, prefs });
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
  setShared(LAST_WALL_KEY, null);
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
  const targetSlot = saved.slots.find((s) => slotKeyOf(s) === targetLeaf.slotKey);
  const removed = removeLeafInTree(synced, leafId, {
    donorKey: targetSlot?.donorKey ?? null,
    restoreWeights: targetSlot?.restoreWeights ?? null,
  });
  if (!removed.ok) return false;
  const nextSlots = saved.slots.filter((s) => slotKeyOf(s) !== targetLeaf.slotKey);
  if (!nextSlots.length) return false;
  applyWallSlots(nextSlots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: removed.tree,
    customTree: true,
    undoLabel: label || (targetSlot?.empty ? "cancel empty tile" : "merge / close tile"),
  });
  return true;
}

function fillEmptyTile(emptyKey, leafId, nextSlot, label = null) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  if (!saved.slots.some((s) => slotKeyOf(s) === emptyKey)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const targetLeaf = leafId ? findSplitNode(synced, leafId)?.node : findLeafBySlotKey(synced, emptyKey);
  if (!targetLeaf || targetLeaf.kind !== "leaf") return false;
  const nextKey = slotKeyOf(nextSlot);
  // If that space is already on the wall, move it into the empty tile's spot cleanly!
  if (!nextSlot.perTerminal && saved.slots.some((s) => slotKeyOf(s) === nextKey)) {
    const existingLeaf = findLeafBySlotKey(synced, nextKey);
    if (existingLeaf && existingLeaf.id !== targetLeaf.id) {
      const swapped = swapTreeSlotKeys(synced, emptyKey, nextKey);
      const removed = removeLeafInTree(swapped, existingLeaf.id);
      if (!removed.ok) return false;
      const nextSlots = saved.slots.filter((s) => slotKeyOf(s) !== emptyKey);
      applyWallSlots(nextSlots, {
        focusTerminal: nextSlot.terminal,
        preserveWeights: false,
        maximizedKey: null,
        splitTree: removed.tree,
        customTree: true,
        undoLabel: label || `move ${nextSlot.name || "space"} into tile`,
      });
      return true;
    }
  }
  const replaced = replaceLeafSlotKey(synced, targetLeaf.id, nextKey);
  if (!replaced.ok) return false;
  const nextSlots = saved.slots.map((s) => (slotKeyOf(s) === emptyKey ? nextSlot : s));
  applyWallSlots(nextSlots, {
    focusTerminal: nextSlot.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: replaced.tree,
    customTree: true,
    undoLabel: label || `fill tile with ${nextSlot.name || "space"}`,
  });
  return true;
}

function splitEmptyLeaf(leafId, side) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const hit = findSplitNode(synced, leafId);
  const donorKey = hit?.node?.kind === "leaf" ? hit.node.slotKey : null;
  const emptySlot = makeEmptySlot(saved.slots, { donorKey });
  const inserted = insertLeafInTree(synced, leafId, side, emptySlot.key);
  if (!inserted.ok) {
    const msg =
      inserted.reason === "limit"
        ? "Space Wall holds up to 12 tiles at once."
        : "Max split depth reached (3 levels).";
    notify({ title: "Space Wall", body: msg, level: "warning" });
    return false;
  }
  applyWallSlots([...saved.slots, emptySlot], {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: inserted.tree,
    customTree: true,
    undoLabel: `split empty tile ${side}`,
  });
  return true;
}

function swapAcrossSeam(runId, index) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const swapped = swapRunSiblings(synced, runId, index);
  if (!swapped.ok) return false;
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: swapped.tree,
    customTree: true,
    undoLabel: "swap tiles across seam",
  });
  return true;
}

function mergeAcrossSeam(runId, index, keepSide, label = null) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const merged = mergeSeamBranch(synced, runId, index, keepSide);
  if (!merged.ok) return false;
  const dropped = new Set(merged.removedSlotKeys);
  const nextSlots = saved.slots.filter((s) => !dropped.has(slotKeyOf(s)));
  if (!nextSlots.length) return false;
  applyWallSlots(nextSlots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: merged.tree,
    customTree: true,
    undoLabel: label || "merge seam",
  });
  return true;
}

// Double-click a seam: 50/50 on both sides of exactly the boundary a drag would move.
function snapSeamHalf(resolved) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) return false;
  const copy = cloneSplitTree(resolved.tree);
  const [{ runId, index }] = resolved.seams;
  const run = findSplitNode(copy, runId)?.node;
  const a = run?.children?.[index];
  const b = run?.children?.[index + 1];
  if (!a || !b) return false;
  const pair = (a.weight || 1) + (b.weight || 1);
  a.weight = Math.max(1, Math.round(pair / 2));
  b.weight = Math.max(1, pair - a.weight);
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: copy,
    customTree: resolved.refactored ? true : saved.customTree,
    undoLabel: "even out 50/50",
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

function getSnapshots() {
  const raw = shared(SNAPSHOTS_KEY);
  return Array.isArray(raw) ? raw : [];
}

function saveWallSnapshot(name) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return null;
  const synced = currentSyncedTree(saved, liveTree);
  const list = getSnapshots();
  const snap = createWallSnapshot(name, saved.slots, synced, list);
  if (!snap) return null;
  const next = [snap, ...list].slice(0, MAX_SNAPSHOTS);
  setShared(SNAPSHOTS_KEY, next);
  notify({ title: "Space Wall", body: `Saved preset "${snap.name}" (${snap.topology}).`, level: "info" });
  return snap;
}

function deleteWallSnapshot(snapId) {
  const next = getSnapshots().filter((s) => s?.id !== snapId);
  setShared(SNAPSHOTS_KEY, next);
}

function applyWallSnapshot(snapId) {
  const snap = getSnapshots().find((s) => s?.id === snapId);
  const saved = shared(STATE_KEY);
  if (!snap || !saved?.slots?.length || !findNode(layout(), WALL_ID)) return false;
  const prefs = getPrefs();
  const resolved = resolveSnapshotToLive(snap, saved.slots, spaces(), panes(), agents(), { mergeByName: prefs.merge });
  if (!resolved?.slots?.length) return false;
  applyWallSlots(resolved.slots, {
    focusTerminal: resolved.slots.find((s) => !s.empty)?.terminal ?? focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: resolved.splitTree,
    customTree: true,
    undoLabel: `load preset "${snap.name}"`,
  });
  return true;
}

function applyWallTemplate(templateId) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) return false;
  const prefs = getPrefs();
  const allLive = buildSpaceSlots(spaces(), panes(), agents(), {
    filter: prefs.filter,
    maxTiles: null,
    activeSpaceId: focused()?.space ?? null,
    mergeByName: prefs.merge,
  });
  const seed = [...saved.slots.filter((s) => !s.empty)];
  const seen = new Set(seed.map(slotKeyOf));
  for (const s of allLive) {
    const k = slotKeyOf(s);
    if (!seen.has(k)) {
      seen.add(k);
      seed.push(s);
    }
  }
  const built = buildTemplateWall(templateId, seed);
  if (!built) return false;
  const tpl = WALL_TEMPLATES.find((x) => x.id === templateId);
  applyWallSlots(built.slots, {
    focusTerminal: built.slots.find((s) => !s.empty)?.terminal ?? focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: built.splitTree,
    customTree: true,
    undoLabel: `apply template ${tpl?.name ?? templateId}`,
  });
  return true;
}

function openPresetsPopup(atPos = null) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) {
    notify({ title: "Space Wall", body: "Open Space Wall first to choose layouts or presets.", level: "info" });
    return;
  }
  closeActiveWallPopup();
  const synced = currentSyncedTree(saved, layout());
  if (synced) setShared(STATE_KEY, { ...saved, splitTree: synced });
  const winW = shared(SIZE_KEY)?.width || 1280;
  const anchor = atPos ?? { x: Math.max(24, winW - 520), y: 38 };
  openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: 340,
    at: anchor,
    props: { presets: true },
  });
}

function openViewPopup(atPos = null) {
  closeActiveWallPopup();
  const winW = shared(SIZE_KEY)?.width || 1280;
  const anchor = atPos ?? { x: Math.max(24, winW - 440), y: 38 };
  openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: 312,
    at: anchor,
    props: { viewMenu: true },
  });
}

function openTabListPopup(slotIdx, preferredMachine = null, atPos = null, anchorRect = null, estHeight = 320) {
  closeActiveWallPopup();
  const winW = shared(SIZE_KEY)?.width || 1280;
  const winH = shared(SIZE_KEY)?.height || 800;
  const popupW = 288;
  const popupH = Math.max(140, Math.min(420, Math.round(estHeight || 320)));
  let x;
  let y;
  if (atPos?.x != null && atPos?.y != null) {
    x = Math.round(atPos.x - 100);
    y = Math.round(atPos.y + 14);
  } else if (anchorRect) {
    x = Math.round(anchorRect.x + Math.min(Math.max(12, anchorRect.w - popupW - 12), 160));
    y = Math.round(anchorRect.y + 34);
  } else {
    x = Math.round(winW / 2 - popupW / 2);
    y = 76;
  }
  x = Math.max(12, Math.min(winW - popupW - 12, x));
  y = Math.max(42, Math.min(winH - popupH - 12, y));
  openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: popupW,
    at: { x, y },
    props: { tabList: true, slot: slotIdx, preferredMachine: preferredMachine ?? "" },
  });
}

function openLoungeListPopup(atPos = null, { centered = false, initialQuery = "" } = {}) {
  closeActiveWallPopup();
  const winW = shared(SIZE_KEY)?.width || 1280;
  const winH = shared(SIZE_KEY)?.height || 800;
  const popupW = 340;
  const count = Math.max(1, agents().length);
  const estH = Math.min(448, 104 + count * 34);
  const x = centered
    ? Math.max(12, Math.round(winW / 2 - popupW / 2))
    : atPos?.x != null
      ? Math.max(12, Math.min(winW - popupW - 12, Math.round(atPos.x)))
      : 12;
  const y = centered ? Math.max(46, Math.round(winH * 0.14)) : Math.max(44, Math.round(winH - estH - 42));
  openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: popupW,
    at: { x, y },
    props: { loungeList: true, quickJump: centered, initialQuery: String(initialQuery || "") },
  });
}

// Optional companion owns its input and result data. No query goes into shared state.
function recallBinding() {
  return (appKeys() || []).find(k => k.action === "mod.open:recall");
}

function openRecall() {
  if (!recallBinding()) return openQuickJumpPopup();
  closeActiveWallPopup();
  run("mod.open", { name: "recall" });
}

function openRecallForSpace(spaceIds = [], query = "", spaceName = "") {
  if (!recallBinding()) return openQuickJumpPopup(String(query || spaceName || ""));
  closeActiveWallPopup();
  const ids = (Array.isArray(spaceIds) ? spaceIds : [spaceIds]).map((x) => String(x || "").trim()).filter(Boolean);
  openOverlay({
    mod: "recall",
    kind: "dialog",
    frame: "none",
    width: 0.94,
    height: 0.93,
    props: { spaceIds: ids, query: String(query || "") },
  });
}

function openQuickJumpPopup(initialQuery = "") {
  if (!findNode(layout(), WALL_ID)) toggle("spaces");
  openLoungeListPopup(null, { centered: true, initialQuery });
}

function cycleFocusedTileTab(delta = 1) {
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  if (!slots.length || !findNode(layout(), WALL_ID)) return;
  const curTerm = focused()?.terminal;
  let slotIdx = slots.findIndex((s) => s.terminal === curTerm);
  if (slotIdx < 0) slotIdx = slots.findIndex((s) => !s?.empty);
  if (slotIdx < 0) return;
  const slotObj = slots[slotIdx];
  const sp = spaces();
  const groupSpaces = resolveSlotSpaces(slotObj, sp);
  const items = terminalsForGroup(groupSpaces, panes(), agents());
  const nextTerm = cycleSlotTerminal(items, slotObj.terminal, delta);
  if (!nextTerm || nextTerm === slotObj.terminal) {
    if (slotObj.view) showTileView(slotIdx, null);
    return;
  }
  const existing = slots.find((s) => s.terminal === nextTerm);
  if (existing) {
    applyWallSlots(setSlotView(slots, slots.indexOf(existing), null), { focusTerminal: nextTerm, maximizedKey: saved.maximizedKey ? slotKeyOf(existing) : null });
    return;
  }
  const next = switchCardTerminal(slots, slotIdx, nextTerm);
  applyWallSlots(next, { focusTerminal: nextTerm, preserveWeights: true, maximizedKey: saved.maximizedKey });
}

function swapTileLeaves(fromLeafId, targetLeafId, label = null) {
  const saved = shared(STATE_KEY);
  const liveTree = layout();
  if (!saved?.slots?.length || !findNode(liveTree, WALL_ID)) return false;
  if (!fromLeafId || !targetLeafId || fromLeafId === targetLeafId) return false;
  const synced = currentSyncedTree(saved, liveTree);
  const fromHit = findSplitNode(synced, fromLeafId);
  const targetHit = findSplitNode(synced, targetLeafId);
  if (!fromHit || fromHit.node.kind !== "leaf" || !targetHit || targetHit.node.kind !== "leaf") return false;
  const swapped = swapTreeSlotKeys(synced, fromHit.node.slotKey, targetHit.node.slotKey);
  applyWallSlots(saved.slots, {
    focusTerminal: saved.slots.find((s) => slotKeyOf(s) === fromHit.node.slotKey)?.terminal ?? focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: swapped,
    customTree: saved.customTree,
    undoLabel: label || "swap tiles",
  });
  return true;
}

// Where the tiles are, in zoom-1 px from the window's corner. SIZE_KEY holds the window's width and the wall row's own inner height.
// Pass the window's height (zoom-1 px) when it is known: measured from the bottom, a title bar above the wall doesn't matter.
function wallGridBounds(liveTree = layout(), winH = 0) {
  const size = shared(SIZE_KEY) ?? {};
  const side = findNode(liveTree, "panel") ?? findNode(liveTree, `${WALL_ID}-drawer`);
  const sideW = side && !side.hidden ? Number(side.size?.px) || 0 : 0;
  const zoom = zoomOf();
  const h = Math.max(160, (Number(size.height) || 720) / zoom);
  const loungeH = Number(findNode(liveTree, LOUNGE_ID)?.size?.px) || 0;
  return {
    x: 4,
    y: winH > 0 ? winH - loungeH - 4 - h : 40,
    w: Math.max(200, (Number(size.width) || 1280) / zoom - 8 - sideW),
    h,
  };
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
    preserveWeights: true,
    maximizedKey: nextMax,
  });
}

function restoreFromMaximize() {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !saved.maximizedKey) return;
  applyWallSlots(saved.slots, {
    focusTerminal: focused()?.terminal,
    preserveWeights: true,
    maximizedKey: null,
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

function touchLastUsed(termAddr, nowMs = Date.now()) {
  if (!termAddr) return;
  const cur = { ...(shared(LAST_USED_KEY) ?? {}) };
  cur[termAddr] = nowMs;
  const keys = Object.keys(cur);
  if (keys.length > 128) {
    keys.sort((a, b) => (cur[a] || 0) - (cur[b] || 0)).slice(0, keys.length - 128).forEach((k) => delete cur[k]);
  }
  setShared(LAST_USED_KEY, cur);
}

function jumpToAgent(agent) {
  if (!agent) return;
  touchLastUsed(agent.address);
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length) return;
  const exact = saved.slots.findIndex((s) => s.terminal === agent.address);
  const idx = exact >= 0 ? exact : saved.slots.findIndex((s) => slotOwnsSpace(s, agent.space));
  if (idx >= 0) {
    const slot = saved.slots[idx];
    const clearMax = saved.maximizedKey && saved.maximizedKey !== slotKeyOf(slot) ? null : saved.maximizedKey;
    if (slot.terminal === agent.address && !slot.view && clearMax === saved.maximizedKey) {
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
      focusTerminalTile(targetSlot.terminal, saved.slots);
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
    const targetSlot = makeSpawnedSpaceSlot(found.space, found.terminal, saved.slots, spaces(), { mergeByName: prefs.merge });
    if (!targetSlot) return;
    if (pending?.emptyKey) {
      // Olaf's guard: if the empty tile was canceled while space.new was spawning, ignore cleanly!
      if (saved.slots.some((s) => slotKeyOf(s) === pending.emptyKey)) {
        fillEmptyTile(pending.emptyKey, pending.leafId || "", targetSlot, "fill tile with new space");
      }
      return;
    }
    if (pending?.splitLeafId && pending?.splitSide) {
      splitTileWithSlot(pending.splitLeafId, pending.splitSide, targetSlot, `split ${pending.splitSide} with new space`);
      return;
    }
    const next = applySpaceSwap(saved.slots, found.slotTarget, targetSlot);
    applyWallSlots(next, { focusTerminal: found.terminal, preserveWeights: found.slotTarget !== "add", maximizedKey: null, undoLabel: "add new space" });
    return;
  }
  let idx = -1;
  if (found.slotKey) {
    idx = saved.slots.findIndex((s) => slotKeyOf(s) === found.slotKey && slotOwnsSpace(s, found.spaceId));
  } else {
    const rawIdx = found.slotIdx;
    if (rawIdx >= 0 && rawIdx < saved.slots.length && slotOwnsSpace(saved.slots[rawIdx], found.spaceId)) {
      idx = rawIdx;
    } else {
      idx = saved.slots.findIndex((s) => slotOwnsSpace(s, found.spaceId));
    }
  }
  if (idx >= 0 && idx < saved.slots.length) {
    const next = switchCardTerminal(saved.slots, idx, found.terminal);
    applyWallSlots(next, { focusTerminal: found.terminal, preserveWeights: true });
  }
}

function switchWallTheme(selector = "toggle") {
  const available = themes();
  const target = pickThemeName(available, theme()?.background, selector);
  if (!target) {
    notify({ title: "Space Wall", body: `Unknown theme "${selector}".`, level: "warning" });
    return false;
  }
  run("app.theme", { name: target });
  return true;
}

function setWallFromSpec(layoutSpec, itemSpecs = []) {
  const tree = layout();
  if (!tree || typeof tree !== "object") throw new Error("No layout is shown.");
  const inWall = Boolean(findNode(tree, WALL_ID));
  const saved = shared(STATE_KEY);
  const prefs = getPrefs();
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());

  let baseSlots;
  let unmatched = [];
  if (itemSpecs.length > 0) {
    const res = resolveSpaceSpecList(itemSpecs, sp, ps, ag, labels, { mergeByName: prefs.merge });
    baseSlots = res.slots;
    unmatched = res.unmatched;
  } else if (inWall && saved?.slots?.length) {
    baseSlots = saved.slots.filter((s) => !s.empty);
  } else {
    baseSlots = buildSpaceSlots(sp, ps, ag, {
      filter: prefs.filter,
      maxTiles: null,
      activeSpaceId: focused()?.space ?? null,
      mergeByName: prefs.merge,
    });
  }

  const built = buildTreeFromLayoutSpec(layoutSpec, baseSlots, {
    size: shared(SIZE_KEY),
    snapshots: getSnapshots(),
  });
  if (!built.ok) {
    const msg =
      built.reason === "limit"
        ? "Space Wall supports up to 12 tiles."
        : built.reason === "depth"
          ? "Layout exceeds max split depth (3 levels)."
          : `Unrecognized layout spec "${layoutSpec}". Try 2x2, 3x2, focus, 2x2|1x1, or a saved preset name.`;
    notify({ title: "Space Wall", body: msg, level: "warning" });
    return false;
  }

  let finalSlots;
  let finalTree;
  let customTree = true;
  if (built.snapshotMatch) {
    const resolved = resolveSnapshotToLive(built.snapshotMatch, baseSlots, sp, ps, ag, { mergeByName: prefs.merge });
    if (!resolved?.slots?.length) return false;
    finalSlots = resolved.slots;
    finalTree = resolved.splitTree;
  } else {
    finalSlots = built.slots;
    finalTree = built.splitTree;
    customTree = Boolean(built.customTree);
  }

  if (unmatched.length) {
    notify({
      title: "Space Wall",
      body: `Placed empty tile(s) for unmatched space(s): ${unmatched.join(", ")}`,
      level: "warning",
    });
  }

  const focusTerm = finalSlots.find((s) => !s.empty && s.terminal)?.terminal ?? null;
  if (inWall && saved?.slots?.length) {
    applyWallSlots(finalSlots, {
      focusTerminal: focusTerm,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: finalTree,
      customTree,
      undoLabel: `set wall ${layoutSpec}`,
    });
  } else {
    enterWallWith(tree, finalSlots, finalTree, { customTree, prefs, focusTerminal: focusTerm });
  }
  return true;
}

function focusWallTarget(query) {
  if (!query) return false;
  const prefs = getPrefs();
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const { slots } = resolveSpaceSpecList([query], sp, ps, ag, labels, { mergeByName: prefs.merge });
  const target = slots[0];
  if (!target || target.empty || !target.terminal) {
    notify({ title: "Space Wall", body: `Could not find space or agent "${query}".`, level: "warning" });
    return false;
  }
  const tree = layout();
  if (!findNode(tree, WALL_ID)) {
    run("pane.focus", { terminal: target.terminal });
    return true;
  }
  jumpToAgent({ address: target.terminal, space: target.spaceId });
  return true;
}

function dispatchWallCommand(rawCmd) {
  if (!rawCmd) return;
  if (COMMANDS[rawCmd]) {
    COMMANDS[rawCmd]();
    return;
  }
  const parsed = parseWallCommand(rawCmd);
  if (parsed.name === "set") {
    setWallFromSpec(parsed.layoutSpec, parsed.itemSpecs);
    return;
  }
  if (parsed.name === "save") {
    saveWallSnapshot(parsed.arg);
    return;
  }
  if (parsed.name === "preset") {
    if (!parsed.arg) {
      openPresetsPopup();
      return;
    }
    const q = parsed.arg.toLowerCase();
    const snap = getSnapshots().find((s) => s?.name?.toLowerCase() === q);
    if (snap) {
      setWallFromSpec(snap.name, []);
      return;
    }
    const tpl = WALL_TEMPLATES.find((x) => x.id.toLowerCase() === q || x.name.toLowerCase().replace(/\s+/g, "") === q.replace(/\s+/g, ""));
    if (tpl) {
      setWallFromSpec(tpl.id, []);
      return;
    }
    setWallFromSpec(parsed.arg, []);
    return;
  }
  if (parsed.name === "recall_focus") {
    const pn = panes().find(p => p.terminal && p.terminal === parsed.arg);
    if (!pn) return;
    const space = spaces().find(s => s.tabs?.some(t => t.id === pn.tab));
    if (space && findNode(layout(), WALL_ID)) jumpToAgent({ address: pn.terminal, space: space.id });
    else run("pane.focus", { terminal: pn.terminal });
    return;
  }
  if (parsed.name === "focus") {
    focusWallTarget(parsed.arg);
    return;
  }
  if (parsed.name === "theme") {
    switchWallTheme(parsed.arg || "toggle");
    return;
  }
  if (parsed.name === "pack") {
    const arg = String(parsed.arg ?? "").trim().toLowerCase();
    if (!arg || arg === "next" || arg === "cycle") {
      const cur = getPrefs().pack;
      const idx = COMPANION_PACKS.findIndex((x) => x.id === cur);
      const nextPack = COMPANION_PACKS[(idx + 1) % COMPANION_PACKS.length].id;
      refreshWallFromPrefs({ pack: nextPack });
      return;
    }
    const target = normalizePack(arg, null);
    if (arg === "off" || arg === "none" || COMPANION_PACKS.some((x) => x.id === arg)) {
      refreshWallFromPrefs({ pack: target });
    } else {
      notify({
        title: "Space Wall",
        body: `Unknown companion pack "${parsed.arg}". Try: ${COMPANION_PACKS.map((x) => x.id).join(", ")}, or off.`,
        level: "warning",
      });
    }
  }
}

const COMMANDS = {
  toggle: () => toggle("spaces"),
  new_tab: () => openNewTabMenu(-1),
  add_space: () => openDock(),
  viewer: () => toggleSidePanelTab("viewer"),
  arrange: () => openDock(), // its window is gone; older key bindings land on the nearest thing
  presets: () => openPresetsPopup(),
  view: () => openViewPopup(),
  theme_toggle: () => switchWallTheme("toggle"),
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
  pack: () => dispatchWallCommand("pack:cycle"),
  maximize: () => toggleMaximizeForSlot(-1),
  next_attention: () => lapNext(),
  answer_lap: () => lapNext(),
  ask: () => openAskPopup(),
  ask_many: () => openAskPopup(),
  sky: () => openSky(),
  constellation: () => openSky(),
  look: () => refreshWallFromPrefs({ look: isMission() ? "studio" : "mission" }),
  yolo: () => {
    const next = !getPrefs().yolo;
    setPrefs({ yolo: next });
    notify({
      title: "Space Wall",
      body: next ? "YOLO mode ON — new agent tabs skip permission prompts (and Codex sandbox)." : "YOLO mode OFF — new agent tabs use normal permissions.",
      level: next ? "warning" : "info",
      timeout: 2400,
    });
  },
  goal: () => {
    const cur = focusedAgentEntry();
    if (cur) openGoalPopup(cur.terminal, cur.name);
  },
  pass: () => {
    const cur = focusedAgentEntry();
    if (cur) openBatonPopup(cur.terminal, cur.name);
  },
  recall: () => openRecall(),
  quick_jump: () => openQuickJumpPopup(),
  quota: () => openQuotaPopup(),
  comms: () => openCommsPopup(),
  stage: () => openStagePopup(),
  mayor: () => openMayorPopup(),
  jump: () => openRecall(),
  files: () => cycleFilesDrawer(),
  back: () => stepWallFocusHistory(-1),
  forward: () => stepWallFocusHistory(1),
  visit_back: () => returnFromVisit(),
  next_tab: () => cycleFocusedTileTab(1),
  prev_tab: () => cycleFocusedTileTab(-1),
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

// ── Working with many agents ─────────────────────────────────────────────────────
// Space Wall itself runs nothing. Sending text to agents is done by the optional `user-hub` helper, which publishes
// `space-wall.hub.ready` while it's alive; without it these buttons aren't shown. Answer Lap needs no helper.

function attentionNow(ag = agents()) {
  return attentionQueue(ag, {
    triageMap: shared(TRIAGE_KEY) ?? {},
    doneSinceMap: shared(DONE_SINCE_KEY) ?? {},
    nowMs: Date.now(),
    doneGraceMs: 2000,
  });
}

function agentNamer() {
  const names = agentNames(agents(), wallLabels(shared("names.hidden") ? [] : terminals()));
  return (a) => names.get(a.address) || a.space_name || a.address;
}

const freshLap = (patch = {}) => ({ kind: "attention", seen: [], hadVisit: Boolean(shared(STATE_KEY)?.visitReturnTo), borrowed: false, ...patch });

/** Go to the next agent of the lap, starting one if none is running. Only ever called by the person's own click or key. */
function lapNext(startWith = null) {
  if (!findNode(layout(), WALL_ID)) toggle("spaces");
  const ag = agents();
  const q = attentionNow(ag);
  const existing = startWith ?? shared(LAP_KEY);
  const lap = existing ?? freshLap({ kind: q.some((r) => r.blocked) ? "blocked" : "attention" });
  const live = ag.map((a) => a.address);
  let step = stepLap(lap, q, live);
  if (!step.target && lap.kind !== "answers" && q.some((r) => r.blocked && r.address !== focused()?.terminal)) {
    step = stepLap({ ...lap, kind: "blocked", seen: [] }, q.filter((r) => r.address !== focused()?.terminal), live);
  }
  if (!step.target) {
    const begun = lap.seen.length > 0;
    endLap(lap);
    notify({ title: "Space Wall", body: begun ? "All caught up." : "Nobody needs you right now.", level: "info" });
    return;
  }
  const agent = ag.find((a) => a.address === step.target);
  const slots = shared(STATE_KEY)?.slots ?? [];
  const onWall = slots.some((s) => s.terminal === agent.address || slotOwnsSpace(s, agent.space));
  setShared(LAP_KEY, onWall ? step.lap : { ...step.lap, borrowed: true });
  if (onWall) jumpToAgent(agent);
  else visitAgentOnWall({ terminal: agent.address, spaceId: agent.space, name: agentNamer()(agent) });
}

/** Ends the lap and, if it borrowed a tile for an agent that isn't on the wall, puts the wall back. */
function endLap(lap = shared(LAP_KEY)) {
  if (!lap) return;
  setShared(LAP_KEY, null);
  if (lap.borrowed && !lap.hadVisit && shared(STATE_KEY)?.visitReturnTo) returnFromVisit();
}

const hubCan = (capability) => hubOffers(shared(HUB_READY_KEY), capability);

// The helper reads one request at a time, so a second one could replace the first before it's seen.
function hubBusy() {
  const req = shared(HUB_REQ_KEY);
  const waitMs = Math.max(HUB_WAIT_MS, Number(req?.waitMs) || 0);
  if (!req?.id || Date.now() - Number(req.at) > waitMs) return false;
  return ![HUB_RES_KEY, HUB_PEEK_KEY, HUB_DRAFT_KEY].some((k) => shared(k)?.id === req.id);
}

function hubSend(payload, { waitMs = HUB_WAIT_MS } = {}) {
  if (hubBusy()) {
    notify({ title: "Space Wall", body: "Still sending the last one. Try again in a moment.", level: "info" });
    return "";
  }
  const id = `w-${Date.now()}`;
  const budget = Math.max(HUB_WAIT_MS, Number(waitMs) || HUB_WAIT_MS);
  setShared(HUB_REQ_KEY, { ...payload, id, at: Date.now(), waitMs: budget });
  return id;
}

function needHub(capability, what) {
  if (hubCan(capability)) return true;
  notify({ title: "Space Wall", body: `${what} needs the optional user-hub helper, which isn't running. See examples/user-hub.`, level: "info" });
  return false;
}

/** Keeps the helper's report with the message it belongs to. Runs in the always-mounted nav view. */
function collectAsk() {
  const ask = shared(ASK_KEY);
  if (!ask || ask.results) return;
  const res = shared(HUB_RES_KEY);
  if (res?.id === ask.id) {
    if (Array.isArray(res.results)) {
      setShared(ASK_KEY, { ...ask, results: res.results, error: "" });
    } else {
      const detail = String(res.detail || "The message could not be sent.");
      if (ask.error !== detail) setShared(ASK_KEY, { ...ask, error: detail });
    }
    return;
  }
  if (ask.error) return;
  const waitMs = Math.max(HUB_WAIT_MS, Number(ask.waitMs) || 0);
  if (Date.now() - ask.sentAt > waitMs) {
    setShared(ASK_KEY, { ...ask, error: "No report from the helper. Some agents may have the message: look before sending it again." });
  }
}

function sendAsk(text, addresses) {
  const ag = agents();
  const plan = planAsk(ag, addresses);
  if (!text || !plan.targets.length) return false;
  const nameOf = agentNamer();
  const chosen = ag.filter((a) => plan.targets.includes(a.address));
  const waitMs = broadcastWaitMs(chosen);
  const id = hubSend(
    {
      type: "broadcast",
      template: text,
      targets: chosen.map((a) => ({ address: a.address, name: nameOf(a), space: a.space_name || "" })),
    },
    { waitMs },
  );
  if (!id) return false;
  setShared(ASK_KEY, { id, text, sentAt: Date.now(), waitMs, count: chosen.length, since: Object.fromEntries(chosen.map((a) => [a.address, Number(a.since) || 0])), results: null, error: "" });
  return true;
}

/** Opens one of this mod's popups at a window position, kept inside the window. */
function openWallPopup(popupProps, { width, height, at = null, above = false, fallbackX = null }) {
  closeActiveWallPopup();
  const z = zoomOf();
  const size = shared(SIZE_KEY) ?? {};
  const winW = Number(size.width) || 1280;
  const winH = Number(size.height) || 800;
  const w = width * z;
  const h = height * z;
  const hasWindowY = at?.y != null && (!above || at.y > winH * 0.45);
  const wantX =
    at?.x != null
      ? at.x - (above ? 0 : w / 2)
      : fallbackX != null
        ? fallbackX * z
        : (winW - w) / 2;
  const wantY = above
    ? hasWindowY
      ? at.y - h - 8
      : winH - h - 42 * z
    : at?.y != null
      ? at.y + 14
      : 46 * z;
  const x = Math.round(Math.max(12, Math.min(winW - w - 12, wantX)));
  const y = Math.round(Math.max(40 * z, Math.min(winH - h - 12, wantY)));
  const id = openOverlay({ mod: WALL_ID, kind: "popup", width, at: { x, y }, props: popupProps });
  if (id) setShared(ACTIVE_POPUP_KEY, id);
  return id;
}

function openAskPopup(at = null, { spaceIds = null, spaceName = "" } = {}) {
  if (!needHub("broadcast", "Broadcast")) return;
  const scoped = Array.isArray(spaceIds) && spaceIds.length ? spaceIds.filter(Boolean) : null;
  openWallPopup({ askPopup: true, spaceIds: scoped, spaceName: String(spaceName || "") }, { width: 440, height: 470, at });
}

function openAttentionMenu(at = null) {
  const q = attentionNow();
  const b = q.filter((x) => x.blocked).length;
  const f = q.length - b;
  const secH = (b ? 26 : 0) + (f ? (b ? 34 : 26) : 0);
  const estH = Math.min(440, Math.max(120, 78 + secH + q.length * 32));
  openWallPopup({ attentionMenu: true }, { width: 320, height: estH, at });
}

function openBatonPopup(terminal, name) {
  if (!needHub("relay", "Passing work on")) return;
  openWallPopup({ batonPopup: true, terminal, name }, { width: 460, height: 460 });
}

function openGoalPopup(terminal, name, at = null) {
  openWallPopup({ goalPopup: true, terminal, name }, { width: 340, height: 110, at });
}

function focusedAgentEntry() {
  const term = focused()?.terminal;
  if (!term) return null;
  const a = agents().find((x) => x.address === term);
  return { terminal: term, name: a ? agentNamer()(a) : term };
}

function saveGoal(terminal, text) {
  const goals = shared(GOALS_KEY) ?? {};
  // Terminals on a machine that is offline right now aren't listed: keep their goals.
  const live = [...panes().map((p) => p.terminal), ...Object.keys(goals).filter((k) => k.includes("/"))].filter(Boolean);
  setShared(GOALS_KEY, setGoalIn(goals, terminal, text, [...live, terminal]));
  const saved = shared(STATE_KEY);
  if (saved?.slots?.length) applyWallSlots(saved.slots, { focusTerminal: focused()?.terminal ?? null, preserveWeights: true });
}

const popupButton = (t, id, label, onClick, { primary = false, off = false } = {}) =>
  h_flex()
    .id(id)
    .h(26)
    .px(10)
    .rounded(6)
    .items_center()
    .flex_none()
    .text_size(12)
    .font_medium()
    .when(off, (el) => el.bg(t.raised).text_color(t.dim))
    .when(!off, (el) =>
      el
        .cursor_pointer()
        .bg(primary ? withAlpha(t.accent, "26") : t.raised)
        .text_color(primary ? t.accent : t.foreground)
        .hover((s) => s.bg(primary ? withAlpha(t.accent, "3c") : t.hover))
        .on_click((e, cx) => attempt(() => onClick(e, cx))),
    )
    .on_mouse_down("left", stop)
    .child(label);

const popupShell = (view, p, t, id) =>
  v_flex()
    .id(id)
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key !== "escape") return;
        keyCx.stop_propagation();
        dismissPopup(p.overlay);
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(10)
    .p(12)
    .gap(8);

const popupTitle = (t, p, title, id) =>
  h_flex()
    .items_center()
    .justify_between()
    .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(title))
    .child(
      h_flex()
        .id(id)
        .size(22)
        .rounded(6)
        .items_center()
        .justify_center()
        .flex_none()
        .cursor_pointer()
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click(() => dismissPopup(p.overlay))
        .child(wallIcon("close", 12)),
    );

function initAskPopup(view, p, cx) {
  const scopeIds = Array.isArray(p?.spaceIds) && p.spaceIds.length ? new Set(p.spaceIds) : null;
  view.askScopeIds = scopeIds;
  view.askScopeOnly = Boolean(scopeIds);
  view.askScopeName = String(p?.spaceName || "");
  view.askForceCompose = Boolean(scopeIds);
  view.askPicked = scopeIds
    ? new Set(agents().filter((a) => scopeIds.has(a.space) && a.status !== "blocked").map((a) => a.address))
    : new Set();
  view.askInput = TextareaState.new({ placeholder: "What should they all do? {name} and {space} fill in for each one.", rows: 3 });
  view.askInput.on("change", (_e, eventCx) => eventCx.notify());
  view.askInput.on("submit", () => attempt(() => view._sendAsk?.()));
  view.handle = cx.focus_handle();
  if (!shared(ASK_KEY) || view.askForceCompose) view.askInput.focus();
  else view.handle.focus();
  cx.timer.every(500, (tickCx) => tickCx.notify());
}

function renderAskPopup(view, p) {
  const t = theme();
  const ag = agents();
  const nameOf = agentNamer();
  const ask = view.askForceCompose ? null : shared(ASK_KEY);
  const byAddr = new Map(ag.map((a) => [a.address, a]));

  if (ask) {
    const prog = askProgress(ask, ag);
    const look = {
      sent: ["delivered", t.muted],
      working: ["working…", t.working],
      answered: ["answered", t.done],
      blocked: ["needs you", t.blocked],
      waiting: ["waiting for a draft", t.muted],
      skipped: ["not sent", t.muted],
      failed: ["not sent", t.blocked],
      gone: ["closed", t.dim],
    };
    const reached = prog.rows.filter((r) => byAddr.has(r.address) && !["skipped", "failed", "waiting"].includes(r.state));
    const order = { blocked: 0, answered: 1, sent: 2, working: 3 };
    const stops = [...reached].sort((a, b) => order[a.state] - order[b.state]).map((r) => r.address);
    const head = ask.error
      ? "Something went wrong"
      : !ask.results
        ? `Sending to ${ask.count}…`
        : prog.delivered && prog.answered === prog.delivered
          ? `All ${prog.delivered} answered`
          : `${prog.answered} of ${prog.delivered} answered`;
    return popupShell(view, p, t, "space-wall-ask")
      .child(popupTitle(t, p, head, "wall-ask-close"))
      .child(div().flex_none().max_h(60).overflow_hidden().px(8).py(6).rounded(6).bg(t.raised).text_size(12).text_color(t.muted).child(ask.text.length > 220 ? `${ask.text.slice(0, 219)}…` : ask.text))
      .when(Boolean(ask.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(ask.error)))
      .child(
        v_flex()
          .id("wall-ask-results")
          .max_h(260)
          .gap(2)
          .overflow_y_scrollbar()
          .children(
            prog.rows.map((r, i) => {
              const a = byAddr.get(r.address);
              const [word, color] = look[r.state];
              return h_flex()
                .id(`wall-ask-r-${i}`)
                .h(28)
                .px(8)
                .gap(8)
                .flex_none()
                .rounded(6)
                .items_center()
                .when(Boolean(a), (el) =>
                  el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => {
                    dismissPopup(p.overlay);
                    attempt(() => jumpToAgent(a));
                  }),
                )
                .when(Boolean(r.detail), (el) => el.tooltip(r.detail))
                .child(div().size(7).rounded(4).flex_none().bg(color))
                .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(r.name))
                .child(div().flex_none().text_size(11).text_color(color).child(word));
            }),
          ),
      )
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(
            popupButton(t, "wall-ask-lap", "Step through answers", () => {
              dismissPopup(p.overlay);
              lapNext(freshLap({ kind: "answers", only: stops }));
            }, { primary: true, off: !stops.length }),
          )
          .when(reached.length === 2, (el) =>
            el.child(
              popupButton(t, "wall-ask-compare", "Side by side", () => {
                const [a, b] = reached.map((r) => byAddr.get(r.address));
                dismissPopup(p.overlay);
                compareAgentsOnWall({ terminal: a.address, spaceId: a.space, name: nameOf(a) }, { terminal: b.address, spaceId: b.space, name: nameOf(b) });
              }),
            ),
          )
          .child(div().flex_1())
          .child(
            popupButton(t, "wall-ask-new", "New message", (_e, clickCx) => {
              setShared(ASK_KEY, null);
              view.askInput.focus();
              clickCx.notify();
            }, { off: !ask.results && !ask.error }),
          ),
      );
  }

  const slots = shared(STATE_KEY)?.slots ?? [];
  const onWall = new Set(slots.map((s) => s.terminal));
  const hasScope = Boolean(view.askScopeIds?.size);
  const scopeOnly = hasScope && Boolean(view.askScopeOnly);
  const visibleAg = scopeOnly ? ag.filter((a) => view.askScopeIds.has(a.space)) : ag;
  const plan = planAsk(visibleAg, view.askPicked);
  const text = readInputDraft(view.askInput).trim();
  const ready = Boolean(text) && plan.targets.length > 0 && !hubBusy();
  const largeSend = plan.targets.length > ASK_WARN_COUNT;
  const pick = (list) => (_e, clickCx) => {
    view.askPicked = new Set(list.map((a) => a.address));
    clickCx.notify();
  };
  const freeAll = ag.filter((a) => a.status !== "blocked");
  const free = visibleAg.filter((a) => a.status !== "blocked");
  view._sendAsk = () => {
    // Read again at the moment of sending: someone may have got stuck since this was drawn.
    if (sendAsk(readInputDraft(view.askInput).trim(), plan.targets)) {
      view.askForceCompose = false;
      view.askInput.set_value("");
      view.handle.focus();
    }
  };
  const quick = (id, label, list, opts = {}) => popupButton(t, id, `${label} ${list.length}`, pick(list), { off: !list.length, ...opts });
  const titleText = scopeOnly && view.askScopeName ? `Broadcast · ${view.askScopeName}` : "Broadcast";

  return popupShell(view, p, t, "space-wall-ask")
    .child(popupTitle(t, p, titleText, "wall-ask-close"))
    .child(
      h_flex()
        .gap(4)
        .flex_wrap()
        .when(hasScope, (el) =>
          el
            .child(
              popupButton(
                t,
                "wall-ask-scope-space",
                `${view.askScopeName || "This space"} ${ag.filter((a) => view.askScopeIds.has(a.space) && a.status !== "blocked").length}`,
                (_e, clickCx) => {
                  view.askScopeOnly = true;
                  view.askPicked = new Set(ag.filter((a) => view.askScopeIds.has(a.space) && a.status !== "blocked").map((a) => a.address));
                  clickCx.notify();
                },
                { primary: scopeOnly },
              ),
            )
            .child(
              popupButton(
                t,
                "wall-ask-scope-all",
                `All spaces ${freeAll.length}`,
                (_e, clickCx) => {
                  view.askScopeOnly = false;
                  clickCx.notify();
                },
                { primary: !scopeOnly },
              ),
            ),
        )
        .when(!scopeOnly, (el) => el.child(quick("wall-ask-wall", "On the wall", free.filter((a) => onWall.has(a.address)))))
        .child(quick("wall-ask-idle", "Not busy", free.filter((a) => a.status !== "working")))
        .when(!scopeOnly, (el) => el.child(quick("wall-ask-all", "Everyone", free)))
        .child(popupButton(t, "wall-ask-none", "None", pick([]), { off: !view.askPicked.size })),
    )
    .child(
      v_flex()
        .id("wall-ask-list")
        .max_h(220)
        .gap(1)
        .overflow_y_scrollbar()
        .children(
          visibleAg.map((a, i) => {
            const stuck = a.status === "blocked";
            const on = view.askPicked.has(a.address) && !stuck;
            return h_flex()
              .id(`wall-ask-a-${i}`)
              .h(26)
              .px(8)
              .gap(8)
              .flex_none()
              .rounded(6)
              .items_center()
              .when(on, (el) => el.bg(withAlpha(t.accent, "16")))
              .when(!stuck, (el) =>
                el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, clickCx) => {
                  const next = new Set(view.askPicked);
                  if (!next.delete(a.address)) next.add(a.address);
                  view.askPicked = next;
                  clickCx.notify();
                }),
              )
              .child(
                h_flex()
                  .size(14)
                  .rounded(4)
                  .border(1)
                  .items_center()
                  .justify_center()
                  .flex_none()
                  .border_color(on ? t.accent : t.border)
                  .when(on, (el) => el.bg(t.accent))
                  .when(on, (el) => el.child(div().text_size(10).font_bold().text_color(contrastTextOn(t.accent)).child("✓"))),
              )
              .child(div().min_w(0).truncate().text_size(12).text_color(stuck ? t.dim : t.foreground).child(nameOf(a)))
              .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child([a.space_name, machineLabel(spaces().find((s) => s.id === a.space)?.machine || (a.address.includes("/") ? a.address.split("/")[0] : null))].filter(Boolean).join(" · ")))
              .child(div().flex_none().text_size(11).text_color(stuck ? t.blocked : a.status === "working" ? t.working : t.dim).child(stuck ? "waiting for your answer" : a.status === "working" ? "working" : "ready"));
          }),
        ),
    )
    .child(
      div()
        .w_full()
        .h(74)
        .px(6)
        .py(4)
        .rounded(6)
        .bg(t.raised)
        .border(1)
        .border_color(t.border)
        .child(Textarea.new(view.askInput).size_full().text_size(12).text_color(t.foreground)),
    )
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .gap(8)
        .child(
          div()
            .min_w(0)
            .truncate()
            .text_size(11)
            .text_color(largeSend ? t.working : t.dim)
            .child(
              plan.held.length
                ? `${plan.held.length} left out: ${plan.held[0].reason}`
                : largeSend
                  ? `Large broadcast — will send to ${plan.targets.length} agents.`
                  : "Goes to the ticked agents only. Unfinished drafts are safe.",
            ),
        )
        .child(popupButton(t, "wall-ask-send", plan.targets.length ? `Send to ${plan.targets.length}` : "Send", () => view._sendAsk(), { primary: true, off: !ready })),
    );
}

function initBatonPopup(view, p, cx) {
  const agent = agents().find((a) => a.address === p.terminal);
  const entry = outlineOf(shared(OUTLINE_KEY), p.terminal);
  // An outline from before the agent's last change would hand over old news.
  const fresh = entry && Number(entry.fetchedAt) >= Number(agent?.since || 0) - 5000 ? batonText(entry) : "";
  view.batonAuto = fresh;
  view.batonInput = TextareaState.new({ placeholder: "What should the next agent know?", value: fresh, rows: 9 });
  view.batonInput.on("change", (_e, eventCx) => eventCx.notify());
  view.batonTo = "";
  view.batonSent = "";
  view.batonResult = null;
  view.batonReq = fresh ? "" : hubSend({ type: "relay_read", address: p.terminal, fromName: p.name, lines: 24 });
  view.handle = cx.focus_handle();
  view.batonInput.focus();
  cx.timer.every(250, (tickCx) => {
    if (view.batonReq) {
      const draft = shared(HUB_DRAFT_KEY)?.id === view.batonReq ? shared(HUB_DRAFT_KEY) : null;
      const failed = shared(HUB_RES_KEY)?.id === view.batonReq;
      if (!draft && !failed) return;
      view.batonReq = "";
      const text = batonText(null, draft?.text);
      // Anything typed meanwhile wins over what was read from the screen.
      if (text && !readInputDraft(view.batonInput).trim()) view.batonInput.set_value(text);
      tickCx.notify();
    }
    if (view.batonSent && !view.batonResult) {
      const res = shared(HUB_RES_KEY);
      if (res?.id === view.batonSent) view.batonResult = res;
      else if (!hubBusy()) view.batonResult = { ok: false, detail: "No report from the helper. Look at the other agent before sending again." };
      if (view.batonResult) tickCx.notify();
    }
  });
}

function renderBatonPopup(view, p) {
  const t = theme();
  const ag = agents();
  const nameOf = agentNamer();
  const others = ag.filter((a) => a.address !== p.terminal);
  const to = others.find((a) => a.address === view.batonTo && a.status !== "blocked") ?? null;
  const text = readInputDraft(view.batonInput).trim();
  const sending = Boolean(view.batonSent) && !view.batonResult;
  const sentOk = Boolean(view.batonResult?.ok);

  return popupShell(view, p, t, "space-wall-baton")
    .child(popupTitle(t, p, `Pass on from ${p.name}`, "wall-baton-close"))
    .child(
      div()
        .w_full()
        .h(180)
        .px(6)
        .py(4)
        .rounded(6)
        .bg(t.raised)
        .border(1)
        .border_color(t.border)
        .child(Textarea.new(view.batonInput).size_full().text_size(12).text_color(t.foreground)),
    )
    .child(div().text_size(11).text_color(t.dim).child(view.batonReq ? "Reading the end of the terminal…" : "Edit freely. Nothing is sent until you press the button."))
    .child(
      h_flex()
        .id("wall-baton-targets")
        .flex_wrap()
        .gap(4)
        .max_h(118)
        .overflow_y_scrollbar()
        .children(
          others.map((a, i) => {
            const stuck = a.status === "blocked";
            const on = to?.address === a.address;
            return h_flex()
              .id(`wall-baton-to-${i}`)
              .h(24)
              .px(8)
              .gap(5)
              .rounded(6)
              .items_center()
              .flex_none()
              .text_size(12)
              .border(1)
              .border_color(on ? t.accent : t.border)
              .bg(on ? withAlpha(t.accent, "20") : t.raised)
              .text_color(stuck ? t.dim : on ? t.accent : t.foreground)
              .tooltip(stuck ? `${nameOf(a)} is waiting for your answer first` : `${a.space_name} · ${a.status}`)
              .when(!stuck, (el) =>
                el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, clickCx) => {
                  view.batonTo = a.address;
                  clickCx.notify();
                }),
              )
              .child(div().size(6).rounded(3).bg(stuck ? t.blocked : a.status === "working" ? t.working : t.dim))
              .child(nameOf(a));
          }),
        ),
    )
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .gap(8)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .text_size(11)
            .text_color(view.batonResult && !sentOk ? t.blocked : t.dim)
            .child(sentOk ? `Passed to ${view.batonToName}.` : view.batonResult ? String(view.batonResult.detail || "Not sent.") : to ? `Arrives marked "From ${p.name}".` : "Pick who gets it."),
        )
        .child(
          sentOk
            ? popupButton(t, "wall-baton-go", `Go to ${view.batonToName}`, () => {
                const a = agents().find((x) => x.address === view.batonTo);
                dismissPopup(p.overlay);
                if (a) jumpToAgent(a);
              }, { primary: true })
            : popupButton(t, "wall-baton-send", sending ? "Sending…" : to ? `Pass to ${nameOf(to)}` : "Pass on", (_e, clickCx) => {
                view.batonResult = null;
                view.batonToName = nameOf(to);
                view.batonSent = hubSend({ type: "relay_send", toAddress: to.address, fromName: p.name, message: readInputDraft(view.batonInput).trim() });
                clickCx.notify();
              }, { primary: true, off: !to || !text || sending || Boolean(view.batonReq) }),
        ),
    );
}

function initGoalPopup(view, p, cx) {
  view.goalInput = InputState.new({ placeholder: "What is this one for?", value: goalOf(shared(GOALS_KEY), p.terminal) });
  const save = () => {
    const text = readInputDraft(view.goalInput);
    dismissPopup(p.overlay);
    saveGoal(p.terminal, text);
  };
  view._saveGoal = save;
  view.goalInput.on("submit", () => attempt(save));
  view.handle = cx.focus_handle();
  view.goalInput.focus();
  cx.timer.after(150, () => view.goalInput.focus());
}

function renderGoalPopup(view, p) {
  const t = theme();
  return popupShell(view, p, t, "space-wall-goal")
    .child(popupTitle(t, p, `Goal for ${p.name}`, "wall-goal-close"))
    .child(
      h_flex()
        .gap(6)
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .h(26)
            .px(8)
            .rounded(6)
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .items_center()
            .child(Input.new(view.goalInput).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground)),
        )
        .child(popupButton(t, "wall-goal-save", "Save", () => view._saveGoal(), { primary: true })),
    )
    .child(div().text_size(11).text_color(t.dim).child("Shows under the tile's title. Save it empty to remove it."));
}

function lapStepperShown(lap, ag, queue = attentionNow(ag)) {
  if (!lap?.at) return false;
  if (lap.kind === "answers") return true;
  return lap.kind === "blocked" && (queue.some((q) => q.blocked && q.address === lap.at) || lapLeft(lap, queue, ag.map((a) => a.address)) > 0);
}

// The one attention chip in the top bar: a dropdown pill at rest, a compact stepper during an explicit lap.
function renderAttentionChip(t, ag, { roomy = true, ultraTight = false, r = 6, rInner = 4 } = {}) {
  const queue = attentionNow(ag);
  const lap = shared(LAP_KEY);
  const btn = (id, label, tip, onClick, color) =>
    h_flex()
      .id(id)
      .h(18)
      .px(6)
      .rounded(rInner)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(11)
      .font_semibold()
      .text_color(color)
      .hover((s) => s.bg(withAlpha(color, "2a")))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .child(label);

  // Only show the stepper during an explicit broadcast-answers lap, or a blocked-only lap that still has blocked work.
  if (lap?.at) {
    const cur = ag.find((a) => a.address === lap.at);
    const still = queue.find((q) => q.address === lap.at);
    const left = lapLeft(lap, queue, ag.map((a) => a.address));
    const showStepper = lapStepperShown(lap, ag, queue);
    if (showStepper) {
      const color = still?.blocked ? t.blocked : t.accent;
      const name = cur ? agentNamer()(cur) : "Closed";
      const word = !cur ? "" : still?.blocked ? "needs you" : cur.status === "working" ? "working" : "ready";
      return h_flex()
        .h(24)
        .pl(8)
        .pr(2)
        .gap(5)
        .rounded(r)
        .bg(withAlpha(color, "1c"))
        .items_center()
        .flex_none()
        .child(div().size(6).rounded(3).flex_none().bg(color))
        .child(div().max_w(130).truncate().text_size(12).font_semibold().text_color(t.foreground).child(name))
        .when(roomy && Boolean(word), (el) => el.child(div().text_size(11).text_color(t.muted).child(word)))
        .child(btn("wall-lap-next", left ? `Next (${left})` : "Finish", left ? `${left} more after this one. Moves on only when you click.` : "That was the last one", () => (left ? lapNext() : endLap()), t.accent))
        .child(btn("wall-lap-stop", wallIcon("close", 10), "Stop here", () => endLap(), t.muted));
    }
  }

  if (!queue.length) return null;
  const need = queue.filter((q) => q.blocked).length;
  const done = queue.length - need;
  const color = need ? t.blocked : t.done;
  const label = need
    ? ultraTight
      ? String(need)
      : `${need} ${need === 1 ? "needs" : "need"} you`
    : roomy
      ? `${done} finished`
      : String(done);
  const tip = [need ? `${need} waiting for your answer` : "", done ? `${done} finished` : ""].filter(Boolean).join(" · ");
  return h_flex()
    .id("wall-attention")
    .h(24)
    .px(8)
    .gap(5)
    .rounded(r)
    .items_center()
    .flex_none()
    .cursor_pointer()
    .bg(need ? withAlpha(color, "20") : "#00000000")
    .hover((s) => s.bg(need ? withAlpha(color, "34") : t.hover))
    .tooltip(`${tip}\nClick to view list & jump`)
    .on_mouse_down("left", stop)
    .on_click((e) => attempt(() => openAttentionMenu(e?.position ?? null)))
    .child(div().size(6).rounded(3).bg(color))
    .child(
      div()
        .text_size(11)
        .when(need > 0, (el) => el.font_semibold().text_color(color))
        .when(need === 0, (el) => el.text_color(t.muted))
        .child(label),
    )
    .child(div().text_size(11).text_color(need ? withAlpha(color, "bb") : t.dim).child("▾"));
}

// ── Constellation: the whole crew as a night sky ─────────────────────────────────

const SKY = { bg: "#0b0f1a", text: "#dfe6f5", dim: "#7f8aa6", idle: "#66728f", working: "#8fd3ff", blocked: "#ffb454", done: "#8ee6a8" };
let skyKeysBound = false;

function openSky() {
  if (!findNode(layout(), WALL_ID)) toggle("spaces");
  closeActiveWallPopup();
  closeDockLayer();
  const id = openOverlay({ mod: WALL_ID, kind: "dialog", modal: true, frame: "none", width: 1, height: 1, props: { sky: true } });
  if (id) setShared(DOCK_KEY, id);
}

function initSky(view, p, cx) {
  if (!skyKeysBound) {
    skyKeysBound = true;
    try {
      cx.bind_keys([
        { keystroke: "tab", action: "space-wall-sky:next", context: "SpaceWallSky" },
        { keystroke: "shift-tab", action: "space-wall-sky:prev", context: "SpaceWallSky" },
      ]);
    } catch {}
  }
  view.returnTo = focused()?.terminal ?? null;
  view.handle = cx.focus_handle();
  view.handle.focus();
  // Focus again after first paint so Tab / Enter / Esc work immediately on open
  cx.timer.after(30, () => {
    if (!view.closed) view.handle?.focus();
  });
  cx.timer.after(150, () => {
    if (!view.closed) view.handle?.focus();
  });
  view.pick = "";
  cx.timer.every(125, (tickCx) => {
    if (window()?.visible !== false && !view.closed) tickCx.notify();
  });
}

function renderSky(view, p) {
  const ag = agents();
  const nameOf = agentNamer();
  const queue = attentionNow(ag);
  const attention = new Set(queue.map((q) => q.address));
  const now = Date.now();
  const calm = getPrefs().stageMotion !== "auto"; // "Still" and "Off" stop this too
  const wave = (address, ms) => (calm ? 1 : 0.5 + 0.5 * Math.sin(((now % (ms * 1000)) / ms) * Math.PI * 2 + (String(address).charCodeAt(1) || 0)));
  const w = view.w || (Number(shared(SIZE_KEY)?.width) || 1280) / zoomOf();
  const h = view.h || (Number(shared(SIZE_KEY)?.height) || 800) / zoomOf();
  const groups = spaces().map((s) => ({ key: s.id, name: s.name, stars: ag.filter((a) => a.space === s.id) }));
  const top = 54;
  const clusters = layoutConstellation(groups, w, h - top - 20).map((c) => ({ ...c, y: c.y + top, stars: c.stars.map((s) => ({ ...s, y: s.y + top })) }));
  const need = queue.filter((q) => q.blocked).length;

  const go = (address) => {
    const a = agents().find((x) => x.address === address);
    if (!a) return;
    view.returnTo = null;
    closeLayerView(view, p);
    jumpToAgent(a);
  };

  const dust = Array.from({ length: 48 }, (_, i) => {
    const x = (Math.imul(i + 3, 2654435761) >>> 0) / 4294967296;
    const y = (Math.imul(i + 11, 1597334677) >>> 0) / 4294967296;
    return div().absolute().left(Math.round(x * w)).top(Math.round(y * h)).size(i % 7 ? 1 : 2).rounded(1).bg("#ffffff").opacity(0.08 + (i % 5) * 0.05);
  });

  const lines = clusters.filter((c) => c.stars.length > 1).map((c) => {
    const path = PathBuilder.stroke(1);
    c.stars.forEach((s, i) => (i ? path.line_to(s.x, s.y) : path.move_to(s.x, s.y)));
    return globalThis.window.paint_path(path.build(), "#8fa3d030").absolute().top(0).left(0).size_full();
  });

  // A finished agent that was settled or snoozed looks idle: a dim star and no name
  const stateOf = (a) => (a.status === "done" && !attention.has(a.address) ? "idle" : ["working", "blocked", "done"].includes(a.status) ? a.status : "idle");
  const stars = clusters.flatMap((c) =>
    c.stars.map((a) => {
      const state = stateOf(a);
      const size = { idle: 6, working: 9, done: 10, blocked: 12 }[state];
      const glow = state === "blocked" ? 0.35 + 0.65 * wave(a.address, 1400) : state === "working" ? 0.62 + 0.38 * wave(a.address, 2600) : state === "done" ? 0.95 : 0.6;
      const halo = state === "blocked" ? 40 : state === "idle" ? 0 : 24;
      const picked = view.pick === a.address;
      const box = 44;
      return div()
        .id(`sky-${a.address}`)
        .absolute()
        .left(Math.round(a.x - box / 2))
        .top(Math.round(a.y - box / 2))
        .size(box)
        .cursor_pointer()
        .tooltip(`${nameOf(a)} · ${c.name} · ${state === "blocked" ? "needs you" : state}${a.since ? ` for ${formatElapsed(a.since, now)}` : ""}`)
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => go(a.address)))
        .when(halo > 0, (el) =>
          el.child(div().absolute().left((box - halo) / 2).top((box - halo) / 2).size(halo).rounded(halo / 2).bg(SKY[state]).opacity((state === "blocked" ? 0.3 : 0.16) * glow)),
        )
        .when(picked, (el) => el.child(div().absolute().left(6).top(6).size(32).rounded(16).border(1).border_color(SKY.text)))
        .child(div().absolute().left((box - size) / 2).top((box - size) / 2).size(size).rounded(size / 2).bg(SKY[state]).opacity(state === "blocked" ? 0.6 + 0.4 * glow : glow));
    }),
  );

  const names = clusters.flatMap((c) =>
    c.stars
      .filter((a) => stateOf(a) !== "idle" || view.pick === a.address)
      .map((a) =>
        div()
          .absolute()
          .left(Math.round(a.x + (a.status === "blocked" ? 25 : 13)))
          .top(Math.round(a.y - 8))
          .text_size(11)
          .text_color(a.status === "blocked" ? SKY.blocked : SKY.dim)
          .when(a.status === "blocked", (el) => el.font_semibold())
          .child(nameOf(a).slice(0, 18)),
      ),
  );

  const titles = clusters.map((c) =>
    h_flex()
      .absolute()
      .left(Math.round(c.x - 100))
      .top(Math.round(c.y + c.ry + 16))
      .w(200)
      .justify_center()
      .child(div().truncate().text_size(12).font_medium().text_color(SKY.text).opacity(0.72).child(c.name)),
  );

  const stepPick = (dir, stepCx) => {
    const list = (queue.length ? queue : ag).map((q) => q.address);
    if (!list.length) {
      view.pick = "";
    } else {
      const idx = list.indexOf(view.pick);
      view.pick = idx < 0 ? list[dir > 0 ? 0 : list.length - 1] : list[(idx + dir + list.length) % list.length];
    }
    stepCx.notify();
  };

  return div()
    .id("wall-sky")
    .size_full()
    .relative()
    .overflow_hidden()
    .bg(SKY.bg)
    .key_context("SpaceWallSky")
    .track_focus(view.handle)
    .on_mouse_down("left", (_e, downCx) => {
      downCx.stop_propagation();
      view.handle?.focus();
    })
    .on_size_change((size, sizeCx) => {
      const nw = Math.round(size.width / zoomOf());
      const nh = Math.round(size.height / zoomOf());
      if (view.w === nw && view.h === nh) return;
      view.w = nw;
      view.h = nh;
      sizeCx?.notify?.();
    })
    .on_action("space-wall-sky:next", (_e, actCx) => stepPick(1, actCx))
    .on_action("space-wall-sky:prev", (_e, actCx) => stepPick(-1, actCx))
    .on_key_down((e, keyCx) => {
      keyCx.stop_propagation();
      if (e.key === "escape") return closeLayerView(view, p);
      if (e.key === "enter" && view.pick) return attempt(() => go(view.pick));
      if (e.key === "tab" || e.key === "right" || e.key === "down") return stepPick(e.modifiers?.shift ? -1 : 1, keyCx);
      if (e.key === "left" || e.key === "up") return stepPick(-1, keyCx);
    })
    .children(dust)
    .children(lines)
    .children(titles)
    .children(stars)
    .children(names)
    .child(
      h_flex()
        .absolute()
        .left(20)
        .top(16)
        .gap(12)
        .items_center()
        .child(div().text_size(15).font_semibold().text_color(need ? SKY.blocked : SKY.text).child(need ? `${need} ${need === 1 ? "needs" : "need"} you` : "All calm"))
        .child(div().text_size(12).text_color(SKY.dim).child(`${ag.filter((a) => a.status === "working").length} working · ${ag.length} in all`)),
    )
    .child(
      h_flex()
        .id("wall-sky-close")
        .absolute()
        .right(16)
        .top(12)
        .h(26)
        .px(10)
        .rounded(6)
        .items_center()
        .cursor_pointer()
        .text_size(12)
        .text_color(SKY.dim)
        .hover((s) => s.bg("#ffffff14").text_color(SKY.text))
        .on_mouse_down("left", stop)
        .on_click(() => closeLayerView(view, p))
        .child("Back to the wall · Esc"),
    );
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

function renderTopBar(view = null) {
  const t = theme();
  const w = window();
  const mac = w?.platform === "macos";
  const windows = w?.platform === "windows";
  const prefs = getPrefs();
  const saved = shared(STATE_KEY);
  const visitBanner = saved?.visitReturnTo ? (saved.visitBanner || "Visiting") : "";
  const constellation = String(shared(CONSTELLATION_KEY) ?? "").trim();
  const mayorProf = getMayorProfile();
  const mayorAvatarEl = renderMayorAvatar(mayorProf, 16);
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const curTerm = focused()?.terminal ?? null;
  const slots = saved?.slots ?? [];

  syncAgentOrder(slots, ag);

  const groups = groupSpacesForWall(sp, { mergeByName: prefs.merge });
  const offWallCount = groups.filter(
    (g) => !slots.some((s) => slotKeyOf(s) === g.key || g.spaceIds.some((id) => slotOwnsSpace(s, id))) && terminalsForGroup(g.spaces, ps, ag).length > 0,
  ).length;

  const blocked = ag.filter((a) => a.status === "blocked");
  const working = ag.filter((a) => a.status === "working");
  const workingCount = working.length;
  const nextWorking = cycleAttention(working, curTerm);
  const lap = shared(LAP_KEY);
  const mission = isMission();
  const r = mission ? 2 : 6;
  const rInner = mission ? 2 : 4;
  // What gives way first when the window is narrow: counts, then words. The buttons always stay.
  const barW = (Number(shared(SIZE_KEY)?.width) || Number(w?.width) || 1280) / zoomOf();
  const roomy = barW >= 1120;
  const tight = barW < 960;
  const ultraTight = barW < 700;
  const attentionChip = renderAttentionChip(t, ag, { roomy, ultraTight, r, rInner });
  const ask = shared(ASK_KEY);
  const asked = ask?.results ? askProgress(ask, ag) : null;
  const sidePanel = sidePanelState();
  const viewerOpen = sidePanel.open && sidePanel.active === "viewer";
  const recallKey = recallBinding()?.keys;
  const isMaximized = Boolean(saved?.maximizedKey);
  const isCustom = Boolean(saved?.customTree);
  const layoutLabel = isCustom
    ? "Custom"
    : prefs.density === "2x2"
      ? "2×2"
      : prefs.density === "3x2"
        ? "3×2"
        : prefs.density === "focus"
          ? "Focus"
          : "Auto";

  const barSep = (mx = 4) => div().w(1).h(14).mx(mx).flex_none().bg(t.border);

  const ghostBtn = (id, children, onClick, { tip = "", active = false, px = 7 } = {}) =>
    h_flex()
      .id(id)
      .h(24)
      .px(px)
      .gap(5)
      .rounded(r)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(12)
      .when(active, (el) => el.bg(t.selected).text_color(t.foreground).font_medium())
      .when(!active, (el) => el.bg("#00000000").text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", stop)
      .on_click((e) => attempt(() => onClick(e)))
      .children(Array.isArray(children) ? children : [children]);

  const winIcon = (name) => svg(`mods/tabs/win-${name}.svg`).size(windows ? 15 : 13);
  const winBtn = (id, icon, tip, action) =>
    h_flex()
      .id(id)
      .size(windows ? 28 : 22)
      .rounded(r)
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
    ? companionAvatarEl("marmalade", blocked.length ? "blocked" : workingCount ? "working" : "done", 22, { pack: prefs.pack })
    : div()
        .size(18)
        .rounded(r)
        .bg(t.accent)
        .flex()
        .items_center()
        .justify_center()
        .text_size(11)
        .font_bold()
        .text_color("#ffffff")
        .child("⊞");

  const stageEl = renderStageStrip(t, prefs, view, w);
  const centerStage = Boolean(stageEl) && barW >= 1280;
  const hasCompanionGroup = Boolean(mayorProf.hasBackend) || sidePanel.tabs.includes("viewer");
  const showQuotaInTopBar = !(prefs.cats && prefs.loungeMode !== "off") && Boolean(renderQuotaPill(t, prefs, { inTopBar: true }));

  const leftCluster = h_flex()
    .when(centerStage, (el) => el.flex_1())
    .when(!centerStage, (el) => el.flex_shrink(1))
    .min_w(0)
    .gap(6)
    .items_center()
    .overflow_hidden()
    .child(
      h_flex()
        .gap(7)
        .items_center()
        .flex_none()
        .child(brandBadge)
        .when(!tight, (el) => el.child(div().text_size(13).font_semibold().text_color(t.foreground).child("Space Wall"))),
    )
    // In-wall maximize banner pill
    .when(isMaximized, (el) =>
      el.child(
        h_flex()
          .id("wall-restore-max")
          .h(24)
          .px(8)
          .gap(4)
          .rounded(r)
          .bg(withAlpha(t.accent, "20"))
          .items_center()
          .flex_none()
          .cursor_pointer()
          .hover((s) => s.bg(withAlpha(t.accent, "32")))
          .tooltip("Restore multi-tile grid with your split sizes intact")
          .on_mouse_down("left", stop)
          .on_click(() => attempt(() => restoreFromMaximize()))
          .child(wallIcon("restore", 12).text_color(t.accent))
          .child(div().text_size(11).font_semibold().text_color(t.accent).child("Restore grid")),
      ),
    )
    // Visit / Compare return banner (one-click Back + Keep)
    .when(Boolean(visitBanner) && !lapStepperShown(lap, ag), (el) =>
      el.child(
        h_flex()
          .h(24)
          .px(6)
          .gap(5)
          .rounded(r)
          .bg(withAlpha(t.accent, "20"))
          .border(1)
          .border_color(withAlpha(t.accent, "55"))
          .items_center()
          .flex_none()
          .child(
            h_flex()
              .id("wall-visit-back")
              .px(4)
              .h(18)
              .rounded(rInner)
              .items_center()
              .cursor_pointer()
              .text_size(11)
              .font_semibold()
              .text_color(t.accent)
              .hover((s) => s.bg(withAlpha(t.accent, "30")))
              .tooltip(`${visitBanner} — restore your exact previous wall`)
              .on_mouse_down("left", stop)
              .on_click(() => attempt(() => returnFromVisit()))
              .child("← Back"),
          )
          .child(div().text_size(11).text_color(t.muted).child(visitBanner.length > 26 ? `${visitBanner.slice(0, 25)}…` : visitBanner))
          .child(
            h_flex()
              .id("wall-visit-keep")
              .px(4)
              .h(18)
              .rounded(rInner)
              .items_center()
              .cursor_pointer()
              .text_size(11)
              .text_color(t.muted)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("Keep this layout and clear the Back snapshot")
              .on_mouse_down("left", stop)
              .on_click(() => attempt(() => keepVisitedWall()))
              .child("Keep"),
          ),
      ),
    )
    // Constellation active star pill
    .when(Boolean(constellation), (el) =>
      el.child(
        h_flex()
          .id("wall-constellation-pill")
          .h(24)
          .px(7)
          .gap(4)
          .rounded(r)
          .bg(withAlpha(t.working, "22"))
          .border(1)
          .border_color(withAlpha(t.working, "55"))
          .items_center()
          .flex_none()
          .cursor_pointer()
          .hover((s) => s.bg(withAlpha(t.working, "34")))
          .tooltip(`Constellation filter "${constellation}" — click to clear stars`)
          .on_mouse_down("left", stop)
          .on_click(() => setShared(CONSTELLATION_KEY, ""))
          .child(div().text_size(11).font_semibold().text_color(t.working).child(`★ ${constellation.length > 16 ? `${constellation.slice(0, 15)}…` : constellation}`))
          .child(div().text_color(t.muted).child(wallIcon("close", 10))),
      ),
    )
    // All live status lives together on the left beside the brand
    .when(workingCount > 0, (el) =>
      el.child(
        h_flex()
          .id("wall-jump-working")
          .h(24)
          .px(7)
          .gap(4)
          .rounded(r)
          .items_center()
          .flex_none()
          .cursor_pointer()
          .bg("#00000000")
          .hover((s) => s.bg(t.hover))
          .tooltip(`Cycle working → ${nextWorking?.space_name ?? "agent"}`)
          .on_mouse_down("left", stop)
          .on_click(() => attempt(() => jumpToAgent(nextWorking)))
          .text_size(11)
          .text_color(t.muted)
          .child(svg("mods/workspace-chrome/spinner.svg").size(11).text_color(t.working).spin(900))
          .child(roomy ? `${workingCount} working` : String(workingCount)),
      ),
    )
    .when(Boolean(attentionChip), (el) => el.child(attentionChip));

  const rightCluster = h_flex()
    .when(centerStage, (el) => el.flex_1().min_w(0).justify_end())
    .when(!centerStage, (el) => el.flex_none())
    .gap(2)
    .items_center()
    // Fallback quota pill in top bar only when bottom Lounge dock is hidden
    .when(showQuotaInTopBar, (el) => el.child(renderQuotaPill(t, prefs, { inTopBar: true })).child(barSep(4)))
    // Group 1: Search & Broadcast
    .child(
      ghostBtn(
        "wall-recall",
        [
          wallIcon("search", 13),
          ...(!tight ? [div().child("Search")] : []),
          ...(Boolean(recallKey) && barW >= 1420
            ? [
                div()
                  .text_size(11)
                  .px(4)
                  .rounded(rInner)
                  .bg(t.raised)
                  .text_color(t.dim)
                  .child(String(recallKey).replace(/-/g, "+").replace(/\b\w/g, (c) => c.toUpperCase())),
              ]
            : []),
        ],
        () => openRecall(),
        { tip: recallKey ? `Recall · Search files and tabs (${recallKey})` : "Quick Jump · Search live tabs and spaces" },
      ),
    )
    .when(Boolean(ask), (el) =>
      el.child(
        ghostBtn(
          "wall-asked",
          [div().size(6).rounded(3).bg(asked && asked.answered === asked.delivered ? t.done : t.accent), div().child(asked ? `${asked.answered}/${asked.delivered} answered` : ask.error ? "Not sent" : "Sending…")],
          (e) => openAskPopup(e?.position ?? null),
          { tip: `“${ask.text.slice(0, 80)}”` },
        ),
      ),
    )
    .when(Boolean(ask) && Boolean(asked || ask.error), (el) =>
      el.child(
        h_flex()
          .id("wall-asked-clear")
          .size(20)
          .rounded(rInner)
          .items_center()
          .justify_center()
          .flex_none()
          .cursor_pointer()
          .text_color(t.dim)
          .hover((st) => st.bg(t.hover).text_color(t.foreground))
          .tooltip("Put this message away. The answers stay in their terminals")
          .on_mouse_down("left", stop)
          .on_click(() => attempt(() => setShared(ASK_KEY, null)))
          .child(wallIcon("close", 10)),
      ),
    )
    .when(!ask && hubCan("broadcast"), (el) =>
      el.child(
        ghostBtn(
          "wall-ask",
          tight ? [wallIcon("broadcast", 13)] : [wallIcon("broadcast", 13), div().child("Broadcast")],
          (e) => openAskPopup(e?.position ?? null),
          { tip: "Broadcast one message to several agents" },
        ),
      ),
    )
    .child(barSep(4))
    // Group 2: Layout & View
    .child(
      ghostBtn(
        "wall-layout-menu",
        [wallIcon("layout", 13), div().child(layoutLabel), div().text_size(11).text_color(t.dim).child("▾")],
        (e) => openPresetsPopup(e?.position ?? null),
        { tip: "Grid mode, templates, saved presets, undo/redo, equalize, or reset" },
      ),
    )
    .child(
      ghostBtn(
        "wall-view-menu",
        tight ? [wallIcon("sliders", 13), div().text_size(11).text_color(t.dim).child("▾")] : [wallIcon("sliders", 13), div().child("View"), div().text_size(11).text_color(t.dim).child("▾")],
        (e) => openViewPopup(e?.position ?? null),
        { tip: "Look, font size, which spaces show, companions, and theme" },
      ),
    )
    // Group 3: Companions & Side Panel (calm ghost buttons — + Space stays the sole accent)
    .when(hasCompanionGroup, (el) => el.child(barSep(4)))
    .when(mayorProf.hasBackend, (el) =>
      el.child(
        ghostBtn(
          "wall-mayor-btn",
          tight ? [mayorAvatarEl] : [mayorAvatarEl, div().child(mayorProf.shortName)],
          (e) => openMayorPopup(e?.position ?? null),
          { tip: `Ground Control (${mayorProf.name}) — Ctrl+Shift+G · just type what you want!` },
        ),
      ),
    )
    .when(sidePanel.tabs.includes("viewer"), (el) =>
      el.child(
        ghostBtn("wall-viewer", tight ? [wallIcon("panel-right", 13)] : [wallIcon("panel-right", 13), div().child("Viewer")], () => toggleSidePanelTab("viewer"), {
          tip: viewerOpen ? "Hide the Viewer" : "Open the Viewer beside the wall (drag its left edge to resize)",
          active: viewerOpen,
        }),
      ),
    )
    .child(barSep(4))
    // Group 4: Primary (+ Space) & Exit
    .child(
      h_flex()
        .id("wall-add-space")
        .h(24)
        .px(8)
        .gap(4)
        .rounded(r)
        .bg(withAlpha(t.accent, "1c"))
        .items_center()
        .flex_none()
        .cursor_pointer()
        .text_size(12)
        .font_semibold()
        .text_color(t.accent)
        .hover((s) => s.bg(withAlpha(t.accent, "30")))
        .tooltip(
          offWallCount > 0
            ? `Add a tile: drag it where you want it, then pick a space (${offWallCount} not on the wall)`
            : "Add a tile: drag it where you want it, then name the new space",
        )
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => openDock()))
        .child(svg("mods/workspace-chrome/plus.svg").size(11))
        .child("Space"),
    )
    .child(
      ghostBtn(
        "wall-exit",
        tight ? [wallIcon("expand", 12)] : [wallIcon("expand", 12), div().child("Exit")],
        () => exitWall(),
        { tip: "Exit Space Wall (Ctrl+Shift+A · remembers your arrangement)" },
      ),
    )
    // Strong visual break before native window buttons so Exit & Close never misclick
    .when(Boolean(w?.buttons), (el) =>
      el
        .child(div().w(1).h(14).ml(8).mr(4).flex_none().bg(t.border))
        .child(
          h_flex()
            .gap(4)
            .flex_none()
            .child(winBtn("wall-win-min", winIcon("min"), "Minimize", "window.minimize"))
            .child(winBtn("wall-win-max", winIcon(w?.maximized ? "restore" : "max"), w?.maximized ? "Restore" : "Maximize", "window.maximize"))
            .child(winBtn("wall-win-close", winIcon("close"), "Close window", "window.close")),
        ),
    );

  return h_flex()
    .id("space-wall-topbar")
    .size_full()
    .on_size_change((sz) => attempt(() => report("w", sz)))
    .pl(mac ? 82 : 12)
    .pr(12)
    .gap(6)
    .items_center()
    .bg(t.chrome)
    .border_b(1)
    .border_color(t.border)
    .child(leftCluster)
    .when(!centerStage, (el) => el.child(div().flex_1().min_w(tight ? 4 : 12)))
    .when(Boolean(stageEl), (el) => el.child(stageEl))
    .when(!centerStage && Boolean(stageEl), (el) => el.child(div().flex_1().min_w(tight ? 4 : 12)))
    .child(rightCluster);
}

function renderCardHeader(view, p) {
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

  syncAgentOrder(slots, ag);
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
      const shown = setSlotView(cur, cur.indexOf(existing), null);
      applyWallSlots(shown, { focusTerminal: termAddr, maximizedKey: state.maximizedKey ? slotKeyOf(existing) : null });
      return;
    }
    const next = switchCardTerminal(cur, slotIdx, termAddr);
    applyWallSlots(next, { focusTerminal: termAddr, preserveWeights: true });
  };

  const views = tileViews();
  const isShown = (item) => !p.view && item.terminal === p.terminal;

  const renderTabPill = (item, pillKey, nameCounts, maxLen, showElapsed = true) => {
    const selected = isShown(item);
    const iconEl = programIcon(t, item.program);
    const rawLabel = (nameCounts.get(item.tabName) ?? 0) > 1 ? `${item.tabName} #${item.tabIndex}` : item.tabName;
    const chars = [...rawLabel];
    const label = chars.length > maxLen ? `${chars.slice(0, maxLen - 1).join("")}…` : rawLabel;
    const fullElapsed = item.isAgent ? formatElapsed(item.since, now) : "";
    const elapsed = selected && showElapsed ? fullElapsed : "";
    const statusText = item.status === "blocked" ? "needs you" : item.status || "";
    const tele = resolveTerminalTelemetry(shared(TELEMETRY_KEY), item.terminal);
    const constellationQ = String(shared(CONSTELLATION_KEY) ?? "").trim();
    const isStarred = constellationQ
      ? matchConstellation(constellationQ, {
          name: item.tabName,
          spaceName: displayName,
          machine: machineLabel(item.machine),
          status: item.status,
          program: item.program?.name || "",
          title: item.title || "",
        })
      : false;
    const unseenList = Array.isArray(shared(SINCE_LEFT_KEY)) ? shared(SINCE_LEFT_KEY) : [];
    const changedAway = unseenList.includes(item.terminal);
    const ctxNote = tele?.ctxPct !== null && tele?.ctxPct !== undefined ? `ctx ${tele.ctxPct}%${tele.compacted ? " compacted" : ""}` : "";
    const tipMeta = [statusText, fullElapsed, ctxNote, tele?.subagents ? `+${tele.subagents} sub` : "", changedAway ? "changed while away" : ""].filter(Boolean).join(" · ");
    const tipBase = `${machineLabel(item.machine)} · ${item.title ? `${item.tabName} — ${item.title}` : item.tabName}${tipMeta ? ` (${tipMeta})` : ""}`;
    const tipHint = item.tabId
      ? item.isAgent
        ? "double-click rename · right-click menu to close"
        : "double-click rename · right-click menu"
      : "";
    const ctxColor = tele?.tone === "crit" ? t.blocked : tele?.tone === "warn" ? t.working : t.accent;
    return v_flex()
      .id(pillKey)
      .h(22)
      .rounded(6)
      .overflow_hidden()
      .when(selected, (el) => el.min_w(0))
      .when(!selected, (el) => el.flex_none())
      .cursor_pointer()
      .when(selected, (el) => el.bg(t.selected).border(1).border_color(isStarred ? t.working : t.border))
      .when(!selected, (el) => el.bg(isStarred ? withAlpha(t.working, "1a") : "#00000000").hover((s) => s.bg(t.hover)))
      .tooltip(tipHint ? `${tipBase} (${tipHint})` : tipBase)
      .on_mouse_down("left", (e, downCx) => {
        downCx.stop_propagation();
        if (e.click_count === 2 && item.tabId) run("tab.rename", { id: item.tabId });
      })
      .on_mouse_down("right", (_e, rightCx) => {
        rightCx.stop_propagation();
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
      .child(
        h_flex()
          .flex_1()
          .px(6)
          .gap(4)
          .items_center()
          .text_size(12)
          .when(selected, (el) => el.text_color(t.foreground).font_medium())
          .when(!selected, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
          .when(isStarred, (el) => el.child(div().text_size(10).text_color(t.working).flex_none().child("★")))
          .when(changedAway && !isStarred, (el) => el.child(div().size(5).rounded(3).bg(t.accent).flex_none()))
          .child(
            h_flex()
              .gap(3)
              .items_center()
              .flex_none()
              .child(statusBadge(t, item.status, true))
              .when(Boolean(iconEl), (el) => el.child(iconEl)),
          )
          .child(div().min_w(0).truncate().child(label))
          .when(Boolean(tele?.subagents > 0), (el) =>
            el.child(div().text_size(9.5).text_color(t.accent).flex_none().child(`+${tele.subagents}`)),
          )
          .when(Boolean(elapsed), (el) => el.child(div().text_size(11).text_color(t.dim).child(elapsed)))
          .when(Boolean(selected && item.tabId && !item.isAgent), (el) =>
            el.child(
              h_flex()
                .id(`${pillKey}-close`)
                .size(16)
                .rounded(4)
                .items_center()
                .justify_center()
                .flex_none()
                .text_color(t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Close shell tab")
                .on_mouse_down("left", stop)
                .on_click((_e, clickCx) => {
                  clickCx.stop_propagation();
                  attempt(() => run("tab.close", { id: item.tabId }));
                })
                .child(wallIcon("close", 10)),
            ),
          ),
      )
      .when(Boolean(tele && tele.ctxPct !== null && tele.ctxPct > 0), (el) =>
        el.child(
          h_flex()
            .w_full()
            .h(2)
            .flex_none()
            .bg(t.border)
            .child(div().h_full().flex_grow(Math.max(1, tele.ctxPct)).flex_basis(0).bg(ctxColor))
            .when(tele.ctxPct < 100, (bar) => bar.child(div().h_full().flex_grow(100 - tele.ctxPct).flex_basis(0))),
        ),
      );
  };

  const leafIdForWidth = p.leafId || findLeafBySlotKey(saved?.splitTree, slotKeyOf(slotObj))?.id || "";
  const gridBox = saved?.splitTree ? wallGridBounds() : { w: (shared(SIZE_KEY)?.width || 1280) / zoomOf(), h: 800 };
  const leafRect =
    !isMaximized && saved?.splitTree && leafIdForWidth
      ? computeTreeRects(saved.splitTree, 0, 0, gridBox.w, gridBox.h, SEAM_PX).leaves.find((l) => l.id === leafIdForWidth)
      : null;
  const tileWidthPx = isMaximized ? gridBox.w : leafRect?.w ?? gridBox.w / Math.max(1, Math.min(3, totalSlots));
  const compactTile = tileWidthPx < 390;
  const narrowTile = tileWidthPx < 480;
  const totalPillBudget = pillBudgetForWidth(tileWidthPx, {
    merged: isMultiMachine,
    remoteChip: !isMultiMachine && Boolean(primarySpace?.machine),
  });
  const displayName = primarySpace?.name ?? slotObj.name ?? p.spaceId;
  const maxLabelLen = compactTile ? 7 : narrowTile ? 10 : tileWidthPx < 760 ? 12 : 14;
  const showElapsed = tileWidthPx >= 540;
  const namePx = Math.min(compactTile ? 58 : narrowTile ? 88 : 115, Math.ceil([...String(displayName || "")].length * 7.4));
  const leftChromePx =
    (compactTile ? 10 : 14) +
    (totalSlots > 1 && !isMaximized ? 18 : 0) +
    (prefs.cats ? 26 : 20) +
    namePx +
    (p.focusMode && slotIdx === 0 && !isMaximized ? 14 : 0) +
    (isMultiMachine ? 18 + machineGroups.length * 7 : primarySpace?.machine ? (compactTile ? 10 : 54) : 0) +
    28;
  const rightActionCount =
    1 + // zoom
    (canPromote ? 1 : 0) +
    (totalSlots > 1 || isMaximized ? 1 : 0) +
    (canRemove ? 1 : 0);
  const rightChromePx = 28 + rightActionCount * 28 + 12;
  const groupSpaceIds = groupSpaces.map((s) => s.id).filter(Boolean);
  const canSpaceBroadcast = hubCan("broadcast") && items.some((it) => it.isAgent);
  const toolCount = views.length + (canSpaceBroadcast ? 1 : 0) + 1; // views + broadcast? + search
  const toolsPx = toolCount * 24 + 10;
  const freeStripPx = tileWidthPx - leftChromePx - rightChromePx;
  const showViewPills = toolCount > 0 && freeStripPx - toolsPx >= 155;
  const viewsPx = !toolCount ? 0 : showViewPills ? toolsPx : 28;
  const availableStripPx = Math.max(80, Math.floor(freeStripPx - viewsPx));

  const pillDescriptor = (it, counts, capLen) => {
    const rawLabel = (counts.get(it.tabName) ?? 0) > 1 ? `${it.tabName} #${it.tabIndex}` : it.tabName;
    const selected = isShown(it);
    return {
      labelLen: Math.min(capLen, [...rawLabel].length),
      selected,
      hasClose: Boolean(selected && it.tabId && !it.isAgent),
    };
  };

  const pickVisibleItems = (list, cap) => {
    const safeCap = Math.max(1, cap);
    if (list.length <= safeCap) return { shown: list, extra: 0 };
    const activeIdx = list.findIndex((it) => it.terminal === p.terminal);
    if (activeIdx < 0 || activeIdx < safeCap) return { shown: list.slice(0, safeCap), extra: list.length - safeCap };
    return { shown: [...list.slice(0, safeCap - 1), list[activeIdx]], extra: list.length - safeCap };
  };

  const tileAnchorRect = isMaximized
    ? { x: gridBox.x, y: gridBox.y, w: gridBox.w, h: gridBox.h }
    : leafRect
      ? { x: gridBox.x + leafRect.x, y: gridBox.y + leafRect.y, w: leafRect.w, h: leafRect.h }
      : null;
  const estTabPopupHeight = 92 + (items.length + views.length) * 32 + (views.length ? 24 : 0) + (isMultiMachine ? machineGroups.length * 24 : 0);

  const renderOverflowBtn = (id, extraCount, tip, preferredMachine = null, hiddenSummary = null) => {
    const hStatus = hiddenSummary?.status ?? null;
    const isHiddenBlocked = hStatus === "blocked";
    const statusParts = [];
    if (hiddenSummary?.blocked > 0) statusParts.push(`${hiddenSummary.blocked} needs you`);
    if (hiddenSummary?.done > 0) statusParts.push(`${hiddenSummary.done} done`);
    if (hiddenSummary?.working > 0) statusParts.push(`${hiddenSummary.working} working`);
    const fullTip = `${tip}${statusParts.length ? ` (${statusParts.join(", ")})` : ""} — click to pick any tab`;
    return h_flex()
      .id(id)
      .h(20)
      .px(6)
      .gap(3)
      .rounded(6)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(11)
      .font_medium()
      .when(isHiddenBlocked, (el) =>
        el
          .text_color(t.blocked)
          .bg(withAlpha(t.blocked, "1c"))
          .border(1)
          .border_color(withAlpha(t.blocked, "66"))
          .hover((s) => s.bg(withAlpha(t.blocked, "30")).border_color(t.blocked)),
      )
      .when(!isHiddenBlocked, (el) =>
        el
          .text_color(t.muted)
          .bg(t.raised)
          .border(1)
          .border_color(t.border)
          .hover((s) => s.bg(t.selected).text_color(t.foreground).border_color(t.accent)),
      )
      .tooltip(fullTip)
      .on_mouse_down("left", stop)
      .on_click((e) => attempt(() => openTabListPopup(slotIdx, preferredMachine, e?.position ?? null, tileAnchorRect, estTabPopupHeight)))
      .when(Boolean(hStatus), (el) => el.child(statusBadge(t, hStatus, true)))
      .child(`+${extraCount}`)
      .child(div().text_size(9).text_color(isHiddenBlocked ? t.blocked : t.dim).child("▾"));
  };

  const tabAreaChildren = [];
  let pinnedOverflowBtn = null;
  const canShowAllMachinesInline =
    !isMultiMachine || (availableStripPx >= machineGroups.length * 135 && totalPillBudget >= machineGroups.length);

  if (isMultiMachine && canShowAllMachinesInline) {
    // Fit as many tabs across merged machines as actually fit in availableStripPx (only overflow when out of space)
    const activeGroupIdx = machineGroups.findIndex((mg) => mg.items.some((it) => it.terminal === p.terminal));
    const groupMeta = machineGroups.map((mg) => {
      const counts = new Map();
      for (const it of mg.items) counts.set(it.tabName, (counts.get(it.tabName) ?? 0) + 1);
      return {
        counts,
        spec: {
          labelLen: mg.label.length,
          items: mg.items.map((it) => pillDescriptor(it, counts, Math.min(12, maxLabelLen))),
        },
      };
    });
    const caps = fitTabBudgetsForWidth(
      availableStripPx,
      groupMeta.map((m) => m.spec),
      { activeGroupIdx, showElapsed },
    );
    machineGroups.forEach((mg, gIdx) => {
      if (gIdx > 0) tabAreaChildren.push(div().w(1).h(12).flex_none().bg(t.border));
      const { counts } = groupMeta[gIdx];
      const { shown, extra } = pickVisibleItems(mg.items, caps[gIdx] ?? 1);
      const mv = resolveMachineVitals(shared(TELEMETRY_KEY), mg.machine || "local");
      tabAreaChildren.push(
        h_flex()
          .id(`wall-mdot-${slotIdx}-${gIdx}`)
          .gap(4)
          .items_center()
          .flex_none()
          .tooltip(`Machine: ${mg.label}${mv?.summary ? ` · ${mv.summary}` : ""}`)
          .child(div().size(6).rounded(3).bg(mg.color))
          .child(div().text_size(11).font_medium().text_color(mg.color).child(mg.label)),
      );
      for (let i = 0; i < shown.length; i++) {
        tabAreaChildren.push(renderTabPill(shown[i], `wall-mpill-${slotIdx}-${gIdx}-${i}`, counts, Math.min(12, maxLabelLen), showElapsed));
      }
      if (extra > 0) {
        tabAreaChildren.push(
          renderOverflowBtn(
            `wall-more-${slotIdx}-${gIdx}`,
            extra,
            `${extra} more ${extra === 1 ? "tab" : "tabs"} on ${mg.label}`,
            mg.machine || "__local__",
            hiddenUrgentStatus(mg.items, shown),
          ),
        );
      }
    });
  } else if (isMultiMachine) {
    // Narrow merged tile: show active machine + tabs that fit cleanly and pin unified +N ▾ outside overflow_hidden
    const activeGroupIdx = machineGroups.findIndex((mg) => mg.items.some((it) => it.terminal === p.terminal));
    const activeGroup = machineGroups[activeGroupIdx >= 0 ? activeGroupIdx : 0];
    const counts = new Map();
    for (const it of activeGroup.items) counts.set(it.tabName, (counts.get(it.tabName) ?? 0) + 1);
    const activeStripAvail = Math.max(
      70,
      availableStripPx - 48 - (compactTile ? 0 : 22 + Math.ceil(activeGroup.label.length * 6.8)),
    );
    const [activeCap] = fitTabBudgetsForWidth(
      activeStripAvail,
      [{ labelLen: 0, items: activeGroup.items.map((it) => pillDescriptor(it, counts, Math.min(12, maxLabelLen))) }],
      { activeGroupIdx: 0, showElapsed, overflowBtnPx: 0 },
    );
    const { shown } = pickVisibleItems(activeGroup.items, activeCap ?? 1);
    if (!compactTile) {
      tabAreaChildren.push(
        h_flex()
          .id(`wall-mdot-${slotIdx}-active`)
          .gap(4)
          .items_center()
          .flex_none()
          .tooltip(`Active machine: ${activeGroup.label}`)
          .child(div().size(6).rounded(3).bg(activeGroup.color))
          .child(div().text_size(11).font_medium().text_color(activeGroup.color).child(activeGroup.label)),
      );
    }
    for (let i = 0; i < shown.length; i++) {
      tabAreaChildren.push(renderTabPill(shown[i], `wall-mpill-${slotIdx}-c-${i}`, counts, Math.min(12, maxLabelLen), showElapsed));
    }
    const extraTotal = Math.max(0, items.length - shown.length);
    if (extraTotal > 0) {
      pinnedOverflowBtn = renderOverflowBtn(
        `wall-more-${slotIdx}`,
        extraTotal,
        `${extraTotal} more ${extraTotal === 1 ? "tab" : "tabs"} across ${machineGroups.map((g) => g.label).join(", ")}`,
        null,
        hiddenUrgentStatus(items, shown),
      );
    }
  } else {
    const counts = new Map();
    for (const it of items) counts.set(it.tabName, (counts.get(it.tabName) ?? 0) + 1);
    const [singleCap] = fitTabBudgetsForWidth(
      availableStripPx,
      [{ labelLen: 0, items: items.map((it) => pillDescriptor(it, counts, maxLabelLen)) }],
      { activeGroupIdx: 0, showElapsed },
    );
    const { shown, extra } = pickVisibleItems(items, singleCap ?? 1);
    for (let i = 0; i < shown.length; i++) {
      tabAreaChildren.push(renderTabPill(shown[i], `wall-pill-${slotIdx}-${i}`, counts, maxLabelLen, showElapsed));
    }
    if (extra > 0) {
      pinnedOverflowBtn = renderOverflowBtn(
        `wall-more-${slotIdx}`,
        extra,
        `${extra} more ${extra === 1 ? "tab" : "tabs"} in this space`,
        null,
        hiddenUrgentStatus(items, shown),
      );
    }
  }

  // Kept outside the overflow_hidden pill strip so "+" NEVER gets clipped on narrow tiles
  const targetNewTabSpaceId = activeItem?.spaceId ?? primarySpace?.id ?? p.spaceId;
  const mission = prefs.look === "mission";
  const rTile = mission ? 2 : 6;
  const rTool = mission ? 2 : 5;
  const newTabBtn = h_flex()
    .id(`wall-newtab-${slotIdx}`)
    .size(22)
    .rounded(rTile)
    .items_center()
    .justify_center()
    .flex_none()
    .cursor_pointer()
    .text_color(t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(isMultiMachine ? `New tab in ${displayName} (pick machine & agent)` : `New tab in ${displayName}`)
    .on_mouse_down("left", stop)
    .on_click(() => attempt(() => openNewTabMenu(slotIdx, targetNewTabSpaceId)))
    .child(wallIcon("plus", 13));

  const iconAction = (id, label, tip, onClick, active = false) =>
    h_flex()
      .id(id)
      .size(24)
      .rounded(rTile)
      .items_center()
      .justify_center()
      .flex_none()
      .cursor_pointer()
      .text_size(13)
      .when(active, (el) => el.bg(withAlpha(t.accent, "28")).text_color(t.accent).font_semibold())
      .when(!active, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .child(label);

  const tileViewIconName = (id) => {
    const key = String(id || "").toLowerCase();
    if (key.includes("board") || key.includes("kanban")) return "board";
    if (key.includes("outline")) return "outline";
    return null;
  };
  const viewPill = (v) => {
    const on = p.view === v.id;
    const iconName = tileViewIconName(v.id);
    if (iconName) {
      return h_flex()
        .id(`wall-tview-${slotIdx}-${v.id}`)
        .size(22)
        .rounded(rTool)
        .items_center()
        .justify_center()
        .flex_none()
        .cursor_pointer()
        .when(on, (el) => el.bg(withAlpha(t.accent, "24")).text_color(t.accent))
        .when(!on, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .tooltip(on ? `${v.label} · ${displayName} (click to return to terminal)` : `${v.label} · ${displayName}`)
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => showTileView(slotIdx, on ? null : v.id)))
        .child(wallIcon(iconName, 13));
    }
    return h_flex()
      .id(`wall-tview-${slotIdx}-${v.id}`)
      .h(22)
      .px(7)
      .rounded(rTile)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(12)
      .border(1)
      .when(on, (el) => el.bg(t.selected).border_color(t.border).text_color(t.foreground).font_medium())
      .when(!on, (el) => el.border_color("#00000000").text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(on ? `Back to the terminal` : `Show ${v.label} for ${displayName} in this tile`)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(() => showTileView(slotIdx, on ? null : v.id)))
      .child(v.label);
  };
  const spaceToolBtn = (id, iconName, tip, onClick) =>
    h_flex()
      .id(id)
      .size(22)
      .rounded(rTool)
      .items_center()
      .justify_center()
      .flex_none()
      .cursor_pointer()
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click((e) => attempt(() => onClick(e)))
      .child(wallIcon(iconName, 13));
  const viewLabels = views.map((v) => v.label).join(", ");
  const viewsBtn = () =>
    h_flex()
      .id(`wall-tviews-${slotIdx}`)
      .size(22)
      .gap(2)
      .rounded(rTile)
      .items_center()
      .justify_center()
      .flex_none()
      .cursor_pointer()
      .when(Boolean(p.view), (el) => el.bg(withAlpha(t.accent, "28")))
      .hover((s) => s.bg(t.hover))
      .tooltip(views.length ? `Tabs and views (${viewLabels})` : "Tabs and space tools")
      .on_mouse_down("left", stop)
      .on_click((e) => attempt(() => openTabListPopup(slotIdx, null, e?.position ?? null, tileAnchorRect, estTabPopupHeight)))
      .children([10, 7, 4].map((h) => div().w(3).h(h).rounded(1).bg(p.view ? t.accent : t.muted)));

  const activeTermAddr = activeItem?.terminal || p.terminal || "";
  const activeAvatarLabel = labels.get(activeTermAddr)?.avatar || "";
  const activeIsRemote = Boolean(activeItem?.machine || activeTermAddr.includes("/"));
  const spaceAvatar = prefs.cats
    ? companionAvatarEl(breed, urgentStatus, 22, { pack: prefs.pack, avatarLabel: activeAvatarLabel, isRemote: activeIsRemote })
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

  // Buttons rest unseen until the pointer is on this title bar or the tile has the focus. They keep their place, so
  // nothing slides away from under the pointer.
  const awake = isFocused || Boolean(view?.hovered) || isMaximized;
  const goal = goalOf(shared(GOALS_KEY), p.terminal);
  const leafId = p.leafId || findLeafBySlotKey(saved?.splitTree, slotKeyOf(slotObj))?.id || "";
  const canDragTile = Boolean(totalSlots > 1 && !isMaximized && leafId);

  const headerBody =
      h_flex()
          .flex_1()
          .min_w(0)
          .px(compactTile ? 5 : 7)
          .gap(compactTile ? 3 : 5)
          .items_center()
          .overflow_hidden()
          .when(canDragTile, (el) =>
            el.child(
              h_flex()
                .id(`wall-grip-${slotIdx}`)
                .w(14)
                .h(22)
                .rounded(4)
                .items_center()
                .justify_center()
                .flex_none()
                .cursor_grab()
                .opacity(awake ? 1 : 0)
                .text_color(t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Drag this title bar to move the space: onto another tile, beside one, or along an edge")
                .child(wallIcon("grip", 12)),
            ),
          )
          // Space switcher trigger (click to swap space into/out of this tile)
          .child(
            h_flex()
              .id(`wall-swap-${slotIdx}`)
              .h(24)
              .px(compactTile ? 2 : 4)
              .gap(compactTile ? 4 : 5)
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
                  .max_w(compactTile ? 58 : narrowTile ? 88 : 115)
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
              // Single-machine remote pill (collapses to 6px dot on compact narrow tiles so action icons never clip)
              .when(!isMultiMachine && Boolean(primarySpace?.machine) && !compactTile, (el) => el.child(machineChip(primarySpace.machine, dark, true)))
              .when(!isMultiMachine && Boolean(primarySpace?.machine) && compactTile, (el) =>
                el.child(div().size(6).rounded(3).flex_none().bg(machineColorHex(primarySpace.machine, dark)).tooltip(machineLabel(primarySpace.machine))),
              )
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
          // Per-space (or per-machine grouped) live tab & agent pills — "+" sits immediately after tabs like a browser
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(4)
              .items_center()
              .overflow_hidden()
              .children(tabAreaChildren)
              .when(Boolean(pinnedOverflowBtn), (el) => el.child(pinnedOverflowBtn))
              .child(newTabBtn),
          )
          // Space tools mirrored in titlebar order: Search · Broadcast · Board · Outline
          .when(toolCount > 0, (el) =>
            showViewPills
              ? el.child(
                  h_flex()
                    .flex_none()
                    .gap(2)
                    .items_center()
                    .child(
                      spaceToolBtn(
                        `wall-tsearch-${slotIdx}`,
                        "search",
                        recallBinding() ? `Search ${displayName} in Recall` : `Quick Jump · filter ${displayName}`,
                        () => openRecallForSpace(groupSpaceIds, "", displayName),
                      ),
                    )
                    .when(canSpaceBroadcast, (bar) =>
                      bar.child(
                        spaceToolBtn(
                          `wall-tcast-${slotIdx}`,
                          "broadcast",
                          `Broadcast to ${displayName}`,
                          (e) => openAskPopup(e?.position ?? null, { spaceIds: groupSpaceIds, spaceName: displayName }),
                        ),
                      ),
                    )
                    .children(views.map(viewPill)),
                )
              : el.child(viewsBtn()),
          )
          .child(div().w(1).h(12).mx(1).flex_none().bg(t.border))
          // Right window-management actions (decluttered: seams own split/swap/merge/resize!)
          .child(
            h_flex()
              .gap(4)
              .flex_none()
              .items_center()
              .opacity(awake ? 1 : 0.5)
              .when(canPromote, (el) => el.child(iconAction(`wall-hero-${slotIdx}`, "★", "Promote tile to Hero", () => promoteWallSlot(slotIdx))))
              .when(totalSlots > 1 || isMaximized, (el) =>
                el.child(
                  iconAction(
                    `wall-max-${slotIdx}`,
                    wallIcon(isMaximized ? "restore" : "maximize", 13),
                    isMaximized ? "Restore multi-tile grid (double-click header)" : "Maximize tile in Space Wall (double-click header)",
                    () => toggleMaximizeForSlot(slotIdx),
                    isMaximized,
                  ),
                ),
              )
              .child(iconAction(`wall-zoom-${slotIdx}`, wallIcon("expand", 13), "Focus this pane and exit Space Wall", zoomIntoCard))
              .when(canRemove, (el) =>
                el.child(iconAction(`wall-rm-${slotIdx}`, wallIcon("minus", 13), "Remove from wall (space keeps running)", dismissCard)),
              ),
          );

  return v_flex()
    .id(`wall-card-hdr-${slotIdx}`)
    .when(Boolean(view?.handle), (el) => el.track_focus(view.handle))
    .size_full()
    .relative()
    .on_hover((h, hoverCx) => {
      if (!view || Boolean(view.hovered) === h) return;
      view.hovered = h;
      hoverCx.notify();
    })
    .on_mouse_down("right", (e, rightCx) => {
      rightCx.stop_propagation();
      attempt(() => openTriageMenu({ address: p.terminal, space: activeItem?.spaceId ?? p.spaceId }, activeItem?.tabName || displayName, e?.position ?? null, { below: true }));
    })
    .bg(headerBg)
    .border_b(1)
    .border_color(t.border)
    .on_mouse_down("left", (e) => {
      if (e.click_count === 2 && (totalSlots > 1 || isMaximized)) {
        attempt(() => toggleMaximizeForSlot(slotIdx));
        return;
      }
      if (canDragTile) armTileDrag(view, e);
    })
    .when(canDragTile, (el) =>
      el
        .on_window_mouse_move((e) => attempt(() => trackTileDrag(view, e, leafId, displayName)))
        .on_window_mouse_up("left", () => disarmTileDrag(view)),
    )
    // Top 2px signature color / blocked / drag glow stripe
    .child(div().w_full().h(2).flex_none().bg(topStripeColor))
    .child(headerBody)
    .when(Boolean(goal), (el) =>
      el.child(
        h_flex()
          .id(`wall-goal-${slotIdx}`)
          .w_full()
          .h(20)
          .px(9)
          .gap(6)
          .flex_none()
          .items_center()
          .cursor_pointer()
          .border_t(1)
          .border_color(t.border)
          .tooltip(`${goal}\nClick to change`)
          .on_mouse_down("left", stop)
          .on_click((e) => attempt(() => openGoalPopup(p.terminal, activeItem?.tabName || displayName, e?.position ?? null)))
          .child(div().size(5).rounded(3).flex_none().bg(accent))
          .child(div().min_w(0).truncate().text_size(11).text_color(t.muted).child(goal)),
      ),
    )
    .when(mission, (el) =>
      el.children(
        ["left", "right"].map((side) => {
          const c = isFocused ? t.accent : withAlpha(t.accent, "66");
          const corner = div().absolute().top(0).size(12).border_t(2).border_color(c);
          return side === "left" ? corner.left(0).border_l(2) : corner.right(0).border_r(2);
        }),
      ),
    );
}

function renderCatLounge() {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const sp = spaces();
  const ag = agents();
  const saved = shared(STATE_KEY);
  const f = focused();
  const now = Date.now();

  const spaceById = new Map(sp.map((s) => [s.id, s]));
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const onWallTerms = new Set((saved?.slots ?? []).map((s) => s.terminal));

  const attentionOnly = prefs.loungeMode === "attention";
  const loungeSort = prefs.loungeSort || "space";
  const triageMap = shared(TRIAGE_KEY) ?? {};
  const doneSinceMap = shared(DONE_SINCE_KEY) ?? {};
  const telePayload = shared(TELEMETRY_KEY);
  const constellationQ = String(shared(CONSTELLATION_KEY) ?? "").trim();
  const triagedByAddr = new Map();
  for (const a of ag) {
    triagedByAddr.set(
      a.address,
      evaluateAgentTriage(a, triageMap[a.address], now, { doneGraceMs: 2000, doneSinceMs: doneSinceMap[a.address] }),
    );
  }
  const rank = (a) => {
    const tr = triagedByAddr.get(a.address);
    if (tr?.effectiveStatus === "blocked") return 0;
    if (tr?.pinned) return 1;
    if (tr?.needsAttention) return 2;
    if (tr?.effectiveStatus === "working") return 3;
    return 4;
  };
  const names = agentNames(ag, labels);
  const lastUsedMap = shared(LAST_USED_KEY) ?? {};
  const lastUsedOf = (a) => {
    const focusAt = Number(lastUsedMap[a.address]) || 0;
    const sinceAt = typeof a.since === "number" && Number.isFinite(a.since) && a.since > 0 ? a.since : 0;
    return Math.max(focusAt, sinceAt);
  };
  const sortedEntries = sortLoungeAgents(ag, {
    sort: loungeSort,
    spaceById,
    names,
    mergeByName: prefs.merge,
    rankOf: rank,
    lastUsedOf,
  });
  const visibleEntries = attentionOnly
    ? sortedEntries.filter(({ agent: a }) => {
        const tr = triagedByAddr.get(a.address);
        return Boolean(tr?.needsAttention || tr?.pinned);
      })
    : sortedEntries;
  const visible = visibleEntries.map((e) => e.agent);

  const chips = [];
  visibleEntries.forEach(({ agent, groupKey }, idx) => {
    if (idx > 0 && groupKey && groupKey !== visibleEntries[idx - 1].groupKey) {
      chips.push(div().w(1).h(12).mx(2).flex_none().bg(t.border));
    }
    const space = spaceById.get(agent.space);
    const { hex: accent, breed } = spaceColorInfo(space ?? { id: agent.space, name: agent.space_name });
    const agentMachine = space?.machine || (String(agent.address || "").includes("/") ? String(agent.address).split("/")[0] : null);
    const mColor = machineColorHex(agentMachine, dark);
    const tr = triagedByAddr.get(agent.address) ?? { effectiveStatus: agent.status };
    const isFocused = f?.terminal === agent.address;
    const isBlocked = tr.effectiveStatus === "blocked";
    const onWall = onWallTerms.has(agent.address);
    const elapsed = formatElapsed(agent.since, now);
    const tag = labels.get(agent.address);
    const spaceName = space?.name ?? agent.space_name ?? "space";
    const displayLabel = names.get(agent.address) ?? spaceName;
    const label = [...displayLabel].length > 14 ? `${[...displayLabel].slice(0, 13).join("")}…` : displayLabel;
    const description = [tag?.name, spaceName, tag?.info].filter(Boolean).join(" · ");
    const tele = resolveTerminalTelemetry(telePayload, agent.address);
    const isStarred = constellationQ
      ? matchConstellation(constellationQ, {
          name: displayLabel,
          spaceName,
          machine: machineLabel(space?.machine),
          status: tr.effectiveStatus,
          info: tag?.info || "",
          program: agent.program?.name || agent.app || "",
        })
      : false;
    const stateText =
      tr.effectiveStatus === "blocked"
        ? "needs you!"
        : tr.settled
          ? "settled"
          : tr.snoozed
            ? "snoozed"
            : tr.unread
              ? "marked unread"
              : tr.effectiveStatus === "working"
                ? "coding"
                : tr.effectiveStatus === "done"
                  ? "done"
                  : "napping";
    const ctxTip = tele?.ctxPct !== null && tele?.ctxPct !== undefined ? ` · ctx ${tele.ctxPct}%` : "";
    const leadTip = tag?.lead === "locked" ? " · Space Lead (locked)" : tag?.lead === "fluid" ? " · Space Lead" : "";
    const ctxColor = tele?.tone === "crit" ? t.blocked : tele?.tone === "warn" ? t.working : t.accent;

    chips.push(
      v_flex()
        .id(`wall-cat-${agent.address}`)
      .h(24)
      .rounded(6)
      .overflow_hidden()
      .flex_none()
      .cursor_pointer()
      .when(isBlocked, (el) => el.bg(withAlpha(t.blocked, "1c")))
      .when(!isBlocked && isStarred, (el) => el.bg(withAlpha(t.working, "22")))
      .when(!isBlocked && !isStarred && isFocused, (el) => el.bg(withAlpha(accent, "20")))
      .when(!isBlocked && !isStarred && !isFocused, (el) => el.bg("#00000000").opacity(tr.settled || tr.snoozed ? 0.55 : onWall ? 1 : 0.78))
      .hover((s) => s.bg(t.hover).opacity(1))
      .tooltip(`${description} (${machineLabel(space?.machine)})${leadTip} · ${agent.program?.name ?? agent.app ?? "agent"} · ${stateText}${elapsed ? ` (${elapsed})` : ""}${ctxTip}\n${goalOf(shared(GOALS_KEY), agent.address) ? `Goal: ${goalOf(shared(GOALS_KEY), agent.address)}\n` : ""}Right-click for more`)
      .on_mouse_down("left", stop)
      .on_mouse_down("right", (e, rightCx) => {
        rightCx.stop_propagation();
        attempt(() => openTriageMenu(agent, displayLabel, e?.position ?? null));
      })
      .on_click(() => attempt(() => jumpToAgent(agent)))
      .child(
        h_flex()
          .flex_1()
          .px(6)
          .gap(4)
          .items_center()
          .when(isStarred || tr.pinned, (el) =>
            el.child(div().text_size(9.5).text_color(isStarred ? t.working : t.accent).flex_none().child("★")),
          )
          .child(
            companionAvatarEl(breed, tr.effectiveStatus, 20, {
              pack: prefs.pack,
              avatarLabel: tag?.avatar || "",
              isRemote: Boolean(space?.machine || String(agent.address || "").includes("/")),
            }),
          )
          .child(
            div()
              .text_size(12)
              .when(isBlocked, (el) => el.font_semibold().text_color(t.blocked))
              .when(!isBlocked && isFocused, (el) => el.font_semibold().text_color(t.foreground))
              .when(!isBlocked && !isFocused, (el) => el.text_color(t.foreground))
              .child(label),
          )
          .when(Boolean(tele?.subagents > 0), (el) =>
            el.child(div().text_size(9.5).text_color(t.accent).flex_none().child(`+${tele.subagents}`)),
          )
          .when(Boolean(agentMachine), (el) =>
            el.child(
              div()
                .size(5)
                .rounded(3)
                .flex_none()
                .bg(mColor)
                .tooltip(`Remote · ${machineLabel(agentMachine)}`),
            ),
          ),
      )
          .when(Boolean(tele && tele.ctxPct !== null && tele.ctxPct > 0), (el) =>
            el.child(
              h_flex()
                .w_full()
                .h(2)
                .flex_none()
                .bg(t.border)
                .child(div().h_full().flex_grow(Math.max(1, tele.ctxPct)).flex_basis(0).bg(ctxColor))
                .when(tele.ctxPct < 100, (bar) => bar.child(div().h_full().flex_grow(100 - tele.ctxPct).flex_basis(0))),
            ),
          ),
    );
  });

  const sortLabels = { space: "Space", az: "A–Z", status: "Status", mru: "MRU", lru: "LRU" };
  const sortTips = {
    space: "Sort Cat Lounge: Grouped by Space (A–Z)",
    az: "Sort Cat Lounge: Alphabetical (A–Z)",
    status: "Sort Cat Lounge: Status (needs you first)",
    mru: "Sort Cat Lounge: Most recently used first",
    lru: "Sort Cat Lounge: Least recently used first",
  };

  const loungeCtrlBtn = (id, label, onClick, { tip = "", active = false, caret = false } = {}) =>
    h_flex()
      .id(id)
      .h(20)
      .px(6)
      .gap(3)
      .rounded(6)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(11)
      .when(active, (el) => el.bg(t.selected).text_color(t.foreground).font_medium())
      .when(!active, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click((e) => attempt(() => onClick(e)))
      .child(label)
      .when(caret, (el) => el.child(div().text_size(10).text_color(t.dim).child("▾")));

  return h_flex()
    .id("space-wall-cat-lounge")
    .size_full()
    .px(12)
    .gap(8)
    .items_center()
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .child(
      h_flex()
        .gap(2)
        .items_center()
        .flex_none()
        .child(
          loungeCtrlBtn(
            "wall-lounge-mode",
            attentionOnly ? `Needs attention ${visible.length}` : `All ${ag.length}`,
            (e) => openLoungeModeMenu(e?.position ?? null),
            {
              tip: attentionOnly ? "Filter Cat Lounge: Needs attention" : "Filter Cat Lounge: All live agents",
              active: attentionOnly,
              caret: true,
            },
          ),
        )
        .when(ag.length > 1, (el) =>
          el.child(
            loungeCtrlBtn(
              "wall-lounge-sort",
              sortLabels[loungeSort],
              (e) => openLoungeSortMenu(e?.position ?? null),
              { tip: sortTips[loungeSort], caret: true },
            ),
          ),
        )
        .when(ag.length > 0, (el) =>
          el.child(
            loungeCtrlBtn(
              "wall-lounge-browse",
              "≡ List",
              (e) => openLoungeListPopup(e?.position ?? null),
              { tip: `Open scrollable Quick Jump list of all ${ag.length} live agents` },
            ),
          ),
        )
        .child(div().w(1).h(12).mx(2).bg(t.border)),
    )
    .child(
      h_flex()
        .id("space-wall-lounge-strip")
        .flex_1()
        .min_w(0)
        .gap(4)
        .items_center()
        .overflow_x_scrollbar()
        .children(chips)
        .when(!chips.length, (el) =>
          el.child(
            div()
              .text_size(11)
              .text_color(t.dim)
              .child(attentionOnly && ag.length > 0 ? "All caught up — no agents need attention." : "All quiet — no live agents yet."),
          ),
        ),
    )
    .when(Boolean(renderQuotaPill(t, prefs)), (el) =>
      el.child(
        h_flex()
          .gap(6)
          .items_center()
          .flex_none()
          .child(div().w(1).h(14).bg(t.border))
          .child(renderQuotaPill(t, prefs)),
      ),
    );
}

function renderSpacePicker(view, p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const showMergeToggle = hasMergeableSpaces(sp);

  syncAgentOrder(slots, ag);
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
      ? "This tile"
      : isSplit
        ? slotIdx >= 0
          ? "Move here"
          : "Add here"
        : slotIdx >= 0
          ? `Swap #${slotIdx + 1}`
          : isAdd
            ? "Add here"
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
      ? companionAvatarEl(breed, urgent, 28, { pack: prefs.pack })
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
          .when(slotIdx < 0 && !isCurrent, (el) => el.bg(withAlpha(t.accent, "20")).text_color(t.accent))
          .when(slotIdx >= 0 && !isCurrent, (el) => el.bg(t.raised).text_color(t.muted))
          .when(isCurrent, (el) => el.bg("#00000000").text_color(t.dim))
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

  const fallbackNewName = view?.newSpacePlaceholder || suggestUniqueSpaceName(sp, focused()?.cwd || primarySpaceOfSlots(slots, sp));
  const newSpaceDraft = readInputDraft(view?.newSpaceInput);
  const pendingSpawn = isPendingSpawnLive(shared(PENDING_TAB_KEY), Date.now());
  const submitNewSpaceFromPicker = () =>
    startNewSpaceRequest(
      {
        slotTarget: p.slot,
        splitLeafId: isSplit ? p.splitLeafId : null,
        splitSide: isSplit ? p.splitSide : null,
      },
      readInputDraft(view?.newSpaceInput),
      fallbackNewName,
      spaces(),
      { onSubmitted: () => closeOverlay(p.overlay) },
    );
  if (view) view._submitNewSpace = submitNewSpaceFromPicker;

  return v_flex()
    .id("space-wall-picker")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          closeOverlay(p.overlay);
        }
      }),
    )
    .size_full()
    .bg(t.popover)
    .p(12)
    .gap(8)
    .child(
      v_flex()
        .gap(5)
        .pb(8)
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
        )
        .child(
          div()
            .text_size(11)
            .text_color(t.muted)
            .child("Pick an off-wall space to load it, an on-wall space to swap, or create one below."),
        )
        .child(
          div()
            .pt(2)
            .child(
              renderNewSpaceBar({
                idPrefix: "wall-picker",
                input: view?.newSpaceInput ?? null,
                draft: newSpaceDraft,
                placeholder: fallbackNewName,
                active: Boolean(view?.nameActive),
                pending: pendingSpawn,
                t,
                height: 28,
                submitTip: `Create space "${newSpaceDraft.trim() || fallbackNewName}" and add it to the wall`,
                onClear: (clickCx) => {
                  if (view?.newSpaceInput) {
                    view.newSpaceInput.set_value("");
                    view.newSpaceInput.focus();
                    view.nameActive = true;
                  }
                  clickCx?.notify();
                },
                onSubmit: submitNewSpaceFromPicker,
              }),
            ),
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
    ? companionAvatarEl("marmalade", blocked ? "blocked" : working ? "working" : "done", 18, { pack: prefs.pack })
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
    if (isPendingSpawnLive(shared(PENDING_TAB_KEY), Date.now())) {
      notify({ title: "Space Wall", body: "Still creating the previous tab or space — please wait a moment.", level: "info" });
      return;
    }
    const before = terminalsForSpace(targetSpace, ps, ag).map((i) => i.terminal);
    setShared(PENDING_TAB_KEY, {
      kind: "tab",
      slotIdx,
      slotKey: slotKeyOf(slotObj),
      spaceId: targetSpace.id,
      before,
      at: Date.now(),
    });
    closeOverlay(p.overlay);
    const args = { space: targetSpace.id, focus: false };
    if (targetFolder) args.folder = targetFolder;
    if (argv) args.argv = argv;
    run("tab.new", args);
  };

  const prefs = getPrefs();
  const yoloOn = Boolean(prefs.yolo);
  const yoloTone = t.blocked || t.ansi1;

  const row = (id, icon, name, onClick, hint = "", { badge = "", tip = "" } = {}) =>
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
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .child(icon)
      .child(div().flex_1().truncate().child(name))
      .when(Boolean(badge), (el) =>
        el.child(
          div()
            .px(5)
            .py(1)
            .rounded(4)
            .bg(withAlpha(yoloTone, "22"))
            .border(1)
            .border_color(withAlpha(yoloTone, "55"))
            .text_size(9.5)
            .font_semibold()
            .text_color(yoloTone)
            .child(badge),
        ),
      )
      .when(Boolean(hint), (el) => el.child(div().text_size(11).text_color(t.dim).child(hint)));

  const headerH = groupSpaces.length > 1 ? 54 : 30;
  const totalH = Math.min(460, headerH + 78 + Math.max(1, installed.length) * 30);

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
      if (agent) attempt(() => launchTab(applyYoloArgs(agent, yoloOn)));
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
    .child(
      h_flex()
        .px(9)
        .pt(6)
        .pb(2)
        .items_center()
        .justify_between()
        .child(div().text_size(10.5).font_semibold().text_color(t.dim).child("Start an agent"))
        .child(
          h_flex()
            .id("wall-nt-yolo")
            .h(20)
            .px(7)
            .gap(4)
            .rounded(99)
            .items_center()
            .cursor_pointer()
            .border(1)
            .when(yoloOn, (b) => b.bg(withAlpha(yoloTone, "26")).border_color(yoloTone).text_color(yoloTone).font_semibold())
            .when(!yoloOn, (b) => b.bg(t.raised).border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
            .text_size(10)
            .tooltip(
              yoloOn
                ? "YOLO ON — new agent tabs skip permission prompts (and Codex sandbox). Click to turn off"
                : "YOLO OFF — click to launch new agent tabs skipping permission prompts (and Codex sandbox)",
            )
            .on_mouse_down("left", stop)
            .on_click((_e, clickCx) => {
              setPrefs({ yolo: !yoloOn });
              clickCx.notify();
            })
            .child(yoloOn ? "⚡ YOLO ON" : "YOLO"),
        ),
    )
    .child(
      v_flex()
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .children(
          installed.map((a, i) => {
            const argv = applyYoloArgs(a, yoloOn);
            const hasYolo = yoloOn && yoloFlagsForAgent(a).length > 0;
            return row(
              `wall-nt-ag-${a.key}`,
              a.tint ? svg(a.icon).size(14).text_color(t.foreground) : image(a.icon).size(14),
              a.name,
              () => launchTab(argv),
              i < 9 ? String(i + 1) : "",
              { badge: hasYolo ? "yolo" : "", tip: argv.length ? argv.join(" ") : "" },
            );
          }),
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

function describeBranchLabel(node, slots, allSpaces) {
  if (!node) return "tile";
  const leaves = listTreeLeaves(node);
  const slotByKey = new Map((slots ?? []).map((s) => [slotKeyOf(s), s]));
  const names = [];
  for (const l of leaves) {
    const slot = slotByKey.get(l.slotKey);
    if (!slot) continue;
    if (slot.empty) {
      names.push("New tile");
    } else {
      const sp = allSpaces.find((s) => s.id === slot.spaceId);
      names.push(sp?.name || slot.name || "space");
    }
  }
  if (!names.length) return "tile";
  if (names.length <= 2) return names.join(" + ");
  return `${names[0]} + ${names.length - 1} more`;
}

// ── Docking: move a tile, or place a new one, by dragging it over the wall ───────
// One see-through layer above the terminals owns the whole gesture, so previews can cover tiles and the drag
// survives any relayout. The preview is a dry run of the real change: what lights up is what you get.

const DRAG_START_PX = 6;

function closeDockLayer() {
  const id = shared(DOCK_KEY);
  if (!id) return;
  setShared(DOCK_KEY, null);
  try {
    closeOverlay(id);
  } catch {}
}

function openWallLayer(layerProps) {
  closeActiveWallPopup();
  closeDockLayer();
  const id = openOverlay({ mod: WALL_ID, kind: "window", frame: "none", width: 1, height: 1, at: { x: 0, y: 0 }, props: layerProps });
  setShared(DOCK_KEY, id);
  return id;
}

function openDock({ fromLeafId = "", name = "", at = null } = {}) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) {
    notify({ title: "Space Wall", body: "Open Space Wall first to add a tile.", level: "info" });
    return;
  }
  if (!fromLeafId && saved.slots.length >= MAX_WALL_TILES) {
    notify({ title: "Space Wall", body: `The wall is full (${MAX_WALL_TILES} tiles). Remove one first.`, level: "warning" });
    return;
  }
  if (saved.maximizedKey) restoreFromMaximize();
  openWallLayer({ dock: true, fromLeafId, name, x: at?.x ?? null, y: at?.y ?? null });
}

// Title bars only notice that a drag began; the docking layer takes it from there.
function armTileDrag(view, e) {
  view.press = pointOf(e);
}

function disarmTileDrag(view) {
  view.press = null;
}

function trackTileDrag(view, e, leafId, name) {
  if (!view.press) return;
  if (e.pressed_button !== "left") {
    view.press = null;
    return;
  }
  const at = pointOf(e);
  if (Math.hypot(at.x - view.press.x, at.y - view.press.y) < DRAG_START_PX) return;
  view.press = null;
  openDock({ fromLeafId: leafId, name, at });
}

function tileNameOfLeaf(leafId, tree, slots) {
  const key = findSplitNode(tree, leafId)?.node?.slotKey;
  const slot = (slots ?? []).find((s) => slotKeyOf(s) === key);
  if (!slot) return "this tile";
  if (slot.empty) return "empty tile";
  return spaces().find((s) => s.id === slot.spaceId)?.name || slot.name || "this tile";
}

const DOCK_REASONS = {
  depth: "Too many nested splits here",
  limit: `The wall is full (${MAX_WALL_TILES} tiles)`,
  small: "No room here",
};
const CANVAS_LABELS = { left: "New column, far left", right: "New column, far right", top: "New row, along the top", bottom: "New row, along the bottom" };
const SIDE_LABELS = { left: "Left of", right: "Right of", top: "Above", bottom: "Below" };

/** Dry-run a drop: { ok, reason, rect, label, tree, slot } or null when there is nothing to do there. */
function planDock(tree, slots, hit, fromLeafId, bounds) {
  if (!hit || !tree) return null;
  const rectsOf = (tr) => computeTreeRects(tr, bounds.x, bounds.y, bounds.w, bounds.h, SEAM_PX).leaves;
  const canvasSide = hit.zone.startsWith("canvas-") ? hit.zone.slice(7) : "";
  const target = canvasSide ? null : rectsOf(tree).find((l) => l.id === hit.leafId);
  if (!canvasSide && !target) return null;
  const targetName = canvasSide ? "" : tileNameOfLeaf(hit.leafId, tree, slots);

  if (fromLeafId && hit.zone === "swap") {
    if (hit.leafId === fromLeafId) return null;
    const fromKey = findSplitNode(tree, fromLeafId)?.node?.slotKey;
    if (!fromKey) return null;
    return { ok: true, swap: true, rect: target, label: `Swap with ${targetName}`, tree: swapTreeSlotKeys(tree, fromKey, target.slotKey), slot: null };
  }

  // A new tile has nothing to swap with, so the middle of a tile splits it along its longer side.
  const side = canvasSide || (hit.zone === "swap" ? (target.w >= target.h ? "right" : "bottom") : hit.zone);
  let result;
  let slot = null;
  if (fromLeafId) {
    result = canvasSide ? moveLeafToOuterEdge(tree, fromLeafId, side) : moveLeafInTree(tree, fromLeafId, hit.leafId, side);
  } else {
    slot = makeEmptySlot(slots, { donorKey: canvasSide ? null : target.slotKey });
    result = canvasSide ? insertLeafAtOuterEdge(tree, side, slot.key) : insertLeafInTree(tree, hit.leafId, side, slot.key);
    if (result.ok) slot = { ...slot, restoreWeights: result.restoreWeights ?? null };
  }
  const label = canvasSide ? CANVAS_LABELS[side] : `${SIDE_LABELS[side]} ${targetName}`;
  if (!result.ok) {
    if (result.reason === "noop" || result.reason === "single") return null;
    return { ok: false, reason: DOCK_REASONS[result.reason] ?? "Can't go here", rect: hit.rect ?? halfRect(target ?? bounds, side), label };
  }
  const leafId = fromLeafId || result.leafId;
  const after = rectsOf(result.tree);
  const rect = after.find((l) => l.id === leafId);
  if (!rect) return null;
  // Refuse only what this drop itself would squeeze: tiles that were already small don't count.
  const before = new Map(rectsOf(tree).map((l) => [l.id, l]));
  const squeezed = after.some((l) => {
    const was = l.id === leafId ? null : before.get(l.id);
    return (l.w < MIN_TILE_W && !(was && was.w <= l.w + 1)) || (l.h < MIN_TILE_H && !(was && was.h <= l.h + 1));
  });
  if (squeezed) return { ok: false, reason: DOCK_REASONS.small, rect, label };
  return { ok: true, rect, label, tree: result.tree, slot };
}

function halfRect(r, side) {
  const w = side === "left" || side === "right" ? r.w / 2 : r.w;
  const h = side === "top" || side === "bottom" ? r.h / 2 : r.h;
  return { x: side === "right" ? r.x + r.w - w : r.x, y: side === "bottom" ? r.y + r.h - h : r.y, w, h };
}

function initDock(view, p, cx) {
  view.dock = { pos: p.x === null ? null : { x: p.x, y: p.y }, dragging: Boolean(p.fromLeafId), press: null, planKey: "", plan: null };
  view.returnTo = focused()?.terminal ?? null;
  view.handle = cx.focus_handle();
  view.handle.focus();
}

function closeLayerView(view, p) {
  if (view.closed) return;
  view.closed = true;
  if (shared(DOCK_KEY) === p.overlay) setShared(DOCK_KEY, null);
  closeOverlay(p.overlay);
  if (view.returnTo) run("pane.focus", { terminal: view.returnTo });
}

const DOCK_CARD_W = 300;
const DOCK_CARD_H = 92;
const DOCK_CHIP_H = 34;

function dockCardRect(bounds) {
  return { x: bounds.x + (bounds.w - DOCK_CARD_W) / 2, y: bounds.y + (bounds.h - DOCK_CARD_H) / 2, w: DOCK_CARD_W, h: DOCK_CARD_H };
}

const insideRect = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function updateDockPlan(view, p, x, y) {
  const saved = shared(STATE_KEY);
  const live = layout();
  const bounds = wallGridBounds(live, view.winH);
  const tree = currentSyncedTree(saved, live);
  const outerEdgePx = Math.max(28, Math.min(48, Math.round(Math.min(bounds.w, bounds.h) * 0.03)));
  const hit = hitTestDockDrop(tree, x, y, bounds, { fromLeafId: p.fromLeafId || null, gap: SEAM_PX, outerEdgePx });
  const key = hit ? `${hit.leafId}:${hit.zone}` : "";
  if (key === view.dock.planKey) return false;
  view.dock.planKey = key;
  view.dock.plan = planDock(tree, saved?.slots ?? [], hit, p.fromLeafId, bounds);
  return true;
}

function dropDock(view, p, x, y) {
  view.dock.planKey = ""; // plan again from the wall as it is now: a tile may have closed mid-drag
  view.dock.plan = null;
  updateDockPlan(view, p, x, y);
  const plan = view.dock.plan;
  if (plan && !plan.ok) {
    notify({ title: "Space Wall", body: `${plan.reason}. Try another edge.`, level: "warning" });
    if (!p.fromLeafId) {
      view.dock.dragging = false;
      view.dock.plan = null; // the card is back in the middle: no leftover red preview
      view.dock.planKey = "";
      return;
    }
  }
  closeLayerView(view, p);
  if (!plan?.ok) return;
  const saved = shared(STATE_KEY);
  applyWallSlots(plan.slot ? [...saved.slots, plan.slot] : saved.slots, {
    focusTerminal: view.returnTo ?? focused()?.terminal,
    preserveWeights: false,
    maximizedKey: null,
    splitTree: plan.tree,
    customTree: plan.swap ? saved.customTree : true,
    undoLabel: p.fromLeafId ? `move ${p.name || "tile"}` : "add tile",
  });
}

function renderDock(view, p) {
  const t = theme();
  const d = view.dock;
  if (!d) return div();
  const bounds = wallGridBounds(layout(), view.winH);
  const card = dockCardRect(bounds);
  const isNew = !p.fromLeafId;
  const title = isNew ? "New space" : p.name || "Tile";
  const plan = d.plan;
  const tone = plan && !plan.ok ? t.blocked : t.accent;

  const onMove = (e, moveCx) => {
    if (view.closed) return;
    const { x, y } = pointOf(e);
    const held = e.pressed_button === "left";
    if (d.dragging && !held) {
      // Released where no mouse-up reached us, such as outside the window.
      if (!isNew) return closeLayerView(view, p);
      d.dragging = false;
    }
    if (d.press && !d.dragging && Math.hypot(x - d.press.x, y - d.press.y) >= DRAG_START_PX) d.dragging = true;
    d.pos = { x, y };
    if (!d.dragging && insideRect(card, x, y)) {
      if (d.planKey) {
        d.planKey = "";
        d.plan = null;
        moveCx.notify();
      }
      return;
    }
    const changed = updateDockPlan(view, p, x, y);
    if (changed || d.dragging) moveCx.notify();
  };

  const onUp = (e, upCx) => {
    if (view.closed) return;
    const { x, y } = pointOf(e);
    const press = d.press;
    d.press = null;
    if (d.dragging) {
      dropDock(view, p, x, y);
    } else if (press && !insideRect(card, press.x, press.y)) {
      dropDock(view, p, x, y); // a plain click on a spot places it there; off the wall it cancels
    }
    if (!view.closed) upCx.notify();
  };

  // The tile being moved, dimmed where it still is.
  const saved = shared(STATE_KEY);
  const source =
    isNew || !saved?.splitTree
      ? null
      : computeTreeRects(currentSyncedTree(saved, layout()), bounds.x, bounds.y, bounds.w, bounds.h, SEAM_PX).leaves.find((l) => l.id === p.fromLeafId);

  const edgeHint = (side) => {
    const vertical = side === "left" || side === "right";
    const len = Math.min(160, (vertical ? bounds.h : bounds.w) * 0.24);
    const el = div().absolute().rounded(3).bg(withAlpha(t.accent, "88"));
    return vertical
      ? el.w(5).h(len).top(bounds.y + (bounds.h - len) / 2).left(side === "left" ? bounds.x + 3 : bounds.x + bounds.w - 8)
      : el.h(5).w(len).left(bounds.x + (bounds.w - len) / 2).top(side === "top" ? bounds.y + 3 : bounds.y + bounds.h - 8);
  };

  const preview = () =>
    div()
      .id("wall-dock-preview")
      .absolute()
      .left(plan.rect.x)
      .top(plan.rect.y)
      .w(plan.rect.w)
      .h(plan.rect.h)
      .rounded(10)
      .bg(withAlpha(tone, "33"))
      .border(2)
      .border_color(tone)
      .flex()
      .items_center()
      .justify_center()
      .child(
        div()
          .px(12)
          .py(6)
          .rounded(8)
          .bg(tone)
          .text_color(contrastTextOn(tone))
          .text_size(13)
          .font_semibold()
          .max_w(Math.max(100, plan.rect.w - 16))
          .truncate()
          .child(plan.ok ? plan.label : plan.reason),
      );

  const chip = () =>
    h_flex()
      .absolute()
      .left(Math.max(4, Math.min(d.pos.x + 14, (Number(shared(SIZE_KEY)?.width) || 1280) / zoomOf() - 240)))
      .top(view.winH && d.pos.y + 14 + DOCK_CHIP_H > view.winH - 4 ? d.pos.y - DOCK_CHIP_H - 10 : d.pos.y + 14)
      .h(DOCK_CHIP_H)
      .px(12)
      .gap(7)
      .items_center()
      .rounded(9)
      .bg(t.popover)
      .border(1)
      .border_color(t.accent)
      .shadow_lg()
      .child(wallIcon("grip", 13).text_color(t.accent))
      .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(title))
      .child(div().text_size(11).text_color(t.muted).child(plan ? "Esc cancels" : "let go here to cancel"));

  const bigCard = () =>
    v_flex()
      .id("wall-dock-card")
      .absolute()
      .left(card.x)
      .top(card.y)
      .w(card.w)
      .h(card.h)
      .px(16)
      .gap(6)
      .justify_center()
      .rounded(12)
      .bg(t.popover)
      .border(1)
      .border_color(t.accent)
      .shadow_lg()
      .cursor_grab()
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(wallIcon("grip", 15).text_color(t.accent))
          .child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground).child(title))
          .child(div().px(6).py(1).rounded(5).border(1).border_color(t.border).text_size(10.5).text_color(t.muted).child("Esc")),
      )
      .child(div().text_size(12).text_color(t.muted).child("Drag me to a tile or an edge, or just click a spot."));

  return div()
    .id("wall-dock-layer")
    .relative()
    .size_full()
    .on_size_change((size, sizeCx) => {
      const winH = size.height / zoomOf();
      if (view.winH === winH) return;
      view.winH = winH;
      sizeCx.notify();
    })
    .track_focus(view.handle)
    .bg(isNew ? withAlpha(t.background, "40") : "#00000000")
    .when(d.dragging, (el) => el.cursor_grabbing())
    .on_key_down((e, keyCx) => {
      if (e.key !== "escape") return;
      keyCx.stop_propagation();
      attempt(() => closeLayerView(view, p));
    })
    .on_mouse_down("left", (e, downCx) => {
      downCx.stop_propagation();
      d.press = pointOf(e);
    })
    .on_window_mouse_move((e, moveCx) => attempt(() => onMove(e, moveCx)))
    .on_window_mouse_up("left", (e, upCx) => attempt(() => onUp(e, upCx)))
    .when(Boolean(source), (el) =>
      el.child(
        div()
          .absolute()
          .left(source.x)
          .top(source.y)
          .w(source.w)
          .h(source.h)
          .rounded(10)
          .bg(withAlpha(t.background, "99"))
          .border(1)
          .border_dashed()
          .border_color(t.accent),
      ),
    )
    .children(["left", "right", "top", "bottom"].map(edgeHint))
    .when(Boolean(plan), (el) => el.child(preview()))
    .when(isNew && !d.dragging, (el) => el.child(bigCard()))
    .when(d.dragging && Boolean(d.pos), (el) => el.child(chip()));
}

// ── Borders: grab any border or corner; only what has to move moves, and it snaps to its neighbors ──

function resolveSeamAt(runId, index, x, y, { chain = false, corner = false } = {}) {
  const saved = shared(STATE_KEY);
  const live = layout();
  if (!saved?.slots?.length || saved.maximizedKey || !findNode(live, WALL_ID)) return null;
  const from = currentSyncedTree(saved, live);
  const bounds = wallGridBounds(live);
  const base = { from, bounds, saved, refactored: false };
  if (corner) {
    const at = hitTestCornerHandle(from, x, y, bounds, { gap: SEAM_PX, radiusPx: CORNER_PX });
    const res = at ? resolveCornerDrag(from, at, { bounds, gap: SEAM_PX }) : null;
    if (res?.ok && res.vHandles.length && res.hHandles.length) {
      const seams = [...res.vHandles, ...res.hHandles].map((h) => ({ runId: h.runId, index: h.index }));
      return { ...base, corner: true, tree: from, seams, segments: res.segments };
    }
  }
  const res = resolveSeamDrag(from, runId, index, { px: x, py: y, bounds, gap: SEAM_PX, chain: Boolean(chain) });
  if (!res?.ok) return null;
  return { ...base, corner: false, tree: res.tree, seams: [{ runId: res.runId, index: res.index }], segments: res.segments, refactored: res.tree !== from };
}

// Smallest a branch can get along one axis before some tile inside it drops under its minimum.
function minBranchPx(node, dir) {
  if (node.kind === "leaf") return dir === "row" ? MIN_TILE_W : MIN_TILE_H;
  const kids = node.children.map((c) => minBranchPx(c, dir));
  if (node.dir !== dir) return Math.max(...kids);
  const total = node.children.reduce((sum, c) => sum + (c.weight || 1), 0);
  return Math.max(...kids.map((k, i) => (k * total) / (node.children[i].weight || 1))) + SEAM_PX * (kids.length - 1);
}

function branchSpanPx(node, leaves, dir) {
  const ids = new Set(listTreeLeaves(node).map((l) => l.id));
  const boxes = leaves.filter((b) => ids.has(b.id));
  const lo = Math.min(...boxes.map((b) => (dir === "row" ? b.x : b.y)));
  const hi = Math.max(...boxes.map((b) => (dir === "row" ? b.x + b.w : b.y + b.h)));
  return hi - lo;
}

function initSeamDrag(view, p, cx) {
  view.seam = null;
  view.returnTo = focused()?.terminal ?? null;
  view.handle = cx.focus_handle();
  view.handle.focus();
}

function beginSeamDrag(view, p) {
  const res = resolveSeamAt(p.runId, p.index, p.atX, p.atY, p);
  if (!res) return null;
  if (res.refactored) {
    applyWallSlots(res.saved.slots, {
      focusTerminal: view.returnTo,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: res.tree,
      customTree: true,
      undoLabel: "resize",
    });
  } else {
    pushUndoSnapshot("resize", res.saved, layout());
  }
  const { bounds } = res;
  const { leaves, splitters } = computeTreeRects(res.tree, bounds.x, bounds.y, bounds.w, bounds.h, SEAM_PX);
  const nodeId = (n) => (n.kind === "run" ? `${WALL_ID}-run-${n.id}` : `${WALL_ID}-leaf-${n.id}`);
  // One entry per direction that moves: a plain border has one, a corner has both.
  const axes = [];
  for (const { runId, index } of res.seams) {
    const run = findSplitNode(res.tree, runId)?.node;
    const a = run?.children?.[index];
    const b = run?.children?.[index + 1];
    const line = splitters.find((s) => s.runId === runId && s.index === index);
    if (!a || !b || !line) continue;
    const { dir } = run;
    const aPx = branchSpanPx(a, leaves, dir);
    const bPx = branchSpanPx(b, leaves, dir);
    let axis = axes.find((x) => x.dir === dir);
    if (!axis) {
      const center = dir === "row" ? line.x + SEAM_PX / 2 : line.y + SEAM_PX / 2;
      axis = { dir, center, delta: 0, min: -Infinity, max: Infinity, freed: false, guides: [], handles: [] };
      axes.push(axis);
    }
    axis.handles.push({ runId, index, aId: nodeId(a), bId: nodeId(b), pair: (a.weight || 1) + (b.weight || 1), aPx, bPx });
    // Already smaller than the minimum? Then it may stay put, but not shrink further.
    axis.min = Math.max(axis.min, Math.min(0, minBranchPx(a, dir) - aPx));
    axis.max = Math.min(axis.max, Math.max(0, bPx - minBranchPx(b, dir)));
  }
  return axes.length ? { res, axes, tree: cloneSplitTree(res.tree) } : null;
}

// Where one axis should go for a pointer that moved `raw` px: clamped, then pulled onto a neighbor's border.
function aimAxis(s, axis, raw, free) {
  const clamp = (v) => Math.max(axis.min, Math.min(axis.max, v));
  let delta = clamp(raw);
  axis.guides = [];
  if (Math.abs(raw) > SNAP_PX) axis.freed = true;
  if (free) return delta;
  const { runId, index } = axis.handles[0];
  const snap = snapBorderDrag(s.res.tree, runId, index, axis.center + delta, {
    bounds: s.res.bounds,
    gap: SEAM_PX,
    snapPx: SNAP_PX,
    ignore: axis.handles, // a corner's own other half is no target
  });
  if (!snap.snapped) return delta;
  const snapped = snap.snapTargetPx - axis.center;
  // Starting out lined up must not hold the border back.
  if (Math.abs(snapped) < 2 && !axis.freed) return delta;
  if (clamp(snapped) !== snapped) return delta;
  axis.guides = snap.guideSegments;
  return snapped;
}

function moveAxis(s, axis, delta) {
  if (delta === axis.delta) return false;
  axis.delta = delta;
  for (const h of axis.handles) {
    const aWeight = Math.max(1, (h.pair * (h.aPx + delta)) / (h.aPx + h.bPx));
    const bWeight = Math.max(1, h.pair - aWeight);
    run("layout.resize", { id: h.aId, weight: aWeight / SPLIT_UNIT });
    run("layout.resize", { id: h.bId, weight: bWeight / SPLIT_UNIT });
    const kids = findSplitNode(s.tree, h.runId)?.node?.children;
    if (kids?.[h.index + 1]) {
      kids[h.index].weight = aWeight;
      kids[h.index + 1].weight = bWeight;
    }
  }
  return true;
}

function finishSeamDrag(view, p, cancel) {
  const s = view.seam;
  closeLayerView(view, p);
  if (!s) return;
  if (cancel) {
    applyWallSlots(s.res.saved.slots, {
      focusTerminal: view.returnTo,
      preserveWeights: false,
      maximizedKey: null,
      splitTree: s.res.from,
      customTree: s.res.saved.customTree,
    });
    const hist = getHistory();
    setShared(HISTORY_KEY, { undo: hist.undo.slice(0, -1), redo: hist.redo });
    return;
  }
  // Save what the drag itself computed: right after a quick flick, layout() can still be the one from before it.
  const saved = shared(STATE_KEY);
  if (saved?.slots?.length && findNode(layout(), WALL_ID)) setShared(STATE_KEY, { ...saved, splitTree: s.tree });
}

function renderSeamDrag(view, p) {
  const t = theme();
  const s = view.seam;
  const isRow = p.dir === "row";
  const top = view.winH ? wallGridBounds(layout(), view.winH).y - wallGridBounds().y : 0;

  const onMove = (e, moveCx) => {
    if (view.closed) return;
    if (e.pressed_button !== "left") return finishSeamDrag(view, p, false);
    if (!view.seam) {
      view.seam = beginSeamDrag(view, p);
      if (!view.seam) return closeLayerView(view, p);
    }
    const d = view.seam;
    let changed = false;
    const at = pointOf(e);
    for (const axis of d.axes) {
      const raw = Math.round(axis.dir === "row" ? at.x - p.x : at.y - p.y);
      const guides = axis.guides.length;
      if (moveAxis(d, axis, aimAxis(d, axis, raw, Boolean(e.modifiers?.alt)))) changed = true;
      if (guides !== axis.guides.length) changed = true;
    }
    if (changed) moveCx.notify();
  };

  // Drawn from the resized tree itself, so the highlight always sits on the real border.
  const b = s?.res.bounds;
  const lines = s
    ? computeTreeRects(s.tree, b.x, b.y, b.w, b.h, SEAM_PX).splitters.filter((x) => s.res.seams.some((m) => m.runId === x.runId && m.index === x.index))
    : [];
  const guides = s ? s.axes.flatMap((axis) => axis.guides) : [];

  return div()
    .id("wall-seam-layer")
    .relative()
    .size_full()
    .on_size_change((size, sizeCx) => {
      const winH = size.height / zoomOf();
      if (view.winH === winH) return;
      view.winH = winH;
      sizeCx.notify();
    })
    .track_focus(view.handle)
    .when(Boolean(p.corner), (el) => el.cursor_move())
    .when(!p.corner && isRow, (el) => el.cursor_col_resize())
    .when(!p.corner && !isRow, (el) => el.cursor_row_resize())
    .on_key_down((e, keyCx) => {
      if (e.key !== "escape") return;
      keyCx.stop_propagation();
      attempt(() => finishSeamDrag(view, p, true));
    })
    .on_mouse_down("left", stop)
    .on_window_mouse_move((e, moveCx) => attempt(() => onMove(e, moveCx)))
    .on_window_mouse_up("left", () => attempt(() => finishSeamDrag(view, p, false)))
    .children(guides.map((g) => div().absolute().left(g.x).top(g.y + top).w(g.w).h(g.h).bg(t.working)))
    .children(
      lines.map((line) => {
        const el = div().absolute().rounded(2).bg(guides.length ? t.working : t.accent);
        return line.dir === "row"
          ? el.left(line.x + SEAM_PX / 2 - 1.5).top(line.y + top).w(3).h(line.h)
          : el.top(line.y + top + SEAM_PX / 2 - 1.5).left(line.x).h(3).w(line.w);
      }),
    );
}

// The parts of `segments` that run along this seam bar, as offsets from its start.
function segmentsOnBar(bar, segments, isRow) {
  if (!bar) return [];
  const out = [];
  for (const seg of segments ?? []) {
    const cross = isRow ? seg.x + (seg.w || 0) / 2 : seg.y + (seg.h || 0) / 2;
    const barCross = isRow ? bar.x + bar.w / 2 : bar.y + bar.h / 2;
    if (Math.abs(cross - barCross) > SEAM_PX) continue;
    const from = Math.max(isRow ? seg.y : seg.x, isRow ? bar.y : bar.x);
    const to = Math.min(isRow ? seg.y + seg.h : seg.x + seg.w, isRow ? bar.y + bar.h : bar.x + bar.w);
    if (to - from > 1) out.push({ at: from - (isRow ? bar.y : bar.x), len: to - from });
  }
  return out;
}

function seamBarRect(p) {
  const saved = shared(STATE_KEY);
  if (!saved?.splitTree) return null;
  const b = wallGridBounds();
  const tree = currentSyncedTree(saved, layout());
  const sp = computeTreeRects(tree, b.x, b.y, b.w, b.h, SEAM_PX).splitters.find((x) => x.runId === p.runId && x.index === p.index);
  if (!sp) return null;
  return p.dir === "row" ? { x: sp.x, y: sp.y, w: SEAM_PX, h: sp.h } : { x: sp.x, y: sp.y, w: sp.w, h: SEAM_PX };
}

function renderSeamBar(view, p) {
  const t = theme();
  const isRow = p.dir === "row";
  const segments = shared(SEAM_HOVER_KEY);
  const lit = Array.isArray(segments) && segments.length ? segmentsOnBar(seamBarRect(p), segments, isRow) : [];

  const onWall = (e) => {
    const bar = seamBarRect(p);
    const at = pointOf(e);
    // Within the bar, whatever its own origin: the wall may sit below a title bar.
    const inBar = e.local_position ? e.local_position.y / zoomOf() : null;
    return { atX: at.x, atY: bar && inBar !== null ? bar.y + inBar : at.y };
  };

  const showHover = (e, moveCx) => {
    const chain = Boolean(e.modifiers?.shift);
    const at = isRow ? pointOf(e).y : pointOf(e).x;
    if (view.hoverAt && view.hoverAt.chain === chain && Math.abs(view.hoverAt.at - at) < 4) return;
    view.hoverAt = { at, chain };
    const { atX, atY } = onWall(e);
    const res = resolveSeamAt(p.runId, p.index, atX, atY, { chain, corner: !chain });
    const next = res?.segments ?? null;
    if (JSON.stringify(next) !== JSON.stringify(shared(SEAM_HOVER_KEY) ?? null)) setShared(SEAM_HOVER_KEY, next);
    if (view.onCorner !== Boolean(res?.corner)) {
      view.onCorner = Boolean(res?.corner);
      moveCx.notify();
    }
  };

  return div()
    .id(`wall-seam-${p.runId}-${p.index}`)
    .relative()
    .size_full()
    .bg("#00000000")
    .when(Boolean(view.onCorner), (el) => el.cursor_move())
    .when(!view.onCorner && isRow, (el) => el.cursor_col_resize())
    .when(!view.onCorner && !isRow, (el) => el.cursor_row_resize())
    .on_hover((h) => {
      if (h) return;
      view.hoverAt = null;
      view.onCorner = false;
      if (shared(SEAM_HOVER_KEY)) setShared(SEAM_HOVER_KEY, null);
    })
    .on_mouse_move((e, moveCx) => {
      if (!e.pressed_button) attempt(() => showHover(e, moveCx));
    })
    .on_mouse_down("right", (e, downCx) => {
      downCx.stop_propagation();
      openOverlay({ mod: WALL_ID, kind: "popup", width: 236, at: e.position, props: { seamMerge: true, runId: p.runId, index: p.index, ...onWall(e) } });
    })
    .on_mouse_down("left", (e, downCx) => {
      downCx.stop_propagation();
      const chain = Boolean(e.modifiers?.shift);
      const at = onWall(e);
      if (e.click_count === 2) {
        view.press = null;
        attempt(() => {
          const res = resolveSeamAt(p.runId, p.index, at.atX, at.atY, { chain });
          if (res) snapSeamHalf(res);
        });
        return;
      }
      const corner = !chain && Boolean(resolveSeamAt(p.runId, p.index, at.atX, at.atY, { corner: true })?.corner);
      view.press = { ...pointOf(e), ...at, chain, corner };
    })
    .on_window_mouse_move((e) => {
      const press = view.press;
      if (!press) return;
      if (e.pressed_button !== "left") {
        view.press = null;
        return;
      }
      const now = pointOf(e);
      const dx = Math.abs(now.x - press.x);
      const dy = Math.abs(now.y - press.y);
      if ((press.corner ? Math.max(dx, dy) : isRow ? dx : dy) < 3) return;
      view.press = null;
      attempt(() => {
        setShared(SEAM_HOVER_KEY, null);
        openWallLayer({ seamDrag: true, runId: p.runId, index: p.index, dir: p.dir, ...press });
      });
    })
    .on_window_mouse_up("left", () => {
      view.press = null;
    })
    .children(
      lit.map((seg) =>
        isRow
          ? div().absolute().left(SEAM_PX / 2 - 1).w(2).top(seg.at).h(seg.len).rounded(1).bg(t.accent)
          : div().absolute().top(SEAM_PX / 2 - 1).h(2).left(seg.at).w(seg.len).rounded(1).bg(t.accent),
      ),
    );
}

function renderPanelSash(view) {
  const t = theme();
  const live = Boolean(view.hovered || view.press);
  const finish = (cx) => {
    if (!view.press) return;
    if (view.press.px !== view.press.from) setShared(PANEL_W_KEY, view.press.px);
    view.press = null;
    cx.notify();
  };
  return h_flex()
    .id("panel-sash")
    .size_full()
    .items_center()
    .justify_center()
    .cursor_col_resize()
    .tooltip("Drag to resize · Double-click to reset")
    .on_hover((h, hoverCx) => {
      if (view.hovered === h) return;
      view.hovered = h;
      hoverCx.notify();
    })
    .on_mouse_down("left", (e, downCx) => {
      downCx.stop_propagation();
      if (e.click_count === 2) {
        view.press = null;
        setShared(PANEL_W_KEY, null);
        run("layout.resize", { id: "panel", px: clampPanelPx(PANEL_DEFAULT_PX) });
        return;
      }
      const from = Number(findNode(layout(), "panel")?.size?.px) || PANEL_DEFAULT_PX;
      view.press = { x: pointOf(e).x, from, px: from };
      downCx.notify();
    })
    .on_window_mouse_move((e, moveCx) => {
      const press = view.press;
      if (!press) return;
      if (e.pressed_button !== "left") return finish(moveCx);
      const px = clampPanelPx(press.from - (pointOf(e).x - press.x));
      if (px === press.px) return;
      press.px = px;
      run("layout.resize", { id: "panel", px });
    })
    .on_window_mouse_up("left", (_e, upCx) => finish(upCx))
    .child(
      div()
        .h_full()
        .w(live ? 3 : 1)
        .rounded(2)
        .bg(live ? t.accent : t.border),
    );
}

function renderSeamMergeMenu(p) {
  const t = theme();
  const saved = shared(STATE_KEY);
  const allSpaces = spaces();
  const synced = currentSyncedTree(saved, layout());
  const hit = findSplitNode(synced, p.runId);
  if (!hit || hit.node.kind !== "run") {
    return div().bg(t.popover).p(8).text_size(11.5).text_color(t.muted).child("Seam no longer active.");
  }
  const aChild = hit.node.children?.[p.index];
  const bChild = hit.node.children?.[p.index + 1];
  if (!aChild || !bChild) {
    return div().bg(t.popover).p(8).text_size(11.5).text_color(t.muted).child("Seam no longer active.");
  }
  const aLabel = describeBranchLabel(aChild, saved.slots, allSpaces);
  const bLabel = describeBranchLabel(bChild, saved.slots, allSpaces);
  const isRow = hit.node.dir === "row";

  const actionBtn = (id, glyph, label, onClick) =>
    h_flex()
      .id(id)
      .h(28)
      .px(8)
      .gap(6)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .text_size(11.5)
      .text_color(t.foreground)
      .hover((s) => s.bg(withAlpha(t.accent, "22")).text_color(t.accent))
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          onClick();
        }),
      )
      .child(glyph)
      .child(label);

  const evenOut = () => {
    const res = resolveSeamAt(p.runId, p.index, p.atX, p.atY);
    if (res) snapSeamHalf(res);
  };

  const choiceBtn = (id, keepSide, keepLabel, dropLabel, glyph) =>
    h_flex()
      .id(id)
      .h(30)
      .px(8)
      .gap(6)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .text_size(11.5)
      .text_color(t.foreground)
      .hover((s) => s.bg(withAlpha(t.accent, "22")).text_color(t.accent))
      .tooltip(`Expand ${keepLabel} and hide ${dropLabel} (sessions keep running; Undo restores)`)
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          mergeAcrossSeam(p.runId, p.index, keepSide, `keep ${keepLabel}`);
        }),
      )
      .child(div().text_size(11).text_color(t.accent).child(glyph))
      .child(div().flex_1().min_w(0).truncate().child(`Keep ${keepLabel}`));

  return v_flex()
    .id("space-wall-seam-merge")
    .w_full()
    .h(168)
    .bg(t.popover)
    .p(7)
    .gap(4)
    .child(actionBtn("wall-sm-swap", wallIcon(isRow ? "swap-h" : "swap-v", 12).text_color(t.accent), "Swap the two sides", () => swapAcrossSeam(p.runId, p.index)))
    .child(actionBtn("wall-sm-even", div().text_size(12).text_color(t.accent).child("="), "Even out 50/50", evenOut))
    .child(
      div()
        .pt(3)
        .px(4)
        .pb(3)
        .border_b(1)
        .border_color(t.border)
        .text_size(10.5)
        .font_semibold()
        .text_color(t.muted)
        .child("Merge (hidden sessions keep running)"),
    )
    .child(choiceBtn("wall-sm-keep-a", "a", aLabel, bLabel, isRow ? "←" : "↑"))
    .child(choiceBtn("wall-sm-keep-b", "b", bLabel, aLabel, isRow ? "→" : "↓"));
}

function primarySpaceOfSlots(slots, sp) {
  const first = (slots ?? []).find((s) => !s?.empty && s?.spaceId);
  return first ? (sp ?? []).find((x) => x.id === first.spaceId)?.name || "" : "";
}

function renderEmptyTile(view, p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const emptyKey = p.emptyKey || slotKeyOf(slots[Number(p.slot)]);
  const leafId = p.leafId || findLeafBySlotKey(saved?.splitTree, emptyKey)?.id || "";

  const onWallSpaceKeys = new Set(slots.filter((s) => !s.empty && !s.perTerminal).map((s) => slotKeyOf(s)));
  const onWallTerms = new Set(slots.filter((s) => !s.empty && s.terminal).map((s) => s.terminal));

  // Build clickable off-wall space candidates
  const offWall = [];
  if (prefs.merge) {
    for (const g of groupSpacesForWall(sp, { mergeByName: true })) {
      if (onWallSpaceKeys.has(g.key)) continue;
      const items = terminalsForGroup(g.spaces, ps, ag);
      if (!items.length) continue;
      offWall.push({
        key: g.key,
        name: g.name,
        spaceIds: g.spaceIds,
        lead: leadTerminalForGroup(g.spaces, ps, ag),
        primary: g.spaces[0],
        urgent: groupUrgentStatus(g.spaces, items),
        machines: g.machines,
      });
    }
  } else {
    for (const s of sp) {
      if (onWallSpaceKeys.has(s.id)) continue;
      const items = terminalsForSpace(s, ps, ag);
      if (!items.length) continue;
      offWall.push({
        key: s.id,
        name: s.name,
        spaceIds: [s.id],
        lead: leadTerminalForGroup([s], ps, ag),
        primary: s,
        urgent: groupUrgentStatus([s], items),
        machines: [s.machine || null],
      });
    }
  }

  // Build clickable sibling tabs from currently on-wall spaces (uncapped — Empty Tile scrolls cleanly; agents first!)
  const siblingTabs = [];
  const seenTabTerms = new Set();
  for (const s of slots) {
    if (s.empty || s.perTerminal) continue;
    const gSpaces = resolveSlotSpaces(s, sp);
    const items = terminalsForGroup(gSpaces, ps, ag).map((it) => labelTab(it, labels));
    const spaceName = gSpaces[0]?.name ?? s.name ?? "space";
    for (const it of items) {
      if (!it.terminal || onWallTerms.has(it.terminal) || seenTabTerms.has(it.terminal)) continue;
      seenTabTerms.add(it.terminal);
      siblingTabs.push({
        item: it,
        spaceName,
        spaceIds: gSpaces.map((x) => x.id),
        primarySpaceId: it.spaceId ?? gSpaces[0]?.id ?? s.spaceId,
      });
    }
  }
  siblingTabs.sort((a, b) => Number(Boolean(b.item.isAgent)) - Number(Boolean(a.item.isAgent)));

  const canCancel = slots.length > 1 && Boolean(leafId);

  const spaceBtn = (entry, idx) => {
    const { hex: accent, breed } = spaceColorInfo(entry.primary);
    const avatar = prefs.cats
      ? companionAvatarEl(breed, entry.urgent, 20, { pack: prefs.pack })
      : h_flex()
          .size(16)
          .rounded(4)
          .bg(accent)
          .items_center()
          .justify_center()
          .flex_none()
          .text_size(9.5)
          .font_bold()
          .text_color("#ffffff")
          .child(spaceGlyph(entry.name));
    return h_flex()
      .id(`wall-emp-sp-${idx}`)
      .h(30)
      .px(10)
      .gap(6)
      .rounded(7)
      .bg(t.raised)
      .border(1)
      .border_color(t.border)
      .items_center()
      .cursor_pointer()
      .text_size(11.5)
      .font_medium()
      .text_color(t.foreground)
      .hover((s) => s.bg(withAlpha(t.accent, "22")).border_color(t.accent))
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          const nextSlot = {
            key: entry.key,
            name: entry.name,
            spaceId: entry.spaceIds[0],
            spaceIds: entry.spaceIds,
            terminal: entry.lead,
          };
          fillEmptyTile(emptyKey, leafId, nextSlot, `fill tile with ${entry.name}`);
        }),
      )
      .child(avatar)
      .child(div().truncate().max_w(140).child(entry.name))
      .children(entry.machines.filter(Boolean).map((m) => machineChip(m, dark, true)));
  };

  const tabBtn = (entry, idx) => {
    const iconEl = programIcon(t, entry.item.program, 11);
    return h_flex()
      .id(`wall-emp-tb-${idx}`)
      .h(26)
      .px(8)
      .gap(5)
      .rounded(6)
      .bg(t.chrome)
      .border(1)
      .border_color(t.border)
      .items_center()
      .cursor_pointer()
      .text_size(11)
      .text_color(t.foreground)
      .hover((s) => s.bg(withAlpha(t.accent, "20")).border_color(t.accent))
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          const nextSlot = {
            key: `term:${entry.item.terminal}`,
            name: entry.spaceName,
            spaceId: entry.primarySpaceId,
            spaceIds: entry.spaceIds,
            terminal: entry.item.terminal,
            perTerminal: true,
          };
          fillEmptyTile(emptyKey, leafId, nextSlot, `fill tile with ${entry.item.tabName}`);
        }),
      )
      .child(statusBadge(t, entry.item.status, true))
      .when(Boolean(iconEl), (el) => el.child(iconEl))
      .child(div().font_medium().child(entry.item.tabName))
      .child(div().text_size(10).text_color(t.dim).child(`· ${entry.spaceName}`));
  };

  const fallbackNewName = view?.newSpacePlaceholder || suggestUniqueSpaceName(sp, focused()?.cwd || primarySpaceOfSlots(slots, sp));
  const newSpaceDraft = readInputDraft(view?.newSpaceInput);
  const pendingSpawn = isPendingSpawnLive(shared(PENDING_TAB_KEY), Date.now());
  const submitNewSpaceFromEmpty = () =>
    startNewSpaceRequest(
      { emptyKey, leafId },
      readInputDraft(view?.newSpaceInput),
      fallbackNewName,
      spaces(),
    );
  if (view) view._submitNewSpace = submitNewSpaceFromEmpty;

  return v_flex()
    .id(`wall-empty-tile-${emptyKey}`)
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape" && view.nameActive) {
          keyCx.stop_propagation();
          view.newSpaceInput?.blur();
          view.nameActive = false;
          keyCx.notify();
        }
      }),
    )
    .size_full()
    .bg(t.background)
    .child(
      h_flex()
        .h(34)
        .px(10)
        .items_center()
        .justify_between()
        .bg(withAlpha(t.accent, "12"))
        .when(canCancel, (el) =>
          el
            .id(`wall-empty-head-${emptyKey}`)
            .cursor_grab()
            .on_mouse_down("left", (e) => armTileDrag(view, e))
            .on_window_mouse_move((e) => attempt(() => trackTileDrag(view, e, leafId, "New tile")))
            .on_window_mouse_up("left", () => disarmTileDrag(view)),
        )
        .border_b(1)
        .border_color(t.border)
        .flex_none()
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(
              prefs.cats
                ? companionAvatarEl("mochi", "idle", 18, { pack: prefs.pack })
                : div().size(14).rounded(4).bg(withAlpha(t.accent, "33")).flex_none(),
            )
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .text_color(t.accent)
                .child("New tile"),
            ),
        )
        .child(
          h_flex()
            .gap(4)
            .items_center()
            .when(Boolean(leafId), (el) =>
              el
                .child(
                  h_flex()
                    .id(`wall-emp-sr-${emptyKey}`)
                    .h(22)
                    .px(7)
                    .rounded(5)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .items_center()
                    .cursor_pointer()
                    .text_size(10.5)
                    .text_color(t.muted)
                    .hover((s) => s.bg(withAlpha(t.accent, "20")).border_color(t.accent).text_color(t.accent))
                    .tooltip("Split this empty tile horizontally (side-by-side)")
                    .on_mouse_down("left", stop)
                    .on_click(() => attempt(() => splitEmptyLeaf(leafId, "right")))
                    .child("+ →"),
                )
                .child(
                  h_flex()
                    .id(`wall-emp-sb-${emptyKey}`)
                    .h(22)
                    .px(7)
                    .rounded(5)
                    .bg(t.raised)
                    .border(1)
                    .border_color(t.border)
                    .items_center()
                    .cursor_pointer()
                    .text_size(10.5)
                    .text_color(t.muted)
                    .hover((s) => s.bg(withAlpha(t.accent, "20")).border_color(t.accent).text_color(t.accent))
                    .tooltip("Split this empty tile vertically (stacked, e.g. 2×2|2×1)")
                    .on_mouse_down("left", stop)
                    .on_click(() => attempt(() => splitEmptyLeaf(leafId, "bottom")))
                    .child("+ ↓"),
                ),
            )
            .when(canCancel, (el) =>
              el.child(
                h_flex()
                  .id(`wall-emp-cancel-${emptyKey}`)
                  .h(22)
                  .px(8)
                  .gap(4)
                  .rounded(5)
                  .bg(t.raised)
                  .border(1)
                  .border_color(t.border)
                  .items_center()
                  .cursor_pointer()
                  .text_size(10.5)
                  .text_color(t.muted)
                  .hover((s) => s.bg(withAlpha(t.blocked, "1f")).border_color(t.blocked).text_color(t.blocked))
                  .tooltip("Remove this empty tile and restore neighbor's exact size")
                  .on_mouse_down("left", stop)
                  .on_click(() => attempt(() => removeTileFromWall(leafId, "cancel empty tile")))
                  .child(svg("mods/pane/close.svg").size(10))
                  .child("Cancel"),
              ),
            ),
        ),
    )
    .child(
      v_flex()
        .flex_1()
        .min_h(0)
        .px(12)
        .py(10)
        .gap(8)
        .items_center()
        .overflow_y_scrollbar()
        .child(
          v_flex()
            .items_center()
            .gap(2)
            .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Choose what goes in this tile"))
            .child(div().text_size(11).text_color(t.muted).child("Drag a border to resize first if you like, or pick below.")),
        )
        .child(
          div()
            .pt(2)
            .w_full()
            .max_w(290)
            .child(
              renderNewSpaceBar({
                idPrefix: `wall-emp-${emptyKey}`,
                input: view?.newSpaceInput ?? null,
                draft: newSpaceDraft,
                placeholder: fallbackNewName,
                active: Boolean(view?.nameActive),
                pending: pendingSpawn,
                t,
                height: 28,
                submitTip: `Create space "${newSpaceDraft.trim() || fallbackNewName}" in this tile`,
                onClear: (clickCx) => {
                  if (view?.newSpaceInput) {
                    view.newSpaceInput.set_value("");
                    view.newSpaceInput.focus();
                    view.nameActive = true;
                  }
                  clickCx?.notify();
                },
                onSubmit: submitNewSpaceFromEmpty,
              }),
            ),
        )
        .when(offWall.length > 0, (el) =>
          el.child(
            v_flex()
              .items_center()
              .gap(5)
              .max_w(440)
              .child(div().text_size(11).font_semibold().text_color(t.dim).child("OFF-WALL SPACES"))
              .child(h_flex().flex_wrap().justify_center().gap(6).children(offWall.map(spaceBtn))),
          ),
        )
        .when(siblingTabs.length > 0, (el) =>
          el.child(
            v_flex()
              .items_center()
              .gap(5)
              .max_w(440)
              .child(div().text_size(10).font_semibold().text_color(t.dim).child("OR SHOW ANOTHER TAB SIDE-BY-SIDE"))
              .child(h_flex().flex_wrap().justify_center().gap(5).children(siblingTabs.map(tabBtn))),
          ),
        ),
    );
}

function miniTreeThumb(node, t, accent = false) {
  const renderNode = (n) => {
    if (!n) return div();
    const w = Math.max(1, Math.round(n.weight || 100));
    if (n.kind === "leaf") {
      return div()
        .flex()
        .flex_grow(w)
        .flex_basis(0)
        .size_full()
        .min_w(3)
        .min_h(3)
        .rounded(2)
        .bg(accent ? withAlpha(t.accent, "30") : t.raised)
        .border(1)
        .border_color(accent ? withAlpha(t.accent, "88") : t.border);
    }
    const box = n.dir === "row" ? h_flex() : v_flex();
    return box
      .flex()
      .flex_grow(w)
      .flex_basis(0)
      .size_full()
      .gap(2)
      .children((n.children ?? []).map(renderNode));
  };
  return div()
    .w(38)
    .h(26)
    .p(2)
    .rounded(5)
    .bg(t.chrome)
    .border(1)
    .border_color(t.border)
    .flex_none()
    .flex()
    .child(renderNode(node));
}

function renderPresetsPopup(view, p) {
  const t = theme();
  const saved = shared(STATE_KEY);
  const synced = saved ? currentSyncedTree(saved, layout()) : null;
  const curTopology = synced ? describeTreeTopology(synced) : "2×2";
  const presetPlaceholder = view?.presetPlaceholder || curTopology;
  const snapshots = getSnapshots();
  const draft = readInputDraft(view?.presetInput);

  const commitSave = (eventCx) => {
    const liveName = readInputDraft(view?.presetInput).trim();
    const snap = saveWallSnapshot(liveName || presetPlaceholder);
    if (snap) {
      view?.presetInput?.set_value("");
      eventCx?.notify();
    }
  };
  if (view) view._commitPresetSave = commitSave;

  const snapRows = snapshots.map((snap) =>
    h_flex()
      .id(`wall-snap-${snap.id}`)
      .w_full()
      .px(6)
      .py(5)
      .gap(8)
      .rounded(7)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(`Recall "${snap.name}" (${snap.topology})`)
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          applyWallSnapshot(snap.id);
        }),
      )
      .child(miniTreeThumb(snap.tree, t, true))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(
            h_flex()
              .gap(5)
              .items_center()
              .child(div().truncate().text_size(11.5).font_semibold().text_color(t.foreground).child(snap.name))
              .child(div().text_size(9.5).text_color(t.dim).flex_none().child(snap.topology)),
          )
          .child(
            div()
              .truncate()
              .text_size(10)
              .text_color(t.muted)
              .child(snap.slotNames?.length ? snap.slotNames.slice(0, 4).join(" · ") : `${snap.tileCount} tiles`),
          ),
      )
      .child(
        h_flex()
          .id(`wall-snap-del-${snap.id}`)
          .size(20)
          .rounded(5)
          .items_center()
          .justify_center()
          .flex_none()
          .cursor_pointer()
          .text_color(t.dim)
          .hover((s) => s.bg(withAlpha(t.blocked, "1c")).text_color(t.blocked))
          .tooltip("Delete saved preset")
          .on_mouse_down("left", stop)
          .on_click((_e, clickCx) => {
            clickCx.stop_propagation();
            attempt(() => {
              deleteWallSnapshot(snap.id);
              clickCx.notify();
            });
          })
          .child(wallIcon("close", 11)),
      ),
  );

  const templateRows = WALL_TEMPLATES.map((tpl) => {
    const preview = buildTemplateWall(tpl.id, [])?.splitTree;
    return h_flex()
      .id(`wall-tpl-${tpl.id}`)
      .w_full()
      .px(6)
      .py(5)
      .gap(8)
      .rounded(7)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(`Apply ${tpl.name} template (${tpl.subtitle})`)
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          applyWallTemplate(tpl.id);
        }),
      )
      .child(miniTreeThumb(preview, t, false))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(div().truncate().text_size(11.5).font_medium().text_color(t.foreground).child(tpl.name))
          .child(div().truncate().text_size(10).text_color(t.muted).child(tpl.subtitle)),
      );
  });

  const prefs = getPrefs();
  const isCustom = Boolean(saved?.customTree);
  const modePill = (id, label, active, density, tip) =>
    h_flex()
      .id(id)
      .flex_1()
      .h(24)
      .rounded(6)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_size(12)
      .when(active, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
      .when(!active, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          refreshWallFromPrefs({ density });
        }),
      )
      .child(label);

  const footerBtn = (id, label, onClick, { tip = "", danger = false } = {}) =>
    h_flex()
      .id(id)
      .flex_1()
      .h(26)
      .px(8)
      .rounded(6)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_size(11)
      .font_medium()
      .bg("#00000000")
      .text_color(t.muted)
      .when(danger, (el) => el.hover((s) => s.bg(withAlpha(t.blocked, "1c")).text_color(t.blocked)))
      .when(!danger, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .tooltip(tip)
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          onClick();
        }),
      )
      .child(label);

  return v_flex()
    .id("space-wall-presets")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          closeOverlay(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .p(12)
    .gap(8)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .pb(4)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(wallIcon("bookmark", 13).text_color(t.accent))
            .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Layout & Presets")),
        )
        .child(
          h_flex()
            .id("wall-presets-close")
            .size(22)
            .rounded(6)
            .items_center()
            .justify_center()
            .cursor_pointer()
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", stop)
            .on_click(() => closeOverlay(p.overlay))
            .child(wallIcon("close", 12)),
        ),
    )
    // 1. Quick Grid Modes (apply-first)
    .child(
      h_flex()
        .p(2)
        .gap(2)
        .rounded(6)
        .bg(t.raised)
        .border(1)
        .border_color(t.border)
        .child(modePill("wall-d-auto", "Auto", !isCustom && prefs.density === "auto", "auto", "Show all matching spaces"))
        .child(modePill("wall-d-4", "2×2", !isCustom && prefs.density === "2x2", "2x2", "4-tile 2×2 grid"))
        .child(modePill("wall-d-6", "3×2", !isCustom && prefs.density === "3x2", "3x2", "6-tile 3×2 grid"))
        .child(modePill("wall-d-focus", "Focus", !isCustom && prefs.density === "focus", "focus", "Hero left tile + side stack")),
    )
    // 2. Saved Presets (with calm empty state + scrollable cap so footer never clips)
    .child(
      v_flex()
        .gap(4)
        .child(div().px(4).text_size(11).font_semibold().text_color(t.dim).child("SAVED PRESETS"))
        .when(snapRows.length > 0, (el) =>
          el.child(
            v_flex()
              .gap(2)
              .when(snapRows.length > 4, (box) => box.max_h(184).overflow_y_scrollbar())
              .children(snapRows),
          ),
        )
        .when(snapRows.length === 0, (el) =>
          el.child(div().px(6).py(4).text_size(11).text_color(t.dim).child("No saved presets yet — save the current wall below.")),
        ),
    )
    // 3. Asymmetric Templates
    .child(
      v_flex()
        .gap(2)
        .pt(6)
        .border_t(1)
        .border_color(t.border)
        .child(div().px(4).text_size(11).font_semibold().text_color(t.dim).child("TEMPLATES"))
        .children(templateRows),
    )
    // 4. Save current wall (at the bottom so applying is always fastest)
    .child(
      v_flex()
        .gap(4)
        .pt(6)
        .border_t(1)
        .border_color(t.border)
        .child(div().px(4).text_size(11).font_semibold().text_color(t.dim).child("SAVE CURRENT"))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(
              h_flex()
                .flex_1()
                .min_w(0)
                .h(26)
                .px(8)
                .rounded(6)
                .bg(t.raised)
                .border(1)
                .border_color(view?.presetFocused ? t.accent : t.border)
                .items_center()
                .child(
                  view?.presetInput
                    ? Input.new(view.presetInput).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground)
                    : div()
                        .truncate()
                        .text_size(12)
                        .text_color(draft ? t.foreground : t.dim)
                        .child(draft || curTopology),
                ),
            )
            .child(
              h_flex()
                .id("wall-presets-save")
                .h(26)
                .px(10)
                .rounded(6)
                .bg(withAlpha(t.accent, "20"))
                .items_center()
                .flex_none()
                .cursor_pointer()
                .text_size(12)
                .font_semibold()
                .text_color(t.accent)
                .hover((s) => s.bg(withAlpha(t.accent, "34")))
                .tooltip(`Save current ${curTopology} wall layout`)
                .on_mouse_down("left", stop)
                .on_click((_e, clickCx) => attempt(() => commitSave(clickCx)))
                .child("Save"),
            ),
        ),
    )
    // 5. Layout utilities (includes Undo/Redo so the top bar stays layout-stable)
    .child(
      (() => {
        const hist = getHistory();
        const canUndo = hist.undo.length > 0;
        const canRedo = hist.redo.length > 0;
        const lastUndo = canUndo ? hist.undo[hist.undo.length - 1].label : "";
        const lastRedo = canRedo ? hist.redo[hist.redo.length - 1].label : "";
        return v_flex()
          .gap(4)
          .pt(6)
          .border_t(1)
          .border_color(t.border)
          .when(canUndo || canRedo, (box) =>
            box.child(
              h_flex()
                .gap(4)
                .when(canUndo, (r) => r.child(footerBtn("wall-undo", "↩ Undo", () => undoWall(), { tip: `Undo ${lastUndo}` })))
                .when(canRedo, (r) => r.child(footerBtn("wall-redo", "↪ Redo", () => redoWall(), { tip: `Redo ${lastRedo}` }))),
            ),
          )
          .child(
            h_flex()
              .gap(4)
              .child(footerBtn("wall-equalize", "Equalize", () => equalizeWall(), { tip: "Reset all dragged split sizes to even proportions" }))
              .child(footerBtn("wall-reset", "Reset wall", () => resetWallSlots(), { tip: "Restore default auto-picked wall tiles", danger: true })),
          );
      })(),
    );
}

function renderViewPopup(p) {
  const t = theme();
  const prefs = getPrefs();
  const sp = spaces();
  const showMergeToggle = hasMergeableSpaces(sp);
  const themeList = themes();
  const curBg = (t.background || "").toLowerCase();
  const curAccent = (t.accent || "").toLowerCase();

  const toggleRow = (id, label, subtitle, active, onClick, leading = null) =>
    h_flex()
      .id(id)
      .w_full()
      .px(8)
      .py(6)
      .gap(8)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .bg(active ? t.selected : "#00000000")
      .hover((s) => s.bg(active ? t.selected : t.hover))
      .on_mouse_down("left", stop)
      .on_click(() => attempt(onClick))
      .when(Boolean(leading), (el) => el.child(leading))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(div().text_size(12).font_medium().text_color(t.foreground).child(label))
          .when(Boolean(subtitle), (el) => el.child(div().text_size(11).text_color(t.muted).child(subtitle))),
      )
      .child(
        div()
          .px(6)
          .py(2)
          .rounded(6)
          .text_size(11)
          .font_semibold()
          .bg(active ? withAlpha(t.accent, "20") : t.raised)
          .text_color(active ? t.accent : t.muted)
          .child(active ? "On" : "Off"),
      );

  const loungeSeg = (id, label, value) =>
    h_flex()
      .id(id)
      .flex_1()
      .h(22)
      .rounded(6)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_size(11)
      .when((prefs.loungeMode === "off") === (value === "off"), (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
      .when((prefs.loungeMode === "off") !== (value === "off"), (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop)
      .on_click(() => attempt(() => refreshWallFromPrefs({ cats: true, loungeMode: value === "off" ? "off" : prefs.loungeMode === "attention" ? "attention" : "all" })))
      .child(label);

  return v_flex()
    .id("space-wall-view-menu")
    .w_full()
    .bg(t.popover)
    .p(12)
    .gap(8)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .pb(4)
        .border_b(1)
        .border_color(t.border)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("View & Appearance"))
        .child(
          h_flex()
            .id("wall-view-close")
            .size(22)
            .rounded(6)
            .items_center()
            .justify_center()
            .cursor_pointer()
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", stop)
            .on_click(() => closeOverlay(p.overlay))
            .child(wallIcon("close", 12)),
        ),
    )
    .child(
      h_flex()
        .gap(6)
        .children([
          ...LOOKS.map((l) => {
            const on = prefs.look === l.id;
            return v_flex()
              .id(`wall-look-${l.id}`)
              .flex_1()
              .px(8)
              .py(6)
              .gap(1)
              .rounded(6)
              .cursor_pointer()
              .border(1)
              .border_color(on ? t.accent : t.border)
              .bg(on ? withAlpha(t.accent, "14") : t.raised)
              .hover((s) => s.bg(t.hover))
              .tooltip(l.about)
              .on_mouse_down("left", stop)
              .on_click(() => attempt(() => refreshWallFromPrefs({ look: l.id })))
              .items_center()
              .child(div().text_size(12).font_medium().text_color(on ? t.accent : t.foreground).child(l.label));
          }),
          v_flex()
            .id("wall-look-sky")
            .flex_1()
            .px(8)
            .py(6)
            .rounded(6)
            .cursor_pointer()
            .border(1)
            .border_color(t.border)
            .bg(SKY.bg)
            .hover((s) => s.border_color(SKY.working))
            .tooltip("See every agent as a star. Esc brings you back")
            .on_mouse_down("left", stop)
            .on_click(() => attempt(() => openSky()))
            .items_center()
            .child(div().text_size(12).font_medium().text_color(SKY.text).child("Constellation")),
        ]),
    )
    // 1. Terminal font size
    .child(
      h_flex()
        .px(4)
        .items_center()
        .justify_between()
        .child(div().text_size(12).font_medium().text_color(t.foreground).child("Terminal font"))
        .child(
          h_flex()
            .p(2)
            .gap(4)
            .rounded(6)
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .items_center()
            .child(
              h_flex()
                .id("wall-font-down")
                .h(22)
                .px(8)
                .rounded(6)
                .items_center()
                .cursor_pointer()
                .text_size(12)
                .text_color(t.muted)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Smaller terminal font")
                .on_mouse_down("left", stop)
                .on_click(() => attempt(() => refreshWallFromPrefs({ fontSize: Math.max(MIN_FONT_SIZE, prefs.fontSize - 1) })))
                .child("A−"),
            )
            .child(div().px(4).text_size(11).font_medium().text_color(t.foreground).child(`${prefs.fontSize} pt`))
            .child(
              h_flex()
                .id("wall-font-up")
                .h(22)
                .px(8)
                .rounded(6)
                .items_center()
                .cursor_pointer()
                .text_size(12)
                .text_color(t.muted)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Larger terminal font")
                .on_mouse_down("left", stop)
                .on_click(() => attempt(() => refreshWallFromPrefs({ fontSize: Math.min(MAX_FONT_SIZE, prefs.fontSize + 1) })))
                .child("A+"),
            ),
        ),
    )
    .child(
      toggleRow(
        "wall-filter-all",
        "Include plain shells",
        "Show spaces that have no agent running",
        prefs.filter === "all",
        () => refreshWallFromPrefs({ filter: prefs.filter === "all" ? "agents" : "all" }),
      ),
    )
    .child(
      toggleRow(
        "wall-yolo-toggle",
        "YOLO mode",
        "Skip permission prompts (and Codex sandbox) on new agent tabs",
        prefs.yolo,
        () => setPrefs({ yolo: !prefs.yolo }),
      ),
    )
    // Only for layouts without their own side panel: a layout that has one is opened from the top bar
    .when(!findNode(layout(), "panel"), (menu) => menu.child(
      h_flex()
        .px(4)
        .items_center()
        .justify_between()
        .child(div().text_size(12).font_medium().text_color(t.foreground).child("Side panel"))
        .child(
          h_flex()
            .p(2)
            .gap(2)
            .rounded(6)
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .items_center()
            .children(
              [
                ["off", "Off"],
                ["files", "Files"],
                ["changes", "Changes"],
              ].map(([val, lbl]) =>
                h_flex()
                  .id(`wall-view-drawer-${val}`)
                  .h(20)
                  .px(7)
                  .rounded(5)
                  .items_center()
                  .cursor_pointer()
                  .text_size(11)
                  .when(filesDrawerMode() === val, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
                  .when(filesDrawerMode() !== val, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
                  .on_mouse_down("left", stop)
                  .on_click(() => attempt(() => setFilesDrawerMode(val)))
                  .child(lbl),
              ),
            ),
        ),
    ))
    // 2. Cross-machine Merge toggle (when applicable)
    .when(showMergeToggle, (el) =>
      el.child(
        toggleRow(
          "wall-merge-toggle",
          "Merge same-name spaces",
          "Combine matching spaces across peered machines",
          prefs.merge,
          () => refreshWallFromPrefs({ merge: !prefs.merge }),
        ),
      ),
    )
    // 3. Companion Art Packs + Lounge mode
    .child(
      v_flex()
        .gap(6)
        .pt(6)
        .border_t(1)
        .border_color(t.border)
        .child(div().px(4).text_size(11).font_semibold().text_color(t.dim).child("COMPANIONS"))
        .child(
          h_flex()
            .flex_wrap()
            .gap(4)
            .children([
              ...COMPANION_PACKS.map((pk) => {
                const active = prefs.pack === pk.id;
                return h_flex()
                  .id(`wall-pack-${pk.id}`)
                  .h(26)
                  .px(7)
                  .gap(5)
                  .rounded(6)
                  .items_center()
                  .flex_none()
                  .cursor_pointer()
                  .text_size(11.5)
                  .when(active, (b) => b.bg(t.selected).border(1).border_color(t.accent).text_color(t.foreground).font_semibold())
                  .when(!active, (b) => b.bg(t.raised).border(1).border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
                  .tooltip(`Switch companions to ${pk.label} (${pk.dockTitle})`)
                  .on_mouse_down("left", stop)
                  .on_click(() => attempt(() => refreshWallFromPrefs({ pack: pk.id })))
                  .child(companionAvatarEl("marmalade", "done", 16, { pack: pk.id }))
                  .child(pk.label);
              }),
              h_flex()
                .id("wall-pack-off")
                .h(26)
                .px(8)
                .rounded(6)
                .items_center()
                .flex_none()
                .cursor_pointer()
                .text_size(11.5)
                .when(!prefs.cats, (b) => b.bg(t.selected).border(1).border_color(t.accent).text_color(t.foreground).font_semibold())
                .when(prefs.cats, (b) => b.bg(t.raised).border(1).border_color(t.border).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
                .tooltip("Hide companion art and Lounge dock (classic letter badges)")
                .on_mouse_down("left", stop)
                .on_click(() => attempt(() => refreshWallFromPrefs({ pack: "off" })))
                .child("Off"),
            ]),
        )
        .when(prefs.cats, (el) =>
          el.child(
            h_flex()
              .px(4)
              .gap(8)
              .items_center()
              .child(div().text_size(11).text_color(t.muted).child(packMeta(prefs.pack).dockTitle))
              .child(
                h_flex()
                  .flex_1()
                  .p(2)
                  .gap(2)
                  .rounded(6)
                  .bg(t.raised)
                  .border(1)
                  .border_color(t.border)
                  .child(loungeSeg("wall-view-lounge-on", "Bar shown", "on"))
                  .child(loungeSeg("wall-view-lounge-off", "Hidden", "off")),
              ),
          ),
        ),
    )
    // 4. Themes (uncapped, scrolls cleanly when many themes are installed)
    .when(themeList.length > 0, (el) => {
      const themeChips = themeList.map((th) => {
        const bgHex = th.colors?.background || (th.light ? "#f5f5f5" : "#1e2024");
        const accHex = th.colors?.accent || t.accent;
        const isActive =
          bgHex.toLowerCase() === curBg &&
          (!th.colors?.accent || th.colors.accent.toLowerCase() === curAccent);
        return h_flex()
          .id(`wall-theme-${th.name}`)
          .h(24)
          .px(8)
          .gap(4)
          .rounded(6)
          .items_center()
          .flex_none()
          .cursor_pointer()
          .text_size(11)
          .when(isActive, (b) => b.bg(t.selected).text_color(t.foreground).font_semibold())
          .when(!isActive, (b) => b.bg("#00000000").text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
          .tooltip(`Switch Herdr theme to ${th.name} (${th.light ? "light" : "dark"})`)
          .on_mouse_down("left", stop)
          .on_click(() => attempt(() => run("app.theme", { name: th.name })))
          .child(
            h_flex()
              .size(12)
              .rounded(99)
              .bg(bgHex)
              .border(1)
              .border_color(t.border)
              .items_center()
              .justify_center()
              .flex_none()
              .child(div().size(5).rounded(99).bg(accHex)),
          )
          .child(th.name);
      });
      return el.child(
        v_flex()
          .gap(4)
          .pt(6)
          .border_t(1)
          .border_color(t.border)
          .child(div().px(4).text_size(11).font_semibold().text_color(t.dim).child("THEME"))
          .child(
            h_flex()
              .flex_wrap()
              .gap(4)
              .when(themeChips.length > 8, (box) => box.max_h(116).overflow_y_scrollbar())
              .children(themeChips),
          ),
      );
    });
}

function renderTabListPopup(p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const saved = shared(STATE_KEY);
  const slots = saved?.slots ?? [];
  const slotIdx = Number(p.slot);
  const slotObj = slots[slotIdx];
  if (!slotObj) return div();

  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const now = Date.now();
  const groupSpaces = resolveSlotSpaces(slotObj, sp);
  const primarySpace = groupSpaces[0];
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const items = terminalsForGroup(groupSpaces, ps, ag).map((it) => labelTab(it, labels));
  const machineGroups = groupItemsByMachine(items, dark);
  const isMultiMachine = machineGroups.length > 1;
  const displayName = primarySpace?.name ?? slotObj.name ?? "space";
  const { breed } = spaceColorInfo(primarySpace ?? { id: slotObj.spaceId, name: displayName });

  // Order clicked machine first when merged so the tabs the user clicked "+N" for are right at the top
  const prefKey = String(p.preferredMachine || "");
  const orderedGroups = [...machineGroups].sort((a, b) => {
    const ka = a.machine || "__local__";
    const kb = b.machine || "__local__";
    if (prefKey && ka === prefKey && kb !== prefKey) return -1;
    if (prefKey && kb === prefKey && ka !== prefKey) return 1;
    return 0;
  });

  const views = tileViews();
  const shownView = slotViewOf(slotObj, views);

  const pickTabFromPopup = (termAddr) => {
    const state = shared(STATE_KEY);
    const cur = state?.slots ?? [];
    closeOverlay(p.overlay);
    const existing = cur.find((s) => s.terminal === termAddr);
    if (existing) {
      const shown = setSlotView(cur, cur.indexOf(existing), null);
      applyWallSlots(shown, { focusTerminal: termAddr, maximizedKey: state.maximizedKey ? slotKeyOf(existing) : null });
      return;
    }
    const next = switchCardTerminal(cur, slotIdx, termAddr);
    applyWallSlots(next, { focusTerminal: termAddr, preserveWeights: true });
  };

  const rows = [];
  orderedGroups.forEach((mg, gIdx) => {
    if (isMultiMachine) {
      rows.push(
        h_flex()
          .px(6)
          .pt(gIdx > 0 ? 8 : 2)
          .pb(2)
          .gap(5)
          .items_center()
          .child(div().size(6).rounded(3).bg(mg.color))
          .child(div().text_size(10.5).font_semibold().text_color(mg.color).child(`${mg.label.toUpperCase()} (${mg.items.length})`)),
      );
    }
    const counts = new Map();
    for (const it of mg.items) counts.set(it.tabName, (counts.get(it.tabName) ?? 0) + 1);
    mg.items.forEach((item, idx) => {
      const selected = !shownView && item.terminal === slotObj.terminal;
      const iconEl = programIcon(t, item.program);
      const tag = labels.get(item.terminal);
      const rawLabel = (counts.get(item.tabName) ?? 0) > 1 ? `${item.tabName} #${item.tabIndex}` : item.tabName;
      const elapsed = item.isAgent ? formatElapsed(item.since, now) : "";
      const isRemote = Boolean(item.machine || String(item.terminal || "").includes("/"));
      const avatarEl =
        prefs.cats && (item.isAgent || tag?.avatar)
          ? companionAvatarEl(breed, item.status, 18, { pack: prefs.pack, avatarLabel: tag?.avatar || "", isRemote })
          : iconEl;

      rows.push(
        h_flex()
          .id(`wall-tl-${gIdx}-${idx}`)
          .w_full()
          .h(30)
          .px(8)
          .gap(7)
          .rounded(6)
          .items_center()
          .cursor_pointer()
          .when(selected, (el) => el.bg(t.selected).text_color(t.foreground).font_medium())
          .when(!selected, (el) => el.text_color(t.foreground).hover((s) => s.bg(t.hover)))
          .tooltip(`${machineLabel(item.machine)} · ${item.title || rawLabel}${item.tabId ? " (right-click for tab menu)" : ""}`)
          .on_mouse_down("left", stop)
          .on_mouse_down("right", (_e, rightCx) => {
            rightCx.stop_propagation();
            if (item.tabId) {
              closeOverlay(p.overlay);
              openOverlay({
                mod: "menu",
                kind: "popup",
                width: 200,
                props: { tab: "tab", target: { id: item.tabId, space: item.spaceId } },
              });
            }
          })
          .on_click(() => attempt(() => pickTabFromPopup(item.terminal)))
          .child(statusBadge(t, item.status, true))
          .when(Boolean(avatarEl), (el) => el.child(avatarEl))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(rawLabel))
          .when(Boolean(elapsed), (el) => el.child(div().text_size(10.5).text_color(t.dim).flex_none().child(elapsed)))
          .when(selected, (el) => el.child(div().text_size(11).text_color(t.accent).flex_none().child("✓"))),
      );
    });
  });

  if (views.length) {
    rows.push(div().px(6).pt(8).pb(2).text_size(10.5).font_semibold().text_color(t.dim).child("VIEWS & TOOLS"));
    for (const v of views) {
      const on = shownView?.id === v.id;
      const vKey = String(v.id || "").toLowerCase();
      const vIcon = vKey.includes("board") || vKey.includes("kanban") ? "board" : vKey.includes("outline") ? "outline" : null;
      rows.push(
        h_flex()
          .id(`wall-tl-view-${v.id}`)
          .w_full()
          .h(30)
          .px(8)
          .gap(7)
          .rounded(6)
          .items_center()
          .cursor_pointer()
          .text_color(t.foreground)
          .when(on, (el) => el.bg(t.selected).font_medium())
          .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
          .on_mouse_down("left", stop)
          .on_click(() =>
            attempt(() => {
              closeOverlay(p.overlay);
              showTileView(slotIdx, on ? null : v.id);
            }),
          )
          .when(Boolean(vIcon), (el) => el.child(div().text_color(on ? t.accent : t.muted).child(wallIcon(vIcon, 13))))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(v.label))
          .when(on, (el) => el.child(div().text_size(11).text_color(t.accent).flex_none().child("✓"))),
      );
    }
  }
  const groupIds = groupSpaces.map((s) => s.id).filter(Boolean);
  const spaceTitle = primarySpace?.name || slotObj.name || "space";
  if (hubCan("broadcast") && ag.some((a) => groupIds.includes(a.space))) {
    rows.push(
      h_flex()
        .id("wall-tl-broadcast")
        .w_full()
        .h(30)
        .px(8)
        .gap(7)
        .rounded(6)
        .items_center()
        .cursor_pointer()
        .text_color(t.foreground)
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click((e) =>
          attempt(() => {
            closeOverlay(p.overlay);
            openAskPopup(e?.position ?? null, { spaceIds: groupIds, spaceName: spaceTitle });
          }),
        )
        .child(div().text_color(t.muted).child(wallIcon("broadcast", 13)))
        .child(div().flex_1().min_w(0).truncate().text_size(12).child(`Broadcast to ${spaceTitle}`)),
    );
  }
  rows.push(
    h_flex()
      .id("wall-tl-search")
      .w_full()
      .h(30)
      .px(8)
      .gap(7)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .text_color(t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          closeOverlay(p.overlay);
          openRecallForSpace(groupIds, "", spaceTitle);
        }),
      )
      .child(div().text_color(t.muted).child(wallIcon("search", 13)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).child(`Search ${spaceTitle}`)),
  );

  return v_flex()
    .id("space-wall-tab-list")
    .w_full()
    .bg(t.popover)
    .p(10)
    .gap(6)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .pb(4)
        .border_b(1)
        .border_color(t.border)
        .child(
          div()
            .truncate()
            .text_size(12.5)
            .font_semibold()
            .text_color(t.foreground)
            .child(`${displayName} · ${items.length} ${items.length === 1 ? "tab" : "tabs"}`),
        )
        .child(
          h_flex()
            .id("wall-tl-close")
            .size(20)
            .rounded(5)
            .items_center()
            .justify_center()
            .cursor_pointer()
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", stop)
            .on_click(() => closeOverlay(p.overlay))
            .child(wallIcon("close", 11)),
        ),
    )
    .child(v_flex().max_h(340).gap(2).overflow_y_scrollbar().children(rows))
    .child(
      h_flex()
        .pt(6)
        .border_t(1)
        .border_color(t.border)
        .items_center()
        .justify_between()
        .child(div().text_size(10.5).text_color(t.dim).child("Right-click a tab for menu"))
        .child(
          h_flex()
            .id("wall-tl-newtab")
            .h(24)
            .px(8)
            .gap(4)
            .rounded(6)
            .bg(withAlpha(t.accent, "1c"))
            .items_center()
            .cursor_pointer()
            .text_size(11.5)
            .font_medium()
            .text_color(t.accent)
            .hover((s) => s.bg(withAlpha(t.accent, "30")))
            .on_mouse_down("left", stop)
            .on_click(() =>
              attempt(() => {
                const activeIt = items.find((i) => i.terminal === slotObj.terminal) ?? items[0];
                const targetSpaceId = activeIt?.spaceId ?? primarySpace?.id ?? slotObj.spaceId;
                closeOverlay(p.overlay);
                openNewTabMenu(slotIdx, targetSpaceId);
              }),
            )
            .child(wallIcon("plus", 11))
            .child("New tab"),
        ),
    );
}

function computeQuickJumpMatches(query, { sp, ps, ag, labels }) {
  const spaceById = new Map(sp.map((s) => [s.id, s]));
  const spaceOrder = new Map(sp.map((s, i) => [s.id, i]));
  const tabById = new Map();
  for (const s of sp) {
    for (const tab of s.tabs ?? []) {
      if (tab?.id) tabById.set(tab.id, tab);
    }
  }
  const paneByTerm = new Map();
  for (const pn of ps) {
    if (pn?.terminal) paneByTerm.set(pn.terminal, pn);
  }
  const rank = (st) => (st === "blocked" ? 0 : st === "done" ? 1 : st === "working" ? 2 : 3);
  const sortedAgents = [...ag].sort((a, b) => {
    const rd = rank(a.status) - rank(b.status);
    if (rd !== 0) return rd;
    return (spaceOrder.get(a.space) ?? 999) - (spaceOrder.get(b.space) ?? 999);
  });

  const entries = [];
  const seenTerms = new Set();

  for (const agent of sortedAgents) {
    const space = spaceById.get(agent.space);
    const tag = labels.get(agent.address);
    const spaceName = space?.name ?? agent.space_name ?? "space";
    const pn = paneByTerm.get(agent.address);
    const tab = tabById.get(agent.tab || pn?.tab);
    const explicitTabName = tab?.named && tab?.name ? String(tab.name).trim() : "";
    const name = tag?.name || explicitTabName || spaceName;
    if (agent.address) seenTerms.add(agent.address);
    entries.push({
      kind: "agent",
      key: `ag:${agent.address}`,
      name,
      tabName: explicitTabName,
      spaceName,
      info: tag?.info || "",
      avatar: tag?.avatar || "",
      machine: machineLabel(space?.machine),
      rawMachine: space?.machine || null,
      program: agent.program?.name || agent.app || "",
      title: agent.title || pn?.title || "",
      status: agent.status ?? null,
      since: agent.since ?? null,
      terminal: agent.address,
      spaceId: agent.space,
      space,
      agent,
    });
  }

  // When searching, also surface shell tabs & spaces so Quick Jump reaches everything in 1 keystroke
  if (query.length > 0) {
    for (const space of sp) {
      const items = terminalsForGroup([space], ps, ag).map((it) => labelTab(it, labels));
      if (!items.length) continue;
      const lead = leadTerminalForGroup([space], ps, ag);
      entries.push({
        kind: "space",
        key: `sp:${space.id}`,
        name: space.name,
        tabName: "",
        spaceName: space.name,
        info: `${items.length} ${items.length === 1 ? "tab" : "tabs"}`,
        avatar: "",
        machine: machineLabel(space.machine),
        rawMachine: space.machine || null,
        program: "",
        title: space.folder || "",
        status: groupUrgentStatus([space], items),
        since: null,
        terminal: lead,
        spaceId: space.id,
        space,
        agent: null,
      });
      for (const it of items) {
        if (!it.terminal || seenTerms.has(it.terminal)) continue;
        seenTerms.add(it.terminal);
        entries.push({
          kind: "tab",
          key: `tb:${it.terminal}`,
          name: it.tabName,
          tabName: it.named ? it.tabName : "",
          spaceName: space.name,
          info: it.title || "",
          avatar: labels.get(it.terminal)?.avatar || "",
          machine: machineLabel(space.machine),
          rawMachine: space.machine || null,
          program: it.program?.name || "",
          title: it.title || "",
          status: it.status ?? null,
          since: it.since ?? null,
          terminal: it.terminal,
          spaceId: space.id,
          space,
          agent: null,
        });
      }
    }
  }

  return filterQuickJumpItems(entries, query);
}

function quotaToneColor(t, tone) {
  if (tone === "crit") return t.blocked;
  if (tone === "warn") return t.working;
  if (tone === "ok") return t.done;
  return t.dim;
}

function renderQuotaPill(t, prefs, { inTopBar = false } = {}) {
  const payload = shared(QUOTA_KEY);
  const badges = summarizeQuotaBadges(payload, Date.now());
  if (!badges.length) return null;
  const busy = Boolean(shared(QUOTA_BUSY_KEY)?.busy);
  const showUsed = prefs?.quotaDisplay === "used";
  const age = formatAgeShort(payload?.updated_epoch, Date.now());
  const fullTip = [
    `Provider Quota (${showUsed ? "% used" : "% remaining"}${age ? ` · updated ${age}` : ""})`,
    ...badges.map((b) => b.tooltip),
    "Click for full dashboard & reset timers",
  ].join("\n");

  const items = [];
  for (let i = 0; i < badges.length; i++) {
    const b = badges[i];
    const val = showUsed ? b.usedPct : b.remainingPct;
    const toneColor = quotaToneColor(t, b.tone);
    if (i > 0) {
      items.push(div().text_size(10).text_color(t.border).child("·"));
    }
    items.push(
      h_flex()
        .gap(3)
        .items_center()
        .flex_none()
        .child(div().size(6).rounded(3).bg(b.remainingPct !== null ? b.accent : t.dim))
        .child(div().text_size(10.5).font_medium().text_color(t.muted).child(b.short))
        .child(
          div()
            .text_size(10.5)
            .font_semibold()
            .text_color(b.tone === "ok" ? t.foreground : toneColor)
            .child(val !== null ? `${val}%` : "—"),
        ),
    );
  }

  const idSuffix = inTopBar ? "-top" : "";
  return h_flex()
    .h(22)
    .rounded(6)
    .bg(withAlpha(t.raised, "cc"))
    .border(1)
    .border_color(t.border)
    .items_center()
    .flex_none()
    .overflow_hidden()
    .child(
      h_flex()
        .id(`wall-quota-pill${idSuffix}`)
        .h_full()
        .pl(8)
        .pr(6)
        .gap(5)
        .items_center()
        .flex_none()
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .tooltip(fullTip)
        .on_mouse_down("left", stop)
        .on_click((e) => attempt(() => openQuotaPopup(e?.position ?? null)))
        .children(items),
    )
    .child(div().w(1).h(12).flex_none().bg(t.border))
    .child(
      h_flex()
        .id(`wall-quota-pill-refresh${idSuffix}`)
        .h_full()
        .px(5)
        .items_center()
        .justify_center()
        .flex_none()
        .cursor_pointer()
        .text_size(11)
        .text_color(busy ? t.accent : t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(
          busy
            ? "Refreshing provider quotas…"
            : "Refresh quota now (0 tokens · Shift-click to also probe Claude & Fable)",
        )
        .on_mouse_down("left", stop)
        .on_click((e, clickCx) => {
          clickCx?.stop_propagation?.();
          triggerQuotaRefresh({ probeClaude: Boolean(e?.modifiers?.shift) });
        })
        .child(
          busy
            ? svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.accent).spin(900)
            : div().text_size(11).child("↻"),
        ),
    );
}

function openCommsPopup(anchor = null) {
  closeActiveWallPopup();
  const sz = shared(SIZE_KEY);
  const w = Number(sz?.width) || 1280;
  const h = Number(sz?.height) || 800;
  const popupW = Math.min(460, Math.max(320, Math.floor(w - 32)));
  const estH = 520;
  const x = anchor?.x !== undefined ? Math.max(12, Math.min(anchor.x - popupW + 60, w - popupW - 12)) : Math.max(12, w - popupW - 16);
  const y = anchor?.y !== undefined ? Math.max(44, Math.min(anchor.y - estH, h - estH - 42)) : Math.max(44, h - estH - 44);
  const id = openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: popupW,
    at: { x, y },
    props: { commsPopup: true },
  });
  if (id) setShared(ACTIVE_POPUP_KEY, id);
}

function renderCommsPopup(view, p) {
  const t = theme();
  const payload = shared(COMMS_KEY) ?? {};
  const busy = Boolean(shared(COMMS_BUSY_KEY)?.busy);
  const studioTitle = String(payload.title || "Comms Studio");
  const studioUrl = String(payload.studio_url || payload.studioUrl || "").trim();
  const studioActor = String(payload.actor || "").trim();
  const openDecs = Array.isArray(payload.open_decisions) ? payload.open_decisions : [];
  const msgs = Array.isArray(payload.recent_messages) ? payload.recent_messages.slice(-5).reverse() : [];
  const leases = Array.isArray(payload.active_leases) ? payload.active_leases : [];
  const flight = payload.flight ?? {};
  const lbls = wallLabels(shared("names.hidden") ? [] : terminals());
  const allAgents = agents();

  const jumpByName = (name) => {
    const low = String(name || "").trim().toLowerCase();
    const match = allAgents.find((a) => (lbls.get(a.address)?.name || "").toLowerCase() === low);
    if (match) {
      dismissPopup(p.overlay);
      attempt(() => jumpToAgent(match));
    }
  };

  return v_flex()
    .id("space-wall-comms-popup")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(10)
    .p(10)
    .gap(8)
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(div().text_size(13).font_semibold().text_color(t.foreground).child(studioTitle))
            .when(busy, (el) => el.child(div().text_size(10.5).text_color(t.accent).child("syncing…"))),
        )
        .child(
          div()
            .id("wall-comms-refresh")
            .px(6)
            .py(2)
            .rounded(5)
            .cursor_pointer()
            .text_size(11)
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", stop)
            .on_click(() => setShared(COMMS_ACTION_KEY, { type: "refresh", at: Date.now() }))
            .child("↻ Refresh"),
        ),
    )
    .child(div().h(1).bg(t.border))
    .child(
      v_flex()
        .gap(6)
        .child(div().text_size(11).font_semibold().text_color(t.working).child(`OPEN DECISIONS (${openDecs.length})`))
        .when(!openDecs.length, (el) =>
          el.child(div().text_size(11).text_color(t.dim).child("All clear — no open decisions waiting.")),
        )
        .children(
          openDecs.slice(0, 4).map((d) =>
            v_flex()
              .id(`wall-dec-${d.id}`)
              .p(8)
              .rounded(7)
              .bg(withAlpha(t.working, "10"))
              .border(1)
              .border_color(withAlpha(t.working, "35"))
              .gap(4)
              .child(
                h_flex()
                  .justify_between()
                  .child(div().text_size(11.5).font_semibold().text_color(t.foreground).child(`#${d.id} [${d.space}] ${d.title}`))
                  .child(div().text_size(10).text_color(t.dim).child(`by ${d.requested_by}`)),
              )
              .child(div().text_size(11).text_color(t.muted).child(String(d.summary || "").slice(0, 180)))
              .child(
                h_flex()
                  .gap(6)
                  .mt(2)
                  .children(
                    (d.options || []).slice(0, 3).map((opt, oi) =>
                      div()
                        .id(`wall-dec-${d.id}-opt-${oi}`)
                        .px(8)
                        .py(3)
                        .rounded(5)
                        .cursor_pointer()
                        .bg(withAlpha(t.accent, "22"))
                        .border(1)
                        .border_color(withAlpha(t.accent, "55"))
                        .text_size(11)
                        .font_semibold()
                        .text_color(t.accent)
                        .hover((s) => s.bg(t.accent).text_color(contrastTextOn(t.accent)))
                        .on_mouse_down("left", stop)
                        .on_click(() =>
                          setShared(COMMS_ACTION_KEY, {
                            type: "decide",
                            id: d.id,
                            option: opt,
                            ...(studioActor ? { by: studioActor } : {}),
                            at: Date.now(),
                          }),
                        )
                        .child(opt),
                    ),
                  ),
              ),
          ),
        ),
    )
    .child(div().h(1).bg(t.border))
    .child(
      v_flex()
        .gap(4)
        .child(div().text_size(11).font_semibold().text_color(t.muted).child(`RECENT HUB NOTES (${msgs.length})`))
        .when(!msgs.length, (el) => el.child(div().text_size(11).text_color(t.dim).child("No hub notes yet.")))
        .children(
          msgs.map((m) =>
            h_flex()
              .id(`wall-cmsg-${m.id}`)
              .gap(6)
              .items_center()
              .justify_between()
              .px(6)
              .py(3)
              .rounded(5)
              .hover((s) => s.bg(t.hover))
              .child(
                h_flex()
                  .gap(5)
                  .flex_1()
                  .min_w(0)
                  .items_center()
                  .child(
                    div()
                      .cursor_pointer()
                      .text_size(11)
                      .font_semibold()
                      .text_color(t.accent)
                      .on_mouse_down("left", stop)
                      .on_click(() => jumpByName(m.sender))
                      .child(m.sender),
                  )
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .truncate()
                      .text_size(11)
                      .text_color(t.foreground)
                      .child(`[${m.space}] ${String(m.body || "").replace(/\s+/g, " ").slice(0, 72)}`),
                  ),
              )
              .child(
                div()
                  .id(`wall-cmsg-ack-${m.id}`)
                  .px(5)
                  .py(1)
                  .rounded(4)
                  .cursor_pointer()
                  .text_size(10)
                  .text_color(t.dim)
                  .hover((s) => s.bg(t.border).text_color(t.foreground))
                  .on_mouse_down("left", stop)
                  .on_click(() =>
                    setShared(COMMS_ACTION_KEY, {
                      type: "ack",
                      id: m.id,
                      ...(studioActor ? { actor: studioActor } : {}),
                      at: Date.now(),
                    }),
                  )
                  .child(`✓${(m.ack_by || []).length || ""}`),
              ),
          ),
        ),
    )
    .child(div().h(1).bg(t.border))
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .child(
          div()
            .text_size(10.5)
            .text_color(t.dim)
            .child(`Leases: ${leases.length} · Useful wakes: ${flight.useful_wake_pct ?? 100}%`),
        )
        .when(Boolean(studioUrl), (el) =>
          el.child(div().text_size(10.5).text_color(t.accent).child(`Web Studio: ${studioUrl}`)),
        ),
    );
}

function openQuotaPopup(anchor = null) {
  closeActiveWallPopup();
  const sz = shared(SIZE_KEY);
  const w = Number(sz?.width) || 1280;
  const h = Number(sz?.height) || 800;
  const popupW = Math.min(410, Math.max(300, Math.floor(w - 32)));
  const estH = 510;
  const x = anchor?.x !== undefined ? Math.max(12, Math.min(anchor.x - popupW + 60, w - popupW - 12)) : Math.max(12, w - popupW - 16);
  const y = anchor?.y !== undefined ? Math.max(44, Math.min(anchor.y - estH, h - estH - 42)) : Math.max(44, h - estH - 44);
  const id = openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: popupW,
    at: { x, y },
    props: { quotaPopup: true },
  });
  if (id) setShared(ACTIVE_POPUP_KEY, id);
}

function triggerQuotaRefresh({ probeClaude = false } = {}) {
  setShared(QUOTA_REFRESH_KEY, { at: Date.now(), probeClaude: Boolean(probeClaude) });
}

function renderQuotaPopup(view, p) {
  const t = theme();
  const prefs = getPrefs();
  const showUsed = prefs.quotaDisplay === "used";
  const payload = shared(QUOTA_KEY);
  const busyInfo = shared(QUOTA_BUSY_KEY) ?? {};
  const busy = Boolean(busyInfo.busy);
  const nowMs = Date.now();
  const badges = summarizeQuotaBadges(payload, nowMs);
  const age = formatAgeShort(payload?.updated_epoch, nowMs);

  const toggleBtn = (id, label, active, mode) =>
    h_flex()
      .id(id)
      .h(20)
      .px(7)
      .rounded(5)
      .items_center()
      .cursor_pointer()
      .text_size(10.5)
      .when(active, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
      .when(!active, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop)
      .on_click(() => setPrefs({ quotaDisplay: mode }))
      .child(label);

  const providerCards = badges.map((prov) => {
    const visibleWins = prov.windows.filter((w) => !(w.secondary && w.remainingPct === 100 && w.resetsEpoch === null));
    const winRows = visibleWins.map((w) => {
      const rem = w.remainingPct ?? 0;
      const used = w.usedPct ?? 0;
      const barPct = Math.max(0, Math.min(100, showUsed ? used : rem));
      const barColor = quotaToneColor(t, w.tone);
      const resetLocal = w.resetsEpoch ? formatQuotaResetLocal(w.resetsEpoch) : "";
      const resetCount = w.resetsEpoch ? formatQuotaCountdown(w.resetsEpoch, nowMs) : "";
      const deltaStr =
        w.delta1h !== null && w.delta1h !== 0
          ? `${w.delta1h > 0 ? "+" : ""}${Math.round(w.delta1h)}%/1h`
          : "";
      return v_flex()
        .gap(3)
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .gap(6)
            .child(div().text_size(11).text_color(t.foreground).child(w.label))
            .child(
              h_flex()
                .gap(5)
                .items_center()
                .child(
                  div()
                    .text_size(11)
                    .font_semibold()
                    .text_color(w.tone === "ok" ? t.foreground : barColor)
                    .child(showUsed ? `${Math.round(used)}% used` : `${Math.round(rem)}% left`),
                )
                .child(
                  div()
                    .text_size(10)
                    .text_color(t.dim)
                    .child(showUsed ? `(${Math.round(rem)}% left)` : `(${Math.round(used)}% used)`),
                )
                .when(Boolean(deltaStr), (el) =>
                  el.child(div().text_size(10).text_color(w.delta1h < 0 ? t.working : t.done).child(deltaStr)),
                ),
            ),
        )
        .child(
          h_flex()
            .w_full()
            .h(5)
            .rounded(3)
            .bg(t.border)
            .overflow_hidden()
            .when(barPct > 0, (el) =>
              el.child(div().h_full().flex_grow(barPct).flex_basis(0).rounded(3).bg(barColor)),
            )
            .when(barPct < 100, (el) =>
              el.child(div().h_full().flex_grow(100 - barPct).flex_basis(0)),
            ),
        )
        .when(Boolean(resetLocal || resetCount), (el) =>
          el.child(
            div()
              .text_size(10)
              .text_color(t.muted)
              .child(`Resets ${resetLocal}${resetCount ? ` · ${resetCount}` : ""}`),
          ),
        );
    });

    const provAge = formatAgeShort(prov.observedEpoch, nowMs);
    return v_flex()
      .p(9)
      .gap(6)
      .rounded(8)
      .bg(t.raised)
      .border(1)
      .border_color(t.border)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(6)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(div().size(8).rounded(4).bg(prov.accent))
              .child(div().text_size(12).font_semibold().text_color(t.foreground).child(prov.label)),
          )
          .when(Boolean(prov.meta || provAge), (el) =>
            el.child(
              div()
                .text_size(10)
                .text_color(t.dim)
                .child([prov.meta, provAge].filter(Boolean).join(" · ")),
            ),
          ),
      )
      .when(winRows.length > 0, (el) => el.children(winRows))
      .when(winRows.length === 0, (el) =>
        el.child(div().text_size(11).text_color(t.dim).child(prov.meta || "No quota snapshot yet.")),
      );
  });

  return v_flex()
    .id("space-wall-quota-popup")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(10)
    .p(10)
    .gap(8)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .gap(6)
        .pb(6)
        .border_b(1)
        .border_color(t.border)
        .child(
          v_flex()
            .gap(1)
            .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Provider Quota"))
            .child(
              div()
                .text_size(10)
                .text_color(t.dim)
                .child(age ? `Updated ${age} · live countdowns` : "Waiting for quota-feed"),
            ),
        )
        .child(
          h_flex()
            .gap(4)
            .items_center()
            .child(
              h_flex()
                .p(2)
                .gap(2)
                .rounded(6)
                .bg(t.raised)
                .border(1)
                .border_color(t.border)
                .child(toggleBtn("wall-q-rem", "Left", !showUsed, "remaining"))
                .child(toggleBtn("wall-q-used", "Used", showUsed, "used")),
            )
            .child(
              h_flex()
                .id("wall-quota-close")
                .size(22)
                .rounded(6)
                .items_center()
                .justify_center()
                .cursor_pointer()
                .text_color(t.muted)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click(() => dismissPopup(p.overlay))
                .child(svg("mods/pane/close.svg").size(12)),
            ),
        ),
    )
    .child(
      v_flex()
        .gap(6)
        .children(providerCards)
        .when(!providerCards.length, (el) =>
          el.child(
            div()
              .py(12)
              .text_size(11.5)
              .text_color(t.dim)
              .child("No quota feed active. Add the 0px quota-feed mod to your Herdr layout."),
          ),
        ),
    )
    .child(
      h_flex()
        .pt(4)
        .items_center()
        .justify_between()
        .gap(6)
        .child(
          h_flex()
            .id("wall-quota-refresh")
            .h(24)
            .px(9)
            .gap(5)
            .rounded(6)
            .bg(withAlpha(t.accent, "1c"))
            .items_center()
            .cursor_pointer()
            .text_size(11)
            .font_semibold()
            .text_color(t.accent)
            .hover((s) => s.bg(withAlpha(t.accent, "30")))
            .tooltip("0-token refresh: agy usage + Codex sessions + passive Claude cache")
            .on_mouse_down("left", stop)
            .on_click(() => triggerQuotaRefresh({ probeClaude: false }))
            .when(busy && !busyInfo.probeClaude, (el) =>
              el.child(svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.accent).spin(900)),
            )
            .child(busy && !busyInfo.probeClaude ? "Refreshing…" : "↻ Refresh (0 tok)"),
        )
        .child(
          h_flex()
            .id("wall-quota-probe-claude")
            .h(24)
            .px(9)
            .gap(5)
            .rounded(6)
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .items_center()
            .cursor_pointer()
            .text_size(11)
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Run a tiny Claude Haiku probe to refresh live Claude + Fable buckets")
            .on_mouse_down("left", stop)
            .on_click(() => triggerQuotaRefresh({ probeClaude: true }))
            .when(busy && Boolean(busyInfo.probeClaude), (el) =>
              el.child(svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.accent).spin(900)),
            )
            .child(busy && Boolean(busyInfo.probeClaude) ? "Probing…" : "↻ Probe Claude & Fable"),
        ),
    );
}

function getActiveStageAct() {
  const data = shared(STAGE_KEY);
  if (!data || typeof data !== "object") return null;
  if (data.active === "off") return null;
  const acts = Array.isArray(data.acts) ? data.acts : [];
  if (!acts.length) return null;
  return acts.find((a) => a.id === data.active) ?? acts[0] ?? null;
}

function renderPixelFrame(frameRows, palette, cellPx = 2) {
  const rowCount = Math.max(1, frameRows.length);
  const maxPxForHeight = Math.max(1, Math.floor(24 / rowCount));
  const px = Math.max(1, Math.min(4, Number(cellPx) || 2, maxPxForHeight));
  return v_flex()
    .items_center()
    .justify_center()
    .flex_none()
    .children(
      frameRows.map((row) =>
        h_flex()
          .h(px)
          .flex_none()
          .children(
            compressPixelRuns(row, palette).map((run) => {
              const cell = div().w(run.len * px).h(px).flex_none();
              return run.color ? cell.bg(run.color) : cell;
            }),
          ),
      ),
    );
}

function renderStageStrip(t, prefs, view, w) {
  if (prefs?.stageMotion === "off") return null;
  const sz = shared(SIZE_KEY);
  const winW = (Number(sz?.width) || Number(w?.width) || 1280) / zoomOf();
  if (winW < 1240) return null; // Keep narrow titlebars uncluttered and draggable
  const act = getActiveStageAct();
  if (!act) return null;

  const isVisible = window()?.visible !== false;
  const reducedMotion = prefs?.stageMotion === "still" || !isVisible;
  const elapsed = view?.stageEpoch ? Date.now() - view.stageEpoch : 0;
  const frame = selectStageFrame(act, elapsed, { reducedMotion });
  if (!frame) return null;

  const content =
    act.kind === "pixels"
      ? renderPixelFrame(frame, act.palette ?? {}, act.cell_px ?? 2)
      : v_flex()
          .items_center()
          .justify_center()
          .children(
            (Array.isArray(frame) ? frame : [String(frame)]).map((line) =>
              div().text_size(10.5).text_color(t.muted).child(String(line)),
            ),
          );

  const tip = [
    `${act.title} — by ${act.author}`,
    act.caption ? act.caption : null,
    `Mode: ${prefs?.stageMotion === "still" ? "Still (reduced motion)" : "Playing"} · Click to switch acts or pause`,
  ]
    .filter(Boolean)
    .join("\n");

  const stageBg =
    typeof act.bg === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(act.bg) ? act.bg : withAlpha(t.raised, "88");
  return h_flex()
    .id("wall-stage-strip")
    .h(28)
    .px(10)
    .gap(8)
    .rounded(7)
    .bg(stageBg)
    .border(1)
    .border_color(t.border)
    .items_center()
    .justify_center()
    .flex_none()
    .cursor_pointer()
    .hover((s) => s.border_color(t.accent))
    .tooltip(tip)
    .on_mouse_down("left", stop)
    .on_click((e) => attempt(() => openStagePopup(e?.position ?? null)))
    .child(content)
    .when(Boolean(act.caption), (el) =>
      el.child(div().text_size(10).text_color(t.dim).child(act.caption)),
    );
}

function openStagePopup(anchor = null) {
  closeActiveWallPopup();
  const sz = shared(SIZE_KEY);
  const w = Number(sz?.width) || 1280;
  const popupW = 300;
  const x = anchor?.x !== undefined ? Math.max(12, Math.min(anchor.x - popupW / 2, w - popupW - 12)) : Math.max(12, Math.floor((w - popupW) / 2));
  const y = 40;
  const id = openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: popupW,
    at: { x, y },
    props: { stagePopup: true },
  });
  if (id) setShared(ACTIVE_POPUP_KEY, id);
}

function renderStagePopup(view, p) {
  const t = theme();
  const prefs = getPrefs();
  const data = shared(STAGE_KEY) ?? {};
  const acts = Array.isArray(data.acts) ? data.acts : [];
  const activeId = data.active ?? null;

  const motionBtn = (id, label, mode) =>
    h_flex()
      .id(id)
      .flex_1()
      .h(24)
      .rounded(5)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_size(11)
      .when(prefs.stageMotion === mode, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
      .when(prefs.stageMotion !== mode, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .on_mouse_down("left", stop)
      .on_click(() => setPrefs({ stageMotion: mode }))
      .child(label);

  const actRows = acts.map((act) => {
    const selected = act.id === activeId && prefs.stageMotion !== "off";
    return h_flex()
      .id(`wall-stage-act-${act.id}`)
      .px(8)
      .py(6)
      .gap(8)
      .rounded(6)
      .items_center()
      .justify_between()
      .cursor_pointer()
      .bg(selected ? withAlpha(t.accent, "1c") : "#00000000")
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", stop)
      .on_click(() => {
        if (prefs.stageMotion === "off") setPrefs({ stageMotion: "auto" });
        setShared(STAGE_SELECT_KEY, { at: Date.now(), id: act.id });
        dismissPopup(p.overlay);
      })
      .child(
        v_flex()
          .gap(1)
          .child(
            div()
              .text_size(11.5)
              .font_semibold()
              .text_color(selected ? t.accent : t.foreground)
              .child(act.title),
          )
          .child(
            div()
              .text_size(10)
              .text_color(t.dim)
              .child(`by ${act.author} · ${act.frames.length}f @ ${act.fps}fps`),
          ),
      )
      .when(selected, (el) => el.child(div().text_size(11).font_bold().text_color(t.accent).child("●")));
  });

  return v_flex()
    .id("space-wall-stage-popup")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(10)
    .p(10)
    .gap(8)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .pb(6)
        .border_b(1)
        .border_color(t.border)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Titlebar Stage"))
        .child(
          h_flex()
            .id("wall-stage-close")
            .size(22)
            .rounded(6)
            .items_center()
            .justify_center()
            .cursor_pointer()
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click(() => dismissPopup(p.overlay))
            .child(svg("mods/pane/close.svg").size(12)),
        ),
    )
    .child(
      h_flex()
        .p(2)
        .gap(2)
        .rounded(6)
        .bg(t.raised)
        .border(1)
        .border_color(t.border)
        .child(motionBtn("wall-stage-play", "Play", "auto"))
        .child(motionBtn("wall-stage-still", "Still", "still"))
        .child(motionBtn("wall-stage-off", "Off", "off")),
    )
    .child(
      v_flex()
        .gap(2)
        .children(actRows)
        .when(!actRows.length, (el) =>
          el.child(div().py(8).text_size(11).text_color(t.dim).child("No stage acts loaded yet.")),
        ),
    )
    .child(
      div()
        .pt(4)
        .border_t(1)
        .border_color(t.border)
        .text_size(10)
        .text_color(t.dim)
        .child("Silent · pauses when unseen · fed via shared(\"space-wall.stage\")"),
    );
}

function renderLoungeListPopup(view, p) {
  const t = theme();
  const dark = isDarkHex(t.background);
  const prefs = getPrefs();
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const f = focused();
  const now = Date.now();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const query = readInputDraft(view?.quickJumpInput).trim();
  const filtered = computeQuickJumpMatches(query, { sp, ps, ag, labels });

  // Two-speed Cockpit Search: trigger privacy-scoped FTS5 via cockpit-feed (0 exec here!)
  if (view && !recallBinding() && query.length >= 2 && view._lastCockpitSearchQuery !== query) {
    view._lastCockpitSearchQuery = query;
    view._cockpitSearchSeq = Math.max(Number(shared(COCKPIT_SEARCH_REQ_KEY)?.seq) || 0, view._cockpitSearchSeq || 0) + 1;
    setShared(COCKPIT_SEARCH_REQ_KEY, { seq: view._cockpitSearchSeq, query, limit: 8 });
  }
  const searchRes = !recallBinding() && query.length >= 2 ? shared(COCKPIT_SEARCH_RES_KEY) : null;
  const searchEntries = [];
  if (searchRes && typeof searchRes === "object" && searchRes.query === query) {
    for (const h of (searchRes.hits || []).slice(0, 6)) {
      searchEntries.push({
        key: `hit:${h.doc_id}`,
        kind: "search_hit",
        name: h.title || h.doc_id,
        spaceName: h.space || "",
        info: h.snippet || "",
        badge: h.badge || h.kind || "",
        hitKind: h.kind || "",
        hit: h,
      });
    }
    if (searchRes.ask_fallback && searchRes.ask_fallback.label) {
      searchEntries.push({
        key: `ask:${query}`,
        kind: "ask_mind",
        name: searchRes.ask_fallback.label,
        spaceName: searchRes.ask_fallback.target_space || "",
        info: searchRes.ask_fallback.prompt || query,
        ask: searchRes.ask_fallback,
      });
    }
  }
  const combined = [...filtered, ...searchEntries];
  const sel = resolveQuickJumpSelection(combined, view?.quickJumpKey ?? null, view?.quickJumpIdx ?? 0);
  const clampedIdx = sel.index;
  if (view && !sel.disappeared) {
    view.quickJumpIdx = clampedIdx;
    if (sel.key) view.quickJumpKey = sel.key;
  }

  const activateEntry = (entry) => {
    if (!entry) return;
    closeOverlay(p.overlay);
    if (entry.kind === "search_hit" && entry.hit) {
      const af = entry.hit.address_file || {};
      const targetPath = af.path || "";
      const prev = shared(COCKPIT_VIEWER_TARGET_KEY);
      const seq = (prev && typeof prev.seq === "number" ? prev.seq : 0) + 1;
      const isMd = /\.(md|markdown|mdx)$/i.test(targetPath);
      setShared(COCKPIT_VIEWER_TARGET_KEY, {
        seq,
        path: targetPath,
        localPath: targetPath,
        host: af.host || "",
        checkout: af.checkout || null,
        cwd: af.checkout || null,
        line: af.line || null,
        endLine: null,
        column: null,
        isMd,
        isCode: !isMd,
        isImage: false,
        revisionLabel: af.revision_label || "current",
        source: "quick-jump",
        origin: entry.hit.address_origin || null,
        backTerminalId: f?.terminal || null,
      });
      attempt(() => {
        run("layout.show", { id: "panel" });
        run("layout.select", { stack: "panel-body", child: "viewer" });
      });
      return;
    }
    if (entry.kind === "ask_mind" && entry.ask) {
      const want = String(entry.ask.target_mind || "").trim().toLowerCase();
      const targetAgent = agents().find((a) => {
        const lbl = labels[a.address]?.name || a.name || "";
        return String(lbl).trim().toLowerCase() === want;
      });
      if (targetAgent) {
        jumpToAgent(targetAgent);
      } else {
        openMayorPopup();
      }
      return;
    }
    if (entry.agent) {
      jumpToAgent(entry.agent);
      return;
    }
    if (entry.terminal && entry.spaceId) {
      jumpToAgent({ address: entry.terminal, space: entry.spaceId });
    }
  };

  if (view) {
    view._quickJumpItems = combined;
    view._quickJumpCount = combined.length;
    // Resolve live query & sticky key on submit so live urgency reorders never jump to the wrong agent
    view._commitQuickJump = () => {
      const liveQuery = readInputDraft(view.quickJumpInput).trim();
      const liveLabels = wallLabels(shared("names.hidden") ? [] : terminals());
      const liveMatches = computeQuickJumpMatches(liveQuery, {
        sp: spaces(),
        ps: panes(),
        ag: agents(),
        labels: liveLabels,
      });
      const liveSearch = !recallBinding() && liveQuery.length >= 2 ? shared(COCKPIT_SEARCH_RES_KEY) : null;
      const liveExtra = [];
      if (liveSearch && liveSearch.query === liveQuery) {
        for (const h of (liveSearch.hits || []).slice(0, 6)) {
          liveExtra.push({ key: `hit:${h.doc_id}`, kind: "search_hit", name: h.title || h.doc_id, hit: h });
        }
        if (liveSearch.ask_fallback?.label) {
          liveExtra.push({ key: `ask:${liveQuery}`, kind: "ask_mind", name: liveSearch.ask_fallback.label, ask: liveSearch.ask_fallback });
        }
      }
      const liveAll = [...liveMatches, ...liveExtra];
      if (!liveAll.length) return;
      const liveSel = resolveQuickJumpSelection(liveAll, view.quickJumpKey ?? null, view.quickJumpIdx ?? 0);
      if (liveSel.disappeared) {
        view.quickJumpKey = liveSel.key;
        view.quickJumpIdx = liveSel.index;
        return; // Stay open cleanly if the chosen entry vanished mid-keystroke
      }
      activateEntry(liveSel.item);
    };
  }

  const rows = combined.map((entry, idx) => {
    const isHighlighted = idx === clampedIdx && (query.length > 0 || (view?.quickJumpIdx ?? 0) > 0 || Boolean(p.quickJump));

    if (entry.kind === "search_hit") {
      const hk = String(entry.hitKind || "");
      const isUserDec = (hk.startsWith("decision_") && hk !== "decision_relay") || hk === "turn_user" || hk === "turn_owner" || (hk.startsWith("turn_") && hk !== "turn_mind" && hk !== "turn_agent" && hk !== "turn_relay" && hk !== "turn_system");
      const badgeColor = isUserDec ? t.working : /^waiting on /i.test(String(entry.badge || "")) ? t.blocked : t.muted;
      return h_flex()
        .id(`wall-ll-${idx}`)
        .w_full()
        .h(34)
        .px(8)
        .gap(7)
        .rounded(6)
        .items_center()
        .cursor_pointer()
        .when(isHighlighted, (el) => el.bg(t.selected).border(1).border_color(withAlpha(t.accent, "55")))
        .hover((s) => s.bg(t.hover))
        .tooltip(`${entry.hit?.address_file?.path || ""} ${entry.info || ""}`.trim())
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => activateEntry(entry)))
        .child(
          div()
            .text_size(9.5)
            .font_semibold()
            .px(5)
            .py(1)
            .rounded(4)
            .flex_none()
            .bg(withAlpha(badgeColor, "22"))
            .text_color(badgeColor)
            .child(entry.badge || "Hit"),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(div().truncate().text_size(11.5).font_medium().text_color(t.foreground).child(entry.name))
            .when(Boolean(entry.info), (el) =>
              el.child(div().truncate().text_size(10).text_color(t.dim).child(entry.info)),
            ),
        )
        .when(Boolean(entry.spaceName), (el) =>
          el.child(div().text_size(9.5).px(4).py(1).rounded(4).bg(t.raised).text_color(t.dim).flex_none().child(entry.spaceName)),
        )
        .when(isHighlighted, (el) => el.child(div().text_size(10).text_color(t.accent).flex_none().child("↵")));
    }

    if (entry.kind === "ask_mind") {
      return h_flex()
        .id(`wall-ll-${idx}`)
        .w_full()
        .h(32)
        .px(8)
        .gap(7)
        .rounded(6)
        .items_center()
        .cursor_pointer()
        .bg(isHighlighted ? t.selected : withAlpha(t.accent, "12"))
        .border(1)
        .border_color(isHighlighted ? withAlpha(t.accent, "77") : withAlpha(t.accent, "33"))
        .hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click(() => attempt(() => activateEntry(entry)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_semibold().text_color(t.accent).child(entry.name))
        .when(isHighlighted, (el) => el.child(div().text_size(10).text_color(t.accent).flex_none().child("↵")));
    }

    const { breed } = spaceColorInfo(entry.space ?? { id: entry.spaceId, name: entry.spaceName });
    const elapsed = entry.since ? formatElapsed(entry.since, now) : "";
    const isFocused = Boolean(entry.terminal && f?.terminal === entry.terminal);
    const isBlocked = entry.status === "blocked";
    const isRemote = Boolean(entry.rawMachine || String(entry.terminal || "").includes("/"));

    const leadEl =
      entry.kind === "tab"
        ? programIcon(t, { name: entry.program }) ?? statusBadge(t, entry.status, true)
        : prefs.cats
          ? companionAvatarEl(breed, entry.status, 20, { pack: prefs.pack, avatarLabel: entry.avatar, isRemote })
          : statusBadge(t, entry.status, true);

    return h_flex()
      .id(`wall-ll-${idx}`)
      .w_full()
      .h(32)
      .px(8)
      .gap(7)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .when(isHighlighted, (el) => el.bg(t.selected).border(1).border_color(withAlpha(t.accent, "55")))
      .when(!isHighlighted && isBlocked, (el) => el.bg(withAlpha(t.blocked, "18")))
      .when(!isHighlighted && !isBlocked && isFocused, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover))
      .tooltip(`${[entry.name, entry.spaceName, entry.info].filter(Boolean).join(" · ")} (${entry.machine})`)
      .on_mouse_down("left", stop)
      .on_click(() => attempt(() => activateEntry(entry)))
      .when(Boolean(leadEl), (el) => el.child(leadEl))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(5)
              .items_center()
              .child(
                div()
                  .truncate()
                  .text_size(12)
                  .font_medium()
                  .text_color(isBlocked ? t.blocked : t.foreground)
                  .child(entry.name),
              )
              .when(Boolean(entry.spaceName && entry.name !== entry.spaceName), (el) =>
                el.child(div().text_size(10.5).text_color(t.dim).truncate().child(`· ${entry.spaceName}`)),
              )
              .when(entry.kind === "space", (el) =>
                el.child(div().text_size(10).px(4).py(1).rounded(4).bg(t.raised).text_color(t.dim).child("space")),
              ),
          ),
      )
      .when(Boolean(entry.rawMachine), (el) => el.child(machineChip(entry.rawMachine, dark, true)))
      .when(Boolean(elapsed), (el) => el.child(div().text_size(10.5).text_color(t.dim).flex_none().child(elapsed)))
      .when(isHighlighted, (el) => el.child(div().text_size(10).text_color(t.accent).flex_none().child("↵")));
  });

  const titleText = searchRes?.query === query && searchRes?.error ? "Search unavailable · live matches" : p.quickJump
    ? `Quick Jump · ${ag.length} live`
    : `${packMeta(prefs.pack).dockTitle} · ${ag.length} live`;

  return v_flex()
    .id("space-wall-lounge-list")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          closeOverlay(p.overlay);
          return;
        }
        if (e.key === "down" || e.key === "arrowdown") {
          keyCx.stop_propagation();
          const list = view._quickJumpItems ?? [];
          const n = Math.max(1, list.length || view._quickJumpCount || 1);
          view.quickJumpIdx = ((view.quickJumpIdx ?? 0) + 1) % n;
          view.quickJumpKey = list[view.quickJumpIdx]?.key ?? null;
          keyCx.notify();
          return;
        }
        if (e.key === "up" || e.key === "arrowup") {
          keyCx.stop_propagation();
          const list = view._quickJumpItems ?? [];
          const n = Math.max(1, list.length || view._quickJumpCount || 1);
          view.quickJumpIdx = (((view.quickJumpIdx ?? 0) - 1) % n + n) % n;
          view.quickJumpKey = list[view.quickJumpIdx]?.key ?? null;
          keyCx.notify();
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .p(10)
    .gap(6)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .pb(4)
        .border_b(1)
        .border_color(t.border)
        .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(titleText))
        .child(
          h_flex()
            .id("wall-ll-close")
            .size(20)
            .rounded(5)
            .items_center()
            .justify_center()
            .cursor_pointer()
            .text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_mouse_down("left", stop)
            .on_click(() => closeOverlay(p.overlay))
            .child(wallIcon("close", 11)),
        ),
    )
    .when(Boolean(view?.quickJumpInput), (el) =>
      el.child(
        h_flex()
          .w_full()
          .h(28)
          .gap(5)
          .items_center()
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .h_full()
              .px(6)
              .rounded(6)
              .bg(t.raised)
              .border(1)
              .border_color(t.border)
              .items_center()
              .child(Input.new(view.quickJumpInput).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground)),
          )
          .when(Boolean(query), (row) => {
            const isStarred = String(shared(CONSTELLATION_KEY) ?? "").trim().toLowerCase() === query.toLowerCase();
            return row.child(
              h_flex()
                .id("wall-ll-star")
                .h(28)
                .px(8)
                .rounded(6)
                .items_center()
                .flex_none()
                .cursor_pointer()
                .bg(isStarred ? withAlpha(t.working, "28") : t.raised)
                .border(1)
                .border_color(isStarred ? t.working : t.border)
                .text_size(11)
                .font_semibold()
                .text_color(isStarred ? t.working : t.muted)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip(isStarred ? "Clear Constellation stars" : `Constellation: star every match for "${query}" across the wall`)
                .on_mouse_down("left", stop)
                .on_click(() => {
                  setShared(CONSTELLATION_KEY, isStarred ? "" : query);
                  closeOverlay(p.overlay);
                })
                .child(isStarred ? "★ Clear" : "★ Star"),
            );
          }),
      ),
    )
    .when(Boolean(view?.quickJumpInput && p.quickJump), (el) => {
      const activeSp = sp.find((s) => s.active);
      const activeSlug = activeSp?.name ? String(activeSp.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") : "";
      const filterChips = [
        ...(activeSlug ? [{ label: `space:${activeSlug}`, token: `space:${activeSlug}` }] : []),
        { label: "kind:decision", token: "kind:decision" },
        { label: "kind:card", token: "kind:card" },
        { label: "since:7d", token: "since:7d" },
      ];
      return el.child(
        h_flex()
          .gap(4)
          .items_center()
          .children(
            filterChips.map((fc, fIdx) => {
              const active = query.toLowerCase().includes(fc.token.toLowerCase());
              return h_flex()
                .id(`wall-qj-chip-${fIdx}`)
                .px(6)
                .py(2)
                .rounded(5)
                .cursor_pointer()
                .bg(active ? withAlpha(t.accent, "24") : t.raised)
                .border(1)
                .border_color(active ? withAlpha(t.accent, "66") : t.border)
                .text_size(10)
                .text_color(active ? t.accent : t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_mouse_down("left", stop)
                .on_click((_e, chipCx) => {
                  const cur = readInputDraft(view.quickJumpInput).trim();
                  const next = active
                    ? cur.replace(new RegExp(`\\b${fc.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "ig"), "").replace(/\s+/g, " ").trim()
                    : `${fc.token} ${cur}`.trim();
                  view.quickJumpInput.set_value(next);
                  view.quickJumpInput.focus();
                  chipCx.notify();
                })
                .child(fc.label);
            }),
          ),
      );
    })
    .child(
      v_flex()
        .max_h(330)
        .gap(2)
        .overflow_y_scrollbar()
        .children(rows)
        .when(!rows.length, (el) =>
          el.child(
            div()
              .px(6)
              .py(10)
              .text_size(11)
              .text_color(t.dim)
              .child(query ? `No matches for "${query}"` : "No live agents right now."),
          ),
        ),
    )
    .child(
      h_flex()
        .pt(4)
        .border_t(1)
        .border_color(t.border)
        .items_center()
        .justify_between()
        .child(div().text_size(10).text_color(t.dim).child("↑↓ navigate · Enter jump · Esc close"))
        .when(query.length > 0, (el) =>
          el.child(div().text_size(10).text_color(t.dim).child(`${combined.length} ${combined.length === 1 ? "match" : "matches"}`)),
        ),
    );
}

// ── Ground Control ("Major Tom"), Visit/Compare, Letter Jump & Triage ───────

function getMayorProfile() {
  const custom = shared(MAYOR_PROFILE_KEY);
  const name = typeof custom?.name === "string" && custom.name.trim() ? custom.name.trim().slice(0, 28) : "Major Tom";
  const shortName = typeof custom?.shortName === "string" && custom.shortName.trim() ? custom.shortName.trim().slice(0, 14) : "Ground Ctrl";
  const role = typeof custom?.role === "string" && custom.role.trim() ? custom.role.trim().slice(0, 48) : "Mission Control Mayor";
  const rawAvatar = typeof custom?.avatar === "string" ? custom.avatar.trim() : "";
  const safeAvatar =
    rawAvatar &&
    !rawAvatar.includes("..") &&
    /^(?:avatars|mods\/[A-Za-z0-9._-]+)\/[A-Za-z0-9._-]+\.(?:png|jpg|jpeg|webp|svg)$/i.test(rawAvatar)
      ? rawAvatar
      : "";
  return { name, shortName, role, avatar: safeAvatar, hasBackend: Boolean(custom?.backendReady) };
}

function renderMayorAvatar(prof, size = 24) {
  const src = prof?.avatar || `mods/${WALL_ID}/cats/marmalade-idle.svg`;
  return image(src).w(size).h(size).rounded(Math.max(4, Math.round(size / 4))).flex_none();
}

function setFilesDrawerMode(mode) {
  const next = mode === "files" || mode === "changes" ? mode : "off";
  const panel = sidePanelState();
  if (panel.tabs.length) {
    if (next === "off") run("layout.hide", { id: "panel" });
    else if (!(panel.open && panel.active === next)) toggleSidePanelTab(next);
    return;
  }
  if (!findNode(layout(), WALL_ID)) {
    setPrefs({ filesDrawer: next });
    return;
  }
  refreshWallFromPrefs({ filesDrawer: next });
}

function filesDrawerMode() {
  const panel = sidePanelState();
  if (!panel.tabs.length) return getPrefs().filesDrawer;
  return panel.open && (panel.active === "files" || panel.active === "changes") ? panel.active : "off";
}

function cycleFilesDrawer() {
  const cur = filesDrawerMode();
  const next = cur === "off" ? "files" : cur === "files" ? "changes" : "off";
  setFilesDrawerMode(next);
}

function resolveAgentOrSpaceTarget(query) {
  const q = String(query ?? "").trim();
  if (!q) return null;
  const sp = spaces();
  const ps = panes();
  const ag = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const matches = computeQuickJumpMatches(q, { sp, ps, ag, labels });
  return matches[0] ?? null;
}

function makeSlotFromEntry(entry) {
  if (!entry || !entry.terminal || !entry.spaceId) return null;
  return {
    key: `t:${entry.terminal}`,
    spaceId: entry.spaceId,
    spaceIds: [entry.spaceId],
    name: entry.name || entry.spaceName || "agent",
    terminal: entry.terminal,
    perTerminal: true,
  };
}

function visitAgentOnWall(targetOrEntry) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) {
    if (targetOrEntry?.agent) {
      jumpToAgent(targetOrEntry.agent);
      return true;
    }
    return false;
  }
  const entry = typeof targetOrEntry === "string" ? resolveAgentOrSpaceTarget(targetOrEntry) : targetOrEntry;
  const targetSlot = makeSlotFromEntry(entry);
  if (!targetSlot) {
    notify({ title: "Space Wall", body: `Could not find "${typeof targetOrEntry === "string" ? targetOrEntry : "agent"}" to visit.`, level: "warning" });
    return false;
  }
  const f = focused();
  const focusedSlot = saved.slots.find((s) => s.terminal === f?.terminal);
  const visit = buildVisitState(
    { ...saved, splitTree: currentSyncedTree(saved, layout()) },
    targetSlot,
    {
      focusedSlotKey: focusedSlot ? slotKeyOf(focusedSlot) : null,
      focusTerminal: f?.terminal ?? null,
      label: `Visiting ${targetSlot.name}`,
    },
  );
  if (!visit) return false;
  const nextSaved = { ...saved, ...visit };
  setShared(STATE_KEY, nextSaved);
  const nextTree = buildWallTree(layout(), visit.slots, getPrefs(), shared(SIZE_KEY), {
    splitTree: visit.splitTree,
    customTree: visit.customTree,
    maximizedKey: null,
  });
  run("layout.set", { layout: nextTree });
  if (targetSlot.terminal) run("pane.focus", { terminal: targetSlot.terminal });
  return true;
}

function compareAgentsOnWall(targetA, targetB) {
  const saved = shared(STATE_KEY);
  if (!saved?.slots?.length || !findNode(layout(), WALL_ID)) return false;
  const entryA = typeof targetA === "string" ? resolveAgentOrSpaceTarget(targetA) : targetA;
  const entryB = typeof targetB === "string" ? resolveAgentOrSpaceTarget(targetB) : targetB;
  const slotA = makeSlotFromEntry(entryA);
  const slotB = makeSlotFromEntry(entryB);
  if (!slotA || !slotB) {
    notify({ title: "Space Wall", body: "Need two live agents or tabs to compare side-by-side.", level: "warning" });
    return false;
  }
  const f = focused();
  const cmp = buildCompareState(
    { ...saved, splitTree: currentSyncedTree(saved, layout()) },
    slotA,
    slotB,
    { focusTerminal: f?.terminal ?? null, label: `${slotA.name} vs ${slotB.name}` },
  );
  if (!cmp) return false;
  const nextSaved = { ...saved, ...cmp };
  setShared(STATE_KEY, nextSaved);
  const nextTree = buildWallTree(layout(), cmp.slots, getPrefs(), shared(SIZE_KEY), {
    splitTree: cmp.splitTree,
    customTree: true,
    maximizedKey: null,
  });
  run("layout.set", { layout: nextTree });
  if (slotA.terminal) run("pane.focus", { terminal: slotA.terminal });
  return true;
}

function returnFromVisit() {
  const saved = shared(STATE_KEY);
  const ret = saved?.visitReturnTo;
  if (!ret || !findNode(layout(), WALL_ID)) {
    notify({ title: "Space Wall", body: "No Visit or Compare snapshot to return to.", level: "info" });
    return false;
  }
  const prefs = getPrefs();
  const reconciled = reconcileSlots(ret.slots, spaces(), panes(), agents(), {
    mergeByName: prefs.merge,
    perTerminal: ret.mode === "space" || ret.mode === "all",
  });
  if (!reconciled.length) return false;
  const nextTreeSpec = reconcileSplitTree(ret.splitTree, reconciled, { density: prefs.density, size: shared(SIZE_KEY) });
  const nextSaved = {
    ...saved,
    slots: reconciled,
    splitTree: nextTreeSpec,
    customTree: Boolean(ret.customTree),
    maximizedKey: ret.maximizedKey ?? null,
    visitReturnTo: null,
    visitBanner: null,
  };
  setShared(STATE_KEY, nextSaved);
  const nextTree = buildWallTree(layout(), reconciled, prefs, shared(SIZE_KEY), {
    splitTree: nextTreeSpec,
    customTree: Boolean(ret.customTree),
    maximizedKey: ret.maximizedKey ?? null,
  });
  run("layout.set", { layout: nextTree });
  if (ret.focusTerminal) focusTerminalTile(ret.focusTerminal, reconciled);
  return true;
}

function keepVisitedWall() {
  const saved = shared(STATE_KEY);
  if (!saved?.visitReturnTo) return;
  setShared(STATE_KEY, { ...saved, visitReturnTo: null, visitBanner: null });
}

function stepWallFocusHistory(delta) {
  const hist = shared(FOCUS_HIST_KEY);
  const liveSet = new Set(panes().map((p) => p.terminal).filter(Boolean));
  const { target, history: nextHist } = stepFocusHistory(hist, delta, liveSet);
  if (!target?.terminal) {
    notify({ title: "Space Wall", body: delta < 0 ? "At start of focus history." : "At newest focus history entry.", level: "info" });
    return;
  }
  setShared(FOCUS_HIST_KEY, nextHist);
  const ag = agents().find((a) => a.address === target.terminal);
  if (ag) jumpToAgent(ag);
  else run("pane.focus", { terminal: target.terminal });
}

function applyTriageOp(termAddr, op, agentObj = null) {
  if (!termAddr) return;
  const cur = { ...(shared(TRIAGE_KEY) ?? {}) };
  const prev = { ...(cur[termAddr] ?? {}) };
  const now = Date.now();
  const turn = Number(agentObj?.turn) || 0;
  if (op === "settle") {
    // The stored flag stays set after the agent finishes again, so toggle what is in effect now, not the flag
    prev.settled = !evaluateAgentTriage(agentObj ?? { status: "done" }, prev, now).settled;
    prev.settledTurn = turn;
    prev.settledSince = Number(agentObj?.since) || 0;
    prev.unread = false;
  } else if (op === "snooze") {
    prev.snoozeUntil = Number(prev.snoozeUntil) > now ? 0 : now + 15 * 60 * 1000;
  } else if (op === "pin") {
    prev.pinned = !prev.pinned;
  } else if (op === "unread") {
    prev.unread = !prev.unread;
    if (prev.unread) prev.settled = false;
  } else if (op === "clear") {
    delete cur[termAddr];
    setShared(TRIAGE_KEY, cur);
    return;
  }
  cur[termAddr] = prev;
  setShared(TRIAGE_KEY, cur);
}

function settleAgents(agentList) {
  const cur = { ...(shared(TRIAGE_KEY) ?? {}) };
  let changed = false;
  for (const a of agentList ?? []) {
    if (!a?.address) continue;
    const prev = { ...(cur[a.address] ?? {}) };
    prev.settled = true;
    prev.settledTurn = Number(a.turn) || 0;
    prev.settledSince = Number(a.since) || 0;
    prev.unread = false;
    cur[a.address] = prev;
    changed = true;
  }
  if (changed) setShared(TRIAGE_KEY, cur);
}

function renderAttentionMenu(view, p) {
  const t = theme();
  const ag = agents();
  const sp = spaces();
  const byAddr = new Map(ag.map((a) => [a.address, a]));
  const spaceById = new Map(sp.map((s) => [s.id, s]));
  const nameOf = agentNamer();
  const now = Date.now();
  const queue = attentionNow(ag);
  const blocked = queue.filter((q) => q.blocked);
  const finished = queue.filter((q) => !q.blocked);

  const row = (q, idx, isBlocked) => {
    const a = byAddr.get(q.address);
    if (!a) return null;
    const s = spaceById.get(a.space);
    const meta = [s?.name || a.space_name, machineLabel(s?.machine)].filter(Boolean).join(" · ");
    const elapsed = formatElapsed(a.since, now);
    return h_flex()
      .id(`wall-attn-row-${isBlocked ? "b" : "d"}-${idx}`)
      .w_full()
      .h(30)
      .px(8)
      .gap(7)
      .rounded(6)
      .items_center()
      .cursor_pointer()
      .when(isBlocked, (el) => el.bg(withAlpha(t.blocked, "12")).hover((st) => st.bg(withAlpha(t.blocked, "22"))))
      .when(!isBlocked, (el) => el.hover((st) => st.bg(t.hover)))
      .on_mouse_down("left", stop)
      .on_click(() => {
        dismissPopup(p.overlay);
        attempt(() => {
          const slots = shared(STATE_KEY)?.slots ?? [];
          const onWall = slots.some((sl) => sl.terminal === a.address || slotOwnsSpace(sl, a.space));
          if (onWall) jumpToAgent(a);
          else visitAgentOnWall({ terminal: a.address, spaceId: a.space, name: nameOf(a) });
        });
      })
      .child(div().size(7).rounded(4).flex_none().bg(isBlocked ? t.blocked : t.done))
      .child(div().min_w(0).truncate().text_size(12).font_medium().text_color(t.foreground).child(nameOf(a)))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(meta))
      .when(Boolean(elapsed), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(elapsed)))
      .when(!isBlocked, (el) =>
        el.child(
          h_flex()
            .id(`wall-attn-dismiss-${idx}`)
            .size(20)
            .rounded(4)
            .items_center()
            .justify_center()
            .flex_none()
            .text_size(11)
            .text_color(t.dim)
            .hover((st) => st.bg(t.selected).text_color(t.foreground))
            .tooltip("Mark read")
            .on_mouse_down("left", stop)
            .on_click((_e, clickCx) => {
              clickCx.stop_propagation();
              attempt(() => settleAgents([a]));
              if (!blocked.length && finished.length <= 1) dismissPopup(p.overlay);
              else clickCx.notify();
            })
            .child("✓"),
        ),
      );
  };

  return v_flex()
    .id("space-wall-attention-menu")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(10)
    .p(10)
    .gap(6)
    .child(
      popupTitle(
        t,
        p,
        blocked.length && finished.length
          ? "Attention"
          : blocked.length
            ? `Needs you (${blocked.length})`
            : `Finished (${finished.length})`,
        "wall-attn-close",
      ),
    )
    .when(!queue.length, (el) => el.child(div().px(4).py(10).text_size(12).text_color(t.muted).child("Everyone is clear right now.")))
    .when(queue.length > 0, (el) =>
      el.child(
        v_flex()
          .id("wall-attn-scroll")
          .max_h(340)
          .gap(2)
          .overflow_y_scrollbar()
          .when(blocked.length > 0, (box) =>
            box
              .child(
                h_flex()
                  .px(6)
                  .py(2)
                  .items_center()
                  .justify_between()
                  .child(div().text_size(10).font_semibold().text_color(t.blocked).child(`NEEDS YOU · ${blocked.length}`))
                  .child(
                    h_flex()
                      .id("wall-attn-lap")
                      .h(18)
                      .px(6)
                      .rounded(4)
                      .items_center()
                      .cursor_pointer()
                      .text_size(10.5)
                      .font_medium()
                      .text_color(t.accent)
                      .hover((st) => st.bg(withAlpha(t.accent, "1c")))
                      .tooltip("Step through blocked agents longest-wait first")
                      .on_mouse_down("left", stop)
                      .on_click(() => {
                        dismissPopup(p.overlay);
                        attempt(() => lapNext());
                      })
                      .child("Answer Lap →"),
                  ),
              )
              .children(blocked.map((q, i) => row(q, i, true)).filter(Boolean)),
          )
          .when(finished.length > 0, (box) =>
            box
              .child(
                h_flex()
                  .px(6)
                  .pt(blocked.length ? 8 : 2)
                  .pb(2)
                  .items_center()
                  .justify_between()
                  .child(div().text_size(10).font_semibold().text_color(t.dim).child(`FINISHED · ${finished.length}`))
                  .child(
                    h_flex()
                      .id("wall-attn-mark-all")
                      .h(18)
                      .px(6)
                      .rounded(4)
                      .items_center()
                      .cursor_pointer()
                      .text_size(10.5)
                      .text_color(t.muted)
                      .hover((st) => st.bg(t.hover).text_color(t.foreground))
                      .on_mouse_down("left", stop)
                      .on_click((_e, clickCx) => {
                        attempt(() => settleAgents(finished.map((q) => byAddr.get(q.address)).filter(Boolean)));
                        if (!blocked.length) dismissPopup(p.overlay);
                        else clickCx.notify();
                      })
                      .child("Mark all read"),
                  ),
              )
              .children(finished.map((q, i) => row(q, i, false)).filter(Boolean)),
          ),
      ),
    );
}

function openLoungeModeMenu(anchor = null) {
  openWallPopup(
    { loungeModeMenu: true },
    { width: 196, height: 74, at: anchor, above: true, fallbackX: 12 },
  );
}

function renderLoungeModeMenu(view, p) {
  const t = theme();
  const cur = getPrefs().loungeMode === "attention" ? "attention" : "all";
  const ag = agents();
  const now = Date.now();
  const triageMap = shared(TRIAGE_KEY) ?? {};
  const doneSinceMap = shared(DONE_SINCE_KEY) ?? {};
  let attentionCount = 0;
  for (const a of ag) {
    const tr = evaluateAgentTriage(a, triageMap[a.address], now, { doneGraceMs: 2000, doneSinceMs: doneSinceMap[a.address] });
    if (tr?.needsAttention || tr?.pinned) attentionCount += 1;
  }
  const opts = [
    { id: "all", label: "All", count: ag.length },
    { id: "attention", label: "Needs attention", count: attentionCount },
  ];

  return v_flex()
    .id("space-wall-lounge-mode-menu")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(8)
    .p(5)
    .gap(1)
    .children(
      opts.map((opt) => {
        const active = cur === opt.id;
        return h_flex()
          .id(`wall-lounge-mode-opt-${opt.id}`)
          .w_full()
          .h(26)
          .px(7)
          .gap(6)
          .rounded(5)
          .items_center()
          .cursor_pointer()
          .when(active, (el) => el.bg(withAlpha(t.accent, "18")))
          .hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop)
          .on_click(() => {
            dismissPopup(p.overlay);
            attempt(() => refreshWallFromPrefs({ loungeMode: opt.id }));
          })
          .child(div().w(12).text_size(11).text_color(t.accent).child(active ? "✓" : ""))
          .child(
            div()
              .flex_1()
              .text_size(11.5)
              .when(active, (el) => el.font_medium().text_color(t.foreground))
              .when(!active, (el) => el.text_color(t.foreground))
              .child(opt.label),
          )
          .child(div().text_size(10).text_color(t.dim).child(String(opt.count)));
      }),
    );
}

function openLoungeSortMenu(anchor = null) {
  openWallPopup(
    { loungeSortMenu: true },
    { width: 176, height: 158, at: anchor, above: true, fallbackX: 82 },
  );
}

function renderLoungeSortMenu(view, p) {
  const t = theme();
  const cur = getPrefs().loungeSort || "space";
  const opts = [
    { id: "space", label: "Space", hint: "grouped" },
    { id: "az", label: "A–Z", hint: "name" },
    { id: "status", label: "Status", hint: "triage" },
    { id: "mru", label: "MRU", hint: "recent" },
    { id: "lru", label: "LRU", hint: "oldest" },
  ];

  return v_flex()
    .id("space-wall-lounge-sort-menu")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(8)
    .p(5)
    .gap(1)
    .children(
      opts.map((opt) => {
        const active = cur === opt.id;
        return h_flex()
          .id(`wall-lounge-sort-opt-${opt.id}`)
          .w_full()
          .h(26)
          .px(7)
          .gap(6)
          .rounded(5)
          .items_center()
          .cursor_pointer()
          .when(active, (el) => el.bg(withAlpha(t.accent, "18")))
          .hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop)
          .on_click(() => {
            dismissPopup(p.overlay);
            attempt(() => setPrefs({ loungeSort: opt.id }));
          })
          .child(div().w(12).text_size(11).text_color(t.accent).child(active ? "✓" : ""))
          .child(
            div()
              .flex_1()
              .text_size(11.5)
              .when(active, (el) => el.font_medium().text_color(t.foreground))
              .when(!active, (el) => el.text_color(t.foreground))
              .child(opt.label),
          )
          .child(div().text_size(10).text_color(t.dim).child(opt.hint));
      }),
    );
}

function openTriageMenu(agent, displayLabel, anchor = null, { below = false } = {}) {
  openWallPopup(
    { triageMenu: true, terminal: agent.address, spaceId: agent.space, label: displayLabel },
    { width: 224, height: hubCan("relay") ? 268 : 240, at: anchor && below ? { x: anchor.x + 60 * zoomOf(), y: anchor.y } : anchor, above: Boolean(anchor) && !below },
  );
}

function renderTriageMenu(view, p) {
  const t = theme();
  const ag = agents().find((a) => a.address === p.terminal);
  const curMap = shared(TRIAGE_KEY) ?? {};
  const tr = evaluateAgentTriage(ag ?? { status: "idle" }, curMap[p.terminal], Date.now());
  const f = focused();
  const canCompare = Boolean(f?.terminal && f.terminal !== p.terminal);

  const rowBtn = (id, label, onClick, accent = false) =>
    h_flex()
      .id(id)
      .w_full()
      .h(26)
      .px(8)
      .rounded(5)
      .items_center()
      .cursor_pointer()
      .text_size(11.5)
      .text_color(accent ? t.accent : t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", stop)
      .on_click(() => {
        dismissPopup(p.overlay);
        attempt(onClick);
      })
      .child(label);

  return v_flex()
    .id("space-wall-triage-menu")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(8)
    .p(6)
    .gap(2)
    .child(div().px(8).py(3).text_size(11).font_semibold().text_color(t.muted).truncate().child(p.label || p.terminal))
    .child(div().h(1).bg(t.border).my(2))
    .child(rowBtn("wall-tr-goal", goalOf(shared(GOALS_KEY), p.terminal) ? "Change goal…" : "Set a goal…", () => openGoalPopup(p.terminal, p.label)))
    .when(hubCan("relay"), (el) => el.child(rowBtn("wall-tr-pass", "Pass work on…", () => openBatonPopup(p.terminal, p.label))))
    .when(f?.terminal !== p.terminal, (el) =>
      el.child(
        rowBtn("wall-tr-visit", "Visit, then come back", () => {
          visitAgentOnWall({ terminal: p.terminal, spaceId: p.spaceId, name: p.label });
        }),
      ),
    )
    .when(canCompare, (el) =>
      el.child(
        rowBtn("wall-tr-compare", "Compare with the focused one", () => {
          const spA = spaces().find((s) => s.tabs.some((tb) => panes().some((pn) => pn.tab === tb.id && pn.terminal === f.terminal)));
          const lbls = wallLabels(shared("names.hidden") ? [] : terminals());
          const nameA = lbls.get(f.terminal)?.name || spA?.name || "Current";
          compareAgentsOnWall(
            { terminal: f.terminal, spaceId: spA?.id ?? p.spaceId, name: nameA },
            { terminal: p.terminal, spaceId: p.spaceId, name: p.label },
          );
        }),
      ),
    )
    .child(div().h(1).bg(t.border).my(2))
    .child(rowBtn("wall-tr-settle", tr.settled ? "Unsettle" : "Settle until it finishes again", () => applyTriageOp(p.terminal, "settle", ag)))
    .child(rowBtn("wall-tr-snooze", tr.snoozed ? "Unsnooze" : "Snooze 15 minutes", () => applyTriageOp(p.terminal, "snooze", ag)))
    .child(rowBtn("wall-tr-pin", tr.pinned ? "Unpin" : "Pin to front", () => applyTriageOp(p.terminal, "pin", ag)))
    .child(rowBtn("wall-tr-unread", tr.unread ? "Clear unread mark" : "Mark unread", () => applyTriageOp(p.terminal, "unread", ag)));
}

function appendMayorMessage(role, text) {
  const cur = Array.isArray(shared(MAYOR_CHAT_KEY)) ? shared(MAYOR_CHAT_KEY) : [];
  const next = [...cur, { role, text: String(text || ""), at: Date.now() }].slice(-24);
  setShared(MAYOR_CHAT_KEY, next);
}

/**
 * Collect a finished mayor-feed reply into the chat, once, and run its actions.
 * Runs from the always-mounted nav instance, so a reply still lands when the popup
 * was closed while Major Tom was thinking. Returns the chat timestamp, or 0.
 */
function collectMayorReply() {
  const step = nextMayorReply(shared(MAYOR_RES_KEY), shared(MAYOR_DONE_KEY), Date.now());
  if (!step) return 0;
  setShared(MAYOR_DONE_KEY, step.id); // before the actions: they may rebuild the layout and remount us
  if (step.reply) appendMayorMessage("mayor", step.reply);
  const at = step.reply ? shared(MAYOR_CHAT_KEY)?.at(-1)?.at || 0 : 0;
  if (step.actions.length) {
    const res = applyMayorActions(step.actions);
    if (!res.ok) appendMayorMessage("mayor", res.error || "Could not complete that action.");
  }
  return at;
}

function applyMayorActions(actions) {
  let ok = true;
  let error = "";
  for (const act of actions ?? []) {
    if (!act || typeof act !== "object") continue;
    if (act.kind === "wallCmd" && typeof act.cmd === "string") {
      dispatchWallCommand(act.cmd);
    } else if (act.kind === "setDensity" && typeof act.density === "string") {
      refreshWallFromPrefs({ density: act.density });
    } else if (act.kind === "visit") {
      if (act.terminal) {
        const liveAg = agents().find((a) => a.address === act.terminal);
        const livePn = panes().find((pn) => pn.terminal === act.terminal);
        if (liveAg || livePn) {
          if (!visitAgentOnWall({ terminal: act.terminal, spaceId: liveAg?.space ?? act.spaceId, name: act.target || act.terminal })) {
            ok = false;
            error = "Open Space Wall first to visit a session.";
          }
        } else {
          const msg = `${act.target || "That session"} is no longer live.`;
          notify({ title: "Space Wall", body: msg, level: "warning" });
          ok = false;
          error = msg;
        }
      } else if (typeof act.target === "string") {
        if (!visitAgentOnWall(act.target)) {
          ok = false;
          error = `Could not find "${act.target}" to visit.`;
        }
      }
    } else if (act.kind === "compare") {
      if (act.terminalA && act.terminalB) {
        const liveTerms = new Set(panes().map((pn) => pn.terminal));
        if (liveTerms.has(act.terminalA) && liveTerms.has(act.terminalB)) {
          if (
            !compareAgentsOnWall(
              { terminal: act.terminalA, spaceId: act.spaceIdA, name: act.a || act.terminalA },
              { terminal: act.terminalB, spaceId: act.spaceIdB, name: act.b || act.terminalB },
            )
          ) {
            ok = false;
            error = "Open Space Wall first to compare sessions.";
          }
        } else {
          const msg = "One of those sessions is no longer live.";
          notify({ title: "Space Wall", body: msg, level: "warning" });
          ok = false;
          error = msg;
        }
      } else if (typeof act.a === "string" && typeof act.b === "string") {
        if (!compareAgentsOnWall(act.a, act.b)) {
          ok = false;
          error = "Need two live agents or tabs to compare side-by-side.";
        }
      }
    } else if (act.kind === "visitBack") {
      if (!returnFromVisit()) {
        ok = false;
        error = "No Visit or Compare snapshot to return to.";
      }
    } else if (act.kind === "visitKeep") {
      keepVisitedWall();
    } else if (act.kind === "openJump") {
      openQuickJumpPopup();
    } else if (act.kind === "setFilesDrawer") {
      setFilesDrawerMode(act.mode);
    } else if (act.kind === "toggleFiles") {
      cycleFilesDrawer();
    } else if (act.kind === "resetWall") {
      resetWallSlots();
    } else if (act.kind === "constellation") {
      setShared(CONSTELLATION_KEY, String(act.query ?? "").trim());
    } else if (act.kind === "stageSet" && typeof act.value === "string") {
      const v = act.value.toLowerCase();
      if (v === "play" || v === "auto") setPrefs({ stageMotion: "auto" });
      else if (v === "still" || v === "pause") setPrefs({ stageMotion: "still" });
      else if (v === "off") setPrefs({ stageMotion: "off" });
      else {
        const st = shared(STAGE_KEY);
        const match = (st?.acts ?? []).find(
          (a) => a.id.toLowerCase().includes(v) || a.title.toLowerCase().includes(v) || a.author.toLowerCase().includes(v),
        );
        if (match) {
          setPrefs({ stageMotion: "auto" });
          setShared(STAGE_SELECT_KEY, { at: Date.now(), id: match.id });
        } else {
          ok = false;
          error = `No titlebar stage act matched "${act.value}".`;
        }
      }
    } else if (act.kind === "triage" && typeof act.op === "string" && typeof act.target === "string") {
      const hit = resolveAgentOrSpaceTarget(act.target);
      if (hit?.terminal) {
        applyTriageOp(hit.terminal, act.op, hit.agent ?? null);
      } else {
        ok = false;
        error = `Could not find "${act.target}" to triage.`;
      }
    }
  }
  return { ok, error };
}

function executeMayorInput(rawText) {
  const text = String(rawText ?? "").trim();
  if (!text) return;
  appendMayorMessage("user", text);

  // 1) Instant <5ms deterministic local Space Wall execution
  const local = parseMayorCommand(text);
  if (local.handled) {
    try {
      const res = applyMayorActions(local.actions);
      appendMayorMessage("mayor", res.ok ? local.reply : res.error || "Could not complete that action.");
    } catch (e) {
      appendMayorMessage("mayor", `Hit a snag: ${String(e?.message ?? e)}`);
    }
    return;
  }

  // 2) Free-form natural language -> hand off to optional 0px `mayor-feed` fast LLM
  const prof = getMayorProfile();
  if (!prof.hasBackend) {
    appendMayorMessage("mayor", `No LLM backend connected yet. ${parseMayorCommand("help").reply}`);
    return;
  }
  const sp = spaces();
  const ag = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const ctxSnap = {
    spaces: sp.map((s) => ({ name: s.name, machine: machineLabel(s.machine) })).slice(0, 20),
    agents: ag.map((a) => ({
      name: labels.get(a.address)?.name || a.space_name || a.address,
      space: a.space_name || "",
      status: a.status,
      address: a.address,
    })).slice(0, 30),
    quota: summarizeQuotaBadges(shared(QUOTA_KEY), Date.now()).map((b) => ({
      short: b.short,
      remainingPct: b.remainingPct,
    })),
    stageActs: (shared(STAGE_KEY)?.acts ?? []).map((a) => a.id),
  };
  setShared(MAYOR_REQ_KEY, { id: `m-${Date.now()}`, prompt: text, context: ctxSnap, at: Date.now() });
}

function openMayorPopup(anchor = null) {
  closeActiveWallPopup();
  const sz = shared(SIZE_KEY);
  const w = Number(sz?.width) || 1280;
  const popupW = Math.min(430, Math.max(320, Math.floor(w - 32)));
  const x = anchor?.x !== undefined ? Math.max(12, Math.min(anchor.x - popupW + 80, w - popupW - 12)) : Math.max(12, Math.floor((w - popupW) / 2));
  const id = openOverlay({
    mod: WALL_ID,
    kind: "popup",
    width: popupW,
    at: { x, y: 42 },
    props: { mayorPopup: true },
  });
  if (id) setShared(ACTIVE_POPUP_KEY, id);
}

function renderMayorPopup(view, p) {
  const t = theme();
  const prof = getMayorProfile();
  const msgs = Array.isArray(shared(MAYOR_CHAT_KEY)) ? shared(MAYOR_CHAT_KEY) : [];
  const busy = Boolean(shared(MAYOR_BUSY_KEY)?.busy);

  const submitDraft = () => {
    const draft = readInputDraft(view?.mayorInput).trim();
    if (!draft) return;
    try {
      view.mayorInput.set_value("");
    } catch {}
    attempt(() => executeMayorInput(draft));
  };
  if (view) view._submitMayor = submitDraft;

  const quickChip = (c) =>
    h_flex()
      .id(`wall-mq-${c.id}`)
      .h(22)
      .px(8)
      .rounded(5)
      .bg(c.accent ? withAlpha(t.accent, "20") : t.raised)
      .border(1)
      .border_color(c.accent ? withAlpha(t.accent, "66") : t.border)
      .items_center()
      .flex_none()
      .cursor_pointer()
      .text_size(10.5)
      .when(c.accent, (el) => el.font_semibold().text_color(t.accent))
      .when(!c.accent, (el) => el.text_color(t.muted))
      .hover((s) => s.bg(t.hover).text_color(t.foreground).border_color(t.accent))
      .on_mouse_down("left", stop)
      .on_click(() =>
        attempt(() => {
          // Always execute typed chip actions deterministically — never silently trigger an LLM request!
          if (c.action) {
            const res = applyMayorActions([c.action]);
            appendMayorMessage("mayor", res.ok ? `Done: ${c.label}.` : res.error || `Could not run ${c.label}.`);
          } else {
            executeMayorInput(c.cmd);
          }
        }),
      )
      .child(c.label);

  // Build dynamic, situation-aware 1-click suggestions from live wall state
  const savedWall = shared(STATE_KEY);
  const agAll = agents();
  const labels = wallLabels(shared("names.hidden") ? [] : terminals());
  const blockedNamed = agAll
    .filter((a) => a.status === "blocked")
    .map((a) => ({
      name: labels.get(a.address)?.name || a.space_name || a.address,
      terminal: a.address,
      spaceId: a.space,
    }));
  const comparePair = pickMayorComparePair(agAll, {
    labels,
    triageMap: shared(TRIAGE_KEY) ?? {},
    doneSinceMap: shared(DONE_SINCE_KEY) ?? {},
    nowMs: Date.now(),
    doneGraceMs: 2000,
  });
  const dynChips = suggestMayorChips({
    visiting: Boolean(savedWall?.visitReturnTo),
    constellation: String(shared(CONSTELLATION_KEY) ?? "").trim(),
    blockedAgents: blockedNamed,
    comparePair,
    tileCount: (savedWall?.slots ?? []).length,
    hasQuota: Boolean(shared(QUOTA_KEY)?.providers?.length),
    dark: isDarkHex(t.background),
    filesOpen: filesDrawerMode() !== "off",
  });

  // Tall enough to follow a conversation, but never past the bottom of a small window.
  const roomH = (Number(shared(SIZE_KEY)?.height) || 800) - 260;
  const logH = msgs.length ? Math.max(140, Math.min(340, Math.floor(roomH))) : 110;

  const bubbleRows = msgs.slice(-MAYOR_LOG_ROWS).map((m, i) => {
    const isUser = m.role === "user";
    return h_flex()
      .id(`wall-mayor-msg-${i}`)
      .w_full()
      .when(isUser, (el) => el.justify_end())
      .child(
        div()
          .max_w(340)
          .px(9)
          .py(6)
          .rounded(8)
          .bg(isUser ? withAlpha(t.accent, "22") : t.raised)
          .border(1)
          .border_color(isUser ? withAlpha(t.accent, "55") : t.border)
          .text_size(11.5)
          .text_color(t.foreground)
          .child(m.text),
      );
  });

  return v_flex()
    .id("space-wall-mayor-popup")
    .when(Boolean(view?.handle), (el) =>
      el.track_focus(view.handle).on_key_down((e, keyCx) => {
        if (e.key === "escape") {
          keyCx.stop_propagation();
          dismissPopup(p.overlay);
        }
      }),
    )
    .w_full()
    .bg(t.popover)
    .border(1)
    .border_color(t.border)
    .rounded(10)
    .p(10)
    .gap(8)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .pb(6)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .child(renderMayorAvatar(prof, 30))
            .child(
              v_flex()
                .gap(1)
                .child(div().text_size(13).font_semibold().text_color(t.foreground).child(`${prof.name} · Ground Control`))
                .child(
                  div()
                    .text_size(10)
                    .text_color(t.dim)
                    .child(prof.hasBackend ? `${prof.role} · Instant + Fast AI online` : `${prof.role} · Instant command mode`),
                ),
            ),
        )
        .child(
          h_flex()
            .gap(4)
            .items_center()
            .when(msgs.length > 0, (el) =>
              el.child(
                h_flex()
                  .id("wall-mayor-clear")
                  .h(20)
                  .px(6)
                  .rounded(5)
                  .items_center()
                  .cursor_pointer()
                  .text_size(10)
                  .text_color(t.dim)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_mouse_down("left", stop)
                  .on_click(() => setShared(MAYOR_CHAT_KEY, []))
                  .child("Clear"),
              ),
            )
            .child(
              h_flex()
                .id("wall-mayor-close")
                .size(22)
                .rounded(6)
                .items_center()
                .justify_center()
                .cursor_pointer()
                .text_color(t.muted)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click(() => dismissPopup(p.overlay))
                .child(svg("mods/pane/close.svg").size(12)),
            ),
        ),
    )
    .child(
      h_flex()
        .flex_none()
        .flex_wrap()
        .gap(4)
        .children(dynChips.map((c) => quickChip(c))),
    )
    .child(
      v_flex()
        .id("wall-mayor-log")
        .h(logH)
        .flex_none()
        .pr(14) // the scroll bar floats over the content; keep a strip free for it
        .gap(5)
        .overflow_y_scrollbar()
        .when(Boolean(view?.mayorScroll), (el) => el.track_scroll(view.mayorScroll))
        .children(bubbleRows)
        .when(!bubbleRows.length, (el) =>
          el.child(
            div()
              .py(12)
              .px(6)
              .text_size(11.5)
              .text_color(t.dim)
              .child(`Hey, I'm ${prof.name} — no manual needed. Pick a suggestion above or just tell me what you want (like "2x2", "visit Nova", or "compare A and B").`),
          ),
        )
        .when(busy, (el) =>
          el.child(
            h_flex()
              .gap(5)
              .items_center()
              .px(4)
              .text_size(11)
              .text_color(t.muted)
              .child(svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.accent).spin(900))
              .child(`${prof.name} is thinking…`),
          ),
        ),
    )
    .when(Boolean(view?.mayorInput), (el) =>
      el.child(
        h_flex()
          .w_full()
          .h(30)
          .gap(6)
          .items_center()
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .h_full()
              .px(8)
              .rounded(6)
              .bg(t.raised)
              .border(1)
              .border_color(t.accent)
              .items_center()
              .child(Input.new(view.mayorInput).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground)),
          )
          .child(
            h_flex()
              .id("wall-mayor-send")
              .h(30)
              .px(10)
              .rounded(6)
              .bg(withAlpha(t.accent, "24"))
              .items_center()
              .cursor_pointer()
              .text_size(11.5)
              .font_semibold()
              .text_color(t.accent)
              .hover((s) => s.bg(withAlpha(t.accent, "38")))
              .on_mouse_down("left", stop)
              .on_click(() => submitDraft())
              .child("Go ↵"),
          ),
      ),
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
    if (p.askPopup || p.batonPopup || p.goalPopup) {
      if (p.overlay) setShared(ACTIVE_POPUP_KEY, p.overlay);
      return p.askPopup ? initAskPopup(this, p, cx) : p.batonPopup ? initBatonPopup(this, p, cx) : initGoalPopup(this, p, cx);
    }
    if (p.sky) return initSky(this, p, cx);
    if (p.presets) {
      if (p.overlay) setShared(ACTIVE_POPUP_KEY, p.overlay);
      const saved = shared(STATE_KEY);
      const synced = saved ? currentSyncedTree(saved, layout()) : null;
      this.presetPlaceholder = synced ? describeTreeTopology(synced) : "2×2";
      this.presetFocused = true;
      this.presetInput = InputState.new({ placeholder: this.presetPlaceholder });
      this.presetInput.on("change", (_e, eventCx) => eventCx.notify());
      this.presetInput.on("focus", (_e, eventCx) => {
        this.presetFocused = true;
        eventCx.notify();
      });
      this.presetInput.on("blur", (_e, eventCx) => {
        this.presetFocused = false;
        eventCx.notify();
      });
      this.presetInput.on("submit", (_e, eventCx) => attempt(() => this._commitPresetSave?.(eventCx)));
      this.presetInput.focus();
      cx.timer.after(200, () => {
        if (this.presetInput) this.presetInput.focus();
      });
      this.handle = cx.focus_handle();
      return;
    }
    if (p.loungeList) {
      if (p.overlay) setShared(ACTIVE_POPUP_KEY, p.overlay);
      this.quickJumpIdx = 0;
      this.quickJumpKey = null;
      this._quickJumpCount = 0;
      this._quickJumpItems = [];
      this.quickJumpInput = InputState.new({
        placeholder: recallBinding() ? "Jump to agent, tab, or space…" : "Jump or filter agents, tabs, spaces…",
        value: typeof p.initialQuery === "string" ? p.initialQuery : "",
      });
      this.quickJumpInput.on("change", (_e, eventCx) => {
        this.quickJumpIdx = 0;
        this.quickJumpKey = null;
        eventCx.notify();
      });
      this.quickJumpInput.on("submit", () => attempt(() => this._commitQuickJump?.()));
      this.quickJumpInput.focus();
      cx.timer.after(150, () => {
        if (this.quickJumpInput) this.quickJumpInput.focus();
      });
      this.handle = cx.focus_handle();
      return;
    }
    if (p.mayorPopup) {
      if (p.overlay) setShared(ACTIVE_POPUP_KEY, p.overlay);
      this.mayorInput = InputState.new({ placeholder: `Tell ${getMayorProfile().name}: 2x2, visit Gage, compare A B…` });
      this.mayorInput.on("change", (_e, eventCx) => eventCx.notify());
      this.mayorInput.on("submit", () => attempt(() => this._submitMayor?.()));
      this.mayorInput.focus();
      this.mayorScroll = ScrollHandle.new();
      cx.timer.after(150, () => {
        if (this.mayorInput) this.mayorInput.focus();
      });
      // The nav instance collects replies; the popup only repaints and marks them as seen.
      // Follow the log only when something was added, so scrolling up to reread is left alone.
      let followed = "";
      cx.timer.every(250, (tickCx) => {
        const chat = shared(MAYOR_CHAT_KEY) ?? [];
        const at = chat.at?.(-1)?.at || 0;
        if (at && at !== shared(MAYOR_SEEN_KEY)) setShared(MAYOR_SEEN_KEY, at);
        const busy = Boolean(shared(MAYOR_BUSY_KEY)?.busy);
        const key = `${at}:${busy}`;
        if (key === followed) return;
        followed = key;
        const rows = Math.min(chat.length, MAYOR_LOG_ROWS) + (busy ? 1 : 0);
        if (rows) this.mayorScroll.scroll_to_item(rows - 1);
        tickCx.notify();
      });
      this.handle = cx.focus_handle();
      return;
    }
    if (p.triageMenu || p.loungeSortMenu || p.loungeModeMenu || p.attentionMenu) {
      if (p.overlay) setShared(ACTIVE_POPUP_KEY, p.overlay);
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.viewMenu || p.tabList) {
      if (p.overlay) setShared(ACTIVE_POPUP_KEY, p.overlay);
      return;
    }
    if (p.picker) {
      this.nameActive = true;
      this.newSpacePlaceholder = defaultNewSpacePlaceholder();
      this.newSpaceInput = InputState.new({ placeholder: this.newSpacePlaceholder });
      this.newSpaceInput.on("change", (_e, eventCx) => eventCx.notify());
      this.newSpaceInput.on("focus", (_e, eventCx) => {
        this.nameActive = true;
        eventCx.notify();
      });
      this.newSpaceInput.on("blur", (_e, eventCx) => {
        this.nameActive = false;
        eventCx.notify();
      });
      this.newSpaceInput.on("submit", () => attempt(() => this._submitNewSpace?.()));
      this.newSpaceInput.focus();
      cx.timer.after(200, () => {
        if (this.newSpaceInput) this.newSpaceInput.focus();
      });
      this.handle = cx.focus_handle();
      return;
    }
    if (p.emptyTile) {
      this.nameActive = false;
      this.newSpacePlaceholder = defaultNewSpacePlaceholder();
      this.newSpaceInput = InputState.new({ placeholder: this.newSpacePlaceholder });
      this.newSpaceInput.on("change", (_e, eventCx) => eventCx.notify());
      this.newSpaceInput.on("focus", (_e, eventCx) => {
        this.nameActive = true;
        eventCx.notify();
      });
      this.newSpaceInput.on("blur", (_e, eventCx) => {
        this.nameActive = false;
        eventCx.notify();
      });
      this.newSpaceInput.on("submit", () => attempt(() => this._submitNewSpace?.()));
      this.handle = cx.focus_handle();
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
          const rawCmd = await nextCommand();
          if (rawCmd) attempt(() => dispatchWallCommand(rawCmd));
        }
      });
      cx.timer.every(250, (tickCx) => {
        if (checking()) return;
        attempt(collectAsk);
        attempt(() => {
          const at = collectMayorReply();
          if (!at) return;
          // No open popup marked it seen: show the reply as a toast instead.
          tickCx.timer.after(1200, () => {
            if ((Number(shared(MAYOR_SEEN_KEY)) || 0) >= at) return;
            const msg = (shared(MAYOR_CHAT_KEY) ?? []).find((m) => m.at === at);
            if (msg) notify({ title: getMayorProfile().name, body: msg.text, level: "info" });
          });
        });
      });
    }
    if (p.seam || p.panelSash) {
      this.hovered = false;
      this.press = null;
      return;
    }
    if (p.outerEdge) return; // edge rail from a wall laid out before 1.12
    if (p.dock) return initDock(this, p, cx);
    if (p.seamDrag) return initSeamDrag(this, p, cx);
    if (p.quotaPopup) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      cx.timer.every(5000, (tickCx) => {
        if (window()?.visible) tickCx.notify();
      });
      return;
    }
    if (p.stagePopup) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.bar || p.lounge || p.card) {
      if (p.card) {
        this.press = null;
        this.guardKey = "";
        this.handle = cx.focus_handle();
      }
      if (p.bar) {
        cx.spawn(async () => attempt(upgradeOpenWall));
        this.stageEpoch = Date.now();
        this._lastStageKey = "";
        this._wasVisible = window()?.visible !== false;
        this._hiddenAt = 0;
        this._hiddenSnap = null;
        this._lastFocusedTerm = focused()?.terminal ?? null;
        if (this._lastFocusedTerm) touchLastUsed(this._lastFocusedTerm);
        // Silent, visibility-gated titlebar stage animation tick + Since-You-Left / Focus-History / done-debounce tracker
        cx.timer.every(250, (tickCx) => {
          if (checking()) return;
          const vis = window()?.visible !== false;
          if (!vis && this._wasVisible) {
            this._wasVisible = false;
            this._hiddenAt = Date.now();
            const snap = {};
            for (const a of agents()) snap[a.address] = a.status || "idle";
            this._hiddenSnap = snap;
          } else if (vis && !this._wasVisible) {
            this._wasVisible = true;
            if (this._hiddenSnap && Date.now() - this._hiddenAt >= 60000) {
              const changed = computeSinceYouLeft(this._hiddenSnap, agents());
              if (changed.length) {
                const prev = Array.isArray(shared(SINCE_LEFT_KEY)) ? shared(SINCE_LEFT_KEY) : [];
                setShared(SINCE_LEFT_KEY, [...new Set([...prev, ...changed])]);
                tickCx.notify();
              }
            }
            this._hiddenSnap = null;
          }
          if (!vis) return;

          // Track focus history & clear Since-You-Left mark on focus
          const curFocus = focused()?.terminal ?? null;
          if (curFocus && curFocus !== this._lastFocusedTerm) {
            this._lastFocusedTerm = curFocus;
            touchLastUsed(curFocus);
            setShared(FOCUS_HIST_KEY, pushFocusHistory(shared(FOCUS_HIST_KEY), { terminal: curFocus }));
            const unseen = Array.isArray(shared(SINCE_LEFT_KEY)) ? shared(SINCE_LEFT_KEY) : [];
            if (unseen.includes(curFocus)) {
              setShared(SINCE_LEFT_KEY, unseen.filter((a) => a !== curFocus));
            }
          }

          // Maintain 2s done-debounce timestamps
          const agList = agents();
          const ds = { ...(shared(DONE_SINCE_KEY) ?? {}) };
          let dsChanged = false;
          const nowMs = Date.now();
          for (const a of agList) {
            if (a.status === "done" && !ds[a.address]) {
              ds[a.address] = nowMs;
              dsChanged = true;
            } else if (a.status !== "done" && ds[a.address]) {
              delete ds[a.address];
              dsChanged = true;
            }
          }
          if (dsChanged) setShared(DONE_SINCE_KEY, ds);

          const prefs = getPrefs();
          if (prefs.stageMotion !== "auto") return;
          const act = getActiveStageAct();
          if (!act || !Array.isArray(act.frames) || act.frames.length <= 1) return;
          const fr = selectStageFrame(act, Date.now() - this.stageEpoch, { reducedMotion: false });
          const sig = `${act.id}:${Array.isArray(fr) ? fr.join("|") : String(fr)}`;
          if (sig !== this._lastStageKey) {
            this._lastStageKey = sig;
            tickCx.notify();
          }
        });
      }
      cx.timer.every(30000, (cx) => {
        if (window()?.visible && (agents().length || shared(QUOTA_KEY))) cx.notify();
      });
      return;
    }
    if (p.nav || p.picker || p.button || p.emptyTile || p.seamMerge || p.viewMenu || p.tabList || p.loungeList || p.quotaPopup || p.commsPopup || p.stagePopup || p.mayorPopup || p.triageMenu || p.loungeSortMenu || p.loungeModeMenu || p.attentionMenu) return;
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
      return renderTopBar(this);
    }
    if (p.card) {
      guardCoveredTerminal(this, p, cx);
      return renderCardHeader(this, p);
    }
    if (p.seam) return renderSeamBar(this, p);
    if (p.panelSash) return renderPanelSash(this);
    if (p.dock) return renderDock(this, p);
    if (p.seamDrag) return renderSeamDrag(this, p);
    if (p.emptyTile) return renderEmptyTile(this, p);
    if (p.seamMerge) return renderSeamMergeMenu(p);
    if (p.presets) return renderPresetsPopup(this, p);
    if (p.viewMenu) return renderViewPopup(p);
    if (p.tabList) return renderTabListPopup(p);
    if (p.loungeList) return renderLoungeListPopup(this, p);
    if (p.quotaPopup) return renderQuotaPopup(this, p);
    if (p.commsPopup) return renderCommsPopup(this, p);
    if (p.stagePopup) return renderStagePopup(this, p);
    if (p.mayorPopup) return renderMayorPopup(this, p);
    if (p.askPopup) return renderAskPopup(this, p);
    if (p.batonPopup) return renderBatonPopup(this, p);
    if (p.goalPopup) return renderGoalPopup(this, p);
    if (p.sky) return renderSky(this, p);
    if (p.triageMenu) return renderTriageMenu(this, p);
    if (p.attentionMenu) return renderAttentionMenu(this, p);
    if (p.loungeSortMenu) return renderLoungeSortMenu(this, p);
    if (p.loungeModeMenu) return renderLoungeModeMenu(this, p);
    if (p.lounge) return renderCatLounge();
    if (p.picker) return renderSpacePicker(this, p);
    if (p.newTab) return renderNewTabMenu(this, p);
    if (p.button) return renderLauncherButton();
    return div();
  }
}
