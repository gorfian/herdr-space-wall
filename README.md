# Space Wall for Herdr

[![CI](https://github.com/gorfian/herdr-space-wall/actions/workflows/ci.yml/badge.svg)](https://github.com/gorfian/herdr-space-wall/actions/workflows/ci.yml)

**Talk to all your agents at once. See every answer side by side.**

> **Pure JS · 0 `exec` · 0 network · 100% reversible `Exit`** — works with Claude Code, Codex, Gemini, shells, or any terminal in Herdr Desktop, with zero chat server required.

![Space Wall v1.13.0 demo: Mission Control grid, Ask Many broadcasting to three agents while skipping a blocked prompt, Constellation night-sky radar, and floating + Space docking](demo.gif)

Space Wall turns your Herdr window into a calm, resizable multi-agent control room — one tile per space — with **Ask Many** (`User → N` + 1-click **Side by side** compare), **Answer Lap** (`N → User`, longest-waiting first), **Pass Work On** (`A → User → B`) & per-tile **Pinned Goals**, **Mission Control** & **Studio** looks plus a **Constellation** night-sky radar (`Tab` / `Enter` / `Esc`), **slim `8 px` window borders** with magnetic snapping and 2D corner drag, a floating **`+ Space`** docking card, **5 switchable Companion Art Packs** (plus local custom agent selfies), and a one-click **`Exit`** (`Ctrl+Shift+A`) that restores your exact prior layout, sidebar, tabs, and font size.

## Install in 10 seconds

Tested with Herdr Desktop 0.1.21 and core 0.1.23. Start with a running app and one live terminal.

**With an agent (recommended)** — inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then add this layout: `https://github.com/gorfian/herdr-space-wall`

Your existing layouts stay untouched; `Ctrl+Shift+L` switches between `main` and `space-wall` anytime.

**By hand**

1. Download and extract the release archive (or clone this repo) to a temporary folder. Locate your Herdr app folder: `~/.config/herdr-app` on Linux/macOS or `%USERPROFILE%\.config\herdr-app` on Windows (or `HERDR_APP_HOME` if set).
2. Check the mod first: `herdr-app check mods/space-wall`.
3. Copy `mods/space-wall` (including `cats/`, `companions/`, and `icons/`) to your app folder's `mods/space-wall`, and copy `layouts/space-wall.json` to `layouts/space-wall.json`.
4. Switch to the layout: `herdr-app do layout.switch --name space-wall`, then run `herdr-app status` and confirm zero errors.
5. Click the cat button at the left of the tab strip (or run **Space Wall: Toggle** from the command palette). Try **Mission Control**, **Constellation**, and **Exit**.
6. Optional shortcut — merge [keys.json](keys.json) into your existing `keys.json`. It adds only `ctrl-shift-a` on `layout:space-wall`. Skip it if taken; editing `keys.json` means future Herdr default shortcut updates need manual merging.

On Windows PowerShell, pipe desktop commands through `| Out-Host` so they finish before the next step. If `herdr-app` is not on PATH, invoke it directly, e.g.:
```powershell
& "$env:LOCALAPPDATA\Programs\herdr-app\herdr-app.exe" check .\mods\space-wall 2>&1 | Out-Host
```

### Enable Ask Many & Pass Work On (optional, zero-server)

Core `mods/space-wall/` is **100% pure UI (`0 exec`, `0 network`)** — it never types into a terminal on its own. To unlock **Ask Many** (`User → N`) and **Pass Work On** (`A → User → B`) without running any messaging server, opt in to the tiny pure-JS companion mod in **`examples/user-hub/`** ([setup guide: docs/USER-HUB.md](docs/USER-HUB.md)):
- Uses Herdr's built-in `hc send` / `hc read` (never `--force`) with a 6.5 s draft-protection timeout — **blocked permission prompts and unfinished human drafts are never typed into**.
- Zero Python, zero external servers, zero background daemons.

![Mission Control dark look with pinned tile goal, blocked release-gate highlight, attention-aware +2 overflow pill, and 8-companion bottom Lounge](preview.png)

*All screenshots and animations use hermetic scripted demo terminals (`0` external services, `0` private data).*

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

The wall updates live. Explicit custom tab names win on the pill, with the callsign available on hover and in the Lounge dock. Clear labels before handoff and use public display text only:

```sh
hc label "$HC_TERMINAL_ID" space-wall.name= space-wall.info= space-wall.avatar=
```

## What's inside

### User-as-Hub Workflows (Zero Server Required)
- **Ask Many (`space-wall.ask`):** Tick exact recipients (or click `On the wall` / `Not busy` / `Everyone` — blocked agents are visibly disabled so you never accidentally answer a permission prompt), write one prompt with optional `{name}` / `{space}` placeholders, watch answers roll in (`● 3/3 answered`), click **Step through answers**, or click **Side by side** when asking 2 agents to run an instant 50/50 bake-off! *(Requires opt-in `examples/user-hub/`.)*
- **Answer Lap (`space-wall.next_attention`):** Click top-bar **`● N needs you`** to walk through waiting agents longest-wait first right in their real terminals. Never auto-advances while you type; off-wall agents temporarily borrow a tile and restore cleanly when you finish. Works out of the box with zero helper mods.
- **Pass Work On (`space-wall.pass`) & Pinned Goals (`space-wall.goal`):** Right-click any tile title or Lounge chip to **Set a goal…** (renders a quiet 1-line subtitle under the tile's title) or **Pass work on…** (pulls the agent's latest output into an editable handoff box and sends it cleanly to another agent via `examples/user-hub/`).

### Signature Looks & Constellation Radar
- **Studio & Mission Control (`View ▾` or `space-wall.look`):** Switch between calm **Studio** chrome and high-contrast **Mission Control** amber accents in one click.
- **Constellation Radar (`View ▾ → Constellation` or `space-wall.sky`):** Full-screen dark night-sky starfield grouping every Space into a stable star cluster with faint connecting lines — idle stars stay dim, working stars twinkle, done stars glow green, and **blocked stars pulse warm amber with their name**. Press **`Tab` / `Shift+Tab`** (or arrow keys) to cycle through waiting stars, **`Enter`** to jump straight into that terminal, or **`Esc`** to return to the wall.

### Calm Chrome, Window-Border Geometry & Floating `+ Space`
- **Decluttered, quiet-when-zero chrome:** Top bar stays laser-focused (`● N needs you`, `Ask many`, `Layout ▾`, `View ▾`, `+ Space`, `Exit`) — `Agent spaces / All` lives inside `View ▾`, tile action buttons (`☐ ⧉ –`) fade away until hover or focus, optional integrations stay hidden until mounted, and the bottom Lounge shows one compact `All / Attention ▾` picker beside your companion strip.
- **Slim `8 px` window borders, magnetic snapping & 2D corners:** Drag any border to resize locally (staggered T-junctions couple only the minimal sub-region needed; hold **`Shift`** to drag the full chain; hold **`Alt`** to bypass `14 px` magnetic alignment snapping; double-click to even out 50/50; right-click for Swap / Even out / Merge). Grab any **4-way cross or T-junction corner** to resize X and Y simultaneously.
- **Floating `+ Space` docking card (`space-wall.add_space`):** Click **`+ Space`** (or drag any tile's title bar) to snap onto any tile (`Swap / Left / Right / Top / Bottom`) or any of the **4 outer canvas edges** with pixel-accurate translucent drop previews (`Esc` or off-canvas release cancels cleanly).
- **Resizable side panel, attention-aware `+N ▾` overflow & cross-machine Merge:** Drag the side panel from `280 px` to `75%` width; tab strips budget dynamically per tile width and light up `+N ▾` when hidden tabs need you; `View ▾ → Merge` unifies same-named spaces across peered machines; `0 px` background mods stay mounted while Space Wall is active.
- **Non-destructive Visit → Back, Compare Two & Triage:** Right-click any tile or Lounge chip to **Settle**, **Snooze 15m**, **Pin**, or **Mark Unread** (with a 2 s `done`-debounce and unread dots for changes while you were away), or use **Quick Jump** (`space-wall.quick_jump`) to search across every live agent, tab, and space.

## Optional pure-UI extension slots (`shared(...)`)

Core `mods/space-wall/` stays 100% pure UI (`0 exec`, `0 network`). Any companion `0 px` Herdr mod can populate these optional slots — when unused, each stays completely hidden:

1. **User-as-Hub Helper (`space-wall.hub.*`):** Opt-in pure-JS **[examples/user-hub/](examples/user-hub/)** ([docs/USER-HUB.md](docs/USER-HUB.md)) enables **Ask Many** and **Pass Work On** via safe `hc send` / `hc read` (never `--force`, 6.5 s draft-protection timeout).
2. **Ground Control Assistant & Local Chat (`space-wall.mayor.*`, `space-wall.comms`):** Opt-in **[examples/assistant-feed/](examples/assistant-feed/)** ([docs/ASSISTANT.md](docs/ASSISTANT.md)) connects Ground Control ("Major Tom") to Claude CLI, Codex CLI, Ollama, or any OpenAI-compatible endpoint, plus optional zero-server `chat.jsonl` team notes & decisions.
3. **Per-Tile Embedded Views (`space-wall.tile_views`):** Publish up to 4 view entries `[{ id, label, mod }]` to swap any tile's body between its live terminal and embedded views (like a Kanban board or session outline) while isolating the hidden terminal from stray typing.
4. **Provider Quota Dashboard (`space-wall.quota`):** Compact bottom-right color-coded provider usage pill with live reset countdowns and progress-bar popover.
5. **Titlebar Cinema Stage (`space-wall.stage`):** Silent, visibility-gated pixel-art or ASCII flipbooks in the open center of the top titlebar (`Play / Still / Off`).
6. **Per-Agent Telemetry & Machine Vitals (`space-wall.telemetry`):** Whisper-thin 2 px context-window fill bars, sub-agent pips, and CPU/RAM/GPU tooltips.

## Drive Space Wall from an agent or CLI

Any coding agent or script can open and reshape Space Wall directly through `herdr-app do` (even while the wall is closed, 1-step undoable):

```sh
# Open a 2x2 grid with four specific spaces in order
herdr-app do "space-wall.set:2x2:Compass,Trail%20API,Field%20Notes,Waypoints"

# Asymmetric layout with two agents from the same space side-by-side + an empty tile
herdr-app do "space-wall.set:2x2|1x1:Waypoints/Scout,Waypoints/Orion,Compass,Trail%20API,empty"

# Toggle looks, open Constellation radar, or run Answer Lap / Ask Many
herdr-app do "space-wall.look"
herdr-app do "space-wall.sky"
herdr-app do "space-wall.next_attention"
herdr-app do "space-wall.ask"

# Save/recall presets, focus an agent, switch companion pack, or switch themes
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

Run `node --test mods/space-wall/grid.test.mjs`, `node --test examples/user-hub/helpers.test.mjs` (Node 18+), and `herdr-app check mods/space-wall`. Node is only for tests.

Built with Paul (`gorfian`) by a multi-agent crew: **Gale** (design, Space Wall implementation, saved presets, drag-and-drop docking, in-tile tabs, CLI orchestration, standalone assistant starter, 12 vector UI icons and 24 original pixel-art cat sprites), **Garry** (local/coupled border geometry, magnetic snapping, 2D corner intersections, opt-in pure-JS User Hub, Constellation keyboard focus, native `InputState` text fields, 96 original companion sprites across Critters, Bots, Studio vector & Minimal geometric packs, and per-agent/local custom avatar support), **Conrad** (User-as-Hub UI, Mission Control look, Constellation radar, UI declutter, floating `+ Space` docking UI, slim 8 px borders, resizable side panel, per-tile embedded views, and visual design system), **Odin** (codebase simplification, concurrency/restore/focus correctness audits and independent release verification), **Oren** (deterministic release packaging, security/privacy review, isolated Linux QA and demo preview), **Garrett** (independent review, native `hc()`/timeout audit, stress testing and cross-platform Linux verification), **Griffin** (real ConPTY draft/blocked guard verification, live QA playtesting and edge-case verification), **Casper** & **Cedric** (Constellation spec, structured baton handoffs, companion cockpit outline & Kanban board design), **Ferry** (Apple Silicon macOS field verification), and **Quincy, Colette & Olaf** (in-place UX, donor-weight restoration and edge-case design review).

The layout swap and grid math build on Víctor Falcón's [agent-wall](https://github.com/victor-falcon/herdr-mods). See the [MIT license](LICENSE).
