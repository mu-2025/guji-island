import unittest
from pathlib import Path

from scripts.pr_media import prepare, BEGIN, END


class MediaTests(unittest.TestCase):
    def test_only_managed_block_changes(self):
        body = "说明\n预览：动态\n\n验证：完成\n![保留](https://example.org/manual.png)"
        updated = prepare(body, [Path("初雪.png"), Path("snow.mp4")])
        self.assertIn("![初雪](./初雪.png)", updated)
        self.assertIn("\n\n![snow](./snow.mp4)\n\n", updated)
        self.assertEqual(prepare(updated, [Path("new.gif")]), prepare(body, [Path("new.gif")]))
        self.assertTrue(updated.endswith("验证：完成\n![保留](https://example.org/manual.png)"))

    def test_invalid_input(self):
        for text in ("预览：无，仅文档", "预览：静态\n" + BEGIN, "预览：动态\n" + END):
            with self.assertRaises(SystemExit):
                prepare(text, [Path("scene.png")])
        for file in ("private.txt", "world.zip", "bad](link.png", "raw.wav"):
            with self.assertRaises(SystemExit):
                prepare("预览：静态", [Path(file)])
