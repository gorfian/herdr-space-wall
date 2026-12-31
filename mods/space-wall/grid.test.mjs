import test from "node:test";
import assert from "node:assert/strict";
import {
  agentNames,
  applyYoloArgs,
  normalizeLoungeSort,
  sortLoungeAgents,
  yoloFlagsForAgent,
  askProgress,
  attentionQueue,
  batonText,
  broadcastWaitMs,
  goalOf,
  hubOffers,
  lapLeft,
  layoutConstellation,
  planAsk,
  setGoalIn,
  stepLap,
  outlineOf,
  normalizeTileViews,
  setSlotView,
  slotViewOf,
  COMPANION_PACKS,
  MAX_SPLIT_DEPTH,
  WALL_TEMPLATES,
  applySpaceSwap,
  breedForColor,
  buildCompareState,
  buildSpaceSlots,
  buildSplitTreeFromSlots,
  buildTemplateWall,
  buildTreeFromLayoutSpec,
  buildVisitState,
  catStateFor,
  clampFontSize,
  columnsFor,
  compressPixelRuns,
  computeSinceYouLeft,
  computeTreeRects,
  contrastTextOn,
  createWallSnapshot,
  cycleAttention,
  cycleSlotTerminal,
  densityMaxTiles,
  describeTreeTopology,
  distributeMachinePillBudgets,
  equalizeSplitTree,
  estimateTabPillWidth,
  evaluateAgentTriage,
  extractNodeWeights,
  extractZeroPxMods,
  filterQuickJumpItems,
  findBorderIntersections,
  findLeafBySlotKey,
  findLocalResizePlan,
  findSpawnedTerminal,
  fitTabBudgetsForWidth,
  formatElapsed,
  formatAgeShort,
  formatQuotaCountdown,
  groupItemsByMachine,
  groupSpacesByMachine,
  groupSpacesForWall,
  groupUrgentStatus,
  hasDeadSlotTerminal,
  hasMergeableSpaces,
  hiddenUrgentStatus,
  hitTestCornerHandle,
  hitTestDockDrop,
  hitTestTileDrop,
  insertLeafAtOuterEdge,
  insertLeafAtSeam,
  insertLeafInTree,
  isDarkHex,
  isPendingSpawnLive,
  labelTab,
  listTreeLeaves,
  slotKeyOf,
  machineColorHex,
  machineLabel,
  makeEmptySlot,
  makeSpawnedSpaceSlot,
  matchConstellation,
  maxJsonDepth,
  mergeSeamBranch,
  moveLeafInTree,
  moveLeafToOuterEdge,
  moveSlot,
  nextAttentionTarget,
  normalizeDensity,
  normalizePack,
  packMeta,
  nextMayorReply,
  parseMayorCommand,
  parseWallCommand,
  pickMayorComparePair,
  pickOuterPlusHostSeams,
  pickSpaceTerminals,
  pickThemeName,
  pillBudgetForWidth,
  promoteToHero,
  pushFocusHistory,
  reconcileSlots,
  reconcileSplitTree,
  removeLeafInTree,
  removeSlot,
  replaceLeafSlotKey,
  resizeLocalSeam,
  resizeTreePair,
  resolveCompanionAvatar,
  resolveCornerDrag,
  resolveMachineVitals,
  resolveQuickJumpSelection,
  resolveSeamDrag,
  resolveSnapshotToLive,
  resolveSpaceSpecList,
  resolveTerminalTelemetry,
  rowSizes,
  sanitizeAvatarPath,
  selectStageFrame,
  slotOwnsSpace,
  snapBorderDrag,
  splitTreeDepth,
  stepFocusHistory,
  suggestMayorChips,
  suggestUniqueSpaceName,
  summarizeQuotaBadges,
  swapRunSiblings,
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

test("agent views keep siblings in the same space independently maximizable across redraws", () => {
  const spaces = [{ id: "s", name: "Studio", tabs: [] }];
  const agents = ["t1", "t2"].map((address) => ({ space: "s", address }));
  const slots = agents.map((a) => terminalSlot(a.space, a.address));
  assert.notEqual(slots[0].key, slots[1].key);
  const redraw = (slots, agents) => reconcileSlots(slots, spaces, [], agents, { perTerminal: true });
  assert.deepEqual(redraw(slots, agents), slots);
  assert.deepEqual(redraw([...slots].reverse(), agents), [slots[1], slots[0]]);
  assert.deepEqual(redraw(slots, agents.slice(1)), [slots[1]]);
  assert.deepEqual(redraw(slots, []), []);
  assert.equal(reconcileSlots(slots, spaces, [], agents).length, 1);
});

test("rowSizes distributes tiles evenly with wider rows last", () => {
  assert.deepEqual(rowSizes(0), []);
  assert.deepEqual(rowSizes(1), [1]);
  assert.deepEqual(rowSizes(2), [2]);
  assert.deepEqual(rowSizes(3), [3]);
  assert.deepEqual(rowSizes(4), [2, 2]);
  assert.deepEqual(rowSizes(5), [2, 3]);
  assert.deepEqual(rowSizes(6), [3, 3]);
  assert.deepEqual(rowSizes(8), [2, 3, 3]);
});

test("columnsFor picks 2x2 for 4 tiles on standard widescreen and stacks on portrait", () => {
  assert.equal(columnsFor(4, { width: 1920, height: 1080 }), 2);
  assert.equal(columnsFor(6, { width: 1920, height: 1080 }), 3);
  assert.equal(columnsFor(4, { width: 600, height: 1400 }), 1);
});

test("clampFontSize bounds font sizes safely", () => {
  assert.equal(clampFontSize(11), 11);
  assert.equal(clampFontSize(4), 8);
  assert.equal(clampFontSize(30), 16);
  assert.equal(clampFontSize("bad"), 11);
});

test("normalizeDensity and densityMaxTiles handle v3/v4 modes and v2 back-compat", () => {
  assert.equal(normalizeDensity("focus"), "focus");
  assert.equal(normalizeDensity("2x2"), "2x2");
  assert.equal(normalizeDensity("3x2"), "3x2");
  assert.equal(normalizeDensity(4), "2x2");
  assert.equal(normalizeDensity(6), "3x2");
  assert.equal(normalizeDensity(null), "auto");
  assert.equal(densityMaxTiles("auto"), null);
  assert.equal(densityMaxTiles("2x2"), 4);
  assert.equal(densityMaxTiles("3x2"), 6);
  assert.equal(densityMaxTiles("focus"), 5);
});

test("breedForColor and catStateFor map space colors and agent states deterministically", () => {
  assert.equal(breedForColor("ansi3"), "marmalade");
  assert.equal(breedForColor("#1b8a7e"), "matcha");
  assert.equal(breedForColor("ansi5"), "lilac");
  assert.equal(breedForColor("unknown", 2), "mochi");
  assert.equal(catStateFor("working"), "working");
  assert.equal(catStateFor("blocked"), "blocked");
  assert.equal(catStateFor("done"), "done");
  assert.equal(catStateFor("idle"), "idle");
  assert.equal(catStateFor(null), "idle");
});

test("formatElapsed formats ms durations compactly", () => {
  const now = 1_700_000_000_000;
  assert.equal(formatElapsed(null, now), "");
  assert.equal(formatElapsed(now - 25_000, now), "25s");
  assert.equal(formatElapsed(now - 5 * 60_000, now), "5m");
  assert.equal(formatElapsed(now - 3 * 3600_000, now), "3h");
  assert.equal(formatElapsed(now - 2 * 86400_000, now), "2d");
});

test("buildSpaceSlots filters shell-only spaces in agents mode and keeps all in all mode", () => {
  const spaces = [
    { id: "sp-ops", name: "ops", status: "working", tabs: [{ id: "t1", index: 1, name: "1", active: true }] },
    { id: "sp-bash", name: "scripts", status: null, tabs: [{ id: "t2", index: 1, name: "1", active: true }] },
    { id: "sp-radio", name: "backend", status: "blocked", tabs: [{ id: "t3", index: 1, name: "1", active: true }] },
  ];
  const panes = [
    { pane: "p1", tab: "t1", terminal: "t13", focused: true, status: "working", program: { name: "Antigravity", agent: true } },
    { pane: "p2", tab: "t2", terminal: "t19", focused: false, status: null, program: { name: "bash", agent: false } },
    { pane: "p3", tab: "t3", terminal: "devbox/t8", focused: false, status: "blocked", program: { name: "Claude Code", agent: true } },
  ];
  const agents = [
    { space: "sp-ops", tab: "t1", address: "t13", status: "working", since: 1_700_000_000_000 },
    { space: "sp-radio", tab: "t3", address: "devbox/t8", status: "blocked", since: 1_700_000_001_000 },
  ];

  assert.deepEqual(
    buildSpaceSlots(spaces, panes, agents, { filter: "agents" }),
    [
      { spaceId: "sp-ops", terminal: "t13" },
      { spaceId: "sp-radio", terminal: "devbox/t8" },
    ],
  );
  assert.deepEqual(pickSpaceTerminals(spaces, panes, agents, { filter: "all" }), ["t13", "t19", "devbox/t8"]);

  assert.deepEqual(
    buildSpaceSlots(spaces, panes, agents, { filter: "all", maxTiles: 2, activeSpaceId: "sp-ops" }),
    [
      { spaceId: "sp-ops", terminal: "t13" },
      { spaceId: "sp-radio", terminal: "devbox/t8" },
    ],
  );
});

test("cross-machine merge combines same-name spaces into one tile and groups tabs by machine", () => {
  const spaces = [
    { id: "sp-ops-workstation", name: "ops", machine: "workstation", status: "done", tabs: [{ id: "tf1", index: 1, name: "1", active: true }] },
    { id: "sp-ops-local", name: "Ops", machine: null, status: "working", tabs: [{ id: "tl1", index: 1, name: "1", active: true }] },
    { id: "sp-radio", name: "backend", machine: null, status: "blocked", tabs: [{ id: "tr1", index: 1, name: "1", active: true }] },
  ];
  const panes = [
    { pane: "pf1", tab: "tf1", terminal: "workstation/t13", focused: false, status: "done", program: { name: "Antigravity", agent: true } },
    { pane: "pl1", tab: "tl1", terminal: "t1d", focused: true, status: "working", program: { name: "Antigravity", agent: true } },
    { pane: "pr1", tab: "tr1", terminal: "t8", focused: false, status: "blocked", program: { name: "Claude Code", agent: true } },
  ];
  const agents = [
    { space: "sp-ops-workstation", tab: "tf1", address: "workstation/t13", status: "done" },
    { space: "sp-ops-local", tab: "tl1", address: "t1d", status: "working" },
    { space: "sp-radio", tab: "tr1", address: "t8", status: "blocked" },
  ];

  const groups = groupSpacesForWall(spaces, { mergeByName: true });
  assert.equal(groups.length, 2);
  assert.equal(groups[0].key, "name:ops");
  // Local space is sorted first inside the merged group
  assert.deepEqual(groups[0].spaceIds, ["sp-ops-local", "sp-ops-workstation"]);
  assert.deepEqual(groups[0].machines, [null, "workstation"]);

  const items = terminalsForGroup(groups[0].spaces, panes, agents);
  const byMachine = groupItemsByMachine(items);
  assert.equal(byMachine.length, 2);
  assert.equal(byMachine[0].label, "local");
  assert.equal(byMachine[0].items[0].terminal, "t1d");
  assert.equal(byMachine[1].label, "workstation");
  assert.equal(byMachine[1].items[0].terminal, "workstation/t13");

  const slots = buildSpaceSlots(spaces, panes, agents, { filter: "agents", mergeByName: true });
  assert.equal(slots.length, 2);
  assert.equal(slots[0].key, "name:ops");
  assert.deepEqual(slots[0].spaceIds, ["sp-ops-local", "sp-ops-workstation"]);
  assert.equal(slots[0].terminal, "t1d");
  assert.equal(slotOwnsSpace(slots[0], "sp-ops-workstation"), true);
  assert.equal(slotOwnsSpace(slots[0], "sp-radio"), false);
  assert.equal(groupUrgentStatus(groups[0].spaces, items), "done"); // done(3) > working(2)
});

test("machineLabel, machineColorHex, and isDarkHex adapt cleanly to light and dark themes", () => {
  assert.equal(machineLabel(null), "local");
  assert.equal(machineLabel("workstation"), "workstation");
  assert.equal(isDarkHex("#1e1e24"), true);
  assert.equal(isDarkHex("#f8f9fb"), false);
  assert.equal(isDarkHex("#1e1e24ff"), true);
  assert.equal(machineColorHex(null, false), "#1b8a7e");
  assert.equal(machineColorHex(null, true), "#4fd1c5");
  assert.equal(machineColorHex("workstation", false), machineColorHex("workstation", false));
  assert.notEqual(machineColorHex("workstation", false), machineColorHex("workstation", true));
});

test("hasMergeableSpaces detects shared names cleanly", () => {
  assert.equal(hasMergeableSpaces([{ name: "ops" }, { name: "app" }]), false);
  assert.equal(hasMergeableSpaces([{ name: "ops", machine: null }, { name: "Ops", machine: "remote" }]), true);
});

test("reconcileSlots self-heals closed terminals, expands newly merged spaces, and drops dead slots", () => {
  const spaces = [
    { id: "sp-ops-l", name: "ops", machine: null, tabs: [{ id: "tl", index: 1, name: "1", active: true }] },
    { id: "sp-ops-r", name: "ops", machine: "remote", tabs: [{ id: "tr", index: 1, name: "1", active: true }] },
  ];
  const panes = [
    { pane: "pl", tab: "tl", terminal: "t2", focused: false, status: "working", program: { name: "Agent", agent: true } },
    { pane: "pr", tab: "tr", terminal: "remote/t9", focused: false, status: "idle", program: { name: "Agent", agent: true } },
  ];
  const staleSlots = [
    { key: "name:ops", name: "ops", spaceId: "sp-ops-l", spaceIds: ["sp-ops-l"], terminal: "t1-dead" },
    { key: "name:gone", name: "gone", spaceId: "sp-gone", spaceIds: ["sp-gone"], terminal: "t99" },
  ];
  const healed = reconcileSlots(staleSlots, spaces, panes, [], { mergeByName: true });
  assert.equal(healed.length, 1);
  assert.deepEqual(healed[0].spaceIds, ["sp-ops-l", "sp-ops-r"]);
  assert.equal(healed[0].terminal, "t2");
});

test("maxJsonDepth measures nested object/array depth accurately", () => {
  assert.equal(maxJsonDepth("leaf"), 0);
  assert.equal(maxJsonDepth({ a: 1 }), 1);
  assert.equal(maxJsonDepth({ a: [{ b: { c: 1 } }] }), 4);
});

test("applySpaceSwap loads off-wall spaces, swaps on-wall spaces, and adds new tiles", () => {
  const initial = [
    { spaceId: "sp-1", terminal: "t1" },
    { spaceId: "sp-2", terminal: "t2" },
  ];
  const loaded = applySpaceSwap(initial, 1, "sp-3", "t3");
  assert.deepEqual(loaded, [
    { spaceId: "sp-1", terminal: "t1" },
    { spaceId: "sp-3", terminal: "t3" },
  ]);
  const swapped = applySpaceSwap(loaded, 0, "sp-3", "t3");
  assert.deepEqual(swapped, [
    { spaceId: "sp-3", terminal: "t3" },
    { spaceId: "sp-1", terminal: "t1" },
  ]);
  const added = applySpaceSwap(swapped, "add", "sp-2", "t2");
  assert.equal(added.length, 3);
  assert.deepEqual(added[2], { spaceId: "sp-2", terminal: "t2" });
  assert.deepEqual(applySpaceSwap(added, "add", "sp-1", "t1"), added);
});

test("promoteToHero, moveSlot, toggleMaximizeKey, and extractNodeWeights handle WM operations", () => {
  const slots = [
    { spaceId: "sp-1", terminal: "t1" },
    { spaceId: "sp-2", terminal: "t2" },
    { spaceId: "sp-3", terminal: "t3" },
  ];
  assert.deepEqual(promoteToHero(slots, 2), [
    { spaceId: "sp-3", terminal: "t3" },
    { spaceId: "sp-2", terminal: "t2" },
    { spaceId: "sp-1", terminal: "t1" },
  ]);
  assert.equal(promoteToHero(slots, 0), slots);
  assert.deepEqual(moveSlot(slots, 1, -1), [
    { spaceId: "sp-2", terminal: "t2" },
    { spaceId: "sp-1", terminal: "t1" },
    { spaceId: "sp-3", terminal: "t3" },
  ]);
  assert.deepEqual(moveSlot(slots, 1, 1), [
    { spaceId: "sp-1", terminal: "t1" },
    { spaceId: "sp-3", terminal: "t3" },
    { spaceId: "sp-2", terminal: "t2" },
  ]);
  assert.equal(moveSlot(slots, 0, -1), slots);
  assert.equal(moveSlot(slots, 2, 1), slots);

  assert.equal(toggleMaximizeKey(null, "name:ops"), "name:ops");
  assert.equal(toggleMaximizeKey("name:ops", "name:ops"), null);
  assert.equal(toggleMaximizeKey("name:ops", "name:radio"), "name:radio");

  const tree = {
    id: "root",
    children: [
      { id: "space-wall-row-0", size: { weight: 1.4 }, children: [{ id: "space-wall-card-0", size: { weight: 2.1 } }] },
      { id: "space-wall-row-1", size: { px: 38 } },
    ],
  };
  assert.deepEqual(extractNodeWeights(tree), {
    "space-wall-row-0": 1.4,
    "space-wall-card-0": 2.1,
  });
});

test("cycleAttention walks through urgent agents and wraps cleanly", () => {
  const list = [{ address: "t1" }, { address: "t2" }, { address: "t3" }];
  assert.equal(cycleAttention(list, "other").address, "t1");
  assert.equal(cycleAttention(list, "t1").address, "t2");
  assert.equal(cycleAttention(list, "t2").address, "t3");
  assert.equal(cycleAttention(list, "t3").address, "t1");
  assert.equal(cycleAttention([], "t1"), null);
});

test("wallNavTarget supports both grid mode and Focus hero+stack mode", () => {
  const rows = [
    ["t1", "t2"],
    ["t3", "t4", "t5"],
  ];
  assert.equal(wallNavTarget("right", "t1", { mode: "grid", rows }), "t2");
  assert.equal(wallNavTarget("down", "t2", { mode: "grid", rows }), "t5");
  assert.equal(wallNavTarget("up", "t3", { mode: "grid", rows }), "t1");

  const focus = { hero: "t1", side: ["t2", "t3", "t4"] };
  assert.equal(wallNavTarget("right", "t1", { mode: "focus", focus }), "t2");
  assert.equal(wallNavTarget("left", "t3", { mode: "focus", focus }), "t1");
  assert.equal(wallNavTarget("down", "t2", { mode: "focus", focus }), "t3");
  assert.equal(wallNavTarget("up", "t4", { mode: "focus", focus }), "t3");
  assert.equal(wallNavTarget("up", "t2", { mode: "focus", focus }), null);
});

test("groupSpacesByMachine puts local spaces first and sorts remotes", () => {
  const grouped = groupSpacesByMachine([
    { id: "1", machine: "devbox" },
    { id: "2", machine: "" },
    { id: "3", machine: "workstation" },
    { id: "4", machine: null },
  ]);
  assert.deepEqual(
    grouped.map((g) => [g.label, g.spaces.map((s) => s.id)]),
    [
      ["This computer", ["2", "4"]],
      ["devbox", ["1"]],
      ["workstation", ["3"]],
    ],
  );
});

test("switchCardTerminal and removeSlot update cards cleanly", () => {
  const slots = [
    { spaceId: "sp-1", terminal: "t1" },
    { spaceId: "sp-2", terminal: "t2" },
  ];
  assert.deepEqual(switchCardTerminal(slots, 0, "t1b"), [
    { spaceId: "sp-1", terminal: "t1b" },
    { spaceId: "sp-2", terminal: "t2" },
  ]);
  const one = removeSlot(slots, 0);
  assert.deepEqual(one, [{ spaceId: "sp-2", terminal: "t2" }]);
  assert.deepEqual(removeSlot(one, 0), one);
});

test("terminalsForSpace returns all tabs in a space with agent status, since, and machine", () => {
  const space = {
    id: "sp-ops",
    name: "ops",
    machine: "workstation",
    tabs: [
      { id: "tb1", index: 1, name: "1", named: false, active: true },
      { id: "tb2", index: 2, name: "claude", named: true, active: false },
    ],
  };
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t13", focused: true, status: "idle", program: { name: "Antigravity", agent: true } },
    { pane: "p2", tab: "tb2", terminal: "t1c", focused: false, status: "working", program: { name: "Claude Code", agent: true } },
  ];
  const agents = [{ space: "sp-ops", tab: "tb2", address: "t1c", status: "working", since: 1_700_000_000_000 }];
  const items = terminalsForSpace(space, panes, agents);
  assert.equal(items.length, 2);
  assert.equal(items[0].tabName, "Antigravity");
  assert.equal(items[0].machine, "workstation");
  assert.equal(items[1].tabName, "claude");
  assert.equal(items[1].status, "working");
  assert.equal(items[1].since, 1_700_000_000_000);
});

