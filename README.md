# Space Wall for Herdr

A Mission Control layout for Herdr that turns your window into a resizable grid of live terminals — one tile per space — with in-tile tab creation and management, cross-machine space merging, Focus hero mode, live agent callsigns and an optional pixel-art Cat Lounge. Click **Exit** (or press Ctrl+Shift+A) to return to your normal sidebar, tabs and font size with your selected terminal intact.

![Four demo spaces with live status, agent names and a Cat Lounge](preview.png)

The screenshot uses scripted demo terminals. Space Wall runs in Herdr's JavaScript runtime using local icons and Herdr's layout, tab, space, agent, terminal metadata and shared state APIs. It sends no network requests, runs no external commands on its own and needs no account. Terminal labels are visible to connected clients.

## Install

Tested with Herdr Desktop 0.1.21 and core 0.1.23. Start with a running app and one live terminal.

**With an agent (recommended)** — inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then add this layout: `https://github.com/gorfian/herdr-space-wall`

Your existing layouts stay untouched; `Ctrl+Shift+L` switches between `main` and `space-wall` anytime.

**By hand**

1. Download and extract the release archive (or clone this repo) to a temporary folder. Locate your Herdr app folder: `~/.config/herdr-app` on Linux/macOS or `%USERPROFILE%\.config\herdr-app` on Windows (or `HERDR_APP_HOME` if set).
2. Check the mod first: `herdr-app check mods/space-wall`.
3. Copy `mods/space-wall` (including `cats/` and `icons/`) to your app folder's `mods/space-wall`, and copy `layouts/space-wall.json` to `layouts/space-wall.json`.
4. Switch to the layout: `herdr-app do layout.switch --name space-wall`, then run `herdr-app status` and confirm zero errors.
5. Click the cat button at the left of the tab strip (or run **Space Wall: Toggle** from the command palette). Try **Focus**, then **Exit**.
6. Optional shortcut — merge [keys.json](keys.json) into your existing `keys.json`. It adds only `ctrl-shift-a` on `layout:space-wall`. Skip it if taken; editing `keys.json` means future Herdr default shortcut updates need manual merging.

On Windows PowerShell, pipe desktop commands through `| Out-Host` so they finish before the next step. If `herdr-app` is not on PATH, invoke it directly, e.g.:
```powershell
& "$env:LOCALAPPDATA\Programs\herdr-app\herdr-app.exe" check .\mods\space-wall 2>&1 | Out-Host
```

### Using Space Wall on your own personal layout

If you already customize your own layout instead of switching to `layouts/space-wall.json`, copy just `mods/space-wall` and replace the single `"id": "tabs"` block inside `work` with this row (saving as UTF-8 without a BOM):

```json
{
  "id": "wall-tabs",
  "type": "row",
  "size": { "px": 46 },
  "resizable": false,
  "window_drag": true,
  "children": [
    {
      "id": "wall-launcher",
      "type": "block",
      "size": { "px": 32 },
      "content": { "mod": "space-wall", "props": { "nav": true, "button": true } }
    },
    { "id": "tabs", "type": "block", "content": { "mod": "sheet-tabs" } }
  ]
}
```

Keep one `nav` listener in a persistent row (a 0 px block with only `nav: true` works for keyboard-only use), and adjust `layout:space-wall` in `keys.json` to match your layout's name.

## Let an agent introduce itself

Run this inside the agent's Herdr terminal, or add it to its startup instructions. Choose a short display name; the optional second label appears on hover.

```sh
hc label "$HC_TERMINAL_ID" "space-wall.name=Nova" "space-wall.info=Map controls"
```
```powershell
hc label $env:HC_TERMINAL_ID "space-wall.name=Nova" "space-wall.info=Map controls"
```

The wall updates live. Explicit custom tab names win on the pill, with the callsign available on hover and in the Cat Lounge. Existing Herdr tab names stay untouched. Labels belong to the terminal and can outlive an agent turn — clear them before handoff and use public display text only:

```sh
hc label "$HC_TERMINAL_ID" space-wall.name= space-wall.info=
```

Use `$env:HC_TERMINAL_ID` in PowerShell. From another terminal, substitute the exact address shown by `hc ls`. No messaging service is needed.

## Using the wall

