"""Stage only the pinned public Kokoro files, in chunks below the static host limit."""
import hashlib
import subprocess
from pathlib import Path

BASE = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/"
FILES = {
    "onnx/model_quantized.onnx": "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478",
    "voices/af_heart.bin": "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b",
}


def stage():
    cache = Path("node_modules/.cache/kokoro")
    cache.mkdir(parents=True, exist_ok=True)
    for name, digest in FILES.items():
        path = cache / digest
        if not path.is_file():
            data = subprocess.check_output([
                "curl", "-fsSL", "--retry", "2", "--max-time", "180", BASE + name
            ])
        else:
            data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Unexpected Kokoro file: {name}")
        if not path.is_file():
            path.write_bytes(data)
        size = 20_000_000
        for index, offset in enumerate(range(0, len(data), size)):
            dest = Path("dist-lite/assets") / f"voice{index}-{digest[:8]}.bin"
            dest.write_bytes(data[offset:offset + size])


if __name__ == "__main__":
    stage()
