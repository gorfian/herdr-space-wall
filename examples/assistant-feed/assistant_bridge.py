"""Standalone assistant & local JSONL chat bridge for Space Wall (Python 3.10+ stdlib only)."""
from __future__ import annotations

import argparse
import base64
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

ALLOWED_ACTION_KINDS = {
    "wallCmd",
    "setDensity",
    "visit",
    "compare",
    "visitBack",
    "visitKeep",
    "openJump",
    "setFilesDrawer",
    "toggleFiles",
    "resetWall",
    "constellation",
    "stageSet",
    "triage",
}

SYSTEM_PROMPT = (
    "You are a concise Mission Control copilot inside Herdr Space Wall. "
    "Answer in 1-3 short sentences using the provided workspace snapshot. "
    "Reply ONLY as JSON: {\"reply\": \"...\", \"actions\": []}. "
    "Optional actions may use kind in: wallCmd, visit, compare, visitBack, "
    "constellation, triage, setFilesDrawer, resetWall."
)


def default_config_path() -> Path:
    return Path.home() / ".config" / "herdr-app" / "space-wall-assistant.json"


def load_config(path: Path) -> dict:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}


def resolve_chat_path(cfg: dict) -> Path:
    raw = str((cfg.get("local_chat") or {}).get("path") or "~/.local/share/herdr-space-wall/chat.jsonl")
    return Path(raw).expanduser()


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sanitize_actions(raw_actions: object) -> list[dict]:
    if not isinstance(raw_actions, list):
        return []
    out: list[dict] = []
    for item in raw_actions[:6]:
        if not isinstance(item, dict):
            continue
        kind = str(item.get("kind") or "").strip()
        if kind in ALLOWED_ACTION_KINDS:
            out.append(item)
    return out


def parse_assistant_output(raw_text: str) -> dict:
    text = str(raw_text or "").strip()
    if not text:
        return {"reply": "No response from assistant backend.", "actions": []}

    candidate = text
    if candidate.startswith("```"):
        lines = candidate.splitlines()
        if len(lines) >= 3 and lines[-1].strip().startswith("```"):
            candidate = "\n".join(lines[1:-1]).strip()

    try:
        parsed = json.loads(candidate)
        if isinstance(parsed, dict) and isinstance(parsed.get("reply"), str):
            return {"reply": parsed["reply"].strip(), "actions": sanitize_actions(parsed.get("actions"))}
    except json.JSONDecodeError:
        pass

    start = candidate.find("{")
    end = candidate.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(candidate[start : end + 1])
            if isinstance(parsed, dict) and isinstance(parsed.get("reply"), str):
                return {"reply": parsed["reply"].strip(), "actions": sanitize_actions(parsed.get("actions"))}
        except json.JSONDecodeError:
            pass

    return {"reply": text[:600], "actions": []}


def build_user_prompt(payload: dict) -> str:
    prompt = str(payload.get("prompt") or "").strip()
    ctx = payload.get("context") if isinstance(payload.get("context"), dict) else {}
    return f"Workspace snapshot:\n{json.dumps(ctx, ensure_ascii=True)}\n\nUser request:\n{prompt}"


def resolve_cli_command(cmd: list[str]) -> list[str]:
    if not cmd:
        return cmd
    resolved = shutil.which(cmd[0])
    if resolved:
        return [resolved, *cmd[1:]]
    return cmd


def run_cli_backend(cmd: list[str], stdin_text: str | None, timeout_sec: float) -> str:
    resolved_cmd = resolve_cli_command(cmd)
    proc = subprocess.run(
        resolved_cmd,
        input=stdin_text,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout_sec,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(err[:300] or f"Backend exited with status {proc.returncode}")
    return proc.stdout


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """A configured endpoint is the only destination for the workspace and credential."""

    def redirect_request(self, *args):
        return None


def call_openai_compat(backend: dict, user_prompt: str, timeout_sec: float) -> str:
    endpoint = str(backend.get("api_url") or "").strip()
    url = endpoint or "http://127.0.0.1:11434/v1/chat/completions"
    model = str(backend.get("model") or "llama3.2").strip()
    # Never borrow an ambient cloud key for a local or third-party server.
    key_env = backend.get("api_key_env")
    key_env = key_env.strip() if isinstance(key_env, str) else ""
    if key_env and not endpoint:
        raise RuntimeError("Set backend.api_url explicitly when using backend.api_key_env.")
    api_key = os.environ.get(key_env, "").strip() if key_env else ""
    headers = {"Content-Type": "application/json"}
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    if api_key:
        req.add_unredirected_header("Authorization", f"Bearer {api_key}")
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(req, timeout=timeout_sec) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        if 300 <= exc.code < 400:
            raise RuntimeError("Backend redirected. Set backend.api_url to the final endpoint.") from exc
        raise RuntimeError(f"HTTP backend returned status {exc.code}.") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"HTTP backend unreachable: {exc}") from exc
    choices = data.get("choices") or []
    if choices and isinstance(choices[0], dict):
        msg = choices[0].get("message") or {}
        if isinstance(msg.get("content"), str):
            return msg["content"]
    raise RuntimeError("HTTP backend returned unexpected JSON shape.")


