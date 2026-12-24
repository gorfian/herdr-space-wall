# Space Wall for Herdr

[![CI](https://github.com/gorfian/herdr-space-wall/actions/workflows/ci.yml/badge.svg)](https://github.com/gorfian/herdr-space-wall/actions/workflows/ci.yml)

A Mission Control layout for Herdr that turns your window into a resizable grid of live terminals — one tile per space — with **slim window-border geometry** (local-first resizing, magnetic border snapping, and 2D corner dragging), a **floating `+ Space` docking card** with live drop-zone previews across tiles and outer canvas edges, a **resizable side panel & `Viewer` toggle**, attention-aware `+N ▾` tab overflow menus, searchable keyboard Quick Jump, cross-machine space merging, Focus hero mode, live agent callsigns, **5 switchable Companion Art Packs** (plus per-agent custom local avatars), and optional pure-UI extension slots (`space-wall.tile_views`, `space-wall.mayor.*`, `space-wall.comms`, `space-wall.quota`, `space-wall.stage`, `space-wall.telemetry`). Click **Exit** (or press Ctrl+Shift+A) to return to your normal sidebar, tabs and font size with your selected terminal intact.

![Four demo spaces with live status, mixed companion avatars, attention-aware +3 overflow pill, and bottom Lounge](preview.png)

The screenshot uses scripted demo terminals. Space Wall runs in Herdr's JavaScript runtime using local icons and Herdr's layout, tab, space, agent, terminal metadata and shared state APIs. It sends no network requests, runs no external commands on its own and needs no account. Terminal labels are visible to connected clients.

## Install

Tested with Herdr Desktop 0.1.21 and core 0.1.23. Start with a running app and one live terminal.

**With an agent (recommended)** — inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then add this layout: `https://github.com/gorfian/herdr-space-wall`

Your existing layouts stay untouched; `Ctrl+Shift+L` switches between `main` and `space-wall` anytime.

**By hand**

1. Download and extract the release archive (or clone this repo) to a temporary folder. Locate your Herdr app folder: `~/.config/herdr-app` on Linux/macOS or `%USERPROFILE%\.config\herdr-app` on Windows (or `HERDR_APP_HOME` if set).
2. Check the mod first: `herdr-app check mods/space-wall`.
3. Copy `mods/space-wall` (including `cats/`, `companions/`, and `icons/`) to your app folder's `mods/space-wall`, and copy `layouts/space-wall.json` to `layouts/space-wall.json`.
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

Run this inside the agent's Herdr terminal, or add it to its startup instructions. Choose a short display name; the optional second label appears on hover, and `space-wall.avatar` lets any agent pick its own companion sprite (or a local image under `~/.config/herdr-app/avatars/`):

```sh
hc label "$HC_TERMINAL_ID" "space-wall.name=Nova" "space-wall.info=Map controls" "space-wall.avatar=fox"
```
```powershell
hc label $env:HC_TERMINAL_ID "space-wall.name=Nova" "space-wall.info=Map controls" "space-wall.avatar=fox"
```

Built-in `space-wall.avatar` names work across every pack:
- **Cats (8-bit):** `matcha`, `marmalade`, `mochi`, `lilac`, `tuxedo`, `calico`
- **Critters (8-bit):** `frog`, `fox`, `penguin`, `owl`, `shiba`, `axolotl`
- **Bots (8-bit):** `crt`, `astro`, `visor`, `ufo`, `mecha`, `orb`
- **Studio (smooth vector):** `sprout`, `sun`, `cloud`, `ghost`, `bot`, `planet`
- **Minimal (geometric vector):** `hex`, `diamond`, `ring`, `star`, `prism`, `orbit`
- **Local custom images & agent selfies:** drop (or let an agent self-generate!) any `.png`, `.jpg`, `.webp`, or `.svg` file into `~/.config/herdr-app/avatars/` (Windows: `%USERPROFILE%\.config\herdr-app\avatars\`, or `$HERDR_APP_HOME/avatars/`) and set `space-wall.avatar=avatars/my-selfie.png`! Local avatar files apply on local terminals (with a live status dot badge), while all 30 built-in companion names work portably across peered machines.

The wall updates live. Explicit custom tab names win on the pill, with the callsign available on hover and in the Lounge dock. Existing Herdr tab names stay untouched. Labels belong to the terminal and can outlive an agent turn — clear them before handoff and use public display text only:

```sh
hc label "$HC_TERMINAL_ID" space-wall.name= space-wall.info= space-wall.avatar=
```

Use `$env:HC_TERMINAL_ID` in PowerShell. From another terminal, substitute the exact address shown by `hc ls`. No messaging service is needed.

## Using the wall

- **Streamlined, responsive toolbar (`Layout ▾`, `View ▾`, `Viewer`, `+ Space`):** One calm top bar with **Agent spaces / All**, **`Layout ▾`** (apply-first grid modes `Auto / 2×2 / 3×2 / Focus`, saved presets with proportional wireframe thumbnails, asymmetric templates `2×2 | 1×1`, `1×1 | 2×2`, `Hero / 3`, `3 Columns`, `Save current…`, `Equalize`, `Arrange…`, and `Reset wall`), **`View ▾`** (terminal font `A− / A+`, cross-machine `Merge`, **Companion Art Pack** picker `Cats / Critters / Bots / Studio / Minimal / Off` + Lounge mode `All / Attention / Off`, and live **Light / Dark / Custom** theme swatches), contextual `↩` / `↪` Undo/Redo, **`Viewer`** (side-panel toggle), **`+ Space`**, and ghost **`Exit`**. Automatically condenses to crisp icons on narrower windows so controls never clip. Space Wall also remembers your tile arrangement across `Exit` and re-entry (`Reset wall` restores auto-picked defaults).
- **Floating `+ Space` docking card & title-bar docking:** Click **`+ Space`** (`space-wall.add_space`) to open a centered floating placeholder card — drag it (or drag any existing tile's header bar) over any tile to **Swap** or dock **Left / Right / Top / Bottom**, or onto any of the **4 outer canvas edges** to add a full-height column or full-width row, with live translucent landing-rect previews that match the final tile to the pixel. Release off-canvas or press **`Esc`** to cancel cleanly. Double-click open header space (or click Maximize) to solo a tile and restore your exact dragged split proportions.
- **Slim `8 px` window borders, magnetic snapping & 2D corner dragging:** Clean border dividers with zero cluttering toolbars — drag any border to resize locally (staggered T-junctions automatically couple only the minimal sub-region needed; hold **`Shift`** to move the full collinear chain; double-click to even out 50/50; **right-click** for Swap, Even out, or Merge). Borders **magnetically snap** within `14 px` to parallel borders in neighboring columns/rows with a crisp alignment guide line (hold **`Alt`** to bypass snap), and grabbing any **4-way cross or T-junction corner** resizes X and Y simultaneously.
- **Resizable side panel & `Viewer` button (`space-wall.viewer`):** Toggle the side panel from the top bar and drag its left edge freely from `280 px` up to `75%` of the window (persisted via `shared("space-wall.panel.width")`; double-click the handle to reset to `368 px`).
- **Inline empty tiles & named new spaces:** Drop a `+ Space` card anywhere to insert an inline placeholder tile — pick any off-wall space (scrollable, uncapped), show another tab side-by-side, type a custom name (or press `Enter` for the unique suggested default) next to **`+ New space`**, or hit **`Cancel`** to restore the donor tile's exact size.
- **Calmer, never-clipping tile headers & attention-aware `+N ▾` overflow:** Each tile calculates its tab pill budget from its actual pixel width (water-filling spare slots across merged machines and pinning a clickable **`+N ▾`** tab-picker popup with a `+ New tab` footer outside the overflow clip), lighting up `+N ▾` with a live blocked / done / working status dot whenever a hidden tab needs attention. Double-click any tab pill to rename it or right-click for Herdr's native tab menu; running agent pills omit the inline `×` so a stray click never kills a live agent (close agents safely via right-click; bare shell tabs keep 1-click `×`).
- **Quiet Lounge & searchable Quick Jump:** Borderless agent chips sorted attention-first (`blocked` → `done` → `working` → `idle`) with an inline **All / Attention** toggle and a **`▾`** searchable Quick Jump popover (`↑`/`↓`, `Enter`, `Esc`) filtering across every live agent, tab, and space — also available anywhere via **Space Wall: Quick Jump** (`space-wall.quick_jump`). Click **needs you**, **working**, or **done** — or run **Space Wall: Jump to Next Agent Needing Attention** (`space-wall.next_attention`) — to cycle agents across tiles.
- **Cross-machine Merge:** Unifies matching space names across peered machines into one tile with clean colored machine dots + labels (no nested boxes). Appears in `View ▾` automatically when space names overlap.
- **Preserves `0 px` background helper mods:** Any `0 px` background mods in your personal layout (notifications, quota collectors, stage feeders, assistant bridges) stay mounted and running while Space Wall is active.
- Search **Space Wall** in the command palette for **Toggle** (`Ctrl+Shift+A`), **Add a Tile** (`space-wall.add_space`), **Show / Hide Viewer** (`space-wall.viewer`), **Ground Control (`space-wall.mayor`)**, **Decisions & Studio Inbox** (`space-wall.comms`), **Letter Jump (`space-wall.jump`)**, **Toggle Files / Changes Drawer (`space-wall.files`)**, **Focus Back / Forward (`space-wall.back` / `.forward`)**, **Return from Visit / Compare (`space-wall.visit_back`)**, **Quick Jump**, **Provider Quota Dashboard** (`space-wall.quota`), **Titlebar Stage & Acts** (`space-wall.stage`), **Next / Previous Tab in Focused Tile** (`space-wall.next_tab` / `.prev_tab`), **Jump to Next Agent Needing Attention**, **New Tab in Focused Tile**, **Arrange Tiles**, **Saved Presets & Templates**, **Toggle Light / Dark Theme**, **Cycle Companion Pack**, **Split Right / Below**, **Undo / Redo**, current-space and all-agent views. Optional directional commands `space-wall.left`, `.down`, `.up` and `.right` navigate arbitrary custom split trees geometrically (none are bound by default).

### Crew Power Features (v1.11.0 – v1.12.0)
- **Ground Control ("Major Tom") Copilot (`space-wall.mayor` / top-bar Mayor button):** Pop open a clean floating mini-chat copilot with a custom avatar/selfie and quick chips (`2×2`, `3×2`, `Focus`, `Jump`, `Files`, `Quota`, `← Back`). Common commands (`2x2`, `visit <name>`, `compare A B`, `stage <act>`, `star <query>`, `settle/snooze/pin <name>`, `dark/light`, `save <preset>`) execute deterministically in `<5 ms` with zero LLM tokens; free-form natural language optionally routes to any fast local or cloud model via `shared("space-wall.mayor.req")` / `shared("space-wall.mayor.res")`.
- **Visit → Back & Compare Two (Non-Destructive Interruptions):** Right-click any Lounge chip (or tell Ground Control `visit <name>` / `compare A B`) to temporarily borrow an empty/focused tile or split two agents 50/50 side-by-side—then click **`← Back`** in the top bar to restore your exact prior layout, split weights, maximize state, and focus (or **`Keep`** to lock it in).
- **Attention Triage & "Since You Left":** Right-click Lounge chips to **Settle (`✓`)** (hides until next turn/blocked), **Snooze 15m**, **Pin (`★`)**, or **Mark Unread**, paired with a 2-second `done`-debounce so brief tool gaps never flicker false urgency. Tiles whose status changed while Herdr was unseen wear a subtle unread dot until focused.
- **Sticky Quick Jump, Constellations & Letter Jump:** Quick Jump now locks selection by stable `entry.key` across live urgency reorders, lets you **`★ Star`** any search query as a Constellation lighting matching tabs/chips across the whole wall (`Esc` or click pill to clear), and **`space-wall.jump`** shows machine-colored single-letter station keys (`A`–`L`) for 1-keystroke tile jumps.
- **In-Wall `Files / Changes` Drawer & Focus History:** Toggle Herdr's native `Files` / `Changes` panel right beside Space Wall without exiting (`Files` top-bar button or `space-wall.files`), and step Back/Forward across recently visited terminals (`space-wall.back` / `.forward`).

## Optional pure-UI extension slots (`shared(...)`)

Space Wall stays 100% pure UI (zero `exec`, zero network). Any companion `0 px` Herdr feeder mod can populate these optional slots — if unused, each stays completely hidden:

### 1. Bottom-Right Provider Quota Dashboard (`space-wall.quota`)
Write a provider-agnostic snapshot to `setShared("space-wall.quota", payload)` to display a compact color-coded pill pinned bottom-right beside the Lounge dock (with an inline **`↻`** refresh button, Shift-click deep probe, live ticking reset countdowns, `% left / % used` toggle, and full progress-bar popover):

```json
{
  "schema_version": 1,
  "updated_epoch": 1797633300,
  "providers": [
    {
      "id": "gemini",
      "short": "AGY",
      "label": "Antigravity / Gemini",
      "accent": "#4c8df6",
      "windows": [
        { "id": "5h", "label": "5-hour", "remaining_pct": 89, "used_pct": 11, "resets_epoch": 1797650000 }
      ],
      "meta": "Pro"
    }
  ]
}
```

Clicking `↻` bumps `shared("space-wall.quota.refresh")` with `{ at, probeClaude }`, and setting `shared("space-wall.quota.busy", { busy: true })` spins the indicator while refreshing.

### 2. Titlebar Cinema Stage (`space-wall.stage`)
Write `{ schema_version: 1, active: "starfield", acts: [...] }` to `setShared("space-wall.stage", payload)` to run quiet, screen-share-safe pixel-art or ASCII flipbooks in the open center of the 36 px top titlebar (flanked by generous drag handles, auto-hidden below 980 px):
- **Silent & visibility-gated:** Pure visual GPUI run-length pixel grids (`kind: "pixels"`, `cell_px: 1..4`, optional `"bg": "#0f172a"` backdrop) or monospace ASCII (`kind: "ascii"`). Animation pauses automatically when Herdr isn't visible.
- **Play / Still / Off:** Click the center stage (or run `space-wall.stage`) to switch acts or toggle reduced-motion `Still` mode (renders each act's calm `still` frame). Selecting an act writes `{ at, id }` to `shared("space-wall.stage.select")`.

### 3. Per-Agent Telemetry & Machine Vitals (`space-wall.telemetry`)
Write `{ schema_version: 1, local_host, terminals: { "<addr>": { ctx_pct, model, subagents } }, machines: { "<host>": { cpu_pct, ram_pct, gpu_pct, temp_c } } }` to `setShared("space-wall.telemetry", payload)` to show whisper-thin 2 px context-window fill bars (amber ≥75%, red ≥90%) and sub-agent pips under agent pills/chips, plus live CPU/RAM/GPU/temp tooltips on machine headers.

### 4. Ground Control LLM Backend & Optional Local Chat (`space-wall.mayor.*`, `space-wall.comms`)
Optionally set `shared("space-wall.mayor.profile", { name, shortName, role, avatar: "avatars/my-mayor.png", backendReady: true })` and watch `shared("space-wall.mayor.req")` to connect Ground Control to your preferred fast local or cloud LLM, publishing `{ id, reply, actions }` back to `shared("space-wall.mayor.res")`.

Want a drop-in starter with zero servers or chat infrastructure? See [docs/ASSISTANT.md](docs/ASSISTANT.md) and the optional `examples/assistant-feed/` mod for 1-file setup (`space-wall-assistant.json`) supporting Claude CLI, Codex CLI, Ollama, OpenAI-compatible HTTP endpoints, and optional zero-server local `chat.jsonl` team notes & 1-click decisions.

### 5. Per-Tile Embedded Views (`space-wall.tile_views`)
Publish up to 4 view entries to `shared("space-wall.tile_views")` as `[{ id, label, mod }]` (for example, a Kanban task board or live session outline) to show optional view tabs right inside each Space Wall tile header (or in the `+N ▾` tab menu on narrow tiles):
- Clicking a view tab swaps that tile's body to `{ mod, props: { embedded: true, tileId, spaceId, spaceName, terminalId } }` while keeping keyboard focus off the hidden terminal behind it.
- Clicking any terminal tab (or clicking the active view tab again) returns straight to the live terminal; the active view persists across tile swaps, maximize/restore, and wall exit/re-entry.
- If `space-wall.tile_views` is unset or a mod is removed, Space Wall hides the view tabs and falls back cleanly to the live terminal.

## Drive Space Wall from an agent or CLI

Any coding agent or script can open and reshape Space Wall directly through `herdr-app do` (even while the wall is closed, 1-step undoable):

```sh
# Open a 2x2 grid with four specific spaces in order
herdr-app do "space-wall.set:2x2:Compass,Trail%20API,Field%20Notes,Waypoints"

# Asymmetric layout with two agents from the same space side-by-side + an empty tile
herdr-app do "space-wall.set:2x2|1x1:Waypoints/Scout,Waypoints/Orion,Compass,Trail%20API,empty"

# Shorthand auto-grid, machine filter (@machine), or bare callsign targeting
herdr-app do "space-wall.set:Compass,Trail%20API,Field%20Notes"
herdr-app do "space-wall.set:focus:Compass/Nova,api@box2,Waypoints"

# Save/recall named presets, focus an agent, switch companion art pack, or switch themes
herdr-app do "space-wall.save:Morning"
herdr-app do "space-wall.preset:Morning"
herdr-app do "space-wall.focus:Ember"
herdr-app do "space-wall.pack:critters"        # cats, critters, bots, studio, minimal, off, or cycle
herdr-app do "space-wall.theme:toggle"         # or paper, graphite, ink, moss, or a custom theme name
```

Supported layout specs: `auto`, `focus`, any `CxR` grid (`2x2`, `3x2`, `1x3`, `2x1`, … up to 12 tiles), composed column layouts (`2x2|1x1`, `2x2|2x1`, `1x1|2x2`, `hero/3`, `3cols`), or any saved preset name. Space names are case-insensitive (URL-encode spaces as `%20`); use `empty` or `_` for an inline empty placeholder tile.

## Upgrade or remove

**Exit the wall first.** Confirm your normal layout and font are back, then switch to `main` with `herdr-app do layout.switch --name main` (or `Ctrl+Shift+L`). Keep backups outside the app folder.

- **Upgrade:** Back up `mods/space-wall` and `layouts/space-wall.json`, replace both with the checked versions, switch back to `space-wall`, and test toggling on and off.
- **Uninstall:** Remove your added `layout:space-wall` binding from `keys.json` if merged, remove `layouts/space-wall.json`, and once no layout references the mod, remove `mods/space-wall`. Check `herdr-app status`.
- If a broken layout ever prevents recovery, `Ctrl+Alt+Shift+Escape` sets aside the current layout and keys and returns to the default.

## Development and credits

Run `node --test mods/space-wall/grid.test.mjs` with Node 18+ and `herdr-app check mods/space-wall`. Node is only for tests.

Built with Paul (`gorfian`) by a multi-agent crew: **Gale** (design, Space Wall implementation, saved presets, drag-and-drop docking, in-tile tabs, CLI orchestration, standalone assistant starter, 12 vector UI icons and 24 original pixel-art cat sprites), **Garry** (local/coupled border geometry, magnetic snapping, 2D corner intersections, native `InputState` text fields, 96 original companion sprites across Critters, Bots, Studio vector & Minimal geometric packs, and per-agent/local custom avatar support), **Conrad** (floating `+ Space` docking UI, slim 8 px borders, resizable side panel, per-tile embedded views, live Windows usability audit and visual design system), **Odin** (codebase simplification, concurrency/restore/focus correctness audits and independent release verification), **Oren** (deterministic release packaging, security/privacy review, isolated Linux QA and demo preview), **Garrett** (independent review, stress testing and cross-platform Linux verification), **Griffin** (live QA playtesting and edge-case verification), **Casper** & **Cedric** (companion cockpit outline & Kanban board design), **Ferry** (Apple Silicon macOS field verification), and **Quincy, Colette & Olaf** (in-place UX, donor-weight restoration and edge-case design review).

The layout swap and grid math build on Víctor Falcón's [agent-wall](https://github.com/victor-falcon/herdr-mods). See the [MIT license](LICENSE).
