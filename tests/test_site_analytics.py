"""Offline checks with a synthetic public site identifier."""

import tempfile
import unittest
from pathlib import Path

from scripts.site_analytics import BEACON, SLOT, configure


class SiteAnalyticsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.page = self.folder / "index.html"
        self.headers = self.folder / "_headers"
        self.policy = Path("deploy/_headers").read_text()
        self.headers.write_text(self.policy)
        self.html = f"<body><div id='root'></div>{SLOT}</body>"
        self.page.write_text(self.html)
        self.token = "a" * 32

    def test_only_production_stages_one_script_before_preflight(self):
        workflow = Path(".github/workflows/deploy.yml").read_text()
        preview, production = workflow.split("\n  release:\n")
        self.assertNotIn("GUJI_WEB_ANALYTICS_TOKEN", preview)
        self.assertNotIn("site_analytics.py", preview)
        self.assertIn("GUJI_WEB_ANALYTICS_TOKEN: ${{ vars.GUJI_WEB_ANALYTICS_TOKEN }}", production)
        self.assertLess(production.index("*stage"), production.index("site_analytics.py"))
        self.assertLess(production.index("site_analytics.py"), production.index("*preflight"))
        self.assertTrue(configure(self.folder, self.token))
        self.assertFalse(configure(self.folder, self.token))
        html = self.page.read_text()
        self.assertEqual(html.count(BEACON), 1)
        self.assertIn(f"<script type='module' src='{BEACON}'", html)
        self.assertIn("""data-cf-beacon='{"token": "%s"}'></script>""" % self.token, html)
        self.assertNotIn(SLOT, html)
        self.assertLess(html.index(BEACON), html.index("</body>"))
        policy = self.headers.read_text()
        addition = f" script-src-elem 'self' {BEACON};"
        self.assertEqual(policy.count(addition), 1)
        self.assertEqual(policy.replace(addition, ""), self.policy)

    def test_disabled_and_legacy_builds_are_unchanged(self):
        self.assertFalse(configure(self.folder, ""))
        self.assertEqual(self.page.read_text(), self.html)
        self.page.write_text("<body></body>")
        self.assertFalse(configure(self.folder, self.token))
        self.assertEqual(self.page.read_text(), "<body></body>")
        self.assertEqual(self.headers.read_text(), self.policy)

    def test_invalid_config_stops_before_writing(self):
        for token, html, policy in [
            ("'invalid", self.html, self.policy),
            (self.token, self.html + SLOT, self.policy),
            (self.token, self.html + BEACON, self.policy),
            (self.token, self.html, "missing"),
            (self.token, self.html, self.policy + " script-src-elem 'none';"),
        ]:
            self.page.write_text(html)
            self.headers.write_text(policy)
            with self.assertRaises(ValueError):
                configure(self.folder, token)
            self.assertEqual(self.page.read_text(), html)
            self.assertEqual(self.headers.read_text(), policy)