test("wall names follow full terminal addresses, preserve custom tabs and clear cleanly", () => {
  const labels = wallLabels([
    { address: "t1", labels: { "space-wall.name": "Nova", "space-wall.info": "Map controls" } },
    { address: "studio/t1", labels: { "space-wall.name": "Ember" } },
    { address: "t2", labels: { "space-wall.name": " ", where: "irrelevant" } },
  ]);
  const tab = { terminal: "t1", tabName: "Builder", title: "Draft" };
  assert.deepEqual(labelTab(tab, labels), { ...tab, tabName: "Nova", title: "Builder · Map controls · Draft" });
  assert.equal(labelTab({ ...tab, terminal: "studio/t1" }, labels).tabName, "Ember");
  const named = labelTab({ ...tab, named: true, tabName: "Tests" }, labels);
  assert.equal(named.tabName, "Tests");
  assert.equal(named.title, "Nova · Map controls · Draft");
  assert.equal(labelTab(tab, wallLabels([])), tab);
  assert.equal(labels.has("t2"), false);
});

test("terminal labels are bounded plain text and ignore unrelated metadata", () => {
  const tags = wallLabels([
    { address: "t2", labels: { "space-wall.info": "  check\nmap\u202e  ", other: "private" } },
    { address: "t3", labels: { "space-wall.name": "🐱".repeat(50), "space-wall.info": 123 } },
    { address: "t4" },
  ]);
  assert.deepEqual(tags.get("t2"), { name: "", info: "check map" });
  assert.deepEqual(tags.get("t3"), { name: "🐱".repeat(40), info: "" });
  assert.equal(tags.size, 2);
});

test("findSpawnedTerminal detects newly created tab in target space and respects TTL", () => {
  const spaces = [
    {
      id: "sp-ops",
      name: "ops",
      folder: "/work/ops",
      tabs: [
        { id: "tb1", index: 1, name: "1", named: false, active: true },
        { id: "tb2", index: 2, name: "2", named: false, active: false },
      ],
    },
  ];
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1", cwd: "/work/ops/sub", program: { name: "bash" } },
    { pane: "p2", tab: "tb2", terminal: "t2", cwd: "/work/ops/sub", program: { name: "Claude Code", agent: true } },
  ];
  const items = terminalsForSpace(spaces[0], panes, []);
  assert.equal(items[0].cwd, "/work/ops/sub");

  const pending = { kind: "tab", slotIdx: 0, spaceId: "sp-ops", before: ["t1"], at: 1000 };
  assert.deepEqual(findSpawnedTerminal(pending, spaces, panes, [], 2500), {
    kind: "tab",
    slotIdx: 0,
    spaceId: "sp-ops",
    terminal: "t2",
  });
  // Expired intent returns null
  assert.equal(findSpawnedTerminal(pending, spaces, panes, [], 20000), null);
  // Before new tab appears returns null
  assert.equal(findSpawnedTerminal(pending, spaces, [panes[0]], [], 2500), null);
});

test("findSpawnedTerminal detects newly created space and returns its lead terminal", () => {
  const spaces = [
    { id: "sp-old", name: "old", tabs: [{ id: "tb1", index: 1, name: "1", active: true }] },
    { id: "sp-new", name: "new", tabs: [{ id: "tb2", index: 1, name: "1", active: true }] },
  ];
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "t9" },
  ];
  const pending = { kind: "space", slotTarget: "add", beforeSpaces: ["sp-old"], at: 1000 };
  const found = findSpawnedTerminal(pending, spaces, panes, [], 2000);
  assert.equal(found?.kind, "space");
  assert.equal(found?.space?.id, "sp-new");
  assert.equal(found?.terminal, "t9");
});

test("hasDeadSlotTerminal flags slots whose active terminal closed", () => {
  const spaces = [{ id: "sp-1", name: "a", tabs: [{ id: "tb1", index: 1, name: "1", active: true }] }];
  const panes = [{ pane: "p1", tab: "tb1", terminal: "t1" }];
  assert.equal(hasDeadSlotTerminal([{ spaceId: "sp-1", terminal: "t1" }], spaces, panes, []), false);
  assert.equal(hasDeadSlotTerminal([{ spaceId: "sp-1", terminal: "t-closed" }], spaces, panes, []), true);
});

test("split tree builds presets, splits on any edge, flattens same-direction runs, and collapses on remove", () => {
  const slots = [
    { key: "name:a", spaceId: "sp-a", terminal: "t1" },
    { key: "name:b", spaceId: "sp-b", terminal: "t2" },
    { key: "name:c", spaceId: "sp-c", terminal: "t3" },
  ];
  const focus = buildSplitTreeFromSlots(slots, { density: "focus" });
  assert.equal(focus.kind, "run");
  assert.equal(focus.dir, "row");
  assert.equal(focus.children.length, 2);
  assert.equal(focus.children[0].slotKey, "name:a");
  assert.equal(focus.children[1].dir, "column");
  assert.equal(splitTreeDepth(focus), 2);

  // Splitting 'name:b' vertically below appends inside the existing right column without deepening!
  const bLeaf = findLeafBySlotKey(focus, "name:b");
  const splitBelow = insertLeafInTree(focus, bLeaf.id, "bottom", "name:d");
  assert.equal(splitBelow.ok, true);
  assert.equal(splitTreeDepth(splitBelow.tree), 2);
  assert.equal(splitBelow.tree.children[1].children.length, 3);
  assert.deepEqual(
    listTreeLeaves(splitBelow.tree).map((l) => l.slotKey),
    ["name:a", "name:b", "name:d", "name:c"],
  );

  // Removing 'name:d' and 'name:c' collapses the right column back to a single leaf beside hero!
  const dLeaf = findLeafBySlotKey(splitBelow.tree, "name:d");
  const r1 = removeLeafInTree(splitBelow.tree, dLeaf.id);
  assert.equal(r1.ok, true);
  const cLeaf = findLeafBySlotKey(r1.tree, "name:c");
  const r2 = removeLeafInTree(r1.tree, cLeaf.id);
  assert.equal(r2.ok, true);
  assert.equal(splitTreeDepth(r2.tree), 1);
  assert.equal(r2.tree.dir, "row");
  assert.deepEqual(
    listTreeLeaves(r2.tree).map((l) => l.slotKey),
    ["name:a", "name:b"],
  );
  // Cannot remove the last remaining tile
  const onlyOne = removeLeafInTree(r2.tree, r2.tree.children[0].id);
  assert.equal(onlyOne.ok, true);
  assert.equal(removeLeafInTree(onlyOne.tree, onlyOne.tree.id).ok, false);
});

test("split tree move, resize, equalize, weight sync, and depth guard behave cleanly", () => {
  const slots = [
    { key: "a", spaceId: "a", terminal: "t1" },
    { key: "b", spaceId: "b", terminal: "t2" },
    { key: "c", spaceId: "c", terminal: "t3" },
  ];
  let tree = buildSplitTreeFromSlots(slots, { density: "focus" });
  const aLeaf = findLeafBySlotKey(tree, "a");
  const cLeaf = findLeafBySlotKey(tree, "c");

  // Move 'c' to top of 'a' -> collapses right column to single 'b' leaf and wraps [c, a] vertically on left!
  const moved = moveLeafInTree(tree, cLeaf.id, aLeaf.id, "top");
  assert.equal(moved.ok, true);
  assert.equal(moved.tree.dir, "row");
  assert.equal(moved.tree.children[0].dir, "column");
  assert.equal(moved.tree.children[1].slotKey, "b");

  // Resize root row pair and clamp floor
  const resized = resizeTreePair(moved.tree, moved.tree.id, 0, 150);
  assert.equal(resized.ok, true);
  assert.ok(resized.tree.children[0].weight > moved.tree.children[0].weight);

  // Equalize resets weights back to 500/500 while preserving custom topology
  const eq = equalizeSplitTree(resized.tree);
  assert.equal(eq.children[0].weight, 500);
  assert.equal(eq.children[1].weight, 500);
  assert.equal(eq.children[0].dir, "column");

  // Live Herdr weight sync updates tree weights from layout() map
  const synced = syncTreeWeights(eq, {
    [`space-wall-run-${eq.children[0].id}`]: 3,
    [`space-wall-leaf-${eq.children[1].id}`]: 1,
  });
  assert.equal(synced.children[0].weight, 750);
  assert.equal(synced.children[1].weight, 250);

  // Depth guard prevents exceeding MAX_SPLIT_DEPTH (3 nested runs -> Herdr JSON depth <= 15)
  const d3 = insertLeafInTree(eq, findLeafBySlotKey(eq, "c").id, "right", "d");
  assert.equal(d3.ok, true);
  assert.equal(splitTreeDepth(d3.tree), MAX_SPLIT_DEPTH);
  const d4 = insertLeafInTree(d3.tree, findLeafBySlotKey(d3.tree, "d").id, "bottom", "e");
  assert.equal(d4.ok, false);
  assert.equal(d4.reason, "depth");
});

test("split tree 2D geometric navigation and perTerminal same-space split reconciliation work", () => {
  const slots = [
    { key: "a", spaceId: "a", terminal: "t1" },
    { key: "b", spaceId: "b", terminal: "t2" },
    { key: "c", spaceId: "c", terminal: "t3" },
  ];
  const focus = buildSplitTreeFromSlots(slots, { density: "focus" });
  const { leaves, splitters } = computeTreeRects(focus, 0, 0, 1000, 1000);
  assert.equal(leaves.length, 3);
  assert.equal(splitters.length, 2);
  assert.equal(treeNavTarget("right", "a", focus), "b");
  assert.equal(treeNavTarget("down", "b", focus), "c");
  assert.equal(treeNavTarget("up", "c", focus), "b");
  assert.equal(treeNavTarget("left", "c", focus), "a");
  assert.equal(treeNavTarget("left", "a", focus), null);

  // Reconcile drops missing leaf and appends new slot cleanly
  const rec = reconcileSplitTree(focus, [
    { key: "a", spaceId: "a", terminal: "t1" },
    { key: "c", spaceId: "c", terminal: "t3" },
    { key: "d", spaceId: "d", terminal: "t4" },
  ]);
  assert.deepEqual(
    listTreeLeaves(rec).map((l) => l.slotKey),
    ["a", "c", "d"],
  );

  // perTerminal same-space split survives reconcileSlots alongside its parent space slot
  const spaces = [{ id: "sp-1", name: "Suite", tabs: [{ id: "tb1", index: 1, name: "1" }, { id: "tb2", index: 2, name: "2" }] }];
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "t2" },
  ];
  const kept = reconcileSlots(
    [
      { key: "name:suite", name: "Suite", spaceId: "sp-1", spaceIds: ["sp-1"], terminal: "t1" },
      { key: "term:t2", name: "Suite", spaceId: "sp-1", spaceIds: ["sp-1"], terminal: "t2", perTerminal: true },
    ],
    spaces,
    panes,
    [],
    { mergeByName: true },
  );
  assert.equal(kept.length, 2);
  assert.equal(kept[0].terminal, "t1");
  assert.equal(kept[1].terminal, "t2");
  assert.equal(kept[1].perTerminal, true);
});

test("empty placeholder tiles survive reconcileSlots, restore exact donor weight on cancel, and support seam ops", () => {
  // Empty slots survive reconcileSlots and never trigger hasDeadSlotTerminal
  const spaces = [{ id: "sp-a", name: "a", tabs: [{ id: "tb1", index: 1, name: "1" }] }];
  const panes = [{ pane: "p1", tab: "tb1", terminal: "t1" }];
  const empty = makeEmptySlot([{ key: "name:a" }], { donorKey: "name:a" });
  assert.equal(empty.key, "empty:e1");
  const rec = reconcileSlots([{ key: "name:a", spaceId: "sp-a", terminal: "t1" }, empty], spaces, panes, [], { mergeByName: true });
  assert.equal(rec.length, 2);
  assert.equal(rec[1].empty, true);
  assert.equal(rec[1].donorKey, "name:a");
  assert.equal(hasDeadSlotTerminal(rec, spaces, panes, []), false);

  // Olaf's donor-weight invariant: 40 | 30 | 30 -> split 40 -> 20 | blank 20 | 30 | 30 -> cancel -> exact 40 | 30 | 30!
  let row3 = {
    kind: "run",
    id: "r1",
    dir: "row",
    weight: 1000,
    children: [
      { kind: "leaf", id: "l1", slotKey: "a", weight: 400 },
      { kind: "leaf", id: "l2", slotKey: "b", weight: 300 },
      { kind: "leaf", id: "l3", slotKey: "c", weight: 300 },
    ],
  };
  const splitA = insertLeafInTree(row3, "l1", "right", "empty:e1");
  assert.equal(splitA.ok, true);
  assert.deepEqual(
    splitA.tree.children.map((c) => [c.slotKey, c.weight]),
    [
      ["a", 200],
      ["empty:e1", 200],
      ["b", 300],
      ["c", 300],
    ],
  );
  const canceled = removeLeafInTree(splitA.tree, splitA.leafId, { donorKey: "a" });
  assert.equal(canceled.ok, true);
  assert.deepEqual(
    canceled.tree.children.map((c) => [c.slotKey, c.weight]),
    [
      ["a", 400],
      ["b", 300],
      ["c", 300],
    ],
  );

  // Seam insert between a and b leaves sibling c untouched (300 stays 300!)
  const atSeam = insertLeafAtSeam(row3, "r1", 0, "empty:e2");
  assert.equal(atSeam.ok, true);
  assert.equal(atSeam.tree.children[3].slotKey, "c");
  assert.equal(atSeam.tree.children[3].weight, 300);

  // Swap siblings across a seam
  const swapped = swapRunSiblings(row3, "r1", 0);
  assert.equal(swapped.ok, true);
  assert.deepEqual(
    swapped.tree.children.map((c) => c.slotKey),
    ["b", "a", "c"],
  );

  // Merge seam branch preserves sub-run internal structure and hands dropped weight to survivor
  const focus = buildSplitTreeFromSlots(
    [
      { key: "a", spaceId: "a", terminal: "t1" },
      { key: "b", spaceId: "b", terminal: "t2" },
      { key: "c", spaceId: "c", terminal: "t3" },
    ],
    { density: "focus" },
  );
  const keepRight = mergeSeamBranch(focus, focus.id, 0, "b");
  assert.equal(keepRight.ok, true);
  assert.deepEqual(keepRight.removedSlotKeys, ["a"]);
  assert.equal(keepRight.tree.dir, "column");
  assert.deepEqual(
    listTreeLeaves(keepRight.tree).map((l) => l.slotKey),
    ["b", "c"],
  );

  // Outer edge append + fill leaf in place
  const outer = insertLeafAtOuterEdge(focus, "bottom", "empty:e3");
  assert.equal(outer.ok, true);
  assert.equal(outer.tree.dir, "column");
  const filled = replaceLeafSlotKey(outer.tree, outer.leafId, "d");
  assert.equal(filled.ok, true);
  assert.equal(findLeafBySlotKey(filled.tree, "d")?.id, outer.leafId);

  // 2x2 -> 2x2|1x1 (outer right) -> 2x2|2x1 (split empty below) -> merge back to 2x2|1x1, all <= MAX_SPLIT_DEPTH!
  const grid2x2 = buildSplitTreeFromSlots(
    [
      { key: "a", spaceId: "a", terminal: "t1" },
      { key: "b", spaceId: "b", terminal: "t2" },
      { key: "c", spaceId: "c", terminal: "t3" },
      { key: "d", spaceId: "d", terminal: "t4" },
    ],
    { density: "2x2" },
  );
  const w2211 = insertLeafAtOuterEdge(grid2x2, "right", "empty:e1");
  assert.equal(w2211.ok, true);
  assert.ok(splitTreeDepth(w2211.tree) <= MAX_SPLIT_DEPTH);
  const w2221 = insertLeafInTree(w2211.tree, w2211.leafId, "bottom", "empty:e2");
  assert.equal(w2221.ok, true);
  assert.ok(splitTreeDepth(w2221.tree) <= MAX_SPLIT_DEPTH);
  assert.equal(listTreeLeaves(w2221.tree).length, 6);
  const back2211 = removeLeafInTree(w2221.tree, w2221.leafId, { donorKey: "empty:e1" });
  assert.equal(back2211.ok, true);
  assert.equal(listTreeLeaves(back2211.tree).length, 5);
});

