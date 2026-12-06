// Repeatable benchmark runner: `npm run bench -- [options]`
//
// Builds nothing itself: run `npm run build` first (the npm script does).
// Serves the production build with `vite preview`, opens ?bench in Chrome,
// drives the real benchmark panel (preset -> settings -> Run -> Export JSON)
// for each scenario and saves the exported results under benchmarks/.
//
// Options:
//   --label baseline     label stored with every result (default "baseline")
//   --presets 0,1,2,3    which STRESS_PRESETS to run (default all)
//   --warmup 5 --duration 30 --runs 3    protocol (defaults = project plan)
//   --opt none|all|enemyIndex|spatialGrid|enemyIndex,spatialGrid
//                        optimizations to switch on (default "none" = baseline)
//   --headed             use a visible browser window (recommended for
//                        reportable numbers: headless rendering differs)
//
// Every number printed here is measured; nothing is estimated.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const label = opt('label', 'baseline');
const warmup = opt('warmup', '5');
const duration = opt('duration', '30');
const runs = opt('runs', '3');
const presets = opt('presets', '0,1,2,3').split(',').map(Number);
const headed = args.includes('--headed');
const optArg = opt('opt', 'none');
const optimizations = {
  enemyIndex: optArg === 'all' || optArg.split(',').includes('enemyIndex'),
  spatialGrid: optArg === 'all' || optArg.split(',').includes('spatialGrid'),
};

const server = await preview({ preview: { port: 4174, strictPort: true }, logLevel: 'error' });
const url = `http://localhost:4174/?bench`;
const browser = await chromium.launch({ channel: 'chrome', headless: !headed });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const all = [];
try {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=perf-panel]');
  for (const [key, on] of Object.entries(optimizations)) {
    await page.getByTestId(`opt-${key}`).setChecked(on);
  }
  for (const preset of presets) {
    await page.locator('.perf-presets button').nth(preset).click();
    const fields = page.locator('.perf-field input');
    await fields.nth(4).fill(warmup);
    await fields.nth(5).fill(duration);
    await fields.nth(6).fill(runs);
    await fields.nth(7).fill(label);
    await page.click('[data-testid=perf-run]');
    const totalMs = (Number(warmup) + Number(duration)) * Number(runs) * 1000;
    process.stdout.write(`preset ${preset}: running (~${Math.round(totalMs / 1000)} s)... `);
    await page.waitForFunction(
      () => document.querySelector('[data-testid=perf-status]')?.textContent === 'Done.',
      null,
      { timeout: totalMs * 3 + 60_000, polling: 500 },
    );
    await page.waitForTimeout(600); // let the throttled HUD publish the last result
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=perf-export]')]);
    const results = JSON.parse(readFileSync(await download.path(), 'utf8'));
    all.push(...results);
    console.log('done');
    await page.getByRole('button', { name: 'Clear' }).click();
  }
} finally {
  await browser.close();
  await server.close();
}

if (errors.length) console.log('PAGE ERRORS:', errors);

mkdirSync('benchmarks', { recursive: true });
const file = `benchmarks/${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
writeFileSync(file, JSON.stringify(all, null, 2));

// Median run per scenario (by FPS), printed as NUMBERS.md rows.
console.log(`\nSaved ${all.length} runs to ${file}`);
console.log(`Optimizations: ${JSON.stringify(all[0]?.optimizations)}`);
console.log(`Environment: ${all[0]?.environment.browser}, ${all[0]?.environment.os}, ${all[0]?.environment.logicalCpuCores} cores, viewport ${all[0]?.environment.viewport} @${all[0]?.environment.devicePixelRatio}, ${all[0]?.environment.build}\n`);
console.log('| Enemies | Towers | Projectiles | Avg FPS | P95 (ms) | >33ms % | Update avg (ms) | Render avg (ms) | Sim speed | Runs (FPS) |');
console.log('|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
const groups = new Map();
for (const r of all) {
  const key = `${r.scenario.enemies}/${r.scenario.towers}/${r.scenario.projectiles}`;
  groups.set(key, [...(groups.get(key) ?? []), r]);
}
for (const rs of groups.values()) {
  const sorted = [...rs].sort((a, b) => a.avgFps - b.avgFps);
  const m = sorted[Math.floor((sorted.length - 1) / 2)];
  const c = m.measuredCounts;
  console.log(
    `| ${c.enemies} | ${c.towers} | ${c.projectiles} | ${m.avgFps.toFixed(1)} | ${m.frame.p95.toFixed(1)} | ${m.frame.over33Pct.toFixed(1)} | ${m.update.avg.toFixed(2)} | ${m.render.avg.toFixed(2)} | ${Math.round(m.simSpeed * 100)}% | ${rs.map((r) => r.avgFps.toFixed(1)).join(', ')} |`,
  );
}
