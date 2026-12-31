"""Install the optional Cloudflare snippet only in verified production staging files."""

import os
import re
import sys
from pathlib import Path

SLOT = "<!-- guji:site-analytics -->"
BEACON = "https://static.cloudflareinsights.com/beacon.min.js"


def configure(folder: Path, token: str) -> bool:
    if not token:
        return False
    page = folder / "index.html"
    html = page.read_text(encoding="utf-8")
    if SLOT not in html:
        # A rollback to a build predating the slot must keep its original policy.
        return False
    if not re.fullmatch(r"[0-9a-f]{32}", token):
        raise ValueError("Web Analytics 站点标识格式错误。")
    if html.count(SLOT) != 1 or "data-cf-beacon" in html or BEACON in html:
        raise ValueError("统计脚本或占位符重复。")

    headers = folder / "_headers"
    policy = headers.read_text(encoding="utf-8")
    anchor = "script-src 'self' 'wasm-unsafe-eval';"
    if policy.count(anchor) != 1 or "script-src-elem" in policy:
        raise ValueError("请核对轻量版脚本安全策略。")
    policy = policy.replace(anchor, f"{anchor} script-src-elem 'self' {BEACON};")
    snippet = (
        "<!-- Cloudflare Web Analytics -->"
        f"<script type='module' src='{BEACON}' "
        f"""data-cf-beacon='{{"token": "{token}"}}'></script>"""
        "<!-- End Cloudflare Web Analytics -->"
    )
    headers.write_text(policy, encoding="utf-8")
    page.write_text(html.replace(SLOT, snippet), encoding="utf-8")
    return True


if __name__ == "__main__":
    enabled = configure(Path(sys.argv[1]), os.environ.get("GUJI_WEB_ANALYTICS_TOKEN", ""))
    print("Web Analytics 已手动配置。" if enabled else "未配置站点标识或为旧版本，保留原始页面。")
