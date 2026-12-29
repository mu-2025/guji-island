"""Offline voice, returning short mono WAVs to the browser. No system playback."""

import re
import subprocess
import threading
import wave
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory

from . import neural

voices = {
    "light": ("Samantha", 159),
    "warm": ("Karen", 158),
    "calm": ("Daniel", 154),
}

gate = threading.BoundedSemaphore(1)


def warmup():
    if neural.available:
        with gate:
            try:
                neural.setup()
            except Exception as ex:
                print("offline voice init:", type(ex).__name__)


def phrase(text):
    if not isinstance(text, str) or not 0 < len(text) <= 1500:
        raise ValueError("length")
    # No speech manager control sequences, markup, user-supplied file names or command options.
    safe = re.sub(r'[^a-zA-Z0-9\u00c0-\u024f\s.,?!:;%\-–—’‘“”\'"/()…]', " ", text)
    safe = " ".join(safe.split())
    if not re.search(r"[A-Za-z0-9]", safe):
        raise ValueError("speech")
    return safe


@lru_cache(maxsize=30)
def render(text, voice, slow):
    if neural.available and voice in ("light", "warm"):
        try:
            return neural.render(text, voice, slow)
        except Exception as e:
            print("voice fallback:", type(e).__name__, flush=True)
    name, rate = voices.get(voice, voices["light"])
    if slow:
        rate = int(rate * 0.77)
    with TemporaryDirectory(prefix="guji-island-read-") as tmp:
        path = Path(tmp) / "line.wav"
        subprocess.run(
            [
                "/usr/bin/say",
                "-v",
                name,
                "-r",
                str(rate),
                "-o",
                str(path),
                "--file-format=WAVE",
                "--data-format=LEI16@22050",
                "-f",
                "-",
            ],
            input=text.encode(),
            timeout=12,
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with wave.open(str(path), "rb") as inp:
            if inp.getnframes() < 300 or inp.getsampwidth() != 2:
                raise ValueError("empty audio")
            data = inp.readframes(inp.getnframes())
            if not any(data):
                raise ValueError("silent audio")
        return path.read_bytes()


def synthesize(d):
    text = phrase(d.get("text", ""))
    with gate:
        return render(text, str(d.get("voice", "light")), d.get("slow") is True)
