// space-wall-user-hub: Optional 0px pure-JS companion mod (zero Python, zero servers)
// enabling User-as-Hub workflows in Space Wall (Ask Many broadcast, Answer Lap peek/reply,
// Pass the Baton relay) via bounded `exec("hc", ...)` (NEVER `--force`, kills waiting sends
// at 6.5 s so human unfinished drafts are never pasted into or submitted!).
//
// Core Space Wall stays 100% pure UI (0 exec, 0 network). Install this optional helper only
// when you want one-click multi-agent dispatch and terminal peek/relay from the wall.

import { View, div } from "gpui-kit";
import { checking, exec, setShared, shared } from "herdr";
import { READ_TIMEOUT_MS, SEND_TIMEOUT_MS, dispatchHubRequest } from "./helpers.js";

const HUB_READY_KEY = "space-wall.hub.ready";
const HUB_REQ_KEY = "space-wall.hub.req";
const HUB_RES_KEY = "space-wall.hub.res";
const HUB_PEEK_KEY = "space-wall.hub.peek";
const HUB_RELAY_DRAFT_KEY = "space-wall.hub.relay_draft";

const POLL_MS = 200;

export default class SpaceWallUserHub extends View {
  init(_props, cx) {
    this.busy = false;
    this.lastReqId = "";
    this.lastReqAt = 0;
    if (checking()) return;

    // Seed from stored request so restarting Herdr NEVER replays the last broadcast/reply/relay!
    const existing = shared(HUB_REQ_KEY);
    if (existing && typeof existing === "object") {
      this.lastReqId = String(existing.id || "");
      this.lastReqAt = Number(existing.at) || 0;
    }

    const announceReady = () =>
      setShared(HUB_READY_KEY, {
        version: 1,
        capabilities: ["broadcast", "peek", "reply", "relay"],
        updatedAt: Date.now(),
      });

    announceReady();
    cx.timer.every(30000, announceReady);
    cx.timer.every(POLL_MS, () => this.checkRequest());
  }

  async checkRequest() {
    if (checking() || this.busy) return;
    const req = shared(HUB_REQ_KEY);
    if (!req || typeof req !== "object") return;
    const reqId = String(req.id || "");
    const reqAt = Number(req.at) || 0;
    if (!reqId && !reqAt) return;
    if (reqId && reqId === this.lastReqId) return;
    if (!reqId && reqAt <= this.lastReqAt) return;

    this.lastReqId = reqId;
    this.lastReqAt = reqAt;
    this.busy = true;
    try {
      const safeHc = async (args, opts = {}) => {
        if (args.includes("--force")) throw new Error("--force is forbidden in user-hub");
        const timeout = Number(opts.timeout) || (args[0] === "read" ? READ_TIMEOUT_MS : SEND_TIMEOUT_MS);
        return exec("hc", args, { timeout });
      };
      const out = await dispatchHubRequest(req, safeHc);
      const stamped = { ...out, id: reqId, finishedAt: Date.now() };
      const kind = String(req.type || "").toLowerCase();
      if (kind === "peek") {
        setShared(HUB_PEEK_KEY, stamped);
      } else if (kind === "relay_read") {
        setShared(HUB_RELAY_DRAFT_KEY, {
          ...stamped,
          fromAddress: String(req.address || req.terminal || ""),
          fromName: String(req.fromName || ""),
        });
      } else {
        setShared(HUB_RES_KEY, stamped);
      }
    } catch (e) {
      setShared(HUB_RES_KEY, {
        id: reqId,
        type: String(req.type || ""),
        ok: false,
        status: "error",
        detail: String(e?.message || e),
        finishedAt: Date.now(),
      });
    } finally {
      this.busy = false;
    }
  }

  render() {
    return div().id("space-wall-user-hub").size_full();
  }
}
