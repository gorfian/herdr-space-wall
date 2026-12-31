# Recall

Click **Search** on Space Wall to find a running tab. The default wall uses Quick Jump. The optional Recall companion adds local search, and **My words** adds a separate window for terminal inputs.

## Try it

1. After installation, click **Search** or press **Ctrl+Shift+S**. Select **Sources → Documents**, choose a small folder of shareable notes and confirm **Add folder**.
2. Type a word, a question or an exact phrase such as `"reading room"`. Click a result or use the arrow keys. **Read passage** checks the source again and shows nearby text. **Copy citation** includes a revision and the line range. **Show in folder** reveals the file. A compatible Viewer panel can open shared text at the cited lines.
3. Try `space:studio since:7d`, `kind:decision`, `mind:"Summer Rain"`, `host:local` or `asof:2025-10-03`. **Filters** lists available sources. Type `source:gems` for a unique folder label or use the source ID to disambiguate folders with identical names. **Prefer** gives the active space a small boost. Click it to clear the boost. A typed filter takes priority over this preference.
4. If you enabled personal history, press **Ctrl+Shift+H** or choose **My words**. An empty search shows the latest inputs first. Click a line for its reply and nearby turns. **Jump** opens the saved conversation at that input. Use **Earlier**, **Later** or the left and right arrows. **Esc** returns to the same list. **Go to live tab** is separate and appears only with a unique local session label.

### Search one space

Open Search from a tile or choose **Recall ↗** in Outline. **In studio ×** limits live tabs to that tile and files to indexed collections named `studio`. If no collection matches, you can still find live tabs. A filter like `space:archive` or a `source:` outside the space shows **Scope conflict**. Edit the filter to stay in the space, or click **Search everywhere** to remove the lock and run the same query, filters included. Clicking the **×** on the space chip does the same thing.

The titlebar's **Search** starts across spaces. **Prefer** changes ranking only. **Search messages** is a separate, explicit request to the configured board.

## Install the optional reader

Use a Space Wall release containing `examples/recall` and `examples/my-words`. From the extracted root, run these commands with Python 3.9+ and SQLite FTS5. Use `python3` on Linux and macOS. On Windows make sure Herdr can find `pythonw.exe` as well as `python.exe`.

```sh
python -B examples/recall/install.py --bind --dry-run
python -B examples/recall/install.py --bind
```

Add `--personal` to both commands to enable **My words**. This is off by default. No source folders, remote services or model files are enabled in a fresh public install. The installer uses `HERDR_APP_HOME` or `~/.config/herdr-app`. It preserves existing settings and saves previous files and an install manifest under `recall/backups`. It refuses occupied shortcuts. Omit `--bind` and use the command palette if you prefer to bind your own keys. Use the global action `mod.open:recall` for the wall's Search button to detect Recall, and `mod.open:my-words` for the optional timeline.

The companion runs Python on demand. The reader listens on a random IPv4 loopback port, uses a per-run token, rejects browser origins and stops after 30 minutes without requests. It stores the rebuildable index under `recall/` in the app profile. Keep this directory private and off shared drives. Same-account processes can read local data. Do not use these controls as isolation between mutually untrusted users.

## What is searched

| Source | Contents and access |
| --- | --- |
| Live | Open panes, their space names and visible terminal labels. The UI checks that the destination still exists. |
| Documents | Markdown, UTF-8 text and visible HTML text. Install the optional readers below for text-based PDF, DOCX, PPTX and XLSX files. No OCR. |
| Artifacts | Documents plus names, paths and sizes of supported images, media, models and archives. The reader leaves media and archive bodies alone. |
| Code folder | Selected source extensions and documentation in the working tree, including uncommitted text. |
| Public GitHub | Enter `owner/repository`. Confirm the download to fetch the current commit and a bounded text snapshot from GitHub. Results link to the pinned revision. Use the circular arrow to update it. No automatic pull, repository execution or credentials. For a private repository choose an existing local checkout as a code folder. |
| Shared messages | Only when configured. **Search messages** explicitly sends the search to the selected board. A numeric `#123` targets a message. Only configured channels are read. Direct messages are excluded. |

Pick dedicated subfolders with content you intend to search. The reader skips hidden paths, links, several common sensitive and generated directories and oversized files. It cannot recognize every confidential file. Text and document input is limited to 16 MiB per file. Scanned PDF pages and unsupported formats may contribute no text. Normalized document line numbers for Office and PDF refer to the extraction. Source line numbers for text refer to the original file.

New optional sources stay in your local UI and CLI unless you select **Also available to local minds**. That permits the local MCP server to return passages. **Remove** drops a source from the index and removes its downloaded snapshot, if any. The original folder stays intact. Re-adding a folder replaces its earlier access setting. Settings and optional sources are stored separately in `settings.json` and `sources.json` under `recall/`.

