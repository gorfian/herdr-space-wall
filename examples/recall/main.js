// Recall is optional. The query and results live only on this overlay instance.
// The reader binds a random loopback port. No search string crosses the exec boundary.
import { View, div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import {
  agents,
  checking,
  pickFolder,
  closeOverlay,
  exec,
  focused,
  layout,
  panes,
  props,
  openOverlay,
  keys,
  run,
  settings,
  setShared,
  shared,
  spaces,
  terminals,
  theme,
  window,
} from "herdr";

const clean = (s, n = 96) =>
  String(s || "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .trim()
    .slice(0, n);
import { local, connect } from "./client.js";
const hasNode = (node, id) => node?.id === id || !!node?.children?.some((c) => hasNode(c, id));
const text = (s, color, size = 12) => div().text_size(size).text_color(color).child(String(s));
const source = (r) =>
  r.url
    ? r.relative + "  ·  " + r.mind
    : r.relative + (r.binary ? "" : "  ·  L" + r.line + (r.end > r.line ? "–" + r.end : ""));
const cite = (r) =>
  r.github ||
  r.url ||
  r.path + (r.binary ? "" : ":" + r.line + (r.end > r.line ? "-" + r.end : "")) + " @ " + r.revision;
const stop = (_e, cx) => cx.stop_propagation();

// Keep code, quoted punctuation and lists intact. Reflow soft Markdown wraps in prose.
function excerpt(r, body) {
  if (!body || !/\.(?:md|rst|txt)$/i.test(r.relative || "") || body.includes("```")) return body;
  let lines = body.split("\n");
  if (lines[0]?.replace(/^#+\s*/, "") === r.title && lines.length > 1) lines.shift();
  let out = "";
  for (const line of lines) {
    const block = /^(?:\s|[*+-] |#{1,6}\s|>|\||\d+[.)]\s)/.test(line);
    const join = out && (block || /[.!?:"|]\s*$/.test(out)) ? "\n" : out ? " " : "";
    out += join + line.replace(/^#{1,6}\s/, "");
  }
  return out;
}

function liveRows(q, allowedSpaceIds = null) {
  const parts = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hidden = shared("names.hidden");
  const bySpace = new Map(),
    tabs = new Map();
  for (const s of spaces()) {
    bySpace.set(s.id, s);
    for (const tab of s.tabs || []) tabs.set(tab.id, { ...tab, spaceId: s.id });
  }
  const byAddress = new Map(agents().map((a) => [a.address, a]));
  const labels = new Map(terminals().map((t) => [t.address, t.labels || {}]));
  const out = [];
  for (const p of panes()) {
    if (!p.terminal) continue;
    const agent = byAddress.get(p.terminal),
      lab = labels.get(p.terminal) || {},
      tab = tabs.get(p.tab);
    const s = bySpace.get(tab?.spaceId || agent?.space);
    if (!s) continue;
    if (allowedSpaceIds && !allowedSpaceIds.has(s.id)) continue;
    const title = clean((!hidden && lab["space-wall.name"]) || (tab?.named && tab.name) || s.name);
    const info = clean(!hidden && lab["space-wall.info"]);
    const location = s.name + "  ·  " + (s.machine || "local") + "  ·  " + (tab?.name || p.terminal);
    const hay = [title, location, info, agent?.status].join(" ").toLowerCase();
    if (!parts.every((k) => hay.includes(k))) continue;
    out.push({
      id: "live:" + p.terminal,
      title,
      live: p.terminal,
      space: s.name,
      location,
      snippet: info || location,
      kind: agent?.status || "tab",
      exact: q && title.toLowerCase() === q.toLowerCase(),
    });
  }
  return out.sort((a, b) => Number(!!b.exact) - Number(!!a.exact));
}

// Match the reader's filter grammar, including quoted values and literal phrases.
// A tile lock is a constraint. A typed filter may narrow it, never replace it.
function fileQueryInSpace(q, space, coverage) {
  const name = space.toLowerCase();
  if (/["\u201c\u201d]/.test(space)) return null;
  const tokens = /(?:^|\s)(space|source):(?:"([^"]*)"|([^"\s]+))|"[^"]*"/gi;
  const query = q.replace(/[\u201c\u201d]/g, '"').replace(/[\u001c-\u001f\u0085]/g, " ");
  let hasSpace = false;
  let token;
  while ((token = tokens.exec(query))) {
    if (!token[1]) continue;
    const value = (token[2] || token[3] || "").trim().replace(/\s+/g, " ").toLowerCase();
    if (token[1].toLowerCase() === "space") {
      if (value !== name) return null;
      hasSpace = true;
    } else {
      // Source IDs win over labels. A label must be unique in the visible catalog.
      let match = coverage.find((s) => s.id === value);
      if (!match) {
        const byName = coverage.filter((s) => s.space.toLowerCase() === value);
        if (byName.length === 1) match = byName[0];
      }
      if (match?.space?.toLowerCase() !== name) return null;
    }
  }
  if (hasSpace) return q;
  return "space:" + (/\s/.test(space) ? '"' + space + '"' : space) + " " + q;
}

function locationLabel(data) {
  if (!data) return "Live tabs";
  const rows = data.coverage || [];
  if (!rows.length) return "No configured source matches";
  const n = rows.reduce((a, s) => a + (s.passages || 0), 0);
  const good = rows.filter((s) => s.state === "ready");
  const bad = rows.filter((s) => s.state !== "ready").map((s) => s.id + " " + s.state);
  const last = Math.min(...good.map((s) => s.checked || Infinity));
  const age = Number.isFinite(last) ? Math.max(0, Math.floor(Date.now() / 1000 - last)) : null;
  const suffix =
    age === null ? "" : "  ·  " + (age < 60 ? "checked just now" : Math.floor(age / 60) + "m ago");
  return (
    [
      data.mode === "messages" ? "Zulip" : n + (n === 1 ? " passage" : " passages"),
      good.map((s) => s.space).join(", "),
      bad.join(", "),
    ]
      .filter(Boolean)
      .join("  ·  ") + suffix
  );
}

export default class Recall extends View {
  init(_props, cx) {
    const initP = props() || _props || {};
    const seedQuery = typeof initP.query === "string" ? initP.query : "";
    // Deeply nested tile layouts may pass IDs as a comma-separated string.
    const spaceIds = typeof initP.spaceIds === "string" ? initP.spaceIds.split(",") : initP.spaceIds;
    const rawSpaceIds = Array.isArray(spaceIds)
      ? spaceIds.map((x) => String(x || "").trim()).filter(Boolean)
      : [];
    const liveSpaces = spaces();
    const matchedSpaces = rawSpaceIds.length ? liveSpaces.filter((s) => rawSpaceIds.includes(s.id)) : [];
    this.lockedSpaceIds = rawSpaceIds.length ? new Set(rawSpaceIds) : null;
    this.lockedSpaceNames = [...new Set(matchedSpaces.map((s) => s.name).filter(Boolean))];
    this.lockedSpaceMissing = rawSpaceIds.length > 0 && matchedSpaces.length === 0;
    this.input = InputState.new({
      placeholder: 'Search files and live tabs, or "quote a phrase"…',
      value: seedQuery,
    });
    this.handle = cx.focus_handle();
    this.scope = "All";
    this.hint = this.lockedSpaceIds ? "" : spaces().find((s) => s.id === focused()?.space)?.name || "";
    this.useHint = !!this.hint;
    this.serial = 0;
    this.selection = 0;
    this.note = "";
    this.connecting = true;
    this.input.on("change", (_e, event) => (this.sources ? event.notify() : this.schedule(event)));
    this.input.on("submit", (_e, event) => {
      if (!this.sources) this.activate(event);
    });
    this.input.focus();
    if (checking()) return;
    cx.timer.after(100, () => this.input.focus());
    this.start(cx);
    cx.timer.every(6000, (c) => {
      if (!this.info || this.busy || this.connecting || this.saving || this.checking || this.opening) return;
      const info = this.info;
      this.checking = true;
      c.spawn(async (ac) => {
        try {
          const state = await local(info, { op: "status" });
          if (info !== this.info || this.saving) return;
          if (state.error) throw Error("Changed");
          const coverage = (x) =>
            (x?.coverage || []).map((y) => y.id + ":" + y.state + ":" + y.passages).join("|");
          const changed =
            state.generation !== this.status?.generation || coverage(state) !== coverage(this.status);
          this.status = state;
          if (changed && !this.sources && !this.messages && !this.busy && !this.opening) {
            if (this.key || this.detail) {
              this.data = null;
              this.key = null;
              this.detail = null;
              this.error = "The index changed · refresh results";
            } else this.schedule(ac);
          }
          ac.notify();
        } catch (_) {
          if (info === this.info && !this.saving && !this.busy) {
            ++this.serial;
            this.info = null;
            this.data = null;
            this.detail = null;
            this.key = null;
            this.status = null;
            this.error = "Reader disconnected · reconnect to search";
            ac.notify();
          }
        } finally {
          this.checking = false;
        }
      });
    });
  }
  start(cx) {
    this.connecting = true;
    this.error = "";
    cx.spawn(async (ac) => {
      try {
        [this.info, this.status] = await connect();
        this.items = (await local(this.info, { op: "sources" })).items || [];
        this.connecting = false;
        if (!this.sources) this.schedule(ac);
        else ac.notify();
        if (
          this.status.coverage?.some((s) => s.state === "indexing") ||
          ["loading", "building"].includes(this.status.semantic)
        )
          this.warming(ac, 0);
      } catch (_) {
        this.connecting = false;
        this.error = "Reader unavailable · live tabs only";
        ac.notify();
      }
    });
  }
  warming(cx, attempt) {
    if (attempt >= 90) return;
    cx.timer.after(1000, (t) =>
      t.spawn(async (ac) => {
        try {
          const s = await local(this.info, { op: "status" });
          const changed =
            this.status?.semantic !== s.semantic || locationLabel(this.status) !== locationLabel(s);
          this.status = s;
          if (
            (changed || (this.data?.provisional && !["loading", "building"].includes(s.semantic))) &&
            !this.sources &&
            !this.key &&
            !this.detail &&
            !this.messages &&
            !this.busy
          )
            this.schedule(ac);
          if (s.coverage?.some((c) => c.state === "indexing") || ["loading", "building"].includes(s.semantic))
            this.warming(ac, attempt + 1);
          ac.notify();
        } catch (_) {}
      }),
    );
  }
  filter(field, value, cx) {
    if (this.sources) return;
    const old = this.input.value().trim().replace(/[“”]/g, '"');
    // Preserve quoted text such as "fix source:local" while changing filters.
    const pattern = new RegExp('"[^"]*"|((?:^|\\s)' + field + ':(?:"[^"]*"|[^"\\s]+))', "gi");
    if (field === "source" && value) {
      const items = this.status?.coverage || [];
      const alias = items.find((s) => s.id === value)?.space?.toLowerCase();
      if (
        alias &&
        /^[a-z0-9_-]+$/.test(alias) &&
        items.filter((s) => s.space.toLowerCase() === alias || s.id === alias).length === 1
      )
        value = alias;
    }
    const token = value ? field + ":" + (/\s/.test(value) ? '"' + value.replace(/"/g, "") + '"' : value) : "";
    this.scope = "All";
    this.input.set_value(
      [token, old.replace(pattern, (all, token) => (token ? " " : all)).trim()].filter(Boolean).join(" ") +
        (token ? " " : ""),
    );
    this.input.focus();
    this.schedule(cx);
  }
  lockedCollectionSpace() {
    if (!this.lockedSpaceIds || this.lockedSpaceMissing) return "";
    const want = new Set(this.lockedSpaceNames.map((n) => n.toLowerCase()));
    const cov = this.status?.coverage || [];
    const hit = cov.find((s) => want.has(String(s.space || "").toLowerCase()));
    return hit?.space || "";
  }
  clearSpaceLock(cx) {
    this.lockedSpaceIds = null;
    this.lockedSpaceNames = [];
    this.lockedSpaceMissing = false;
    this.hint = spaces().find((s) => s.id === focused()?.space)?.name || "";
    this.useHint = !!this.hint;
    this.schedule(cx);
    this.input.focus();
  }
  schedule(cx, messages = false, related = false) {
    const ticket = ++this.serial;
    this.key = null;
    this.selection = 0;
    this.detail = null;
    this.data = null;
    this.messages = messages;
    this.related = related;
    this.note = "";
    this.busy = false;
    this.opening = false;
    const q = this.input.value().trim();
    this.query = q;
    if (this.info) this.error = "";
    if (this.scope === "Live") this.error = "";
    const locked = Boolean(this.lockedSpaceIds);
    const lockedCol = locked ? this.lockedCollectionSpace() : "";
    const scoped = locked && !messages && this.scope !== "Live";
    const wireQuery = scoped && lockedCol && q ? fileQueryInSpace(q, lockedCol, this.status.coverage) : q;
    this.scopeConflict = wireQuery === null;
    if (
      (!scoped || lockedCol) &&
      this.info &&
      wireQuery &&
      (messages || (q.length >= 2 && this.scope !== "Live"))
    ) {
      this.busy = true;
      cx.timer.after(messages ? 0 : 110, (t) => {
        if (ticket !== this.serial) return;
        t.spawn(async (ac) => {
          let res;
          try {
            res = await local(this.info, {
              op: "search",
              query: wireQuery,
              space_hint: !locked && this.useHint ? this.hint : "",
              limit: 12,
              messages,
              related,
            });
          } catch (_) {
            res = { error: "Search failed · reconnect" };
          }
          if (ticket !== this.serial || this.input.value().trim() !== q) return;
          this.busy = false;
          // A reader with a changed catalog or different parser must not widen the lock.
          if (scoped && !res.error) {
            const outside = (s) => s.space?.toLowerCase() !== lockedCol.toLowerCase();
            this.scopeConflict = !!(res.coverage?.some(outside) || res.hits?.some(outside));
          }
          this.data = res.error || this.scopeConflict ? null : res;
          this.error = res.error || "";
          ac.notify();
        });
      });
    }
    cx.notify();
  }
  list() {
    if (this.scopeConflict) return [];
    const q = this.input.value().trim();
    const live = this.messages || this.scope === "Files" ? [] : liveRows(q, this.lockedSpaceIds);
    const files = q === this.query ? this.data?.hits || [] : [];
    if (!files.length) return live;
    const top = live.filter((x) => x.exact);
    return [...top, ...files, ...live.filter((x) => !x.exact)];
  }
  current(rows) {
    if (this.key) {
      const i = rows.findIndex((x) => x.id === this.key);
      if (i < 0) return null;
      this.selection = i;
    }
    return rows[this.selection] || null;
  }
  select(row, cx) {
    this.key = row.id;
    this.detail = null;
    this.note = "";
    this.opening = false;
    this.input.focus();
    cx.notify();
  }
  activate(cx) {
    const r = this.current(this.list());
    if (!r || this.opening || this.query !== this.input.value().trim()) return;
    if (r.live) {
      if (!panes().some((p) => p.terminal === r.live)) return;
      closeOverlay(props().overlay);
      if (hasNode(layout(), "space-wall")) run("space-wall.recall_focus:" + encodeURIComponent(r.live));
      else run("pane.focus", { terminal: r.live });
      return;
    }
    if (this.detail?.id === r.id) {
      if (r.github) cx.open_url(r.github);
      else if (r.url) cx.open_url(r.url);
      else this.verifiedAction(r, cx, this.viewer(r) && !r.binary);
      return;
    }
    this.key = r.id;
    const ticket = this.serial;
    this.opening = true;
    cx.notify();
    cx.spawn(async (ac) => {
      let d;
      try {
        d = await local(this.info, { op: "open", id: r.id, revision: r.revision, context: 1 });
      } catch (_) {
        d = { error: "Could not recheck source" };
      }
      if (this.serial !== ticket || this.key !== r.id) return;
      this.opening = false;
      if (d.error) {
        this.error = d.error;
        this.data = null;
        this.detail = null;
        this.key = null;
      } else
        this.detail = {
          ...r,
          ...d,
          status: r.status || d.status,
          replacement: r.replacement || d.replacement,
        };
      ac.notify();
    });
  }
  follow(r, cx) {
    if (!r.current || this.opening) return;
    const t = this.serial;
    this.opening = true;
    cx.spawn(async (ac) => {
      let d;
      try {
        d = await local(this.info, {
          op: "open",
          id: r.current.id,
          revision: r.current.revision,
          context: 1,
        });
      } catch (_) {
        d = { error: "Could not recheck replacement" };
      }
      if (t !== this.serial || this.key !== r.id) return;
      this.opening = false;
      if (d.error) this.error = d.error;
      else {
        this.detail = { ...d, match: "replacement" };
        this.data.hits = [this.detail, ...this.data.hits.filter((x) => x.id !== d.id)];
        this.key = d.id;
        this.selection = 0;
      }
      ac.notify();
    });
  }
  verifiedAction(r, cx, viewer) {
    if (this.opening) return;
    const ticket = this.serial;
    this.opening = true;
    cx.spawn(async (ac) => {
      let fresh;
      try {
        fresh = await local(this.info, { op: "open", id: r.id, revision: r.revision, context: 0 });
      } catch (_) {
        fresh = { error: "Could not recheck the source" };
      }
      if (ticket !== this.serial || this.key !== r.id) return;
      this.opening = false;
      if (fresh.error) {
        this.error = fresh.error;
        this.data = null;
        this.detail = null;
        this.key = null;
        ac.notify();
      } else if (viewer && this.viewer(fresh)) {
        if (shared("space-wall.viewer.editing")) {
          this.note = "Save or cancel the open Viewer edit first.";
          ac.notify();
          return;
        }
        this.openViewer(fresh);
      } else {
        this.reveal(fresh);
        ac.notify();
      }
    });
  }
  viewer(r) {
    return r?.minds !== false && hasNode(layout(), "viewer") && hasNode(layout(), "panel");
  }
  openViewer(r) {
    const name = "space-wall.viewer.target";
    const isMd = /\.md$/i.test(r.path);
    setShared(name, {
      seq: (Number(shared(name)?.seq) || 0) + 1,
      path: r.path,
      localPath: r.path,
      line: r.line,
      endLine: r.end,
      host: r.host,
      isMd,
      isCode: !isMd,
      source: "recall",
      revisionLabel: r.revision,
      backTerminalId: focused()?.terminal || null,
    });
    closeOverlay(props().overlay);
    run("layout.show", { id: "panel" });
    run("layout.select", { stack: "panel-body", child: "viewer" });
  }
  reveal(row) {
    const path = row.path;
    if (!path) return;
    const platform = window()?.platform;
    const dir = path.replace(/[\\/][^\\/]+$/, "");
    const pair =
      platform === "windows"
        ? ["explorer.exe", ["/select,", path]]
        : platform === "macos"
          ? ["open", ["-R", path]]
          : ["xdg-open", [dir]];
    exec(pair[0], pair[1]).catch(() => {});
  }
  sourcesBack(cx) {
    if (this.saving) return;
    this.sources = false;
    this.input.set_value(this.saved || "");
    this.schedule(cx);
    this.input.focus();
  }
  choose(type, cx) {
    if (this.saving) return;
    this.note = "";
    this.pending = null;
    this.allow = false;
    if (type === "github") {
      this.pending = { op: "add", type, value: "" };
      this.input.set_value("");
      this.input.focus();
      cx.notify();
      return;
    }
    cx.spawn(async (ac) => {
      const path = await pickFolder({ prompt: "Choose a folder to index on this device" });
      if (path) this.pending = { op: "add", type, value: path };
      ac.notify();
    });
  }
  saveSource(cx) {
    if (!this.pending || this.saving) return;
    const item = this.pending;
    this.saving = true;
    this.note = item.type === "github" ? "Downloading public text…" : "Updating sources…";
    cx.notify();
    cx.spawn(async (ac) => {
      try {
        const value = item.value || this.input.value().trim();
        const res = await local(this.info, { ...item, value, minds: this.allow });
        if (res.error) this.note = res.error;
        else {
          this.note = "Updating index…";
          this.pending = null;
          this.allow = false;
          this.data = null;
          this.detail = null;
          this.key = null;
          [this.info, this.status] = await connect();
          this.items = (await local(this.info, { op: "sources" })).items || [];
          this.note = "Sources updated";
          this.warming(ac, 0);
        }
      } catch (_) {
        this.note = "Could not update. Reopen Recall and check your sources.";
      }
      this.saving = false;
      ac.notify();
    });
  }
  renderSources(t, chip) {
    const p = this.pending;
    const box = v_flex()
      .p(20)
      .gap(12)
      .size_full()
      .bg(t.surface)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.keyDown(e, cx));
    box.child(
      h_flex()
        .items_center()
        .gap(10)
        .child(text("Recall   /   Sources", t.foreground, 17).font_semibold())
        .child(div().flex_1())
        .child(chip("done", "Back to search", (cx) => this.sourcesBack(cx))),
    );
    box.child(
      text(
        "Choose a dedicated folder. Recall indexes supported files and subfolders on this device. Skip confidential material.",
        t.muted,
        12,
      ),
    );
    box.child(
      h_flex()
        .items_center()
        .gap(6)
        .children(
          [
            ["documents", "Documents"],
            ["artifacts", "Artifacts"],
            ["repository", "Code folder"],
            ["github", "Public GitHub ↗"],
          ].map(([type, name]) =>
            chip("add-" + type, "+ " + name, (cx) => this.choose(type, cx), p?.type === type),
          ),
        ),
    );
    if (p) {
      const remove = p.op === "remove";
      const note = remove
        ? "Remove this index source and any downloaded snapshot? Original documents are preserved."
        : p.type === "github"
          ? "Enter owner/repository. Add downloads a public snapshot from GitHub. Re-add to update."
          : p.type === "documents"
            ? "Text, Markdown, HTML, PDF and Office documents"
            : p.type === "repository"
              ? "Text, documentation and supported source code, including local edits. Review for secrets first."
              : "Documents and artifact names for images, media and archives";
      box.child(text(note, t.foreground, 13));
      if (p.type === "github" && !p.value)
        box.child(
          Input.new(this.input)
            .h(36)
            .px(10)
            .rounded(7)
            .border_1()
            .border_color(t.accent)
            .bg(t.background)
            .text_size(14)
            .text_color(t.foreground),
        );
      else box.child(text(p.value, t.accent, 13).truncate().tooltip(p.value));
      const buttons = h_flex().items_center().gap(8);
      if (!remove)
        buttons.child(
          chip(
            "allow",
            this.allow ? "✓ Also available to local minds" : "Only in my local UI and CLI",
            (cx) => {
              this.allow = !this.allow;
              cx.notify();
            },
            this.allow,
            "Toggle access through the local MCP server. Processes using your OS account share its file access.",
          ),
        );
      box.child(
        buttons
          .child(div().flex_1())
          .child(
            chip("cancel", "Cancel", (cx) => {
              if (!this.saving) {
                this.pending = null;
                this.note = "";
                cx.notify();
              }
            }),
          )
          .child(
            chip(
              "confirm",
              remove ? "Remove source" : p.type === "github" ? "Download and index" : "Add folder",
              (cx) => this.saveSource(cx),
              true,
            ),
          ),
      );
    }
    box.child(text("Indexed here", t.dim, 12));
    const items = v_flex().flex_1().min_h(0).gap(6).overflow_y_scrollbar();
    for (const c of this.status?.coverage || []) {
      const entry = this.items?.find((s) => s.id === c.id);
      const title =
        c.space +
        "    ·    " +
        c.state +
        "    ·    " +
        (c.passages || 0) +
        " passages" +
        (c.skipped ? "    ·    " + c.skipped + " skipped" : "");
      items.child(
        h_flex()
          .h(38)
          .flex_none()
          .items_center()
          .gap(9)
          .child(
            text(title, t.foreground, 13)
              .truncate()
              .flex_1()
              .tooltip(entry?.value || title),
          )
          .child(text(entry ? (entry.minds ? "UI + MCP" : "UI + CLI") : "Configured", t.dim, 11))
          .child(
            chip(
              "pick-" + c.id,
              "Search here",
              (cx) => {
                if (!this.saving) {
                  this.sourcesBack(cx);
                  this.filter("source", c.id, cx);
                }
              },
              false,
              "Limit this search to " + c.space,
            ),
          )
          .when(!!entry?.commit, (el) =>
            el.child(
              chip(
                "update-" + c.id,
                entry?.commit?.slice(0, 7) + "  ↻",
                (cx) => {
                  this.pending = { op: "add", type: "github", value: entry.value };
                  this.allow = entry.minds;
                  cx.notify();
                },
                false,
                "Update snapshot from GitHub",
              ),
            ),
          )
          .when(!!entry, (el) =>
            el.child(
              chip("remove-" + c.id, "Remove", (cx) => {
                this.pending = { op: "remove", id: c.id, value: entry.value };
                cx.notify();
              }),
            ),
          ),
      );
    }
    return box
      .child(items)
      .child(
        text(
          this.note ||
            "No cloud inference. Local minds share your OS account. Opening GitHub contacts that site.",
          t.muted,
          11,
        ),
      );
  }
  keyDown(e, cx) {
    // A Herdr dialog owns Escape. Leave it to the host even on a detail page.
    if (this.sources) return;
    if (!["up", "down", "arrowup", "arrowdown"].includes(e.key)) return;
    const rows = this.list();
    if (!rows.length) return;
    cx.stop_propagation();
    this.current(rows);
    this.select(rows[(this.selection + (e.key.endsWith("up") ? -1 : 1) + rows.length) % rows.length], cx);
  }

  render() {
    const t = theme();
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .on_mouse_down("left", (_e, cx) => {
        cx.stop_propagation();
        closeOverlay(props().overlay);
      })
      .child(
        v_flex()
          .size_full()
          .max_w(840)
          .max_h(575)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .rounded(12)
          .overflow_hidden()
          .on_mouse_down("left", stop)
          .on_size_change((size, cx) => {
            const zoom = Number(settings()?.zoom) || 1;
            const width = Math.round(size.width / zoom),
              height = Math.round(size.height / zoom);
            if (width === this.width && height === this.height) return;
            this.width = width;
            this.height = height;
            cx.notify();
          })
          .child(this.content()),
      );
  }
  content() {
    const compact = this.width && this.width < 745;
    const t = theme(),
      rows = this.list(),
      selected = this.current(rows);
    const data = this.data || this.status;
    const chip = (id, label, fn, active = false, tip = "") =>
      h_flex()
        .id("recall-" + id)
        .h(25)
        .px(9)
        .rounded(6)
        .items_center()
        .cursor_pointer()
        .flex_none()
        .text_size(12)
        .text_color(active ? t.accent : t.muted)
        .bg(active ? t.selected : t.raised)
        .hover((s) => s.bg(t.hover))
        .when(!!tip, (el) => el.tooltip(tip))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => fn(cx))
        .child(label);
    const mode =
      this.scope === "Live"
        ? "Live"
        : this.busy
          ? "Looking…"
          : this.connecting
            ? "Starting…"
            : this.data?.provisional
              ? "Provisional · warming up"
              : this.data?.mode === "hybrid"
                ? "Meaning + words"
                : this.data?.mode === "literal"
                  ? "Exact phrase"
                  : this.data?.mode === "messages"
                    ? "Messages"
                    : data?.semantic === "ready"
                      ? this.query
                        ? "Keywords"
                        : "Meaning + words"
                      : data?.semantic === "building"
                        ? "Building meaning index"
                        : "Keywords";
    const footer =
      this.error ||
      this.note ||
      (this.scopeConflict
        ? "Search limited to this space"
        : this.scope === "Live"
          ? "Live tabs"
          : locationLabel(data));
    if (this.sources) return this.renderSources(t, chip);
    const header = h_flex()
      .items_center()
      .gap(10)
      .child(text("Recall", t.foreground, 17).font_semibold())
      .when(!this.scopeConflict, (el) => el.child(text(mode, t.accent, 11)))
      .child(div().flex_1())
      .when(!!this.info, (el) =>
        el.child(
          chip("sources", "Sources…", (cx) => {
            this.serial++;
            this.busy = false;
            this.sources = true;
            this.note = "";
            this.saved = this.input.value();
            this.input.set_value("");
            this.allow = false;
            this.pending = null;
            cx.notify();
          }),
        ),
      )
      .when(!compact, (el) => el.child(text("↑ ↓  Select     Enter  Open     Esc  Close", t.dim, 11)))
      .child(chip("close", "×", () => closeOverlay(props().overlay)));
    const tabs = h_flex()
      .h(27)
      .flex_none()
      .overflow_x_scrollbar()
      .items_center()
      .gap(5)
      .children(
        ["All", "Live", "Files"].map((label) =>
          chip(
            label,
            label,
            (cx) => {
              this.scope = label;
              this.schedule(cx);
              this.input.focus();
            },
            !this.messages && this.scope === label,
          ),
        ),
      )
      .when(!!this.status?.personal, (el) =>
        el.child(
          chip(
            "mine",
            "My words",
            () => {
              closeOverlay(props().overlay);
              openOverlay({ mod: "my-words", kind: "window", key: "recall-words" });
            },
            false,
            "Browse local terminal input history and open replies " +
              ((keys() || []).find((k) => k.action === "mod.open:my-words")?.keys || ""),
          ),
        ),
      )
      .when(!!this.info, (el) =>
        el.child(
          chip(
            "filters",
            this.filters ? "Filters ▴" : "Filters ▾",
            (cx) => {
              this.filters = !this.filters;
              cx.notify();
            },
            !!this.filters,
          ),
        ),
      )
      .when(!!this.lockedSpaceIds, (el) =>
        el.child(
          chip(
            "space-lock",
            "In " + clean(this.lockedCollectionSpace() || this.lockedSpaceNames[0] || "space", 20) + " ×",
            (cx) => this.clearSpaceLock(cx),
            !this.messages,
            "Scoped to this space. Click to search everywhere.",
          ),
        ),
      )
      .when(!this.lockedSpaceIds && !!this.hint, (el) =>
        el.child(
          chip(
            "prefer",
            (this.useHint ? "✓ " : "") + "Prefer " + clean(this.hint, 18),
            (cx) => {
              this.useHint = !this.useHint;
              this.schedule(cx);
            },
            this.useHint && !this.messages,
            "Give the active space a small boost. Type space:<name> to restrict results.",
          ),
        ),
      )
      .child(div().flex_1())
      .when(!!this.status?.messages && !!this.query, (el) =>
        el.child(
          chip(
            "messages",
            "Search messages ↗",
            (cx) => this.schedule(cx, true),
            this.messages,
            "Send to the shared board · " + (this.status.channels || []).join(", ") + " · no DMs",
          ),
        ),
      );
    const lockNoFiles =
      Boolean(this.lockedSpaceIds) &&
      !this.messages &&
      this.scope !== "Live" &&
      (this.lockedSpaceMissing || (!!this.info && !this.connecting && !this.lockedCollectionSpace()));
    const lockNotice = this.scopeConflict
      ? "Scope conflict"
      : this.lockedSpaceMissing
        ? "That space is no longer open."
        : "No files indexed for " + clean(this.lockedSpaceNames[0] || "this space", 24) + ".";
    const strongOnly = !this.messages && !!this.data?.related_count && !this.related;
    const state =
      (this.scopeConflict || lockNoFiles) && !rows.length
        ? lockNotice
        : this.scope === "Live" && !rows.length
          ? "No matching tabs"
          : strongOnly
            ? "No strong match"
            : this.busy
              ? "Searching…"
              : this.error
                ? "Search unavailable"
                : !this.query
                  ? "Type a question or choose a live tab"
                  : this.data?.partial
                    ? "No matches in available sources"
                    : this.query.length < 2
                      ? "Keep typing…"
                      : "No matches in this scope";
    const count = Math.min(
      7,
      Math.max(2, Math.floor(((this.height || 526) - 224 - (this.filters ? 42 : 0)) / 48)),
    );
    const page = Math.floor(this.selection / count) * count;
    const list = v_flex()
      .w(compact ? Math.max(175, Math.floor(this.width * 0.37)) : 284)
      .h_full()
      .flex_none()
      .gap(3)
      .child(
        h_flex()
          .h(22)
          .items_center()
          .child(
            text(
              rows.length
                ? (rows.length >= 12 ? "Top " : "") +
                    rows.length +
                    (rows.length === 1 ? " result" : " results")
                : "Results",
              t.dim,
              11,
            ),
          )
          .child(div().flex_1())
          .when(rows.length > count, (el) =>
            el
              .child(
                chip("prev", "‹", (cx) =>
                  this.select(rows[page ? page - count : Math.floor((rows.length - 1) / count) * count], cx),
                ),
              )
              .child(text(page + 1 + "–" + Math.min(rows.length, page + count), t.muted, 10))
              .child(
                chip("next", "›", (cx) =>
                  this.select(rows[page + count < rows.length ? page + count : 0], cx),
                ),
              ),
          ),
      )
      .when(!rows.length && !this.scopeConflict, (el) =>
        el.child(
          text(
            this.busy
              ? ""
              : this.data?.partial || strongOnly
                ? "Check scope and coverage below."
                : "Try fewer words or clear a filter.",
            t.muted,
          ).p(10),
        ),
      )
      .children(
        rows.slice(page, page + count).map((r, i) => {
          const on = r.id === selected?.id;
          return v_flex()
            .id("recall-row-" + i)
            .rounded(8)
            .px(10)
            .py(6)
            .h(45)
            .gap(2)
            .flex_none()
            .cursor_pointer()
            .bg(on ? t.selected : t.surface)
            .hover((s) => s.bg(t.hover))
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => {
              if (on) this.activate(cx);
              else this.select(r, cx);
            })
            .child(
              text(clean(r.title), on ? t.foreground : t.muted, 12)
                .truncate()
                .font_medium(),
            )
            .child(
              text(
                clean(
                  r.live
                    ? r.location
                    : r.url
                      ? r.relative + "  ·  " + r.mind + "  ·  " + r.date
                      : (["repository", "github"].includes(r.kind) ||
                            rows.some((other) => other.id !== r.id && other.title === r.title)) &&
                          r.relative &&
                          r.line
                        ? "L" + r.line + "  ·  " + r.relative.split("/").pop() + "  ·  " + r.space
                        : r.space + "  ·  " + r.kind + "  ·  " + (r.mind || r.date),
                ),
                on ? t.accent : t.dim,
                10.5,
              ).truncate(),
            );
        }),
      );
    const right = v_flex().min_w(0).flex_1().h_full().p(14).rounded(10).bg(t.background).gap(9);
    if (!selected) {
      right
        .child(text(this.key ? "Selection changed" : state, t.foreground, 15).font_medium())
        .when(this.scopeConflict || lockNoFiles, (el) =>
          el
            .child(
              text(
                this.scopeConflict
                  ? "Edit the filter to stay in this space, or search everywhere with the same query."
                  : this.lockedSpaceMissing
                    ? "The space that opened Recall is closed. You can widen this search to all spaces."
                    : "Live tabs in this space still match. Widen to search indexed files across all spaces.",
                t.muted,
                13,
              ),
            )
            .child(
              h_flex().child(
                chip("search-everywhere", "Search everywhere", (cx) => this.clearSpaceLock(cx), true),
              ),
            ),
        )
        .when(strongOnly, (el) =>
          el
            .child(
              text(
                "No strong match in the searched sources. You can still explore related passages.",
                t.muted,
                13,
              ),
            )
            .child(
              h_flex().child(
                chip(
                  "related",
                  "Explore " +
                    this.data?.related_count +
                    (this.data?.related_count === 1 ? " related passage" : " related passages"),
                  (cx) => this.schedule(cx, false, true),
                  true,
                ),
              ),
            ),
        )
        .when(!this.scopeConflict && !lockNoFiles && !this.messages, (el) =>
          el.child(
            text(
              "Use quotes for an exact phrase. Narrow results with space:, source:, mind:, kind:, host:, since:7d or asof:YYYY-MM-DD.",
              t.muted,
              13,
            ),
          ),
        )
        .when(!!this.status?.messages && !this.messages && !this.scopeConflict, (el) =>
          el.child(text("Searches stay local until you choose Search messages.", t.dim, 12)),
        );
    } else {
      const r = this.detail?.id === selected.id ? this.detail : selected;
      const badge = [
        r.kind,
        r.status,
        r.commit
          ? "Snapshot " + r.commit.slice(0, 7)
          : r.date && (r.dated || r.url ? "" : "Modified ") + r.date,
        {
          both: "Meaning + words",
          literal: "Exact phrase",
          meaning: "Meaning",
          words: "Words",
          replacement: "Current record",
          vocabulary: "Related term",
          message: "",
        }[r.match],
      ]
        .filter(Boolean)
        .join("   ·   ");
      right
        .child(
          text(
            clean((this.data?.related && !r.live ? "Related only   ·   " : "") + badge),
            t.accent,
            11,
          ).truncate(),
        )
        .child(text(clean(r.title, 165), t.foreground, 15).font_semibold().truncate())
        .child(
          text(r.live ? r.location : source(r), t.dim, 11)
            .truncate()
            .tooltip(r.live ? r.location : cite(r)),
        );
      const preview = v_flex()
        .id("recall-preview-" + r.id)
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .gap(8);
      if (r.context?.length) {
        for (const bit of [...r.context].sort((a, b) => Number(b.selected) - Number(a.selected))) {
          if (!bit.selected) preview.child(text("Nearby · L" + bit.line, t.accent, 10));
          preview.child(
            text(
              excerpt(r, bit.body),
              bit.selected ? t.foreground : t.dim,
              bit.selected ? 13 : 12,
            ).flex_none(),
          );
        }
      } else
        preview.child(
          text(
            (r.live && !r.snippet) || r.snippet === r.location ? "Live terminal" : excerpt(r, r.snippet),
            t.foreground,
            13,
          ).flex_none(),
        );
      if (r.mirrors?.length) preview.child(text("Also in " + r.mirrors.join(", "), t.dim, 11));
      if (r.current)
        preview.child(
          h_flex().child(
            chip(
              "follow",
              "Open replacement · " + r.current.key,
              (cx) => {
                this.key = r.id;
                this.follow(r, cx);
              },
              true,
            ),
          ),
        );
      else if (r.replacement) preview.child(text("Replaced by " + r.replacement, t.accent));
      if (r.replaces) preview.child(text("Replaces " + r.replaces, t.muted));
      if (r.refs) preview.child(text(r.refs, t.muted, 11));
      const label = r.live
        ? "Go to tab"
        : this.opening
          ? "Checking…"
          : !this.detail
            ? "Read passage"
            : r.github
              ? "GitHub ↗"
              : r.url
                ? "Open message ↗"
                : r.binary
                  ? "Show in folder"
                  : this.viewer(r)
                    ? "Open in Viewer"
                    : "Show in folder";
      right.child(preview).child(
        h_flex()
          .items_center()
          .gap(5)
          .flex_none()
          .h(28)
          .overflow_x_scrollbar()
          .child(chip("open", label, (cx) => this.activate(cx), true))
          .when(!r.live, (el) =>
            el.child(
              chip("cite", "Copy citation", (cx) => {
                cx.write_to_clipboard(cite(r));
                this.note = "Citation copied";
                cx.notify();
              }),
            ),
          )
          .when(!!this.detail && !r.url && !r.github && this.viewer(r) && !r.binary, (el) =>
            el.child(chip("reveal", "Folder", (cx) => this.verifiedAction(r, cx, false))),
          )
          .when(!!this.detail, (el) =>
            el.child(
              chip("back", "Back", (cx) => {
                this.detail = null;
                cx.notify();
              }),
            ),
          ),
      );
    }
    return v_flex()
      .id("recall-dialog")
      .size_full()
      .p(compact ? 11 : 17)
      .gap(compact ? 7 : 11)
      .bg(t.surface)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.keyDown(e, cx))
      .child(header)
      .child(
        Input.new(this.input)
          .h(40)
          .flex_none()
          .px(12)
          .rounded(9)
          .border_1()
          .border_color(t.accent)
          .bg(t.background)
          .text_size(15)
          .text_color(t.foreground),
      )
      .child(tabs)
      .when(lockNoFiles && !!rows.length, (el) =>
        el.child(
          h_flex()
            .flex_none()
            .px(10)
            .py(6)
            .gap(8)
            .rounded(8)
            .bg(t.background)
            .border_1()
            .border_color(t.border)
            .items_center()
            .child(text(lockNotice, t.muted, 11.5).flex_1().truncate())
            .child(chip("lock-everywhere", "Search everywhere", (cx) => this.clearSpaceLock(cx), true)),
        ),
      )
      .when(this.filters === true, (el) =>
        el.child(
          h_flex()
            .h(31)
            .w_full()
            .flex_none()
            .items_center()
            .gap(5)
            .overflow_x_scrollbar()
            .child(chip("any", "Any source", (cx) => this.filter("source", "", cx)))
            .children(
              (this.status?.coverage || []).map((s) =>
                chip(
                  "filter-" + s.id,
                  clean(s.space, 16),
                  (cx) => this.filter("source", s.id, cx),
                  this.data?.filters?.source === s.id,
                  s.host + " · " + s.state,
                ),
              ),
            )
            .child(
              chip(
                "recent",
                "Last 7 days",
                (cx) => this.filter("since", this.data?.filters?.since ? "" : "7d", cx),
                !!this.data?.filters?.since,
              ),
            )
            .child(
              chip(
                "decisions",
                "Decisions",
                (cx) => this.filter("kind", this.data?.filters?.kind === "decision" ? "" : "decision", cx),
                this.data?.filters?.kind === "decision",
              ),
            )
            .when(!!selected?.mind && !this.messages, (bar) =>
              bar.child(
                chip(
                  "author",
                  "By " + clean(selected?.mind, 18),
                  (cx) => this.filter("mind", selected.mind, cx),
                  this.data?.filters?.mind === selected?.mind?.toLowerCase(),
                ),
              ),
            ),
        ),
      )
      .child(h_flex().flex_1().min_h(0).gap(14).child(list).child(right))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .child(
            text(footer, this.error ? t.accent : t.dim, 11)
              .flex_1()
              .truncate()
              .tooltip(footer),
          )
          .child(
            chip("retry", this.error ? "Retry" : "Refresh", (cx) => {
              if (!this.info || this.error) {
                this.info = null;
                this.start(cx);
                cx.notify();
                return;
              }
              cx.spawn(async (ac) => {
                try {
                  await local(this.info, { op: "refresh" });
                  this.note = "Checking collections…";
                  ac.notify();
                  ac.timer.after(1200, (now) => this.start(now));
                } catch (_) {
                  this.start(ac);
                }
              });
            }),
          ),
      );
  }
}
