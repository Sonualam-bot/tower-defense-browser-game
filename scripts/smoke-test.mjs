// Browser smoke test: loads the running app in headless Chrome and checks the
// things unit tests cannot: real canvas sizing, console errors, and that
// exactly ONE animation loop exists (even under React StrictMode).
//
// Usage:  npm run dev   (in another terminal)
//         node scripts/smoke-test.mjs [url]

import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

// Injected before any app code runs: wraps requestAnimationFrame so we can
// count how many frame callbacks are scheduled at any moment. One loop means
// exactly one pending callback; two loops would show 2.
const rafTracker = () => {
  const pending = new Set();
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    const id = request((t) => {
      pending.delete(id);
      cb(t);
    });
    pending.add(id);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    pending.delete(id);
    cancel(id);
  };
  window.__pendingRafCount = () => pending.size;
};

async function canvasInfo(page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    return { cssW: r.width, cssH: r.height, w: c.width, h: c.height, dpr: window.devicePixelRatio };
  });
}

function sizeMatches(info) {
  const dpr = Math.min(info.dpr, 2);
  return Math.abs(info.w - Math.round(info.cssW * dpr)) <= 1 && Math.abs(info.h - Math.round(info.cssH * dpr)) <= 1;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const dpr of [1, 2]) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: dpr });
    await context.addInitScript(rafTracker);
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);

    const pending = await page.evaluate(() => window.__pendingRafCount());
    check(`[dpr ${dpr}] exactly one animation loop after StrictMode double-mount`, pending === 1, `pending rAF = ${pending}`);

    let info = await canvasInfo(page);
    check(`[dpr ${dpr}] canvas backing store = CSS size x DPR`, sizeMatches(info), JSON.stringify(info));

    await page.setViewportSize({ width: 1100, height: 700 });
    await page.waitForTimeout(300);
    const after = await canvasInfo(page);
    check(`[dpr ${dpr}] canvas follows container resize`, sizeMatches(after) && after.w !== info.w, `${info.w}x${info.h} -> ${after.w}x${after.h}`);

    // The base pulse is driven by simulation time: two frames 300 ms apart
    // must differ if the update loop is running.
    const pixels = await page.evaluate(async () => {
      const c = document.querySelector('canvas');
      const snap = () => c.toDataURL();
      const a = snap();
      await new Promise((r) => setTimeout(r, 300));
      return a !== snap();
    });
    check(`[dpr ${dpr}] canvas keeps redrawing (loop alive)`, pixels);

    check(`[dpr ${dpr}] no console errors`, errors.length === 0, errors.join(' | '));

    if (dpr === 1) {
      await page.setViewportSize({ width: 1400, height: 900 });
      await page.waitForTimeout(200);
      await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/desktop.png` : 'smoke-desktop.png' });
      await page.setViewportSize({ width: 600, height: 900 });
      await page.waitForTimeout(300);
      info = await canvasInfo(page);
      check('[narrow] canvas keeps 16:9 when stacked', Math.abs(info.cssW / info.cssH - 16 / 9) < 0.02, `${info.cssW}x${info.cssH}`);
      await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/narrow.png` : 'smoke-narrow.png', fullPage: true });
    }
    await context.close();
  }

  // ---- Gameplay checks with a fake clock --------------------------------
  // Playwright's clock fakes requestAnimationFrame and performance.now, so we
  // can fast-forward game time deterministically instead of waiting for real.
  {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.clock.install();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: 'load' });
    await page.clock.runFor(100);

    const hud = async () => ({
      base: (await page.getByTestId('base-health').innerText()).trim(),
      enemies: Number((await page.getByTestId('enemy-count').innerText()).replace(/\D/g, '')),
    });

    check('[game] base starts at full health', (await hud()).base.endsWith('20 / 20'), (await hud()).base);

    // At ~2 s the first scout (85 units/s) is ~170 units along the first
    // segment, at world y = 140. Click it twice (30 dmg each, scout has 40 hp).
    await page.clock.runFor(1900);
    const before = (await hud()).enemies;
    const target = await page.evaluate(() => {
      const r = document.querySelector('canvas').getBoundingClientRect();
      const scale = Math.min(r.width / 1280, r.height / 720);
      const ox = (r.width - 1280 * scale) / 2;
      const oy = (r.height - 720 * scale) / 2;
      const worldX = -20 + 85 * 2.0;
      return { x: r.left + ox + worldX * scale, y: r.top + oy + 140 * scale };
    });
    await page.mouse.click(target.x, target.y);
    await page.clock.runFor(16);
    await page.mouse.click(target.x, target.y);
    await page.clock.runFor(300);
    const afterKill = (await hud()).enemies;
    check('[game] clicking an enemy twice kills it', afterKill === before - 1, `enemies ${before} -> ${afterKill}`);

    // First leak: runner spawned at 3 s needs ~19 s for the 2640-unit path.
    await page.clock.runFor(23_000);
    const later = await hud();
    const health = Number(later.base.match(/(\d+) \//)[1]);
    check('[game] leaked enemies reduce base health', health < 20, later.base);
    await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/gameplay.png` : 'smoke-gameplay.png' });

    check('[game] no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
