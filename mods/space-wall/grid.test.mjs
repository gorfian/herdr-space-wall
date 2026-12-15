import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SPLIT_DEPTH,
  WALL_TEMPLATES,
  applySpaceSwap,
  breedForColor,
  buildSpaceSlots,
  buildSplitTreeFromSlots,
  buildTemplateWall,
  catStateFor,
  clampFontSize,
  columnsFor,
  computeTreeRects,
  createWallSnapshot,
  cycleAttention,
  densityMaxTiles,
  describeTreeTopology,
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
  hitTestTileDrop,
  insertLeafAtOuterEdge,
  insertLeafAtSeam,
  insertLeafInTree,
  isDarkHex,
  labelTab,
  listTreeLeaves,
  machineColorHex,
  machineLabel,
  makeEmptySlot,
  maxJsonDepth,
  mergeSeamBranch,
  moveLeafInTree,
  moveSlot,
  normalizeDensity,
  pickOuterPlusHostSeams,
  pickSpaceTerminals,
  promoteToHero,
  reconcileSlots,
  reconcileSplitTree,
  removeLeafInTree,
  removeSlot,
  replaceLeafSlotKey,
  resizeTreePair,
  resolveSnapshotToLive,
  rowSizes,
  slotOwnsSpace,
  splitTreeDepth,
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
