# Space Wall v1.13.1 — Always-Visible Tile View Tabs & Clean Resting Panel

A focused polish release fixing two rough edges reported after v1.13.0. Core `mods/space-wall/` remains **100% pure JS (`0 exec`, `0 network`, `<= 16` layout JSON depth)**.

### What's Fixed
- **Keep tile view buttons (`Board`, `Outline`, etc.) always visible on unfocused tiles:** Tile view pills published via `space-wall.tile_views` previously faded to `opacity(0)` alongside the tile window controls (`☐ ⧉ –`) whenever a tile lost focus or hover. They now stay cleanly visible in calm muted styling on every tile regardless of focus, and stay expanded as pills on slightly narrower tiles (`freeStripPx - viewPillsPx >= 150`) before collapsing to the compact views button.
- **Opt-in in-wall side panel slot (`space-wall.panel_extra`):** Companion mods can now inject extra side-panel tabs (such as Viewer, Outline, or Board) only while Space Wall is active — so exiting Space Wall restores Herdr's stock `Files` and `Changes` panel cleanly with zero leaked custom tabs.

### Verification
- **81/81** `mods/space-wall/grid.test.mjs` unit tests, **6/6** `examples/user-hub/helpers.test.mjs`, **4/4** `examples/assistant-feed/test_assistant_bridge.py`, and **11/11** release packager & privacy-gate tests passing on Windows (Node 22) and Linux (Node 18).
- Isolated Win32 mouse + keyboard QA verified unfocused tile `Board` / `Outline` visibility across side-by-side tiles, embedded tile view rendering, and clean `Exit` restoring stock `Files` + `Changes` (`<= 16` JSON depth, `0` errors).

### Install or Upgrade in 10 Seconds
Inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then install or update `space-wall` from `https://github.com/gorfian/herdr-space-wall`

**Full Changelog:** https://github.com/gorfian/herdr-space-wall/compare/v1.13.0...v1.13.1
