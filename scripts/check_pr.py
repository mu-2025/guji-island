"""Validate PR metadata locally before creation or review."""
import argparse

import json
import re
import subprocess
import sys
from pathlib import Path

if __package__:
    from .verify_pr import verify
else:
    from verify_pr import verify

SENSITIVE = {
    ".github/CODEOWNERS", "scripts/check_pr.py", "scripts/verify_pr.py", "wrangler.jsonc", "scripts/deploy_lite.py", "scripts/package_build.py",
    "src/engine/storage.ts", "src/engine/backup.ts", "src/bridge/quick.ts",
    "src/bridge/vm.worker.ts", "src/bridge/law.worker.ts",
}
VISUAL = ("src/ui/", "src/art/", "src/collection/images/", "src/collection/models/",
          "src/cinema/", "src/main.tsx", "src/layout-mode.ts")
# Signal likely contract changes without forcing edits for internal-only refactors.
PROTOCOL_FILES = {
    "src/engine/proposal.ts", "src/engine/types.ts", "src/engine/changes.ts",
    "src/engine/rules.ts", "src/engine/living/blueprint.ts", "src/engine/living/semantics.ts",
    "src/engine/living/programs.ts", "src/engine/living/perception.ts",
    "src/engine/living/brain.ts", "src/engine/living/settlement.ts",
    "src/bridge/protocol.ts", "src/bridge/creation.ts", "src/bridge/browserAI.ts",
}
MEDIA = re.compile(
    r"https://github\.com/user-attachments/(?:assets|files)/[\w.-]+"
    r"|!\[[^\]\n]*\]\(https://[^\s)]+\)"
    r"""|<(?:img|video)\b[^>]*\bsrc=["']https://[^"'\s>]+["']"""
    r"|https://[^\s<>]+\.(?:png|jpe?g|webp|gif|avif|mov|mp4|webm)(?=[?#\s)>]|$)",
    re.I,
)


def check(body, paths, author="", *, pending_media=False):
    if author == "dependabot[bot]" and paths and all(
        p in {"package.json", "pnpm-lock.yaml"} or p.startswith(".github/workflows/") for p in paths
    ):
        return []

    body = re.sub(r"<!--.*?-->|^```.*?^```[ \t]*$", "", body, flags=re.S | re.M)
    fields = {}
    errors = []
    for line in body.splitlines():
        match = re.fullmatch(r"(级别|预览|验证|范围|回退|协议同步)\s*[:：]\s*(.*)", line.strip())
        if match:
            key, value = match.groups()
            if key in fields:
                errors.append(f"请只保留一个「{key}」字段。")
            fields[key] = value

    level = fields.get("级别")
    visual = any(p.startswith(VISUAL) or p.endswith((".css", ".tsx")) for p in paths)
    sensitive = any(p in SENSITIVE or p.startswith((".github/workflows/", "deploy/")) for p in paths)
    if level not in {"L0", "L1", "L2", "L3"}:
        errors.append("填写级别：L0、L1、L2 或 L3，保留一个编号。")
    elif sensitive and level != "L3":
        errors.append("涉及存储、隔离或发布关键路径，请按 L3 补充专项验证和回退。")
    elif level == "L0" and (visual or fields.get("预览") in {"静态", "动态"}):
        errors.append("涉及画面或交互路径，按 L1 或更高等级核对。")

    preview = fields.get("预览", "")
    if preview in {"静态", "动态"}:
        if not pending_media and not MEDIA.search(body):
            errors.append("请在正文插入实测截图、动图、短片或连续关键帧。")
    elif any(p.endswith((".css", ".svg", ".webp", ".png", ".jpg", ".mp4"))
             and p.startswith(("src/", "public/")) for p in paths):
        errors.append("样式或游戏画面素材改动需要实机预览，即使目标是保持外观不变。")
    elif not re.fullmatch(r"无[，,、：: ]+.*\w.*", preview):
        errors.append("填写预览：静态、动态，或「预览：无，具体原因」。")

    protocol = any(p.startswith("src/contracts/") or p in PROTOCOL_FILES for p in paths)
    if protocol and not {"README.md", "docs/world-service.md"}.issubset(paths):
        note = re.fullmatch(r"无变化[，,、：: ]+(.+)", fields.get("协议同步", ""))
        if not note or not re.search(r"\w", note[1]) or note[1].strip() in {"具体原因", "待补", "TODO", "无"}:
            errors.append("协议变更请同步 README.md 和 docs/world-service.md。若无变化，请填写「协议同步：无变化，具体原因」。")

    required = ["验证"]
    if level in {"L2", "L3"}:
        required.append("范围")
    if level == "L3":
        required.append("回退")
    for name in required:
        if not re.search(r"\w", fields.get(name, "")) or fields[name] in {"无", "待补", "TODO"}:
            errors.append(f"请在「{name}：」同一行填写实际内容。")
    return errors