test("pickOuterPlusHostSeams tucks outer + controls into central edge-reaching seams with fallback when absent", () => {
  const mkSlots = (n) =>
    Array.from({ length: n }, (_, i) => ({ key: `k${i}`, spaceId: `s${i}`, terminal: `t${i}` }));

  // 1-tile leaf: neither seam exists -> fallback rails on both edges
  const one = buildSplitTreeFromSlots(mkSlots(1), { density: "auto" });
  assert.deepEqual(pickOuterPlusHostSeams(one), { rightHost: null, bottomHost: null });

  // 2x2 grid: central horizontal seam hosts right +, bottom row vertical seam hosts bottom +
  const g2x2 = buildSplitTreeFromSlots(mkSlots(4), { density: "2x2" });
  const h2x2 = pickOuterPlusHostSeams(g2x2);
  assert.deepEqual(h2x2.rightHost, { runId: "r1", index: 0 });
  assert.deepEqual(h2x2.bottomHost, { runId: "r3", index: 0 });

  // Focus mode (hero | [b / c]): right column seam hosts right +, root vertical seam hosts bottom +
  const focus = buildSplitTreeFromSlots(mkSlots(3), { density: "focus" });
  const hFocus = pickOuterPlusHostSeams(focus);
  assert.deepEqual(hFocus.rightHost, { runId: "r2", index: 0 });
  assert.deepEqual(hFocus.bottomHost, { runId: "r1", index: 0 });

  // 1x3 horizontal row: bottom edge hosted by center vertical seam (index 0 or 1), right falls back to rail
  const row3 = {
    kind: "run",
    id: "r1",
    dir: "row",
    weight: 1000,
    children: [
      { kind: "leaf", id: "l1", slotKey: "a", weight: 250 },
      { kind: "leaf", id: "l2", slotKey: "b", weight: 250 },
      { kind: "leaf", id: "l3", slotKey: "c", weight: 250 },
      { kind: "leaf", id: "l4", slotKey: "d", weight: 250 },
    ],
  };
  const hRow4 = pickOuterPlusHostSeams(row3);
  assert.equal(hRow4.rightHost, null);
  assert.deepEqual(hRow4.bottomHost, { runId: "r1", index: 1 }); // exact center seam at x = 500!

  // 2x2|1x1: right tile spans full height so no horizontal seam touches right edge -> fallback right rail, hosted bottom +
  const w2211 = insertLeafAtOuterEdge(g2x2, "right", "empty:e1");
  const h2211 = pickOuterPlusHostSeams(w2211.tree);
  assert.equal(h2211.rightHost, null);
  assert.ok(h2211.bottomHost !== null);
});

test("hitTestTileDrop resolves center swap and 4 edge dock zones accurately across arbitrary trees", () => {
  const slots = [
    { key: "a", spaceId: "a", terminal: "t1" },
    { key: "b", spaceId: "b", terminal: "t2" },
    { key: "c", spaceId: "c", terminal: "t3" },
    { key: "d", spaceId: "d", terminal: "t4" },
  ];
  const g2x2 = buildSplitTreeFromSlots(slots, { density: "2x2" });
  const bounds = { x: 0, y: 0, w: 1000, h: 1000 };
  const aId = findLeafBySlotKey(g2x2, "a").id;
  const bId = findLeafBySlotKey(g2x2, "b").id;

  // Hovering own tile returns null
  assert.equal(hitTestTileDrop(g2x2, 250, 250, bounds, aId), null);
  // Outside wall returns null
  assert.equal(hitTestTileDrop(g2x2, -10, 250, bounds, aId), null);
  // Center of tile B (x: 500..1000, y: 0..500) -> swap
  assert.deepEqual(hitTestTileDrop(g2x2, 750, 250, bounds, aId), { leafId: bId, slotKey: "b", zone: "swap" });
  // Left edge of tile B -> left
  assert.deepEqual(hitTestTileDrop(g2x2, 530, 250, bounds, aId), { leafId: bId, slotKey: "b", zone: "left" });
  // Right edge of tile B -> right
  assert.deepEqual(hitTestTileDrop(g2x2, 970, 250, bounds, aId), { leafId: bId, slotKey: "b", zone: "right" });
  // Top edge of tile B -> top
  assert.deepEqual(hitTestTileDrop(g2x2, 750, 30, bounds, aId), { leafId: bId, slotKey: "b", zone: "top" });
  // Bottom edge of tile B -> bottom
  assert.deepEqual(hitTestTileDrop(g2x2, 750, 470, bounds, aId), { leafId: bId, slotKey: "b", zone: "bottom" });
});

test("wall templates, topology labels, and saved snapshots round-trip cleanly onto live spaces", () => {
  // All built-in templates respect MAX_SPLIT_DEPTH and pad cleanly with empty placeholders
  for (const tpl of WALL_TEMPLATES) {
    const built = buildTemplateWall(tpl.id, [{ key: "name:ops", name: "ops", spaceId: "sp1", spaceIds: ["sp1"], terminal: "t1" }]);
    assert.ok(built, `template ${tpl.id} should build`);
    assert.equal(built.slots.length, tpl.count);
    assert.ok(splitTreeDepth(built.splitTree) <= MAX_SPLIT_DEPTH);
    assert.equal(built.slots[0].key, "name:ops");
    assert.equal(built.slots[tpl.count - 1].empty, true);
  }
  const tpl221 = buildTemplateWall("2x2-right", []);
  assert.equal(describeTreeTopology(tpl221.splitTree), "2×2 | 1×1");

  // Save a snapshot and restore it when one space closed and another new space opened
  const origSlots = [
    { key: "name:alpha", name: "alpha", spaceId: "s1", spaceIds: ["s1"], terminal: "t1" },
    { key: "name:beta", name: "beta", spaceId: "s2", spaceIds: ["s2"], terminal: "t2" },
    { key: "name:gamma", name: "gamma", spaceId: "s3", spaceIds: ["s3"], terminal: "t3" },
  ];
  const focusTree = buildSplitTreeFromSlots(origSlots, { density: "focus" });
  const snap = createWallSnapshot("My Focus", origSlots, focusTree, []);
  assert.equal(snap.name, "My Focus");
  assert.equal(snap.tileCount, 3);
  assert.equal(snap.topology, "1×1 | 1×2");

  // Now beta is closed, delta is open -> alpha & gamma match exact saved positions, delta fills beta's spot!
  const liveSpaces = [
    { id: "s1", name: "alpha", tabs: [{ id: "tb1", index: 1, name: "1", active: true }] },
    { id: "s3", name: "gamma", tabs: [{ id: "tb3", index: 1, name: "1", active: true }] },
    { id: "s4", name: "delta", tabs: [{ id: "tb4", index: 1, name: "1", active: true }] },
  ];
  const livePanes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p3", tab: "tb3", terminal: "t3" },
    { pane: "p4", tab: "tb4", terminal: "t4" },
  ];
  const restored = resolveSnapshotToLive(snap, [], liveSpaces, livePanes, [], { mergeByName: true });
  assert.equal(restored.slots.length, 3);
  assert.deepEqual(
    listTreeLeaves(restored.splitTree).map((l) => l.slotKey),
    ["name:alpha", "name:delta", "name:gamma"],
  );
  // Proportions preserved verbatim from Focus (623 / 377)
  assert.equal(restored.splitTree.children[0].weight, 623);
  assert.equal(restored.splitTree.children[1].weight, 377);

  // If fewer live spaces exist than leaves in the snapshot, geometry stays intact with an empty placeholder!
  const restoredSparse = resolveSnapshotToLive(snap, [], [liveSpaces[0]], [livePanes[0]], [], { mergeByName: true });
  assert.equal(restoredSparse.slots.length, 3);
  assert.equal(restoredSparse.slots[0].key, "name:alpha");
  assert.equal(restoredSparse.slots[1].empty, true);
  assert.equal(restoredSparse.slots[2].empty, true);
});

test("parseWallCommand and buildTreeFromLayoutSpec parse CLI/agent wall specs cleanly", () => {
  assert.deepEqual(parseWallCommand("toggle"), { name: "toggle", arg: "" });
  assert.deepEqual(parseWallCommand("set:2x2:A,B,C,D"), {
    name: "set",
    layoutSpec: "2x2",
    itemSpecs: ["A", "B", "C", "D"],
  });
  assert.deepEqual(parseWallCommand("set:2x2|1x1:Trail%20API,ops,docs,web,empty"), {
    name: "set",
    layoutSpec: "2x2|1x1",
    itemSpecs: ["Trail API", "ops", "docs", "web", "empty"],
  });
  assert.deepEqual(parseWallCommand("set:A,B,C,D"), {
    name: "set",
    layoutSpec: "auto",
    itemSpecs: ["A", "B", "C", "D"],
  });
  assert.deepEqual(parseWallCommand("set:2x2|2x1"), {
    name: "set",
    layoutSpec: "2x2|2x1",
    itemSpecs: [],
  });
  assert.deepEqual(parseWallCommand("save:Morning%20Grid"), { name: "save", arg: "Morning Grid" });
  assert.deepEqual(parseWallCommand("theme:dark"), { name: "theme", arg: "dark" });

  // Build arbitrary CxR and composed column expressions within MAX_SPLIT_DEPTH
  const mkSlots = (n) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, spaceId: `s${i}`, terminal: `t${i}` }));
  const g22 = buildTreeFromLayoutSpec("2x2", mkSlots(4));
  assert.equal(g22.ok, true);
  assert.equal(listTreeLeaves(g22.splitTree).length, 4);
  assert.equal(describeTreeTopology(g22.splitTree), "2×2");

  const g2221 = buildTreeFromLayoutSpec("2x2|2x1", mkSlots(6));
  assert.equal(g2221.ok, true);
  assert.equal(listTreeLeaves(g2221.splitTree).length, 6);
  assert.ok(splitTreeDepth(g2221.splitTree) <= MAX_SPLIT_DEPTH);

  // Pads cleanly with empty tiles if fewer spaces provided than layout requires
  const gPad = buildTreeFromLayoutSpec("2x2|1x1", mkSlots(3));
  assert.equal(gPad.ok, true);
  assert.equal(gPad.slots.length, 5);
  assert.equal(gPad.slots[3].empty, true);
  assert.equal(gPad.slots[4].empty, true);

  // Rejects > 12 tiles cleanly
  const tooBig = buildTreeFromLayoutSpec("4x4", mkSlots(4));
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.reason, "limit");
});

test("resolveSpaceSpecList resolves spaces, machines, tabs, side-by-side agents, and empty slots", () => {
  const spaces = [
    {
      id: "sp-ops-l",
      name: "ops",
      machine: "",
      tabs: [{ id: "tb1", index: 1, name: "1", active: true }],
    },
    {
      id: "sp-ops-r",
      name: "ops",
      machine: "box2",
      tabs: [{ id: "tb2", index: 1, name: "1", active: true }],
    },
    {
      id: "sp-suite",
      name: "Suite",
      machine: "",
      tabs: [
        { id: "tb3", index: 1, name: "1", active: true },
        { id: "tb4", index: 2, name: "2", active: false },
      ],
    },
  ];
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "box2/t2" },
    { pane: "p3", tab: "tb3", terminal: "t3" },
    { pane: "p4", tab: "tb4", terminal: "t4" },
  ];
  const labels = new Map([
    ["t1", { name: "Gale", info: "" }],
    ["t3", { name: "Graham", info: "" }],
    ["t4", { name: "Cleo", info: "" }],
  ]);

  const res = resolveSpaceSpecList(
    ["Suite/Graham", "Suite/Cleo", "ops@box2", "empty", "missing-space"],
    spaces,
    panes,
    [],
    labels,
    { mergeByName: true },
  );
  assert.equal(res.slots.length, 5);
  assert.equal(res.slots[0].terminal, "t3");
  assert.equal(res.slots[1].terminal, "t4");
  assert.equal(res.slots[1].perTerminal, true);
  assert.equal(res.slots[2].terminal, "box2/t2");
  assert.equal(res.slots[3].empty, true);
  assert.equal(res.slots[4].empty, true);
  assert.deepEqual(res.unmatched, ["missing-space"]);

  // Bare callsign fallback works too
  const byCallsign = resolveSpaceSpecList(["Cleo"], spaces, panes, [], labels, { mergeByName: true });
  assert.equal(byCallsign.slots[0].terminal, "t4");
  assert.deepEqual(byCallsign.unmatched, []);
});

test("pickThemeName and contrastTextOn support light, dark, and custom Herdr themes", () => {
  const catalog = [
    { name: "paper", light: true, colors: { background: "#f7f7f5", accent: "#2563eb" } },
    { name: "graphite", light: false, colors: { background: "#1b1d22", accent: "#3b82f6" } },
    { name: "ink", light: false, colors: { background: "#101218", accent: "#818cf8" } },
    { name: "atom-one-dark", light: false, colors: { background: "#282c34", accent: "#61afef" } },
  ];
  assert.equal(pickThemeName(catalog, "#f7f7f5", "toggle"), "graphite");
  assert.equal(pickThemeName(catalog, "#1b1d22", "toggle"), "paper");
  assert.equal(pickThemeName(catalog, "#1b1d22", "light"), "paper");
  assert.equal(pickThemeName(catalog, "#f7f7f5", "dark"), "graphite");
  assert.equal(pickThemeName(catalog, "#f7f7f5", "atom-one"), "atom-one-dark");
  assert.equal(pickThemeName(catalog, "#f7f7f5", "nonexistent"), null);
  assert.equal(contrastTextOn("#2563eb"), "#ffffff");
  assert.equal(contrastTextOn("#f5e070"), "#111111");
});

test("makeSpawnedSpaceSlot isolates a newly spawned space when its auto-name collides with an on-wall space", () => {
  const sp1 = { id: "sp-ops-1", name: "ops", tabs: [{ id: "tb1", index: 1, name: "1", active: true }] };
  const sp2 = { id: "sp-ops-2", name: "ops", tabs: [{ id: "tb2", index: 1, name: "1", active: true }] };
  const sp3 = { id: "sp-labs", name: "labs", tabs: [{ id: "tb3", index: 1, name: "1", active: true }] };
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "t2" },
    { pane: "p3", tab: "tb3", terminal: "t3" },
  ];
  const existingSlots = [
    { key: "name:ops", name: "ops", spaceId: "sp-ops-1", spaceIds: ["sp-ops-1"], terminal: "t1" },
    makeEmptySlot([{ key: "name:ops" }]),
  ];

  // Colliding auto-name ("ops") gets its own isolated tile instead of merging into and collapsing the blank tile!
  const collided = makeSpawnedSpaceSlot(sp2, "t2", existingSlots, [sp1, sp2], { mergeByName: true });
  assert.equal(collided.key, "space:sp-ops-2");
  assert.equal(collided.isolated, true);
  assert.deepEqual(collided.spaceIds, ["sp-ops-2"]);

  // Reconciling keeps BOTH tiles distinct and excludes sp-ops-2 from the pre-existing name:ops merged group
  const rec = reconcileSlots([existingSlots[0], collided], [sp1, sp2], panes, [], { mergeByName: true });
  assert.equal(rec.length, 2);
  assert.deepEqual(rec[0].spaceIds, ["sp-ops-1"]);
  assert.equal(rec[0].terminal, "t1");
  assert.equal(rec[1].key, "space:sp-ops-2");
  assert.equal(rec[1].isolated, true);
  assert.equal(rec[1].terminal, "t2");

  // Renaming the isolated space updates its tile label live
  const sp2Renamed = { ...sp2, name: "sandbox" };
  const recRenamed = reconcileSlots(rec, [sp1, sp2Renamed], panes, [], { mergeByName: true });
  assert.equal(recRenamed[1].name, "sandbox");

  // Non-colliding new space ("labs") still produces a normal merged-group slot
  const unique = makeSpawnedSpaceSlot(sp3, "t3", existingSlots, [sp1, sp3], { mergeByName: true });
  assert.equal(unique.key, "name:labs");
  assert.equal(Boolean(unique.isolated), false);
});

test("suggestUniqueSpaceName produces readable case-insensitively unique defaults across machines", () => {
  const spaces = [
    { id: "s1", name: "Ops", machine: "" },
    { id: "s2", name: "ops 2", machine: "box2" },
    { id: "s3", name: "space", machine: "" },
  ];
  assert.equal(suggestUniqueSpaceName(spaces, "D:\\work\\ops\\"), "ops 3");
  assert.equal(suggestUniqueSpaceName(spaces, "ops 2"), "ops 3");
  assert.equal(suggestUniqueSpaceName(spaces, "ops 4"), "ops 4");
  assert.equal(suggestUniqueSpaceName(spaces, "/home/dev/sandbox"), "sandbox");
  assert.equal(suggestUniqueSpaceName(spaces, "C:\\"), "space 2");
  assert.equal(suggestUniqueSpaceName(spaces, ""), "space 2");
  assert.equal(suggestUniqueSpaceName([], "/work/demo"), "demo");
});