def dispatch_ask(cfg: dict, payload: dict) -> dict:
    backend = cfg.get("backend") if isinstance(cfg.get("backend"), dict) else {}
    btype = str(backend.get("type") or "none").strip().lower()
    timeout_sec = max(5.0, float(backend.get("timeout_sec") or 45))
    user_prompt = build_user_prompt(payload)
    full_prompt = f"{SYSTEM_PROMPT}\n\n{user_prompt}"

    if btype in {"", "none"}:
        return {"reply": "No assistant backend configured in space-wall-assistant.json.", "actions": []}

    if btype == "claude":
        cmd = ["claude", "-p", "--output-format", "text"]
        model = str(backend.get("model") or "").strip()
        if model:
            cmd.extend(["--model", model])
        raw = run_cli_backend(cmd, full_prompt, timeout_sec)
        return parse_assistant_output(raw)

    if btype == "codex":
        cmd = ["codex", "exec"]
        model = str(backend.get("model") or "").strip()
        if model:
            cmd.extend(["-m", model])
        cmd.append("-")
        raw = run_cli_backend(cmd, full_prompt, timeout_sec)
        return parse_assistant_output(raw)

    if btype == "ollama":
        model = str(backend.get("model") or "llama3.2").strip()
        raw = run_cli_backend(["ollama", "run", model], full_prompt, timeout_sec)
        return parse_assistant_output(raw)

    if btype == "openai_compat":
        raw = call_openai_compat(backend, user_prompt, timeout_sec)
        return parse_assistant_output(raw)

    if btype == "custom":
        cmd = backend.get("command")
        if not isinstance(cmd, list) or not cmd or not all(isinstance(x, str) for x in cmd):
            raise RuntimeError("backend.command must be a non-empty list of strings for type='custom'.")
        raw = run_cli_backend(cmd, full_prompt, timeout_sec)
        return parse_assistant_output(raw)

    raise RuntimeError(f"Unsupported backend.type: {btype!r}")


def append_chat_event(chat_path: Path, event: dict) -> dict:
    chat_path.parent.mkdir(parents=True, exist_ok=True)
    record = {"at": utc_now(), **event}
    line = json.dumps(record, ensure_ascii=True) + "\n"
    with chat_path.open("a", encoding="utf-8") as fh:
        fh.write(line)
    return record


def summarize_chat(chat_path: Path, limit: int = 20) -> dict:
    messages: list[dict] = []
    msg_by_id: dict[str, dict] = {}
    decisions: dict[str, dict] = {}
    if chat_path.exists():
        for raw_line in chat_path.read_text(encoding="utf-8", errors="replace").splitlines():
            raw_line = raw_line.strip()
            if not raw_line:
                continue
            try:
                ev = json.loads(raw_line)
            except json.JSONDecodeError:
                continue
            if not isinstance(ev, dict):
                continue
            etype = str(ev.get("type") or "message").lower()
            if etype == "message":
                mid = str(ev.get("id") or f"m-{len(messages) + 1}")
                item = {
                    "id": mid,
                    "sender": str(ev.get("sender") or "agent"),
                    "space": str(ev.get("space") or "general"),
                    "body": str(ev.get("body") or ""),
                    "at": str(ev.get("at") or ""),
                    "ack_by": list(ev.get("ack_by") or []),
                }
                messages.append(item)
                msg_by_id[mid] = item
            elif etype == "ack":
                target = msg_by_id.get(str(ev.get("id") or ""))
                actor = str(ev.get("actor") or "Me")
                if target and actor not in target["ack_by"]:
                    target["ack_by"].append(actor)
            elif etype == "decision":
                did = str(ev.get("id") or f"d-{len(decisions) + 1}")
                decisions[did] = {
                    "id": did,
                    "space": str(ev.get("space") or "general"),
                    "title": str(ev.get("title") or "Decision needed"),
                    "requested_by": str(ev.get("requested_by") or "agent"),
                    "summary": str(ev.get("summary") or ""),
                    "options": [str(x) for x in (ev.get("options") or ["Approve", "Defer"])],
                    "status": "open",
                }
            elif etype == "decision_resolved":
                dec = decisions.get(str(ev.get("id") or ""))
                if dec:
                    dec["status"] = "resolved"
                    dec["option"] = str(ev.get("option") or "")
                    dec["by"] = str(ev.get("by") or "")
    return {
        "open_decisions": [d for d in decisions.values() if d["status"] == "open"],
        "recent_messages": messages[-max(1, limit) :],
    }


