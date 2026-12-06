// Diagnostic: how much frame time is canvas RASTERIZATION?
//
// Canvas 2D calls (arc, fill, stroke...) mostly queue drawing commands; the
// pixels are produced later, when the browser composites the frame. That
// work is invisible to the benchmark's renderMs (it only times issuing the
// commands). This probe reads one pixel back after every frame, which forces
// the queued commands to be rasterized immediately, and times that.
//
// It changes how the frame is scheduled, so use it to EXPLAIN a benchmark,
// never as a benchmark result itself.
//
// Usage: npm run build && node scripts/raster-probe.mjs [--headed]

import { preview } from 'vite';
import { chromium } from 'playwright-core';

const server = await preview({ preview: { port: 4175, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed') });
try {
  for (const preset of [0, 1, 2, 3]) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.__raster = [];
      window.requestAnimationFrame = (cb) =>
        raf((t) => {
          cb(t);
          const canvas = document.querySelector('canvas');
          if (!canvas) return;
          const start = performance.now();
          canvas.getContext('2d').getImageData(0, 0, 1, 1);
          window.__raster.push(performance.now() - start);
        });
    });
    await page.goto('http://localhost:4175/?bench', { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=perf-panel]');
    await page.locator('.perf-presets button').nth(preset).click();
    const scenario = await page.locator('.perf-presets button').nth(preset).textContent();
    await page.getByRole('button', { name: 'Load' }).click();
    await page.waitForTimeout(4000); // warm-up
    await page.evaluate(() => (window.__raster = []));
    await page.waitForTimeout(8000);
    const avg = await page.evaluate(() => window.__raster.reduce((a, b) => a + b, 0) / window.__raster.length);
    console.log(`${scenario}: forced rasterization ${avg.toFixed(1)} ms/frame`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
