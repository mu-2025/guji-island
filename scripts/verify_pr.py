"""Run the pre-merge suite locally, once per clean commit."""
import os
import subprocess
import sys
from pathlib import Path


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def verify(base, head):
    remote, branch = base.split("/", 1)
    subprocess.run(["git", "fetch", remote, branch], check=True)
    if git("merge-base", base, head) != git("rev-parse", base):
        sys.exit("请先合入最新 main，再重新验证。")

    def clean():
        if git("rev-parse", "HEAD") != head or git("status", "--porcelain"):
            sys.exit("请在已提交且干净的开发分支上验证，检查期间不要切换或修改文件。")

    clean()
    stamp = Path("checks/verified-head")
    if stamp.is_file() and stamp.read_text().strip() == head:
        print("当前提交已通过本地检查。")
        return
    env = dict(os.environ, GENESIS_PROVIDER="off", GENESIS_ALLOW_AUDIO="0")
    commands = [
        [sys.executable, "scripts/check_public.py", "--paths"],
        ["pnpm", "install", "--frozen-lockfile"],
        ["pnpm", "test"], ["pnpm", "check:collection"],
        ["pnpm", "build"], ["pnpm", "build:lite"], ["pnpm", "check:web-gateway"],
        [sys.executable, "scripts/package_build.py"],
        ["pnpm", "build:hosted"], [sys.executable, "scripts/package_hosted.py"],
    ]
    for command in commands:
        subprocess.run(command, env=env, check=True)
    clean()
    stamp.parent.mkdir(exist_ok=True)
    stamp.write_text(head + "\n")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", choices=["origin/main", "upstream/main"], default="origin/main")
    verify(parser.parse_args().base, git("rev-parse", "HEAD"))
