"""Validate Space Wall repository integrity and build deterministic release archives.

Zero external dependencies (Python 3.10+ stdlib only). Used by GitHub Actions CI/CD.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[2]
MOD = Path("mods/space-wall")
MOD_FILES = {"main.js", "mod.json", "grid.js", "grid.test.mjs", "package.json"}
MOD_FILES.update(
    f"cats/{coat}-{state}.svg"
    for coat in "calico lilac marmalade matcha mochi tuxedo".split()
    for state in "blocked done idle working".split()
)
COMPANION_SPECS = {
    "critters": "frog fox penguin owl shiba axolotl".split(),
    "bots": "crt astro visor ufo mecha orb".split(),
    "studio": "sprout sun cloud ghost bot planet".split(),
    "minimal": "hex diamond ring star prism orbit".split(),
}
MOD_FILES.update(
    f"companions/{pack}/{name}-{state}.svg"
    for pack, names in COMPANION_SPECS.items()
    for name in names
    for state in "blocked done idle working".split()
)
MOD_FILES.update(
    f"icons/{name}.svg"
    for name in ("plus minus swap-h swap-v maximize restore expand close add-col-right add-row-bottom "
                 "grip bookmark panel-right board broadcast layout outline search sliders").split()
)
ROOT_FILES = {
    "README.md",
    "RECIPE.md",
    "keys.json",
    "LICENSE",
    "preview.png",
    "demo.gif",
    "layouts/space-wall.json",
    "docs/ASSISTANT.md",
    "docs/RECALL.md",
    "examples/my-words/mod.json",
    "examples/my-words/main.js",
    "examples/recall/main.js",
    "examples/recall/client.js",
    "examples/recall/mod.json",
    "examples/recall/board.py",
    "examples/recall/catalog.py",
    "examples/recall/indexer.py",
    "examples/recall/install.py",
    "examples/recall/model.py",
    "examples/recall/personal.py",
    "examples/recall/recall.py",
    "examples/recall/sources.py",
    "examples/recall/test_recall.py",
    "docs/USER-HUB.md",
    "examples/assistant-feed/mod.json",
    "examples/assistant-feed/main.js",
    "examples/assistant-feed/assistant_bridge.py",
    "examples/assistant-feed/test_assistant_bridge.py",
    "examples/assistant-feed/space-wall-assistant.example.json",
    "examples/user-hub/mod.json",
    "examples/user-hub/main.js",
    "examples/user-hub/helpers.js",
    "examples/user-hub/helpers.test.mjs",
    "examples/user-hub/package.json",
}
REPO_ONLY_FILES = {
    ".github/scripts/verify_repo.py",
    ".github/workflows/ci.yml",
    ".github/workflows/release.yml",
    "RELEASE_NOTES.md",
}
ALLOWED_LAYOUT_MODS = {"sheet-side", "sheet-tabs", "sheet-pane", "files", "changes", "space-wall"}
SECRET_PATTERNS = re.compile(
    "|".join(
        [
            "BEG" + "IN .*PRI" + "VATE KEY",
            "github" + "_pat_",
            "gh" + r"[pousr]_[A-Za-z0-9]{20,}",
            "sk" + r"-[A-Za-z0-9_-]{20,}",
        ]
    )
)
SVG_FORBIDDEN = re.compile(r"(?i)<script\b|<foreignObject\b|javascript:|\bon[a-z]+\s*=|https?://")
SVG_STD_XMLNS = re.compile(r'xmlns(?::xlink)?="http://www\.w3\.org/(?:2000/svg|1999/xlink)"')


# Static regression check for common accidental IO in the wall itself.
# Optional examples are separate installs with their own permissions.
CORE_IO = re.compile(r"(?<![.\w])(?:exec|fetch|WebSocket|XMLHttpRequest|readTextFile|writeTextFile)\s*\("
                     r"|\bimport\s*\{[^}]*\b(?:exec|fetch|readTextFile|writeTextFile)\b[^}]*\}\s*from")

def _walk_layout_mods(node: object, found: set[str]) -> None:
    if isinstance(node, dict):
        if "mod" in node and isinstance(node["mod"], str):
            found.add(node["mod"])
        for value in node.values():
            _walk_layout_mods(value, found)
    elif isinstance(node, list):
        for item in node:
            _walk_layout_mods(item, found)


def _check_svg(name: str, text: str) -> None:
    scrubbed = SVG_STD_XMLNS.sub("", text)
    if SVG_FORBIDDEN.search(scrubbed):
        raise ValueError(f"Disallowed active or external content in SVG: {name}")
    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        raise ValueError(f"Invalid SVG XML in {name}: {exc}") from exc
    tag = root.tag.rsplit("}", 1)[-1]
    if tag != "svg":
        raise ValueError(f"Expected <svg> root in {name}, got <{tag}>")


def verify(root: Path = ROOT, check_tag: str | None = None) -> tuple[str, dict[str, bytes]]:
    if root.is_symlink():
        raise ValueError(f"Linked root directory: {root}")

    dist_names = ROOT_FILES | {f"{MOD.as_posix()}/{name}" for name in MOD_FILES}
    expected = dist_names | REPO_ONLY_FILES

    found: set[str] = set()
    for path in root.rglob("*"):
        rel = path.relative_to(root).as_posix()
        if rel == ".git" or rel.startswith(".git/"):
            continue
        if path.is_symlink():
            raise ValueError(f"Symlink not allowed in public repo: {rel}")
        if not path.is_dir():
            found.add(rel)

    if found != expected:
        raise ValueError(f"Unexpected or missing files in {root}: {sorted(found ^ expected)}")

    payload: dict[str, bytes] = {}
    for name in sorted(expected):
        data = (root / name).read_bytes()
        if name == "preview.png":
            if not data.startswith(b"\x89PNG\r\n\x1a\n"):
                raise ValueError("preview.png missing PNG signature")
        elif name == "demo.gif":
            if not (data.startswith(b"GIF89a") or data.startswith(b"GIF87a")):
                raise ValueError("demo.gif missing GIF signature")
        else:
            content = data.decode("utf-8")
            if content.startswith("\ufeff"):
                raise ValueError(f"UTF-8 BOM not allowed in {name}")
            if name != ".github/scripts/verify_repo.py" and SECRET_PATTERNS.search(content):
                raise ValueError(f"Secret-like token found in {name}")
            if name in {"mods/space-wall/grid.js", "mods/space-wall/main.js"} and CORE_IO.search(content):
                raise ValueError(f"Unexpected IO in {name}")
            if name.endswith(".json"):
                json.loads(content)
            if name.endswith(".svg"):
                _check_svg(name, content)
            if name in {"README.md", "RECIPE.md"} and "](preview.png)" not in content:
                raise ValueError(f"Missing preview.png reference in {name}")
        if name in dist_names:
            payload[name] = data

    if json.loads(payload["keys.json"]) != {"layout:space-wall": {"ctrl-shift-a": "space-wall.toggle"}}:
        raise ValueError("keys.json must stay scoped strictly to layout:space-wall ctrl-shift-a")

    layout_data = json.loads(payload["layouts/space-wall.json"])
    if "toast" in layout_data or "link_handlers" in layout_data:
        raise ValueError("Private layout hooks cannot appear in layouts/space-wall.json")
    layout_mods: set[str] = set()
    _walk_layout_mods(layout_data, layout_mods)
    extra_mods = layout_mods - ALLOWED_LAYOUT_MODS
    if extra_mods or "space-wall" not in layout_mods:
        raise ValueError(f"Unexpected mods in layouts/space-wall.json: {sorted(extra_mods) or 'missing space-wall'}")

    manifest = json.loads(payload["mods/space-wall/mod.json"])
    version = manifest.get("version", "")
    if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError(f"Expected major.minor.patch version in mod.json, got {version!r}")

    if check_tag:
        expected_tag = f"v{version}"
        if check_tag != expected_tag:
            raise ValueError(f"Tag {check_tag!r} does not match mod.json version {expected_tag!r}")

    return version, payload


def build_zip(version: str, payload: dict[str, bytes], out_dir: Path) -> tuple[Path, str]:
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as zf:
        for name, data in payload.items():
            entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            zf.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

    blob = archive.getvalue()
    digest = hashlib.sha256(blob).hexdigest()
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f"herdr-space-wall-{version}.zip"
    dest.write_bytes(blob)
    checksum = f"{digest}  {dest.name}\n"
    dest.with_suffix(".zip.sha256").write_bytes(checksum.encode("ascii"))
    return dest, digest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--check-tag", type=str, default=None)
    parser.add_argument("--build-zip", type=Path, default=None)
    args = parser.parse_args()

    version, payload = verify(args.root, check_tag=args.check_tag)
    svg_count = sum(1 for k in payload if k.endswith(".svg"))
    print(f"Verified Space Wall v{version}: {len(payload)} release files ({svg_count} SVGs), 0 errors.")

    if args.build_zip:
        dest, digest = build_zip(version, payload, args.build_zip)
        print(f"Built deterministic archive: {dest.name}")
        print(f"{digest}  {dest.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
