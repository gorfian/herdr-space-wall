# Space Wall v2.0.0 — Icon-First Control Room, Attention Popover, Broadcast & Recall

A major milestone release reimagining Space Wall as a crisp, icon-first multi-agent command deck — while keeping core `mods/space-wall/` **100% pure JS (`0 exec`, `0 network`, `<= 16` layout JSON depth, 100% reversible `Exit`)**.

![Space Wall 2.0 showcase](https://raw.githubusercontent.com/gorfian/herdr-space-wall/v2.0.0/demo.gif)

### What's New in 2.0

- **Redesigned Icon-First Titlebar & Tile Chrome:**
  - Keeps all live status (`◌ N working` + clickable `● N needs you ▾`) together on the left beside the brand and leaves the center wide open for window dragging and a true-centered Titlebar Stage, while moving action controls into cleanly divided right-hand groups (`Search · Broadcast | Layout ▾ · View ▾ | + Space · Exit`, with Undo/Redo tucked into `Layout ▾` so buttons never shift sideways) and adding 6 custom vector icons (`board`, `broadcast`, `layout`, `outline`, `search`, `sliders` — 19 crisp UI icons total).
  - Mission Control square radii (`r = mission ? 2 : 6`) now apply across the titlebar as well as tiles; tile `+` (new tab) sits right after the tab strip, followed by always-visible icon-only tile tools mirroring the titlebar (`Search · Broadcast · Board · Outline`).
- **Attention Popover (`● N needs you ▾` / `Finished`):**
  - Click the live attention badge to inspect waiting agents grouped clearly into **Blocked** and **Finished**, jump straight to any terminal, run an **Answer Lap**, or clear finished alerts in one click with **Mark all read**.
- **Broadcast (Global & Per-Space, up to 256 Agents):**
  - Evolved **Ask Many** into **Broadcast**, available both globally from the titlebar and pre-scoped to any single Space right from its tile header or context menu (always opening a fresh space-scoped composer).
  - Supports up to 256 recipients (with a clear safety warning above 16 and per-machine concurrency caps), `{name}` / `{space}` placeholders, live reply tracking (`● 3/3 answered`), **Step through answers**, and 1-click **Side by side** compare — while protecting blocked prompts and unfinished human drafts via opt-in `examples/user-hub/` (and distinguishing unreachable/SSH peer errors cleanly from draft-protection skips).
- **Recall & My Words (Opt-In Local-First Search, `docs/RECALL.md`):**
  - No central server required: Recall starts a token-protected local loopback reader on demand; shared message search and public GitHub imports are explicit opt-ins.
  - Clicking **Search** in the titlebar (or the magnifying glass on any tile) opens Quick Jump out of the box and upgrades seamlessly into **Recall** when installed.
  - Search approved local folders (Markdown, text, HTML, optional PDF/Office readers, code folders, and pinned public GitHub snapshots) with stdlib SQLite FTS5 + optional local CPU MiniLM embeddings, `space:` / `source:` / `kind:` / `mind:` / `since:` / `asof:` filters, scope-conflict safety, live-verified **Read passage**, **Copy citation**, and read-only CLI & MCP tools (`recall_search`, `recall_open`).
  - Opt-in **My Words** (`Ctrl+Shift+H`) gives you a strictly on-device timeline of your terminal inputs across Codex, Claude Code, and Antigravity CLIs — unfold replies in place or jump back to the conversation without exposing personal history to shared search or MCP.
- **Upgraded Companion Lounge & Opt-In New-Tab YOLO Toggle:**
  - Replaced crowded filter buttons with calm ghost-pill **`All ▾`** (`All` / `Needs attention`), **`Sort ▾`** (`Space` / `A–Z` / `Status` / `MRU` / `LRU`), and **`≡ List`** Quick Jump controls alongside remote-machine dot tooltips, 5 switchable companion art packs (120 original SVGs), and local custom agent selfies.
  - Added an opt-in **YOLO** launch toggle in the New Tab picker (strictly **off by default**; enabling it can disable sandboxing as well as approval prompts on new Codex tabs — use only in trusted workspaces).
- **In-Wall Side Panel Slot (`space-wall.panel_extra`):**
  - Companion mods can mount extra side-panel tabs strictly while Space Wall is active, guaranteeing `Exit` restores Herdr's stock `Files` + `Changes` panel cleanly.

### Verification
- **85/85** `mods/space-wall/grid.test.mjs`, **7/7** `examples/user-hub/helpers.test.mjs`, **6/6** `examples/assistant-feed/test_assistant_bridge.py`, **41/41** `examples/recall/test_recall.py`, **10/10** Recall overlay tests, and **15/15** `test_package_space_wall.py` passing on Windows and Linux.
- `.github/scripts/verify_repo.py` passed (`178` release files, `139` SVGs validated, `0` errors), with deterministic local/CI ZIP parity and clean extraction + `herdr-app check mods/space-wall` verified on Windows & Linux.
- Hermetic visual QA across **Mission Control** & **Studio** (light & dark), peered cross-machine tiles, Attention popover, Broadcast, Recall, Constellation radar, and clean `Exit` restoration (`<= 16` layout JSON depth).

### Install or Upgrade in 10 Seconds
Inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then install or update `space-wall` from `https://github.com/gorfian/herdr-space-wall`

*(If upgrading from v1.x: click **Exit** first so your resting layout is saved cleanly, then update `mods/space-wall` and `layouts/space-wall.json`.)*

**Full Changelog:** https://github.com/gorfian/herdr-space-wall/compare/v1.13.1...v2.0.0
