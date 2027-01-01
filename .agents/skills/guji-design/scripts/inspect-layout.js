// Run in the current state of a disposable local game. No clicks, storage reads or text capture.
async (page) => {
  const url = new URL(page.url());
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !url.port || url.port === "4397")
    throw Error("Use a separate loopback preview port.");
  return page.evaluate(() => {
    const vp = window.visualViewport;
    const left = vp?.offsetLeft ?? 0, top = vp?.offsetTop ?? 0;
    const width = vp?.width ?? innerWidth, height = vp?.height ?? innerHeight;
    const root = document.querySelector("dialog[open]:modal") || document;
    const items = root.querySelectorAll(
      'button, a[href], input:not([type=hidden]), textarea, select, summary, [role=button], [role=switch]',
    );
    const review = [];
    let visible = 0;
    for (const [index, node] of Array.from(items).entries()) {
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (!r.width || !r.height || style.visibility !== "visible" || node.closest("[inert]")) continue;
      // Exclude rows scrolled entirely out of their panel. Scroll and inspect again at both ends.
      let l = Math.max(left, r.left), t = Math.max(top, r.top);
      let b = Math.min(top + height, r.bottom), right = Math.min(left + width, r.right);
      for (let p = node.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === "visible" && s.overflowY === "visible") continue;
        const box = p.getBoundingClientRect();
        if (s.overflowX !== "visible") {
          l = Math.max(l, box.left);
          right = Math.min(right, box.right);
        }
        if (s.overflowY !== "visible") {
          t = Math.max(t, box.top);
          b = Math.min(b, box.bottom);
        }
      }
      if (right <= l || b <= t) continue;
      visible++;
      const issues = [];
      if (r.width - (right - l) > 1 || r.height - (b - t) > 1) issues.push("clipped");
      if (Math.min(r.width, r.height) < 32) issues.push("compact");
      if (!node.matches(":disabled, [aria-disabled=true]")) {
        const hit = document.elementFromPoint((l + right) / 2, (t + b) / 2);
        if (!hit || !node.contains(hit)) issues.push("center-covered");
      }
      if (issues.length || node.matches(":focus"))
        review.push({ index, tag: node.localName, box: [r.x, r.y, r.width, r.height].map(Math.round),
          focus: node.matches(":focus"), issues });
    }
    const html = document.documentElement;
    return { viewport: [width, height], layoutViewport: [innerWidth, innerHeight],
      layout: html.dataset.layout, short: html.dataset.viewportShort === "true",
      sideBySide: matchMedia("(horizontal-viewport-segments: 2)").matches,
      stacked: matchMedia("(vertical-viewport-segments: 2)").matches,
      visible, review,
      pageOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
  });
};
