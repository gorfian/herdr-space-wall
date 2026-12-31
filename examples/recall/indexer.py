"""Read-only, explicit collections. The local SQLite index is always disposable."""

from __future__ import annotations

import datetime as dt
import fnmatch
import hashlib
import html.parser
import json
import os
import re
import sqlite3
import stat
import threading
import time
import unicodedata
from pathlib import Path
from urllib.parse import quote

from model import MODEL, Encoder
from sources import ART, CODE, OFFICE, display_text

FORMAT = "14"
MAX_FILE = 16 * 1024 * 1024
SAFE_EXT = {".md", ".txt", ".html", ".htm", ".rst"}
DENY = {
    "creds",
    "credentials",
    "secrets",
    "private",
    "node_modules",
    "__pycache__",
    "tmp",
    "vendor",
    "backups",
    "appdata",
    "dist",
    "build",
    "venv",
    "cache",
    "keys",
}
STAMP = re.compile(r"\b\d{4}-\d\d-\d\d\b")
FIELD = re.compile(r"^([A-Za-z_][\w-]*):\s*(.*?)\s*$")
SCOPE = re.compile(r"(?<!\S)(space|mind|kind|since|asof|host|source):([^\s]+)", re.I)
WORD = re.compile(r"[^\W_]+(?:_[^\W_]+)*", re.UNICODE)
STOP = set(
    "a an are at be by can could did do does for from had has have how i in is it may me my of on or our please should so that the their this to was we what when where which who why with would you".split()
)


STOP.update(
    "and but were if then s t them they theirs whoever whose it its there these those will get got gets could just anyone someone something each other about also any our your yours still find want into than through some both".split()
)


def digest(data):
    if isinstance(data, str):
        data = data.encode()
    return hashlib.sha256(data).hexdigest()


PUNCTUATION = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2011": "-"})


def normalize(s):
    return " ".join(unicodedata.normalize("NFKC", s).casefold().translate(PUNCTUATION).split())


def linked(path):
    info = path.lstat()
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & 0x400)


def permitted(root, rel, config):
    if not rel or "\\" in rel or ":" in rel or Path(rel).is_absolute() or re.search(r"[\x00-\x1f]", rel):
        return False
    parts = rel.split("/")
    if any(not s or s.startswith(".") or s.lower() in DENY for s in parts):
        return False
    if Path(rel).suffix.lower() not in (SAFE_EXT | ART | CODE | OFFICE) or re.search(
        r"(?i)(secret|password|credential|\.env|private[_-]?key|\.min\.js$)", rel
    ):
        return False

    # Nonrecursive includes do not expand into subdirectories.
    def match(pat):
        return fnmatch.fnmatchcase(rel.lower(), pat.lower()) and (
            "**" in pat or pat.count("/") == rel.count("/")
        )

    if not any(match(pat) for pat in config.get("include", [])):
        return False
    if any(fnmatch.fnmatchcase(rel.lower(), pat.lower()) for pat in config.get("exclude", [])):
        return False
    here = root
    for part in parts:
        here = here / part
        if linked(here):
            return False
    return True


def file_stamp(p):
    s = p.stat()
    if (
        not stat.S_ISREG(s.st_mode)
        or (p.suffix.lower() not in ART and s.st_size > MAX_FILE)
        or not os.access(p, os.R_OK)
    ):
        return None
    return f"{s.st_size}-{s.st_mtime_ns // 100}-{s.st_ctime_ns}"


def portable(stamp):
    return "-".join(stamp.split("-")[:2]) if stamp else None


def read_source(root, rel, config):
    if linked(root) or not permitted(root, rel, config):
        raise ValueError("Unavailable source")
    p = root / rel
    stamp = file_stamp(p)
    if stamp is None:
        raise ValueError("Unsupported document")
    if p.suffix.lower() in ART:
        text = "Artifact · " + rel + " · " + str(p.stat().st_size) + " bytes"
        return text, stamp, digest(stamp + rel)
    with p.open("rb") as f:
        data = f.read(MAX_FILE + 1)
    if len(data) > MAX_FILE or stamp != file_stamp(p):
        raise ValueError("Unstable source")
    try:
        extracted = display_text(data, p.suffix.lower())
    except Exception as e:
        raise ValueError("Document could not be read") from e
    text = extracted.replace("\r\n", "\n").replace("\r", "\n")
    return text, stamp, digest(data if p.suffix.lower() in OFFICE else text)


class VisibleHTML(html.parser.HTMLParser):
    hidden = {"script", "style", "noscript", "svg", "template", "audio", "video"}

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.lines = {}
        self.title = ""
        self.head = ""
        self.heading = ""

    def handle_starttag(self, tag, attrs):
        if tag in self.hidden:
            self.depth += 1
        if not self.depth and tag in ("title", "h1"):
            self.heading = tag

    def handle_endtag(self, tag):
        if tag in self.hidden and self.depth:
            self.depth -= 1
        if tag == self.heading:
            self.heading = ""

    def handle_data(self, data):
        if self.depth:
            return
        if self.heading == "title":
            self.title += data
        if self.heading == "h1":
            self.head += data
        for line, part in enumerate(data.splitlines(), self.getpos()[0]):
            if part.strip():
                self.lines.setdefault(line, []).append(part.strip())


def metadata(lines):
    result = {}
    if lines and lines[0].strip() == "---" and "---" in lines[1:100]:
        stop = lines.index("---", 1)
        field = ""
        for line in lines[1:stop]:
            m = FIELD.match(line)
            if m:
                field = m[1].lower()
                result[field] = m[2].strip(" \"'")
            elif field in {"supersedes", "superseded_by", "refs"} and line.lstrip().startswith("- "):
                result[field] = (result[field] + "," + line.lstrip()[2:].strip(" \"'")).strip(",")
        return result, stop + 1
    return result, 0


