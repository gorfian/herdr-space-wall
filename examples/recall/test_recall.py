"""Offline integration and regression checks for the Recall examples."""

import datetime as dt
import io
import json
import stat
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib import error, request
from zipfile import ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog
import indexer as idx
import install
import personal
import recall
import sources

import board


def put(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
    return path


class Corpus(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.home = self.root / "cache"
        self.home.mkdir()
        self.docs = self.root / "reference"
        self.docs.mkdir()
        self.cfg = dict(
            id="handbook",
            host="library",
            space="studio",
            root=str(self.docs),
            include=["**.txt", "**.md", "**.html"],
            export=True,
        )
        self.settings = dict(collections=[self.cfg])

    def add(self, name, body):
        return put(self.docs / name, body)

    def scan(self):
        ix = idx.Index(self.home, self.settings)
        ix.scan()
        return ix


class SearchTests(Corpus):
    def test_query(self):
        q, scope, exact = idx.parse_query('a:5 hello “kind:west” mind:"Summer Rain" host:library since:1w')
        self.assertEqual(q, "a:5 hello")
        self.assertEqual(scope["mind"], "summer rain")
        self.assertEqual(scope["since"], (dt.date.today() - dt.timedelta(days=7)).isoformat())
        self.assertEqual(exact, ["kind:west"])
        for invalid in ('"unfinished', "asof:2020-02-31", "since:2024-01-01 asof:2020-01-01", "a" * 513):
            self.assertRaises(ValueError, idx.parse_query, invalid)

    def test_deep_link_and_exact_span(self):
        self.add(
            "docs/guide.md",
            "# Preface\n"
            + ("rain on the tent\n" * 1100)
            + "\n## Section\nOne copper bell!\n\nWe left at noon.",
        )
        ix = self.scan()
        hit = ix.search('space:studio host:library "One copper bell!"')["hits"][0]
        self.assertGreater(hit["line"], 1080)
        self.assertIn("One copper bell!", ix.open(hit["id"], hit["revision"])["snippet"])
        self.assertFalse(ix.search('"one copper bell?"')["hits"])
        self.assertFalse(ix.search('space:test "one copper bell!"')["coverage"])
        self.assertEqual(ix.search("copper", space_hint="other")["hits"][0]["id"], hit["id"])

    def test_quote_split_across_boundaries(self):
        self.add("s.md", "a" * 738 + "the blue house\n\n" + "b" * 177 + " fast walk\n\nto the chair.")
        ix = self.scan()
        self.assertEqual(len(ix.search('"the blue house"')["hits"]), 1)
        hit = ix.search('"fast walk to the chair."')["hits"][0]
        self.assertIn("fast walk", hit["snippet"])
        self.assertTrue(hit["end"] > hit["line"])
        reopened = ix.open(hit["id"], hit["revision"], context=0)
        self.assertIn("fast walk to the chair.", idx.normalize(reopened["snippet"]))
        self.assertEqual(hit["end"], reopened["end"])
        self.assertEqual(len(reopened["context"]), 1)
        self.assertRaises(ValueError, ix.open, hit["id"] + "99", hit["revision"])

    def test_numbers_vocabulary_and_identifiers(self):
        self.add("route.md", "Count twenty-eight books in the reading room.\nReturn at --end-of-day.")
        self.cfg["vocabulary"] = [["books", "volumes"]]
        ix = self.scan()
        self.assertTrue(ix.search("28")["hits"])
        self.assertEqual(ix.search("volumes")["hits"][0]["match"], "vocabulary")
        self.assertFalse(ix.search('"volumes"')["hits"])
        self.assertEqual(ix.search("--end-of-day")["mode"], "literal")

    def test_question_asks_for_missing_field(self):
        self.add("morning.md", "The van used for parcel delivery has a red stripe.")
        ix = self.scan()
        q = "What brand of van is used for parcel delivery?"
        answer = ix.search(q)
        self.assertEqual(answer["related_count"], 1)
        self.assertFalse(answer["hits"])
        self.assertTrue(ix.search(q, related=True)["hits"])

    def test_lexical_fallback_and_literal_punctuation(self):
        self.add("one.md", "---\nby: Ash\n---\n## Small cave\natlas/query/list")
        self.add("two.md", "---\nby: Ashley\n---\n## Small cave\natlas-query-list")
        ix = self.scan()
        self.assertEqual(len(ix.search("mind:ash cave")["hits"]), 1)
        self.assertEqual(len(ix.search('mind:@Ash "atlas/query/list"')["hits"]), 1)
        self.assertFalse(ix.search('mind:Ashley "atlas/query/list"')["hits"])
        self.assertEqual(ix.search("atlas")["mode"], "keywords")
        self.assertEqual(len(ix.search("atlas", limit=1)["hits"]), 1)

    def test_changed_deleted_and_withdrawn(self):
        p = self.add("s.md", "painted sail")
        ix = self.scan()
        hit = ix.search("painted")["hits"][0]
        put(p, "revoked old title")
        self.assertFalse(ix.search("painted")["hits"])
        self.assertRaises(ValueError, ix.open, hit["id"], hit["revision"])
        ix.scan()
        self.assertFalse(ix.search("painted")["hits"])
        self.assertTrue(ix.search("revoked")["hits"])
        put(p, "---\nstatus: withdrawn\n---\nStill painted")
        ix.scan()
        self.assertFalse(ix.search("painted")["hits"])
        put(p, "---\nvisibility: private\n---\nStill painted")
        ix.scan()
        self.assertFalse(ix.search("painted")["hits"])
        p.unlink()
        ix.scan()
        with idx.connect(ix.db) as db:
            for table in ("words", "files", "passages"):
                self.assertEqual(db.execute("SELECT COUNT(*) FROM " + table).fetchone()[0], 0)
        db.close()

    def test_explicit_link_without_repeated_keywords(self):
        self.add("a.md", "---\nid: ALPHA\nvalid_from: 2024-01-01\n---\nOchre curtains.")
        self.add(
            "b.md", "---\nid: BETA\nsupersedes:\n  - ALPHA\nvalid_from: 2024-02-01\n---\nUse a blue shade."
        )
        self.add(
            "c.md", "---\nid: GAMMA\nsupersedes: [BETA]\nvalid_from: 2024-03-01\n---\nThe window stays open."
        )
        ix = self.scan()
        self.assertEqual(ix.search("ochre")["hits"][0]["key"], "GAMMA")
        old = ix.search('"ochre"')["hits"][0]
        self.assertEqual(old["key"], "ALPHA")
        self.assertEqual(old["current"]["key"], "GAMMA")
        self.assertEqual(ix.search("ochre asof:2024-01-25")["hits"][0]["key"], "ALPHA")
        self.assertEqual(ix.search("ochre asof:2024-02-25")["hits"][0]["key"], "BETA")
        self.assertEqual(len(ix.search("ochre asof:2022-12-12")["hits"]), 0)
        current = old["current"]
        self.assertIn("window", ix.open(current["id"], current["revision"])["snippet"])

    def test_revocation_restarts_and_availability(self):
        self.add("s.md", "dance ticket")
        ix = self.scan()
        hit = ix.search("dance")["hits"][0]
        ix.status["handbook"]["checked"] = 0
        self.assertTrue(ix.search("dance")["partial"])
        self.assertFalse(ix.search("dance")["hits"])
        self.cfg["minds"] = False
        ix = self.scan()
        self.assertFalse(ix.search("dance")["coverage"])
        self.assertRaises(ValueError, ix.open, hit["id"], hit["revision"])
        self.assertTrue(ix.search("dance", ui=True)["hits"])
        self.settings["collections"] = []
        ix = self.scan()
        self.assertFalse(ix.search("dance", ui=True)["hits"])
        self.assertRaises(ValueError, ix.open, hit["id"], hit["revision"], 1, True)

    def test_includes_do_not_recurse_by_accident(self):
        for p in ["a.md", "b/c.md", "b/d/extra.md", "b/creds/f.md", ".hidden/x.md", "b/access-password.md"]:
            self.add(p, "Neptune")
        self.cfg["include"] = ["*.md", "b/*.md"]
        ix = self.scan()
        self.assertEqual(ix.describe()["coverage"][0]["passages"], 2)

    def test_symlink_never_opens(self):
        file = self.add("light.md", "Glass door")
        ix = self.scan()
        hit = ix.search("glass")["hits"][0]
        file.unlink()
        try:
            file.symlink_to(put(self.root / "other.txt", "Glass door"))
        except OSError:
            self.skipTest("No local symlink support")
        self.assertRaises(ValueError, ix.open, hit["id"], hit["revision"])
        ix.scan()
        self.assertFalse(ix.search("glass")["hits"])

    def test_html_skips_invisible_code_and_preserves_lines(self):
        self.add(
            "index.html",
            "<title>Beacon</title>\n<style>.volcano</style>\n<script>volcano</script>\n<p>The crag</p>",
        )
        ix = self.scan()
        self.assertFalse(ix.search("volcano")["hits"])
        hit = ix.search("crag")["hits"][0]
        self.assertEqual((hit["title"], hit["end"]), ("Beacon", 4))

    def test_mirror_is_not_a_vote(self):
        body = "One spring afternoon we counted all the copper coins in the fountain under the old trees."
        self.add("one.md", body + "\r\n")
        self.add("two.txt", body + "\n")
        hits = self.scan().search("copper")["hits"]
        self.assertEqual(len(hits), 1)
        self.assertEqual(len(hits[0]["mirrors"]), 1)

    def test_temporal_and_date_only(self):
        self.add("old.md", "## 2024-01-02 | Approval\nPaper bird")
        self.add("new.md", "## 2025-02-27 | Approval\nWooden bird")
        ix = self.scan()
        self.assertEqual(len(ix.search("since:2025-01-01")["hits"]), 1)
        self.assertEqual(ix.search("bird asof:2024-09-05")["hits"][0]["relative"], "old.md")


class LocalSources(Corpus):
    def test_document_and_artifacts(self):
        self.add("field-notes.txt", "Which field notes?")
        self.add("Copper vase.png", b"secret pixels")
        self.add("garden.py", "x = 'petal'")
        with patch.object(sources, "BLOCKED", {"private", "creds"}):
            sources.manage(self.home, "add", dict(type="artifacts", value=str(self.docs)))
        self.settings["collections"] = sources.optional(self.home)
        ix = self.scan()
        self.assertEqual(len(ix.search("copper", ui=True)["hits"]), 1)
        self.assertFalse(ix.search("copper")["hits"])
        self.assertFalse(ix.search("pixels", ui=True)["hits"])
        self.assertFalse(ix.search("petal", ui=True)["hits"])
        src = self.settings["collections"][0]
        sources.manage(self.home, "remove", dict(id=src["id"]))
        self.assertTrue((self.docs / "Copper vase.png").is_file())
        self.assertFalse(sources.optional(self.home))

    def test_readable_source_names(self):
        self.add("notes.md", "Beryl is green")
        self.settings["collections"][0].update(id="src-1029", space="gems", minds=False)
        ix = self.scan()
        self.assertFalse(ix.search("source:gems beryl")["hits"])
        self.assertEqual(ix.search("source:gems beryl", ui=True)["hits"][0]["source"], "src-1029")
        extra = dict(self.settings["collections"][0], id="src-2044")
        self.settings["collections"].append(extra)
        ix = self.scan()
        self.assertFalse(ix.search("source:gems beryl", ui=True)["coverage"])
        self.assertEqual(ix.search("source:src-2044 beryl", ui=True)["hits"][0]["source"], "src-2044")

    def test_protect_folder_choice(self):
        for p in [self.home, Path.home(), self.root, Path("/"), Path("not-absolute")]:
            self.assertRaises(
                ValueError, sources.manage, self.home, "add", dict(type="documents", value=str(p))
            )

    def test_origin_names(self):
        for p in (
            "../row.md",
            "/readme.md",
            "a/b/../x.txt",
            ".hidden/plan.md",
            "a/Credentials/main.md",
            "a/COM1.py",
            "demo/notes.md:label",
            "a/node_modules/xx.js",
            "a/key.env",
            "b/thing.exe",
            "secret.txt",
        ):
            self.assertFalse(sources.eligible(p))
        for name in ("acct/example.git", "acct/a/thing", "../outside", "http://example.org/a", "work"):
            self.assertRaises(ValueError, sources.github, self.home, name)

    def test_approved_snapshot_is_pinned_and_reversible(self):
        b = io.BytesIO()
        with ZipFile(b, "w") as z:
            z.writestr("root/src/notes.py", "print('sample vase')\n")
            z.writestr("root/../outside.py", "never copy")
            z.writestr("root/.hidden/notes.py", "unavailable")
            link = ZipInfo("root/src/link.py")
            link.external_attr = (stat.S_IFLNK | 0o777) << 16
            z.writestr(link, "../../elsewhere")
        with patch.object(
            sources, "fetch", side_effect=[json.dumps({"sha": "b" * 40}).encode(), b.getvalue()]
        ):
            sources.manage(self.home, "add", dict(type="github", value="example/library", minds=True))
        self.settings["collections"] = sources.optional(self.home)
        hit = self.scan().search("vase")["hits"][0]
        self.assertIn("/blob/" + "b" * 40 + "/src/notes.py#L1", hit["github"])
        self.assertFalse((self.home / "snapshots/outside.py").exists())
        self.assertEqual([p.name for p in (self.home / "snapshots").rglob("*.py")], ["notes.py"])
        sources.manage(self.home, "remove", dict(id=hit["source"]))
        self.assertFalse(Path(hit["path"]).exists())

    def test_office_extraction(self):
        try:
            import defusedxml.ElementTree  # noqa: F401
        except ImportError:
            self.skipTest("Install optional XML reader to exercise Office files")
        for ext, name, markup in [
            (".docx", "word/document.xml", "<doc><p><r><t>1234</t></r></p></doc>"),
            (".pptx", "ppt/slides/slide4.xml", "<slide><p><t>1234</t></p></slide>"),
            (".xlsx", "xl/worksheets/sheet2.xml", '<sheet><row><c r="A1"><v>1234</v></c></row></sheet>'),
        ]:
            b = io.BytesIO()
            with ZipFile(b, "w") as z:
                z.writestr(name, markup)
            self.assertIn("1234", sources.display_text(b.getvalue(), ext))

    def test_peer_no_queries_no_optional_data(self):
        self.add("a.md", "Pocket sundial")
        self.add("b.md", "---\nvisibility: private\n---\nRedacted text")
        self.cfg["export"] = False
        self.assertFalse(catalog.produce(self.settings, {"handbook": ""})["sources"])
        self.cfg["export"] = True
        self.cfg["minds"] = False
        self.assertFalse(catalog.produce(self.settings, {"handbook": ""})["sources"])
        self.cfg["minds"] = True
        first = catalog.produce(self.settings, {"handbook": ""})["sources"]
        self.assertEqual(set(first["handbook"]["files"]), {"a.md"})
        second = catalog.produce(self.settings, {"handbook": first["handbook"]["fingerprint"]})["sources"]
        self.assertTrue(second["handbook"]["same"])
        self.cfg["peer"] = "example"
        with patch.object(
            catalog, "retrieve", side_effect=[first, second, OSError("asleep"), second]
        ) as remote:
            ix = self.scan()
            before = ix.generation
            self.assertTrue(ix.search("sundial")["hits"])
            self.assertEqual(remote.call_count, 1)
            ix.scan()
            self.assertEqual(ix.generation, before)
            ix.scan()
            missing = ix.search("sundial")
            self.assertTrue(missing["partial"])
            self.assertFalse(missing["hits"])
            self.assertEqual(remote.call_count, 3)
            ix.scan()
            self.assertTrue(ix.search("sundial")["hits"])
            self.assertNotIn("sundial", str(remote.call_args_list))

    def test_exported_version_mismatch(self):
        self.add("a.md", "We found the moon")
        self.cfg["peer"] = "example"
        self.settings["peers"] = ["example"]
        with patch.object(catalog.subprocess, "run") as run:
            run.return_value.stdout = catalog.gzip.compress(b'{"version":"future"}')
            result = self.scan().search("moon")
            self.assertTrue(result["partial"])
            self.assertFalse(result["hits"])
            self.assertNotIn(b"moon", run.call_args.kwargs["input"])


class Messages(Corpus):
    def setUp(self):
        super().setUp()
        self.client = board.Board.__new__(board.Board)
        self.client.channels = ["general"]
        self.client.site = "https://example.org"
        self.client.sender_id = 23
        self.message = dict(
            type="stream",
            display_recipient="general",
            subject="A new day",
            timestamp=1751000000,
            id=404,
            stream_id=42,
            sender_id=23,
            sender_full_name="Visitor",
            content="Sunrise",
        )

    def test_sender_filter_and_narrow(self):
        rows = [
            dict(self.message, type="private"),
            dict(self.message, display_recipient="elsewhere"),
            dict(self.message, sender_id=24),
            self.message,
        ]
        with patch.object(self.client, "fetch", return_value=rows) as fake:
            out = self.client.search("moon", 10, True)
            self.assertEqual(len(out["hits"]), 1)
            narrow = json.loads(fake.call_args.args[0]["narrow"])
            self.assertIn({"operator": "sender", "operand": 23}, narrow)
            self.assertEqual(out["hits"][0]["url"], "https://example.org/#narrow/channel/42/near/404")

    def test_deleted_or_changed_post_does_not_reopen(self):
        hit = self.client.hit(self.message)
        for rows in ([], [dict(self.message, content="Moved")], [dict(self.message, type="private")]):
            with patch.object(self.client, "fetch", return_value=rows):
                self.assertRaises(ValueError, self.client.open, hit["id"], hit["revision"])

    def test_offline_is_partial(self):
        with patch.object(self.client, "fetch", side_effect=OSError()):
            self.assertTrue(self.client.search("moon", 8)["partial"])


class Inputs(Corpus):
    def setUp(self):
        super().setUp()
        self.sid = "00000000-1111-2222-3333-444444444444"
        self.t = 1601000000
        self.words = personal.MyWords(self.home)

    def log(self, app, *texts):
        path, key, ts, data = personal.HISTORY[app]
        rows = [
            {key: self.sid, ts: (self.t + i * 20) * (1 if app == "codex" else 1000), data: txt}
            for i, txt in enumerate(texts)
        ]
        return put(self.home / path, "".join(json.dumps(r) + "\n" for r in rows))

    def test_only_input_lines_and_exclusions(self):
        for src in personal.HISTORY:
            self.log(
                src,
                "[relay] notification",
                "/clear",
                "<queue>notice</queue>",
                "secret password: value",
                "123, 456",
                "[Pasted text #1 +4 lines]",
                "!ls",
                "My rose garden",
                "> Quoted question\n\nAster",
            )
        hits = self.words.request(dict(op="words"))["hits"]
        self.assertEqual(len(hits), 6)
        self.assertEqual({r["snippet"] for r in hits}, {"My rose garden", "Aster"})
        self.assertEqual(len(self.words.request(dict(op="words", app="codex", query="garden"))["hits"]), 1)
        self.assertFalse(self.words.request(dict(op="words", query="quoted question"))["hits"])
        self.assertFalse((self.home / "recall.sqlite3").exists())

    def test_wrapper_answers(self):
        text = '<send_user_message_question_reply>\n[{"answer":"Dawn","question":"Sunrise?"}]\n</send_user_message_question_reply>'
        self.assertEqual(personal.clean_input(text), "Dawn")
        self.assertEqual(personal.clean_input("> Sunrise?\nDawn"), "Dawn")

    def test_lossy_paste_does_not_attach_the_next_reply(self):
        self.log("claude", "fix this [Pasted text #1 +40 lines]", "fix this")
        rows, _ = personal.read_all(self.home, "claude")
        self.assertTrue(rows[1]["trimmed"])
        events = [
            ("user", "fix this\nomitted passage", self.t),
            ("assistant", "first", self.t + 1),
            ("user", "fix this", self.t + 20),
            ("assistant", "second", self.t + 21),
        ]
        with patch.object(personal, "transcript", return_value=events):
            self.assertFalse(personal.expand(self.home, rows[1], rows)["matched"])
            self.assertEqual(personal.expand(self.home, rows[0], rows)["context"][0]["reply"], "second")
        self.assertEqual(personal.clean_input("/goal paint the wall"), "/goal paint the wall")
        self.assertFalse(personal.clean_input("/clear"))

    def test_counterpart_must_also_pick_this_input(self):
        self.log("claude", "yes", "yes")
        rows, _ = personal.read_all(self.home, "claude")
        events = [("user", "yes", self.t + 21), ("assistant", "second", self.t + 22)]
        with patch.object(personal, "transcript", return_value=events):
            self.assertFalse(personal.expand(self.home, rows[1], rows)["matched"])
            self.assertTrue(personal.expand(self.home, rows[0], rows)["matched"])

    def test_empty_and_oversize_turns_stop_replies(self):
        for app in ("claude", "codex"):
            self.log(app, "north")
            rows, _ = personal.read_all(self.home, app)
            for size in (30, 2_100_000):
                events = []
                for i, (role, content) in enumerate(
                    [("user", "north"), ("assistant", "first"), ("user", None), ("assistant", "unrelated")]
                ):
                    blocks = (
                        [dict(type="image", data="b" * size)]
                        if not content
                        else [dict(type="text", text=content)]
                    )
                    if app == "codex":
                        file = self.home / (".codex/sessions/2026/01/01/rollout-test-" + self.sid + ".jsonl")
                        events.append(
                            dict(
                                type="response_item",
                                timestamp=self.t + i,
                                payload=dict(type="message", role=role, content=blocks),
                            )
                        )
                    else:
                        file = self.home / (".claude/projects/demo/" + self.sid + ".jsonl")
                        events.append(dict(type=role, timestamp=self.t + i, message=dict(content=blocks)))
                put(file, "".join(json.dumps(event) + "\n" for event in events))
                hit = personal.expand(self.home, rows[0], rows)
                self.assertEqual(hit["context"][0]["reply"], "first")

    def test_unambiguous_history(self):
        f = self.log("claude", "Open gate", "Yes", "Yes")
        logfile = self.home / ".claude/projects/synthetic" / (self.sid + ".jsonl")
        events = []
        for i, (prompt, answer) in enumerate([("Open gate", "Green"), ("Yes", "Gold"), ("Yes", "Rose")]):
            events.extend(
                [
                    dict(
                        type="user",
                        timestamp=self.t + i * 20,
                        sessionId=self.sid,
                        message=dict(content=prompt),
                    ),
                    dict(
                        type="assistant",
                        timestamp=self.t + i * 20 + 2,
                        sessionId=self.sid,
                        message=dict(
                            content=[
                                dict(type="thinking", thinking="hidden"),
                                dict(type="tool_use", text="discard"),
                                dict(type="text", text=answer),
                            ]
                        ),
                    ),
                    dict(
                        type="user",
                        timestamp=self.t + i * 20 + 3,
                        sessionId=self.sid,
                        message=dict(content=[dict(type="tool_result", text="discard")]),
                    ),
                    dict(
                        type="user",
                        timestamp=self.t + i * 20 + 4,
                        sessionId=self.sid,
                        message=dict(content="[relay] request"),
                    ),
                    dict(
                        type="assistant",
                        timestamp=self.t + i * 20 + 5,
                        sessionId=self.sid,
                        message=dict(content="other task"),
                    ),
                ]
            )
        put(logfile, "\n".join(json.dumps(e) for e in events))
        hits = self.words.request(dict(op="words", query="Yes"))["hits"]
        self.assertEqual(len(hits), 2)
        for r, want in zip(hits, ("Rose", "Gold")):
            data = self.words.request(dict(op="conversation", id=r["id"]))
            self.assertTrue(data["matched"])
            self.assertEqual(want, next(x["reply"] for x in data["context"] if x["selected"]))
            for bad in ("hidden", "discard", "other task", "[relay]"):
                self.assertNotIn(bad, str(data))
        f.unlink()
        self.assertIn("error", self.words.request(dict(op="conversation", id=hits[0]["id"])))

    def test_ambiguous_or_unmatched(self):
        events = [("user", "Yes", self.t + 0.3), ("user", "Yes", self.t + 1.0)]
        self.assertIsNone(personal.anchor(events, self.t, "Yes"))
        self.assertIsNone(personal.anchor(events, self.t + 1000, "Yes"))
        self.assertIsNone(personal.anchor(events, self.t, "Not yes"))
        self.log("agy", "Mountain trail")
        row = self.words.request(dict(op="words"))["hits"][0]
        opened = self.words.request(dict(op="conversation", id=row["id"]))
        self.assertFalse(opened["matched"])
        self.assertEqual(opened["prompt"], "Mountain trail")

    def test_rolldown_and_agy_text_only(self):
        t = self.t
        for app in ("codex", "agy"):
            self.log(app, "Fence")
            if app == "codex":
                path = ".codex/sessions/2020/09/25/rollout-1-" + self.sid + ".jsonl"
                body = [
                    dict(
                        type="response_item",
                        timestamp=t,
                        payload=dict(
                            type="message", role="user", content=[dict(type="input_text", text="Fence")]
                        ),
                    ),
                    dict(
                        type="response_item",
                        timestamp=t + 1,
                        payload=dict(type="reasoning", content=[dict(type="text", text="hidden")]),
                    ),
                    dict(
                        type="response_item",
                        timestamp=t + 2,
                        payload=dict(
                            type="message", role="assistant", content=[dict(type="output_text", text="Paint")]
                        ),
                    ),
                ]
            else:
                path = (
                    ".gemini/antigravity-cli/brain/" + self.sid + "/.system_generated/logs/transcript.jsonl"
                )
                body = [
                    dict(type="USER_INPUT", created_at=t, content="<USER_REQUEST>\nFence\n</USER_REQUEST>"),
                    dict(
                        type="PLANNER_RESPONSE", created_at=t + 1, thinking="hidden", tool_calls=["discard"]
                    ),
                    dict(type="PLANNER_RESPONSE", created_at=t + 2, source="MODEL", content="Paint"),
                ]
            put(self.home / path, "\n".join(json.dumps(x) for x in body))
            r = self.words.request(dict(op="words", app=app))["hits"][0]
            context = self.words.request(dict(op="conversation", id=r["id"]))["context"]
            self.assertEqual(len(context), 1)
            self.assertEqual(context[0]["reply"], "Paint")

    def test_exact_conversation_navigation_and_long_reply(self):
        self.log("claude", "Pin it", "In the rain?", "Even now")
        path = self.home / ".claude/projects/demo" / (self.sid + ".jsonl")
        answer = "A" * 18000 + "B" * 18000 + "1234"
        events = []
        for i, (prompt, reply) in enumerate(
            [("Pin it", "A marker"), ("In the rain?", answer), ("Even now", "Yes")]
        ):
            for j, txt in enumerate([prompt, reply]):
                events.append(
                    dict(
                        type=["user", "assistant"][j],
                        timestamp=self.t + i * 20 + j,
                        sessionId=self.sid,
                        message={"content": txt},
                    )
                )
        put(path, "".join(json.dumps(r) + "\n" for r in events))
        hits = self.words.request(dict(op="words", app="claude"))["hits"]
        req = dict(op="conversation", app="claude", id=hits[1]["id"], radius=0)
        data = self.words.request(req)
        self.assertEqual(data["position"], 2)
        self.assertEqual(data["total"], 3)
        self.assertEqual(data["previous"], hits[2]["id"])
        self.assertEqual(data["following"], hits[0]["id"])
        self.assertEqual(self.words.request(dict(req, id=data["previous"]))["prompt"], "Pin it")
        self.assertEqual(self.words.request(dict(req, id=data["following"]))["prompt"], "Even now")
        self.assertEqual(data["context"][0]["pages"], 3)
        self.assertEqual(
            "".join(self.words.request(dict(req, page=i))["context"][0]["reply"] for i in range(3)), answer
        )
        self.assertIn("error", self.words.request(dict(req, app="codex")))

    def test_pagination_and_related_on_opt_in(self):
        self.log("codex", *["morning %d" % i for i in range(25)])
        self.assertEqual(self.words.request(dict(op="words", offset=12))["hits"][0]["snippet"], "morning 12")
        self.assertEqual(self.words.request(dict(op="words", offset=24))["hits"][0]["snippet"], "morning 0")
        self.assertFalse(self.words.cache)


class Installer(Corpus):
    def test_public_default_off_and_reversible_keymap(self):
        original = '{"global":{"ctrl-j":"unrelated"},"terminal":{"ctrl-b":"custom"}}'
        put(self.home / "keys.json", original)
        with patch("builtins.print"):
            files, backup = install.install(self.home, bind=True)
            self.assertIn("keys.json", files)
            self.assertEqual((backup / "keys.json").read_text(), original)
            self.assertFalse((self.home / "mods/my-words").exists())
            self.assertEqual(
                json.loads((self.home / "recall/settings.json").read_bytes()),
                dict(personal=False, semantic=False, collections=[]),
            )
            self.assertEqual(install.install(self.home, bind=True)[0], [])
            install.install(self.home, personal=True, bind=True)
        data = json.loads((self.home / "keys.json").read_bytes())
        self.assertEqual(data["terminal"], {"ctrl-b": "custom"})
        self.assertEqual(data["global"]["ctrl-shift-h"], "mod.open:my-words")
        self.assertEqual(data["global"]["ctrl-shift-s"], "mod.open:recall")
        self.assertTrue((self.home / "mods/my-words/client.js").is_file())

    def test_reject_key_collision_before_writing(self):
        k = put(self.home / "keys.json", '{"global":{"ctrl-shift-h":"unrelated"}}')
        self.assertRaises(ValueError, install.install, self.home, bind=True, personal=True)
        self.assertFalse((self.home / "mods").exists())
        self.assertFalse((self.home / "recall/settings.json").exists())
        self.assertEqual(json.loads(k.read_bytes())["global"]["ctrl-shift-h"], "unrelated")

    def test_no_partial_install_after_a_file_error(self):
        old = put(self.home / "mods/recall/main.js", "original")
        real = install.atomic

        def fault(path, data):
            if path == self.home / "mods/recall/mod.json":
                raise OSError("disk full")
            real(path, data)

        with patch.object(install, "atomic", side_effect=fault):
            self.assertRaises(OSError, install.install, self.home, personal=True)
        self.assertEqual(old.read_bytes(), b"original")
        self.assertFalse((self.home / "mods/recall/recall.py").exists())


class EntryPoints(Corpus):
    def reader(self):
        self.settings["personal"] = True
        put(self.home / "settings.json", json.dumps(self.settings))
        with patch.object(idx.Index, "background"):
            reader = recall.Reader(self.home)
        reader.index.scan()
        return reader

    def test_tools_cannot_reach_inputs_or_enable_sources(self):
        reader = self.reader()
        for op in ("words", "conversation", "add", "sources", "remove"):
            self.assertIn("error", reader.dispatch(dict(op=op)))
        with patch.object(recall, "query", lambda home, payload: reader.dispatch(payload)):
            response = recall.rpc(
                self.home,
                dict(
                    id=1,
                    method="tools/call",
                    params=dict(name="recall_search", arguments=dict(op="words", ui=True, query="lemon")),
                ),
            )
            self.assertFalse(response["result"]["isError"])
            self.assertEqual(response["result"]["structuredContent"]["hits"], [])
        self.assertEqual(len(recall.TOOLS), 2)
        self.assertIsNone(recall.rpc(self.home, dict(method="notifications/initialized")))
        self.assertIn(
            "error", recall.rpc(self.home, dict(id=2, method="tools/call", params=dict(name="words")))
        )

    def test_no_message_contact_during_local_search(self):
        self.add("private-name.md", "stars")
        self.settings["messages"] = {"channels": ["general"]}
        rd = self.reader()
        with patch.object(recall, "Board") as remote:
            self.assertTrue(rd.dispatch(dict(op="search", query="stars"))["hits"])
            remote.assert_not_called()
        put(self.home / "settings.json", "{}")
        self.assertIn("error", rd.dispatch(dict(op="search", query="stars")))

    def test_http_nonce_origin_and_restricted_paths(self):
        reader = self.reader()
        with recall.Server(("127.0.0.1", 0), recall.Handler) as server:
            server.reader = reader
            loop = threading.Thread(target=server.serve_forever, daemon=True)
            loop.start()
            try:
                info = dict(port=server.server_port, key=reader.key)
                self.assertEqual(recall.call(info, dict(op="status"))["schema"], 1)
                self.assertRaises(
                    error.HTTPError, recall.call, dict(info, key="incorrect"), dict(op="status")
                )
                client = request.build_opener(request.ProxyHandler({}))
                for path, extra in (
                    ("/v1", {"Origin": "https://example.org"}),
                    ("/v1", {"Host": "example.org"}),
                    ("/other", {}),
                ):
                    req = request.Request(
                        "http://127.0.0.1:" + str(info["port"]) + path,
                        data=b"{}",
                        headers={"X-Recall": reader.key, **extra},
                    )
                    self.assertRaises(error.HTTPError, client.open, req)
                self.assertIn("error", recall.call(info, dict(op="open", id="../file", revision="1")))
            finally:
                server.shutdown()
                loop.join()


if __name__ == "__main__":
    unittest.main()
