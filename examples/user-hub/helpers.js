// Pure helpers for space-wall-user-hub (zero side effects, unit-tested on Node 18/22).

const ADDR_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/;
const ANSI_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[@-Z\\-_]/g;
const CTRL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const TEMPLATE_RE = /\{(name|space|terminal)\}/g;

export const MAX_BROADCAST_TARGETS = 256;
export const MAX_CONCURRENT_PER_MACHINE = 4;
export const MAX_MESSAGE_CHARS = 8000;
export const MAX_PEEK_LINES = 40;
export const SEND_TIMEOUT_MS = 6500;
export const READ_TIMEOUT_MS = 5000;

export function validateAddress(raw) {
  const addr = String(raw || "").trim();
  if (!addr || addr.startsWith("-") || addr.includes("..") || !ADDR_RE.test(addr)) {
    throw new Error(`invalid terminal address: ${JSON.stringify(raw)}`);
  }
  return addr;
}

export function stripAnsi(text) {
  return String(text || "")
    .replace(ANSI_RE, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(CTRL_RE, "");
}

export function tailCleanLines(rawText, maxLines = 12) {
  const limit = Math.max(1, Math.min(Number(maxLines) || 12, MAX_PEEK_LINES));
  const lines = stripAnsi(rawText)
    .split("\n")
    .map((ln) => ln.replace(/[ \t]+$/, ""));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const out = [];
  let prevBlank = false;
  for (const ln of lines.slice(-limit * 2)) {
    const isBlank = !ln.trim();
    if (isBlank && prevBlank) continue;
    out.push(ln);
    prevBlank = isBlank;
  }
  return out.slice(-limit);
}

/** Single-pass template expansion for broadcast ONLY (never run on code replies/relays). */
export function renderBroadcastTemplate(template, { name = "", space = "", address = "" } = {}) {
  const clean = String(template || "").trim();
  if (!clean) throw new Error("message text is required");
  const values = {
    name: String(name || address || "agent"),
    space: String(space || ""),
    terminal: String(address || ""),
  };
  const expanded = clean.replace(TEMPLATE_RE, (_m, key) => values[key] ?? "");
  return expanded.length > MAX_MESSAGE_CHARS ? expanded.slice(0, MAX_MESSAGE_CHARS) : expanded;
}

export function sanitizePlainMessage(raw) {
  const clean = String(raw || "").trim();
  if (!clean) throw new Error("message text is required");
  return clean.length > MAX_MESSAGE_CHARS ? clean.slice(0, MAX_MESSAGE_CHARS) : clean;
}

export function buildSendArgs(address, message, { onlyIf = "" } = {}) {
  const addr = validateAddress(address);
  const msg = sanitizePlainMessage(message);
  const args = ["send", "--json"];
  const guard = String(onlyIf || "").trim().toLowerCase();
  if (guard === "idle" || guard === "working") {
    args.push("--if", guard);
  }
  args.push("--", addr, msg);
  // Invariant: NEVER pass --force in user-hub
  if (args.includes("--force")) throw new Error("--force is forbidden in user-hub");
  return args;
}

export function buildReadArgs(address, wantLines = 12) {
  const addr = validateAddress(address);
  const limit = Math.max(1, Math.min(Number(wantLines) || 12, MAX_PEEK_LINES));
  const history = Math.max(20, limit * 3);
  return ["read", "--lines", String(history), "--", addr];
}

function tryParseErrorKind(text) {
  const s = String(text || "").trim();
  if (!s.startsWith("{")) return null;
  try {
    const obj = JSON.parse(s);
    if (obj && typeof obj.error === "object" && obj.error) {
      return {
        kind: String(obj.error.kind || "").trim().toLowerCase(),
        message: String(obj.error.message || "").trim(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

const PEER_NET_ERR_RE = /\b(?:unreachable|cannot reach|connection timed out|connection refused|connection reset|connection closed|no route to host|host is down|broken pipe)\b|\bssh:/i;

export function classifySendResult(code, stdout = "", stderr = "", { timedOut = false } = {}) {
  const raw = String(stderr || "").trim() || String(stdout || "").trim();
  const low = raw.toLowerCase();
  if (raw && PEER_NET_ERR_RE.test(raw)) {
    return {
      ok: false,
      skipped: false,
      status: "error",
      detail: raw.slice(0, 200),
    };
  }
  if (timedOut) {
    return {
      ok: false,
      skipped: true,
      status: "skipped_draft",
      detail: "Waiting on an unfinished draft (cancelled after timeout — nothing was sent).",
    };
  }
  if (code === 0) return { ok: true, skipped: false, status: "sent", detail: "" };

  const parsed = tryParseErrorKind(stderr) || tryParseErrorKind(stdout);
  if (parsed) {
    if (parsed.kind === "blocked") {
      return {
        ok: false,
        skipped: true,
        status: "skipped_blocked",
        detail: "Agent is blocked waiting for a decision — focus its tile to answer directly.",
      };
    }
    if (parsed.kind === "status_mismatch") {
      return {
        ok: false,
        skipped: true,
        status: "skipped_busy",
        detail: parsed.message || "Agent status changed before sending — nothing was typed.",
      };
    }
  }

  if (code === 9 || low.includes("blocked") || low.includes("dialog") || low.includes("permission")) {
    return {
      ok: false,
      skipped: true,
      status: "skipped_blocked",
      detail: "Agent is blocked waiting for a decision — focus its tile to answer directly.",
    };
  }
  if (low.includes("timed out") || low.includes("timeout") || low.includes("draft") || low.includes("cancelled") || low.includes("canceled")) {
    return {
      ok: false,
      skipped: true,
      status: "skipped_draft",
      detail: "Skipped to protect an unfinished draft in the terminal — nothing was sent.",
    };
  }
  if (code === 10 || (low.includes("status") && (low.includes("idle") || low.includes("working")))) {
    return { ok: false, skipped: true, status: "skipped_busy", detail: raw.slice(0, 180) };
  }
  return { ok: false, skipped: false, status: "error", detail: raw.slice(0, 200) || `hc send exited ${code}` };
}

async function runSendGuarded(runHc, args) {
  try {
    const res = await runHc(args, { timeout: SEND_TIMEOUT_MS });
    return classifySendResult(res?.code ?? 1, res?.stdout, res?.stderr, { timedOut: Boolean(res?.timedOut) });
  } catch (err) {
    const msg = String(err?.message || err || "");
    const timedOut = /timed?\s*out/i.test(msg);
    return classifySendResult(1, "", msg, { timedOut });
  }
}

export async function dispatchHubRequest(req, runHc) {
  if (!req || typeof req !== "object") throw new Error("request must be an object");
  const id = String(req.id || "");
  const type = String(req.type || "").trim().toLowerCase();

  if (type === "broadcast") {
    const rawTargets = Array.isArray(req.targets) ? req.targets : [];
    if (!rawTargets.length) throw new Error("targets must be a non-empty list");
    const template = String(req.template ?? req.message ?? req.text ?? "").trim();
    if (!template) throw new Error("template is required");
    const onlyIf = String(req.onlyIf || "").trim().toLowerCase();

    // Deduplicate valid addresses while preserving order & capping per-machine concurrency
    const results = new Array();
    const byMachine = new Map();
    const seen = new Set();
    for (const rawItem of rawTargets.slice(0, MAX_BROADCAST_TARGETS)) {
      const item = typeof rawItem === "string" ? { address: rawItem } : rawItem;
      if (!item || typeof item !== "object") continue;
      const rawAddr = item.address ?? item.terminal;
      const name = String(item.name || "").trim();
      const space = String(item.space || "").trim();
      let addr;
      try {
        addr = validateAddress(rawAddr);
      } catch (err) {
        results.push({
          address: String(rawAddr || ""),
          name: name || String(rawAddr || "invalid"),
          space,
          ok: false,
          skipped: false,
          status: "error",
          detail: String(err.message || err),
        });
        continue;
      }
      if (seen.has(addr)) continue;
      seen.add(addr);
      const idx = results.length;
      results.push(null);
      const msg = renderBroadcastTemplate(template, { name, space, address: addr });
      const args = buildSendArgs(addr, msg, { onlyIf });
      const machine = addr.includes("/") ? addr.split("/")[0] : "__local__";
      if (!byMachine.has(machine)) byMachine.set(machine, []);
      byMachine.get(machine).push({ idx, addr, name: name || addr, space, args });
    }

    const runMachineQueue = async (queue) => {
      let cursor = 0;
      const workers = Array.from({ length: Math.min(MAX_CONCURRENT_PER_MACHINE, queue.length) }, async () => {
        while (cursor < queue.length) {
          const job = queue[cursor++];
          const classified = await runSendGuarded(runHc, job.args);
          results[job.idx] = { address: job.addr, name: job.name, space: job.space, ...classified };
        }
      });
      await Promise.all(workers);
    };
    await Promise.all([...byMachine.values()].map(runMachineQueue));

    const sentCount = results.filter((r) => r.ok).length;
    const skippedCount = results.filter((r) => r.skipped).length;
    return {
      id,
      type: "broadcast",
      ok: sentCount > 0 || (results.length > 0 && skippedCount === results.length),
      sentCount,
      skippedCount,
      total: results.length,
      results,
    };
  }

  if (type === "peek" || type === "relay_read") {
    const addr = validateAddress(req.address ?? req.terminal);
    const wantLines = Number(req.lines) || (type === "relay_read" ? 24 : 12);
    try {
      const res = await runHc(buildReadArgs(addr, wantLines), { timeout: READ_TIMEOUT_MS });
      if ((res?.code ?? 1) !== 0) {
        return {
          id,
          type,
          ok: false,
          address: addr,
          lines: [],
          text: "",
          error: String(res?.stderr || res?.stdout || `hc read exited ${res?.code ?? 1}`).trim().slice(0, 200),
        };
      }
      const lines = tailCleanLines(res.stdout || "", wantLines);
      return { id, type, ok: true, address: addr, lines, text: lines.join("\n") };
    } catch (err) {
      return {
        id,
        type,
        ok: false,
        address: addr,
        lines: [],
        text: "",
        error: String(err?.message || err || "hc read failed").slice(0, 200),
      };
    }
  }

  if (type === "reply") {
    const addr = validateAddress(req.address ?? req.terminal);
    // Plain message: NEVER run broadcast template expansion on user replies or code!
    const msg = sanitizePlainMessage(req.message ?? req.text);
    const classified = await runSendGuarded(runHc, buildSendArgs(addr, msg));
    return { id, type: "reply", address: addr, ...classified };
  }

  if (type === "relay_send") {
    const toAddr = validateAddress(req.toAddress ?? req.address ?? req.terminal);
    const fromName = String(req.fromName || "").trim();
    const body = sanitizePlainMessage(req.message ?? req.text);
    const payload = fromName ? `[From ${fromName}]\n${body}` : body;
    const classified = await runSendGuarded(runHc, buildSendArgs(toAddr, payload));
    return {
      id,
      type: "relay_send",
      toAddress: toAddr,
      fromName,
      ...classified,
    };
  }

  throw new Error(`unsupported hub request type: ${JSON.stringify(type)}`);
}