def split_doc(text, rel, config, mtime):
    lines = text.splitlines()
    html_title = ""
    if rel.lower().endswith((".html", ".htm")):
        clean = VisibleHTML()
        clean.feed(text)
        clean.close()
        html_title = " ".join((clean.title.strip() or clean.head.strip()).split())[:155]
        lines = [" ".join(clean.lines.get(i, [])) for i in range(1, len(lines) + 1)]
    meta, start = metadata(lines)
    if (
        meta.get("visibility", "").lower() in {"private", "restricted", "confidential"}
        or meta.get("private", "").lower() in {"true", "yes"}
        or meta.get("status", "").lower() in {"deleted", "withdrawn", "retracted"}
    ):
        return
    kind = meta.get("kind") or (
        "card"
        if "/cards/" in "/" + rel
        else "decision"
        if Path(rel).name.lower() == "decisions.md"
        else config.get("kind", "doc")
    )
    if kind == "doc":
        for category, patterns in config.get("classify", {}).items():
            if any(fnmatch.fnmatchcase(rel, p) for p in patterns):
                kind = category
                break
    status = meta.get("status", meta.get("column", ""))
    author = (
        meta.get("by")
        or meta.get("author")
        or meta.get("owner")
        or (rel.split("/")[0] if config.get("by_folder") and "/" in rel else "")
    )
    if not author and kind == "party" and Path(rel).stem.startswith("room-"):
        author = Path(rel).stem[5:].replace("-", " ")
    title = meta.get("title") or html_title or Path(rel).stem.replace("-", " ")
    path_day = STAMP.search(rel)
    file_date = path_day[0] if path_day and kind == "party" else mtime
    if not html_title and config.get("by_folder") and title.casefold() in {"readme", "index", "welcome"}:
        title = author.capitalize() + " · " + title
    heading, date, n = "", "", 0
    parts = []
    size = 0
    prose = Path(rel).suffix.lower() in {".md", ".txt", ".rst"}
    code = False

    def record():
        body = "\n".join(p[1] for p in parts)
        label = heading if heading and heading != title else title
        first = parts[0][0]
        return dict(
            line=first,
            end=parts[-1][0],
            title=label[:155],
            body=body,
            mind=author[:80],
            kind=kind[:48],
            status=status[:45],
            date=(meta.get("valid_from") or date or meta.get("date") or meta.get("updated_at") or file_date)[
                :10
            ],
            key=meta.get("id", ""),
            replaces=meta.get("supersedes", "").strip("[] \"'"),
            replacement=meta.get("superseded_by", "").strip("[] \"'"),
            dated=bool(
                meta.get("valid_from")
                or date
                or meta.get("date")
                or meta.get("updated_at")
                or (path_day and kind == "party")
            ),
            until=(meta.get("valid_to") or meta.get("valid_until") or "")[:10],
            verified=meta.get("verified_at", "")[:10],
            refs=meta.get("refs", "")[:260],
            parent=title[:115],
            ordinal=n,
        )

    for i, line in enumerate(lines[start:], start + 1):
        line = line.rstrip()
        if not line.strip():
            if parts and not code and size > (140 if prose else 370):
                yield record()
                parts, size, n = [], 0, n + 1
            continue
        if prose and re.match(r"^\s*(?:```|~~~)", line):
            code = not code
        h = re.match(r"^(#{1,6})\s+(.+)", line) if prose and not code else None
        if prose and parts and size > 60 and not code and re.match(r"^\*\*[^*]{2,52}\*\*", line):
            yield record()
            parts, size, n = [], 0, n + 1
        if h:
            if parts and (
                size > 70 or len(parts) > 2 or STAMP.search(h[2]) or not parts[-1][1].startswith("#")
            ):
                yield record()
                parts, size, n = [], 0, n + 1
            heading = h[2].strip()
            if h[1] == "#" and not meta.get("title"):
                title = heading
            stamp = STAMP.search(heading)
            if stamp:
                date = stamp[0]
            elif len(h[1]) <= 2:
                date = ""
        for j in range(0, len(line), 740):
            fragment = line[j : j + 740]
            if parts and size + len(fragment) > (650 if prose and len(fragment) <= 650 else 850):
                yield record()
                parts, size, n = [], 0, n + 1
            parts.append((i, fragment))
            size += len(fragment) + 1
    if parts:
        yield record()


def tracked_files(cfg, errors):
    root = Path(cfg["root"]).expanduser()
    if not root.is_dir() or linked(root):
        raise OSError("Offline")

    def problem(_):
        errors.append(1)

    for folder, dirs, files in os.walk(root, onerror=problem, followlinks=False):
        base = Path(folder)
        prefix = base.relative_to(root).as_posix()
        prefix = "" if prefix == "." else prefix + "/"
        keep = []
        for name in sorted(dirs):
            if name.lower() in DENY or name.startswith("."):
                continue
            if not any(
                "**" in pat
                or pat.lower().startswith((prefix + name + "/").lower())
                or (pat.count("/") > prefix.count("/") and "*" in pat.split("/")[prefix.count("/")])
                for pat in cfg["include"]
            ):
                continue
            try:
                if not linked(base / name):
                    keep.append(name)
            except OSError:
                problem(None)
        dirs[:] = keep
        for name in sorted(files):
            rel = prefix + name
            try:
                if not permitted(root, rel, cfg):
                    continue
                stamp = file_stamp(root / rel)
                if not stamp:
                    errors.append(1)
                    continue
                yield rel, stamp
            except (OSError, ValueError):
                errors.append(1)


def materialize(cfg, rel):
    root = Path(cfg["root"]).expanduser()
    text, stamp, rev = read_source(root, rel, cfg)
    date = dt.date.fromtimestamp((root / rel).stat().st_mtime).isoformat()
    rows = list(split_doc(text, rel, cfg, date))
    return stamp, rev, rows


