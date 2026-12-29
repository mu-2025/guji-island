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


# Exact reviewed exports only. Raw recordings and other audio stay private.
AUDIO = {
    "src/audio/thunder.mp3": "918f7ec02d89a906648ad136c47eed34d9eec5d2ded0af4cb0ee857b24963f8f",
    "src/audio/bolt.mp3": "a0e45a1d3323fb8d6357561e07247a776ef7bf6efa73f5bd9f718257c0b8e36d",
    "src/audio/waves.mp3": "0cc21d02189ee7cb6513f238b7f2778a1c9920727aebcff70393692f797bf85c",
    "src/audio/cove.mp3": "a21e495f8e43f0438921aac9b6799feb840189d5f0f6617a635b08abf08edcec",
    "src/audio/dusk.mp3": "61ecde24ae6447cdd4b54fc09c18a627e20cbba154c1a70fada5233fd6310616",
    "src/audio/grove.mp3": "d52ff9a881b3b089fdbf716005dde064c1039b7fb24332f7f2124e228602f264",
    "src/audio/rain.mp3": "66c971cce3c958c64beb265548ca53214112190ce01ca526895e1f22c1ce346f",
    "src/audio/snow.mp3": "3f5896a2fa5a4bfbc8e74d167d2c36b1a28f512bfddfb439875754b4ea79648e",
    "src/audio/prompts.mp3": "a4147cacc30a3f6bf91364be2ed11708abe1f6c9cefa211d5b0115c02b30c892",
    "src/audio/wind.mp3": "fee40a2fde3216661aa0f08789dbf0f526376882bf3521444822fe72cdd16875",
}


def check():
    entries = git("ls-files", "--stage", "-z").split(b"\0")
    flagged = 0
    # Only the reviewed, silent render of the synthetic starter island is public.
    cover_hash = "41d7f668b9d5836483fb121ad505feeee8f0d47eba1e3418d03aced439abaade"
    for entry in filter(None, entries):
        info, name = entry.split(b"\t", 1)
        mode, oid, _ = info.split()
        path = PurePosixPath(name.decode("utf-8", "replace"))
        digest = cover_hash if path.as_posix() == "src/ui/island.mp4" else AUDIO.get(path.as_posix())
        if digest and mode == b"100644":
            if hashlib.sha256(git("cat-file", "blob", oid.decode())).hexdigest() == digest:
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
