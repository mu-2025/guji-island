import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

from service import web_codex


PRIMARY = "http://127.0.0.1:8787"
OTHER = "https://example.invalid"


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
            allowed = origin == PRIMARY
            self.assertEqual(res.getheader("Access-Control-Allow-Origin"), origin if allowed else None)
            self.assertEqual(res.getheader("Access-Control-Allow-Private-Network"), "true" if allowed else None)
            self.assertEqual(res.getheader("Vary"), "Origin")
            return res.status, json.loads(res.read())
        finally:
            conn.close()

    def test_only_exact_loopback_origin(self):
        for origin in (None, "null", "http://guji-island.online", "https://www.guji-island.online",
                       "https://guji-island.online", "http://127.0.0.1:8788", "http://localhost:8787",
                       PRIMARY + ".example.invalid", PRIMARY + ":8443", OTHER):
            with self.subTest(origin=origin):
                for method in ("OPTIONS", "POST"):
                    self.assertEqual(self.request("/pair", self.server.code, {}, origin, method)[0], 403)
        self.run_provider.assert_not_called()

    def test_cannot_configure_a_remote_or_ambiguous_origin(self):
        for origin in ("https://guji-island.online", OTHER, "null", PRIMARY + "/",
                       "http://127.0.0.1.example.invalid:8787", "http://localhost:80",
                       "http://127.0.0.1:65536", "http://127.0.0.1:08787", "http://localhost:4399"):
            with self.subTest(origin=origin), self.assertRaises(ValueError):
                web_codex.Companion("test-model", origin=origin)
        with web_codex.Companion("test-model", 0, "http://localhost:4718") as server:
            self.assertEqual(server.origin, "http://localhost:4718")

    @patch("service.providers.codex.generate")
    def test_study_uses_fixed_instructions_and_paired_origin(self, generate):
        _, paired = self.request("/pair", self.server.code, {}, PRIMARY)
        key = paired["session"]
        task = {"mode": "translate", "input": "下雨"}
        self.assertEqual(self.request("/study", key, task, OTHER)[0], 403)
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

    def test_paired_rules_use_text_only_and_keep_origin(self):
        _, info = self.request("/pair", self.server.code, {}, PRIMARY)
        token = info["session"]
        data = {"rule": json.dumps({"text":"Lights on after dark", "now":"17:30",
               "conditions":["after dark"], "effects":["turn on the lamp"], "rules":[]})}
        self.assertEqual(self.request("/law",token,data,OTHER)[0],403)
        self.assertEqual(self.request("/law","wrong",data,PRIMARY)[0],403)
        self.assertEqual(self.request("/law",token,dict(data,audio="extra"),PRIMARY)[0],400)
        self.run_provider.assert_not_called()
        self.run_provider.return_value = [{"done":True,"final":"result"}]
        self.assertEqual(self.request("/law",token,data,PRIMARY),(200,{"output":"result"}))
        self.assertTrue(self.run_provider.call_args.kwargs["law"])
        self.assertIsNone(self.run_provider.call_args.args[1])

    def test_other_origin_cannot_use_pairing_code(self):
        for path in ("/pair", "/create", "/study", "/law"):
            for method in ("OPTIONS", "POST"):
                with self.subTest(path=path, method=method):
                    self.assertEqual(self.request(path, self.server.code, {}, OTHER, method)[0], 403)
        self.assertEqual(self.request("/pair", self.server.code, {}, PRIMARY)[0], 200)
        self.run_provider.assert_not_called()

    def test_text_only_pairing(self):
        code = self.server.code
        for path in ("/pair", "/create", "/study", "/law"):
            self.assertEqual(self.request(path, "", {}, PRIMARY, "OPTIONS")[0], 200)
        self.assertEqual(self.request("/pair", "wrong", {}, PRIMARY)[0], 403)
        status, data = self.request("/pair", code, {}, PRIMARY)
        self.assertEqual(status, 200)
        self.assertEqual(data["model"], "test-model")
        for site in (PRIMARY, OTHER):
            self.assertEqual(self.request("/pair", code, {}, site)[0], 403)
        session = data["session"]
        task = {"text": "Hello", "scene": "{}"}
        self.assertEqual(self.request("/create", session, task, OTHER)[0], 403)
        self.assertEqual(self.request("/create", code, task, PRIMARY)[0], 403)
        self.assertEqual(self.request("/create", session, dict(task, audio="x"), PRIMARY)[0], 400)
        self.run_provider.assert_not_called()
        self.run_provider.return_value = [{"done": True, "final": "reply"}]
        self.assertEqual(self.request("/create", session, task, PRIMARY), (200, {"output": "reply"}))
        self.assertIsNone(self.run_provider.call_args.args[1])
