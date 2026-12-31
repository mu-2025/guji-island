"""Synthetic microphone and adapter. No service, key or network beyond loopback."""

import http.client
import os
import threading
import unittest
from contextlib import closing
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

import guji_island

ROOT = "/api/asr/v1"
SLOT = "a" * 36


class Adapter(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"providers":[{"id":"demo","name":"Demo","extra":1}]}')

    def do_POST(self):
        data = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.calls.append((self.path, self.headers, data))
        if self.headers["X-Island-Dictation"] == "check":
            self.send_response(204)
            self.send_header("X-Speech-Slot", SLOT)
            self.end_headers()
        else:
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"text":"Rain.","extra":1}')


class DictationTests(unittest.TestCase):
    def server(self, handler):
        server = HTTPServer(("127.0.0.1", 0), handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.shutdown)
        return server

    def test_only_configured_adapter_receives_audio(self):
        self.enterContext(patch.dict(os.environ, GENESIS_ASR_PORT=""))
        app = self.server(guji_island.Handler)
        self.enterContext(patch.object(guji_island, "PORT", app.server_port))
        adapter = self.server(Adapter)
        adapter.calls = []
        origin = f"http://127.0.0.1:{app.server_port}"

        def send(slot=None, body=None, site=origin, path=ROOT + "/demo"):
            with closing(http.client.HTTPConnection("127.0.0.1", app.server_port, timeout=3)) as conn:
                if slot:
                    conn.request("POST", path, body, {
                        "Origin": site, "X-Genesis": "world-v1", "X-Island-Dictation": slot,
                        "Content-Type": "application/octet-stream", "Cookie": "unused",
                    })
                else:
                    conn.request("GET", ROOT)
                response = conn.getresponse()
                return response.status, response.getheader("X-Speech-Slot"), response.read()

        pcm = bytes(6400)
        self.assertEqual(send()[2], b'{"providers": []}')
        self.assertEqual(send(SLOT, pcm)[0], 404)
        os.environ["GENESIS_ASR_PORT"] = str(adapter.server_port)
        self.assertEqual(send()[2], b'{"providers": [{"id": "demo", "name": "Demo"}]}')
        self.assertEqual(send(SLOT, pcm, "https://other.invalid")[0], 403)
        self.assertEqual(send(SLOT, pcm, path=ROOT + "/../demo")[0], 404)
        self.assertEqual(send(SLOT, bytes(6401))[0], 413)
        self.assertEqual(send("check", pcm)[0], 400)
        self.assertFalse(adapter.calls)
        self.assertEqual(send("check"), (204, SLOT, b""))
        self.assertEqual(send(SLOT, pcm), (200, None, b'{"text": "Rain."}'))
        self.assertEqual(len(adapter.calls), 2)
        self.assertEqual(adapter.calls[0][2], b"")
        path, headers, data = adapter.calls[1]
        self.assertEqual(path, ROOT + "/demo")
        self.assertNotIn("Cookie", headers)
        self.assertEqual(data, pcm)
