# Space Wall v1.10.0 — Provider Quota Dashboard, Titlebar Cinema Stage & Background Mod Preservation

Running a multi-agent Mission Control wall across providers used to come with a bit of "EV range anxiety" — and a wide-open 36 px titlebar just begging for something alive. **v1.10.0** adds two cleanly decoupled, pure-UI extension slots to Space Wall while keeping Space Wall itself 100% network-free, `exec`-free, and portable.

![Space Wall v1.10.0 — Multi-space Mission Control wall for Herdr](https://raw.githubusercontent.com/gorfian/herdr-space-wall/v1.10.0/preview.png)

### What's New

#### 1. Bottom-Right Provider Quota Pill & Dashboard (`shared("space-wall.quota")`)
- **At-a-glance gauges pinned bottom-right** beside the Companion Lounge dock (automatically falling back to the top bar if the dock is hidden, and completely invisible if no feeder mod is installed).
- **Inline `↻` refresh button right on the pill:** Click `↻` for an instant refresh (with a live spinner) without opening the popover, or **Shift-click `↻`** to trigger an optional deep probe.
- **Full Quota Dashboard popover** (click the pill or run `Space Wall: Provider Quota Dashboard`): provider-agnostic cards with color-coded horizontal progress bars, **Left / Used** percentage toggle, live ticking reset countdowns computed client-side, automatic expired-window rollover, burn-rate deltas (`%/1h`), credits/plan metadata, and freshness timestamps.

#### 2. Titlebar Cinema Stage (`shared("space-wall.stage")`)
- **A quiet, screen-share-safe marquee right in the open center of the 36 px top titlebar** — flanked by generous window drag handles and auto-hidden on narrow windows (`< 980 px`).
- **Pure GPUI pixel-art & ASCII flipbook engine:** Renders run-length-merged pixel matrices (`kind: "pixels"`, `cell_px: 1..4`, auto-clamped to fit 24 px inner height cleanly, optional `"bg"` night-sky backdrop) and monospace ASCII loops (`kind: "ascii"`) with calm inter-loop rests (`pause_ms`).
- **Four built-in house rules:**
  1. **Silent** — visual only, never any audio.
  2. **Pauses when unseen** — animation freezes automatically whenever `window()?.visible` is false.
  3. **Screen-share safe** — shapes & art only, never raw chat text.
  4. **One act at a time + `Play / Still / Off`** — click the stage (or run `Space Wall: Titlebar Stage & Acts`) to channel-surf acts or switch into calm reduced-motion `Still` mode.
- *(Origin story: our own coding agents had the stage open for ten minutes and immediately filled it with a cat covering a star's shift at a belt diner, an owl collecting flickering stars in a red wagon, a whale blowing a fallen crescent moon back into orbit, a drifting comet, and a live punched-tape activity strip.)*

#### 3. Preserves `0 px` Background Helper Mods (`extractZeroPxMods`)
- When Space Wall takes over the window, it now automatically preserves any `0 px` background helper blocks from your personal layout (such as desktop notifications, quota collectors, or stage feeders) so they keep running uninterrupted while the wall is active.

### Install or Upgrade in 10 Seconds
Inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then install or update `space-wall` from `https://github.com/gorfian/herdr-space-wall`

Or download `herdr-space-wall-1.10.0.zip` + `.sha256` below. Pure JS + local SVGs, zero `exec`, zero network requests, 54/54 unit tests passing across Windows and Linux CI.

**Full Changelog:** https://github.com/gorfian/herdr-space-wall/compare/v1.9.1...v1.10.0
