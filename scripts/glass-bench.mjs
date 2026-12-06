// Measures what the glass costs over a moving scene, in Chrome on this machine's GPU.
//
// It opens the bench page four times: with no controls, with the plain look, with glass that
// keeps the picture it took, and with glass that repaints on every frame. Each time it records
// every frame for a while and reports how long frames took.
//
//   npm run bench:glass                        builds the bench page, then measures
//   SECONDS=20 SCREENSHOTS=folder npm run bench:glass
//
// The browser window has to stay visible while it runs: a hidden window is slowed down.

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const SECONDS = Number(process.env.SECONDS ?? 10);
const MODES = ['none', 'plain', 'still', 'live'];
const shots = process.env.SCREENSHOTS;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

const percentile = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

/** A number that changes when the picture on the dock's glass changes. */
const dockPicture = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('[role="toolbar"][data-glass-ready] canvas');
    if (!canvas || !canvas.width) return null;
    const picture = canvas.toDataURL('image/png');
    let sum = 0;
    for (let i = 0; i < picture.length; i += 7) sum = (sum * 31 + picture.charCodeAt(i)) >>> 0;
    return sum;
  });

/** Times every animation-frame callback, so the script time spent on each frame can be read back. */
function timeFrames() {
  const native = window.requestAnimationFrame.bind(window);
  const spent = [];
  let frame = -1;
  let total = 0;
  window.requestAnimationFrame = (callback) =>
    native((now) => {
      if (now !== frame) {
        if (frame >= 0) spent.push(total);
        frame = now;
        total = 0;
      }
      const start = performance.now();
      try {
        callback(now);
      } finally {
        total += performance.now() - start;
      }
    });
  window.__frameScript = spent;
}

const rows = [];
try {
  for (const mode of MODES) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const problems = [];
    page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`));
    page.on('pageerror', (error) => problems.push(String(error)));
    await page.addInitScript(timeFrames);
    await page.goto(`${origin}/bench.html?glass=${mode}`);
    await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2500);

    const before = await dockPicture(page);
    await page.evaluate(() => (window.__frameScript.length = 0));
    const { times, longTasks } = await page.evaluate(
      (seconds) =>
        new Promise((resolve) => {
          const times = [];
          let longTasks = 0;
          const observer = new PerformanceObserver((list) => (longTasks += list.getEntries().length));
          observer.observe({ type: 'longtask' });
          const start = performance.now();
          const tick = (now) => {
            times.push(now);
            if (now - start < seconds * 1000) requestAnimationFrame(tick);
            else {
              observer.disconnect();
              resolve({ times, longTasks });
            }
          };
          requestAnimationFrame(tick);
        }),
      SECONDS
    );
    const script = (await page.evaluate(() => window.__frameScript.slice())).sort((a, b) => a - b);
    const after = await dockPicture(page);

    const state = await page.evaluate(() => ({
      backend: document.querySelector('[data-stage] canvas[data-own-context]').stage.backend,
      glass: document.querySelectorAll('[data-glass-ready]').length,
      hosts: document.querySelectorAll('[data-glass-host]').length
    }));
    const gaps = times
      .slice(1)
      .map((time, index) => time - times[index])
      .sort((a, b) => a - b);
    const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    rows.push({
      mode,
      backend: state.backend,
      'glass drawn': `${state.glass} of ${state.hosts}`,
      'glass repaints': before === null ? 'no glass' : before === after ? 'no' : 'yes',
      fps: (1000 / mean).toFixed(1),
      'p50 ms': percentile(gaps, 0.5).toFixed(1),
      'p95 ms': percentile(gaps, 0.95).toFixed(1),
      'p99 ms': percentile(gaps, 0.99).toFixed(1),
      'frames late': `${((gaps.filter((gap) => gap > 25).length / gaps.length) * 100).toFixed(2)}%`,
      'script ms/frame': `${(script.reduce((sum, ms) => sum + ms, 0) / script.length).toFixed(2)} (p95 ${percentile(script, 0.95).toFixed(2)})`,
      'long tasks': longTasks,
      problems: problems.length
    });
    if (problems.length) console.error(`[${mode}] the page reported:\n  ${problems.join('\n  ')}`);

    if (mode === 'live') {
      // The keyboard reaches every control, in reading order.
      const reached = [];
      for (let i = 0; i < 10; i += 1) {
        await page.keyboard.press('Tab');
        reached.push(
          await page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent.trim())
        );
      }
      assert.deepEqual(reached, ['Compare', 'Share', 'Copilot', 'Settings', 'Play', 'Sleeper', 'Band', 'Night', 'Dreams', 'Score']);
      console.log('Keyboard: Tab reaches all ten controls in order.');
    }
    if (shots) {
      await mkdir(shots, { recursive: true });
      await page.screenshot({ path: `${shots}/glass-${mode}.png` });
    }
    await page.close();
  }
  console.log(`\n${SECONDS} s each, 1440 × 900 at two device pixels per CSS pixel`);
  console.table(rows);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
