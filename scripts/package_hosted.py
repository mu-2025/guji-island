"""Package the official browser build as static files only; no API source or credentials."""
import hashlib
import os
import re
from pathlib import Path
from package_build import assets, git, package


def main():
    sha = git("rev-parse", "HEAD")
    number = os.environ.get("GITHUB_RUN_NUMBER", "local")
    if not re.fullmatch(r"[0-9a-f]{40}", sha) or not re.fullmatch(r"local|[0-9]+", number):
        raise ValueError("Invalid hosted build identity")
    version = f"guji-web-{number}-{sha[:12]}"
    output = Path("hosted-build") / version
    output.mkdir(parents=True, exist_ok=True)
    files = assets("dist-lite")
    if files.get("_headers") != Path("deploy/_headers").read_bytes():
        raise ValueError("Unexpected hosted response headers")
    checksum = package(output / f"{version}.zip", files)
    (output / "SHA256SUMS").write_text(checksum, encoding="utf-8")
    (output / "BUILD.txt").write_text(f"{version}\n{sha}\nhttps://github.com/mu-2025/guji-island/tree/{sha}\n", encoding="utf-8")
    print(version, sha, sep="\n")


if __name__ == "__main__":
    main()
