# Optional User-as-Hub Starter (`examples/user-hub/`)

Space Wall's core mod (`mods/space-wall/`) is **100% pure UI (`0 exec`, `0 network`)** — it never runs shell commands on its own.

If you run 4–12 coding agents solo without a chat server or BBS and want **one-click User-as-Hub workflows** directly from Space Wall, drop in this **pure JavaScript (zero Python, zero servers)** companion mod:

- **Ask Many (`User → N`):** Select any subset of tiles (or all idle agents), write one prompt with optional `{name}` and `{space}` placeholders, review the explicit recipient checklist, and dispatch cleanly to every target at once.
- **Answer Lap (`N → User`):** Step through agents waiting on you (longest-waiting first), peek at the last few clean lines of output, and reply or jump straight into their real terminal.
- **Pass the Baton (`A → User → B`):** Pull Agent A's recent terminal output into an editable preview and hand it off to Agent B with sender attribution — zero manual copy-paste.

## Safety Guarantees

- **Never uses `hc send --force` (and cancels waiting sends at 6.5 s):** Herdr's native draft protection and blocked-permission dialog guard stay 100% intact. If a target terminal is waiting on an approval prompt or has an unfinished user draft, `user-hub` cancels cleanly before pasting (zero ghost delivery) and reports why so you can focus its tile directly.
- **Pure JS with zero Python, zero servers, zero network, zero AI tokens:** Broadcasts run in parallel across up to 16 targets (`0` calls while idle).
- **No code corruption:** `{name}` / `{space}` placeholders expand single-pass in `broadcast` only — replies and Pass-the-Baton relays preserve code literals verbatim.
- **No restart replay:** Seeds the last processed request on startup so restarting Herdr never resends your previous broadcast or handoff.

## Setup (60 Seconds)

1. Copy `examples/user-hub/` (`mod.json`, `main.js`, `helpers.js`) to `~/.config/herdr-app/mods/space-wall-user-hub/` (Windows: `%USERPROFILE%\.config\herdr-app\mods\space-wall-user-hub\`).
2. Verify it passes Herdr's check:
   ```bash
   herdr-app check ~/.config/herdr-app/mods/space-wall-user-hub
   ```
3. Add a `0 px` block to your layout's root children (Space Wall automatically preserves `0 px` helper mods when toggling on/off):
   ```json
   {
     "id": "space-wall-user-hub",
     "type": "block",
     "size": { "px": 0 },
     "content": { "mod": "space-wall-user-hub" }
   }
   ```
4. Reload Herdr — Space Wall detects `shared("space-wall.hub.ready")` automatically and unlocks **Ask Many**, **Answer Lap Peek**, and **Pass the Baton**.