test("isPendingSpawnLive and findSpawnedTerminal match expectedName and expectedMachine cleanly", () => {
  const now = 10_000;
  const pending = {
    kind: "space",
    emptyKey: "empty:1",
    expectedName: "Sandbox",
    expectedMachine: "",
    beforeSpaces: ["s1"],
    at: now - 500,
  };
  assert.equal(isPendingSpawnLive(pending, now), true);
  assert.equal(isPendingSpawnLive(pending, now + 20_000), false);
  assert.equal(isPendingSpawnLive(null, now), false);

  const spaces = [
    { id: "s1", name: "Ops", machine: "", tabs: [{ id: "tb1", index: 1 }] },
    { id: "s2", name: "RemoteOther", machine: "box2", tabs: [{ id: "tb2", index: 1 }] },
    { id: "s3", name: "FirstClick", machine: "", tabs: [{ id: "tb3", index: 1 }] },
    { id: "s4", name: "sandbox", machine: "", tabs: [{ id: "tb4", index: 1 }] },
  ];
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "box2/t2" },
    { pane: "p3", tab: "tb3", terminal: "t3" },
    { pane: "p4", tab: "tb4", terminal: "t4" },
  ];
  const match = findSpawnedTerminal(pending, spaces, panes, [], now);
  assert.equal(match?.space?.id, "s4");
  assert.equal(match?.terminal, "t4");

  // Remote peer space with same name is ignored when expectedMachine is local ""
  const remoteOnly = findSpawnedTerminal(
    pending,
    [
      { id: "s1", name: "Ops", machine: "", tabs: [{ id: "tb1", index: 1 }] },
      { id: "s5", name: "Sandbox", machine: "box2", tabs: [{ id: "tb5", index: 1 }] },
    ],
    [
      { pane: "p1", tab: "tb1", terminal: "t1" },
      { pane: "p5", tab: "tb5", terminal: "box2/t5" },
    ],
    [],
    now,
  );
  assert.equal(remoteOnly, null);
});

test("maximize and restore preserves dragged split weights and leaf IDs cleanly", () => {
  const slots = [
    { key: "name:alpha", name: "alpha", spaceId: "s1", spaceIds: ["s1"], terminal: "t1" },
    { key: "name:beta", name: "beta", spaceId: "s2", spaceIds: ["s2"], terminal: "t2" },
  ];
  const base = buildSplitTreeFromSlots(slots, { density: "auto" });
  const draggedRes = resizeTreePair(base, base.id, 0, 200);
  assert.equal(draggedRes.ok, true);
  const dragged = draggedRes.tree;
  const wBefore = dragged.children.map((c) => c.weight);
  const idsBefore = dragged.children.map((c) => c.id);
  assert.ok(wBefore[0] > wBefore[1]);

  // Simulate maximize -> restore without equalizing
  const maxKey = toggleMaximizeKey(null, "name:alpha");
  assert.equal(maxKey, "name:alpha");
  const restoredMax = toggleMaximizeKey(maxKey, "name:alpha");
  assert.equal(restoredMax, null);
  const reconciled = reconcileSplitTree(dragged, slots, { density: "auto" });
  assert.deepEqual(reconciled.children.map((c) => c.weight), wBefore);
  assert.deepEqual(reconciled.children.map((c) => c.id), idsBefore);
});

test("nextAttentionTarget prioritizes blocked over done and pillBudgetForWidth scales with width", () => {
  const agents = [
    { address: "t1", status: "working" },
    { address: "t2", status: "done" },
    { address: "t3", status: "blocked" },
    { address: "t4", status: "blocked" },
  ];
  assert.equal(nextAttentionTarget(agents, "t1")?.address, "t3");
  assert.equal(nextAttentionTarget(agents, "t3")?.address, "t4");
  assert.equal(nextAttentionTarget(agents, "t4")?.address, "t3");
  assert.equal(nextAttentionTarget(agents.slice(0, 2), "t1")?.address, "t2");
  assert.equal(nextAttentionTarget([{ address: "t1", status: "working" }], "t1"), null);

  assert.equal(pillBudgetForWidth(360), 1);
  assert.ok(pillBudgetForWidth(790) >= 4 && pillBudgetForWidth(790) <= 6);
  assert.ok(pillBudgetForWidth(1400) > pillBudgetForWidth(790));
  assert.ok(pillBudgetForWidth(790, { merged: true }) <= pillBudgetForWidth(790, { merged: false }));
});

test("cancelling a seam-inserted empty tile restores exact pre-split weights for both neighbors and sub-runs", () => {
  // 50/50 row -> insert at seam -> cancel -> exact 500/500 (not 667/333)
  const slots2 = [
    { key: "name:a", name: "a", spaceId: "s1", spaceIds: ["s1"], terminal: "t1" },
    { key: "name:b", name: "b", spaceId: "s2", spaceIds: ["s2"], terminal: "t2" },
  ];
  const base50 = buildSplitTreeFromSlots(slots2, { density: "auto" });
  const ins50 = insertLeafAtSeam(base50, base50.id, 0, "empty:e1");
  assert.equal(ins50.ok, true);
  // Ensure reconcileSlots preserves restoreWeights on empty tiles
  const emptyWithRestore = makeEmptySlot(slots2, { restoreWeights: ins50.restoreWeights });
  const reconciledEmpty = reconcileSlots([emptyWithRestore], [], [], [])[0];
  assert.deepEqual(reconciledEmpty.restoreWeights, ins50.restoreWeights);
  const rem50 = removeLeafInTree(ins50.tree, ins50.leafId, { restoreWeights: reconciledEmpty.restoreWeights });
  assert.equal(rem50.ok, true);
  assert.deepEqual(rem50.tree.children.map((c) => c.weight), [500, 500]);

  // 70/30 row -> insert at seam -> cancel -> exact 700/300
  const base70 = resizeTreePair(base50, base50.id, 0, 200).tree;
  const w70 = base70.children.map((c) => c.weight);
  const ins70 = insertLeafAtSeam(base70, base70.id, 0, "empty:e1");
  assert.equal(ins70.ok, true);
  const rem70 = removeLeafInTree(ins70.tree, ins70.leafId, { restoreWeights: ins70.restoreWeights });
  assert.equal(rem70.ok, true);
  assert.deepEqual(rem70.tree.children.map((c) => c.weight), w70);

  // 3-sibling run [500, 300, 200] -> insert between 0 & 1 -> cancel -> exact [500, 300, 200]
  const slots3 = [...slots2, { key: "name:c", name: "c", spaceId: "s3", spaceIds: ["s3"], terminal: "t3" }];
  const base3 = buildSplitTreeFromSlots(slots3, { density: "auto" });
  const w3 = base3.children.map((c) => c.weight);
  const ins3 = insertLeafAtSeam(base3, base3.id, 0, "empty:e1");
  assert.equal(ins3.ok, true);
  const rem3 = removeLeafInTree(ins3.tree, ins3.leafId, { restoreWeights: ins3.restoreWeights });
  assert.equal(rem3.ok, true);
  assert.deepEqual(rem3.tree.children.map((c) => c.weight), w3);

  // 2x2 grid (rows are sub-runs!) -> insert empty row between row 0 and row 1 -> cancel -> exact 500/500 rows
  const slots4 = [
    ...slots3,
    { key: "name:d", name: "d", spaceId: "s4", spaceIds: ["s4"], terminal: "t4" },
  ];
  const base4 = buildSplitTreeFromSlots(slots4, { density: "2x2" });
  const rowWBefore = base4.children.map((c) => c.weight);
  const ins4 = insertLeafAtSeam(base4, base4.id, 0, "empty:e1");
  assert.equal(ins4.ok, true);
  const rem4 = removeLeafInTree(ins4.tree, ins4.leafId, { restoreWeights: ins4.restoreWeights });
  assert.equal(rem4.ok, true);
  assert.deepEqual(rem4.tree.children.map((c) => c.weight), rowWBefore);
});

test("cancelling an outer-edge empty tile restores exact pre-append proportions", () => {
  const slots2 = [
    { key: "name:a", name: "a", spaceId: "s1", spaceIds: ["s1"], terminal: "t1" },
    { key: "name:b", name: "b", spaceId: "s2", spaceIds: ["s2"], terminal: "t2" },
  ];
  const base50 = buildSplitTreeFromSlots(slots2, { density: "auto" });
  const base70 = resizeTreePair(base50, base50.id, 0, 200).tree;
  const w70 = base70.children.map((c) => c.weight);

  // Append right on existing horizontal run -> cancel -> exact 700/300 (not skewed last sibling)
  const appR = insertLeafAtOuterEdge(base70, "right", "empty:e1");
  assert.equal(appR.ok, true);
  assert.equal(appR.restoreWeights?.mode, "proportional");
  const remR = removeLeafInTree(appR.tree, appR.leafId, { restoreWeights: appR.restoreWeights });
  assert.equal(remR.ok, true);
  assert.deepEqual(remR.tree.children.map((c) => c.weight), w70);

  // Append bottom (wraps root in a column run) -> cancel -> collapses right back to original row with exact weights
  const appB = insertLeafAtOuterEdge(base70, "bottom", "empty:e1");
  assert.equal(appB.ok, true);
  const remB = removeLeafInTree(appB.tree, appB.leafId, { restoreWeights: appB.restoreWeights });
  assert.equal(remB.ok, true);
  assert.equal(remB.tree.dir, "row");
  assert.deepEqual(remB.tree.children.map((c) => c.weight), w70);
});

test("findSpawnedTerminal propagates pending slotKey for stable tab binding", () => {
  const now = 5_000;
  const spaces = [
    {
      id: "sp-b",
      name: "beta",
      tabs: [
        { id: "tb1", index: 1, name: "1", active: true },
        { id: "tb2", index: 2, name: "2", active: false },
      ],
    },
  ];
  const panes = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "t2" },
  ];
  const pending = {
    kind: "tab",
    slotIdx: 1,
    slotKey: "name:beta",
    spaceId: "sp-b",
    before: ["t1"],
    at: now - 100,
  };
  const found = findSpawnedTerminal(pending, spaces, panes, [], now);
  assert.deepEqual(found, {
    kind: "tab",
    slotIdx: 1,
    slotKey: "name:beta",
    spaceId: "sp-b",
    terminal: "t2",
  });
});

test("companion packs, per-agent avatar overrides, and local avatar path sanitization work cleanly", () => {
  assert.equal(COMPANION_PACKS.length, 5);
  assert.equal(normalizePack(undefined, true), "cats");
  assert.equal(normalizePack(undefined, false), "off");
  assert.equal(normalizePack("CRITTERS"), "critters");
  assert.equal(normalizePack("studio"), "studio");
  assert.equal(normalizePack("minimal"), "minimal");
  assert.equal(normalizePack("none"), "off");
  assert.equal(packMeta("bots").dockTitle, "Bot Bay");
  assert.equal(packMeta("studio").dockTitle, "Studio Lounge");
  assert.equal(packMeta("minimal").dockTitle, "Agent Dock");

  // Built-in pack + breed resolution
  assert.deepEqual(
    resolveCompanionAvatar({ pack: "critters", breed: "marmalade", status: "working" }),
    { kind: "builtin", pack: "critters", character: "fox", path: "mods/space-wall/companions/critters/fox-working.svg" },
  );
  assert.deepEqual(
    resolveCompanionAvatar({ pack: "studio", breed: "lilac", status: "done" }),
    { kind: "builtin", pack: "studio", character: "ghost", path: "mods/space-wall/companions/studio/ghost-done.svg" },
  );
  assert.deepEqual(
    resolveCompanionAvatar({ pack: "minimal", breed: "matcha", status: "blocked" }),
    { kind: "builtin", pack: "minimal", character: "hex", path: "mods/space-wall/companions/minimal/hex-blocked.svg" },
  );
  assert.equal(resolveCompanionAvatar({ pack: "off", breed: "calico", status: "done" }), null);

  // Per-agent avatar label overrides (cross-pack short name & pack/name)
  assert.equal(
    resolveCompanionAvatar({ pack: "cats", breed: "calico", status: "working", avatarLabel: "astro" })?.path,
    "mods/space-wall/companions/bots/astro-working.svg",
  );
  assert.equal(
    resolveCompanionAvatar({ pack: "cats", breed: "calico", status: "idle", avatarLabel: "studio/planet" })?.path,
    "mods/space-wall/companions/studio/planet-idle.svg",
  );

  // Local custom image files under avatars/ are allowed; traversal, absolute paths & URLs are rejected
  assert.equal(sanitizeAvatarPath("avatars/paul.png"), "avatars/paul.png");
  assert.equal(sanitizeAvatarPath("avatars/team/wizard.svg"), "avatars/team/wizard.svg");
  assert.equal(sanitizeAvatarPath("avatars\\crew\\fox.webp"), "avatars/crew/fox.webp");
  assert.equal(sanitizeAvatarPath("../secret.png"), "");
  assert.equal(sanitizeAvatarPath("avatars/../keys.json"), "");
  assert.equal(sanitizeAvatarPath("C:\\Users\\demo\\pic.png"), "");
  assert.equal(sanitizeAvatarPath("https://example.com/pic.png"), "");
  assert.equal(sanitizeAvatarPath("avatars/script.js"), "");
  assert.deepEqual(
    resolveCompanionAvatar({ pack: "cats", breed: "calico", status: "working", avatarLabel: "avatars/custom.png" }),
    { kind: "custom", path: "avatars/custom.png", state: "working" },
  );
  // Remote peer terminals cannot trigger local-only avatar files (prevents missing/wrong-host image loads),
  // while built-in companion names remain portable across peers
  assert.equal(
    resolveCompanionAvatar({ pack: "bots", breed: "mochi", status: "done", avatarLabel: "avatars/custom.png", isRemote: true })?.path,
    "mods/space-wall/companions/bots/visor-done.svg",
  );
  assert.equal(
    resolveCompanionAvatar({ pack: "cats", breed: "calico", status: "done", avatarLabel: "owl", isRemote: true })?.path,
    "mods/space-wall/companions/critters/owl-done.svg",
  );
  // Invalid avatar label falls back gracefully to the active pack's breed sprite
  assert.equal(
    resolveCompanionAvatar({ pack: "bots", breed: "mochi", status: "done", avatarLabel: "../evil.png" })?.path,
    "mods/space-wall/companions/bots/visor-done.svg",
  );

  // wallLabels reads space-wall.avatar while keeping legacy { name, info } shape when absent
  const labels = wallLabels([
    { address: "t1", labels: { "space-wall.name": "Nova", "space-wall.avatar": "fox" } },
    { address: "t2", labels: { "space-wall.name": "Ember" } },
  ]);
  assert.deepEqual(labels.get("t1"), { name: "Nova", info: "", avatar: "fox" });
  assert.deepEqual(labels.get("t2"), { name: "Ember", info: "" });
});

test("distributeMachinePillBudgets water-fills unused slots across merged machines cleanly", () => {
  // Smaller machine (remote=3) takes 3, leaving 5 for larger machine (local=6) out of budget 8
  assert.deepEqual(distributeMachinePillBudgets([6, 3], 8, 0), [5, 3]);
  assert.deepEqual(distributeMachinePillBudgets([6, 1], 6, 0), [5, 1]);
  // Active machine wins odd tie-break
  assert.deepEqual(distributeMachinePillBudgets([6, 6], 5, 1), [2, 3]);
  assert.deepEqual(distributeMachinePillBudgets([6, 6], 5, 0), [3, 2]);
  // Tight budget still guarantees at least 1 per non-empty machine
  assert.deepEqual(distributeMachinePillBudgets([6, 3], 2, 0), [1, 1]);
  assert.deepEqual(distributeMachinePillBudgets([], 4, -1), []);
});

test("hiddenUrgentStatus reports highest-priority hidden agent status and counts", () => {
  const items = [
    { terminal: "t1", status: "blocked" },
    { terminal: "t2", status: "idle" },
    { terminal: "t3", status: "done" },
    { terminal: "t4", status: "working" },
    { terminal: "t5", status: "blocked" },
  ];
  // When t1 is shown, hidden tabs are t2..t5 (1 blocked, 1 done, 1 working)
  assert.deepEqual(hiddenUrgentStatus(items, [items[0]]), {
    status: "blocked",
    blocked: 1,
    done: 1,
    working: 1,
    hiddenCount: 4,
  });
  // When both blocked tabs are shown, hidden status drops to "done"
  assert.deepEqual(hiddenUrgentStatus(items, [items[0], items[4]]), {
    status: "done",
    blocked: 0,
    done: 1,
    working: 1,
    hiddenCount: 3,
  });
  // When only idle or working remain hidden
  assert.deepEqual(hiddenUrgentStatus(items, [items[0], items[2], items[4]]), {
    status: "working",
    blocked: 0,
    done: 0,
    working: 1,
    hiddenCount: 2,
  });
  // When everything is shown, status is null and hiddenCount is 0
  assert.deepEqual(hiddenUrgentStatus(items, items), {
    status: null,
    blocked: 0,
    done: 0,
    working: 0,
    hiddenCount: 0,
  });
});

test("cycleSlotTerminal steps forward and backward with wraparound across merged tabs", () => {
  const items = [{ terminal: "t1" }, { terminal: "t2" }, { terminal: "remote/t3" }];
  assert.equal(cycleSlotTerminal(items, "t1", 1), "t2");
  assert.equal(cycleSlotTerminal(items, "remote/t3", 1), "t1");
  assert.equal(cycleSlotTerminal(items, "t1", -1), "remote/t3");
  assert.equal(cycleSlotTerminal(items, "t2", -1), "t1");
  assert.equal(cycleSlotTerminal(items, "missing", 1), "t1");
  assert.equal(cycleSlotTerminal(items, "missing", -1), "remote/t3");
  assert.equal(cycleSlotTerminal([{ terminal: "only" }], "only", 1), "only");
  assert.equal(cycleSlotTerminal([], "t1", 1), null);
});