def make_id(prefix: str) -> str:
    return f"{prefix}-{int(datetime.now(timezone.utc).timestamp() * 1000)}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Space Wall standalone assistant and local JSONL chat bridge.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ask = sub.add_parser("ask", help="Run a single Space Wall assistant prompt.")
    p_ask.add_argument("--config", type=Path, default=default_config_path())
    p_ask.add_argument("--payload-b64", required=True)

    p_post = sub.add_parser("post", help="Append a chat note to local chat.jsonl.")
    p_post.add_argument("--config", type=Path, default=default_config_path())
    p_post.add_argument("--sender", required=True)
    p_post.add_argument("--space", default="general")
    p_post.add_argument("--id", default="")
    p_post.add_argument("body", nargs="+")

    p_dreq = sub.add_parser("ask-decision", help="Post an open decision card to local chat.jsonl.")
    p_dreq.add_argument("--config", type=Path, default=default_config_path())
    p_dreq.add_argument("--space", default="general")
    p_dreq.add_argument("--title", required=True)
    p_dreq.add_argument("--by", required=True)
    p_dreq.add_argument("--options", default="Approve,Defer")
    p_dreq.add_argument("--summary", default="")
    p_dreq.add_argument("--id", default="")

    p_dec = sub.add_parser("decide", help="Resolve an open decision in local chat.jsonl.")
    p_dec.add_argument("--config", type=Path, default=default_config_path())
    p_dec.add_argument("--id", required=True)
    p_dec.add_argument("--option", required=True)
    p_dec.add_argument("--by", default="Me")

    p_ack = sub.add_parser("ack", help="Acknowledge a message in local chat.jsonl.")
    p_ack.add_argument("--config", type=Path, default=default_config_path())
    p_ack.add_argument("--id", required=True)
    p_ack.add_argument("--actor", default="Me")

    p_tail = sub.add_parser("tail", help="Inspect open decisions and recent notes from local chat.jsonl.")
    p_tail.add_argument("--config", type=Path, default=default_config_path())
    p_tail.add_argument("--limit", type=int, default=20)

    args = parser.parse_args(argv)
    cfg = load_config(args.config)

    if args.cmd == "ask":
        payload = json.loads(base64.b64decode(args.payload_b64).decode("utf-8"))
        try:
            result = dispatch_ask(cfg, payload)
        except Exception as exc:
            result = {"reply": f"Assistant error: {exc}", "actions": []}
        print(json.dumps(result, ensure_ascii=True))
        return 0

    chat_path = resolve_chat_path(cfg)
    if args.cmd == "post":
        rec = append_chat_event(
            chat_path,
            {
                "type": "message",
                "id": args.id or make_id("m"),
                "sender": args.sender,
                "space": args.space,
                "body": " ".join(args.body),
            },
        )
        print(json.dumps(rec, ensure_ascii=True))
        return 0

    if args.cmd == "ask-decision":
        opts = [o.strip() for o in args.options.split(",") if o.strip()] or ["Approve", "Defer"]
        rec = append_chat_event(
            chat_path,
            {
                "type": "decision",
                "id": args.id or make_id("d"),
                "space": args.space,
                "title": args.title,
                "requested_by": args.by,
                "summary": args.summary,
                "options": opts,
            },
        )
        print(json.dumps(rec, ensure_ascii=True))
        return 0

    if args.cmd == "decide":
        rec = append_chat_event(
            chat_path,
            {"type": "decision_resolved", "id": args.id, "option": args.option, "by": args.by},
        )
        print(json.dumps(rec, ensure_ascii=True))
        return 0

    if args.cmd == "ack":
        rec = append_chat_event(chat_path, {"type": "ack", "id": args.id, "actor": args.actor})
        print(json.dumps(rec, ensure_ascii=True))
        return 0

    if args.cmd == "tail":
        print(json.dumps(summarize_chat(chat_path, limit=args.limit), indent=2, ensure_ascii=True))
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