# Retrieval gives passages, never generated answers. A question that asks for
# a particular field needs at least some evidence of that field. A nearby
# subject alone is a useful way to explore, but a poor automatic selection.
FACETS = [
    (r"\b(?:ip(?:v[46])? address|ipv[46])\b", r"(?:\b\d{1,3}\.){3}\d{1,3}\b|[a-f\d]*:[a-f\d]*:[a-f\d:]+"),
    (
        r"^(?:when\b|what (?:time|date|year)\b)|\b(?:expir(?:ation|y) date|deadline)\b",
        r"\b(?:\d{4}|\d{1,2}:\d\d|\d+ (?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)|daily|nightly|weekly|weekdays?|hourly|today|tomorrow|yesterday|never|noon|midnight|every|until|(?:mon|tues|wednes|thurs|fri|satur|sun)day|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may \d+|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b",
    ),
    (
        r"\b(?:name of|called|named)\b",
        r"\b(?:names?|called|named|nickname|known as|alias|christened|goes by|titled)\b",
    ),
    (
        r"\b(?:type|kind|model|breed|variety|species|brand) of\b",
        r"\b(?:type|kinds?|model|breed|variety|varieties|species|brand|cultivar|class|classified|strain|version|subtype)\b",
    ),
    (
        r"\b(?:how many|which version)\b",
        r"\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|none|zero|several|many|hundred|thousand)\b",
    ),
]
FACETS = [(re.compile(ask), re.compile(expected)) for ask, expected in FACETS]


def missing_evidence(body, hay):
    question = normalize(body)
    if "?" not in question and not re.match(
        r"^(?:how|where|when|what|which|who|why|whose|is|does)\b", question
    ):
        return False
    return any(ask.search(question) and not field.search(hay) for ask, field in FACETS)


# Numbers are often spelled out in prose and typed as digits at search time.
UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()


