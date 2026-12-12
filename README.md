# Space Wall for Herdr

See live terminals from several spaces at once. Click a tab to switch agents inside a tile, drag a divider to make room, or choose **Focus** to keep one terminal large. **Exit** brings back your normal layout and font. The selected terminal follows you back when Herdr can find its pane.

![Four demo spaces with live status, agent names and a Cat Lounge](preview.png)

The screenshot uses scripted demo terminals. The mod runs in Herdr's JavaScript runtime using local icons and Herdr's layout, tab, space, agent, terminal metadata and shared state APIs. It sends no network requests, runs no shell commands on its own and needs no account. Labels are visible to connected clients.

## Install

Tested with Herdr Desktop 0.1.21 and core 0.1.23. Start with a running app and one live terminal. Download and extract the archive to a temporary folder. Keep this README beside [the recipe](RECIPE.md).

**With an agent** — point it at the extracted folder and ask it to follow this README after reviewing the local Herdr `AGENTS.md`, recipe and source. Ask it to leave existing layouts and bindings intact.

**By hand**

1. Locate the app folder, normally `~/.config/herdr-app` or `%USERPROFILE%\.config\herdr-app` on Windows. If you set `HERDR_APP_HOME`, use that path. Make a private backup of `keys.json` and any personal layout you plan to edit. If `mods/space-wall` already exists, check its origin and see **Upgrade or remove** below.
2. From the extracted folder run `herdr-app check mods/space-wall`. Copy just `mods/space-wall` including `cats/` to the app's `mods/space-wall`. Keep the folder name. Choose an unused layout name, here `my-wall`. Run `herdr-app do layout.clone --name main --as my-wall`. Herdr switches to your copy.
3. In `layouts/my-wall.json` find the block with `"id": "tabs"` inside the `work` column. On the stock 0.1.21 layout replace that **one block** with the row below. Leave the surrounding commas and the rest of the file in place. This keeps Herdr's tabs and adds a launcher that listens for commands even when the sidebar is folded.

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

4. Save as UTF-8 without a BOM. Wait a moment for the files to load. Run `herdr-app status` and check for errors. Click the cat at the left of the tab strip or choose **Space Wall: Toggle** in the palette. Try **Focus**, then **Exit**.
5. Optional shortcut — merge [keys.json](keys.json) into your existing keys, changing `layout:my-wall` to match your clone. It adds only Ctrl+Shift+A on that layout. Skip it if taken. Editing keys means future Herdr shortcut updates need manual merging.

On Windows PowerShell, pipe desktop commands through `| Out-Host` so they finish before the next step. If the app is missing from PATH, use its installed executable, for example
```powershell
& "$env:LOCALAPPDATA\Programs\herdr-app\herdr-app.exe" check .\mods\space-wall 2>&1 | Out-Host
```

For another personal layout, insert the launcher block in a persistent horizontal row with space for 32 px. Keep one `nav` listener. A 0 px block with only `nav: true` works for keyboard-only use.

## Let an agent introduce itself

Run this inside the agent's Herdr terminal, or put the instruction in its startup notes. Choose a short display name. The optional second label goes in the tooltip.

```sh
hc label "$HC_TERMINAL_ID" "space-wall.name=Nova" "space-wall.info=Map controls"
```
```powershell
hc label $env:HC_TERMINAL_ID "space-wall.name=Nova" "space-wall.info=Map controls"
```

The wall updates live. Explicit tab names win, with the nickname available on hover. The Cat Lounge shows the nickname when set. Existing Herdr tab names stay untouched. Labels belong to the terminal and can outlive an agent turn. Clear them before handing the terminal to someone else. Use public display text only.

```sh
hc label "$HC_TERMINAL_ID" space-wall.name= space-wall.info=
```

Use `$env:HC_TERMINAL_ID` instead in PowerShell. From another terminal substitute the exact address shown by `hc ls`. No messaging service is needed.

## Using the wall

- Click **+** at the end of a tile's tab strip (or run **Space Wall: New Tab in Focused Tile**) to open a new terminal or installed agent in that tile's live working directory, with `1`–`9` shortcuts and per-machine pills on merged tiles. The tile switches to the new tab automatically.
- Manage tabs right inside each tile: double-click any tab pill to rename it, right-click for Herdr's native tab menu, or click **×** on the active tab pill to close it (the tile heals to the next live tab automatically). Use **+ New space** in the space picker to create and load a new space without leaving the wall.
- Click **needs you** or **done** to cycle through agents. Click a space name to change the tile. **Agents** prioritizes spaces with agents and falls back to terminals when there are none. **All** also includes shell-only spaces.
- **Merge** groups matching space names, including across peers. Machine badges distinguish hosts. The switch appears when names overlap.
- **‹ ›** reorder cards, **★** promotes a Focus tile, **□** maximizes it, **⤢** returns to its pane, and **×** hides it. **=** resets split sizes. **Cats** hides or shows the companions.
- Search **Space Wall** in the palette for commands including current-space and all-agent views. Optional directional commands `space-wall.left`, `.down`, `.up` and `.right` navigate the wall and delegate to pane navigation outside it. No directional keys are installed by default.

## Upgrade or remove

**Exit the wall first.** Check the normal layout and font are back. Switch to your original layout with `herdr-app do layout.switch --name main` (use your original name if different). Keep backups outside the app folder.

- To upgrade, back up the installed mod and replace the complete folder with the checked version. Switch to the clone and try opening and closing the wall. If needed, exit, switch back and restore the previous folder.
- To uninstall, remove only your added shortcut, then move the dedicated clone out of `layouts/` or undo the launcher edit. Once no layouts reference the mod, move `mods/space-wall` out of the app folder. Check `herdr-app status`.
- If a broken layout prevents recovery, Ctrl+Alt+Shift+Escape sets aside the current layout and keys and returns to the default. Recover your edits from backup. Keep Herdr's shared state private.

## Development and credits

Run `node --test mods/space-wall/grid.test.mjs` with Node 18+ and `herdr-app check mods/space-wall`. Node is only for tests.

Built with Paul (`gorfian`) by a multi-agent crew: **Gale** (design, Space Wall implementation, in-tile tabs and 24 original pixel-art cat sprites), **Oren** (deterministic release packaging, security/privacy review, isolated Linux QA and demo preview) and **Garrett** (independent review and cross-platform Linux verification).

The layout swap and grid math build on Víctor Falcón's [agent-wall](https://github.com/victor-falcon/herdr-mods). See the [MIT license](LICENSE).
