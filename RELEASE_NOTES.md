# Space Wall v1.12.0 — Window-Border Geometry, Floating `+ Space` Docking, Resizable Side Panel, Per-Tile Views & Standalone Assistant Starter

This release reimagines how Space Wall tiles move, snap, and resize — replacing seam toolbars with clean **8 px window borders**, magnetic snapping, 2D corner dragging, and a Windows 11 Snap / VS-style **floating `+ Space` docking card** — plus a freely resizable side panel, optional per-tile embedded views, and a zero-server standalone assistant + local chat starter (`examples/assistant-feed/`). Core `mods/space-wall/` stays **100% pure UI (`0 exec`, `0 network`)**.

![Space Wall v1.12.0 — Multi-space Mission Control wall for Herdr](https://raw.githubusercontent.com/gorfian/herdr-space-wall/v1.12.0/preview.png)

### What's New

#### 1. Window-Border Geometry, Magnetic Snapping & 2D Corner Dragging
- **Slim `8 px` borders (zero toolbar clutter):** Drag any horizontal or vertical border to resize just its local tile segment; on staggered T-junctions, Space Wall computes the minimal coupled guillotine closure and refactors the split tree losslessly with gap-calibrated 2-decimal precision (`< 0.5 px` drift).
- **Magnetic alignment snapping (`14 px`):** Dragging a border smoothly snaps to parallel borders in neighboring columns or rows with a thin alignment guide line — hold **`Alt`** to bypass snapping.
- **Simultaneous 2D corner dragging:** Grab any 4-way cross or T-junction intersection to move both X and Y axes smoothly at once (`Shift` still moves the full collinear chain; double-click evens out 50/50; right-click opens Swap / Even out / Merge).

#### 2. Floating `+ Space` Docking Card & Full-Canvas Drop Previews
- Replaced scattered seam and outer-edge `+` buttons with one clean top-bar **`+ Space`** button (`space-wall.add_space`).
- Drag the centered floating card — or any existing tile's title bar — over any tile (`Swap`, `Left`, `Right`, `Top`, `Bottom`) or any of the **4 outer canvas edges** (`Canvas Left / Right / Top / Bottom`) to see exact, pixel-accurate translucent landing-rect previews (with unavailable zones marked before drop). Release off-canvas or press **`Esc`** to cancel cleanly.

#### 3. Resizable Side Panel, Top-Bar `Viewer` Button & Narrow-Window Polish
- **Smooth side-panel resize handle:** Drag the left edge of the side panel freely from `280 px` up to `75%` of the window (persisted via `shared("space-wall.panel.width")`; double-click resets to `368 px`), paired with a dedicated top-bar **`Viewer`** toggle (`space-wall.viewer`).
- **Zoom-aware & narrow-window responsive:** Pointer/overlay coordinates and panel sizing cleanly respect Herdr UI zoom (e.g., `1.2x`), and the top bar automatically condenses to crisp icons on narrower windows so controls stay accessible.

#### 4. Optional Per-Tile Embedded Views (`shared("space-wall.tile_views")`)
- Companion `0 px` feeder mods can publish up to 4 view definitions (`[{ id, label, mod }]`) to `shared("space-wall.tile_views")` — completely hidden when unset.
- Each tile can switch between its live terminal tabs and registered embedded views (receiving `{ embedded: true, tileId, spaceId, spaceName, terminalId }`), keeping stray keyboard input off hidden terminals while preserving the active view across swaps, maximize/restore, and wall exit/re-entry.

#### 5. Standalone Major Tom Assistant & Optional Zero-Server Local Chat
- Added opt-in **`examples/assistant-feed/`** + **[docs/ASSISTANT.md](docs/ASSISTANT.md)** driven by a single `~/.config/herdr-app/space-wall-assistant.json` config (Python 3.10+ stdlib only, zero pip packages):
  - Connect Ground Control ("Major Tom") to **Claude CLI**, **Codex CLI**, **Ollama**, any **OpenAI-compatible HTTP endpoint** (API key via env var), or a custom command — with Windows `.cmd`/`.bat` shim support, allowlisted actions, and startup replay protection.
  - Enable optional **zero-server local chat & 1-click decisions (`chat.jsonl`)** polled via `readTextFile()` (`0 exec` while idle) to populate Space Wall's Studio inbox (`space-wall.comms`) without deploying a chat server.

#### 6. Hardening & Verification
- Guaranteed Herdr's `<= 16`-level JSON layout cap across depth-3 walls, embedded tile views, and `exitWall()` (unwrapping the wall's panel resize wrapper cleanly on exit).
- Pure JS + local SVGs, zero `exec`, zero network requests in `mods/space-wall/`, **74/74** `grid.test.mjs` unit tests, **4/4** `test_assistant_bridge.py` tests, and **11/11** release packager & privacy-gate tests passing across Windows and Linux.

### Install or Upgrade in 10 Seconds
Inside Herdr, tell your coding agent:
> Read `~/.config/herdr-app/AGENTS.md`, then install or update `space-wall` from `https://github.com/gorfian/herdr-space-wall`

**Full Changelog:** https://github.com/gorfian/herdr-space-wall/compare/v1.11.0...v1.12.0
