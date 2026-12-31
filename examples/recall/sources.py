"""Optional, explicit sources. No credentials, Git hooks, checkout or automatic remote refresh."""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import shutil
import stat
import tempfile
from pathlib import Path
from urllib import parse, request
from zipfile import ZipFile

from board import NoRedirect

OFFICE = {".pdf", ".docx", ".pptx", ".xlsx"}
ART = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".svg",
    ".zip",
    ".mp4",
    ".wav",
    ".mp3",
    ".mov",
    ".webm",
    ".glb",
    ".blend",
}
DOC = {".md", ".rst", ".txt", ".htm", ".html"} | OFFICE
CODE = {
    ".py",
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".mjs",
    ".rs",
    ".go",
    ".c",
    ".cpp",
    ".cs",
    ".h",
    ".swift",
    ".java",
    ".css",
    ".toml",
    ".sql",
    ".yaml",
    ".yml",
}
GITHUB = re.compile(r"^[A-Za-z0-9_-]{1,39}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$")
RESERVED = {"aux", "nul", "prn", "con", *(f"com{i}" for i in range(10)), *(f"lpt{i}" for i in range(10))}
BLOCKED = {
    "creds",
    "secrets",
    "credentials",
    "private",
    "node_modules",
    "vendor",
    "backups",
    "tmp",
    "__pycache__",
    "appdata",
}


def display_text(data, ext):
    if ext in ART:
        return ""
    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted or len(reader.pages) > 400:
            raise ValueError("Encrypted or oversized document")
        return "\n".join(
            "Page %d · %s" % (i + 1, " ".join((p.extract_text() or "").split())[:22000])
            for i, p in enumerate(reader.pages)
        )
    if ext in OFFICE:
        from defusedxml.ElementTree import fromstring

        names = {
            ".docx": r"word/document.xml",
            ".pptx": r"ppt/slides/slide[0-9]+\.xml",
            ".xlsx": r"xl/(sharedStrings|worksheets/sheet[0-9]+)\.xml",
        }
        with ZipFile(io.BytesIO(data)) as z:
            entries = [f for f in z.infolist() if re.fullmatch(names[ext], f.filename)]
            if len(entries) > 450 or sum(f.file_size for f in entries) > 20_000_000:
                raise ValueError("Oversized office document")
            lines = []
            strings = []
            for f in sorted(entries, key=lambda x: (len(x.filename), x.filename)):
                root = fromstring(z.read(f))
                if ext == ".xlsx" and "sharedStrings" in f.filename:
                    strings = ["".join(n.itertext()) for n in root.findall("{*}si")]
                elif ext == ".xlsx":
                    lines.append(f.filename.split("/")[-1])
                    for row in root.iterfind(".//{*}row"):
                        fields = []
                        for c in row.findall("{*}c"):
                            val = c.findtext("{*}v", "")
                            if c.get("t") == "s" and val.isdecimal() and int(val) < len(strings):
                                val = strings[int(val)]
                            if c.get("t") == "inlineStr":
                                val = "".join(t.text or "" for t in c.iterfind(".//{*}t"))
                            if val:
                                fields.append(c.get("r", "") + " " + val)
                        if fields:
                            lines.append(" | ".join(fields))
                else:
                    if ext == ".pptx":
                        lines.append("Slide " + re.search(r"(\d+)\.xml", f.filename)[1])
                    for par in root.iterfind(".//{*}p"):
                        text = "".join(node.text or "" for node in par.iterfind(".//{*}t"))
                        if text.strip():
                            lines.append(text)
            return "\n".join(lines)
    if b"\0" in data:
        raise ValueError("Not text")
    return data.decode("utf-8-sig")


def fetch(url, max_bytes):
    if parse.urlsplit(url).hostname not in ("api.github.com", "codeload.github.com"):
        raise ValueError("Unknown origin")
    client = request.build_opener(request.ProxyHandler({}), NoRedirect)
    with client.open(request.Request(url, headers={"User-Agent": "Recall-local-import/1"}), timeout=18) as r:
        data = r.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise ValueError("Repository too large")
        return data


def eligible(name):
    path = name.split("/")
    return (
        len(name) < 180
        and not any(
            not x
            or x.startswith(".")
            or x.endswith((".", " "))
            or x.lower() in BLOCKED
            or x.split(".")[0].lower() in RESERVED
            for x in path
        )
        and not re.search(r'[\\:*?"<>|\x00-\x1f]', name)
        and Path(name).suffix.lower() in (DOC - OFFICE) | CODE
        and not re.search(r"(?i)credential|secret|\.env|password|\.min\.js", name)
    )


