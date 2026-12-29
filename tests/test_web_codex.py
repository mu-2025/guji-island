import json
import threading
import unittest
from http.client import HTTPConnection
from unittest.mock import patch

from service import web_codex


class PairTest(unittest.TestCase):
    def test_text_only(self):
        with web_codex.Companion("test-model", 0) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()

            def request(path, key, data, origin=web_codex.ORIGIN, method="POST"):
                conn = HTTPConnection(*server.server_address, timeout=3)
                conn.request(method, path, json.dumps(data), {
                    "Origin": origin,
                    "Content-Type": "application/json",
                    "Authorization": "Bearer " + key,
                })
                res = conn.getresponse()
                self.assertEqual(res.getheader("Access-Control-Allow-Origin"),
                                 origin if origin == web_codex.ORIGIN else None)
                return res.status, json.loads(res.read())

            try:
                with patch.object(web_codex.providers, "run") as run:
                    code = server.code
                    self.assertEqual(request("/pair", code, {}, "https://example.invalid")[0], 403)
                    self.assertEqual(request("/pair", "", {}, method="OPTIONS")[0], 200)
                    self.assertEqual(request("/pair", "wrong", {})[0], 403)
                    status, data = request("/pair", code, {})
                    self.assertEqual(status, 200)
                    self.assertEqual(data["model"], "test-model")
                    self.assertEqual(request("/pair", code, {})[0], 403)
                    session = data["session"]
                    task = {"text": "Hello", "scene": "{}"}
                    self.assertEqual(request("/create", code, task)[0], 403)
                    self.assertEqual(request("/create", session, dict(task, audio="x"))[0], 400)
                    run.assert_not_called()
                    run.return_value = [{"done": True, "final": "reply"}]
                    self.assertEqual(request("/create", session, task), (200, {"output": "reply"}))
                    self.assertIsNone(run.call_args.args[1])
            finally:
                server.shutdown()
                thread.join()
