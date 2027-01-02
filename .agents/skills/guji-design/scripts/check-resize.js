// Run in a paused, disposable local game with the relevant control focused.
async (page) => {
  const start = new URL(page.url());
  const original = page.viewportSize();
  if (!["http:", "https:"].includes(start.protocol) || !original || !start.port ||
      start.port === "4397" || !["127.0.0.1", "localhost", "[::1]"].includes(start.hostname))
    throw Error("Use a dedicated loopback port and a resizable test viewport.");

  // Safari 27.1 examples, DESIGN.md standard viewports, then synthetic tablet and layout boundary cases.
  const sizes = [
    [382, 580], [951, 585], [951, 620], [385, 571], [669, 867], [594, 368], [382, 580],
    [1440, 900], [390, 844], [360, 640],
    [1194, 834], [834, 1194], [600, 834], [375, 834], [1194, 834],
    [559, 370], [560, 370], [740, 345], [740, 346], [382, 580],
  ];
  const focus = await page.evaluateHandle(() => {
    const node = document.activeElement;
    return node === document.body ? null : node;
  });
  const samples = [];
  try {
    for (const [width, height] of sizes) {
      if (new URL(page.url()).origin !== start.origin) throw Error("Test page changed origin.");
      await page.setViewportSize({ width, height });
      // Let the layout and short panel transitions settle before sampling.
      await page.waitForTimeout(350);
      samples.push(await page.evaluate((node) => {
        const root = document.documentElement;
        const vp = window.visualViewport;
        const x = vp?.offsetLeft ?? 0, y = vp?.offsetTop ?? 0;
        const w = vp?.width ?? innerWidth, h = vp?.height ?? innerHeight;
        let focusInView = null;
        if (node) {
          const r = node.getBoundingClientRect();
          const clipRe = /^(auto|scroll|hidden|clip)$/;
          let cl = x, ct = y, cr = x + w, cb = y + h;
          for (let p = node.parentElement; p; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (!clipRe.test(s.overflowX) && !clipRe.test(s.overflowY)) continue;
            const box = p.getBoundingClientRect();
            if (clipRe.test(s.overflowX)) { cl = Math.max(cl, box.left); cr = Math.min(cr, box.right); }
            if (clipRe.test(s.overflowY)) { ct = Math.max(ct, box.top); cb = Math.min(cb, box.bottom); }
          }
          focusInView = r.width > 0 && r.height > 0 && cr > cl && cb > ct &&
            r.top >= ct - 1 && r.left >= cl - 1 && r.right <= cr + 1 && r.bottom <= cb + 1;
        }
        return {
          size: [innerWidth, innerHeight], visible: [w, h], layout: root.dataset.layout,
          overflow: Math.max(0, root.scrollWidth - root.clientWidth),
          sameFocus: node ? node === document.activeElement : null,
          focusInView,
        };
      }, focus));
    }
    return samples;
  } finally {
    await focus.dispose();
    if (!page.isClosed()) await page.setViewportSize(original);
  }
}
