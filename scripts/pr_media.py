"""Attach reviewed, synthetic PR evidence using the authenticated GitHub CLI."""
import argparse
import hashlib
import json
import platform
import re
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path

REPO = "mu-2025/guji-island"
VERSION = "2.108.0"
# Official cli/cli release archive SHA-256. Never execute an unchecked download.
DIGESTS = {
    "macOS_arm64": "1d64e18a3b08c9c22109179b4c7e71efee59851afdcf36a67f0dbedbb77dc509",
    "macOS_amd64": "6cbee34b495083414c5d24539741b1cd0628ac96f8ee1007ca205f1a4a3f50c4",
    "linux_arm64": "46bb1b078dc84ce817b6a14dc1eeb3e1d7c7e6c16f61a84b73ed8a2f4466df02",
    "linux_amd64": "09e70fd99387e52be0194131aafbac111d3404970ccc0a936f77654bba5f691e",
    "windows_arm64": "b5c83ab9c836e89ebbe779902495565903b9eddf98688c7bf4af8898693c087e",
    "windows_amd64": "fbf16c540c4c167fd0b55da15e52cd62ee47a36bdb54e3092583699eff301ef7",
}
ASSET = re.compile(r"https://github\.com/user-attachments/assets/[\w-]+")
BEGIN = "<!-- guji-preview -->"
END = "<!-- /guji-preview -->"


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def cli(tmp):
    if "--attach" in output("gh", "pr", "edit", "--help"):
        return "gh"
    system = {"Darwin": "macOS", "Linux": "linux", "Windows": "windows"}.get(platform.system())
    arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(platform.machine().lower(), platform.machine().lower())
    target = f"{system}_{arch}"
    if target not in DIGESTS:
        raise SystemExit("此平台需要支持 --attach 的 GitHub CLI。")
    name = f"gh_{VERSION}_{target}"
    archive = tmp / (name + (".tar.gz" if system == "linux" else ".zip"))
    subprocess.run(["gh", "release", "download", "v" + VERSION, "-R", "cli/cli",
                    "--pattern", archive.name, "--dir", str(tmp)], check=True)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGESTS[target]:
        raise SystemExit("GitHub CLI 校验失败，停止上传。")
    binary = tmp / ("gh.exe" if system == "windows" else "gh")
    if system == "linux":
        with tarfile.open(archive) as bundle:
            binary.write_bytes(bundle.extractfile(name + "/bin/gh").read())
    else:
        with zipfile.ZipFile(archive) as bundle:
            member, = [p for p in bundle.namelist() if p.split("/")[-1] == binary.name]
            binary.write_bytes(bundle.read(member))
    binary.chmod(0o700)
    return str(binary)


def prepare(body, files):
    # Replace only our own block. Keep the author's other evidence and text.
    if body.count(BEGIN) != body.count(END) or body.count(BEGIN) > 1 or body.find(BEGIN) > body.find(END):
        raise SystemExit("自动预览区标记不完整或重复。")
    body = re.sub(r"\n" + re.escape(BEGIN) + ".*?" + re.escape(END), "", body, flags=re.S)
    match = re.search(r"^预览[ \t]*[:：][ \t]*(静态|动态)[ \t]*$", body, re.M)
    if not match:
        raise SystemExit("请先在 PR 正文中填写「预览：静态」或「预览：动态」。")
    block = [BEGIN]
    for file in files:
        if not re.fullmatch(r"[\w.-]+\.(png|jpe?g|webp|gif|mp4|webm)", file.name, re.I):
            raise SystemExit("使用简短的图片或视频文件名，只包含字母、数字、中文、点、下划线或短横线。")
        block.append(f"![{file.stem}](./{file.name})")
    block.append(END)
    return body[:match.end()] + "\n" + "\n\n".join(block) + body[match.end():]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pr", type=int)
    parser.add_argument("files", type=Path, nargs="+")
    args = parser.parse_args()
    if len(set(f.name for f in args.files)) != len(args.files):
        parser.error("文件名不能重复。")
    for file in args.files:
        if not file.resolve().is_relative_to(Path.cwd() / "checks") or not file.is_file() or file.is_symlink():
            parser.error("只允许 checks/ 下明确列出的普通文件。")
        if file.suffix.lower() in {".mp4", ".webm"}:
            if not shutil.which("ffprobe"):
                parser.error("需要 ffprobe 确认视频不包含音轨。")
            streams = output("ffprobe", "-v", "error", "-show_entries", "stream=codec_type",
                             "-of", "csv=p=0", str(file.resolve()))
            if streams != "video":
                parser.error("只接受单个视频流的无声录屏，请移除音轨和其他流。")
    target = [str(args.pr), "-R", REPO]
    pr = json.loads(output("gh", "pr", "view", *target, "--json", "state,body,headRefOid,author"))
    if pr["state"] != "OPEN" or pr["headRefOid"] != output("git", "rev-parse", "HEAD"):
        parser.error("目标必须是当前提交对应的开放 PR，请先核对分支并推送。")
    if pr["author"]["login"] != output("gh", "api", "user", "--jq", ".login"):
        parser.error("只更新当前账号创建的 PR。")
    body = prepare(pr["body"].replace("\r\n", "\n"), args.files)
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        gh = cli(tmp)
        command = [gh, "pr", "edit", *target, "--body-file", str(tmp / "pr.md")]
        (tmp / "pr.md").write_text(body, encoding="utf-8")
        for file in args.files:
            shutil.copyfile(file, tmp / file.name)
            command.extend(["--attach", str(tmp / file.name)])
        current = json.loads(output("gh", "pr", "view", *target, "--json", "body,headRefOid"))
        if any(current[k] != pr[k] for k in current):
            parser.error("上传前正文或提交已变化，请重新核对。")
        subprocess.run(command, check=True)
    saved = json.loads(output("gh", "pr", "view", *target, "--json", "body"))["body"]
    block = saved.partition(BEGIN)[2].partition(END)[0]
    if len(ASSET.findall(block)) != len(args.files) or "](./" in block:
        raise SystemExit("远端附件数量或链接异常，请保留草稿并检查正文。")
    print(f"已核对 PR #{args.pr} 的 {len(args.files)} 个 GitHub 附件链接。")


if __name__ == "__main__":
    main()
