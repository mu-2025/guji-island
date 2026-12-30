import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

from service import web_codex


PRIMARY = "https://guji-island.online"
LEGACY = "https://island.musama.tech"


class PairTest(unittest.TestCase):
    def setUp(self):
        self.server = web_codex.Companion("test-model", 0)
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.run_provider = self.enterContext(patch.object(web_codex.providers, "run"))

    def request(self, path, key, data, origin, method="POST"):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        headers = {"Content-Type": "application/json", "Authorization": "Bearer " + key}
        if origin is not None:
            headers["Origin"] = origin
        try:
            conn.request(method, path, json.dumps(data), headers)
            res = conn.getresponse()
            allowed = origin in (PRIMARY, LEGACY)
            self.assertEqual(res.getheader("Access-Control-Allow-Origin"), origin if allowed else None)
            self.assertEqual(res.getheader("Access-Control-Allow-Private-Network"), "true" if allowed else None)
            self.assertEqual(res.getheader("Vary"), "Origin")
            return res.status, json.loads(res.read())
        finally:
            conn.close()

    def test_only_exact_https_origins(self):
        for origin in (None, "null", "http://guji-island.online", "https://www.guji-island.online",
                       PRIMARY + ".example.invalid", LEGACY + ":8443", "https://example.invalid"):
            with self.subTest(origin=origin):
                for method in ("OPTIONS", "POST"):
                    self.assertEqual(self.request("/pair", self.server.code, {}, origin, method)[0], 403)
        self.run_provider.assert_not_called()

    @patch("service.providers.codex.generate")
    def test_study_uses_fixed_instructions_and_paired_origin(self, generate):
        _, paired = self.request("/pair", self.server.code, {}, PRIMARY)
        key = paired["session"]
        task = {"mode": "translate", "input": "下雨"}
        self.assertEqual(self.request("/study", key, task, LEGACY)[0], 403)
        self.assertEqual(self.request("/study", "wrong", task, PRIMARY)[0], 403)
        for bad in (dict(task, mode="other"), dict(task, mode=[]), dict(task, audio="x"),
                    dict(task, system="override"), dict(task, input="")):
            self.assertEqual(self.request("/study", key, bad, PRIMARY)[0], 400)
        self.assertEqual(self.request("/study", key, dict(task, input="a"*32001), PRIMARY)[0], 413)
        generate.assert_not_called()
        generate.return_value = [{"done": True, "final": "result"}]
        for mode in ("ideas", "translate", "coach"):
            result = self.request("/study", key, dict(task, mode=mode), PRIMARY)
            self.assertEqual(result, (200, {"output": "result"}))
            system, user, audio, _ = generate.call_args.args
            self.assertIn(web_codex.STUDY[mode], system)
            self.assertEqual(user, task["input"])
            self.assertIsNone(audio)
        self.run_provider.assert_not_called()

    def test_primary(self):
        self.assert_text_only_pairing(PRIMARY, LEGACY)

    def test_legacy(self):
        self.assert_text_only_pairing(LEGACY, PRIMARY)

    def assert_text_only_pairing(self, origin, other):
        code = self.server.code
        for path in ("/pair", "/create", "/study"):
            self.assertEqual(self.request(path, "", {}, origin, "OPTIONS")[0], 200)
        self.assertEqual(self.request("/pair", "wrong", {}, origin)[0], 403)
        status, data = self.request("/pair", code, {}, origin)
        self.assertEqual(status, 200)
        self.assertEqual(data["model"], "test-model")
        for site in (origin, other):
            self.assertEqual(self.request("/pair", code, {}, site)[0], 403)
        session = data["session"]
        task = {"text": "Hello", "scene": "{}"}
        self.assertEqual(self.request("/create", session, task, other)[0], 403)
        self.assertEqual(self.request("/create", code, task, origin)[0], 403)
        self.assertEqual(self.request("/create", session, dict(task, audio="x"), origin)[0], 400)
        self.run_provider.assert_not_called()
        self.run_provider.return_value = [{"done": True, "final": "reply"}]
        self.assertEqual(self.request("/create", session, task, origin), (200, {"output": "reply"}))
        self.assertIsNone(self.run_provider.call_args.args[1])
