# Standalone Assistant ("Major Tom") & Local Chat Guide

Space Wall itself (`mods/space-wall/`) is 100% pure UI — zero `exec`, zero network, zero accounts. Its built-in Ground Control popup (`space-wall.mayor`) already runs instant, zero-token layout commands (`2x2`, `3x2`, `visit <name>`, `compare A B`, `dark`/`light`, `save <preset>`, `star <query>`, `help`).

If you also want:
1. **Free-form AI Q&A & workspace control** inside the Ground Control popup, and/or
2. **Lightweight team notes & 1-click decisions** without deploying a chat server or Zulip,

use the optional starter mod in `examples/assistant-feed/` configured by a single JSON file.

## 1. Install the optional `assistant-feed` mod

1. Copy `examples/assistant-feed/` into your Herdr app's `mods/assistant-feed/` folder (`~/.config/herdr-app/mods/assistant-feed` on Linux/macOS, or `%USERPROFILE%\.config\herdr-app\mods\assistant-feed` on Windows).
2. Copy `examples/assistant-feed/space-wall-assistant.example.json` to `~/.config/herdr-app/space-wall-assistant.json`.
3. Add one `0 px` block anywhere in your personal layout (for example, inside the root `column` of `layouts/space-wall.json`):

```json
{
  "id": "assistant-feed",
  "type": "block",
  "size": { "px": 0 },
  "resizable": false,
  "content": { "mod": "assistant-feed" }
}
```

4. Check the mod: `herdr-app check ~/.config/herdr-app/mods/assistant-feed`.

## 2. Choose an LLM backend (`space-wall-assistant.json`)

> **Choose the destination before enabling the helper.** The example selects the Claude CLI. Set `backend.type` to `"none"` for built-in commands without an AI backend. A free-form request sends your prompt and a workspace snapshot to the configured backend. The snapshot can include space and machine names, agent labels, terminal addresses and statuses, quota percentages and stage IDs. Prompts and replies can appear in shared mod state. The local bridge receives the request as a Base64 command argument, which local process tools can read. Keep private information out of requests.

Set `backend.type` to whichever tool you already use (Python 3.10+ stdlib only, zero extra packages):

- **Claude CLI:** `"type": "claude", "model": "haiku"` (runs `claude -p --output-format text`)
- **Codex CLI:** `"type": "codex", "model": ""` (runs `codex exec -`)
- **Ollama CLI:** `"type": "ollama", "model": "llama3.2"` (runs `ollama run <model>`)
- **OpenAI-compatible HTTP (LM Studio, Ollama HTTP, vLLM, cloud APIs):**
  ```json
  "backend": {
    "type": "openai_compat",
    "api_url": "http://127.0.0.1:11434/v1/chat/completions",
    "model": "llama3.2",
    "api_key_env": ""
  }
  ```
  For a local server that needs no authentication, leave `api_key_env` blank or omit it. If upgrading from an earlier example, clear any inherited `"api_key_env": "OPENAI_API_KEY"` entry in your local configuration. Existing files retain that setting.

  For an authenticated service, set `api_url` to its final HTTPS endpoint and `api_key_env` to the **name** of the environment variable holding that service's key. Keep the key itself out of the JSON file. Only the named variable supplies a bearer token. The helper refuses redirects. If the service has moved, verify the new destination before updating the URL.
- **Custom command:** `"type": "custom", "command": ["my-helper", "--json"]` (receives prompt on stdin, prints plain text or `{"reply": "...", "actions": [...]}` on stdout).
- **Disable LLM backend (local commands + optional chat only):** `"type": "none"`.

## 3. Optional Basic Local Chat & Decisions (zero server, zero Zulip)

For solo users or small multi-agent workflows who want a lightweight note feed and 1-click approval buttons right inside Space Wall's Studio pill, enable `local_chat` in `space-wall-assistant.json`:

```json
"local_chat": {
  "enabled": true,
  "path": "~/.local/share/herdr-space-wall/chat.jsonl",
  "title": "Team Notes & Decisions",
  "actor": "Me",
  "poll_ms": 3000
}
```

Point `path` at a synced folder (Syncthing, Dropbox, iCloud, or an NFS/SMB mount) if you want notes shared across machines. `assistant-feed` reads the file with `readTextFile()` (**zero subprocess spawns while idle**) and renders open decisions and recent notes in Space Wall's Studio popup.

Any agent or terminal script can post a note or request a 1-click decision:

```sh
# Post a status note
python3 ~/.config/herdr-app/mods/assistant-feed/assistant_bridge.py post \
  --sender Nova --space api "All 42 integration tests passed."

# Request a 1-click decision in Space Wall's Studio popup
python3 ~/.config/herdr-app/mods/assistant-feed/assistant_bridge.py ask-decision \
  --space api --by Nova --title "Deploy v1.2?" --options "Approve,Defer" \
  --summary "Migration tested on staging."

# Inspect current open decisions and recent notes
python3 ~/.config/herdr-app/mods/assistant-feed/assistant_bridge.py tail
```

Clicking an option or `✓` inside Space Wall's Studio popup appends a `decision_resolved` or `ack` line back to `chat.jsonl`.

## 4. Shared-state protocol reference (`shared(...)`)

If you prefer writing your own feeder mod in JS, Rust, or Python, Space Wall reads and writes these neutral keys:

- `space-wall.mayor.profile`: `{ name, shortName, role, avatar, backendReady }`
- `space-wall.mayor.req`: `{ id, prompt, context, at }`
- `space-wall.mayor.res`: `{ id, reply, actions, at }`
- `space-wall.mayor.busy`: `{ busy, id, at }`
- `space-wall.comms`: `{ title, studio_url?, actor?, open_decisions, recent_messages, active_leases, flight }`
- `space-wall.comms.action`: `{ type: "refresh" | "decide" | "ack", id?, option?, by?, actor?, at }`
- `space-wall.panel.width`: side panel width in logical px (`null` = default `368`)
- `space-wall.tile_views`: optional array of up to 4 per-tile embedded views `[{ id, label, mod }]`
- `space-wall.viewer.target`: file target object for an optional side-panel viewer
- `space-wall.search.request` / `space-wall.search.result`: optional Quick Jump external search hooks
