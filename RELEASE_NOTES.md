# Space Wall v1.13.0 — Ask Many, Answer Lap, Pass Work On, Mission Control Look, Constellation Radar & Top-Down UI Declutter

**Talk to all your agents at once. See every answer side by side.**

This release turns Space Wall into a standalone **User-as-Hub** control room — no chat server required — pairs it with a bold **Mission Control** look and full-screen **Constellation** night-sky radar, and performs a top-down UI/UX declutter so the wall feels calmer and sharper than ever. Core `mods/space-wall/` stays **100% pure JS (`0 exec`, `0 network`)**; terminal broadcasting and handoff live in the opt-in pure-JS **`examples/user-hub/`** helper.

![Space Wall v1.13.0 — Ask Many, Constellation Radar, and + Space Docking](https://raw.githubusercontent.com/gorfian/herdr-space-wall/v1.13.0/demo.gif)

### What's New

#### 1. Standalone User-as-Hub Workflows (`examples/user-hub/` + Pure-UI Core)
- **Ask Many (`space-wall.ask`) + Side-by-Side Bake-off:** Tick exact recipients or use 1-click quick picks (`On the wall`, `Not busy`, `Everyone`, `None` — blocked agents are visibly disabled so you never answer a permission prompt by mistake), write one prompt with `{name}` / `{space}` placeholders, watch answers land live (`● 3/3 answered`), click **Step through answers**, or click **Side by side** when asking two agents for an instant 50/50 comparison.
- **Answer Lap (`space-wall.next_attention`):** Click top-bar **`● N needs you`** to step through waiting agents longest-wait first right in their real terminals. Never auto-advances while you type; off-wall agents temporarily borrow a tile and restore cleanly when you finish. Works out of the box with zero helper mods.
- **Pass Work On (`space-wall.pass`) & Per-Tile Pinned Goals (`space-wall.goal`):** Right-click any tile title or Lounge chip to pin a 1-line goal subtitle under the tile header or hand off the agent's latest output (editable before sending) to another agent.
- **Zero-server, draft-safe pure-JS helper (`examples/user-hub/`, [docs/USER-HUB.md](docs/USER-HUB.md)):** Runs parallel `hc send --json` / `hc read` (never `--force`) with a 6.5 s draft-protection timeout so unfinished human drafts and blocked prompts are never typed into, zero Python required.

#### 2. Signature Looks & Constellation Night-Sky Radar
- **Mission Control Look (`View ▾` or `space-wall.look`):** High-contrast amber focus accents and crisp tile framing alongside the calm default **Studio** look.
- **Constellation Radar (`View ▾ → Constellation` or `space-wall.sky`):** Full-screen dark night-sky starfield grouping every Space into a stable star cluster with faint connecting lines — idle stars stay dim, working stars twinkle, done stars glow green, and blocked stars pulse warm amber with their name. Press **`Tab` / `Shift+Tab`** (or arrow keys) to highlight waiting stars, **`Enter`** to jump straight into that terminal, and **`Esc`** to return to the wall.

#### 3. Top-Down UI/UX Declutter
- Removed the unexplained bottom-right Decisions pill, retired the legacy `Arrange` modal (fully superseded by slim `8 px` borders, magnetic snapping, 2D corners, and floating `+ Space`), moved `Agent spaces / All` into `View ▾`, dropped static tile counts and Lounge clutter, faded tile action buttons (`☐ ⧉ –`) until hover or focus, and hid optional assistant buttons when no backend is connected.

#### 4. Bug Fixes (from v1.12.0)
- **Fixed off-wall Visit with an open side panel:** `buildVisitState` previously stored the wrapper result object where the tile tree belonged, causing a runtime error whenever visiting an off-wall agent while the side panel was open (regression test added).
- **Fixed Lounge "Settle" auto-wake:** Settled agents now wake up cleanly the next time they finish or block, and repeated Settle toggles work reliably.

#### 5. Verification
- **81/81** `mods/space-wall/grid.test.mjs` unit tests, **6/6** `examples/user-hub/helpers.test.mjs` unit tests, **4/4** `examples/assistant-feed/test_assistant_bridge.py` tests, and **11/11** release packager & privacy-gate tests passing on Windows (Node 22) and Linux (Node 18).
- Real Win32 mouse + keyboard computer-use QA verified Constellation `Tab`/`Enter`/`Esc`, Goal input, Ask Many broadcast + blocked-agent protection, Pass Work On, Answer Lap, Mission Control look, and `Exit` (`<= 16` JSON depth, `0` errors).

### Install or Upgrade in 10 Seconds
Inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then install or update `space-wall` from `https://github.com/gorfian/herdr-space-wall`

**Full Changelog:** https://github.com/gorfian/herdr-space-wall/compare/v1.12.0...v1.13.0
