"""On-device neural narrator. Only local ONNX and locally packaged voice vectors."""

import io
import re
import wave
from functools import lru_cache
from pathlib import Path

folder = Path(__file__).resolve().parents[1] / "speech_out"
available = (folder / "model.onnx").is_file() and (folder / "voices.npz").is_file()


@lru_cache(maxsize=1)
def setup():
    import onnxruntime as rt

    rt.disable_telemetry_events()
    from kokoro_onnx import Kokoro

    options = rt.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = rt.InferenceSession(
        str(folder / "model.onnx"), options, providers=["CPUExecutionProvider"]
    )
    return Kokoro.from_session(session, str(folder / "voices.npz"))


def render(text, voice, slow):
    import numpy as np

    k = setup()
    spoken = re.sub(r"\bGuji\b", "Goo-gee", text, flags=re.I)
    if spoken[-1] not in ".!?,":
        spoken += "."
    samples, rate = k.create(
        spoken,
        voice="af_bella" if voice == "warm" else "af_heart",
        speed=0.71 if slow else 0.96,
        lang="en-us",
        trim=False,
    )
    if (
        len(samples) < 300
        or not np.all(np.isfinite(samples))
        or np.max(np.abs(samples)) < 0.005
    ):
        raise ValueError("audio")
    out = io.BytesIO()
    with wave.open(out, "wb") as f:
        f.setparams((1, 2, rate, 0, "NONE", "NONE"))
        f.writeframes(
            (np.clip(samples, -1, 1) * 31000).astype("<i2").tobytes() + bytes(3600)
        )
    return out.getvalue()
