// Run in the current state of a disposable local game. No clicks, storage reads or text capture.
async (page) => {
  const url = new URL(page.url());
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !url.port || url.port === "4397")
    throw Error("Use a separate loopback preview port.");
  return page.evaluate(() => {
    const vp = window.visualViewport;
    const left = vp?.offsetLeft ?? 0, top = vp?.offsetTop ?? 0;
    const width = vp?.width ?? innerWidth, height = vp?.height ?? innerHeight;
    const root = [...document.querySelectorAll("dialog[open]:modal")].at(-1) || document;
    const items = root.querySelectorAll(
      'button, a[href], input:not([type=hidden]), textarea, select, summary, [role=button], [role=switch]',
    );
    const clipRe = /^(auto|scroll|hidden|clip)$/;
    const boxOf = (r) => [r.x, r.y, r.width, r.height].map(Math.round);
    const review = [];
    let visible = 0;
    for (const [index, node] of Array.from(items).entries()) {
      const focused = node.matches(":focus");
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (!r.width || !r.height || style.visibility !== "visible" || Number(style.opacity) === 0 ||
          style.pointerEvents === "none" || node.closest("[inert]")) {
        if (focused) review.push({ index, tag: node.localName, box: boxOf(r), focus: true, issues: ["focus-outside"] });
        continue;
      }
      // Check clipping across visual viewport and ancestor scroll/overflow containers.
      let l = Math.max(left, r.left), t = Math.max(top, r.top);
      let right = Math.min(left + width, r.right), b = Math.min(top + height, r.bottom);
      let faded = false;
      for (let p = node.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (Number(s.opacity) === 0) { faded = true; break; }
        if (!clipRe.test(s.overflowX) && !clipRe.test(s.overflowY)) continue;
        const box = p.getBoundingClientRect();
        if (clipRe.test(s.overflowX)) { l = Math.max(l, box.left); right = Math.min(right, box.right); }
        if (clipRe.test(s.overflowY)) { t = Math.max(t, box.top); b = Math.min(b, box.bottom); }
      }
      if (faded || right <= l || b <= t) {
        if (focused) review.push({ index, tag: node.localName, box: boxOf(r), focus: true, issues: ["focus-outside"] });
        continue;
      }
      visible++;
      const issues = [];
      if (r.width - (right - l) > 1 || r.height - (b - t) > 1) issues.push("clipped");
      if (Math.min(r.width, r.height) < 32) issues.push("compact");
      if (!node.matches(":disabled, [aria-disabled=true]")) {
        const cx = (l + right) / 2, inset = Math.min(4, (b - t) / 4);
        for (const [label, py] of [["top-covered", t + inset], ["center-covered", (t + b) / 2], ["bottom-covered", b - inset]]) {
          const hit = document.elementFromPoint(cx, py);
          if (!hit || !node.contains(hit)) issues.push(label);
        }
      }
      if (issues.length || focused)
        review.push({ index, tag: node.localName, box: boxOf(r), focus: focused, issues });
    }
    const areas = [".shelf-body", ".sheet-body", ".repair-content", ".movie-foot"];
    const containers = [];
    for (const el of root.querySelectorAll(areas.join(", "))) {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      if (!r.width || !r.height || s.visibility !== "visible" || Number(s.opacity) === 0 || el.closest("[inert]"))
        continue;
      const issues = [];
      if (el.scrollWidth > el.clientWidth + 2) issues.push("x-overflow");
      if (el.matches(".shelf-body, .sheet-body") && el.clientHeight < 100 && el.scrollHeight > el.clientHeight + 20)
        issues.push("short-body");
      if (issues.length) {
        containers.push({
          area: areas.find((q) => el.matches(q)), box: boxOf(r),
          client: [el.clientWidth, el.clientHeight], scroll: [el.scrollWidth, el.scrollHeight], issues,
        });
      }
    }
    const html = document.documentElement;
    return {
      viewport: [width, height], layoutViewport: [innerWidth, innerHeight],
      layout: html.dataset.layout,
      sideBySide: matchMedia("(horizontal-viewport-segments: 2)").matches,
      stacked: matchMedia("(vertical-viewport-segments: 2)").matches,
      visible, review, containers,
      pageOverflow: Math.max(0, html.scrollWidth - html.clientWidth),
    };
  });
};
