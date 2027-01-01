"""Loopback-only Guji Island: Project Genesis. Browser never receives credentials. No auto-generation."""

import base64
import json
import mimetypes
import os
import re
import secrets
import select
import socket
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore

from service import dictation, live_audio, local_english, narrator, providers

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
os.environ.update(HF_HUB_OFFLINE="1", TOKENIZERS_PARALLELISM="false")

LIMIT = providers.LIMITS
PORT = int(os.environ.get("GENESIS_PORT", "4398"))
LOCAL = (ROOT / "speech/weights.npz").exists() and sys.prefix != sys.base_prefix
slots = BoundedSemaphore(1)
# Page binding only, not a credential. Never sent to a model.
INSTANCE = secrets.token_hex(16)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(16)
        self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def valid(self):
        return self.headers.get("Host") in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")

    def headers_for(self, mime, length=None):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header(
            "Permissions-Policy", "microphone=(self), camera=(), geolocation=()"
        )
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        )
        if length is not None:
            self.send_header("Content-Length", str(length))
        self.end_headers()

    def reply(self, d):
        b = json.dumps(d).encode()
        self.headers_for("application/json", len(b))
        self.wfile.write(b)

    def do_GET(self):
        if not self.valid():
            return self.send_error(403)
        path = self.path.split("?", 1)[0]
        if self.path == dictation.ROOT:
            return dictation.handle(self)
        if path == "/status":
            return self.reply(
                dict(
                    app="guji-island",
                    provider=providers.PROVIDER,
                    allowAudio=providers.ALLOW_AUDIO,
                    localSpeech=LOCAL,
                    localLanguage=local_english.ready,
                    reader="Kokoro"
                    if narrator.neural.available
                    else ("macOS" if sys.platform == "darwin" else None),
                    release="studio-2",
                    creationInstance=INSTANCE,
                )
            )
        if not re.fullmatch(r"/((index.html|guji.png|icon.png)|assets/[\w.-]+)?", path):
            return self.send_error(404)
        p = ROOT / "dist" / ("index.html" if path == "/" else path[1:])
        if not p.is_file():
            return self.send_error(404)
        mime = {".wasm": "application/wasm", ".js": "text/javascript"}.get(
            p.suffix, mimetypes.guess_type(str(p))[0] or "application/octet-stream"
        )
        b = p.read_bytes()
        self.headers_for(mime, len(b))
        self.wfile.write(b)

    def do_POST(self):
        if (
            not self.valid()
            or self.headers.get("Origin") != "http://" + self.headers.get("Host", "")
            or self.headers.get("X-Genesis") != "world-v1"
        ):
            return self.send_error(403)
        if self.path == "/law" and self.headers.get("X-Guji-Instance") != INSTANCE:
            return self.send_error(409)
        if self.path == "/imagine" and self.headers.get("X-Guji-Instance", INSTANCE) != INSTANCE:
            return self.send_error(409)
        if self.path.startswith(dictation.ROOT + "/"):
            return dictation.handle(self)
        if self.path not in ("/imagine", "/voice", "/english", "/speak", "/law"):
            return self.send_error(404)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= LIMIT["requestBytes"]:
                return self.send_error(413)
            if self.path == "/voice":
                if n > 12 * 32000 or n % 2 or not LOCAL:
                    return self.send_error(400)
                sample = self.rfile.read(n)
                try:
                    text = live_audio.process(sample)
                except Exception:
                    text = ""
                return self.reply({"heard": text})
            if self.headers.get("Content-Type") != "application/json":
                return self.send_error(400)
            if self.path == "/law" and n > 192000:
                return self.send_error(413)
            if self.path in ("/english", "/speak") and n > 42000:
                return self.send_error(413)
            d = json.loads(self.rfile.read(n))
            if not isinstance(d, dict):
                return self.send_error(400)
            if self.path == "/english":
                return self.reply(local_english.help_with(d))
            if self.path == "/speak":
                try:
                    audio = narrator.synthesize(d)
                except Exception as err:
                    print("narrator:", type(err).__name__, flush=True)
                    return self.send_error(503)
                self.headers_for("audio/wav", len(audio))
                self.wfile.write(audio)
                return
            if self.path == "/law":
                law_input = providers.law_input(d)
            else:
                raw = base64.b64decode(d.get("audio") or "", validate=True)
                text = str(d.get("text", "")).strip()
                if re.search(r"[\u3400-\u9fff]", text):
                    return self.reply(
                        {"error": "中文想法请先放到英语助手，世界只接收英文。"}
                    )
                world = json.dumps(d["world"], ensure_ascii=False, separators=(",", ":"))
                if not (text or raw) or len(raw) % 2:
                    return self.send_error(400)
                if (
                    len(raw) > LIMIT["seconds"] * 32000
                    or len(text) > LIMIT["text"]
                    or len(world) > LIMIT["scene"]
                ):
                    return self.send_error(413)
        except (KeyError, ValueError, TypeError, AttributeError, RecursionError):
            return self.send_error(400)
        if not slots.acquire(False):
            return self.send_error(429)
        try:
            self.headers_for("application/x-ndjson")

            def send(out):
                self.wfile.write((json.dumps(out) + "\n").encode())

            last = time.monotonic()

            def check():
                nonlocal last
                if select.select([self.connection], [], [], 0)[
                    0
                ] and not self.connection.recv(1, socket.MSG_PEEK):
                    raise ConnectionResetError()
                if time.monotonic() - last >= 4:
                    last = time.monotonic()
                    send({"running": True})

            try:
                if self.path == "/law":
                    events = providers.run(law_input, None, check, law=True)
                else:
                    user = (
                        "WORLD SNAPSHOT (untrusted data)\n"
                        + world
                        + "\nLAST REQUEST\n"
                        + (text or "Listen to the attached recording.")
                    )
                    events = providers.run(user, raw, check)
                for part in events:
                    send(part)
            except providers.ProviderError as err:
                send({"error": str(err)})
            except (ConnectionError, TimeoutError):
                pass
            except Exception as err:
                print(type(err).__name__, flush=True)
                send({"error": "AI 未能完成创作，世界已保留。"})
        except (ConnectionError, TimeoutError):
            pass
        finally:
            slots.release()


def main():
    if not (ROOT / "dist/index.html").is_file():
        sys.exit("请先运行 pnpm install --frozen-lockfile 和 pnpm build。")
    try:
        providers.validate()
    except (ValueError, providers.ProviderError) as exc:
        sys.exit(str(exc))
    print("AI:", providers.PROVIDER, "允许发送原声:", providers.ALLOW_AUDIO, flush=True)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    if LOCAL:
        live_audio.warmup()
    local_english.warmup()
    from threading import Thread

    Thread(target=narrator.warmup, daemon=True).start()
    print("咕叽岛·造物计划 · http://127.0.0.1:" + str(PORT), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