test("filterQuickJumpItems ranks exact, prefix, and multi-token matches across agents, tabs, and spaces", () => {
  const entries = [
    { kind: "agent", name: "Nova", tabName: "Special Review", spaceName: "Compass", info: "api refactor", machine: "local", status: "working", program: "claude" },
    { kind: "agent", name: "Scout", tabName: "", spaceName: "Waypoints", info: "test suite", machine: "remote-a", status: "blocked", program: "codex" },
    { kind: "agent", name: "Echo", tabName: "", spaceName: "Compass", info: "docs polish", machine: "local", status: "done", program: "gemini" },
    { kind: "tab", name: "bash", tabName: "", spaceName: "Compass", machine: "local", status: null, program: "bash" },
    { kind: "space", name: "Trail API", tabName: "", spaceName: "Trail API", machine: "remote-a", status: "idle" },
  ];
  // Empty query preserves input order without mutating
  assert.deepEqual(filterQuickJumpItems(entries, "").map((e) => e.name), ["Nova", "Scout", "Echo", "bash", "Trail API"]);
  // Exact & prefix matching (including explicitly named tab on a labeled agent)
  assert.deepEqual(filterQuickJumpItems(entries, "eco").map((e) => e.name), []);
  assert.deepEqual(filterQuickJumpItems(entries, "echo").map((e) => e.name), ["Echo"]);
  assert.deepEqual(filterQuickJumpItems(entries, "Special Review").map((e) => e.name), ["Nova"]);
  assert.deepEqual(filterQuickJumpItems(entries, "special").map((e) => e.name), ["Nova"]);
  // Multi-token across space + machine / status
  assert.deepEqual(filterQuickJumpItems(entries, "compass done").map((e) => e.name), ["Echo"]);
  assert.deepEqual(filterQuickJumpItems(entries, "remote-a needs").map((e) => e.name), ["Scout"]);
  assert.deepEqual(filterQuickJumpItems(entries, "remote-a").map((e) => e.name), ["Scout", "Trail API"]);
  // Kind & status tie-breaking on shared space match
  assert.deepEqual(filterQuickJumpItems(entries, "compass").map((e) => e.name), ["Echo", "Nova", "bash"]);
});

test("fitTabBudgetsForWidth shows all tabs whenever space permits and only overflows when actually tight", () => {
  const merged9 = [
    {
      labelLen: 5,
      items: [
        { labelLen: 5, selected: true },
        { labelLen: 6 },
        { labelLen: 4 },
        { labelLen: 4 },
        { labelLen: 6 },
        { labelLen: 4 },
      ],
    },
    {
      labelLen: 4,
      items: [{ labelLen: 7 }, { labelLen: 4 }, { labelLen: 6 }],
    },
  ];
  // Wide strip (~1100px): ALL 9 tabs fit with zero overflow pulldown!
  assert.deepEqual(fitTabBudgetsForWidth(1100, merged9, { activeGroupIdx: 0, showElapsed: true }), [6, 3]);
  // Medium strip (~740px): overflows cleanly only by what doesn't fit
  const med = fitTabBudgetsForWidth(740, merged9, { activeGroupIdx: 0, showElapsed: true });
  assert.ok(med[0] + med[1] < 9 && med[0] >= 3 && med[1] >= 2);
  // Single-machine 5 tabs on a wide strip shows all 5; on a tight strip (320px) overflows cleanly
  const single5 = [{ labelLen: 0, items: [5, 5, 4, 4, 4].map((l, i) => ({ labelLen: l, selected: i === 0 })) }];
  assert.deepEqual(fitTabBudgetsForWidth(520, single5, { activeGroupIdx: 0, showElapsed: true }), [5]);
  const tight = fitTabBudgetsForWidth(320, single5, { activeGroupIdx: 0, showElapsed: true });
  assert.ok(tight[0] >= 2 && tight[0] < 5);
  assert.ok(estimateTabPillWidth(5, { selected: true, showElapsed: true }) > estimateTabPillWidth(5));
});

test("buildSpaceSlots with fillToTarget auto-fills off-wall spaces first and pads remaining slots with empty tiles", () => {
  const sp = [
    { id: "s1", name: "alpha", tabs: [{ id: "tb1", index: 1, name: "1", active: true }] },
    { id: "s2", name: "beta", tabs: [{ id: "tb2", index: 1, name: "1", active: true }] },
    { id: "s3", name: "shell-a", tabs: [{ id: "tb3", index: 1, name: "1", active: true }] },
    { id: "s4", name: "shell-b", tabs: [{ id: "tb4", index: 1, name: "1", active: true }] },
  ];
  const ps = [
    { pane: "p1", tab: "tb1", terminal: "t1" },
    { pane: "p2", tab: "tb2", terminal: "t2" },
    { pane: "p3", tab: "tb3", terminal: "t3" },
    { pane: "p4", tab: "tb4", terminal: "t4" },
  ];
  const ag = [
    { address: "t1", space: "s1", status: "working" },
    { address: "t2", space: "s2", status: "idle" },
  ];

  // Without fillToTarget (Auto mode): strictly returns the 2 agent spaces
  const autoSlots = buildSpaceSlots(sp, ps, ag, { filter: "agents", maxTiles: 6, fillToTarget: false });
  assert.deepEqual(autoSlots.map((s) => s.spaceId), ["s1", "s2"]);

  // With fillToTarget (explicit 2x2): 2 agent spaces + 2 off-wall shell spaces = 4 live tiles
  const grid4 = buildSpaceSlots(sp, ps, ag, { filter: "agents", maxTiles: 4, fillToTarget: true });
  assert.deepEqual(grid4.map((s) => s.spaceId), ["s1", "s2", "s3", "s4"]);
  assert.equal(grid4.filter((s) => s.empty).length, 0);

  // With fillToTarget (explicit 3x2): 2 agent spaces + 2 shell spaces + 2 inline Empty Tiles = 6 tiles
  const grid6 = buildSpaceSlots(sp, ps, ag, { filter: "agents", maxTiles: 6, fillToTarget: true });
  assert.equal(grid6.length, 6);
  assert.deepEqual(grid6.slice(0, 4).map((s) => s.spaceId), ["s1", "s2", "s3", "s4"]);
  assert.equal(grid6[4].empty, true);
  assert.equal(grid6[5].empty, true);
  assert.notEqual(grid6[4].key, grid6[5].key);
});

test("extractZeroPxMods preserves non-wall 0px background helpers", () => {
  const tree = {
    id: "root",
    type: "row",
    children: [
      {
        id: "sidebar",
        type: "column",
        children: [
          { id: "desktop-notifications", type: "block", size: { px: 0 }, content: { mod: "desktop-notifications" } },
          { id: "quota-feed", type: "block", size: { px: 0 }, content: { mod: "quota-feed", props: { pollMs: 60000 } } },
          { id: "space-wall-nav", type: "block", size: { px: 0 }, content: { mod: "space-wall", props: { nav: true } } },
          { id: "visible-block", type: "block", size: { px: 32 }, content: { mod: "notifyr" } },
        ],
      },
    ],
  };
  const mods = extractZeroPxMods(tree, "space-wall");
  assert.deepEqual(
    mods.map((m) => m.content.mod),
    ["desktop-notifications", "quota-feed"],
  );
  assert.equal(mods[1].content.props.pollMs, 60000);
});

test("summarizeQuotaBadges picks tightest primary window and rolls expired windows to 100%", () => {
  const nowMs = 1797634000 * 1000;
  const payload = {
    providers: [
      {
        id: "antigravity",
        short: "AGY",
        label: "Antigravity / Gemini",
        accent: "#4c8df6",
        windows: [
          { id: "5h", label: "Gemini 5h", remaining_pct: 89, used_pct: 11, resets_epoch: 1797650000 },
          { id: "7d", label: "Gemini 7d", remaining_pct: 47, used_pct: 53, resets_epoch: 1797720000 },
          { id: "other", label: "Other", remaining_pct: 10, used_pct: 90, secondary: true },
        ],
      },
      {
        id: "fable",
        short: "FBL",
        label: "Claude Fable",
        accent: "#a855f7",
        windows: [
          { id: "7d", label: "Fable Weekly", remaining_pct: 20, used_pct: 80, resets_epoch: 1797633000 },
        ],
      },
    ],
  };
  const badges = summarizeQuotaBadges(payload, nowMs);
  assert.equal(badges.length, 2);
  // Antigravity picks 47% (tightest primary, ignoring secondary 10%)
  assert.equal(badges[0].remainingPct, 47);
  assert.equal(badges[0].usedPct, 53);
  assert.equal(badges[0].tone, "ok");
  // Fable window already expired -> rolls cleanly to 100% left
  assert.equal(badges[1].remainingPct, 100);
  assert.equal(badges[1].usedPct, 0);
  assert.equal(formatQuotaCountdown(1797634000 + 3 * 3600 + 25 * 60, nowMs), "in 3h 25m");
  assert.equal(formatAgeShort(1797634000 - 125, nowMs), "2m ago");
});

test("selectStageFrame respects reducedMotion and inter-loop pause_ms", () => {
  const act = {
    kind: "pixels",
    fps: 2,
    pause_ms: 1000,
    still: ["S"],
    frames: [["F0"], ["F1"], ["F2"]],
  };
  assert.deepEqual(selectStageFrame(act, 750, { reducedMotion: true }), ["S"]);
  assert.deepEqual(selectStageFrame(act, 0), ["F0"]);
  assert.deepEqual(selectStageFrame(act, 550), ["F1"]);
  assert.deepEqual(selectStageFrame(act, 1050), ["F2"]);
  // Active span = 3 * 500ms = 1500ms; during [1500, 2500) rests on still
  assert.deepEqual(selectStageFrame(act, 1800), ["S"]);
  // Loops cleanly back to F0 at 2500ms
  assert.deepEqual(selectStageFrame(act, 2550), ["F0"]);
});

test("compressPixelRuns merges contiguous same-color cells", () => {
  const runs = compressPixelRuns("..**#..*", { "*": "#fde047", "#": "#7dd3fc", ".": null });
  assert.deepEqual(runs, [
    { color: null, len: 2 },
    { color: "#fde047", len: 2 },
    { color: "#7dd3fc", len: 1 },
    { color: null, len: 2 },
    { color: "#fde047", len: 1 },
  ]);
});

test("resolveQuickJumpSelection sticks to entry.key across live reorders and detects disappearance", () => {
  const before = [{ key: "ag:t1" }, { key: "ag:t2" }, { key: "ag:t3" }];
  const reordered = [{ key: "ag:t3" }, { key: "ag:t1" }, { key: "ag:t2" }];
  const stuck = resolveQuickJumpSelection(reordered, "ag:t2", 1);
  assert.equal(stuck.index, 2);
  assert.equal(stuck.key, "ag:t2");
  assert.equal(stuck.disappeared, false);

  const gone = resolveQuickJumpSelection([{ key: "ag:t3" }, { key: "ag:t1" }], "ag:t2", 1);
  assert.equal(gone.disappeared, true);
  assert.equal(gone.index, 1);
  assert.equal(gone.key, "ag:t1");
});

test("matchConstellation matches multi-token queries across items", () => {
  const item = { name: "Nova", spaceName: "compass", machine: "box2", status: "blocked" };
  assert.equal(matchConstellation("box2 blocked", item), true);
  assert.equal(matchConstellation("box1", item), false);
  assert.equal(matchConstellation("", item), false);
});

test("focus history pushes cleanly and steps back/forward skipping dead terminals", () => {
  let h = pushFocusHistory(null, { terminal: "t1", spaceId: "s1" });
  h = pushFocusHistory(h, { terminal: "t2", spaceId: "s2" });
  h = pushFocusHistory(h, { terminal: "t3", spaceId: "s3" });
  h = pushFocusHistory(h, { terminal: "t3", spaceId: "s3" }); // dup ignored
  assert.equal(h.entries.length, 3);

  // t2 died -> Back from t3 skips t2 and lands on t1
  const back = stepFocusHistory(h, -1, new Set(["t1", "t3"]));
  assert.equal(back.target.terminal, "t1");
  const fwd = stepFocusHistory(back.history, 1, new Set(["t1", "t3"]));
  assert.equal(fwd.target.terminal, "t3");
});

test("buildVisitState borrows empty tile first and preserves single return snapshot across chained visits", () => {
  const baseSlots = [
    { key: "s1", spaceId: "s1", name: "ops", terminal: "t1" },
    { key: "empty:e1", empty: true, name: "New tile" },
  ];
  const baseTree = {
    kind: "run",
    id: "r0",
    dir: "row",
    weight: 1000,
    children: [
      { kind: "leaf", id: "l0", slotKey: "s1", weight: 500 },
      { kind: "leaf", id: "l1", slotKey: "empty:e1", weight: 500 },
    ],
  };
  const saved = { slots: baseSlots, splitTree: baseTree, customTree: true };
  const v1 = buildVisitState(saved, { key: "s9", spaceId: "s9", name: "labs", terminal: "t9" }, { focusedSlotKey: "s1", focusTerminal: "t1" });
  assert.equal(v1.slots[1].spaceId, "s9");
  assert.equal(v1.visitReturnTo.slots[1].empty, true);

  // Chained second visit keeps original returnTo intact
  const v2 = buildVisitState(v1, { key: "s8", spaceId: "s8", name: "radio", terminal: "t8" }, { focusedSlotKey: "s9", focusTerminal: "t9" });
  assert.equal(v2.visitReturnTo.slots[1].empty, true);
  assert.equal(v2.slots[1].spaceId, "s8");
});

test("buildCompareState puts two agents 50/50 side by side with restore snapshot", () => {
  const saved = {
    slots: [{ key: "s1", spaceId: "s1", name: "ops", terminal: "t1" }],
    splitTree: { kind: "leaf", id: "l0", slotKey: "s1", weight: 1000 },
    customTree: false,
  };
  const cmp = buildCompareState(
    saved,
    { key: "t:t2", spaceId: "s2", name: "Orion", terminal: "t2" },
    { key: "t:t3", spaceId: "s2", name: "Olaf", terminal: "t3" },
    { focusTerminal: "t1" },
  );
  assert.equal(cmp.slots.length, 2);
  assert.equal(cmp.splitTree.dir, "row");
  assert.equal(cmp.splitTree.children[0].weight, 500);
  assert.equal(cmp.visitReturnTo.focusTerminal, "t1");
});

test("evaluateAgentTriage handles 2s done-debounce, settle auto-wake, snooze, pin and unread", () => {
  const now = 100000;
  // Brand-new done (500ms old) debounces to working
  const deb = evaluateAgentTriage({ status: "done", turn: 5 }, {}, now, { doneGraceMs: 2000, doneSinceMs: now - 500 });
  assert.equal(deb.effectiveStatus, "working");
  assert.equal(deb.needsAttention, false);

  // Settled on turn 5 stays quiet on turn 5, wakes on turn 6
  const quiet = evaluateAgentTriage({ status: "done", turn: 5 }, { settled: true, settledTurn: 5 }, now);
  assert.equal(quiet.settled, true);
  assert.equal(quiet.needsAttention, false);
  const woke = evaluateAgentTriage({ status: "done", turn: 6 }, { settled: true, settledTurn: 5 }, now);
  assert.equal(woke.settled, false);
  assert.equal(woke.needsAttention, true);

  // Blocked breaks through snooze
  // Herdr reports no turn count: a later finish shows only in `since`
  assert.equal(evaluateAgentTriage({ status: "done", since: 50 }, { settled: true, settledTurn: 0, settledSince: 50 }, now).needsAttention, false);
  assert.equal(evaluateAgentTriage({ status: "done", since: 90 }, { settled: true, settledTurn: 0, settledSince: 50 }, now).needsAttention, true);

  const blk = evaluateAgentTriage({ status: "blocked", turn: 5 }, { snoozeUntil: now + 60000 }, now);
  assert.equal(blk.snoozed, false);
  assert.equal(blk.needsAttention, true);

  // Manual unread flags idle agent
  const unr = evaluateAgentTriage({ status: "idle", turn: 5 }, { unread: true, pinned: true }, now);
  assert.equal(unr.needsAttention, true);
  assert.equal(unr.pinned, true);
});

test("computeSinceYouLeft, telemetry helpers, jump hints, and Mayor command parser work cleanly", () => {
  assert.deepEqual(
    computeSinceYouLeft({ t1: "working", t2: "done" }, [{ address: "t1", status: "done" }, { address: "t2", status: "done" }]),
    ["t1"],
  );
  const tele = {
    local_host: "workstation",
    terminals: { t1: { ctx_pct: 82, model: "Opus", subagents: 2 } },
    machines: { workstation: { cpu_pct: 22, ram_pct: 48, gpu_pct: 77, temp_c: 68 } },
  };
  const tt = resolveTerminalTelemetry(tele, "t1");
  assert.equal(tt.ctxPct, 82);
  assert.equal(tt.tone, "warn");
  assert.equal(tt.subagents, 2);
  const mv = resolveMachineVitals(tele, "local");
  assert.equal(mv.gpuPct, 77);
  assert.match(mv.summary, /GPU 77% 68°C/);

  assert.equal(parseMayorCommand("2x2").handled, true);
  assert.equal(parseMayorCommand("2x2").actions[0].cmd, "set:2x2:");
  for (const ask of ["3x3", "hi, pls set up 3x3 equally spaced grid!", "give me a 3 by 3 grid", "make it 3×3", "pls configure 3x3 equalized!", "3x3 pls!", "switch from 2x2 to 3x3"]) {
    assert.equal(parseMayorCommand(ask).actions?.[0]?.cmd, "set:3x3:", ask);
  }
  for (const other of ["why is 3x3 not working?", "set 5x5 grid", "no 3x3 please", "2x2 or 3x3", "save 3x3 wall", "visit 3x3", "how many agents use 2x2"]) {
    assert.doesNotMatch(parseMayorCommand(other).actions?.[0]?.cmd ?? "", /^set:/, other);
  }
  const res = { id: "m-1", reply: "hi", actions: [{ kind: "wallCmd", cmd: "equalize" }], at: 1000 };
  assert.equal(nextMayorReply(null, null, 1000), null);
  assert.equal(nextMayorReply(res, "m-1", 2000), null);
  assert.deepEqual(nextMayorReply(res, "m-0", 2000), { id: "m-1", reply: "hi", actions: res.actions });
  assert.deepEqual(nextMayorReply(res, undefined, 90000), { id: "m-1", reply: "hi", actions: [] });
  assert.deepEqual(nextMayorReply(res, undefined, 3600000), { id: "m-1", reply: "", actions: [] });
  assert.equal(parseMayorCommand("compare Orion and Olaf").actions[0].kind, "compare");
  assert.equal(parseMayorCommand("visit Nova").actions[0].target, "Nova");
  assert.equal(parseMayorCommand("star box2 blocked").actions[0].kind, "constellation");
  assert.equal(parseMayorCommand("how many agents are stuck on builds right now?").handled, false);

  const dynChips = suggestMayorChips({
    visiting: true,
    blockedAgents: [{ name: "Blue Jay", terminal: "t5", spaceId: "s1" }],
    comparePair: { a: "Blue Jay", b: "Nova", terminalA: "t5", spaceIdA: "s1", terminalB: "t6", spaceIdB: "s1" },
    tileCount: 4,
    hasQuota: true,
    dark: false,
  });
  assert.equal(dynChips[0].action.kind, "visitBack");
  const visitChip = dynChips.find((c) => c.id === "visit-blocked");
  assert.equal(visitChip.action.terminal, "t5");
  const cmpChip = dynChips.find((c) => c.id === "cmp-pair");
  assert.equal(cmpChip.action.kind, "compare");
  assert.equal(cmpChip.action.terminalA, "t5");
  assert.equal(cmpChip.action.terminalB, "t6");
  assert.ok(!dynChips.some((c) => c.id === "2x2")); // already 4 tiles

  // Hide Files chip closes the drawer directly instead of cycling into Changes
  const openFilesChips = suggestMayorChips({ tileCount: 4, filesOpen: true });
  const hideChip = openFilesChips.find((c) => c.id === "files");
  assert.equal(hideChip.label, "Hide Files");
  assert.deepEqual(hideChip.action, { kind: "setFilesDrawer", mode: "off" });
  assert.deepEqual(parseMayorCommand("hide files").actions, [{ kind: "setFilesDrawer", mode: "off" }]);
  assert.deepEqual(parseMayorCommand("changes").actions, [{ kind: "setFilesDrawer", mode: "changes" }]);
});

