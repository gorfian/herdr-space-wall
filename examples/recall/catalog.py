"""Optional owner-side passage snapshots. No queries, listening port, user-supplied paths or private history."""

from __future__ import annotations

import gzip
import io
import json
import re
import subprocess
import sys

from indexer import FORMAT, digest, materialize, portable, tracked_files

MAXIMUM = 18_000_000


def produce(config, known):
    result = {}
    for cfg in config.get("collections", []):
        if (
            cfg.get("export") is not True
            or cfg.get("peer")
            or cfg.get("minds", True) is not True
            or cfg.get("repo")
            or cfg.get("host") == "local"
        ):
            continue
        slug = cfg["id"]
        if slug not in known:
            continue
        errors = []
        try:
            pairs = list(tracked_files(cfg, errors))
        except OSError:
            result[slug] = {"state": "offline"}
            continue
        fingerprint = digest(json.dumps([FORMAT, cfg, pairs], sort_keys=True))
        if not errors and known[slug] == fingerprint:
            result[slug] = {"same": True, "fingerprint": fingerprint}
            continue
        files = {}
        for rel, stamp in pairs:
            try:
                verified, rev, rows = materialize(cfg, rel)
                if stamp != verified:
                    raise ValueError("Changed while reading")
                if rows:
                    files[rel] = (portable(stamp), rev, rows)
            except (ValueError, OverflowError, OSError, AssertionError):
                errors.append(1)
        result[slug] = dict(files=files, fingerprint=fingerprint, skipped=len(errors))
    return dict(version=FORMAT, sources=result)


def export(settings):
    known = json.loads(sys.stdin.buffer.read(16384))
    if not isinstance(known, dict) or not all(
        isinstance(k, str) and isinstance(v, str) for k, v in known.items()
    ):
        raise ValueError("Expected a map of known fingerprints")
    catalog = produce(settings, known)
    data = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode()
    if len(data) > MAXIMUM:
        raise ValueError("Catalog too large")
    sys.stdout.buffer.write(gzip.compress(data, compresslevel=2))


def retrieve(peer, config, sources, db):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.-]{0,127}", peer) or peer not in config.get("peers", []):
        raise ValueError("Unconfigured peer")
    keys = [k for k, v in sources.items() if v.get("peer") == peer]
    prior = dict(db.execute("SELECT k,v FROM meta WHERE k LIKE 'catalog:%'"))
    known = {k: prior.get("catalog:" + k, "") for k in keys}
    payload = json.dumps(known).encode()
    if len(payload) > 16384:
        raise ValueError("Too many collections")
    try:
        proc = subprocess.run(
            [
                "ssh",
                "-T",
                "-oBatchMode=yes",
                "-oClearAllForwardings=yes",
                "-oForwardAgent=no",
                "-oConnectTimeout=4",
                "-oStrictHostKeyChecking=yes",
                peer,
                "python3 -B .config/herdr-app/mods/recall/recall.py catalog",
            ],
            input=payload,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=10,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        with gzip.GzipFile(fileobj=io.BytesIO(proc.stdout)) as archive:
            data = archive.read(MAXIMUM + 1)
        if len(data) > MAXIMUM:
            raise ValueError("Catalog too large")
        result = json.loads(data)
        if result["version"] != FORMAT:
            raise ValueError("Peer version mismatch")
        return {
            k: v
            for k, v in result["sources"].items()
            if k in known and (not v.get("same") or (known[k] and v.get("fingerprint") == known[k]))
        }
    except (subprocess.SubprocessError, EOFError, AttributeError) as e:
        raise OSError("Peer unavailable") from e
