import unittest
from pathlib import Path

from scripts.check_pr import check


class DescriptionTests(unittest.TestCase):
    docs = "级别：L0\n预览：无，仅文档\n验证：检查链接"
    scene = "级别：L2\r\n预览：动态\r\n范围：仅天气变化\r\n验证：已检查融雪"
    release = "级别: L3\n预览: 无，发布配置\n范围: 仅官方站\n回退: 还原配置\n验证: 模拟拒绝"

    def test_docs_and_template(self):
        self.assertFalse(check(self.docs, ["README.md"]))
        template = Path(".github/pull_request_template.md").read_text()
        self.assertTrue(check(template, []))
        self.assertTrue(check(self.docs + "\n级别：L3", []))

    def test_previews(self):
        for media in ("https://github.com/user-attachments/assets/abc-123",
                      "![前后](https://example.org/frames.png)",
                      '<img src="https://example.org/render">', "https://example.org/scene.webm"):
            self.assertFalse(check(self.scene + "\n" + media, ["src/art/stage.ts"]))
        for invalid in ("", "<!-- https://example.org/a.png -->", "https://example.org/",
                        "```\nhttps://example.org/demo.gif\n```"):
            self.assertTrue(check(self.scene + "\n" + invalid, ["src/art/stage.ts"]))

    def test_visual_paths_and_nonvisual_refactor(self):
        self.assertTrue(check(self.docs, ["src/ui/photo.css"]))
        self.assertTrue(check(self.docs.replace("L0", "L1"), ["src/ui/photo.css"]))
        self.assertFalse(check("级别：L1\n预览：静态\nhttps://example.org/test.png\n验证：真机",
                               ["src/ui/photo.css"]))
        self.assertFalse(check("级别：L1\n预览：无，提取类型\n验证：构建通过", ["src/ui/Chat.tsx"]))
        self.assertTrue(check("级别：L1\n预览：无\n验证：构建通过", []))
        self.assertTrue(check("级别：L1\n预览：静态\n验证：点击", ["src/engine/game.ts"]))

    def test_sensitive_and_level_specific_evidence(self):
        for path in ("src/engine/backup.ts", ".github/workflows/deploy.yml", "deploy/speech.mjs"):
            self.assertTrue(check(self.docs, [path]))
            self.assertFalse(check(self.release, [path]))
        for field in ("范围", "回退", "验证"):
            self.assertTrue(check(self.release.replace(field, "缺少"), []))

    def test_protocol_documentation(self):
        docs = ["README.md", "docs/world-service.md"]
        for path in ("src/contracts/world.ts", "src/contracts/resident.ts",
                     "src/engine/living/programs.ts", "src/engine/proposal.ts"):
            self.assertFalse(check(self.release, [path, *docs]))
            for partial in ([], docs[:1], docs[1:]):
                self.assertTrue(check(self.release, [path, *partial]))
            for note in ("无变化", "无变化，具体原因", "无变化，TODO", "已更新"):
                self.assertTrue(check(self.release + "\n协议同步：" + note, [path]))
            reason = "协议同步：无变化，只调整函数顺序"
            self.assertFalse(check(self.release + "\n" + reason, [path]))
            self.assertTrue(check(self.release + "\n<!-- " + reason + " -->", [path]))
        self.assertFalse(check(self.docs, ["docs/world-service.md"]))
        self.assertFalse(check(self.docs, ["src/engine/maintenance.ts"]))

    def test_dependency_bot_only(self):
        self.assertFalse(check("", ["pnpm-lock.yaml"], "dependabot[bot]"))
        self.assertTrue(check("", ["src/engine/game.ts"], "dependabot[bot]"))
        self.assertTrue(check("", ["package.json"], "contributor"))
