"""Exercise the release gate without downloading or deploying anything."""

import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from scripts import deploy_lite as release


def archive(files):
    output = io.BytesIO()
    with ZipFile(output, "w") as bundle:
        for name, data in files.items():
            bundle.writestr(name, data)
    return output.getvalue()


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.sha = "a" * 40
        self.run = dict(id=123, path=".github/workflows/ci.yml", head_sha=self.sha,
                        head_repository={"full_name": release.REPO}, run_number=7,
                        event="push", head_branch="main", status="completed", conclusion="success")
        self.files = {"index.html": b"test", "guji.png": b"", "icon.png": b"",
                      "_headers": b"headers", "assets/test-12345678.wasm": b"wasm"}
        self.bundle()
        self.startPatch("github", side_effect=self.api)
        self.startPatch("subprocess.check_output", side_effect=self.git)
        self.wrangler = self.startPatch("subprocess.run", side_effect=self.check_stage)

    def startPatch(self, name, **kwargs):
        mock = patch("scripts.deploy_lite." + name, **kwargs)
        self.addCleanup(mock.stop)
        return mock.start()

    def bundle(self, checksum=None):
        version = f"guji-island-7-{self.sha[:12]}"
        name = f"{version}-lite.zip"
        data = archive(self.files)
        digest = checksum or hashlib.sha256(data).hexdigest()
        self.data = archive({
            f"{version}/BUILD.txt": f"{version}\n{self.sha}\nhttps://github.com/{release.REPO}/tree/{self.sha}\n",
            f"{version}/SHA256SUMS": f"{digest}  {name}\n",
            f"{version}/{name}": data,
            f"{version}/{version}-local.zip": b"never deploy this",
        })
        self.artifact = dict(id=42, name=f"guji-island-7-{self.sha}", expired=False,
                             digest="sha256:" + hashlib.sha256(self.data).hexdigest())

    def api(self, path):
        return {"runs/123": json.dumps(self.run), "artifacts/42/zip": self.data,
                "runs/123/artifacts": json.dumps({"artifacts": [self.artifact]})}[path]

    def git(self, command):
        self.assertEqual(command[:2], ["git", "show"])
        return {f"{self.sha}:wrangler.jsonc": Path("wrangler.jsonc").read_bytes(),
                f"{self.sha}:deploy/speech.mjs": b"// reviewed worker",
                f"{self.sha}:deploy/_headers": b"headers"}[command[2]]

    def check_stage(self, command, cwd, check):
        self.assertTrue(check)
        self.assertEqual(command[:4], ["npx", "--yes", "wrangler@4", "deploy"])
        self.assertEqual(release.assets(Path(cwd) / "dist-lite"), self.files)
        self.assertEqual({p.name for p in Path(cwd).iterdir()}, {"wrangler.jsonc", "dist-lite", "deploy"})
        self.assertEqual((Path(cwd) / "deploy/speech.mjs").read_bytes(), b"// reviewed worker")

    def test_actions_staging_never_publishes(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "island"
            with self.assertRaises(ValueError):
                release.prepare(123, folder, "b" * 40)
            self.assertFalse(folder.exists())
            self.wrangler.side_effect = None
            release.prepare(123, folder, self.sha)
            self.wrangler.assert_called_once_with(
                ["git", "merge-base", "--is-ancestor", self.sha, "HEAD"], check=True)
            self.assertEqual(release.assets(folder / "dist-lite"), self.files)
            with self.assertRaises(FileExistsError):
                release.prepare(123, folder, "")

    def test_default_only_preflights(self):
        release.deploy(123)
        self.wrangler.assert_called_once()
        self.assertIn("--dry-run", self.wrangler.call_args.args[0])

    def test_publish_uses_same_directory_after_preflight(self):
        release.deploy(123, self.sha)
        first, second = self.wrangler.call_args_list
        self.assertEqual(first.args[0], second.args[0] + ["--dry-run"])
        self.assertEqual(first.kwargs, second.kwargs)
        self.assertFalse(Path(first.kwargs["cwd"]).exists())

    def test_reject_wrong_source_or_version(self):
        with self.assertRaises(ValueError):
            release.deploy(123, self.sha[:12])
        for field, value in [("event", "pull_request"), ("head_branch", "other"),
                             ("path", "other.yml"), ("conclusion", "failure")]:
            with patch.dict(self.run, {field: value}), self.assertRaises(ValueError):
                release.deploy(123, self.sha)
        self.wrangler.assert_not_called()

    def test_reject_invalid_archives(self):
        for field, value in [("expired", True), ("digest", "bad"), ("name", "different")]:
            with patch.dict(self.artifact, {field: value}), self.assertRaises(ValueError):
                release.deploy(123, self.sha)
        self.bundle(checksum="invalid")
        with self.assertRaises(ValueError):
            release.deploy(123, self.sha)
        for name in ("../outside", "server.py", "_headers"):
            with patch.dict(self.files, {name: b"unexpected"}), self.assertRaises(ValueError):
                self.bundle()
                release.deploy(123, self.sha)
        self.wrangler.assert_not_called()

    def test_failed_preflight_blocks_publish(self):
        self.wrangler.side_effect = release.subprocess.CalledProcessError(1, "dry-run")
        with self.assertRaises(release.subprocess.CalledProcessError):
            release.deploy(123, self.sha)
        self.wrangler.assert_called_once()
        self.assertIn("--dry-run", self.wrangler.call_args.args[0])
