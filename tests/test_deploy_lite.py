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
        self.github = self.startPatch("github", side_effect=self.api)
        self.sleep = self.startPatch("time.sleep")
        self.query = f"workflows/ci.yml/runs?event=push&branch=main&head_sha={self.sha}"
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

    def test_waits_for_dispatch_commit_and_stages_its_artifact(self):
        results = iter([[], [dict(self.run, status="in_progress", conclusion=None)], [self.run]])

        def waiting_api(path):
            if path == self.query:
                return json.dumps({"workflow_runs": next(results)})
            return self.api(path)

        self.github.side_effect = waiting_api
        self.wrangler.side_effect = None
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "island"
            release.prepare(None, folder, self.sha)
            self.assertEqual(release.assets(folder / "dist-lite"), self.files)
        self.assertEqual(self.sleep.call_count, 2)
        self.wrangler.assert_called_once_with(
            ["git", "merge-base", "--is-ancestor", self.sha, "HEAD"], check=True)

    def test_lookup_never_falls_back_to_another_build(self):
        for sha in [None, "", self.sha[:12], "b" * 39 + "&"]:
            with self.assertRaises(ValueError):
                release.main_run(sha)
        self.github.assert_not_called()
        for runs in [[], [dict(self.run, head_sha="b" * 40)], [self.run, self.run],
                     [dict(self.run, conclusion="failure")], [dict(self.run, status="queued")]]:
            self.github.side_effect = None
            self.github.return_value = json.dumps({"workflow_runs": runs})
            with self.subTest(runs=runs), self.assertRaises(ValueError):
                release.main_run(self.sha)
        self.wrangler.assert_not_called()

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


class ProductionWorkflowTests(unittest.TestCase):
    """Catch accidental changes to the manual release boundary without using credentials."""

    def test_owner_dispatch_only(self):
        workflows = Path(".github/workflows")
        workflow = (workflows / "deploy.yml").read_text()
        preflight, publish = workflow.split("\n  release:\n")
        guard = publish.split("runs-on:", 1)[0]
        self.assertEqual(" ".join(guard.split()), (
            "if: >- github.repository == 'mu-2025/guji-island' && github.ref == 'refs/heads/main' && "
            "github.event_name == 'workflow_dispatch' && github.run_attempt == 1 && !inputs.dry_run && "
            "github.actor_id == github.repository_owner_id && github.triggering_actor == github.repository_owner"
        ))
        self.assertIn("name: cloudflare-production", publish)
        self.assertIn("secrets.CLOUDFLARE_API_TOKEN", publish)
        self.assertIn("inputs.dry_run || github.actor_id != github.repository_owner_id", preflight)
        for path in workflows.glob("*.y*ml"):
            other = preflight if path.name == "deploy.yml" else path.read_text()
            self.assertNotIn("cloudflare-production", other, path.name)
            self.assertNotIn("secrets.CLOUDFLARE_", other, path.name)

    def test_speech_mode_belongs_to_production_not_dispatch(self):
        workflow = Path(".github/workflows/deploy.yml").read_text()
        preflight, publish = workflow.split("\n  release:\n")
        self.assertNotIn("workers_free", workflow)
        self.assertNotIn("GUJI_SPEECH_PLAN", preflight)
        self.assertIn("GUJI_SPEECH_PLAN: ${{ vars.GUJI_SPEECH_PLAN }}", publish)
        script = publish.split("- name: Publish confirmed build", 1)[1].split("run: |", 1)[1]
        self.assertNotIn("${{", script)
        self.assertIn('plan=disabled if [[ "$GUJI_SPEECH_PLAN" == "workers-free" ]]; '
                      'then plan=workers-free; fi', " ".join(script.split()))
        self.assertIn('--var "SPEECH_PLAN:$plan"', script)
