"""Install the optional Recall companion from a Space Wall release. Never replaces the layout."""

from __future__ import annotations

import argparse
import datetime
import json
import os
import stat
import tempfile
from pathlib import Path

PACKAGE = Path(__file__).resolve().parent
PYTHON_FILES = ("board.py", "catalog.py", "indexer.py", "model.py", "personal.py", "sources.py", "recall.py")
UI_FILES = ("client.js", "main.js", "mod.json")
APP = Path(os.environ.get("HERDR_APP_HOME") or Path.home() / ".config/herdr-app")


def atomic(target, data):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    old_mode = stat.S_IMODE(target.stat().st_mode) if target.is_file() else 0o600
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as stream:
            tmp = Path(stream.name)
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        tmp.chmod(old_mode)
        os.replace(tmp, target)
    finally:
        if tmp:
            tmp.unlink(missing_ok=True)


def encoded(settings):
    return (json.dumps(settings, ensure_ascii=False, indent=2) + "\n").encode()


def keymap(data, personal, retire_jump=False):
    config = json.loads(data) if data else {}
    bindings = config.setdefault("global", {})
    desired = {"ctrl-shift-s": "mod.open:recall"}
    if personal:
        desired["ctrl-shift-h"] = "mod.open:my-words"
    for key, action in desired.items():
        for mode, group in config.items():
            if not isinstance(group, dict):
                raise ValueError("Unknown keymap format")
            if key in group and group[key] != action:
                raise ValueError("Shortcut already bound in " + mode + ": " + key)
        bindings[key] = action
    if retire_jump and bindings.get("ctrl-shift-j") == "space-wall.jump":
        del bindings["ctrl-shift-j"]
    if data and config == json.loads(data):
        return data
    return encoded(config)


def deploy(home, changes, dry=False):
    home = home.resolve()
    before = {}
    todo = {}
    for rel, content in changes.items():
        p = home / rel
        if not p.is_relative_to(home) or ".." in Path(rel).parts or p.resolve() != p:
            raise ValueError("Refusing a linked or unscoped destination")
        old = p.read_bytes() if p.exists() else None
        if old != content:
            before[rel] = old
            todo[rel] = content
    if not todo or dry:
        return list(todo), None
    changed = home / "recall" / "backups" / datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    for key, data in before.items():
        if data is not None:
            atomic(changed / key, data)
    atomic(
        changed / "install.json",
        encoded(
            {
                "updated": [key for key in todo if before[key] is not None],
                "added": [key for key in todo if before[key] is None],
            }
        ),
    )
    written = []
    try:
        for key, data in todo.items():
            path = home / key
            if (path.read_bytes() if path.exists() else None) != before[key]:
                raise RuntimeError("Destination changed during install")
            atomic(path, data)
            written.append(key)
    except Exception:
        for key in reversed(written):
            target = home / key
            if target.read_bytes() == todo[key]:
                if before[key] is None:
                    target.unlink()
                else:
                    atomic(target, before[key])
        raise
    return list(todo), changed


def install(
    home,
    profile=None,
    *,
    personal=False,
    semantic=False,
    bind=False,
    retire_jump=False,
    engine_only=False,
    extra=None,
    dry=False,
):
    home = home.expanduser().resolve()
    if not dry:
        (home / "recall").mkdir(parents=True, exist_ok=True, mode=0o700)
    cfg = home / "recall/settings.json"
    data = json.loads(cfg.read_bytes()) if cfg.is_file() else dict(profile or {"collections": []})
    data.setdefault("personal", False)
    data.setdefault("semantic", False)
    if personal:
        data["personal"] = True
    if semantic:
        data["semantic"] = True
    changes = {}
    if not cfg.exists() or personal or semantic:
        changes["recall/settings.json"] = encoded(data)
    for filename in PYTHON_FILES + (() if engine_only else UI_FILES):
        changes["mods/recall/" + filename] = (PACKAGE / filename).read_bytes()
    if not engine_only and data["personal"]:
        for filename in UI_FILES:
            source = PACKAGE if filename == "client.js" else PACKAGE.parent / "my-words"
            changes["mods/my-words/" + filename] = (source / filename).read_bytes()
    changes.update(extra or {})
    if bind and not engine_only:
        keys = home / "keys.json"
        changes["keys.json"] = keymap(
            keys.read_bytes() if keys.exists() else None, data["personal"], retire_jump
        )
    files, backup = deploy(home, changes, dry)
    if dry:
        print("Would change", *files, sep="\n")
    elif files:
        print("Updated", len(files), "files. Restore information:", backup)
    else:
        print("Recall is up to date.")
    return files, backup


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--app-home", type=Path, default=APP)
    ap.add_argument(
        "--personal", action="store_true", help="Enable the private My words window on this device"
    )
    ap.add_argument("--semantic", action="store_true", help="Use a separately installed local CPU encoder")
    ap.add_argument("--bind", action="store_true", help="Bind Ctrl+Shift+S and, if enabled, Ctrl+Shift+H")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    install(args.app_home, personal=args.personal, semantic=args.semantic, bind=args.bind, dry=args.dry_run)