test("nextAttentionTarget respects Lounge triage (settle, snooze, 2s debounce, unread, pin)", () => {
  const now = 200000;
  const ags = [
    { address: "t1", status: "done", turn: 3 },
    { address: "t2", status: "done", turn: 4 },
    { address: "t3", status: "done", turn: 2 },
    { address: "t4", status: "idle", turn: 1 },
    { address: "t5", status: "idle", turn: 1 },
  ];
  const triageMap = {
    t1: { settled: true, settledTurn: 3 },
    t2: { snoozeUntil: now + 60000 },
    t4: { pinned: true }, // pinned-only idle should be skipped by Next Attention
    t5: { unread: true }, // manual unread should be picked up
  };
  const doneSinceMap = {
    t3: now - 500, // still inside 2s done-debounce window
  };
  const hit = nextAttentionTarget(ags, null, { triageMap, doneSinceMap, nowMs: now, doneGraceMs: 2000 });
  assert.equal(hit?.address, "t5");

  // Once blocked arrives, it wakes through snooze and takes priority over unread
  const agsWithBlocked = ags.map((a) => (a.address === "t2" ? { ...a, status: "blocked" } : a));
  const blockedHit = nextAttentionTarget(agsWithBlocked, null, { triageMap, doneSinceMap, nowMs: now, doneGraceMs: 2000 });
  assert.equal(blockedHit?.address, "t2");
});

test("pickMayorComparePair prioritizes blocked/done agents in 3+ agent spaces", () => {
  const now = 300000;
  const labels = new Map([
    ["t1", { name: "Alpha" }],
    ["t2", { name: "Beta" }],
    ["t3", { name: "Gamma" }],
  ]);
  const ags = [
    { address: "t1", space: "s1", space_name: "app", status: "working", turn: 1 },
    { address: "t2", space: "s1", space_name: "app", status: "working", turn: 1 },
    { address: "t3", space: "s1", space_name: "app", status: "done", turn: 2 },
  ];
  const pair = pickMayorComparePair(ags, { labels, nowMs: now });
  assert.equal(pair.terminalA, "t3");
  assert.equal(pair.a, "Gamma");
  assert.equal(pair.terminalB, "t1");
  assert.equal(pair.b, "Alpha");

  // Settling the only done agent suppresses the stale compare suggestion
  const settledPair = pickMayorComparePair(ags, {
    labels,
    triageMap: { t3: { settled: true, settledTurn: 2 } },
    nowMs: now,
  });
  assert.equal(settledPair, null);
});

function leafRectMap(tree) {
  return new Map(computeTreeRects(tree, 0, 0, 1000, 1000).leaves.map((l) => [l.id, l]));
}

function assertRectsClose(aMap, bMap, tol = 2.5) {
  assert.equal(aMap.size, bMap.size);
  for (const [id, a] of aMap) {
    const b = bMap.get(id);
    assert.ok(b, `missing leaf ${id}`);
    assert.ok(Math.abs(a.x - b.x) <= tol, `${id}.x ${a.x} vs ${b.x}`);
    assert.ok(Math.abs(a.y - b.y) <= tol, `${id}.y ${a.y} vs ${b.y}`);
    assert.ok(Math.abs(a.w - b.w) <= tol, `${id}.w ${a.w} vs ${b.w}`);
    assert.ok(Math.abs(a.h - b.h) <= tol, `${id}.h ${a.h} vs ${b.h}`);
  }
}

test("findLocalResizePlan & resizeLocalSeam: 3x2 horizontal local drag moves only that column losslessly", () => {
  const slots = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const tree = buildSplitTreeFromSlots(slots, { density: "3x2" });
  const before = leafRectMap(tree);

  // Middle column (l2 / l5) on the horizontal root seam (r1, index 0) at x = 0.5
  const plan = findLocalResizePlan(tree, "r1", 0, 0.5);
  assert.equal(plan.ok, true);
  assert.equal(plan.needsRefactor, true);
  assert.equal(plan.isLocalSubsegment, true);
  assert.deepEqual(plan.coupledLeafIds.sort(), ["l2", "l5"]);
  // Exact zero-jump rectangle preservation before applying any delta!
  assertRectsClose(before, leafRectMap(plan.refactoredTree));

  // Apply +160 vertical delta to l2/l5 ONLY
  const res = resizeLocalSeam(tree, "r1", 0, 0.5, 160);
  assert.equal(res.ok, true);
  const after = leafRectMap(res.tree);
  assert.ok(after.get("l2").h > before.get("l2").h + 140);
  assert.ok(after.get("l5").h < before.get("l5").h - 140);
  // Left (l1, l4) and right (l3, l6) columns are 100% untouched!
  for (const untouched of ["l1", "l4", "l3", "l6"]) {
    assert.ok(Math.abs(after.get(untouched).h - before.get(untouched).h) <= 2.5, `${untouched} height drifted`);
    assert.ok(Math.abs(after.get(untouched).w - before.get(untouched).w) <= 2.5, `${untouched} width drifted`);
  }
});

test("findLocalResizePlan: staggered T-junction expands to minimal coupled pair while leaving 3rd column free", () => {
  const slots = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const base = buildSplitTreeFromSlots(slots, { density: "3x2" });
  // Widen l1 inside top row (r2, index 0) so l1 overhangs l4/l5, while l3/l6 stay aligned at x=666!
  const staggered = resizeTreePair(base, "r2", 0, 120).tree;
  const before = leafRectMap(staggered);

  // Drag horizontal seam r1 under l1/l4 (x = 0.15): must couple {l1, l2, l4, l5} and leave {l3, l6} free!
  const plan = findLocalResizePlan(staggered, "r1", 0, 0.15);
  assert.equal(plan.ok, true);
  assert.equal(plan.needsRefactor, true);
  assert.deepEqual(plan.coupledLeafIds.sort(), ["l1", "l2", "l4", "l5"]);
  assertRectsClose(before, leafRectMap(plan.refactoredTree));

  const res = resizeLocalSeam(staggered, "r1", 0, 0.15, 150);
  assert.equal(res.ok, true);
  const after = leafRectMap(res.tree);
  assert.ok(after.get("l1").h > before.get("l1").h + 120);
  assert.ok(after.get("l2").h > before.get("l2").h + 120);
  // Right column l3/l6 stays untouched at 50/50!
  assert.ok(Math.abs(after.get("l3").h - before.get("l3").h) <= 2.5);
  assert.ok(Math.abs(after.get("l6").h - before.get("l6").h) <= 2.5);
});

test("findLocalResizePlan: symmetric vertical drag couples staggered column seam and Shift+drag spans full chain", () => {
  const slots = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const base = buildSplitTreeFromSlots(slots, { density: "3x2" });
  // Pivot and resize column 1 (l1/l4) vertically by +180
  const col1Moved = resizeLocalSeam(base, "r1", 0, 0.15, 180).tree;
  const splitters = computeTreeRects(col1Moved, 0, 0, 1000, 1000).splitters;
  // Find vertical seam between column 1 and column 2 (x ~ 333)
  const vSeam = splitters.find((s) => s.dir === "row" && Math.abs(s.x - 333) < 10);
  assert.ok(vSeam, "expected vertical seam at x~333");
  // Dragging that vertical seam at y=0.2 must couple both rows (l1, l4, l2, l5) because l1/l4 != l2/l5!
  const vPlan = findLocalResizePlan(col1Moved, vSeam.runId, vSeam.index, 0.2);
  assert.equal(vPlan.ok, true);
  assert.deepEqual(vPlan.coupledLeafIds.sort(), ["l1", "l2", "l4", "l5"]);

  // On aligned column-pivoted 3x2, Shift+drag (fullChain: true) on a horizontal seam couples all 3 columns
  const colPivoted = findLocalResizePlan(base, "r1", 0, 0.15).refactoredTree;
  const hSeam = computeTreeRects(colPivoted, 0, 0, 1000, 1000).splitters.find((s) => s.dir === "column" && s.x < 10);
  assert.ok(hSeam);
  const fullPlan = findLocalResizePlan(colPivoted, hSeam.runId, hSeam.index, 0.5, { fullChain: true });
  assert.equal(fullPlan.ok, true);
  assert.equal(fullPlan.coupledLeafIds.length, 6);
  assertRectsClose(leafRectMap(colPivoted), leafRectMap(fullPlan.refactoredTree));
});

test("findLocalResizePlan: 3x3 grid and 2x2|1x1 asymmetric template localize horizontal drags cleanly", () => {
  // 3x3 grid: drag between row 1 and row 2 in col 1 (l1 / l4) leaves l7 and cols 2 & 3 untouched
  const slots9 = Array.from({ length: 9 }, (_, i) => ({ key: `s${i + 1}`, spaceId: `s${i + 1}`, terminal: `s${i + 1}` }));
  const grid3x3 = buildSplitTreeFromSlots(slots9, { density: "3x3" });
  const before9 = leafRectMap(grid3x3);
  const res9 = resizeLocalSeam(grid3x3, "r1", 0, 0.15, 100);
  assert.equal(res9.ok, true);
  const after9 = leafRectMap(res9.tree);
  assert.ok(after9.get("l1").h > before9.get("l1").h + 70);
  assert.ok(after9.get("l4").h < before9.get("l4").h - 70);
  for (const id of ["l7", "l2", "l5", "l8", "l3", "l6", "l9"]) {
    assert.ok(Math.abs(after9.get(id).h - before9.get(id).h) <= 3.5, `3x3 ${id}.h drifted`);
  }

  // 2x2 | 1x1 template: drag horizontal seam between l1 and l3 leaves l2, l4, and l5 untouched
  const tpl = buildTemplateWall("2x2-right", slots9.slice(0, 5));
  const beforeTpl = leafRectMap(tpl.splitTree);
  const hTpl = computeTreeRects(tpl.splitTree, 0, 0, 1000, 1000).splitters.find((s) => s.dir === "column");
  assert.ok(hTpl);
  const resTpl = resizeLocalSeam(tpl.splitTree, hTpl.runId, hTpl.index, 0.2, 140);
  assert.equal(resTpl.ok, true);
  const afterTpl = leafRectMap(resTpl.tree);
  assert.ok(afterTpl.get("l1").h > beforeTpl.get("l1").h + 120);
  assert.ok(Math.abs(afterTpl.get("l2").h - beforeTpl.get("l2").h) <= 2.5);
  assert.ok(Math.abs(afterTpl.get("l5").w - beforeTpl.get("l5").w) <= 2.5);
});