def github(home, repo):
    if not GITHUB.fullmatch(repo) or ".." in repo or repo.endswith((".", ".git")):
        raise ValueError("Use owner/repository")
    sha = json.loads(fetch("https://api.github.com/repos/" + repo + "/commits/HEAD", 2_000_000))["sha"]
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("Bad revision")
    archive = fetch("https://codeload.github.com/" + repo + "/zip/" + sha, 24_000_000)
    snapshots = home / "snapshots"
    snapshots.mkdir(mode=0o700, exist_ok=True)
    folder = Path(tempfile.mkdtemp(dir=snapshots))
    count = 0
    try:
        with ZipFile(io.BytesIO(archive)) as z:
            if len(z.infolist()) > 10000 or sum(f.file_size for f in z.infolist()) > 100_000_000:
                raise ValueError("Oversized archive")
            for entry in z.infolist():
                name = entry.filename.partition("/")[2]
                if (
                    entry.is_dir()
                    or entry.file_size > 1_000_000
                    or not eligible(name)
                    or stat.S_ISLNK(entry.external_attr >> 16)
                ):
                    continue
                data = z.read(entry)
                if b"\0" in data:
                    continue
                p = folder / name
                p.parent.mkdir(parents=True, exist_ok=True)
                with p.open("xb") as stream:
                    stream.write(data)
                count += 1
                if count > 2000:
                    raise ValueError("Too many files")
        if not count:
            raise ValueError("No supported files")
        return folder, sha
    except Exception:
        shutil.rmtree(folder)
        raise


def optional(home):
    file = home / "sources.json"
    return json.loads(file.read_text(encoding="utf-8")) if file.is_file() else []


def manage(home, op, args):
    entries = optional(home)
    prior = None
    if op == "remove":
        prior = next((c for c in entries if c["id"] == args["id"]), None)
        if not prior:
            raise ValueError("Unknown optional source")
        entries.remove(prior)
    elif op == "add":
        kind = args["type"]
        if kind not in {"documents", "artifacts", "repository", "github"}:
            raise ValueError("Unknown collection type")
        value = args["value"].strip()
        fields = {}
        if kind == "github":
            slug = value.split("/")[-1]
            path, sha = github(home, value)
            fields = dict(repo=value, commit=sha)
            extensions = CODE | (DOC - OFFICE)
        else:
            location = Path(value).expanduser()
            if not location.is_absolute() or not location.is_dir() or location.is_symlink():
                raise ValueError("Select an existing folder")
            path = location.resolve()
            if (
                path == Path(path.anchor)
                or path == Path.home()
                or path == home
                or home in path.parents
                or path in home.parents
                or any(p.lower() in BLOCKED or p.startswith(".") for p in path.parts[1:])
            ):
                raise ValueError("Choose a dedicated subfolder")
            slug = path.name
            extensions = (
                (CODE | (DOC - OFFICE))
                if kind == "repository"
                else (DOC | ART)
                if kind == "artifacts"
                else DOC
            )
        key = re.sub("[^a-z0-9_-]", "-", slug.lower())[:36] or "collection"
        tag = "src-" + hashlib.sha256((kind + value).encode()).hexdigest()[:12]
        prior = next((c for c in entries if c["id"] == tag), None)
        entries = [c for c in entries if c["id"] != tag]
        entries.append(
            dict(
                id=tag,
                space=key,
                kind=kind,
                root=str(path),
                host="github" if kind == "github" else "local",
                include=["**" + e for e in sorted(extensions)],
                minds=args.get("minds") is True,
                **fields,
            )
        )
    else:
        raise ValueError("Unknown action")
    with tempfile.NamedTemporaryFile(dir=home, delete=False) as f:
        f.write(json.dumps(entries, indent=2).encode())
    os.replace(f.name, home / "sources.json")
    if prior and prior.get("repo"):
        path = Path(prior["root"])
        if (
            path.is_dir()
            and not path.is_symlink()
            and path.resolve().parent == (home / "snapshots").resolve()
            and path.name.startswith("tmp")
        ):
            shutil.rmtree(path, ignore_errors=True)
    return {"ok": True, "collections": len(entries)}
