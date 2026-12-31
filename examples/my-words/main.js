// A private, dismissible window. No input, session or result goes into shared().
import { View, div } from "gpui-kit";
import { Input, InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, props, run, terminals, theme, shared, settings } from "herdr";
import { local, connect } from "./client.js";

const CAP = 12;
const halt = (_e, cx) => cx.stop_propagation();
const text = (label, color, size = 12) =>
  div()
    .text_size(size)
    .text_color(color)
    .child(String(label || ""));
const names = { all: "All", codex: "Codex", claude: "Claude", agy: "Antigravity" };
const oneLine = (s) =>
  String(s || "")
    .replace(/[\x00-\x1f\u007f-\u009f\u202a-\u202e\u2066-\u2069\s]+/g, " ")
    .trim();
const findTab = (r) => {
  if (!r?.session) return null;
  const entries = terminals().filter((t) => !t.machine && t.labels?.["revive.session"] === r.session);
  return entries.length === 1 ? entries[0] : null;
};

export default class MyWords extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: 'Search terminal inputs, "an exact phrase" or since:7d…' });
    this.app = "all";
    this.offset = 0;
    this.ticket = 0;
    this.openTicket = 0;
    this.selection = 0;
    this.results = [];
    this.note = "";
    this.input.on("change", (_e, c) => this.schedule(c));
    this.input.on("submit", (_e, c) => this.expand(this.results[this.selection], c));
    if (!checking()) {
      this.input.focus();
      cx.timer.after(80, () => {
        if (!this.reading) this.input.focus();
      });
      this.connect(cx);
    }
  }
  connect(cx) {
    this.busy = true;
    this.error = "";
    cx.spawn(async (ac) => {
      try {
        [this.info, this.status] = await connect();
        if (!this.status?.personal) {
          this.busy = false;
          this.error = "Input history is off. Enable personal history in Recall settings.";
          ac.notify();
          return;
        }
        this.schedule(ac);
      } catch (_) {
        this.error = "Cannot reach the local Recall reader.";
        this.busy = false;
        ac.notify();
      }
    });
  }
  collapse() {
    this.openId = "";
    this.openTicket++;
    this.detail = null;
    this.opening = false;
    this.note = "";
  }
  schedule(cx, offset = 0, posts = false) {
    const id = ++this.ticket,
      q = this.input.value().trim();
    this.posts = posts;
    this.collapse();
    this.busy = true;
    this.error = "";
    this.data = null;
    this.results = [];
    this.query = q;
    this.selection = 0;
    this.offset = offset;
    cx.notify();
    if (!this.info || !this.status?.personal) {
      this.busy = false;
      return;
    }
    const payload = posts
      ? { op: "search", messages: true, mine: true, query: q, limit: 20 }
      : {
          op: "words",
          query: q,
          limit: CAP,
          app: this.app,
          session: this.session || "",
          offset,
          similar: !!(this.similar && q),
        };
    const find = (t) => {
      if (this.ticket !== id) return;
      t.spawn(async (ac) => {
        let data;
        try {
          data = await local(this.info, payload);
        } catch (_) {
          data = { error: "Lost the local connection. Try reconnecting." };
        }
        if (this.ticket !== id || this.input.value().trim() !== q) return;
        this.busy = false;
        if (data.error) {
          this.error = data.error;
          ac.notify();
          return;
        }
        this.data = data;
        this.results = data.hits || [];
        this.offset = data.offset || 0;
        this.selection = Math.min(this.selection, Math.max(0, this.results.length - 1));
        if (!this.openId) this.scroll.scroll_to_item(this.selection);
        if (data.building && !this.openId && this.selection === 0)
          ac.timer.after(900, (ctx) => {
            if (this.ticket === id && !this.openId && this.selection === 0) find(ctx);
          });
        ac.notify();
      });
    };
    cx.timer.after(q && !posts ? 100 : 0, find);
  }
  expand(r, cx, radius = 1) {
    if (!r || this.query !== this.input.value().trim() || this.busy) return;
    if (r.url) {
      cx.open_url(r.url);
      return;
    }
    this.ticket++;
    if (this.openId === r.id && radius === 1) {
      this.collapse();
      cx.notify();
      return;
    }
    this.collapse();
    this.openId = r.id;
    const id = this.openTicket;
    this.opening = true;
    this.radius = radius;
    this.selection = this.results.indexOf(r);
    this.scroll.scroll_to_item(this.selection);
    cx.notify();
    cx.spawn(async (ac) => {
      let detail;
      try {
        detail = await local(this.info, { op: "conversation", id: r.id, app: r.app, radius });
      } catch (_) {
        detail = { error: "Could not read this conversation." };
      }
      if (this.openTicket !== id || this.openId !== r.id) return;
      this.opening = false;
      this.detail = detail;
      this.scroll.scroll_to_item(this.selection);
      ac.notify();
    });
  }
  thread(sid, cx) {
    if (sid) this.lastSearch = this.input.value();
    this.session = sid;
    this.input.set_value(sid ? "" : this.lastSearch || "");
    this.input.focus();
    this.schedule(cx);
  }
  jump(r, cx, page = 0) {
    if (!r?.id || !r.session || this.busy) return;
    if (!this.reading) {
      this.selection = Math.max(0, this.results.indexOf(r));
      this.ticket++;
      this.collapse();
    }
    const id = ++this.openTicket;
    this.reading = r;
    this.readingTurn = null;
    this.note = "";
    this.turnScroll = ScrollHandle.new();
    this.handle.focus();
    cx.notify();
    cx.spawn(async (ac) => {
      let d;
      try {
        d = await local(this.info, { op: "conversation", id: r.id, app: r.app, radius: 0, page });
      } catch (_) {
        d = { error: "Could not read this conversation." };
      }
      if (this.openTicket !== id || this.reading?.id !== r.id) return;
      this.readingTurn = d;
      ac.notify();
    });
  }
  back(cx) {
    this.openTicket++;
    this.reading = null;
    this.readingTurn = null;
    this.note = "";
    this.scroll.scroll_to_item(this.selection);
    cx.notify();
    cx.timer.after(35, () => {
      if (!this.reading) this.input.focus();
    });
  }
  transcript(t, button, box) {
    const r = this.reading;
    const d = this.readingTurn;
    const hit = d?.context?.find((item) => item.selected);
    const header = h_flex()
      .items_center()
      .gap(8)
      .flex_none()
      .child(button("back", "‹ My words", (cx) => this.back(cx)))
      .child(text(names[r.app] || r.app, t.accent, 12))
      .child(text("Conversation", t.foreground, 15).font_semibold())
      .child(div().flex_1());
    if (d?.previous)
      header.child(button("prev", "← Earlier", (cx) => this.jump({ ...r, id: d.previous }, cx)));
    if (d?.total) header.child(text(d.position + " / " + d.total, t.muted, 12));
    if (d?.following)
      header.child(button("next", "Later →", (cx) => this.jump({ ...r, id: d.following }, cx)));
    header.child(button("turn-close", "×", () => closeOverlay(props().overlay)));
    box.child(header);
    const area = v_flex()
      .id("read-" + r.id + "-" + (hit?.page || 0))
      .flex_1()
      .min_h(0)
      .gap(12)
      .overflow_y_scrollbar()
      .track_scroll(this.turnScroll);
    if (!d || d.error) return box.child(area.child(text(d?.error || "Finding this turn…", t.muted, 13)));
    area.child(
      v_flex()
        .flex_none()
        .gap(6)
        .rounded(9)
        .p(13)
        .bg(t.selected)
        .child(
          text(
            (d.trimmed ? "Terminal input · trimmed     " : "Terminal input     ") +
              (d.day || "") +
              "   " +
              (d.clock || ""),
            t.accent,
            12,
          ).font_medium(),
        )
        .child(text(d.prompt, t.foreground, 15).flex_none()),
    );
    const label = h_flex().items_center().gap(7).px(10).flex_none();
    if (d.matched) label.child(text("Reply", t.accent, 12).font_semibold());
    if (hit?.pages > 1) {
      label.child(div().flex_1());
      if (hit.page > 0)
        label.child(button("prior-page", "‹ Previous part", (cx) => this.jump(r, cx, hit.page - 1)));
      label.child(text(hit.page + 1 + " of " + hit.pages, t.dim, 11));
      if (hit.page + 1 < hit.pages)
        label.child(button("next-page", "Next part ›", (cx) => this.jump(r, cx, hit.page + 1)));
    }
    area.child(label).child(
      text(
        hit?.reply ||
          (d.matched
            ? "No reply recorded before the next input."
            : "No unique transcript match. Showing the text from input history."),
        hit?.reply ? t.foreground : t.muted,
        14,
      )
        .px(10)
        .pb(14)
        .flex_none(),
    );
    if (hit?.page + 1 < hit?.pages)
      area.child(button("continue", "Continue reply ›", (cx) => this.jump(r, cx, hit.page + 1), true));
    const footer = h_flex()
      .items_center()
      .gap(8)
      .flex_none()
      .child(
        text(this.note || "← →  Move between turns     Esc  Back to list", t.dim, 11)
          .flex_1()
          .min_w(0)
          .truncate(),
      )
      .child(
        button("copy-prompt", d.trimmed ? "Copy trimmed input" : "Copy input", (cx) => {
          cx.write_to_clipboard(d.prompt);
          this.note = "Copied";
          cx.notify();
        }),
      );
    if (hit?.reply)
      footer.child(
        button("copy-text", hit.pages > 1 ? "Copy this part" : "Copy reply", (cx) => {
          cx.write_to_clipboard(hit.reply);
          this.note = "Copied";
          cx.notify();
        }),
      );
    return box.child(area).child(footer);
  }
  key(e, cx) {
    if (this.reading) {
      cx.stop_propagation();
      if (e.key === "escape") this.back(cx);
      const id = /^(arrow)?left$/.test(e.key)
        ? this.readingTurn?.previous
        : /^(arrow)?right$/.test(e.key)
          ? this.readingTurn?.following
          : null;
      if (id) this.jump({ ...this.reading, id }, cx);
      return;
    }
    if (/^(arrow)?right$/.test(e.key) && !this.input.value()) {
      const r = this.results[this.selection];
      if (r?.session) {
        cx.stop_propagation();
        this.jump(r, cx);
      }
      return;
    }
    if (e.key === "escape") {
      cx.stop_propagation();
      if (this.openId) {
        this.collapse();
        cx.notify();
      } else if (this.session) {
        this.thread("", cx);
      } else closeOverlay(props().overlay);
      return;
    }
    if (!["up", "down", "arrowup", "arrowdown"].includes(e.key) || !this.results.length) return;
    cx.stop_propagation();
    this.collapse();
    this.ticket++;
    this.selection =
      (this.selection + (e.key.endsWith("up") ? -1 : 1) + this.results.length) % this.results.length;
    this.scroll.scroll_to_item(this.selection);
    cx.notify();
  }
  inline(r, t, button) {
    const d = this.detail;
    const body = v_flex().flex_none().p(12).gap(9).bg(t.background).rounded(8);
    if (this.opening) return body.child(text("Finding this turn…", t.muted));
    if (!d || d.error) return body.child(text(d?.error || "Unavailable", t.muted));
    const hit = d.context?.find((item) => item.selected);
    const before = [],
      after = [];
    let end = false;
    for (const item of d.context || []) {
      if (item.selected) {
        end = true;
        continue;
      }
      (end ? after : before).push(item);
    }
    if (d.trimmed) body.child(text("Trimmed input · quotations or attachments omitted", t.muted, 11));
    if (d.prompt.length > 66 || d.prompt.includes("\n"))
      body.child(text(d.prompt, t.foreground, 14).font_medium().flex_none());
    if (!d.matched)
      body.child(text("No unique transcript match. The input is still available.", t.muted, 12));
    else {
      body.child(text("Reply", t.accent, 11).font_semibold());
      body.child(
        text(
          hit?.reply || "No reply recorded before the next input.",
          hit?.reply ? t.foreground : t.muted,
          13,
        ).flex_none(),
      );
      if (hit?.truncated)
        body.child(button("read-all", "Continue in conversation ›", (cx) => this.jump(r, cx), true));
    }
    const actions = h_flex().items_center().gap(6).h(29).flex_none().overflow_x_scrollbar();
    actions.child(
      button("copy", d.trimmed ? "Copy trimmed input" : "Copy input", (cx) => {
        cx.write_to_clipboard(d.prompt);
        this.note = "Copied";
        cx.notify();
      }),
    );
    if (hit?.reply)
      actions.child(
        button("copy-reply", hit.truncated ? "Copy excerpt" : "Copy reply", (cx) => {
          cx.write_to_clipboard(hit.reply);
          this.note = "Reply copied";
          cx.notify();
        }),
      );
    if (r.session)
      actions.child(
        button("thread", this.session ? "All conversations" : "This conversation", (cx) => {
          this.thread(this.session ? "" : r.session, cx);
        }),
      );
    if (findTab(r))
      actions.child(
        button(
          "focus",
          "Go to live tab",
          (cx) => {
            const tab = findTab(r);
            if (!tab) {
              this.note = "That tab is no longer available.";
              cx.notify();
              return;
            }
            closeOverlay(props().overlay);
            run("pane.focus", { terminal: tab.address });
          },
          true,
        ),
      );
    if (d.more && this.radius < 4)
      actions.child(button("more", "More context", (cx) => this.expand(r, cx, 4)));
    actions.child(div().flex_1()).child(
      button("fold", "Collapse", (cx) => {
        this.collapse();
        this.input.focus();
        cx.notify();
      }),
    );
    body.child(actions);
    const group = (list, label) => {
      if (!list.length) return;
      body.child(text(label, t.accent, 11).font_semibold());
      for (const item of list) {
        body.child(
          text(item.time + "   ·   " + item.prompt, t.foreground, 13)
            .font_medium()
            .flex_none(),
        );
        if (item.reply) body.child(text(item.reply + (item.truncated ? "…" : ""), t.muted, 12).flex_none());
      }
    };
    group(before, "Earlier in this conversation");
    group(after, "After this");
    return body;
  }

  render() {
    const t = theme();
    const button = (id, label, action, active = false, tip = "") =>
      h_flex()
        .id("words-" + id)
        .h(25)
        .px(9)
        .rounded(6)
        .items_center()
        .text_size(12)
        .flex_none()
        .bg(active ? t.selected : t.raised)
        .text_color(active ? t.accent : t.muted)
        .cursor_pointer()
        .hover((h) => h.bg(t.hover))
        .on_mouse_down("left", halt)
        .on_click((_e, c) => action(c))
        .when(!!tip, (x) => x.tooltip(tip))
        .child(label);
    const wall = shared("space-wall.size") || {};
    const z = Number(settings()?.zoom) || 1;
    const width = Math.min(790, Math.max(320, (Number(wall.width) || 770 * z) / z - 32));
    const height = Math.min(565, Math.max(280, (Number(wall.height) || 450 * z) / z + 24));
    const compact = width < 750;
    const box = v_flex()
      .w(width)
      .h(height)
      .bg(t.surface)
      .p(compact ? 12 : 17)
      .gap(compact ? 8 : 11)
      .rounded(12)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx));
    if (this.reading) return this.transcript(t, button, box);
    const head = h_flex()
      .gap(10)
      .items_center()
      .child(text("My words", t.foreground, 18).font_semibold())
      .child(text(this.posts ? "My shared posts ↗" : "Terminal history · sender unverified", t.accent, 11))
      .child(div().flex_1())
      .when(!compact, (el) => el.child(text("↑ ↓  Select     Enter  Expand     Esc  Back", t.dim, 11)))
      .child(
        button("general", "Recall", () => {
          closeOverlay(props().overlay);
          run("mod.open", { name: "recall" });
        }),
      )
      .child(button("close", "×", () => closeOverlay(props().overlay)));
    box
      .child(head)
      .child(
        Input.new(this.input)
          .h(39)
          .px(12)
          .rounded(9)
          .border_1()
          .border_color(t.accent)
          .bg(t.background)
          .text_size(15)
          .text_color(t.foreground),
      );
    const tabs = h_flex().items_center().gap(5).h(27).flex_none().overflow_x_scrollbar();
    for (const k of Object.keys(names)) {
      tabs.child(
        button(
          "scope-" + k,
          names[k],
          (cx) => {
            this.app = k;
            this.session = "";
            this.schedule(cx);
            this.input.focus();
          },
          !this.posts && this.app === k,
        ),
      );
    }
    if (this.session && !this.posts)
      tabs.child(
        button(
          "bound",
          "This conversation ×",
          (cx) => {
            this.thread("", cx);
          },
          true,
        ),
      );
    else if (["loading", "building", "ready"].includes(this.status?.semantic) && this.query && !this.posts)
      tabs.child(
        button(
          "meaning",
          this.similar ? "✓ Related" : "Related",
          (cx) => {
            this.similar = !this.similar;
            this.schedule(cx);
          },
          this.similar,
          "Also compare meaning in local memory. Quotes always match literally.",
        ),
      );
    tabs.child(div().flex_1());
    if (this.status?.my_posts)
      tabs.child(
        button(
          "posts",
          this.input.value().trim() ? "Send query to board · my posts ↗" : "My board posts ↗",
          (cx) => this.schedule(cx, 0, true),
          this.posts,
          "Send this search to shared channels only · " + (this.status.channels || []).join(", "),
        ),
      );
    box.child(tabs);
    const area = v_flex()
      .id("words-log")
      .flex_1()
      .min_h(0)
      .gap(4)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll);
    const data = this.data;
    if (!this.results.length) {
      const msg =
        this.error ||
        (this.busy
          ? "Looking…"
          : this.posts
            ? "No matching posts in available channels."
            : this.query
              ? "No matching inputs. Try fewer words or a different date."
              : "No saved inputs found here.");
      area.child(text(msg, t.muted, 14).p(16));
    }
    let last = "";
    this.results.forEach((r, i) => {
      const day = r.day || r.date;
      const group = v_flex().flex_none().gap(5);
      if (last !== day) group.child(text(day, t.accent, 11).font_medium().px(8).pt(5));
      last = day;
      const open = this.openId === r.id;
      const upcoming = h_flex()
        .id("words-row-" + i)
        .flex_none()
        .items_center()
        .px(9)
        .gap(8)
        .rounded(7)
        .h(34)
        .hover((el) => el.bg(t.hover))
        .cursor_pointer()
        .on_mouse_down("left", halt)
        .on_click((_e, cx) => {
          this.input.focus();
          this.expand(r, cx);
        });
      const tab = !shared("names.hidden") && findTab(r);
      const name = tab?.labels?.["space-wall.name"] || r.space || "";
      const label = r.url
        ? r.title
        : (name ? oneLine(name).slice(0, 15) + " · " : "") + (names[r.app] || r.app);
      const context = r.url
        ? r.title + " · " + r.date
        : label + " · " + r.day + " " + r.clock + (r.space ? " · " + r.space : "");
      upcoming
        .bg(i === this.selection ? t.selected : t.surface)
        .child(
          text(r.url ? "↗" : open ? "▾" : "›", open ? t.accent : t.muted, 15)
            .w(10)
            .flex_none(),
        )
        .child(
          text(r.clock || r.relative, t.dim, 11)
            .w(42)
            .flex_none(),
        )
        .child(
          text((r.trimmed ? "[trimmed]  " : "") + oneLine(r.snippet), t.foreground, 13)
            .truncate()
            .flex_1()
            .min_w(0),
        )
        .child(
          text((r.related ? "≈ " : "") + label, i === this.selection ? t.accent : t.dim, 11)
            .truncate()
            .max_w(155)
            .tooltip(context),
        );
      const row = h_flex().items_center().gap(4).flex_none();
      row.child(upcoming.min_w(0).flex_1());
      if (r.session)
        row.child(
          button(
            "jump-" + i,
            "Jump ›",
            (cx) => this.jump(r, cx),
            false,
            "Go to this turn in its saved conversation",
          ),
        );
      group.child(row);
      area.child(group);
      if (open) area.child(this.inline(r, t, button));
    });
    const total = data?.total || this.results.length;
    const missing = (data?.coverage || [])
      .filter((x) => x.state !== "ready")
      .map((x) => x.id || names[x.app] || x.app);
    const footer = h_flex().items_center().gap(7);
    const count = total ? this.offset + 1 + "–" + (this.offset + this.results.length) + " of " + total : "";
    const note =
      this.note ||
      (data?.building
        ? "Comparing meaning locally…"
        : this.posts
          ? "Newest matching posts · " + (this.status.channels || []).join(", ")
          : "Click a line to expand it, or Jump to read the conversation.");
    footer.child(text(count, t.accent, 11).font_medium().flex_none()).child(
      text(note + (missing.length ? "   ·   Limited: " + missing.join(", ") : ""), t.dim, 11)
        .truncate()
        .flex_1(),
    );
    if (this.offset > 0)
      footer.child(button("newer", "‹ Newer", (cx) => this.schedule(cx, Math.max(0, this.offset - CAP))));
    if (!this.posts && this.offset + CAP < total)
      footer.child(button("older", "Older ›", (cx) => this.schedule(cx, this.offset + CAP)));
    return box.child(area).child(
      footer.child(
        button("refresh", this.error ? "Retry" : "Latest", (cx) => {
          if (this.error) this.connect(cx);
          else {
            this.app = "all";
            this.session = "";
            this.input.set_value("");
            this.schedule(cx);
          }
          this.input.focus();
        }),
      ),
    );
  }
}
