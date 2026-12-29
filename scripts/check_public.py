"""Check the Git index, including force-added files. Never print matching content."""

import hashlib
import os
import re
import subprocess
import sys
from pathlib import PurePosixPath


PRIVATE_DIRS = {
    "private", "backups", "game-db", "recordings", "speech", "speech_out",
    "language", ".venv", "node_modules", ".pnpm-store", ".wrangler", ".ssh",
    "dist", "dist-lite", "builds", "__pycache__",
}
PRIVATE_FILES = re.compile(
    r"^(?:agents\.override\.md|\.env.*|\.dev\.vars.*|id_rsa|id_ed25519|"
    r".*\.(?:command|pem|key|p12|log|local|db|sqlite\w*|onnx|safetensors|npz|"
    r"wav|ogg|mp3|m4a|mp4|mov|webm|zip|pyc))$", re.I
)
SENSITIVE = re.compile(
    rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|"
    rb"(?:github_pat_|gh[pousr]_|sk-)[a-zA-Z0-9_-]{24,}|AKIA[A-Z0-9]{16}|"
    rb"(?:/(?:Users|home)/|[A-Za-z]:\\Users\\)[^/\\\s]+[/\\]|"
    rb"""(?i:GENESIS_API_KEY|OPENAI_API_KEY|CLOUDFLARE_API_TOKEN)\s*=\s*["']?[A-Za-z0-9_-]{16,}|"""
    rb'"app"\s*:\s*"guji-(?:genesis|island)"\s*,\s*"version"\s*:\s*1\b'
)


def git(*args):
    return subprocess.check_output(["git", *args])


def check():
    entries = git("ls-files", "--stage", "-z").split(b"\0")
    flagged = 0
    # Only the reviewed, silent render of the synthetic starter island is public.
    cover_hashes = {
        "src/ui/island.mp4": "c12bef672628064d8109c40b2ba4379ebd747b71875efe0fcdcf00884bc01808",
        "src/ui/island-small.mp4": "b37bf969195a098931bbf81aa1e22115617f412dc29099e6308ecde6474c2297",
    }
    for entry in filter(None, entries):
        info, name = entry.split(b"\t", 1)
        mode, oid, _ = info.split()
        path = PurePosixPath(name.decode("utf-8", "replace"))
        cover_hash = cover_hashes.get(path.as_posix())
        if cover_hash and mode == b"100644":
            if hashlib.sha256(git("cat-file", "blob", oid.decode())).hexdigest() == cover_hash:
                continue
        if (mode not in (b"100644", b"100755")
                or PRIVATE_DIRS.intersection(part.lower() for part in path.parts[:-1])
                or (path.name != ".env.example" and PRIVATE_FILES.fullmatch(path.name))):
            reason = "private path or non-regular file"
        else:
            data = git("cat-file", "blob", oid.decode())
            if not SENSITIVE.search(data):
                continue
            reason = "possible credential, personal path or save"
        flagged += 1
        # Filenames can themselves contain private information.
        if "--paths" in sys.argv and not os.environ.get("CI"):
            print(f"{str(path)!r}: {reason}")
    if flagged:
        sys.exit(f"Public file check failed for {flagged} file(s). "
                 "Run python3 scripts/check_public.py --paths locally.")
    print("Tracked file check passed.")


if __name__ == "__main__":
    check()