def number_words(term):
    if not re.fullmatch(r"[1-9]\d?", term):
        return ""
    n = int(term)
    return UNITS[n] if n < 20 else TENS[n // 10] + (" " + UNITS[n % 10] if n % 10 else "")


def terms(body):
    tokens = list(dict.fromkeys(WORD.findall(normalize(body))))
    words = [w for w in tokens if w not in STOP and (len(w) > 1 or w.isnumeric() or len(tokens) < 3)]
    return (words or tokens)[:22]


def vocabulary(config, words):
    aliases = []
    for group in config.get("vocabulary", []):
        tokens = {normalize(t) for t in group if WORD.fullmatch(t)}
        if tokens.intersection(words):
            aliases.append(tokens.difference(words))
    return aliases


def parse_query(raw):
    q = raw.strip()
    if len(q) > 512:
        raise ValueError("Use a query of 512 characters or fewer")
    # A quoted colon belongs to the text. Quoted filter values can include spaces.
    q = q.replace("\u201c", '"').replace("\u201d", '"')
    filters = {}
    exact = []

    def consume(m):
        if m[1]:
            value = normalize(m[2] or m[3] or "")
            if not value:
                raise ValueError("Missing scope")
            filters[m[1].lower()] = value
        else:
            phrase = m[4].strip()
            if not phrase:
                raise ValueError("Empty phrase")
            exact.append(phrase)
        return " "

    pattern = r'(?<!\S)(space|mind|kind|since|asof|host|source):(?:"([^"]*)"|([^"\s]+))|"([^"]*)"'
    rest = re.sub(pattern, consume, q, flags=re.I)
    if '"' in rest:
        raise ValueError("Close the quotation marks to search literally")
    for key in ("since", "asof"):
        if key in filters:
            value = filters[key]
            m = re.fullmatch(r"(\d{1,4})([dw])", value)
            if m and key == "since":
                filters[key] = (
                    dt.date.today() - dt.timedelta(days=int(m[1]) * (7 if m[2] == "w" else 1))
                ).isoformat()
            elif STAMP.fullmatch(value):
                dt.date.fromisoformat(value)
            else:
                raise ValueError("Use YYYY-MM-DD or since:7d")
    if filters.get("since", "") > filters.get("asof", "9999-12-31"):
        raise ValueError("The start date follows the end date")
    # A final "as of 15 May 2025" or "on 2025-05-15" is also an explicit time scope.
    date = re.search(
        r"\b(?:as (?:of|at)|on)\s+(\d{4}-\d{2}-\d{2}|\d{1,2} [a-z]+ \d{4}|[a-z]+ \d{1,2},? \d{4})[?.!]?\s*$",
        rest,
        re.I,
    )
    if date and "asof" not in filters:
        for fmt in ("%Y-%m-%d", "%d %B %Y", "%B %d %Y", "%d %b %Y", "%b %d %Y"):
            try:
                filters["asof"] = dt.datetime.strptime(date[1].replace(",", ""), fmt).date().isoformat()
                rest = rest[: date.start()]
                break
            except ValueError:
                pass
    rest = " ".join(rest.split())
    if not exact and re.fullmatch(r"(?:--[\w-]+(?:=[^\s]+)?|[\w.:-]+(?:/[\w.:-]+)+|[A-Za-z]\w*_\w+)", rest):
        exact = [rest]
        rest = ""
    return rest, filters, exact


def exact_matches(rows, phrases, words):
    """Match punctuation and phrases split over lines or adjacent passages of one file."""
    needles = [normalize(p) for p in phrases]
    overlap = max(len(n) for n in needles) - 1
    tail = ""
    history = []
    previous = None
    emitted = set()
    for r in rows:
        x = json.loads(r["meta"])
        if not previous or (r["s"], r["f"], r["idx"]) != (previous["s"], previous["f"], previous["idx"] + 1):
            tail = ""
            history.clear()
        previous = r
        current = normalize(x["body"])
        join = "" if history and history[-1][1]["end"] == x["line"] else " "
        combined = (tail + join + current) if tail else current
        direct = all(e in current for e in needles)
        if direct or (
            tail
            and all(e in combined for e in needles)
            and any(combined.find(e) < len(tail) and combined.find(e) + len(e) > len(tail) for e in needles)
        ):
            origin = r
            result = x
            if not direct:
                body = x["body"]
                for prior, part in reversed(history):
                    body = part["body"] + ("" if part["end"] == result["line"] else "\n") + body
                    result = dict(part, body=body, end=x["end"])
                    origin = prior
                    if all(e in normalize(body) for e in needles):
                        break
            if not direct:
                result["_span"] = r["idx"] - origin["idx"]
            if origin["id"] not in emitted and all(
                w in normalize(result["body"] + " " + result["title"]) for w in words
            ):
                emitted.add(origin["id"])
                yield origin, result
        tail = combined[-overlap:] if overlap else ""
        history.append((r, x))
        if len(history) > 7:
            history.pop(0)


def split_links(value):
    return [k.strip(" []\"'").casefold() for k in value.split(",") if k.strip(" []\"'")]


def timeline(db, good, asof):
    """Only explicit relationships within an allowed collection may change authority."""
    files = {}
    ambiguous = set()
    links = {}
    # Link documents once, independent of the number of matching passages.
    for r in db.execute(
        "SELECT id,s,f,idx,rev,meta FROM passages WHERE idx=0 AND s IN ("
        + ",".join("?" for _ in good)
        + ") AND json_extract(meta,'$.key')<>''",
        good,
    ):
        x = json.loads(r["meta"])
        if x["date"] > asof:
            continue
        key = (r["s"], x["key"].casefold())
        if key in files:
            ambiguous.add(key)
        files[key] = (r, x)
    for key in ambiguous:
        files.pop(key, None)
    for key, (r, x) in files.items():
        for prior in split_links(x["replaces"]):
            src = (r["s"], prior)
            if src in files and src != key:
                links.setdefault(src, set()).add(key)
        for newer in split_links(x["replacement"]):
            dest = (r["s"], newer)
            if dest in files and dest != key:
                links.setdefault(key, set()).add(dest)
    current = {}
    for key in links:
        next_key = key
        visited = set()
        while next_key in links:
            if next_key in visited or len(links[next_key]) != 1:
                next_key = None
                break
            visited.add(next_key)
            next_key = next(iter(links[next_key]))
        if next_key:
            current[key] = files[next_key]
    return current


def connect(path):
    db = sqlite3.connect(path, timeout=4)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA secure_delete=ON")
    return db


class Index:
    def __init__(self, home, config):
        self.home = Path(home)
        self.home.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.config = config
        self.sources = {}
        for c in config.get("collections", []):
            slug = c["id"]
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,60}", slug) or slug in self.sources:
                raise ValueError("Invalid or duplicate collection")
            if not Path(c["root"]).expanduser().is_absolute() or not c.get("include"):
                raise ValueError("Each collection needs an absolute root and an include list")
            self.sources[slug] = c
        self.db = self.home / "recall.sqlite3"
        self.status = {}
        self.lock = threading.RLock()
        self.scan_lock = threading.Lock()
        self.enc = None
        self.matrix = None
        self.embedding_state = "loading" if config.get("semantic") else "off"
        self.last = 0
        self.generation = 0
        self.stop = threading.Event()
        self.refresh = threading.Event()
        db = connect(self.db)
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);
            CREATE TABLE IF NOT EXISTS files(s TEXT,f TEXT,stamp TEXT,rev TEXT,PRIMARY KEY(s,f));
            CREATE TABLE IF NOT EXISTS passages(
                id TEXT PRIMARY KEY,s TEXT,f TEXT,rev TEXT,idx INT,meta TEXT,vec BLOB);
            CREATE INDEX IF NOT EXISTS src ON passages(s,f);
            CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(title,body,locator,tokenize='porter unicode61');
        """)
        if "folded" not in {c[1] for c in db.execute("PRAGMA table_info(files)")}:
            db.execute("ALTER TABLE files ADD COLUMN folded TEXT")
        # Invalidate a changed collection, leaving all other vectors warm.
        prior = dict(db.execute("SELECT k,v FROM meta WHERE k LIKE 'source:%'"))
        current = {
            "source:" + slug: digest(FORMAT + MODEL + json.dumps(cfg, sort_keys=True))
            for slug, cfg in self.sources.items()
        }
        with db:
            if db.execute("SELECT 1 FROM meta WHERE k='scope'").fetchone():
                db.executescript("DELETE FROM words;DELETE FROM files;DELETE FROM passages;DELETE FROM meta;")
            for key, v in prior.items():
                if current.get(key) != v:
                    slug = key.split(":", 1)[1]
                    db.execute(
                        "DELETE FROM words WHERE rowid IN (SELECT rowid FROM passages WHERE s=?)", (slug,)
                    )
                    db.execute("DELETE FROM passages WHERE s=?", (slug,))
                    db.execute("DELETE FROM files WHERE s=?", (slug,))
                    db.execute("DELETE FROM meta WHERE k IN (?,?)", (key, "catalog:" + slug))
            for key, v in current.items():
                if prior.get(key) != v:
                    db.execute("INSERT OR REPLACE INTO meta VALUES(?,?)", (key, v))
        db.close()

    def remove(self, db, slug, rel):
        db.execute(
            "DELETE FROM words WHERE rowid IN (SELECT rowid FROM passages WHERE s=? AND f=?)", (slug, rel)
        )
        db.execute("DELETE FROM passages WHERE s=? AND f=?", (slug, rel))
        db.execute("DELETE FROM files WHERE s=? AND f=?", (slug, rel))

    def store(self, db, slug, rel, stamp, rev, rows):
        self.remove(db, slug, rel)
        # Prefilter exact searches once per file in SQLite. Only authorized,
        # extracted passages contribute material to this column.
        joined = []
        end = None
        for item in rows:
            joined.extend(("" if end == item["line"] else "\n", item["body"]))
            end = item["end"]
        db.execute(
            "INSERT INTO files(s,f,stamp,rev,folded) VALUES(?,?,?,?,?)",
            (slug, rel, stamp, rev, normalize("".join(joined))),
        )
        for item in rows:
            ident = digest(json.dumps([slug, rel, item["ordinal"]], ensure_ascii=False))[:24]
            row = db.execute(
                "INSERT INTO passages VALUES(?,?,?,?,?,?,NULL)",
                (ident, slug, rel, rev, item["ordinal"], json.dumps(item, ensure_ascii=False)),
            ).lastrowid
            db.execute(
                "INSERT INTO words(rowid,title,body,locator) VALUES(?,?,?,?)",
                (row, item["title"], item["body"], rel + " " + item["parent"] + " " + item["key"]),
            )

    def scan_source(self, db, slug, cfg, bundle=None):
        prev = {r[0]: r[1] for r in db.execute("SELECT f,stamp FROM files WHERE s=?", (slug,))}
        errors = []
        if cfg.get("peer"):
            # A peer sends a complete authorized collection or a proof it is unchanged.
            # The client mounts the same documents. No query or private folder is sent.
            if not bundle or bundle.get("state") == "offline":
                raise OSError("Unavailable peer")
            root = Path(cfg["root"]).expanduser()
            if linked(root) or not root.is_dir():
                raise OSError("Missing mount")
            if bundle.get("same"):
                prev.clear()
            else:
                for rel, entry in bundle["files"].items():
                    stamp, rev, rows = entry
                    if not permitted(root, rel, cfg) or portable(file_stamp(root / rel)) != stamp:
                        errors.append(1)
                        continue
                    prior = prev.pop(rel, None)
                    if (
                        prior != stamp
                        or not db.execute(
                            "SELECT 1 FROM files WHERE s=? AND f=? AND rev=?", (slug, rel, rev)
                        ).fetchone()
                    ):
                        self.store(db, slug, rel, stamp, rev, rows)
                db.execute(
                    "INSERT OR REPLACE INTO meta VALUES(?,?)",
                    (
                        "catalog:" + slug,
                        bundle["fingerprint"] if not errors and not bundle["skipped"] else "",
                    ),
                )
            skipped = len(errors) + bundle.get("skipped", 0)
        else:
            for rel, stamp in tracked_files(cfg, errors):
                if self.stop.is_set():
                    raise OSError("Stopped")
                if prev.get(rel) == stamp:
                    prev.pop(rel, None)
                    continue
                try:
                    stamp, rev, rows = materialize(cfg, rel)
                except (OSError, ValueError, OverflowError, AssertionError):
                    errors.append(1)
                    continue
                prev.pop(rel, None)
                self.store(db, slug, rel, stamp, rev, rows)
            skipped = len(errors)
        for rel in prev:
            self.remove(db, slug, rel)
        count = db.execute("SELECT count(*) FROM passages WHERE s=?", (slug,)).fetchone()[0]
        return {
            "state": "partial" if skipped else "ready",
            "passages": count,
            "skipped": skipped,
            "checked": int(time.time()),
        }

    def scan(self):
        with self.scan_lock:
            db = connect(self.db)
            try:
                peers = {}
                # Local collections (including private ones) remain usable while a peer is offline.
                for slug, cfg in sorted(self.sources.items(), key=lambda pair: bool(pair[1].get("peer"))):
                    if self.stop.is_set():
                        return
                    changes = db.total_changes
                    try:
                        peer = cfg.get("peer")
                        if peer and peer not in peers:
                            from catalog import retrieve

                            peers[peer] = {}
                            peers[peer] = retrieve(peer, self.config, self.sources, db)
                        with db:
                            state = self.scan_source(db, slug, cfg, peers.get(peer, {}).get(slug))
                    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error):
                        state = {"state": "offline", "checked": int(time.time())}
                    with self.lock:
                        self.status[slug] = state
                        if db.total_changes != changes:
                            self.generation += 1
                self.last = time.monotonic()
            finally:
                db.close()

    def load_encoder(self):
        if self.config.get("semantic") and self.enc is None:
            try:
                self.enc = Encoder()
                self.embedding_state = "building"
            except Exception:
                self.embedding_state = "unavailable"

    def embed(self):
        if self.enc is None:
            return
        db = connect(self.db)
        try:
            ready = self.available()
            gen = self.generation
            old = self.matrix
            if old is not None and old[0] == gen and old[1] == ready:
                return
            self.embedding_state = "building"
            pending = db.execute("SELECT id,s,rev,meta FROM passages WHERE vec IS NULL").fetchall()
            batch = []
            for r in pending:
                if self.stop.is_set():
                    return
                if r["s"] not in ready:
                    continue
                item = json.loads(r["meta"])
                vector = self.enc.vector(item["title"] + "\n" + item["body"])
                batch.append((vector.tobytes(), r["id"], r["rev"]))
                if len(batch) >= 32:
                    with db:
                        db.executemany("UPDATE passages SET vec=? WHERE id=? AND rev=?", batch)
                    batch.clear()
            if batch:
                with db:
                    db.executemany("UPDATE passages SET vec=? WHERE id=? AND rev=?", batch)
            np = self.enc.np
            rows = [
                r
                for r in db.execute("SELECT id,s,rev,vec FROM passages WHERE vec IS NOT NULL")
                if r["s"] in ready
            ]
            self.matrix = (
                gen,
                ready,
                [(r[0], r[2]) for r in rows],
                np.stack([np.frombuffer(r[3], dtype=np.float32) for r in rows]) if rows else None,
            )
            self.embedding_state = "ready"
        finally:
            db.close()

    def background(self):
        def loop():
            while not self.stop.is_set():
                self.refresh.clear()
                try:
                    self.scan()
                except Exception:
                    with self.lock:
                        self.status.clear()
                self.refresh.wait(max(5, min(300, self.config.get("interval", 30))))

        def vectors():
            self.load_encoder()
            while self.enc and not self.stop.is_set():
                try:
                    self.embed()
                except Exception:
                    self.embedding_state = "unavailable"
                    return
                self.stop.wait(1)

        threading.Thread(target=loop, daemon=True).start()
        if self.config.get("semantic"):
            threading.Thread(target=vectors, daemon=True).start()

    def coverage(self):
        with self.lock:
            info = []
            for slug, c in self.sources.items():
                data = dict(self.status.get(slug, {"state": "indexing"}))
                if data["state"] in {"ready", "partial"} and time.time() - data["checked"] > max(
                    60, self.config.get("interval", 30) * 3
                ):
                    data["state"] = "stale"
                info.append(dict(id=slug, space=c.get("space", slug), host=c.get("host", "local"), **data))
            return info

    def available(self):
        return {k["id"] for k in self.coverage() if k["state"] in {"ready", "partial"}}

    def describe(self, ui=False):
        return {
            "schema": 1,
            "generation": self.generation,
            "coverage": [s for s in self.coverage() if ui or self.sources[s["id"]].get("minds", True)],
            "semantic": (
                "building"
                if self.embedding_state == "ready" and (not self.matrix or self.matrix[0] != self.generation)
                else self.embedding_state
            ),
            "messages": bool(self.config.get("messages")),
        }

    def address(self, r, item, full=False, needle=""):
        source = self.sources[r["s"]]
        root = Path(source["root"]).expanduser()
        file = root / r["f"]
        body = item["body"]
        start = item["line"]
        # Authorize from server-side configuration, never from a path supplied by a caller.
        if full:
            text, _, rev = read_source(root, r["f"], source)
            if rev != r["rev"]:
                raise ValueError("Source changed. Search again.")
        else:
            if linked(root) or not permitted(root, r["f"], source):
                raise ValueError("Unavailable")
            stamp = file_stamp(file)
            if (portable(stamp) if source.get("peer") else stamp) != r["stamp"]:
                raise ValueError("Source changed. Search again.")
        pos = max(0, body.casefold().find(needle.casefold()) - 85) if needle and len(body) > 340 else 0
        snippet = (
            body
            if full
            else (("…" if pos else "") + body[pos : pos + 340] + ("…" if len(body) > pos + 340 else ""))
        )
        github = ""
        if source.get("repo") and source.get("commit"):
            github = (
                "https://github.com/"
                + source["repo"]
                + "/blob/"
                + source["commit"]
                + "/"
                + quote(r["f"])
                + "#L"
                + str(start)
            )
        ident = r["id"] + ("." + str(item["_span"]) if item.get("_span") else "")
        return dict(
            github=github,
            commit=source.get("commit", ""),
            binary=file.suffix.lower() in ART | OFFICE,
            id=ident,
            revision=r["rev"][:16],
            space=source.get("space", r["s"]),
            source=r["s"],
            minds=source.get("minds", True),
            dated=item.get("dated", False),
            host=source.get("host", "local"),
            relative=r["f"],
            path=str(file),
            line=start,
            end=item["end"],
            title=item["title"],
            snippet=snippet,
            mind=item["mind"],
            kind=item["kind"],
            status=item["status"],
            date=item["date"],
            until=item["until"],
            verified=item.get("verified", ""),
            refs=item["refs"],
            key=item["key"],
            replaces=item["replaces"],
            replacement=item["replacement"],
            actions=["open", "cite"],
        )

    def open(self, ident, revision, context=1, ui=False):
        db = connect(self.db)
        try:
            db.execute("BEGIN")
            key, sep, length = ident.partition(".")
            if sep and not re.fullmatch(r"[1-7]", length):
                raise ValueError("Unavailable passage")
            span = int(length or 0)
            row = db.execute("SELECT * FROM passages WHERE id=?", (key,)).fetchone()
            if (
                not row
                or (not ui and not self.sources[row["s"]].get("minds", True))
                or row["s"] not in self.available()
                or row["rev"][:16] != revision
            ):
                raise ValueError("Source unavailable or changed. Search again.")
            item = json.loads(row["meta"])
            if span:
                neighbors = db.execute(
                    "SELECT meta FROM passages WHERE s=? AND f=? AND rev=? AND idx BETWEEN ? AND ? ORDER BY idx",
                    (row["s"], row["f"], row["rev"], row["idx"] + 1, row["idx"] + span),
                ).fetchall()
                if len(neighbors) != span:
                    raise ValueError("Source changed. Search again.")
                for later in neighbors:
                    part = json.loads(later["meta"])
                    item["body"] += ("" if item["end"] == part["line"] else "\n") + part["body"]
                    item["end"] = part["end"]
                item["_span"] = span
            hit = self.address(row, item, True)
            n = min(3, max(0, int(context)))
            hit["context"] = []
            for r in db.execute(
                "SELECT meta,idx FROM passages WHERE s=? AND f=? AND rev=? AND idx BETWEEN ? AND ? ORDER BY idx",
                (row["s"], row["f"], row["rev"], row["idx"] - n, row["idx"] + span + n),
            ):
                if row["idx"] < r[1] <= row["idx"] + span:
                    continue
                part = item if r[1] == row["idx"] else json.loads(r[0])
                hit["context"].append(
                    dict(line=part["line"], end=part["end"], body=part["body"], selected=r[1] == row["idx"])
                )
            return hit
        finally:
            db.close()

    def search(self, raw, limit=6, space_hint="", semantic=True, ui=False, related=False):
        body, filters, exact = parse_query(raw)
        scope = self.describe(ui)
        # Prefer canonical IDs. A short label is safe only when unique in this
        # caller's visible catalog. Never resolve it against hidden collections.
        label = filters.get("source")
        if label and not any(s["id"] == label for s in scope["coverage"]):
            matches = [s["id"] for s in scope["coverage"] if s["space"].lower() == label]
            if len(matches) == 1:
                filters["source"] = matches[0]
        spaces = [
            s
            for s in scope["coverage"]
            if all(
                filters.get(f, s[k].lower()) == s[k].lower()
                for f, k in (("space", "space"), ("source", "id"), ("host", "host"))
            )
        ]
        scope["coverage"] = spaces
        scope["filters"] = filters
        asked_for_meaning = semantic and not exact and len(WORD.findall(body)) >= 2 and len(body) >= 5
        scope["provisional"] = bool(
            asked_for_meaning
            and self.config.get("semantic")
            and (
                self.embedding_state in {"loading", "building"}
                or (
                    self.embedding_state == "ready" and (not self.matrix or self.matrix[0] != self.generation)
                )
            )
        )
        if scope["provisional"]:
            scope["notice"] = "Semantic index warming. Retry this search when it is ready."
        good = [s["id"] for s in spaces if s["state"] in ("ready", "partial")]
        scope["hits"] = []
        scope["mode"] = "literal" if exact else "keywords"
        scope["partial"] = not spaces or any(s["state"] != "ready" for s in spaces)
        if not good or not raw.strip():
            return scope
        db = connect(self.db)
        try:
            db.execute("BEGIN")
            self._rank(
                db, scope, good, body, filters, exact, max(1, min(20, int(limit))), space_hint, semantic
            )
            if scope.get("related") and not related and not scope["provisional"]:
                scope["related_count"] = len(scope["hits"])
                scope["hits"] = []
                scope["notice"] = (
                    "No strong match in the searched sources. Use related=true to explore weaker leads."
                )
        finally:
            db.close()
        return scope

    def _rank(self, db, out, good, body, filters, exact, limit, hint, semantic):
        where = ["p.s IN (" + ",".join("?" for x in good) + ")"]
        args = list(good)
        for k, expr in (
            ("mind", "lower(ltrim(json_extract(p.meta,'$.mind'),'@'))=?"),
            ("kind", "lower(json_extract(p.meta,'$.kind'))=?"),
            ("since", "json_extract(p.meta,'$.date')>=?"),
            ("asof", "json_extract(p.meta,'$.date')<=?"),
        ):
            if k in filters:
                where.append(expr)
                args.append(filters[k].lstrip("@") if k == "mind" else filters[k])
        condition = " AND ".join(where)
        fields = "p.id,p.s,p.f,p.rev,p.meta,p.idx,f.stamp"
        source = "passages p JOIN files f ON f.s=p.s AND f.f=p.f"
        base = "SELECT " + fields + " FROM " + source
        words = terms(body)
        lex = []
        expanded_lex = []
        aliases = {s: vocabulary(self.sources[s], words) for s in good}
        candidates = {}
        literal_rows = {}
        if exact:
            prefilter = " AND ".join("instr(folded,?)>0" for _ in exact)
            rows = db.execute(
                base
                + " WHERE "
                + condition
                + " AND (p.s,p.f) IN (SELECT s,f FROM files WHERE s IN ("
                + ",".join("?" for _ in good)
                + ") AND "
                + prefilter
                + ") ORDER BY p.s,p.f,p.idx",
                [*args, *good, *(normalize(s) for s in exact)],
            )
            for r, x in exact_matches(rows, exact, words):
                lex.append(r["id"])
                candidates[r["id"]] = r
                literal_rows[r["id"]] = x
        elif words:
            query = " OR ".join('"' + t + '"' + ("*" if len(t) >= 3 else "") for t in words)
            for term in words:
                expanded = number_words(term)
                if expanded:
                    query += ' OR "' + expanded + '"'
            for r in db.execute(
                base
                + " JOIN words ON words.rowid=p.rowid WHERE words MATCH ? AND "
                + condition
                + " ORDER BY bm25(words,2.0,1.0,0.6),p.id LIMIT 100",
                [query, *args],
            ):
                candidates[r["id"]] = r
                lex.append(r["id"])
            # Domain vocabulary is collection-specific and complements the
            # ordinary lexical ranking. Never expand a quote or a bare flag.
            if words:
                for slug, groups in aliases.items():
                    extras = sorted(set().union(*groups))[:18]
                    if not extras:
                        continue
                    synonym_query = query + " OR " + " OR ".join('"' + t + '" ' for t in extras)
                    for r in db.execute(
                        base
                        + " JOIN words ON words.rowid=p.rowid WHERE words MATCH ? AND p.s=? AND "
                        + condition
                        + " ORDER BY bm25(words,2.0,1.0,0.6),p.id LIMIT 32",
                        [synonym_query, slug, *args],
                    ):
                        candidates[r["id"]] = r
                        expanded_lex.append(r["id"])
        elif not body.strip() and filters:
            for r in db.execute(
                base + " WHERE " + condition + " ORDER BY json_extract(p.meta,'$.date') DESC,p.id LIMIT 100",
                args,
            ):
                candidates[r["id"]] = r
                lex.append(r["id"])
        dense = []
        sim = {}
        mat = self.matrix
        # No embedding for identifiers, quotations, short typeahead or metadata-only queries.
        if (
            semantic
            and not exact
            and mat
            and mat[3] is not None
            and len(WORD.findall(body)) >= 2
            and len(body) >= 5
        ):
            vec = self.enc.vector(body)
            scores = mat[3] @ vec
            pool = {}
            for i in self.enc.np.argsort(-scores):
                if scores[i] < 0.27:
                    break
                key, rev = mat[2][i]
                pool[key] = (rev, float(scores[i]))
            keys = list(pool)
            for start in range(0, len(keys), 300):
                group = keys[start : start + 300]
                for r in db.execute(
                    base + " WHERE " + condition + " AND p.id IN (" + ",".join("?" for _ in group) + ")",
                    [*args, *group],
                ):
                    if pool[r["id"]][0] == r["rev"]:
                        candidates[r["id"]] = r
                        sim[r["id"]] = pool[r["id"]][1]
                if len(sim) >= 50:
                    break
            dense = [k for k in pool if k in sim][:50]
            out["mode"] = "hybrid"
        scores = {}
        for group, weight in ((lex, 1), (dense, 1), (expanded_lex, 0.55)):
            for rank, key in enumerate(group, 1):
                scores[key] = scores.get(key, 0) + weight / (10 + rank)
        asof = filters.get("asof") or dt.date.today().isoformat()
        trials = bool(
            re.search(
                r"\b(tried|try|trial|attempt(?:ed)?|test(?:ed)?|experiment(?:s|ed)?|evaluat(?:e|ed|ion))\b",
                body,
                re.I,
            )
        )
        policy = bool(
            re.search(
                r"\b(should|permitted|allow(?:ed)?|permission|authorize[ds]?|safe|may|rule|can|current(?:ly)?)\b",
                body,
                re.I,
            )
        )
        links = timeline(db, good, asof)
        following = {}
        now_links = timeline(db, good, dt.date.today().isoformat()) if filters.get("asof") else links
        for k, score in list(scores.items()):
            r = candidates[k]
            x = json.loads(r["meta"])
            newer = links.get((r["s"], x["key"].casefold()))
            if not newer:
                continue
            latest, meta = newer
            # A successor must also pass typed filters and live source checks.
            target = db.execute(
                base + " WHERE " + condition + " AND p.id=?", [*args, latest["id"]]
            ).fetchone()
            if target is None:
                continue
            try:
                path = Path(self.sources[target["s"]]["root"]).expanduser() / target["f"]
                stamp = file_stamp(path)
                if (portable(stamp) if self.sources[target["s"]].get("peer") else stamp) != target["stamp"]:
                    out["partial"] = True
                    self.refresh.set()
                    continue
            except OSError:
                out["partial"] = True
                self.refresh.set()
                continue
            following[k] = target
            if not exact:
                candidates[target["id"]] = target
                scores[target["id"]] = max(score * 1.17, scores.get(target["id"], 0))
        ranked = []
        for k, score in scores.items():
            r = candidates[k]
            x = literal_rows.get(k) or json.loads(r["meta"])
            cfg = self.sources[r["s"]]
            prior = x["status"].lower() in {"superseded", "replaced", "archived", "obsolete"} or bool(
                x["replacement"]
            )
            if filters.get("asof"):
                prior = False
            if k in following:
                x["replacement"] = json.loads(following[k]["meta"])["key"]
                prior = True
            if x["until"] and asof >= x["until"]:
                prior = True
            if prior:
                x["status"] = (
                    "superseded"
                    if x["replacement"]
                    else x["status"]
                    if x["status"] and x["status"] != "active"
                    else "expired"
                )
                if not exact:
                    score *= 0.22
            elif filters.get("asof") and x["status"].lower() in ("superseded", "replaced"):
                x["status"] = "at that date" if x["until"] else "historical"
                present = now_links.get((r["s"], x["key"].casefold()))
                x["replacement"] = present[1]["key"] if present else ""
            if x["status"].lower() in {"active", "decided", "current"}:
                score *= 1.12
            if hint and hint.lower() == cfg.get("space", r["s"]).lower():
                score *= 1.22
            plain = normalize(x["title"] + " " + r["f"] + " " + x["body"])
            if not exact:
                if any(fnmatch.fnmatchcase(r["f"], p) for p in cfg.get("authoritative", [])):
                    score *= 1.85 if policy else 1.24
                if (
                    policy
                    and not filters.get("asof")
                    and x["kind"] == "decision"
                    and x["dated"]
                    and not x["status"]
                ):
                    # A historical record has no claim to be today's policy.
                    score *= 0.66
                if (
                    x["kind"] == "runbook"
                    and re.search(r"\b(?:v?\d+\.\d+\.\d+|release notes|changelog)\b", x["title"], re.I)
                    and not re.search(r"\b(?:v?\d+\.\d+|version|release|changelog)\b", body, re.I)
                ):
                    score *= 0.6
                if x["kind"].lower() in ("proposal", "suggestion") or x["status"].lower() in (
                    "draft",
                    "proposed",
                    "rejected",
                ):
                    score *= 0.6 if policy else 0.85
                if trials and x["kind"].lower() in ("trial", "experiment", "test", "evaluation"):
                    score *= 8.0
                if x["kind"] == "trial" and not trials and not filters.get("kind"):
                    score *= 0.74
                if x["kind"] == "decision" and x["status"].lower() in {"current", "active"} and not trials:
                    score *= 1.22
            if r["f"].lower().endswith((".html", ".htm")) and not exact:
                score *= 0.94
            if not exact and body and normalize(body) in plain:
                score *= 1.36
            if words and all(t in plain for t in words):
                score *= 1.14
            if not exact and words:
                numbers = [number_words(t) for t in words if number_words(t)]
                if numbers and all(n in plain.replace("-", " ") for n in numbers):
                    score *= 1.45
            # Search headings and prose together. Weak semantic matches should
            # never overpower the top lexical hits just by occurring twice.
            if not exact and k in lex[:3] and words and policy and x["kind"] == "runbook":
                score *= 1.2
            if (
                not exact
                and len(words) >= 3
                and any(len(t) >= 4 and t in normalize(x["title"]) for t in words)
            ):
                score *= 1.2
            if k in expanded_lex and not exact:
                tokens = set(WORD.findall(plain))
                bridges = sum(1 for names in aliases[r["s"]] if names & tokens)
                score *= 1 + min(0.36, 0.16 * bridges)
            if sim.get(k, 0) > 0.3:
                score *= 1 + max(0, sim[k] - 0.3) * 2.6
            if not words and not exact and filters:
                # Metadata browsing is newest first.
                if not prior:
                    score += int(x["date"].replace("-", "")) if STAMP.fullmatch(x["date"]) else 0
            ranked.append((-score, k, x))
        seen = {}
        via = {r["id"] for r in following.values()}
        for _score, k, x in sorted(ranked):
            r = candidates[k]
            normalized = re.sub(r"[^a-z0-9]+", "", normalize(x["body"]))
            group = normalized if len(normalized) > 60 and not x["key"] else k
            if group not in seen and len(seen) >= limit:
                continue
            try:
                hit = self.address(r, x, needle=(exact or words or [""])[0])
            except (ValueError, OSError):
                out["partial"] = True
                self.refresh.set()
                continue
            if group in seen:
                seen[group].setdefault("mirrors", []).append(hit["relative"])
                continue
            seen[group] = hit
            hit["match"] = (
                "literal"
                if exact
                else ("both" if k in lex and k in dense else "meaning" if k in dense else "words")
            )
            if k in expanded_lex and k not in lex and k not in dense:
                hit["match"] = "vocabulary"
            if k in following:
                newer = following[k]
                hit["current"] = {"id": newer["id"], "revision": newer["rev"][:16], "key": x["replacement"]}
            if filters.get("asof") and not following.get(k):
                present = now_links.get((r["s"], x["key"].casefold()))
                if present and not ("mind" in filters or "kind" in filters):
                    hit["current"] = {
                        "id": present[0]["id"],
                        "revision": present[0]["rev"][:16],
                        "key": present[1]["key"],
                    }
            if k in via and k not in dense and k not in lex:
                hit["match"] = "replacement"
            out["hits"].append(hit)
        if out["hits"] and not exact and len(WORD.findall(body)) > 2:
            top = out["hits"][0]
            first = json.loads(candidates[top["id"]]["meta"])
            hay = normalize(first["title"] + " " + first["body"])
            overlap = sum(w in hay for w in words) / max(1, len(words))
            direct_fact = re.match(r"^(?:who|whose|which|when|where)\b", normalize(body))
            floor = 0.40 if direct_fact else 0.32
            ambiguous = sim.get(top["id"], 0) < floor and overlap <= (0.5 if out["mode"] == "hybrid" else 0.3)
            if (
                trials
                and top["kind"].lower() in ("trial", "experiment", "test", "evaluation")
                and top["match"] == "meaning"
            ):
                ambiguous = False
            out["related"] = top["match"] != "replacement" and (ambiguous or missing_evidence(body, hay))
