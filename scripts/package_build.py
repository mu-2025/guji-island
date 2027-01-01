"""Package only reviewed runtime paths and build outputs, never a whole workspace."""

import hashlib
import os
import re
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


ASSET_NAME = re.compile(
    r"THIRD-PARTY-NOTICES\.txt|index\.html|(?:guji|icon)\.png|_headers|assets/[\w.-]+-[\w-]{8}\.(?:css|js|wasm|webp)"
    r"|assets/(?:cove|dusk|grove|wind|rain|snow|bolt|thunder|waves|weather|prompts)-[\w-]{8}\.mp3"
    # Legacy static releases can still be staged by commit.
    r"|assets/voice(?:[0-4]-fbae9257|0-d583ccff)\.bin"
    r"|assets/ort-wasm-simd-threaded-[\w-]{8}\.mjs"
    r"|assets/island-[\w-]{8}\.mp4"
)


def assets(folder):
    base = Path(folder)
    if base.is_symlink() or not base.is_dir():
        raise ValueError(f"Missing or unsafe {folder}")
    files = {}
    for path in sorted(base.rglob("*")):
        if path.is_symlink():
            raise ValueError("Symlinks are not permitted in build outputs")
        if path.is_dir():
            continue
        name = path.relative_to(base).as_posix()
        if not ASSET_NAME.fullmatch(name):
            raise ValueError(f"Unexpected file in {folder}")
        files[name] = path.read_bytes()
    if not {"index.html", "guji.png", "icon.png"} <= files.keys():
        raise ValueError(f"Incomplete {folder}")
    for ref in re.findall(rb'(?:src|href)="/(assets/[^"]+)"', files["index.html"]):
        if ref.decode() not in files:
            raise ValueError(f"Broken asset reference in {folder}")
    if not any(name.endswith(".wasm") for name in files):
        raise ValueError(f"No QuickJS module in {folder}")
    return files


def package(target, files):
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        for name, data in sorted(files.items()):
            archive.writestr(name, data)
    with ZipFile(target) as archive:
        if set(archive.namelist()) != files.keys() or archive.testzip() is not None:
            raise ValueError("Invalid build archive")
    return hashlib.sha256(target.read_bytes()).hexdigest() + "  " + target.name + "\n"


def main():
    sha = git("rev-parse", "HEAD")
    number = os.environ.get("GITHUB_RUN_NUMBER", "local")
    if not re.fullmatch(r"local|[0-9]+", number):
        raise ValueError("Invalid build number")
    version = f"guji-island-{number}-{sha[:12]}"
    output = Path("builds") / version
    output.mkdir(parents=True, exist_ok=True)
    source = f"https://github.com/mu-2025/guji-island/tree/{sha}"
    studio = {"dist/" + name: data for name, data in assets("dist").items()}
    # Pick runtime files from the commit, not local launchers or a developer's service directory.
    paths = git("ls-tree", "-r", "--name-only", "HEAD", "--", "service").splitlines()
    for path in ["guji_island.py", "genesis.py", "LICENSE", "THIRD-PARTY-NOTICES.txt",
                 "README.md", "docs/diagrams/01-architecture.png", "docs/diagrams/02-protocols.png",
                 "docs/providers.md", "examples/agent.py", *paths]:
        if path.startswith("service/") and not (
            path.endswith(".py") or path in ("service/director.txt", "service/limits.json", "service/study.json", "service/law.txt")
        ):
            continue
        studio[path] = subprocess.check_output(["git", "show", f"HEAD:{path}"])
    studio["START.txt"] = (
        "咕叽岛 · 本地完整版\n解压后在此目录运行 python3 guji_island.py"
        "（Windows 使用 py -3 guji_island.py），需要 Python 3.11+。\n"
        f"用浏览器打开终端显示的本机地址。\n源码和完整文档 {source}\n"
    ).encode()
    lite = assets("dist-lite")
    if lite.get("_headers") != Path("deploy/_headers").read_bytes():
        raise ValueError("Missing or changed lite headers")
    checksums = package(output / f"{version}-local.zip", studio)
    checksums += package(output / f"{version}-lite.zip", lite)
    (output / "SHA256SUMS").write_text(checksums, encoding="utf-8")
    (output / "BUILD.txt").write_text(f"{version}\n{sha}\n{source}\n", encoding="utf-8")
    print(version, sha, sep="\n")


if __name__ == "__main__":
    main()