test("hitTestDockDrop & moveLeafToOuterEdge support canvas edges, tile splits, swap, and off-canvas cancel", () => {
  const slots = ["s1", "s2", "s3", "s4"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const tree = buildSplitTreeFromSlots(slots, { density: "2x2" });
  const bounds = { x: 0, y: 36, w: 1200, h: 800 };

  // Off-canvas cancels (returns null)
  assert.equal(hitTestDockDrop(tree, -10, 400, bounds), null);
  assert.equal(hitTestDockDrop(tree, 600, 10, bounds), null);
  assert.equal(hitTestDockDrop(tree, 1250, 400, bounds), null);

  // Outer canvas edges
  const cLeft = hitTestDockDrop(tree, 8, 400, bounds, { allowSwap: false });
  assert.equal(cLeft.kind, "canvas");
  assert.equal(cLeft.side, "left");
  assert.equal(cLeft.zone, "canvas-left");
  assert.equal(cLeft.previewRect.h, 800);

  const cBottom = hitTestDockDrop(tree, 600, 828, bounds, { allowSwap: false });
  assert.equal(cBottom.kind, "canvas");
  assert.equal(cBottom.side, "bottom");
  assert.equal(cBottom.previewRect.w, 1200);

  // Single-tile split (New Space: allowSwap false -> center still picks nearest edge, never dead)
  const tileSplit = hitTestDockDrop(tree, 220, 200, bounds, { allowSwap: false });
  assert.equal(tileSplit.kind, "tile");
  assert.equal(tileSplit.leafId, "l1");
  assert.ok(["left", "right", "top", "bottom"].includes(tileSplit.side));

  // Existing tile drag: center swaps, self returns zone "self"
  const tileSwap = hitTestDockDrop(tree, 900, 236, bounds, { fromLeafId: "l1", allowSwap: true });
  assert.equal(tileSwap.kind, "tile");
  assert.equal(tileSwap.leafId, "l2");
  assert.equal(tileSwap.zone, "swap");

  const selfHit = hitTestDockDrop(tree, 300, 236, bounds, { fromLeafId: "l1", allowSwap: true });
  assert.equal(selfHit.zone, "self");

  // moveLeafToOuterEdge moves l1 onto the outer right edge of the full canvas
  const moved = moveLeafToOuterEdge(tree, "l1", "right");
  assert.equal(moved.ok, true);
  assert.equal(listTreeLeaves(moved.tree).length, 4);
  const rMap = leafRectMap(moved.tree);
  assert.ok(rMap.get("l1").x > 600);
  assert.ok(rMap.get("l1").h > 995);
});

test("computeTreeRects(gap), hitTestDockDrop(ok/rect agreement), and resolveSeamDrag match Conrad UI contract", () => {
  const slots6 = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const grid3x2 = buildSplitTreeFromSlots(slots6, { density: "3x2" });
  const bounds = { x: 4, y: 40, w: 1200, h: 800 };
  const gap = 18;

  // computeTreeRects with gap=18 accounts for fixed seam pixels cleanly (no overlap, exact span)
  const { leaves, splitters } = computeTreeRects(grid3x2, bounds.x, bounds.y, bounds.w, bounds.h, gap);
  const row0 = leaves.filter((l) => ["l1", "l2", "l3"].includes(l.id));
  const row0WidthSum = row0.reduce((s, l) => s + l.w, 0) + 2 * gap;
  assert.ok(Math.abs(row0WidthSum - bounds.w) <= 1.5, `row0WidthSum ${row0WidthSum} vs ${bounds.w}`);
  const hSeam = splitters.find((s) => s.runId === "r1" && s.index === 0);
  assert.equal(hSeam.h, gap);
  assert.equal(hSeam.w, bounds.w);

  // resolveSeamDrag on middle column of 3x2 horizontal seam returns exact pixel segment + refactored tree
  const midPlan = resolveSeamDrag(grid3x2, "r1", 0, { px: 604, py: hSeam.y + 9, bounds, gap });
  assert.equal(midPlan.ok, true);
  assert.equal(midPlan.needsRefactor, true);
  assert.notEqual(midPlan.tree, grid3x2);
  assert.equal(midPlan.segments.length, 1);
  assert.ok(midPlan.segments[0].w > 350 && midPlan.segments[0].w < 420);
  assert.equal(midPlan.segments[0].h, gap);

  // When no refactor is needed (already single column seam), resolveSeamDrag returns the SAME tree object
  const noopPlan = resolveSeamDrag(midPlan.tree, midPlan.runId, midPlan.index, {
    px: midPlan.segments[0].x + midPlan.segments[0].w / 2,
    py: midPlan.segments[0].y + 9,
    bounds,
    gap,
  });
  assert.equal(noopPlan.ok, true);
  assert.equal(noopPlan.needsRefactor, false);
  assert.equal(noopPlan.tree, midPlan.tree);

  // hitTestDockDrop pre-validates depth guard on 2x2|1x1 top/bottom canvas edge!
  const tpl = buildTemplateWall("2x2-right", slots6.slice(0, 5));
  const blockedTop = hitTestDockDrop(tpl.splitTree, 600, bounds.y + 5, bounds, { gap });
  assert.equal(blockedTop.zone, "canvas-top");
  assert.equal(blockedTop.leafId, "");
  assert.equal(blockedTop.ok, false);
  assert.equal(blockedTop.reason, "depth");
  assert.ok(blockedTop.rect && blockedTop.rect.w > 0);

  // hitTestDockDrop landing rect agrees pixel-for-pixel with actual insertLeafAtOuterEdge result (equal share!)
  const okRight = hitTestDockDrop(grid3x2, bounds.x + bounds.w - 6, bounds.y + 300, bounds, { gap });
  assert.equal(okRight.zone, "canvas-right");
  assert.equal(okRight.ok, true);
  assert.equal(okRight.reason, "");
  const actual = insertLeafAtOuterEdge(grid3x2, "right", "new:1");
  assert.equal(actual.ok, true);
  const actualLeaf = computeTreeRects(actual.tree, bounds.x, bounds.y, bounds.w, bounds.h, gap).leaves.find((l) => l.slotKey === "new:1");
  assert.ok(Math.abs(okRight.rect.x - actualLeaf.x) <= 0.5);
  assert.ok(Math.abs(okRight.rect.w - actualLeaf.w) <= 0.5);
  // Equal share across 3+1=4 columns (~25% of usable width, not 35%)
  assert.ok(actualLeaf.w < bounds.w * 0.27 && actualLeaf.w > bounds.w * 0.22);
});

test("property stress test: 150 random split/drag/dock operations preserve invariants with zero visual jump", () => {
  let seed = 0x5eed1234;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const bounds = { x: 4, y: 40, w: 1440, h: 860 };
  const gap = 18;

  const initialSlots = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  let tree = buildSplitTreeFromSlots(initialSlots, { density: "3x2" });
  let nextSlotSeq = 7;

  for (let step = 0; step < 150; step++) {
    const beforeLeaves = leafRectMap(tree);
    const { splitters } = computeTreeRects(tree, bounds.x, bounds.y, bounds.w, bounds.h, gap);
    const op = rand();

    if (splitters.length && op < 0.65) {
      // Pick a random splitter & random point along its cross axis and run resolveSeamDrag
      const s = pick(splitters);
      const px = s.dir === "row" ? s.x + s.w / 2 : s.x + rand() * s.w;
      const py = s.dir === "row" ? s.y + rand() * s.h : s.y + s.h / 2;
      const chain = rand() < 0.2;
      const plan = resolveSeamDrag(tree, s.runId, s.index, { px, py, bounds, gap, chain });
      assert.equal(plan.ok, true, `step ${step}: resolveSeamDrag failed`);
      assert.ok(splitTreeDepth(plan.tree) <= MAX_SPLIT_DEPTH);
      assert.ok(plan.segments.length >= 1);
      // Zero-jump invariant before any resize delta
      assertRectsClose(beforeLeaves, leafRectMap(plan.tree), 3.0);

      // Apply a random resize delta on the resolved boundary
      const delta = Math.round((rand() - 0.5) * 260);
      const resized = resizeTreePair(plan.tree, plan.runId, plan.index, delta, 0.14);
      if (resized.ok) {
        tree = resized.tree;
        assert.ok(splitTreeDepth(tree) <= MAX_SPLIT_DEPTH);
        assert.equal(listTreeLeaves(tree).length, beforeLeaves.size);
      }
    } else if (op < 0.85) {
      // Random dock-drop hit-test and execution (existing tile move or new space insert)
      const leaves = listTreeLeaves(tree);
      const isMove = leaves.length >= 2 && rand() < 0.65;
      const fromLeafId = isMove ? pick(leaves).id : null;
      const px = bounds.x + rand() * bounds.w;
      const py = bounds.y + rand() * bounds.h;
      const hit = hitTestDockDrop(tree, px, py, bounds, { fromLeafId, gap });
      assert.ok(hit !== null, `step ${step}: inside bounds must not be null`);
      if (hit.ok && hit.zone !== "swap") {
        let nextRes;
        if (fromLeafId) {
          nextRes = hit.kind === "canvas" ? moveLeafToOuterEdge(tree, fromLeafId, hit.side) : moveLeafInTree(tree, fromLeafId, hit.leafId, hit.side);
        } else {
          const sk = `s${nextSlotSeq++}`;
          nextRes = hit.kind === "canvas" ? insertLeafAtOuterEdge(tree, hit.side, sk) : insertLeafInTree(tree, hit.leafId, hit.side, sk);
        }
        assert.equal(nextRes.ok, true, `step ${step}: hitTestDockDrop said ok=true (${hit.zone}) but execution failed (${nextRes.reason})`);
        // Preview rect must agree pixel-for-pixel with actual landing rect!
        const landedId = fromLeafId ? fromLeafId : nextRes.leafId;
        const landed = computeTreeRects(nextRes.tree, bounds.x, bounds.y, bounds.w, bounds.h, gap).leaves.find((l) => l.id === landedId);
        assert.ok(landed, `step ${step}: landed leaf missing`);
        assert.ok(Math.abs(hit.rect.x - landed.x) <= 1.0, `step ${step}: rect.x mismatch ${hit.rect.x} vs ${landed.x}`);
        assert.ok(Math.abs(hit.rect.y - landed.y) <= 1.0, `step ${step}: rect.y mismatch ${hit.rect.y} vs ${landed.y}`);
        assert.ok(Math.abs(hit.rect.w - landed.w) <= 1.0, `step ${step}: rect.w mismatch ${hit.rect.w} vs ${landed.w}`);
        assert.ok(Math.abs(hit.rect.h - landed.h) <= 1.0, `step ${step}: rect.h mismatch ${hit.rect.h} vs ${landed.h}`);
        tree = nextRes.tree;
      }
    } else if (listTreeLeaves(tree).length > 3) {
      // Remove a random leaf to keep tree sizes varied
      const victim = pick(listTreeLeaves(tree));
      const rem = removeLeafInTree(tree, victim.id);
      if (rem.ok) tree = rem.tree;
    }

    // Global area conservation in unit square [0..1000]x[0..1000]
    const finalLeaves = computeTreeRects(tree, 0, 0, 1000, 1000, 0).leaves;
    const areaSum = finalLeaves.reduce((acc, l) => acc + l.w * l.h, 0);
    assert.ok(Math.abs(areaSum - 1000000) <= 50, `step ${step}: area conservation violated (${areaSum})`);
  }
});

test("snapBorderDrag snaps magnetically to parallel borders in adjacent columns/rows and respects Alt bypass", () => {
  const slots6 = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const base = buildSplitTreeFromSlots(slots6, { density: "3x2" });
  // Move column 1 horizontal border (l1/l4) down by +120 while column 2 (l2/l5) stays at 500
  const moved = resizeLocalSeam(base, "r1", 0, 0.15, 120).tree;
  const bounds = { x: 0, y: 0, w: 1200, h: 800 };
  const gap = 8;
  const { splitters } = computeTreeRects(moved, bounds.x, bounds.y, bounds.w, bounds.h, gap);
  const col1H = splitters.find((s) => s.dir === "column" && s.x < 10);
  const col2H = splitters.find((s) => s.dir === "column" && s.x > 300 && s.x < 600);
  assert.ok(col1H && col2H);
  const col2CenterY = col2H.y + col2H.h / 2;

  // Dragging col1H within 9px of col2CenterY magnetically snaps onto col2CenterY and emits alignment guide
  const snapped = snapBorderDrag(moved, col1H.runId, col1H.index, col2CenterY + 9, { bounds, gap, snapPx: 14 });
  assert.equal(snapped.snapped, true);
  assert.ok(Math.abs(snapped.coordPx - col2CenterY) <= 0.5);
  assert.equal(snapped.guideSegments.length, 1);
  assert.ok(snapped.guideSegments[0].w > 700, "guide should span aligned columns");

  // Farther than snapPx -> no snap
  const free = snapBorderDrag(moved, col1H.runId, col1H.index, col2CenterY + 40, { bounds, gap, snapPx: 14 });
  assert.equal(free.snapped, false);
  assert.equal(free.guideSegments.length, 0);

  // Alt bypass disables snap even when right on target
  const bypassed = snapBorderDrag(moved, col1H.runId, col1H.index, col2CenterY + 2, { bounds, gap, snapPx: 14, bypass: true });
  assert.equal(bypassed.snapped, false);
});

test("findBorderIntersections, hitTestCornerHandle, and resolveCornerDrag handle 4-way crosses and T-junctions", () => {
  const slots6 = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const grid3x2 = buildSplitTreeFromSlots(slots6, { density: "3x2" });
  const bounds = { x: 0, y: 0, w: 1200, h: 800 };
  const gap = 8;

  // 3x2 grid has exactly 2 four-way crosses along the middle horizontal seam
  const corners = findBorderIntersections(grid3x2, bounds, { gap });
  assert.equal(corners.length, 2);
  for (const c of corners) {
    assert.equal(c.kind, "cross");
    assert.equal(c.vSeams.length, 2); // top-row vertical + bottom-row vertical
    assert.equal(c.hSeams.length, 1); // horizontal row boundary
  }

  // Hit-testing near the first cross resolves both vertical handles + horizontal handle cleanly
  const hit = hitTestCornerHandle(grid3x2, corners[0].x + 5, corners[0].y - 4, bounds, { gap, radiusPx: 14 });
  assert.ok(hit);
  const resolved = resolveCornerDrag(grid3x2, hit, { bounds, gap });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.vHandles.length, 2);
  assert.equal(resolved.hHandles.length, 1);
  assert.equal(resolved.segments.length, 3);

  // Asymmetric 2x2|1x1 template has 1 four-way cross + 1 T-junction where 2x2's horizontal seam meets E's vertical seam
  const tpl = buildTemplateWall("2x2-right", slots6.slice(0, 5));
  const tplCorners = findBorderIntersections(tpl.splitTree, bounds, { gap });
  assert.equal(tplCorners.length, 2);
  assert.ok(tplCorners.some((c) => c.kind === "cross"));
  const tJunc = tplCorners.find((c) => c.kind === "t-junction");
  assert.ok(tJunc);
  const tRes = resolveCornerDrag(tpl.splitTree, tJunc, { bounds, gap });
  assert.equal(tRes.ok, true);
  assert.equal(tRes.vHandles.length, 1);
  assert.equal(tRes.hHandles.length, 1);
});

