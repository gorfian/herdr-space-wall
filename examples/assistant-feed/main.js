// assistant-feed: Optional 0px Herdr companion mod for Space Wall.
// Connects Space Wall's Ground Control ("Major Tom") copilot to a local CLI or
// OpenAI-compatible LLM via ~/.config/herdr-app/space-wall-assistant.json, and
// optionally tails a lightweight local JSONL chat/decisions file with 0 exec while idle.

import { View, div } from "gpui-kit";
import { checking, exec, home, props, readTextFile, setShared, shared, window } from "herdr";

const PROFILE_KEY = "space-wall.mayor.profile";
const REQ_KEY = "space-wall.mayor.req";
const RES_KEY = "space-wall.mayor.res";
const BUSY_KEY = "space-wall.mayor.busy";
const COMMS_KEY = "space-wall.comms";
const COMMS_ACTION_KEY = "space-wall.comms.action";
const COMMS_BUSY_KEY = "space-wall.comms.busy";

const DEFAULT_CHAT_POLL_MS = 3000;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function toBase64Utf8(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.codePointAt(i);
    if (cp > 0xffff) i++;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64[n & 63] : "=";
  }
  return out;
}

function expandHome(rawPath, platform) {
  const s = String(rawPath || "").trim();
  if (!s) return "";
  const h = String(home() || "").replace(/[\\/]+$/, "");
  if (!h) return s;
  if (s === "~") return h;
  if (s.startsWith("~/") || s.startsWith("~\\")) {
    const rest = s.slice(2);
    return platform === "windows" ? `${h}\\${rest.replace(/\//g, "\\")}` : `${h}/${rest.replace(/\\/g, "/")}`;
  }
  return s;
}

function defaultConfigPath(platform) {
  const h = String(home() || "").replace(/[\\/]+$/, "");
  return platform === "windows"
    ? `${h}\\.config\\herdr-app\\space-wall-assistant.json`
    : `${h}/.config/herdr-app/space-wall-assistant.json`;
}

function defaultBridgePath(platform) {
  const h = String(home() || "").replace(/[\\/]+$/, "");
  return platform === "windows"
    ? `${h}\\.config\\herdr-app\\mods\\assistant-feed\\assistant_bridge.py`
    : `${h}/.config/herdr-app/mods/assistant-feed/assistant_bridge.py`;
}

function pythonForPlatform(platform) {
  return platform === "windows" ? "pythonw" : "python3";
}

