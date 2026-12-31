"""Offline unit tests for Space Wall's optional assistant_bridge.py."""
from __future__ import annotations

from email.message import Message
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import urllib.request
from urllib.response import addinfourl

sys.dont_write_bytecode = True

import assistant_bridge as bridge


class AssistantBridgeTests(unittest.TestCase):
    def test_parse_assistant_output_json_fenced_and_prose(self):
        raw_json = '{"reply": "Switched to 2x2.", "actions": [{"kind": "wallCmd", "cmd": "2x2"}, {"kind": "shellExec"}]}'
        parsed = bridge.parse_assistant_output(raw_json)
        self.assertEqual(parsed["reply"], "Switched to 2x2.")
        self.assertEqual(parsed["actions"], [{"kind": "wallCmd", "cmd": "2x2"}])

        fenced = '```json\n{"reply": "Visiting Nova.", "actions": [{"kind": "visit", "target": "Nova"}]}\n```'
        parsed2 = bridge.parse_assistant_output(fenced)
        self.assertEqual(parsed2["reply"], "Visiting Nova.")
        self.assertEqual(parsed2["actions"], [{"kind": "visit", "target": "Nova"}])

        prose = "All three agents are idle right now."
        parsed3 = bridge.parse_assistant_output(prose)
        self.assertEqual(parsed3, {"reply": prose, "actions": []})

    def test_dispatch_ask_custom_and_none(self):
        none_res = bridge.dispatch_ask({}, {"prompt": "hi", "context": {}})
        self.assertIn("No assistant backend", none_res["reply"])

        cfg = {"backend": {"type": "custom", "command": ["echo", "stub"]}}
        with patch.object(bridge, "run_cli_backend", return_value='{"reply": "All green.", "actions": []}') as mock_run:
            res = bridge.dispatch_ask(cfg, {"prompt": "status?", "context": {"spaces": []}})
            self.assertEqual(res, {"reply": "All green.", "actions": []})
            mock_run.assert_called_once()

    def test_http_auth_is_opt_in_and_endpoint_specific(self):
        example = bridge.load_config(Path(__file__).with_name("space-wall-assistant.example.json"))
        self.assertEqual(example["backend"]["api_key_env"], "")
        local = example["backend"]["api_url"]
        fake = {"OPENAI_API_KEY": "unused", "STUDIO_TOKEN": "demo"}
        with patch.object(bridge.os, "environ", fake), patch.object(urllib.request, "build_opener") as build:
            transport = build.return_value.open
            response = transport.return_value.__enter__.return_value
            response.read.return_value = b'{"choices":[{"message":{"content":"ok"}}]}'
            for cfg in ({}, {"api_key_env": ""}, {"api_key_env": " "}, example["backend"]):
                self.assertEqual(bridge.call_openai_compat(cfg, "hello", 7), "ok")
                req = transport.call_args.args[0]
                self.assertEqual(req.full_url, local)
                self.assertFalse(req.has_header("Authorization"))
            remote = "https://example.org/v1/chat/completions"
            bridge.call_openai_compat({"api_url": remote}, "hello", 7)
            self.assertFalse(transport.call_args.args[0].has_header("Authorization"))
            bridge.call_openai_compat({"api_url": remote, "api_key_env": "STUDIO_TOKEN"}, "hello", 7)
            req = transport.call_args.args[0]
            self.assertEqual(req.full_url, remote)
            self.assertEqual(req.get_header("Authorization"), "Bearer demo")
            self.assertNotIn("Authorization", req.headers)
            transport.reset_mock()
            with self.assertRaisesRegex(RuntimeError, "api_url"):
                bridge.call_openai_compat({"api_key_env": "STUDIO_TOKEN"}, "hello", 7)
            transport.assert_not_called()

    def test_http_redirect_does_not_replay_workspace(self):
        url = "https://example.org/assistant"
        headers = Message()
        headers["Location"] = "https://example.com/elsewhere"
        response = addinfourl(io.BytesIO(), headers, url, code=302)
        response.msg = "Found"
        # Exercise urllib's actual redirect processing without opening a socket.
        with patch.object(bridge.os, "environ", {"STUDIO_TOKEN": "demo"}), patch.object(
            urllib.request.HTTPSHandler, "https_open", return_value=response
        ) as send:
            with self.assertRaisesRegex(RuntimeError, "redirected"):
                bridge.call_openai_compat({"api_url": url, "api_key_env": "STUDIO_TOKEN"}, "hello", 7)
            send.assert_called_once()
            self.assertEqual(send.call_args.args[0].full_url, url)

    def test_local_chat_jsonl_roundtrip_and_malformed_lines(self):
        with tempfile.TemporaryDirectory() as tmp:
            chat = Path(tmp) / "chat.jsonl"
            bridge.append_chat_event(
                chat,
                {"type": "message", "id": "m-1", "sender": "Nova", "space": "app", "body": "Tests passed."},
            )
            bridge.append_chat_event(
                chat,
                {
                    "type": "decision",
                    "id": "d-1",
                    "space": "app",
                    "title": "Ship release?",
                    "requested_by": "Nova",
                    "summary": "All checks green.",
                    "options": ["Approve", "Hold"],
                },
            )
            with chat.open("a", encoding="utf-8") as fh:
                fh.write("{not valid json\n")

            summary1 = bridge.summarize_chat(chat)
            self.assertEqual(len(summary1["recent_messages"]), 1)
            self.assertEqual(len(summary1["open_decisions"]), 1)
            self.assertEqual(summary1["recent_messages"][0]["ack_by"], [])

            bridge.append_chat_event(chat, {"type": "ack", "id": "m-1", "actor": "Me"})
            bridge.append_chat_event(chat, {"type": "decision_resolved", "id": "d-1", "option": "Approve", "by": "Me"})

            summary2 = bridge.summarize_chat(chat)
            self.assertEqual(summary2["recent_messages"][0]["ack_by"], ["Me"])
            self.assertEqual(summary2["open_decisions"], [])

    def test_resolve_cli_command_handles_windows_cmd_shims(self):
        with tempfile.TemporaryDirectory() as tmp:
            if os.name == "nt":
                shim = Path(tmp) / "fake_cli_shim.cmd"
                shim.write_text('@echo off\r\necho {"reply":"cmd-ok","actions":[]}\r\n', encoding="utf-8")
                old_path = os.environ.get("PATH", "")
                with patch.dict(os.environ, {"PATH": f"{tmp};{old_path}"}):
                    out = bridge.run_cli_backend(["fake_cli_shim"], None, 10.0)
                    parsed = bridge.parse_assistant_output(out)
                    self.assertEqual(parsed["reply"], "cmd-ok")
            else:
                with patch.object(bridge.shutil, "which", return_value="/usr/local/bin/claude"):
                    self.assertEqual(bridge.resolve_cli_command(["claude", "-p"]), ["/usr/local/bin/claude", "-p"])


if __name__ == "__main__":
    unittest.main()
