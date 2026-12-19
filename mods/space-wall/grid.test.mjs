import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPANION_PACKS,
  MAX_SPLIT_DEPTH,
  WALL_TEMPLATES,
  applySpaceSwap,
  assignJumpHints,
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
  findLeafBySlotKey,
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
  hitTestTileDrop,
  insertLeafAtOuterEdge,
  insertLeafAtSeam,
  insertLeafInTree,
  isDarkHex,
  isPendingSpawnLive,
  labelTab,
  listTreeLeaves,
  machineColorHex,
  machineLabel,
  makeEmptySlot,
  makeSpawnedSpaceSlot,
  matchConstellation,
  maxJsonDepth,
  mergeSeamBranch,
  moveLeafInTree,
  moveSlot,
  nextAttentionTarget,
  normalizeDensity,
  normalizePack,
  packMeta,
  parseMayorCommand,
  parseWallCommand,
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
  resizeTreePair,
  resolveCompanionAvatar,
  resolveMachineVitals,
  resolveQuickJumpSelection,
  resolveSnapshotToLive,
  resolveSpaceSpecList,
  resolveTerminalTelemetry,
  rowSizes,
  sanitizeAvatarPath,
  selectStageFrame,
  slotOwnsSpace,
  splitTreeDepth,
  stepFocusHistory,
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

  const hints = assignJumpHints([{ key: "s1", spaceId: "s1", name: "ops", terminal: "t1" }], [{ id: "s1", name: "ops", machine: null }]);
  assert.equal(hints[0].key, "A");

  assert.equal(parseMayorCommand("2x2").handled, true);
  assert.equal(parseMayorCommand("2x2").actions[0].cmd, "set:2x2:");
  assert.equal(parseMayorCommand("compare Orion and Olaf").actions[0].kind, "compare");
  assert.equal(parseMayorCommand("visit Nova").actions[0].target, "Nova");
  assert.equal(parseMayorCommand("star box2 blocked").actions[0].kind, "constellation");
  assert.equal(parseMayorCommand("how many agents are stuck on builds right now?").handled, false);
});