function parseLocalChatJsonl(rawText, chatCfg) {
  const messages = [];
  const msgById = new Map();
  const decisions = new Map();
  const leases = new Map();

  for (const rawLine of String(rawText || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (!ev || typeof ev !== "object") continue;
    const type = String(ev.type || "message").toLowerCase();
    if (type === "message") {
      const id = String(ev.id || `m-${messages.length + 1}`);
      const item = {
        id,
        sender: String(ev.sender || "agent"),
        space: String(ev.space || "general"),
        body: String(ev.body || ""),
        at: ev.at || "",
        ack_by: Array.isArray(ev.ack_by) ? [...ev.ack_by] : [],
      };
      messages.push(item);
      msgById.set(id, item);
    } else if (type === "ack") {
      const target = msgById.get(String(ev.id || ""));
      const actor = String(ev.actor || chatCfg.actor || "Me");
      if (target && !target.ack_by.includes(actor)) {
        target.ack_by.push(actor);
      }
    } else if (type === "decision") {
      const id = String(ev.id || `d-${decisions.size + 1}`);
      decisions.set(id, {
        id,
        space: String(ev.space || "general"),
        title: String(ev.title || "Decision needed"),
        requested_by: String(ev.requested_by || ev.sender || "agent"),
        summary: String(ev.summary || ""),
        options: Array.isArray(ev.options) && ev.options.length ? ev.options.map(String) : ["Approve", "Defer"],
        status: "open",
      });
    } else if (type === "decision_resolved") {
      const dec = decisions.get(String(ev.id || ""));
      if (dec) dec.status = "resolved";
    } else if (type === "lease") {
      const key = String(ev.id || ev.resource || `l-${leases.size + 1}`);
      if (ev.released) leases.delete(key);
      else leases.set(key, ev);
    }
  }

  return {
    title: String(chatCfg.title || "Team Notes & Decisions"),
    actor: String(chatCfg.actor || "Me"),
    open_decisions: [...decisions.values()].filter((d) => d.status === "open"),
    recent_messages: messages.slice(-20),
    active_leases: [...leases.values()],
    flight: { useful_wake_pct: 100 },
    fetchedAt: Date.now(),
  };
}

export default class AssistantFeed extends View {
  init(_props, cx) {
    this.config = null;
    this.configText = "";
    this.chatText = "";
    this.lastReqId = "";
    this.lastCommsActionAt = 0;
    this.inflightAsk = false;
    this.inflightComms = false;
    this.closed = false;

    if (checking()) return;
    // Seed from stored shared state so restarting Herdr never replays the last AI request or decision click
    const existingReq = shared(REQ_KEY);
    if (existingReq && typeof existingReq === "object" && existingReq.id) {
      this.lastReqId = String(existingReq.id);
    }
    const existingAct = shared(COMMS_ACTION_KEY);
    if (existingAct && typeof existingAct === "object") {
      this.lastCommsActionAt = Number(existingAct.at) || 0;
    }

    const schedulePoll = (delayMs, force, timerCx) => {
      timerCx.timer.after(delayMs, async (tickCx) => {
        if (this.closed) return;
        await this.refreshConfigAndChat({ force });
        if (this.closed) return;
        const cfgPoll = Number(this.config?.local_chat?.poll_ms);
        const nextMs = Number.isFinite(cfgPoll) && cfgPoll >= 500 ? cfgPoll : DEFAULT_CHAT_POLL_MS;
        schedulePoll(nextMs, false, tickCx);
      });
    };
    schedulePoll(200, true, cx);
    cx.timer.every(250, () => this.checkMayorRequest());
    cx.timer.every(350, () => this.checkCommsAction());
  }

  close() {
    this.closed = true;
  }

  configPath(platform) {
    return expandHome(props()?.configPath || defaultConfigPath(platform), platform);
  }

  bridgePath(platform) {
    return expandHome(props()?.script || defaultBridgePath(platform), platform);
  }

  async refreshConfigAndChat({ force = false } = {}) {
    if (checking()) return;
    if (!force && window()?.visible === false) return;
    const platform = window()?.platform || "windows";

    try {
      const rawCfg = await readTextFile(this.configPath(platform));
      if (typeof rawCfg === "string" && rawCfg !== this.configText) {
        const parsed = JSON.parse(rawCfg);
        if (parsed && typeof parsed === "object") {
          this.config = parsed;
          this.configText = rawCfg;
          const prof = parsed.profile || {};
          const backendType = String(parsed.backend?.type || "").trim();
          setShared(PROFILE_KEY, {
            name: String(prof.name || "Major Tom"),
            shortName: String(prof.shortName || prof.name || "Major Tom"),
            role: String(prof.role || "Space Wall Copilot"),
            avatar: String(prof.avatar || ""),
            backendReady: Boolean(backendType && backendType !== "none"),
          });
        }
      }
    } catch {
      // Missing or invalid config keeps Space Wall quiet with built-in offline commands
    }

    const chatCfg = this.config?.local_chat;
    if (!chatCfg || !chatCfg.enabled || !chatCfg.path) return;
    const chatPath = expandHome(chatCfg.path, platform);
    try {
      const rawChat = await readTextFile(chatPath);
      const text = typeof rawChat === "string" ? rawChat : "";
      if (force || text !== this.chatText) {
        this.chatText = text;
        setShared(COMMS_KEY, parseLocalChatJsonl(text, chatCfg));
      }
    } catch {
      if (force) {
        setShared(COMMS_KEY, parseLocalChatJsonl("", chatCfg));
      }
    }
  }

  async checkMayorRequest() {
    if (checking() || this.inflightAsk) return;
    const req = shared(REQ_KEY);
    if (!req || typeof req !== "object" || !req.id || req.id === this.lastReqId) return;
    if (!this.config?.backend?.type || this.config.backend.type === "none") return;

    this.lastReqId = req.id;
    this.inflightAsk = true;
    setShared(BUSY_KEY, { busy: true, id: req.id, at: Date.now() });

    const platform = window()?.platform || "windows";
    try {
      const payload = JSON.stringify({
        id: req.id,
        prompt: String(req.prompt || ""),
        context: req.context || {},
      });
      const res = await exec(pythonForPlatform(platform), [
        this.bridgePath(platform),
        "ask",
        "--config",
        this.configPath(platform),
        "--payload-b64",
        toBase64Utf8(payload),
      ]);
      let out = null;
      if (res && res.stdout) {
        try {
          out = JSON.parse(String(res.stdout).trim());
        } catch {}
      }
      if (out && typeof out === "object" && out.reply) {
        setShared(RES_KEY, {
          id: req.id,
          reply: String(out.reply),
          actions: Array.isArray(out.actions) ? out.actions : [],
          at: Date.now(),
        });
      } else {
        const errMsg = String(res?.stderr || "").trim() || "Assistant returned no response.";
        setShared(RES_KEY, { id: req.id, reply: errMsg.slice(0, 320), actions: [], at: Date.now() });
      }
    } catch (e) {
      setShared(RES_KEY, {
        id: req.id,
        reply: `Assistant error: ${String(e?.message || e)}`,
        actions: [],
        at: Date.now(),
      });
    } finally {
      this.inflightAsk = false;
      setShared(BUSY_KEY, { busy: false, id: req.id, at: Date.now() });
    }
  }

  async checkCommsAction() {
    if (checking() || this.inflightComms) return;
    const chatCfg = this.config?.local_chat;
    if (!chatCfg || !chatCfg.enabled || !chatCfg.path) return;
    const act = shared(COMMS_ACTION_KEY);
    if (!act || typeof act !== "object") return;
    const at = Number(act.at) || 0;
    if (at <= this.lastCommsActionAt) return;
    this.lastCommsActionAt = at;

    if (act.type === "refresh") {
      await this.refreshConfigAndChat({ force: true });
      return;
    }

    const platform = window()?.platform || "windows";
    const cfgPath = this.configPath(platform);
    const bridge = this.bridgePath(platform);
    const actor = String(act.by || act.actor || chatCfg.actor || "Me");
    let args = null;
    if (act.type === "decide" && act.id && act.option) {
      args = [bridge, "decide", "--config", cfgPath, "--id", String(act.id), "--option", String(act.option), "--by", actor];
    } else if (act.type === "ack" && act.id) {
      args = [bridge, "ack", "--config", cfgPath, "--id", String(act.id), "--actor", actor];
    }
    if (!args) return;

    this.inflightComms = true;
    setShared(COMMS_BUSY_KEY, { busy: true, at: Date.now() });
    try {
      await exec(pythonForPlatform(platform), args);
    } catch {
      // Surface next poll cleanly
    } finally {
      this.inflightComms = false;
      setShared(COMMS_BUSY_KEY, { busy: false, at: Date.now() });
    }
    await this.refreshConfigAndChat({ force: true });
  }

  render() {
    return div().size(0);
  }
}