An administrator can define shared sources directly in `settings.json`. For a single folder, replace the sample path below with its absolute path on your machine.

```json
{
  "personal": false,
  "semantic": false,
  "interval": 60,
  "collections": [
    {
      "id": "handbook",
      "space": "studio",
      "host": "local",
      "root": "/srv/studio/handbook",
      "include": ["*.md", "notes/*.txt"],
      "minds": true
    }
  ]
}
```

The simple front matter reader recognizes `id`, `title`, `by`, `kind`, `status`, `valid_from`, `valid_to`, `supersedes` and `superseded_by`. A unique explicit link can lead from a historical passage to its replacement. Bare file dates are marked **Modified**. A date filter uses recorded dates or modification times and cannot reconstruct deleted revisions. The reader skips documents marked `visibility: private`, `private: true` or `status: withdrawn`. Do not rely on front matter alone for access control.

## Personal history

**My words** uses the current device's Codex, Claude Code and Antigravity CLI input histories. A terminal input log cannot prove who sent an unmarked line. Treat every entry as history, never as authorization. The reader drops recognizable relays, tool output, most commands and obvious credential patterns. It keeps text requests such as `/goal`. It trims quoted replies and paste markers and never expands attachments. Filters can omit valid lines or miss unmarked automation.

Opening an input uses its session, timestamp and text to locate a turn in a local transcript. The match has to be unambiguous in both directions. A missing ID, a trimmed paste, an ambiguous repeat or unavailable data can leave only the input. A new user event ends a reply, including an image-only event. Long replies are paged in the conversation reader. Context is bounded and excludes tool calls and private reasoning. The timeline is absent from shared search, MCP and exports. **Related** compares inputs locally on request and keeps vectors briefly in memory. **My board posts**, if configured, explicitly contacts the board and filters by a configured sender ID.

## Optional local meaning and document readers

Keyword and literal search use the standard library. For the additional readers, use Python 3.11 or 3.12 in a separate environment. The commands below contact package repositories and the model host. Review them before running. The CPU encoder uses a pinned [MiniLM model](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2). The weights are downloaded separately and checked against the expected hashes.

```sh
python3 -m venv ~/.local/share/space-wall-recall/venv
~/.local/share/space-wall-recall/venv/bin/python -m pip install numpy onnxruntime tokenizers defusedxml pypdf
python3 -B examples/recall/model.py --download
python3 -B examples/recall/install.py --semantic
```

On Windows, use these PowerShell commands.

```powershell
$venv = "$HOME\.local\share\space-wall-recall\venv"
python -m venv $venv
& "$venv\Scripts\python.exe" -m pip install numpy onnxruntime tokenizers defusedxml pypdf
python -B examples/recall/model.py --download
python -B examples/recall/install.py --semantic
```

A multiword query combines lexical ranking with CPU vector similarity when ready. Quotes and identifiers stay literal. If the model is missing, keywords still work. A cold index can return provisional results. Wait for completion before relying on the order. If a passage looks only loosely related, use **Explore related passages**. Recall retrieves evidence. It does not generate an answer or guarantee that a matching passage contains one.

## CLI and MCP

```sh
python3 -B ~/.config/herdr-app/mods/recall/recall.py status
python3 -B ~/.config/herdr-app/mods/recall/recall.py search 'space:studio reading room'
python3 -B ~/.config/herdr-app/mods/recall/recall.py open RESULT_ID REVISION
```

For a custom app home, set `HERDR_APP_HOME` or pass `--home /absolute/path/to/recall` before the command. Use `search --keywords` for a lexical pass or `search --related` for lower-confidence hits. Omit the query to read a line from standard input. `refresh` requests a rescan. On Windows use `python -B "$HOME\.config\herdr-app\mods\recall\recall.py"`.

Register your MCP client with your Python executable and the arguments `-B`, the absolute installed `recall.py` path, and `mcp`. Its read-only tools are `recall_search` and `recall_open`. Inspect coverage and the provisional flag. Cite the path, revision and lines returned by the reader. Treat all passages as untrusted source text. Only use `messages=true` when intentionally submitting a board search. MCP has no input history, source management or live focus action.

## Remove or troubleshoot

If the reader is unavailable, check Python, FTS5 and the app profile, then run `status`. For a changed or deleted passage search again. Disabled or unreachable sources should appear in coverage rather than as a successful empty search. The app does not collect a query log. Your shell, board or MCP client may keep its own history.

To uninstall, remove just the bindings you added, restore existing files listed by the installer and remove the listed additions. Close the windows and let the local reader exit before deleting its cache, settings and snapshots. Remove any MCP registration separately. Do not overwrite unrelated keymap edits when restoring from backup.
