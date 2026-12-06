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

    const text = async (id) => (await page.getByTestId(id).innerText()).trim();
    const num = async (id) => Number((await text(id)).replace(/[^0-9]/g, ''));
    const startButton = page.getByTestId('start-wave');

    check('[game] base starts at full health', (await text('base-health')).endsWith('20 / 20'), await text('base-health'));
    check('[game] starts with 150 credits', (await num('credits')) === 150, await text('credits'));
    const preview = (await page.getByTestId('next-wave').innerText()).replace(/\s+/g, ' ');
    check('[ui] next-wave preview shows wave 1 = 6 scouts', /wave 1.*Scout × 6/i.test(preview), preview);
    check('[game] build countdown shown', /Wave 1 begins in 1[45]s/.test(await text('wave-status')), await text('wave-status'));

    // Screen position of a grid cell's centre (same maths as the renderer).
    const clickCell = async (col, row) => {
      const pt = await page.evaluate(([c, r]) => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        const scale = Math.min(rect.width / 1280, rect.height / 720);
        const ox = (rect.width - 1280 * scale) / 2;
        const oy = (rect.height - 720 * scale) / 2;
        return { x: rect.left + ox + (c * 40 + 20) * scale, y: rect.top + oy + (r * 40 + 20) * scale };
      }, [col, row]);
      await page.mouse.click(pt.x, pt.y);
      await page.clock.runFor(150);
    };

    // Invalid placement on the path: feedback, no charge.
    await page.getByTestId('shop-pulse').click();
    await clickCell(6, 8);
    check('[towers] building on the path is refused with a message',
      (await num('credits')) === 150 && /path/i.test(await text('notice')), await text('notice'));

    // Valid placements.
    await clickCell(3, 4);
    check('[towers] placing a Pulse costs 50', (await num('credits')) === 100, await text('credits'));
    await page.getByTestId('shop-pulse').click();
    await clickCell(7, 6);
    check('[towers] second Pulse costs 50', (await num('credits')) === 50, await text('credits'));

    const panel = async () => (await page.getByTestId('selected-panel').innerText()).replace(/\s+/g, ' ');
    const isPlacing = () => page.getByTestId('cancel-placement').isVisible();

    // Escape and the Cancel button both leave placement mode.
    await page.getByTestId('shop-pulse').click();
    await page.keyboard.press('Escape');
    await page.clock.runFor(150);
    check('[towers] Escape cancels placement mode', !(await isPlacing()));
    await page.getByTestId('shop-pulse').click();
    await page.getByTestId('cancel-placement').click();
    await page.clock.runFor(150);
    check('[towers] Cancel button cancels placement mode', !(await isPlacing()));

    // The reported issue: while placing, click an EXISTING tower -> placement
    // is cancelled and that tower is selected (ready to upgrade), no charge.
    await page.getByTestId('shop-pulse').click();
    await clickCell(3, 4);
    check('[towers] clicking an existing tower while placing selects it instead',
      !(await isPlacing()) && /Pulse.*Level 1 \/ 3/.test(await panel()) && (await num('credits')) === 50,
      `${await panel()} | ${await text('credits')}`);
    await page.getByTestId('upgrade').click();
    await page.clock.runFor(150);
    check('[towers] upgrade costs 38 and raises the level',
      (await num('credits')) === 12 && /Level 2 \/ 3/.test(await panel()), `${await text('credits')} | ${await panel()}`);
    await page.getByTestId('sell').click();
    await page.clock.runFor(150);
    check('[towers] selling refunds 70% of 88 = 61', (await num('credits')) === 73, await text('credits'));

    await page.getByTestId('shop-pulse').click();
    await clickCell(3, 4);
    check('[towers] can rebuild on the freed cell', (await num('credits')) === 23, await text('credits'));

    await clickCell(3, 4);
    await page.keyboard.press('Escape');
    await page.clock.runFor(150);
    check('[towers] Escape deselects the selected tower', !(await page.getByTestId('selected-panel').isVisible()));

    // Fight wave 1 with two Pulse towers. Record where the controls sit before
    // and after the button label changes: nothing may move.
    const controlsLayout = () => page.evaluate(() =>
      [...document.querySelectorAll('.game-controls > button, .game-controls > .segmented')]
        .map((el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.x)}:${Math.round(r.width)}`; }).join(' '));
    const layoutBefore = await controlsLayout();
    await startButton.click();
    await page.clock.runFor(200);
    const layoutAfter = await controlsLayout();
    check('[ui] controls do not shift when the wave starts', layoutBefore === layoutAfter, `${layoutBefore}  vs  ${layoutAfter}`);
    check('[game] "Start wave" button starts wave 1', (await text('wave')).includes('1 / 50') && (await startButton.isDisabled()), await startButton.innerText());
    check('[ui] wave button reads "Wave 1 in progress" during the wave', (await startButton.innerText()) === 'Wave 1 in progress', await startButton.innerText());
    await page.clock.runFor(6000);
    await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/combat.png` : 'smoke-combat.png' });
    // Advance in 1 s slices and stop as soon as wave 1 is cleared. A fixed
    // long jump would let wave 2's countdown expire and auto-start it.
    for (let i = 0; i < 60 && !/Wave 2 begins in/.test(await text('wave-status')); i++) {
      await page.clock.runFor(1000);
    }

    // 6 scouts x 3 credits + wave bonus 24 = 42 -> 23 + 42 = 65
    check('[game] towers clear wave 1 with no leaks', (await text('base-health')).endsWith('20 / 20'), await text('base-health'));
    check('[game] kills + wave bonus paid exactly (23 + 18 + 24 = 65)',
      (await num('credits')) === 65 && (await num('score')) === 160 && /Wave 2 begins in/.test(await text('wave-status')),
      `${await text('credits')}, ${await text('score')}, ${await text('wave-status')}`);

    check('[game] no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Layout stability: starting a wave must not resize anything --------
  for (const [w, h] of [[1024, 768], [1400, 900]]) {
    const context = await browser.newContext({ viewport: { width: w, height: h } });
    await context.clock.install();
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('.game-controls button');
    await page.clock.runFor(200);
    const layout = () => page.evaluate(() => {
      const c = document.querySelector('canvas').getBoundingClientRect();
      const tops = [...document.querySelectorAll('.game-controls > button, .game-controls > .segmented')]
        .map((e) => Math.round(e.getBoundingClientRect().top));
      const rows = tops.filter((t, i) => i === 0 || Math.abs(t - tops[i - 1]) > 8).length;
      return `canvas ${Math.round(c.width)}x${Math.round(c.height)}, controls ${rows} row(s)`;
    });
    const before = await layout();
    await page.keyboard.press('n'); // wave 1 starts; status text becomes empty
    await page.clock.runFor(300);
    const after = await layout();
    check(`[ui ${w}px] canvas and controls unchanged when a wave starts`, before === after && before.endsWith('1 row(s)'), `${before}  ->  ${after}`);
    await context.close();
  }

  // ---- Milestone 5: controls and game states (fake clock) ----------------
  {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.clock.install();
    await context.addInitScript(rafTracker); // wraps the fake rAF
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: 'load' });
    await page.clock.runFor(200);

    const text = async (id) => (await page.getByTestId(id).innerText()).trim();
    const num = async (id) => Number((await text(id)).replace(/[^0-9]/g, ''));
    const countdown = async () => Number((await text('wave-status')).match(/in (\d+)s/)?.[1] ?? NaN);
    const clickCell = async (col, row) => {
      const pt = await page.evaluate(([c, r]) => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        const s = Math.min(rect.width / 1280, rect.height / 720);
        return { x: rect.left + (rect.width - 1280 * s) / 2 + (c * 40 + 20) * s, y: rect.top + (rect.height - 720 * s) / 2 + (r * 40 + 20) * s };
      }, [col, row]);
      await page.mouse.click(pt.x, pt.y);
      await page.clock.runFor(150);
    };

    // Pause during the build countdown: game time stops, rendering continues.
    await page.keyboard.press('Space');
    await page.clock.runFor(5000);
    check('[controls] Space pauses: countdown frozen, banner shown',
      (await countdown()) === 15 && (await page.getByTestId('paused-banner').isVisible()), await text('wave-status'));
    await page.keyboard.press('Space');
    await page.clock.runFor(3000);
    check('[controls] Space resumes: countdown continues', (await countdown()) === 12, await text('wave-status'));

    // 3x speed: 2 real seconds = 6 game seconds.
    await page.getByTestId('speed-3').click();
    await page.clock.runFor(2000);
    check('[controls] 3x speed runs the countdown 3x faster', [5, 6].includes(await countdown()), await text('wave-status'));
    await page.keyboard.press('f'); // 3x -> 1x
    await page.clock.runFor(100);
    check('[controls] F cycles speed (3x -> 1x)', await page.getByTestId('speed-1').getAttribute('aria-pressed') === 'true');

    // Keyboard placement + Space must not "click" a focused button.
    await page.keyboard.press('1');
    await clickCell(3, 4);
    await clickCell(3, 4); // select it
    const creditsBefore = await num('credits');
    await page.getByTestId('upgrade').focus();
    await page.keyboard.press('Space');
    await page.clock.runFor(150);
    check('[controls] Space with Upgrade focused pauses and does NOT upgrade',
      (await page.getByTestId('paused-banner').isVisible()) && (await num('credits')) === creditsBefore,
      `credits ${creditsBefore} -> ${await num('credits')}`);
    await page.keyboard.press('Space');

    // Pause during a wave: enemies and score freeze.
    await page.keyboard.press('n');
    await page.clock.runFor(3000);
    check('[controls] N starts the next wave', (await text('start-wave')) === 'Wave 1 in progress', await text('start-wave'));
    await page.getByTestId('pause').click();
    await page.clock.runFor(100);
    const frozen = `${await text('enemy-count')}|${await text('score')}|${await text('credits')}`;
    await page.clock.runFor(5000);
    const later = `${await text('enemy-count')}|${await text('score')}|${await text('credits')}`;
    check('[controls] pausing mid-wave freezes the simulation', frozen === later, `${frozen} vs ${later}`);
    await page.getByTestId('pause').click();

    // Restart mid-game needs confirmation, then resets everything.
    await page.getByTestId('restart').click();
    await page.clock.runFor(100);
    check('[controls] Restart asks for confirmation mid-game', await page.getByTestId('confirm-restart').isVisible());
    await page.getByTestId('confirm-restart').click();
    await page.clock.runFor(200);
    await clickCell(3, 4); // was a tower before restart
    check('[controls] restart resets credits, wave and towers',
      (await num('credits')) === 150 && (await text('wave')).includes('—') &&
        !(await page.getByTestId('selected-panel').isVisible()) && (await countdown()) === 15,
      `${await text('credits')}, ${await text('wave')}, ${await text('wave-status')}`);

    // Defeat: no towers, 3x speed, keep calling waves.
    await page.getByTestId('speed-3').click();
    for (let i = 0; i < 400 && !(await page.getByTestId('game-over').isVisible()); i++) {
      await page.keyboard.press('n');
      await page.clock.runFor(1000);
    }
    const overlay = (await page.getByTestId('game-over').innerText()).replace(/\s+/g, ' ');
    check('[states] defeat shows the game-over overlay', /Base destroyed/.test(overlay), overlay);
    check('[states] pause and speed are disabled after game over',
      (await page.getByTestId('pause').isDisabled()) && (await page.getByTestId('speed-2').isDisabled()));
    await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/gameover.png` : 'smoke-gameover.png' });

    await page.keyboard.press('Enter'); // Play again is auto-focused
    await page.clock.runFor(300);
    check('[states] Play again (Enter) starts a fresh game at 1x',
      !(await page.getByTestId('game-over').isVisible()) && (await num('credits')) === 150 &&
        (await text('base-health')).endsWith('20 / 20') &&
        (await page.getByTestId('speed-1').getAttribute('aria-pressed')) === 'true',
      `${await text('credits')}, ${await text('base-health')}`);
    const pending = await page.evaluate(() => window.__pendingRafCount());
    check('[states] still exactly one animation loop after restarts', pending === 1, `pending rAF = ${pending}`);
    check('[states] no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- Milestone 7: benchmark mode (fake clock: a "10 s" run takes ms) ---
  {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.clock.install();
    await context.addInitScript(rafTracker); // wraps the fake rAF
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('.game-controls button');
    check('[bench] no benchmark panel without ?bench', (await page.getByTestId('perf-panel').count()) === 0);

    await page.goto(`${url}?bench`, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=perf-panel]');
    check('[bench] all optimizations are on by default',
      (await page.getByTestId('opt-enemyIndex').isChecked()) && (await page.getByTestId('opt-spatialGrid').isChecked()));
    // Benchmark the naive baseline: switch both optimizations off.
    await page.getByTestId('opt-enemyIndex').setChecked(false);
    await page.getByTestId('opt-spatialGrid').setChecked(false);
    await page.clock.runFor(200);
    check('[bench] optimization toggles apply',
      !(await page.getByTestId('opt-enemyIndex').isChecked()) && !(await page.getByTestId('opt-spatialGrid').isChecked()));
    await page.locator('.perf-presets button').nth(0).click(); // 500/20/100
    const fields = page.locator('.perf-field input');
    await fields.nth(4).fill('1'); // warm-up s
    await fields.nth(5).fill('2'); // measure s
    await fields.nth(6).fill('2'); // runs
    await page.getByTestId('perf-run').click();
    await page.clock.runFor(1500);
    const mid = await page.getByTestId('perf-status').textContent();
    check('[bench] run progresses through warm-up/recording', /Run 1\/2: (warming up|recording)/.test(mid), mid);
    check('[bench] stress scenario is loaded with exact counts',
      /500 \/ 20/.test(await page.getByTestId('perf-live').textContent()) && (await page.getByTestId('credits').textContent()).includes('∞'));
    await page.clock.runFor(6000);
    const status = await page.getByTestId('perf-status').textContent();
    const rows = await page.locator('[data-testid=perf-results] tbody tr').allTextContents();
    check('[bench] two repetitions recorded, each with the requested counts and "none" optimizations',
      status === 'Done.' && rows.length === 2 && rows.every((r) => r.includes('none500/20/100')), `${status} ${rows.join(' | ')}`);
    check('[bench] median run is highlighted', (await page.locator('.perf-median').count()) === 1);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('perf-export').click()]);
    const { readFileSync } = await import('node:fs');
    const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
    check('[bench] Export JSON contains both runs with metrics and environment',
      exported.length === 2 && exported.every((r) => r.frames > 0 && r.frame.p95 > 0 && r.environment.browser && r.scenario.seed === 12345 &&
        r.optimizations.enemyIndex === false && r.optimizations.spatialGrid === false),
      `${exported.length} runs, frames ${exported.map((r) => r.frames).join('/')}`);

    await page.getByRole('button', { name: 'Restart' }).click();
    await page.getByTestId('confirm-restart').click();
    await page.clock.runFor(300);
    check('[bench] Restart leaves the stress scenario for a normal game',
      (await page.getByTestId('credits').textContent()).includes('150'), await page.getByTestId('credits').textContent());
    const pending = await page.evaluate(() => window.__pendingRafCount());
    check('[bench] still exactly one animation loop', pending === 1, `pending rAF = ${pending}`);
    check('[bench] no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
