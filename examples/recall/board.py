"""Explicit submitted searches of allowed Zulip channels. No DMs, writes or local archive."""

from __future__ import annotations

import base64
import configparser
import datetime as dt
import hashlib
import json
import re
import ssl
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib import parse, request


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Board:
    def __init__(self, profile):
        path = Path(profile["config"]).expanduser()
        cp = configparser.ConfigParser(interpolation=None)
        cp.read(path, encoding="utf-8")
        cfg = cp["api"]
        self.sender_id = profile.get("sender_id")
        self.channels = list(dict.fromkeys(profile["channels"]))[:8]
        self.site = cfg["site"].rstrip("/")
        url = parse.urlsplit(self.site)
        if url.scheme != "https" or not url.hostname or url.username or url.path or url.query or url.fragment:
            raise ValueError("Invalid board URL")
        self.auth = "Basic " + base64.b64encode((cfg["email"] + ":" + cfg["key"]).encode()).decode()
        ca = cfg.get("ca_file")
        self.tls = ssl.create_default_context(cafile=str(path.parent / ca) if ca else None)

    def fetch(self, params):
        opener = request.build_opener(
            NoRedirect, request.ProxyHandler({}), request.HTTPSHandler(context=self.tls)
        )
        url = self.site + "/api/v1/messages?" + parse.urlencode(params)
        req = request.Request(url, headers={"Authorization": self.auth})
        with opener.open(req, timeout=5) as r:
            return json.loads(r.read(4000000))["messages"]

    def hit(self, row, full=False):
        channel = row["display_recipient"]
        if row.get("type") != "stream" or channel not in self.channels:
            raise ValueError("Not an allowed channel")
        num = int(row["id"])
        text = row["content"]
        title = "#" + channel + " · " + row["subject"]
        rev = hashlib.sha256((title + "\n" + text).encode()).hexdigest()[:16]
        url = self.site + "/#narrow/channel/" + str(int(row["stream_id"])) + "/near/" + str(num)
        return dict(
            id="post-" + str(num),
            revision=rev,
            space=channel,
            source="messages",
            relative="#" + str(num),
            title=title,
            snippet=text[: 6000 if full else 380],
            kind="message",
            mind=row["sender_full_name"],
            date=dt.datetime.fromtimestamp(row["timestamp"], dt.timezone.utc).date().isoformat(),
            url=url,
            actions=["open", "cite"],
            match="message",
        )

    def open(self, ident, revision):
        num = int(ident[5:])
        # Re-check the channel and version. No private conversation is retrieved into the UI.
        for channel in self.channels:
            narrow = [{"operator": "channel", "operand": channel}, {"operator": "id", "operand": str(num)}]
            for row in self.fetch(
                dict(anchor=num, num_before=0, num_after=0, apply_markdown="false", narrow=json.dumps(narrow))
            ):
                if row["id"] == num:
                    h = self.hit(row, True)
                    if h["revision"] == revision:
                        return h
                    break
        raise ValueError("Message unavailable or edited")

    def search(self, query, limit, mine=False):
        if mine and (type(self.sender_id) is not int or self.sender_id < 1):
            raise ValueError("No personal sender configured")
        if (not query.strip() and not mine) or len(query) > 512:
            raise ValueError("Provide a short message search")
        number = re.fullmatch(r"#(\d+)", query.strip())

        def channel_search(channel):
            narrow = [{"operator": "channel", "operand": channel}]
            if mine:
                narrow.append({"operator": "sender", "operand": self.sender_id})
            if query.strip():
                narrow.append(
                    {"operator": "id", "operand": number[1]}
                    if number
                    else {"operator": "search", "operand": query}
                )
            params = dict(
                anchor="newest",
                num_before=min(20, limit),
                num_after=0,
                apply_markdown="false",
                narrow=json.dumps(narrow),
            )
            try:
                rows = self.fetch(params)
                hits = [
                    self.hit(row)
                    for row in rows
                    if row["type"] == "stream"
                    and row.get("display_recipient") == channel
                    and (not mine or row.get("sender_id") == self.sender_id)
                ]
                return hits, dict(id=channel, space=channel, state="ready")
            except Exception:
                return [], dict(id=channel, space=channel, state="offline")

        with ThreadPoolExecutor(max_workers=4) as pool:
            answers = list(pool.map(channel_search, self.channels))
        hits = [hit for group, _ in answers for hit in group]
        hits.sort(key=lambda h: -int(h["id"][5:]))
        coverage = [s for _, s in answers]
        return dict(
            hits=hits[:limit],
            coverage=coverage,
            mode="messages",
            messages=True,
            partial=any(s["state"] != "ready" for s in coverage),
        )
