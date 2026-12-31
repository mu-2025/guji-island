"""Optional loopback bridge. Only an operator-configured adapter can receive PCM."""

import http.client
import json
import os
import re

ROOT = "/api/asr/v1"
SLOT = re.compile(r"[0-9a-f-]{36}")


def handle(handler):
    port = os.environ.get("GENESIS_ASR_PORT", "")
    listing = handler.command == "GET"
    if not port:
        if listing:
            return handler.reply({"providers": []})
        return handler.send_error(404)
    if not re.fullmatch(r"[1-9][0-9]{0,4}", port) or not 1024 <= int(port) <= 65535:
        return handler.send_error(503)
    if handler.headers["Host"].endswith(":" + port):
        return handler.send_error(503)
    headers = {}
    data = None
    if not listing:
        if not re.fullmatch(ROOT + r"/[a-z][a-z0-9-]{0,31}", handler.path):
            return handler.send_error(404)
        slot = handler.headers.get("X-Island-Dictation", "")
        if slot != "check" and not SLOT.fullmatch(slot):
            return handler.send_error(403)
        n = handler.headers.get("Content-Length", "0")
        if not re.fullmatch(r"[0-9]{1,6}", n) or "Transfer-Encoding" in handler.headers:
            return handler.send_error(400)
        size = int(n)
        headers["X-Island-Dictation"] = slot
        if slot == "check":
            if size:
                return handler.send_error(400)
        else:
            if size % 2 or not 6400 <= size <= 960000:
                return handler.send_error(413)
            if handler.headers["Content-Type"] != "application/octet-stream":
                return handler.send_error(415)
            headers["Content-Type"] = "application/octet-stream"
            data = handler.rfile.read(size)
            if len(data) != size:
                return handler.send_error(400)
    conn = http.client.HTTPConnection("127.0.0.1", int(port), timeout=13 if data else 1.5)
    try:
        conn.request(handler.command, handler.path, data, headers)
        response = conn.getresponse()
        if response.status == 204 and headers.get("X-Island-Dictation") == "check":
            ticket = response.getheader("X-Speech-Slot", "")
            if not SLOT.fullmatch(ticket):
                return handler.send_error(502)
            handler.send_response(204)
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("X-Speech-Slot", ticket)
            return handler.end_headers()
        if response.status != 200:
            return handler.send_error(response.status if response.status in (422, 429) else 502)
        result = json.loads(response.read(16384))
        if listing:
            return handler.reply({"providers": [
                {"id": p["id"], "name": p["name"]} for p in result["providers"]
            ]})
        return handler.reply({"text": result["text"]})
    except (OSError, ValueError, TypeError, KeyError, http.client.HTTPException):
        return handler.send_error(502)
    finally:
        conn.close()