- **Saved Wall Presets & Asymmetric Templates:** Click **Presets** in the toolbar (or run **Space Wall: Saved Presets & Templates**) to save your current custom split layout and proportions by name, see live proportional wireframe thumbnails of every saved snapshot, recall any snapshot in 1 click (re-binding open spaces gracefully and filling missing slots with empty placeholders so your exact geometry stays intact), or jump straight into built-in asymmetric templates (`2×2 | 1×1`, `1×1 | 2×2`, `Hero / 3`, `3 Columns`).
- **Direct tile-header drag-and-drop:** Grab any tile's 6-dot drag grip (or open header bar) and drop over any other tile — drop in the center to **swap** the two tiles in place, or near any of the 4 edges (**Left / Top / Bottom / Right**) to **re-dock** directly without opening `Arrange`.
- **Direct seam controls (split, resize, swap & merge in place):** Every gutter between tiles is a live `18 px` seam bar — drag anywhere on it to resize smoothly (3rd siblings stay still; 1 Undo step per drag), double-click to snap 50/50, or use the centered **`+`** (insert an empty tile right here), **`↔` / `↕`** (swap the two neighbors), and **`−`** (merge across the seam, preserving nested sub-splits) buttons. To expand the outer grid, click the rounded **`|+`** (append column on right) or **`‾/+`** (append row on bottom) pills tucked into the edge-reaching central seams (with slim fallback rails on 1-tile or single-row/column layouts).
- **Inline empty tiles (layout first, pick second):** Clicking any **`+`**, **`|+`**, or **`‾/+`** inserts a live placeholder tile immediately so you can drag seams or sub-split (`+ →` / `+ ↓`, e.g. `2×2` → `2×2|1×1` → `2×2|2×1`) before choosing what goes in it — pick an off-wall space, show another tab from an on-wall space side-by-side, spawn **`+ New space`**, or hit **`Cancel`** to restore the donor tile's exact size.
- **Visual Arrange canvas & Undo/Redo:** Click **Arrange** in the toolbar (or run **Space Wall: Arrange Tiles**) to dock/move tiles onto any edge of another tile, click **=** to equalize split sizes while keeping custom topology, and use **↩** / **↪** to undo or redo up to 30 layout changes.
- Click **+** at the end of a tile's tab strip (or run **Space Wall: New Tab in Focused Tile**) to open a new Terminal or installed agent in that tile's live working directory, with `1`–`9` shortcuts and per-machine pills on merged tiles. The tile switches to the new tab automatically.
- Manage tabs right inside each tile: double-click any tab pill to rename it, right-click for Herdr's native tab menu, or click **×** on the active tab pill to close it (the tile heals to the next live tab automatically). Use **+ New space** in the Space Picker to create and load a new space without leaving the wall.
- Click **needs you** or **done** to cycle through agents. Click a space name to change or swap the tile. **Agents** prioritizes spaces with agents and falls back to terminals when there are none; **All** also includes shell-only spaces.
- **Merge** unifies matching space names across peered machines into one tile with color-coded machine groups. The switch appears automatically when names overlap.
- Each tile header keeps clean vector controls: **★** promotes a Focus tile, **Maximize / Restore** expands a tile inside the wall, **Expand** jumps back to that pane in normal Herdr view, and **×** merges/closes the tile. **Cats** hides or shows the companions and Cat Lounge.
- Search **Space Wall** in the palette for commands including **Arrange Tiles**, **Split Right / Below**, **Undo / Redo**, current-space and all-agent views. Optional directional commands `space-wall.left`, `.down`, `.up` and `.right` navigate arbitrary custom split trees geometrically and delegate to pane navigation outside the wall (none are bound by default).

## Upgrade or remove

**Exit the wall first.** Confirm your normal layout and font are back, then switch to `main` with `herdr-app do layout.switch --name main` (or `Ctrl+Shift+L`). Keep backups outside the app folder.

- **Upgrade:** Back up `mods/space-wall` and `layouts/space-wall.json`, replace both with the checked versions, switch back to `space-wall`, and test toggling on and off.
- **Uninstall:** Remove your added `layout:space-wall` binding from `keys.json` if merged, remove `layouts/space-wall.json`, and once no layout references the mod, remove `mods/space-wall`. Check `herdr-app status`.
- If a broken layout ever prevents recovery, `Ctrl+Alt+Shift+Escape` sets aside the current layout and keys and returns to the default.

## Development and credits

Run `node --test mods/space-wall/grid.test.mjs` with Node 18+ and `herdr-app check mods/space-wall`. Node is only for tests.

Built with Paul (`gorfian`) by a multi-agent crew: **Gale** (design, Space Wall implementation, seam controls, saved presets, drag-and-drop docking, in-tile tabs, 12 vector UI icons and 24 original pixel-art cat sprites), **Oren** (deterministic release packaging, security/privacy review, isolated Linux QA and demo preview), **Garrett** (independent review and cross-platform Linux verification), and **Odin, Quincy, Colette & Olaf** (in-place seam UX, donor-weight restoration and edge-case design review).

The layout swap and grid math build on Víctor Falcón's [agent-wall](https://github.com/victor-falcon/herdr-mods). See the [MIT license](LICENSE).