REPO = "mu-2025/guji-island"


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def main(argv=None):
    parser = argparse.ArgumentParser(description="在本地检查 PR，校验通过后可直接创建。")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--body-file", type=Path)
    source.add_argument("--review", type=int, help="回读指定 PR 并严格复查")
    parser.add_argument("--base", choices=["origin/main", "upstream/main"], default="origin/main")
    parser.add_argument("--create", metavar="TITLE")
    parser.add_argument("--draft", action="store_true")
    parser.add_argument("--fork-owner")
    args = parser.parse_args(argv)
    if args.create is not None and (not args.create.strip() or not args.body_file):
        parser.error("创建 PR 需要标题和 --body-file。")
    if not args.create and (args.draft or args.fork_owner):
        parser.error("--draft 和 --fork-owner 仅用于创建 PR。")
    if args.create and bool(args.fork_owner) != (args.base == "upstream/main"):
        parser.error("Fork 请同时指定 --fork-owner 和 --base upstream/main。")

    head = output("git", "rev-parse", "HEAD")
    if args.body_file:
        body = args.body_file.read_text(encoding="utf-8")
    else:
        pr = json.loads(output("gh", "pr", "view", str(args.review), "-R", REPO,
                               "--json", "headRefOid,body,baseRefName,state"))
        if pr["state"] != "OPEN" or pr["baseRefName"] != "main" or pr["headRefOid"] != head:
            parser.error("请核对 PR 状态、目标分支与本地 HEAD。")
        body = pr["body"] or ""

    changed = subprocess.check_output(
        ["git", "diff", "--name-only", "-z", "--no-renames", args.base + "..." + head, "--"]
    )
    paths = changed.decode("utf-8", "replace").split("\0")[:-1]
    errors = check(body, paths, pending_media=args.draft)
    for error in errors:
        print(error, file=sys.stderr)
    if errors:
        sys.exit("请按 CONTRIBUTING.md 修改正文后重新运行。")
    if args.create or args.review is not None:
        verify(args.base, head)
    if not args.create:
        print("正文检查通过，请核对实际预览。")
        return

    branch = output("git", "symbolic-ref", "--short", "HEAD")
    if branch == "main" or not paths:
        parser.error("请在有改动的开发分支上创建 PR。")
    remote = output("git", "ls-remote", "--exit-code", "origin", "refs/heads/" + branch)
    if remote.split()[0] != head:
        parser.error("请先将当前提交推送到 origin 对应分支。")
    source_branch = f"{args.fork_owner}:{branch}" if args.fork_owner else branch
    command = ["gh", "pr", "create", "-R", REPO, "--base", "main", "--head", source_branch,
               "--title", args.create, "--body-file", "-"]
    if args.draft:
        command.append("--draft")
        print("草稿允许暂缺附件，转待评审前必须用 --review 复查。", flush=True)
    subprocess.run(command, input=body, text=True, check=True)


if __name__ == "__main__":
    main()
