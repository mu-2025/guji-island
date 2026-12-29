import io
import sys
import unittest
import wave
from unittest.mock import MagicMock, patch

from service import narrator, neural


class NarratorTests(unittest.TestCase):
    def test_system_voice_keeps_native_rate(self):
        def say(args, **kwargs):
            with wave.open(args[args.index("-o") + 1], "wb") as output:
                output.setparams((1, 2, 22050, 0, "NONE", "NONE"))
                output.writeframes(b"\x01\x00" * 1000)

        with patch.object(neural, "available", False), patch.object(
            narrator.subprocess, "run", say
        ):
            audio = narrator.render.__wrapped__("Hello.", "light", False)
        with wave.open(io.BytesIO(audio)) as result:
            self.assertEqual(result.getframerate(), 22050)
            self.assertEqual(result.getnframes(), 1000)

    def test_neural_voice_keeps_native_rate(self):
        samples = [0.1] * 1000
        numpy = MagicMock()
        numpy.max.return_value = 0.1
        (numpy.clip() * 31000).astype().tobytes.return_value = bytes(2000)
        with patch.dict(sys.modules, numpy=numpy), patch.object(neural, "setup") as setup:
            setup.return_value.create.return_value = (samples, 24000)
            audio = neural.render("Hello.", "light", False)
        with wave.open(io.BytesIO(audio)) as result:
            self.assertEqual(result.getframerate(), 24000)
