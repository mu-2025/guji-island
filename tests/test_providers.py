"""Offline checks for data boundaries. Never load user credentials or call a model."""

import base64
import http.client
import io
import json
import os
import sys
import threading
import unittest
import wave
from contextlib import closing
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import MagicMock, patch

import guji_island
from service import providers

ROOT = Path(__file__).resolve().parents[1]
SENTINEL = "private-test-value"
REPLY = '@@reply {"en":"Hello!","cn":"你好！"}\n@@world\n[]'


class FakeAPI(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.calls.append((self.path, self.headers.get("Authorization"), body))
        self.send_response(self.server.code)
        self.send_header("Location", "/unexpected")
        self.end_headers()
        if self.server.code != 200:
            self.wfile.write(SENTINEL.encode())
            return
        choice = {"message": {"content": REPLY}, "finish_reason": self.server.reason}
        self.wfile.write(json.dumps({"choices": [choice]}).encode())


class PrivacyTests(unittest.TestCase):
    def server(self, handler):
        server = HTTPServer(("127.0.0.1", 0), handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.shutdown)
        return server

    def setUp(self):
        # Even when a contributor runs tests with a live provider configured.
        env = {k: v for k, v in os.environ.items() if not k.startswith("GENESIS_")}
        self.enterContext(patch.dict(os.environ, env, clear=True))
        self.enterContext(patch.object(providers, "PROVIDER", "off"))
        self.enterContext(patch.object(providers, "ALLOW_AUDIO", False))
        self.api = self.server(FakeAPI)
        self.api.calls = []
        self.api.code = 200
        self.api.reason = "stop"
        os.environ.update(
            GENESIS_API_URL=f"http://127.0.0.1:{self.api.server_port}/v1/chat/completions",
            GENESIS_API_KEY=SENTINEL,
            GENESIS_MODEL="test-model",
        )
        self.app = self.server(guji_island.Handler)
        self.enterContext(patch.object(guji_island, "PORT", self.app.server_port))
        self.origin = f"http://127.0.0.1:{guji_island.PORT}"

    def request(
        self, path="/imagine", *, origin=None, audio=b"", text="Bring the mist.", instance=None
    ):
        with closing(
            http.client.HTTPConnection("127.0.0.1", guji_island.PORT, timeout=5)
        ) as conn:
            if path in ("/imagine","/law"):
                payload = {
                    "world": {},
                    "text": text,
                    "audio": base64.b64encode(audio).decode(),
                }
                if path == "/law":
                    payload = text
                headers = {
                    "X-Genesis": "world-v1",
                    "Content-Type": "application/json",
                    "Origin": origin or self.origin,
                }
                if instance is not None:
                    headers["X-Guji-Instance"] = instance
                conn.request("POST", path, json.dumps(payload), headers)
            else:
                conn.request("GET", path)
            response = conn.getresponse()
            data = response.read().decode()
            self.assertNotIn(SENTINEL, data)
            if response.status != 200:
                return response.status
            return json.loads(data.splitlines()[-1])

    def test_off_and_cross_origin_never_contact_provider(self):
        self.assertIn("error", self.request())
        providers.PROVIDER = "chat"
        self.assertEqual(self.request(origin="https://example.invalid"), 403)
        self.assertEqual(self.request("/service/providers/chat.py"), 404)
        self.assertEqual(self.request("/.env"), 404)
        self.assertNotIn("test-model", str(self.request("/status")))
        self.assertEqual(self.api.calls, [])

    def test_replacement_process_refuses_previous_page_before_dispatch(self):
        providers.PROVIDER = "chat"
        instance = self.request("/status").get("creationInstance")
        self.assertIsInstance(instance, str)
        self.assertEqual(self.request("/status")["creationInstance"], instance)
        self.assertEqual(self.request(instance="previous"), 409)
        self.assertEqual(self.api.calls, [])
        self.assertTrue(self.request(instance=instance)["done"])
        self.assertEqual(len(self.api.calls), 1)
        self.assertNotIn(instance, str(self.api.calls))
        self.assertTrue(self.request()["done"])  # Existing clients

    def test_rule_has_its_own_text_only_scope(self):
        providers.PROVIDER = "chat"
        tag = self.request("/status")["creationInstance"]
        options = {"text": "下雨了，星灯就亮。", "now": "18:00", "conditions": ["下雨"],
                   "effects": ["点亮星灯"], "rules": []}
        req = {"rule": json.dumps(options)}
        self.assertEqual(self.request("/law", text=req), 409)
        self.assertEqual(self.request("/law", text=req, instance=tag, origin="https://other.invalid"), 403)
        for invalid in (dict(req, audio="extra"), {"rule": "bad"}, {"rule": json.dumps(dict(options, archive=[]))}):
            self.assertEqual(self.request("/law", text=invalid, instance=tag), 400)
        self.assertFalse(self.api.calls)
        self.assertTrue(self.request("/law", text=req, instance=tag)["done"])
        self.assertEqual(len(self.api.calls), 1)
        body = self.api.calls[0][2]
        self.assertIn("one JSON proposal", body["messages"][0]["content"])
        self.assertEqual(json.loads(body["messages"][1]["content"]), options)
        self.assertNotIn("audio_wav", str(body))

    def test_voice_requires_separate_opt_in(self):
        providers.PROVIDER = "chat"
        pcm = bytes(3200)
        self.assertIn("error", self.request(audio=pcm, text=""))
        self.assertFalse(self.api.calls)
        providers.ALLOW_AUDIO = True
        self.assertTrue(self.request(audio=pcm, text="")["done"])
        path, auth, body = self.api.calls[0]
        self.assertEqual(path, "/v1/chat/completions")
        self.assertEqual(auth, "Bearer " + SENTINEL)
        self.assertNotIn(SENTINEL, str(body))
        clip = body["messages"][1]["content"][1]["input_audio"]
        with wave.open(io.BytesIO(base64.b64decode(clip["data"]))) as wav:
            self.assertEqual(wav.getframerate(), 16000)
            self.assertEqual(wav.readframes(1600), pcm)

    def test_private_errors_redirects_and_incomplete_replies(self):
        providers.PROVIDER = "chat"
        for code in (307, 401, 429, 500):
            self.api.code = code
            self.assertIn("error", self.request())
        self.assertEqual(len(self.api.calls), 4)
        self.api.code = 200
        self.api.reason = "length"
        self.assertIn("error", self.request())
        self.api.reason = "stop"
        self.assertEqual(self.request()["final"], REPLY)
        self.assertEqual(self.api.calls[-1][2]["model"], "test-model")

    def test_codex_cannot_switch_models_or_request_tools(self):
        from service.providers import codex

        providers.PROVIDER = "codex"
        proc = MagicMock()
        with (
            patch.object(codex, "launch", return_value=proc),
            patch.object(codex, "MODEL", "test-model"),
        ):
            for extra in (
                {"method": "model/rerouted"},
                {"id": 9, "method": "item/commandExecution/requestApproval"},
                {
                    "id": 4,
                    "result": {
                        "model": "different",
                        "modelProvider": "openai",
                        "sandbox": {"type": "readOnly"},
                    },
                },
            ):
                messages = [
                    {"id": 1, "result": {}},
                    {"id": 2, "result": {"account": {"type": "chatgpt"}}},
                    {"id": 3, "result": {"data": [{"model": "test-model"}]}},
                    extra,
                ]
                proc.stdout = [json.dumps(m).encode() for m in messages]
                self.assertIn("error", self.request())
                self.assertFalse(
                    any(
                        b"turn/start" in c.args[0]
                        for c in proc.stdin.write.call_args_list
                    )
                )
        self.assertFalse(self.api.calls)

    def test_unsafe_destinations_and_shell_strings_are_rejected(self):
        providers.PROVIDER = "chat"
        for url in (
            "http://example.invalid/v1",
            "https://example.invalid/v1?key=secret",
            "https://user@example.invalid/chat",
            "file:///tmp/example",
        ):
            os.environ["GENESIS_API_URL"] = url
            with self.assertRaises(ValueError):
                providers.validate()
        providers.PROVIDER = "agent"
        os.environ["GENESIS_AGENT"] = "python3 examples/agent.py"
        with self.assertRaises(providers.ProviderError):
            providers.validate()

    def test_agent_does_not_inherit_api_key_or_receive_it_in_packet(self):
        providers.PROVIDER = "agent"
        script = (
            "import os,sys,json; data=json.load(sys.stdin.buffer); "
            "assert 'GENESIS_API_KEY' not in os.environ; "
            f"assert {SENTINEL!r} not in str(data); "
            f"sys.stdout.buffer.write({REPLY!r}.encode())"
        )
        os.environ["GENESIS_AGENT"] = json.dumps([sys.executable, "-c", script])
        self.assertEqual(self.request()["final"], REPLY)
        os.environ["GENESIS_AGENT"] = json.dumps(
            [sys.executable, str(ROOT / "examples/agent.py")]
        )
        self.assertIn('"weather": "fog"', self.request()["final"])
        self.assertFalse(self.api.calls)


if __name__ == "__main__":
    unittest.main()