test("QA regressions: NaN coords rejected cleanly and 2x2|1x1 gap=18 refactor stays sub-pixel zero-jump", () => {
  const slots5 = ["s1", "s2", "s3", "s4", "s5"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const tpl = buildTemplateWall("2x2-right", slots5);
  const bounds = { x: 4, y: 40, w: 1200, h: 800 };
  const gap = 18;

  // NaN / Infinity inputs never bypass bounds checks
  assert.equal(hitTestDockDrop(tpl.splitTree, Number.NaN, 100, bounds, { gap }), null);
  assert.equal(hitTestDockDrop(tpl.splitTree, 100, Number.POSITIVE_INFINITY, bounds, { gap }), null);
  assert.equal(hitTestCornerHandle(tpl.splitTree, Number.NaN, 100, bounds, { gap }), null);

  // 2x2|1x1 horizontal refactor at gap=18 preserves every tile's pixel rect within 1.5px (zero visible jump!)
  const before = new Map(computeTreeRects(tpl.splitTree, bounds.x, bounds.y, bounds.w, bounds.h, gap).leaves.map((l) => [l.id, l]));
  const hSeam = computeTreeRects(tpl.splitTree, bounds.x, bounds.y, bounds.w, bounds.h, gap).splitters.find((s) => s.dir === "column");
  const plan = resolveSeamDrag(tpl.splitTree, hSeam.runId, hSeam.index, {
    px: bounds.x + 120,
    py: hSeam.y + gap / 2,
    bounds,
    gap,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.needsRefactor, true);
  const after = new Map(computeTreeRects(plan.tree, bounds.x, bounds.y, bounds.w, bounds.h, gap).leaves.map((l) => [l.id, l]));
  for (const [id, b] of before) {
    const a = after.get(id);
    assert.ok(Math.abs(a.x - b.x) <= 1.5, `${id}.x drifted ${a.x} vs ${b.x}`);
    assert.ok(Math.abs(a.w - b.w) <= 1.5, `${id}.w drifted ${a.w} vs ${b.w}`);
    assert.ok(Math.abs(a.y - b.y) <= 1.5, `${id}.y drifted ${a.y} vs ${b.y}`);
    assert.ok(Math.abs(a.h - b.h) <= 1.5, `${id}.h drifted ${a.h} vs ${b.h}`);
  }

  // 2-decimal weight precision keeps 4096px 4K relayout drift < 0.1px, and snapBorderDrag honors ignore list
  const bounds4k = { x: 0, y: 0, w: 4096, h: 2160 };
  const slots6 = ["s1", "s2", "s3", "s4", "s5", "s6"].map((k) => ({ key: k, spaceId: k, terminal: k }));
  const grid3x2 = buildSplitTreeFromSlots(slots6, { density: "3x2" });
  const c0 = findBorderIntersections(grid3x2, bounds4k, { gap: 8 })[0];
  assert.equal(c0.vSeams.length, 2);
  const [vTop, vBot] = c0.vSeams;
  // Without ignore, vTop snaps to vBot's old position; with ignore=[vBot], it does NOT self-snap!
  const selfSnap = snapBorderDrag(grid3x2, vTop.runId, vTop.index, c0.x + 3, { bounds: bounds4k, gap: 8, snapPx: 14 });
  assert.equal(selfSnap.snapped, true);
  const noSelfSnap = snapBorderDrag(grid3x2, vTop.runId, vTop.index, c0.x + 3, {
    bounds: bounds4k,
    gap: 8,
    snapPx: 14,
    ignore: [vBot],
  });
  assert.equal(noSelfSnap.snapped, false);

  // Garrett #3671 catches: snapPx=NaN never snaps; snap respects minRatio clamp; nested corner runSpanPx accounts for ancestor gaps
  const nanSnap = snapBorderDrag(grid3x2, vTop.runId, vTop.index, c0.x + 3, { bounds: bounds4k, gap: 8, snapPx: Number.NaN });
  assert.equal(nanSnap.snapped, false);

  // Nested 2x2|1x1 at gap=18: left column's inner row usable width must subtract both outer and inner 18px gaps
  const tplCross = findBorderIntersections(tpl.splitTree, bounds, { gap: 18 }).find((c) => c.kind === "cross");
  assert.ok(tplCross);
  const tplCornerRes = resolveCornerDrag(tpl.splitTree, tplCross, { bounds, gap: 18 });
  assert.equal(tplCornerRes.ok, true);
  const expectedLeftUsableW = (bounds.w - 18) * 0.66 - 18;
  assert.ok(Math.abs(tplCornerRes.vHandles[0].runSpanPx - expectedLeftUsableW) <= 1.0);
});

test("Tile views: bad entries never reach the layout, and a view survives upkeep until a terminal is asked for", () => {
  assert.deepEqual(normalizeTileViews(undefined), []);
  assert.deepEqual(normalizeTileViews({ id: "x" }), []);
  const views = normalizeTileViews([
    { id: "board", label: "Board", mod: "my-board" },
    { id: "board", label: "Twice", mod: "other" },
    { id: "self", label: "Self", mod: "space-wall" },
    { id: "path", label: "Path", mod: "../evil" },
    { id: "", mod: "x" },
    null,
    { id: "plain", mod: "plain-mod" },
  ]);
  assert.deepEqual(views, [
    { id: "board", label: "Board", mod: "my-board" },
    { id: "plain", label: "plain", mod: "plain-mod" },
  ]);

  const spacesList = [
    { id: "a", name: "alpha", machine: null, tabs: [{ id: "ta" }, { id: "tb" }] },
    { id: "b", name: "beta", machine: null, tabs: [{ id: "tc" }] },
  ];
  const paneList = [
    { pane: "p1", tab: "ta", terminal: "t1" },
    { pane: "p2", tab: "tb", terminal: "t2" },
    { pane: "p3", tab: "tc", terminal: "t3" },
  ];
  const base = buildSpaceSlots(spacesList, paneList, [], { filter: "all", mergeByName: true });
  const idx = base.findIndex((s) => s.spaceId === "a");
  const on = setSlotView(base, idx, "board");
  assert.equal(slotViewOf(on[idx], views).mod, "my-board");
  assert.equal(slotViewOf(base[idx], views), null);
  // Upkeep keeps it, for every kind of tile
  const kept = reconcileSlots(on, spacesList, paneList, [], { mergeByName: true });
  assert.equal(kept.find((s) => s.spaceId === "a").view, "board");
  for (const extra of [{ perTerminal: true, key: "term:t1" }, { isolated: true, key: "space:a" }]) {
    const one = [{ spaceId: "a", spaceIds: ["a"], name: "alpha", terminal: "t1", view: "board", ...extra }];
    assert.equal(reconcileSlots(one, spacesList, paneList, [], { mergeByName: true })[0].view, "board");
  }
  const byTerm = reconcileSlots([{ spaceId: "a", terminal: "t1", view: "board" }], spacesList, paneList, [], { perTerminal: true });
  assert.equal(byTerm[0].view, "board");
  assert.equal("view" in reconcileSlots(base, spacesList, paneList, [], { mergeByName: true })[0], false);
  // Asking for a terminal shows it, even the one already behind the view
  assert.equal("view" in switchCardTerminal(on, idx, on[idx].terminal)[idx], false);
  assert.equal("view" in switchCardTerminal(on, idx, "t2")[idx], false);
  const visit = buildVisitState({ slots: on, splitTree: null }, { ...base[idx] });
  assert.equal("view" in visit.slots[idx], false);
  assert.equal(visit.visitReturnTo.slots[idx].view, "board");
  // Nobody publishes it any more: terminal. Empty tiles never hold one.
  assert.equal(slotViewOf(on[idx], []), null);
  assert.equal(setSlotView([{ key: "empty:1", empty: true }], 0, "board")[0].view, undefined);
  assert.equal(setSlotView(on, idx, "board"), on);
});

test("Answer Lap: longest wait first, no repeats, newcomers join, and it ends", () => {
  const now = 1_000_000;
  const ag = [
    { address: "t1", status: "done", since: now - 90_000, turn: 3 },
    { address: "t2", status: "blocked", since: now - 10_000 },
    { address: "t3", status: "blocked", since: now - 60_000 },
    { address: "t4", status: "working", since: now - 99_000 },
    { address: "t5", status: "blocked", since: null },
    { address: "t6", status: "done", since: now - 95_000, turn: 1 },
  ];
  const opts = { nowMs: now, triageMap: { t6: { settled: true, settledTurn: 1 } } };
  const q = attentionQueue(ag, opts);
  assert.deepEqual(q.map((r) => r.address), ["t3", "t2", "t5", "t1"]); // t6 is settled, t4 is busy
  const live = new Set(ag.map((a) => a.address));
  let lap = { kind: "attention", seen: [] };
  let s = stepLap(lap, q, live);
  assert.equal(s.target, "t3");
  assert.equal(s.left, 3);
  assert.equal(lapLeft(s.lap, q, live), 3);
  // t3 got its answer, t2's terminal closed, and t4 just got stuck
  const later = attentionQueue(ag.map((a) => (a.address === "t3" ? { ...a, status: "working" } : a.address === "t4" ? { ...a, status: "blocked" } : a)), opts);
  live.delete("t2");
  s = stepLap(s.lap, later, live);
  assert.equal(s.target, "t4");
  s = stepLap(s.lap, later, live);
  s = stepLap(s.lap, later, live);
  assert.equal(s.target, "t1");
  assert.equal(lapLeft(s.lap, later, live), 0);
  assert.deepEqual(stepLap(s.lap, later, live), { lap: null, target: null, left: 0 });
  // A blocked-only lap walks blocked agents and stops cleanly instead of spilling into finished ones
  const bq = [
    { address: "t3", blocked: true, since: 100 },
    { address: "t1", blocked: false, since: 200 },
    { address: "t5", blocked: false, since: 300 },
  ];
  s = stepLap({ kind: "blocked", seen: [] }, bq, live);
  assert.equal(s.target, "t3");
  assert.equal(s.left, 0);
  assert.deepEqual(stepLap(s.lap, bq, live), { lap: null, target: null, left: 0 });
  // A lap over answers keeps to its own list, whoever else needs something
  s = stepLap({ kind: "answers", only: ["t1", "gone", "t4"], seen: [] }, later, live);
  assert.equal(s.target, "t1");
  assert.equal(stepLap(s.lap, later, live).target, "t4");
  assert.equal(stepLap(null, [], live).lap, null);
});

test("reconcileSplitTree falls back to shallower tiles or outer edge when last tile is at max depth", () => {
  // column[a, row[c, column[b, d]]] has d at depth 3; adding a 5th slot must never silently drop it
  const deepTree = {
    kind: "run",
    id: "r0",
    dir: "column",
    weight: 1,
    children: [
      { kind: "leaf", id: "l-a", slotKey: "sA", weight: 1 },
      {
        kind: "run",
        id: "r1",
        dir: "row",
        weight: 1,
        children: [
          { kind: "leaf", id: "l-c", slotKey: "sC", weight: 1 },
          {
            kind: "run",
            id: "r2",
            dir: "column",
            weight: 1,
            children: [
              { kind: "leaf", id: "l-b", slotKey: "sB", weight: 1 },
              { kind: "leaf", id: "l-d", slotKey: "sD", weight: 1 },
            ],
          },
        ],
      },
    ],
  };
  const slots = [
    { spaceId: "sA", terminal: "tA" },
    { spaceId: "sC", terminal: "tC" },
    { spaceId: "sB", terminal: "tB" },
    { spaceId: "sD", terminal: "tD" },
    { spaceId: "sE", terminal: "tE" },
  ];
  const runDepth = (n) => (n?.kind === "run" ? 1 + Math.max(0, ...(n.children || []).map(runDepth)) : 0);
  const next = reconcileSplitTree(deepTree, slots);
  const keys = listTreeLeaves(next).map((l) => l.slotKey);
  assert.equal(keys.length, 5);
  assert.ok(keys.includes("sE"), "5th slot must appear as a visible leaf");
  assert.ok(runDepth(next) <= 3, "reconciled tree must stay within MAX_SPLIT_DEPTH");
});

test("reconcileSlots never duplicates a terminal kept as its own perTerminal tile", () => {
  const sp = [
    { id: "sp-a", name: "a" },
    { id: "sp-e", name: "e" },
  ];
  // e's first tab (t-e1) closed, leaving only t-e2 which is already kept in its own perTerminal tile
  const ps = [
    { pane: "p-a", terminal: "t-a", space: "sp-a" },
    { pane: "p-e2", terminal: "t-e2", space: "sp-e" },
  ];
  const ag = [
    { address: "t-a", space: "sp-a", status: "idle" },
    { address: "t-e2", space: "sp-e", status: "idle" },
  ];
  const slots = [
    { spaceId: "sp-a", spaceIds: ["sp-a"], terminal: "t-a", name: "a" },
    { spaceId: "sp-e", spaceIds: ["sp-e"], terminal: "t-e1", name: "e" },
    { spaceId: "sp-e", spaceIds: ["sp-e"], terminal: "t-e2", name: "e", perTerminal: true },
  ];
  const next = reconcileSlots(slots, sp, ps, ag);
  const terms = next.map((s) => s.terminal);
  assert.deepEqual(terms, ["t-a", "t-e2"]);
  assert.equal(new Set(terms).size, terms.length);
});

test("Ask Many: only sends where it can, and only counts real answers", () => {
  const ag = [
    { address: "t1", status: "idle", since: 100 },
    { address: "t2", status: "blocked", since: 1 },
    { address: "t3", status: "working", since: 300 },
  ];
  const plan = planAsk(ag, ["t1", "t2", "t3", "gone"]);
  assert.deepEqual(plan.targets, ["t1", "t3"]);
  assert.deepEqual(plan.held.map((h) => h.address), ["t2"]);
  const many = Array.from({ length: 40 }, (_, i) => ({ address: `x${i}`, status: "idle" }));
  assert.equal(planAsk(many, many.map((a) => a.address)).targets.length, 40);
  assert.equal(planAsk(many, many.map((a) => a.address)).held.length, 0);
  assert.equal(planAsk(many, many.map((a) => a.address), { max: 16 }).targets.length, 16);
  assert.equal(planAsk(many, many.map((a) => a.address), { max: 16 }).held.length, 24);
  // 17 slow sends queued 4/machine need > 32.5 s; wait budget scales cleanly past 30 s
  const seventeenLocal = Array.from({ length: 17 }, (_, i) => ({ address: `t${i}` }));
  assert.equal(broadcastWaitMs(seventeenLocal), 40000);
  // 16 local + 16 remote run in parallel across two machines -> 4 batches -> 33 s
  const splitMachines = [
    ...Array.from({ length: 16 }, (_, i) => ({ address: `t${i}` })),
    ...Array.from({ length: 16 }, (_, i) => ({ address: `peer-a/t${i}` })),
  ];
  assert.equal(broadcastWaitMs(splitMachines), 33000);
  assert.equal(broadcastWaitMs([{ address: "t1" }]), 30000);

  const ask = {
    since: { t1: 100, t3: 200 },
    results: [
      { address: "t1", name: "Ann", ok: true },
      { address: "t3", name: "Cy", ok: true },
      { address: "t2", name: "Bo", ok: false, skipped: true, detail: "blocked" },
      { address: "t7", ok: true },
      { address: "t8", ok: false, status: "error" },
      { address: "t9", ok: false, status: "waiting" },
    ],
  };
  const stateOf = (list) => Object.fromEntries(askProgress(ask, list).rows.map((r) => [r.address, r.state]));
  assert.deepEqual(stateOf(ag), { t1: "sent", t3: "working", t2: "skipped", t7: "gone", t8: "failed", t9: "waiting" });
  const done = askProgress(ask, [{ address: "t1", status: "done", since: 900 }, { address: "t3", status: "blocked", since: 800 }]);
  assert.equal(done.answered, 1);
  assert.equal(done.blocked, 1);
  assert.equal(done.delivered, 3);
  assert.deepEqual(askProgress(null, ag).rows, []);
});

test("Hub: shown only while the helper is alive and offers the action", () => {
  const now = 5_000_000;
  const ready = { capabilities: ["broadcast"], updatedAt: now - 40_000 };
  assert.equal(hubOffers(ready, "broadcast", now), true);
  assert.equal(hubOffers(ready, "relay", now), false);
  assert.equal(hubOffers({ ...ready, updatedAt: now - 120_000 }, "broadcast", now), false); // left over from last week
  assert.equal(hubOffers({ capabilities: ["broadcast"] }, "broadcast", now), false);
  assert.equal(hubOffers(null, "broadcast", now), false);
});

test("Pass the Baton and goals: best text wins, goals stay short and are cleaned up", () => {
  assert.equal(batonText({ baton: { briefText: " ready \r\nnext " } }, "screen"), "ready \nnext");
  assert.equal(batonText({ baton: {} }, "screen"), "screen");
  const byKey = {
    a: { available: true, key: "C:\\x|codex||t20", fetchedAt: 5, lastSummary: "old" },
    b: { available: true, key: "C:\\y|claude||t20", fetchedAt: 9, lastSummary: "new" },
    c: { available: true, key: "C:\\y|claude||t120", fetchedAt: 99 },
  };
  assert.equal(outlineOf({ byKey }, "t20").lastSummary, "new");
  assert.equal(outlineOf({ byKey }, "t2"), null);
  assert.equal(outlineOf(null, "t20"), null);
  assert.equal(batonText({ lastSummary: "Fixed it.", editedFiles: ["a.js", { path: "b.js" }, null] }, "screen"), "Fixed it.\n\nFiles changed:\n- a.js\n- b.js");
  assert.equal(batonText(null, " tail const {space} = x "), "tail const {space} = x");
  assert.equal(batonText(null, "x".repeat(9000)).length, 6000);
  const g = setGoalIn({ old: "gone", t1: "keep" }, "t2", "  ship\n the   fix ", ["t1", "t2"]);
  assert.deepEqual(g, { t1: "keep", t2: "ship the fix" });
  assert.deepEqual(setGoalIn(g, "t1", "", ["t1", "t2"]), { t2: "ship the fix" });
  assert.equal(goalOf(setGoalIn({}, "t1", "y".repeat(300)), "t1").length, 120);
  assert.equal(goalOf(null, "t1"), "");
  assert.equal(goalOf({ t1: 5 }, "t1"), "");
});

test("Constellation: stars stay inside, apart, and put when neighbours come and go", () => {
  const mk = (sizes) => sizes.map((n, g) => ({ key: `s${g}`, name: `s${g}`, stars: Array.from({ length: n }, (_, i) => ({ address: `t${g}-${i + 1}` })) }));
  for (const [w, h] of [[1536, 760], [900, 500], [640, 900]]) {
    for (const sizes of [[1], [3, 1], [6, 5, 4, 3, 2, 1], [8, 6, 5, 3, 1, 1, 1, 1, 1, 1, 1, 1]]) {
      const out = layoutConstellation(mk(sizes), w, h);
      assert.equal(out.length, sizes.length);
      for (const c of out) {
        for (const s of c.stars) assert.ok(s.x > 0 && s.x < w && s.y > 0 && s.y < h, `${w}x${h} ${s.x},${s.y}`);
        for (let i = 0; i < c.stars.length; i++)
          for (let j = i + 1; j < c.stars.length; j++) assert.ok(Math.hypot(c.stars[i].x - c.stars[j].x, c.stars[i].y - c.stars[j].y) >= 10, `${w}x${h} ${sizes} too close`);
      }
    }
  }
  const a = layoutConstellation(mk([4, 3]), 1200, 700);
  const b = layoutConstellation(mk([5, 3]), 1200, 700);
  for (const s of a[0].stars) {
    const same = b[0].stars.find((q) => q.address === s.address);
    assert.deepEqual([same.x, same.y], [s.x, s.y]);
  }
  assert.deepEqual(layoutConstellation([], 100, 100), []);
  assert.deepEqual(layoutConstellation(mk([2]), 0, 100), []);
});

test("a Visit from outside the wall keeps every tile's size and swaps only the borrowed one", () => {
  const leaf = (id, slotKey, weight) => ({ kind: "leaf", id, slotKey, weight });
  const slots = ["a", "b", "c"].map((id) => ({ spaceId: id, name: id, terminal: `t-${id}` }));
  const splitTree = {
    kind: "run", id: "r0", dir: "row", weight: 1000,
    children: [leaf("l0", slotKeyOf(slots[0]), 600), { kind: "run", id: "r1", dir: "column", weight: 400, children: [leaf("l1", slotKeyOf(slots[1]), 300), leaf("l2", slotKeyOf(slots[2]), 700)] }],
  };
  const target = { spaceId: "z", name: "z", terminal: "t-z" };
  const visit = buildVisitState({ slots, splitTree, customTree: true }, target, { focusedSlotKey: slotKeyOf(slots[1]) });
  const leaves = listTreeLeaves(visit.splitTree);
  assert.deepEqual(leaves.map((l) => [l.id, l.slotKey, l.weight]), [["l0", slotKeyOf(slots[0]), 600], ["l1", slotKeyOf(target), 300], ["l2", slotKeyOf(slots[2]), 700]]);
  assert.deepEqual(visit.slots.map(slotKeyOf), leaves.map((l) => l.slotKey));
  assert.deepEqual(visit.visitReturnTo.splitTree, splitTree);
});

test("agents without labels are told apart, and a number stays with its agent", () => {
  const a = (address, tab_name, status = "idle") => ({ address, tab_name, status, space_name: "api" });
  const list = [a("t10", "2"), a("t2", "1"), a("t3", "Rook"), a("t4", "3")];
  const names = agentNames(list, new Map([["t4", { name: "Juno" }]]));
  assert.deepEqual(Object.fromEntries(names), { t2: "api #1", t10: "api #2", t3: "Rook", t4: "Juno" });
  assert.deepEqual(agentNames([...list].reverse().map((x) => ({ ...x, status: "blocked" })), new Map([["t4", { name: "Juno" }]])).get("t10"), "api #2");
  assert.equal(new Set(names.values()).size, list.length);
});

test("applyYoloArgs appends verified per-agent skip-permission flags idempotently", () => {
  const claude = { key: "claude", run: ["claude"] };
  const codex = { key: "codex", run: ["codex", "--no-daemon"] };
  const agy = { key: "antigravity", run: ["agy"] };
  const gemini = { key: "gemini", run: ["gemini"] };
  const pi = { key: "pi", run: ["pi"] };

  assert.deepEqual(applyYoloArgs(claude, false), ["claude"]);
  assert.deepEqual(applyYoloArgs(claude, true), ["claude", "--dangerously-skip-permissions"]);
  assert.deepEqual(applyYoloArgs(codex, true), ["codex", "--no-daemon", "--dangerously-bypass-approvals-and-sandbox"]);
  assert.deepEqual(applyYoloArgs(agy, true), ["agy", "--dangerously-skip-permissions"]);
  assert.deepEqual(applyYoloArgs(gemini, true), ["gemini", "--yolo"]);
  assert.deepEqual(applyYoloArgs(pi, true), ["pi"]);
  // Idempotent when flag already present
  assert.deepEqual(applyYoloArgs({ key: "claude", run: ["claude", "--dangerously-skip-permissions"] }, true), [
    "claude",
    "--dangerously-skip-permissions",
  ]);
  // Matches by binary basename even without key
  assert.deepEqual(yoloFlagsForAgent({ run: ["C:\\bin\\agy.exe"] }), ["--dangerously-skip-permissions"]);
});

test("sortLoungeAgents supports Space-grouped (merged/unmerged, unnamed last), A-Z natural, and Status modes", () => {
  const spaceById = new Map([
    ["s-api-local", { id: "s-api-local", name: "api", named: true, machine: null }],
    ["s-api-remote", { id: "s-api-remote", name: "api", named: true, machine: "buildbox" }],
    ["s-alpha", { id: "s-alpha", name: "alpha", named: true, machine: null }],
    ["s-unnamed", { id: "s-unnamed", name: "temp", named: false, machine: null }],
  ]);
  const list = [
    { address: "t10", space: "s-api-local", status: "idle" },
    { address: "t2", space: "s-api-remote", status: "blocked" },
    { address: "t3", space: "s-alpha", status: "working" },
    { address: "t4", space: "s-unnamed", status: "done" },
    { address: "t1", space: "s-api-local", status: "idle" },
  ];
  const names = new Map([
    ["t10", "api #10"],
    ["t2", "Atlas"],
    ["t3", "Nova"],
    ["t4", "Wanderer"],
    ["t1", "api #2"],
  ]);

  assert.equal(normalizeLoungeSort("weird"), "space");
  assert.equal(normalizeLoungeSort("az"), "az");

  // Space mode (merged): alpha -> api (api #2, api #10, Atlas in one group) -> unnamed last
  const bySpace = sortLoungeAgents(list, { sort: "space", spaceById, names, mergeByName: true });
  assert.deepEqual(bySpace.map((x) => x.agent.address), ["t3", "t1", "t10", "t2", "t4"]);
  assert.equal(bySpace[1].groupKey, bySpace[3].groupKey);
  assert.notEqual(bySpace[0].groupKey, bySpace[1].groupKey);

  // Space mode (unmerged): local api comes before buildbox api
  const unmerged = sortLoungeAgents(list, { sort: "space", spaceById, names, mergeByName: false });
  assert.deepEqual(unmerged.map((x) => x.agent.address), ["t3", "t1", "t10", "t2", "t4"]);
  assert.notEqual(unmerged[1].groupKey, unmerged[3].groupKey);

  // A-Z mode: pure alphabetical across all spaces with natural numeric sort
  const byAz = sortLoungeAgents(list, { sort: "az", spaceById, names });
  assert.deepEqual(byAz.map((x) => x.agent.address), ["t1", "t10", "t2", "t3", "t4"]);
  assert.equal(byAz[0].groupKey, "");

  // Status mode: rankOf wins first
  const rankOf = (a) => (a.status === "blocked" ? 0 : a.status === "done" ? 1 : a.status === "working" ? 2 : 3);
  const byStatus = sortLoungeAgents(list, { sort: "status", spaceById, names, rankOf });
  assert.deepEqual(byStatus.map((x) => x.agent.address), ["t2", "t4", "t3", "t1", "t10"]);

  // MRU / LRU modes: sort by recency (descending for MRU, ascending for LRU) with stable A-Z tie-break
  assert.equal(normalizeLoungeSort("mru"), "mru");
  assert.equal(normalizeLoungeSort("LRU"), "lru");
  const used = { t1: 5000, t2: 9000, t3: 5000, t4: 1000, t10: 0 };
  const lastUsedOf = (a) => used[a.address] ?? 0;
  const byMru = sortLoungeAgents(list, { sort: "mru", spaceById, names, lastUsedOf });
  assert.deepEqual(byMru.map((x) => x.agent.address), ["t2", "t1", "t3", "t4", "t10"]);
  assert.equal(byMru[0].groupKey, "");

  const byLru = sortLoungeAgents(list, { sort: "lru", spaceById, names, lastUsedOf });
  assert.deepEqual(byLru.map((x) => x.agent.address), ["t10", "t4", "t1", "t3", "t2"]);
  assert.equal(byLru[0].groupKey, "");

  // Fallback to agent.since when lastUsedOf is omitted
  const withSince = [
    { address: "t1", space: "s-api-local", since: 200 },
    { address: "t2", space: "s-api-remote", since: 800 },
    { address: "t3", space: "s-alpha", since: 400 },
  ];
  assert.deepEqual(
    sortLoungeAgents(withSince, { sort: "mru", spaceById, names }).map((x) => x.agent.address),
    ["t2", "t3", "t1"],
  );
  assert.deepEqual(
    sortLoungeAgents(withSince, { sort: "lru", spaceById, names }).map((x) => x.agent.address),
    ["t1", "t3", "t2"],
  );
});
