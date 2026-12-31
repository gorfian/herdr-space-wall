# Space Wall 2.0 for Herdr

[![CI](https://github.com/gorfian/herdr-space-wall/actions/workflows/ci.yml/badge.svg)](https://github.com/gorfian/herdr-space-wall/actions/workflows/ci.yml)

**Command your whole agent fleet from one calm screen. Broadcast once, triage in one click, find approved files and live tabs, and exit cleanly.**

> **Pure JS core · 0 `exec` · 0 network · 100% reversible `Exit`** — works with Claude Code, Codex, Gemini, shells, or any terminal in Herdr Desktop, with zero chat server required.

![Space Wall 2.0 demo: redesigned icon-first titlebar, Attention popover, Broadcast across four spaces with the blocked agent disabled, Recall grounded search, Studio & Mission Control looks, Constellation radar, and floating + Space docking](demo.gif)

**Space Wall 2.0** turns Herdr Desktop into a sleek, icon-driven multi-agent control room — one resizable tile per space — pairing a **pure-JS, zero-network core** with optional companions (no central server required) for **Broadcast**, **Recall** grounded local search, **My Words** personal input timeline, and **Ground Control** assistant workflows:

- **Redesigned icon-first titlebar & tile chrome:** All live status (`working` + clickable `● N needs you ▾`) sits together on the left beside the brand, leaving the center wide open for window dragging and the optional Titlebar Stage, while all actions group cleanly on the right (`Search · Broadcast | Layout ▾ · View ▾ | + Space · Exit`). Undo/Redo live inside `Layout ▾` so buttons never shift sideways, Mission Control square radii extend into the titlebar, `+` (new tab) sits right after each tile's tabs, and icon-only tile tools mirror the bar (`Search · Broadcast · Board · Outline`).
- **Attention Popover & Answer Lap:** Click **`● N needs you ▾`** on the left to inspect grouped **Blocked** vs. **Finished** agents, jump straight to any terminal, step through waiting agents longest-wait first, or clear finished alerts with **Mark all read**.
- **Broadcast (global & per-space, up to 256 agents):** Send one prompt with `{name}` / `{space}` placeholders to everyone, a single space, or custom picks (`On the wall`, `Not busy`, `Everyone`), track live replies (`● 3/3 answered`), **Step through answers**, or launch a 1-click **Side by side** bake-off — while blocked prompts and unfinished human drafts are never typed into.
- **Recall & My Words (opt-in local search):** Click **Search** for instant Quick Jump out of the box, or install [Recall and My Words](docs/RECALL.md) for fast SQLite FTS5 + optional local CPU meaning search across approved folders, exact line-range citations, read-only CLI & MCP tools (`recall_search`, `recall_open`), and an on-device personal input timeline (`Ctrl+Shift+H`). Recall starts a token-protected local loopback reader on demand; shared message search and public GitHub imports are explicit opt-ins.
- **Studio & Mission Control looks + Constellation Radar:** Toggle calm **Studio** chrome, high-contrast **Mission Control** amber accents (with crisp square radii across titlebar and tiles), or the full-screen **Constellation** night-sky starfield (`Tab` / `Enter` / `Esc`).
- **Fluid geometry & Companion Lounge:** Slim `8 px` window borders with local-first drag, `14 px` magnetic alignment snap, and 2D corner resizing; floating **`+ Space`** docking across tiles and outer canvas edges; compact Lounge **`All ▾`**, **`Sort ▾`** (`Space / A–Z / Status / MRU / LRU`), and **`≡ List`** Quick Jump controls; **5 switchable Companion Art Packs** (120 original SVGs) plus local custom agent selfies; optional **YOLO** launch toggle for new agent tabs (off by default); and a 100% reversible **`Exit`** (`Ctrl+Shift+A`).

## Install in 10 seconds

Tested with Herdr Desktop 0.1.21+ and core 0.1.23+. Start with a running app and one live terminal.

**With an agent (recommended)** — inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then add this layout: `https://github.com/gorfian/herdr-space-wall`

Your existing layouts stay untouched; `Ctrl+Shift+L` switches between `main` and `space-wall` anytime.

**By hand**

1. Download and extract the release archive (or clone this repo) to a temporary folder. Locate your Herdr app folder: `~/.config/herdr-app` on Linux/macOS or `%USERPROFILE%\.config\herdr-app` on Windows (or `HERDR_APP_HOME` if set).
2. Check the mod first: `herdr-app check mods/space-wall`.
3. Copy `mods/space-wall` (including `cats/`, `companions/`, and `icons/`) to your app folder's `mods/space-wall`, and copy `layouts/space-wall.json` to `layouts/space-wall.json`.
4. Switch to the layout: `herdr-app do layout.switch --name space-wall`, then run `herdr-app status` and confirm zero errors.
5. Click the companion launcher at the left of the tab strip (or run **Space Wall: Toggle** from the command palette). Try **Mission Control**, **Attention**, **Constellation**, and **Exit**.
6. Optional shortcut — merge [keys.json](keys.json) into your existing `keys.json`. It adds only `ctrl-shift-a` on `layout:space-wall`. Skip it if taken; editing `keys.json` means future Herdr default shortcut updates need manual merging.

On Windows PowerShell, pipe desktop commands through `| Out-Host` so they finish before the next step. If `herdr-app` is not on PATH, invoke it directly, e.g.:
```powershell
& "$env:LOCALAPPDATA\Programs\herdr-app\herdr-app.exe" check .\mods\space-wall 2>&1 | Out-Host
```

![Space Wall 2.0 Mission Control dark look with redesigned icon-first titlebar, per-tile Search & Broadcast icons, blocked release-gate highlight, attention-aware +3 overflow pill, and compact Companion Lounge](preview.png)

*All screenshots and animations use hermetic scripted demo terminals (`0` external services, `0` private data).*

### Optional companions (no central server required)

Core `mods/space-wall/` is **100% pure UI (`0 exec`, `0 network`)** — it never runs commands, reads files, or types into a terminal on its own. No central server is required for any companion; opt in only to what you want:

| Companion | What it unlocks | Setup guide |
| --- | --- | --- |
| **`examples/user-hub/`** | **Broadcast** (global & per-space) and **Pass Work On** via safe `hc send` / `hc read` (never `--force`, 6.5 s draft-protection & blocked-prompt guard). Pure JS, zero Python, no server. | [docs/USER-HUB.md](docs/USER-HUB.md) |
| **`examples/recall/`** & **`examples/my-words/`** | **Recall** local file & optional CPU meaning search with line-range citations + CLI/MCP (`recall_search`, `recall_open`), plus on-device **My Words** input timeline (`Ctrl+Shift+H`). Starts a token-protected local loopback reader on demand; shared message search and public GitHub imports are explicit opt-ins. | [docs/RECALL.md](docs/RECALL.md) |
| **`examples/assistant-feed/`** | **Ground Control** assistant popup (Claude CLI, Codex CLI, Ollama, or any OpenAI-compatible endpoint) + optional local `chat.jsonl` team notes & decisions. | [docs/ASSISTANT.md](docs/ASSISTANT.md) |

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
- **Local custom images & agent selfies:** drop (or let an agent self-generate!) any `.png`, `.jpg`, `.webp`, or `.svg` file into `~/.config/herdr-app/avatars/` (Windows: `%USERPROFILE%\.config\herdr-app\avatars\`, or `$HERDR_APP_HOME/avatars/`) and set `space-wall.avatar=avatars/my-selfie.png`. Local avatar files apply on local terminals (with a live status dot badge), while all 30 built-in companion names work portably across peered machines.

The wall updates live. Explicit custom tab names win on the pill, with the callsign available on hover and in the Lounge dock. Clear labels before handoff and use public display text only:

```sh
hc label "$HC_TERMINAL_ID" space-wall.name= space-wall.info= space-wall.avatar=
```

## What's inside

### Attention, Broadcast & User-as-Hub Workflows
- **Attention Popover & Answer Lap (`space-wall.next_attention`):** Click **`● N needs you`** (or **`Finished`**) in the titlebar to view every waiting agent grouped into **Blocked** and **Finished**, jump straight to one terminal, launch an **Answer Lap** (longest-waiting first, never auto-advancing while you type, borrowing a tile cleanly for off-wall agents), or dismiss finished badges with **Mark all read**. Works out of the box with zero helper mods.
- **Broadcast (`space-wall.ask` & per-tile Broadcast icon):** Reach up to 256 agents at once globally or scoped to a single Space. Pick recipients individually or with quick buttons (`On the wall`, `Not busy`, `Everyone`), add `{name}` / `{space}` placeholders, get a clear confirmation guard above 16 recipients, watch replies arrive (`● 3/3 answered`), click **Step through answers**, or launch a 1-click **Side by side** bake-off when asking 2 agents. *(Requires opt-in `examples/user-hub/`.)*
- **Pass Work On (`space-wall.pass`) & Pinned Goals (`space-wall.goal`):** Right-click any tile title or Lounge chip to **Set a goal…** (renders a quiet 1-line subtitle under the tile header) or **Pass work on…** (pulls recent output into an editable handoff box and routes it safely to another agent via `examples/user-hub/`).

### Recall & My Words (Local-First Search)
- **Instant Search & Scoped Tile Search:** Click **Search** in the titlebar (or the magnifying glass on any tile) to jump to live tabs via Quick Jump, or open **Recall** pre-scoped to that Space.
- **Grounded Evidence & MCP Parity:** Search approved local folders (Markdown, text, HTML, optional PDF/Office readers, code folders, and pinned public GitHub snapshots) using stdlib SQLite FTS5 plus optional local CPU MiniLM embeddings. Filter by `space:`, `source:`, `kind:`, `mind:`, `since:`, and `asof:`, verify passages against live files with **Read passage**, copy line-range citations, and expose identical read-only results to agents via `recall_search` and `recall_open` MCP tools.
- **My Words (`Ctrl+Shift+H`):** Strictly opt-in, on-device timeline of your terminal inputs across Codex, Claude Code, and Antigravity CLIs — unfold replies in place or jump back to the full conversation without exposing personal history to shared search or MCP.

### Signature Looks & Constellation Radar
- **Studio & Mission Control (`View ▾` or `space-wall.look`):** Switch between calm **Studio** chrome and high-contrast **Mission Control** amber accents in one click.
- **Constellation Radar (`View ▾ → Constellation` or `space-wall.sky`):** Full-screen dark night-sky starfield grouping every Space into a stable star cluster with faint connecting lines — idle stars stay dim, working stars twinkle, done stars glow green, and **blocked stars pulse warm amber with their name**. Press **`Tab` / `Shift+Tab`** (or arrow keys) to cycle waiting stars, **`Enter`** to jump straight into that terminal, or **`Esc`** to return to the wall.

### Calm Chrome, Window-Border Geometry & Companion Lounge
- **Icon-first titlebar & tile tools:** All live status (`working`, `● N needs you ▾`) sits on the left beside the brand, leaving the center open for window dragging (and a true-centered optional Titlebar Stage), while controls group cleanly on the right (`Search · Broadcast | Layout ▾ · View ▾ | + Space · Exit`, with Undo/Redo tucked into `Layout ▾`). On each tile, `+` sits right after the tabs and crisp 13 px tool icons mirror the bar (`Search · Broadcast · Board · Outline`).
- **New-tab YOLO mode (opt-in, off by default):** The New Tab picker includes an optional **YOLO** switch for launching autonomous agent tabs. It is **off by default** — turning it on can **disable sandboxing as well as approval prompts** (for example, on new Codex tabs), so enable it only in trusted workspaces.
- **Slim `8 px` window borders, magnetic snapping & 2D corners:** Drag any border to resize locally (staggered T-junctions couple only the minimal sub-region needed; hold **`Shift`** to drag the full chain; hold **`Alt`** to bypass `14 px` magnetic alignment snapping; double-click to even out 50/50; right-click for Swap / Even out / Merge). Grab any **4-way cross or T-junction corner** to resize X and Y simultaneously.
- **Floating `+ Space` docking card (`space-wall.add_space`):** Click **`+ Space`** (or drag any tile's title bar) to snap onto any tile (`Swap / Left / Right / Top / Bottom`) or any of the **4 outer canvas edges** with pixel-accurate translucent drop previews (`Esc` or off-canvas release cancels cleanly).
- **Compact Companion Lounge:** Calm ghost-pill **`All ▾`** (`All` / `Needs attention`), **`Sort ▾`** (`Space` / `A–Z` / `Status` / `MRU` / `LRU`), and **`≡ List`** Quick Jump controls sit beside horizontally scrolling companion chips with remote-machine dot tooltips (`space-wall.quick_jump`).
- **Resizable side panel, attention-aware `+N ▾` overflow & cross-machine Merge:** Drag the side panel from `280 px` to `75%` width (with opt-in `space-wall.panel_extra` tabs that clean up completely on `Exit`); tab strips budget dynamically per tile width and light up `+N ▾` when hidden tabs need you; `View ▾ → Merge` unifies same-named spaces across peered machines; `0 px` background mods stay mounted while Space Wall is active.

## Optional pure-UI extension slots (`shared(...)`)

Core `mods/space-wall/` stays 100% pure UI (`0 exec`, `0 network`). Any companion `0 px` Herdr mod can populate these optional slots — when unused, each stays completely hidden:

1. **User-as-Hub Helper (`space-wall.hub.*`):** Opt-in pure-JS **[examples/user-hub/](examples/user-hub/)** ([docs/USER-HUB.md](docs/USER-HUB.md)) enables **Broadcast** and **Pass Work On** via safe `hc send` / `hc read` (never `--force`, 6.5 s draft-protection timeout).
2. **Recall & My Words (`space-wall.search.*`, `mod.open:recall`):** Opt-in **[examples/recall/](examples/recall/)** and **[examples/my-words/](examples/my-words/)** ([docs/RECALL.md](docs/RECALL.md)) add local file & meaning search, MCP parity, and on-device input history.
3. **Ground Control Assistant & Local Chat (`space-wall.mayor.*`, `space-wall.comms`):** Opt-in **[examples/assistant-feed/](examples/assistant-feed/)** ([docs/ASSISTANT.md](docs/ASSISTANT.md)) connects Ground Control to Claude CLI, Codex CLI, Ollama, or any OpenAI-compatible endpoint, plus optional local `chat.jsonl` team notes & decisions.
4. **Per-Tile Embedded Views & In-Wall Side Panel (`space-wall.tile_views`, `space-wall.panel_extra`):** Publish up to 4 view entries `[{ id, label, mod }]` to swap any tile between its live terminal and embedded views (e.g., Kanban board or session outline) while isolating the hidden terminal from stray typing, or mount extra side-panel tabs strictly while Space Wall is active.
5. **Provider Quota, Titlebar Stage & Telemetry (`space-wall.quota`, `space-wall.stage`, `space-wall.telemetry`):** Optional bottom-right provider quota pill, silent visibility-gated titlebar pixel/ASCII flipbook stage, and whisper-thin 2 px context-window fill bars + CPU/RAM/GPU tooltips.

## Drive Space Wall from an agent or CLI

Any coding agent or script can open and reshape Space Wall directly through `herdr-app do` (even while the wall is closed, 1-step undoable):

```sh
# Open a 2x2 grid with four specific spaces in order
herdr-app do "space-wall.set:2x2:Compass,Trail%20API,Field%20Notes,Waypoints"

# Asymmetric layout with two agents from the same space side-by-side + an empty tile
herdr-app do "space-wall.set:2x2|1x1:Waypoints/Scout,Waypoints/Orion,Compass,Trail%20API,empty"

# Toggle looks, open Constellation radar, or run Answer Lap / Broadcast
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

Run `node --test mods/space-wall/grid.test.mjs`, `node --test examples/user-hub/helpers.test.mjs` (Node 18+), `python -B -m unittest discover -s examples/assistant-feed -p "test_*.py"`, `python -B -m unittest examples/recall/test_recall.py`, and `herdr-app check mods/space-wall`. Node and Python are only needed for tests or optional companions.

Built with Paul (`gorfian`) by a multi-agent crew: **Gale** (design, Space Wall implementation, saved presets, drag-and-drop docking, in-tile tabs, CLI orchestration, standalone assistant starter, vector UI icons, 24 original pixel-art cat sprites and v2.0 launch showcase), **Garry** (local/coupled border geometry, magnetic snapping, 2D corner intersections, opt-in pure-JS User Hub, Constellation keyboard focus, icon-first titlebar & visual polish, per-space Broadcast/Recall, Attention popover, 96 original companion sprites across Critters, Bots, Studio vector & Minimal geometric packs, and per-agent/local custom avatar support), **Conrad** (User-as-Hub UI, Mission Control look, Constellation radar, UI declutter, floating `+ Space` docking UI, slim 8 px borders, resizable side panel, per-tile embedded views, stress testing and visual design system), **Odin** (Recall local-first search & My Words timeline, codebase simplification, concurrency/restore/focus correctness audits and independent security/privacy release verification), **Oberon** & **Oren** (deterministic release packaging, CI/packager parity, security/privacy review and isolated Linux QA), **Garrett** (independent review, native `hc()`/timeout audit, cross-machine peered tile stress testing and Linux verification), **Cedric** & **Casper** (v2.0 UI/UX & titlebar design critique, Constellation spec, structured baton handoffs, companion cockpit outline, viewer & Kanban board polish), **Griffin** (real ConPTY draft/blocked guard verification and live QA playtesting), **Orion** & **Colby** (Recall Windows verification and held-out search evaluation), **Ferry** (Apple Silicon macOS field verification), and **Quincy, Colette & Olaf** (forgetting/freshness specs, in-place UX, donor-weight restoration and edge-case review).

The layout swap and grid math build on Víctor Falcón's [agent-wall](https://github.com/victor-falcon/herdr-mods). See the [MIT license](LICENSE).
