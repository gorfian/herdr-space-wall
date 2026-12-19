# Space Wall v1.11.0 — Ground Control ("Major Tom"), Visit/Compare, Attention Triage, Constellations & Per-Agent Telemetry

We went on a scout across the 25 most popular Herdr layouts and mods, stole the sharpest workflow ideas in the ecosystem, and combined them with a brand-new **Ground Control ("Major Tom")** floating copilot — all while keeping Space Wall **100% pure UI (`0 exec`, `0 network`)** with clean `shared(...)` slots for optional feeders!

![Space Wall v1.11.0 — Multi-space Mission Control wall for Herdr](https://raw.githubusercontent.com/gorfian/herdr-space-wall/v1.11.0/preview.png)

### What's New

#### 1. Ground Control — Floating Copilot ("Major Tom") (`space-wall.mayor`)
- Open from the top-bar **Mayor** pill or bind a hotkey (e.g. `Ctrl+Shift+G`): a crisp mini-chat copilot with a customizable Mayor name & selfie avatar (`shared("space-wall.mayor.profile")`) and one-click quick chips (`2×2`, `3×2`, `Focus`, `Jump`, `Files`, `Quota`, `← Back`).
- **Zero-latency instant commands (`<5 ms`, 0 tokens):** Type `2x2`, `3x2`, `focus`, `visit <name>`, `compare A B`, `back`, `keep`, `dark`/`light`, `cats`/`bots`/`studio`, `stage <act>`, `star <query>`, `settle/snooze/pin <name>`, `files`, `jump`, or `save <preset>` and press Enter — Major Tom handles it immediately!
- **Optional Fast-LLM upgrade:** Plug in any `0 px` feeder mod watching `shared("space-wall.mayor.req")` to route free-form natural language to your preferred fast local or cloud model, executing returned safe Space Wall actions cleanly.

#### 2. Non-Destructive Interruptions: Visit → Back & Compare Two
- **Visit → Back:** Right-click any Lounge chip (or tell Ground Control `visit <name>`) to temporarily borrow an empty or focused tile without wrecking your split arrangement. One click on **`← Back`** in the top bar restores your exact prior layout, split weights, maximize state, and focus (or click **`Keep`** to lock it in).
- **Compare Two:** Right-click any Lounge chip → **Compare 50/50 with focused** (or type `compare A B` in Ground Control) to put any two agents — even two tabs in the same space — side-by-side at 50/50, then hit **`← Back`** to return!

#### 3. Attention Triage, 2s `done`-Debounce & "Since You Left"
- Right-click any Lounge chip to **Settle (`✓`)** (hides from Attention until the agent's next turn or `blocked`), **Snooze 15m**, **Pin (`★`)**, or **Mark Unread**.
- **2-second `done`-debounce:** Brief pauses between tool calls no longer flash false "done" badges.
- **Since You Left (shapes only, screen-share safe):** Whenever Herdr is hidden/minimized and an agent's status changes while you're away, its tab wears a quiet unread dot until you focus it.

#### 4. Sticky Quick Jump, Constellations, Letter Jump, Focus History & In-Wall Files
- **Sticky Quick Jump selection:** Quick Jump now pins your arrowed highlight to stable `entry.key` so live urgency reorders never launch the wrong agent on Enter.
- **Constellations (`★ Star`):** Star any Quick Jump query (e.g. `needs you` or a repo name) to light up little `★` markers across every matching tab and Lounge chip without moving a single tile (`Esc` or click pill to clear).
- **Letter Jump (`space-wall.jump`):** Shows machine-colored single-letter station keys (`A`–`L`) for every visible tile — 1 keystroke jumps straight there.
- **In-Wall `Files / Changes` Drawer (`Files` button / `space-wall.files`):** Slide Herdr's native Files or Changes panel open right beside Space Wall without exiting!
- **Focus Back / Forward (`space-wall.back` / `.forward`):** Browser-style navigation ring across recently visited terminals (auto-skipping closed panes).

#### 5. Per-Agent Context Bars & Machine Vitals (`shared("space-wall.telemetry")`)
- Optional `0 px` telemetry slot rendering whisper-thin **2 px context-window fill bars** (amber ≥75%, red ≥90%) and sub-agent pips (`+N`) under agent tab pills & Lounge chips, plus live **CPU / RAM / GPU / temp** readouts on machine chips.

### Install or Upgrade in 10 Seconds
Inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then install or update `space-wall` from `https://github.com/gorfian/herdr-space-wall`

Pure JS + local SVGs, zero `exec`, zero network requests, **61/61** unit tests passing across Windows and Linux CI.

**Full Changelog:** https://github.com/gorfian/herdr-space-wall/compare/v1.10.0...v1.11.0
