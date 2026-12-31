"""Preflight a main CI artifact. Only --publish FULL_SHA permits a live deployment."""

import argparse
import hashlib
import io
import json
import re
import subprocess
import tempfile
import time
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from scripts.package_build import ASSET_NAME, assets

REPO = "mu-2025/guji-island"


def github(path):
    return subprocess.check_output(["gh", "api", "--hostname", "github.com", f"repos/{REPO}/actions/{path}"])


def main_run(sha):
    """Wait for the exact main push selected at dispatch, never an earlier success."""
    if not sha or not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("请填写完整的 40 位提交号，或留空使用 main 最新版。")
    path = f"workflows/ci.yml/runs?event=push&branch=main&head_sha={sha}"
    print(f"等待 main 构建 {sha}", flush=True)
    # Allow one minute for GitHub to list a new push, then match the CI job's 20-minute timeout.
    for elapsed in range(0, 20 * 60 + 1, 15):
        if elapsed:
            time.sleep(15)
        runs = json.loads(github(path))["workflow_runs"]
        if not runs:
            if elapsed >= 60:
                raise ValueError("未找到该提交的 main 构建，请核对提交号。")
        elif len(runs) != 1 or runs[0]["head_sha"] != sha:
            raise ValueError("无法唯一确定该提交的 main 构建。")
        elif runs[0]["status"] == "completed":
            if runs[0]["conclusion"] != "success":
                raise ValueError("该提交的 main 构建未通过，已停止发布。")
            return runs[0]["id"]
    raise ValueError("等待 main 构建超时，请在构建成功后重新发起。")


def download(run_id, publish):
    path = f"runs/{run_id}"
    run = json.loads(github(path))
    sha = run["head_sha"]
    if not (
        run["id"] == run_id and run["path"] == ".github/workflows/ci.yml"
        and run["head_repository"]["full_name"] == REPO
        and run["event"] == "push" and run["head_branch"] == "main"
        and run["status"] == "completed" and run["conclusion"] == "success"
        and re.fullmatch("[a-f0-9]{40}", sha)
    ):
        raise ValueError("需要本仓库 main 推送触发且已通过的 ci.yml 构建。")
    if publish is not None and publish != sha:
        raise ValueError("确认的完整提交号与构建不一致。")
    number = run["run_number"]
    name = f"guji-island-{number}-{sha}"
    matches = [item for item in json.loads(github(f"{path}/artifacts"))["artifacts"]
               if item["name"] == name and not item["expired"]]
    if len(matches) != 1:
        raise ValueError("找不到唯一有效的主线产物，请检查构建记录或产物有效期。")
    artifact = matches[0]
    data = github(f"artifacts/{artifact['id']}/zip")
    if artifact["digest"] != "sha256:" + hashlib.sha256(data).hexdigest():
        raise ValueError("GitHub 产物摘要校验失败。")
    version = f"guji-island-{number}-{sha[:12]}"
    with ZipFile(io.BytesIO(data)) as archive:
        build = archive.read(f"{version}/BUILD.txt").decode().splitlines()
        if build != [version, sha, f"https://github.com/{REPO}/tree/{sha}"]:
            raise ValueError("BUILD.txt 与目标构建不一致。")
        filename = f"{version}-lite.zip"
        lite = archive.read(f"{version}/{filename}")
        checksum = hashlib.sha256(lite).hexdigest()
        if f"{checksum}  {filename}" not in archive.read(f"{version}/SHA256SUMS").decode().splitlines():
            raise ValueError("轻量版 ZIP 校验失败。")
    print(f"main {sha} · Actions #{number} · artifact {artifact['id']}\n{filename} SHA256 {checksum}", flush=True)
    return sha, lite


def stage(root, sha, lite):
    def committed(path):
        return subprocess.check_output(["git", "show", f"{sha}:{path}"])

    config = committed("wrangler.jsonc")
    settings = json.loads(config)
    worker = settings.get("main")
    if worker is not None and worker != "deploy/speech.mjs":
        raise ValueError("未知的 Worker 入口。")
    if (settings["name"] != "guji-island" or settings["assets"]["directory"] != "./dist-lite"
            or set(settings) - {"name", "assets", "compatibility_date", "workers_dev", "preview_urls",
                                "main", "ai", "ratelimits", "durable_objects", "migrations"}):
        raise ValueError("目标提交的 Worker 配置与静态发布流程不兼容。")
    (root / "wrangler.jsonc").write_bytes(config)
    if worker:
        (root / "deploy").mkdir()
        (root / worker).write_bytes(committed(worker))
    folder = root / "dist-lite"
    (folder / "assets").mkdir(parents=True)
    with ZipFile(io.BytesIO(lite)) as archive:
        for item in archive.infolist():
            if not ASSET_NAME.fullmatch(item.filename):
                raise ValueError("轻量版含非静态资源。")
            with (folder / item.filename).open("xb") as target:
                target.write(archive.read(item))
    if assets(folder).get("_headers") != committed("deploy/_headers"):
        raise ValueError("轻量版响应头与目标提交不一致。")


def prepare(run_id, directory, expected_sha):
    """Prepare a fresh Actions directory without invoking Wrangler or loading credentials."""
    if run_id is None:
        run_id = main_run(expected_sha)
    sha, lite = download(run_id, expected_sha or None)
    subprocess.run(["git", "merge-base", "--is-ancestor", sha, "HEAD"], check=True)
    directory.mkdir()
    stage(directory, sha, lite)


def deploy(run_id, publish=None):
    sha, lite = download(run_id, publish)
    with tempfile.TemporaryDirectory(prefix="guji-release-") as directory:
        stage(Path(directory), sha, lite)
        command = ["npx", "--yes", "wrangler@4", "deploy", "--config", "wrangler.jsonc"]
        subprocess.run([*command, "--dry-run"], cwd=directory, check=True)
        if publish is None:
            print("预检通过，未发布。")
            return
        subprocess.run(command, cwd=directory, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("run_id", type=int, nargs="?", help="Actions 运行 ID，工作流可按提交号自动查找")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--stage", type=Path, help="仅准备工作流的临时发布目录")
    parser.add_argument("--expect", help="工作流指定的完整提交号")
    mode.add_argument("--publish", metavar="FULL_SHA", help="仅在取得该版本发布确认后填写完整提交号")
    args = parser.parse_args()
    try:
        if args.stage is not None:
            prepare(args.run_id, args.stage, args.expect)
        elif args.expect is not None:
            parser.error("--expect 只能与 --stage 一起使用")
        elif args.run_id is None:
            parser.error("请指定运行 ID")
        else:
            deploy(args.run_id, args.publish)
    except (BadZipFile, KeyError, ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"发布流程中止：{error}\n")
