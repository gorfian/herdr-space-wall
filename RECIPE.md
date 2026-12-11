# Space Wall

One click turns a Herdr window into a grid of live terminals. Each card shows a space and its tabs. Pick an agent by name, give one task more room or cycle through work that needs attention. Exit restores the familiar window.

![Four example spaces with a blocked review and two agents sharing a card](preview.png)

## What you see

- A 36 px draggable toolbar replaces the sidebar and main tabs. It shows a cat, tile and attention counts, filters, density, split reset, font controls, optional Merge, Cats and Exit. Use theme colors, compact sans-serif labels and hover highlights.
- Cards sit 6 px apart with 10 px corners. Each has a 34 px header above a real terminal. Show a space-colored cat or initial, space picker, machine groups, 20 px tab pills with status, program icon, name, elapsed time and an inline close button on the active pill, an inline **+** new-tab button, then tile controls. Indicate focus with a 2 px accent border. Use the theme's blocked color for urgent cards.
- The optional 38 px Cat Lounge scrolls horizontally. Each agent gets a 24 px sprite, name, remote machine when relevant and elapsed time. Use a 16 × 16 pixel grid, six coats and four poses.

## How it behaves

- Start with one live terminal per space. Group duplicate names after trimming and folding case, local first. Use teal for local and stable contrasting colors for peers. Show Merge only for overlapping names. Clicking a tab changes its tile. Double-clicking a tab renames it, right-clicking opens Herdr's native tab menu and clicking **×** on the active tab closes it while healing the tile to the next live terminal. Clicking **+** (or running `space-wall.new_tab`) opens a popup listing Terminal plus installed agents (`1`–`9` shortcuts, machine pills on merged tiles), launches in the tile's live working directory and switches the tile to the new tab. Clicking the space name opens a picker to load, swap, create (**+ New space**) or reset spaces.
- Working agents get a spinner and laptop cat, blocked agents an exclamation and alert cat, done agents a solid dot and sparkle, idle agents a hollow dot and sleeping cat. Blocked takes priority over done, then working, then idle. Click an alert to cycle or a cat to jump directly.
- Allow each terminal to offer a short name and hover note. Keep explicitly named tabs. Hover shows the program or alias and extra context. Otherwise keep ordinary tab labels and number duplicates. Shorten long names on screen.
- Auto balances rows up to three columns. The 2×2 and 3×2 presets initially select up to four and six spaces. Focus starts with up to five, a wide left tile and a right stack at a 1.65 to 1 ratio. Drag dividers to resize. Equalize resets them. Let users reorder, promote, maximize, restore, hide or open a pane outside the wall.
- Start the wall font at 11 and allow 8 through 16. Clicking Exit or using the toggle again restores the previous layout and font. The optional shortcut is Ctrl+Shift+A on the personal layout.

## Built from

Use [the install snippet](README.md#install) to put a `space-wall` block with `nav` and `button` in the tab row of a personal layout. The manifest uses `place: none` and palette commands. `main.js` renders native GPUI views and consumes `nextCommand()`. `grid.js` holds pure layout, grouping, status and navigation helpers.

Read `layout()`, `spaces()`, `panes()`, `agents()`, `terminals()` and `focused()`. Match `space-wall.name` and `space-wall.info` by full terminal address. Ignore missing labels, limit name and note to 40 and 100 code points and suppress these labels when `names.hidden` is set. Never rename a real tab.

Save the original root children, type, options, font, padding, background and fallback pane with `setShared` under `space-wall.saved`. Retain preferences, pending tab/space creation handoffs, cached installed agents and measured size separately. Use `layout.set` to swap in a column of toolbar (`bar` + `nav`), resizable grid and optional `lounge`. Each card stacks a `card` header over a terminal block. Measure via `probe` blocks. Open `picker` as a 440 × 500 dialog, `newTab` as a 260 px popup (`knownAgents`, `tab.new`) and Herdr's native `menu` popup for tab actions, alongside `tab.rename`, `tab.close` and `space.new`. Use `setAgentOrder`, `pane.focus` and `pane.go` for navigation. On exit restore missing properties as absent, clear the saved wall and focus the selected pane if available.

Use local cat SVGs and the installed Herdr program icons, `icons/shell.svg`, `workspace-chrome` spinner and plus, `pane` close and `tabs` window icons. Run no external commands and make no network requests.

## Watch out

- Exit before switching layouts, editing the active layout or removing files. The wall temporarily replaces the personal layout. Keep its original options out of the grid because they refer to absent blocks.
- Keep host arguments within 16 levels of JSON nesting. Use flat props. Preserve alpha on theme colors. Allow time for the asset watcher to see new files.
- Space views reconcile by group on rebuild. Agent views must retain distinct terminal addresses even when two agents share a space. Headers show up to six pills or four per machine in merged groups. Extra entries are counted. Use the lounge for other agents.

## Done when

Run both checks in the README. In a personal clone, open two spaces and two agents in one space. Check a name, a custom tab, a label change and a clear. Test **+** new tab, double-click rename, right-click menu, active-tab **×** close with auto-heal and **+ New space** in the 440 px picker. Verify Focus, maximize, restore, drag, equalize and the Cats switch. In current-space agent view both terminals should survive redraws. With a peer, merge matching names and select each machine. Exit and compare layout and font with the starting state. Check `herdr-app status` for errors.
