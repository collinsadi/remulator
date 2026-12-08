// A night, played: the built site in Chrome on this machine's own GPU, in a window of 1440 × 900
// at two device pixels for each CSS pixel, with the traces open. For a minute, or for ten with
// --long, it counts how far apart the page's frames come, how long the longest piece of work on
// the page's own thread took, and how few pixels the stage came down to. Then the night is
// paused, and it counts what the stage draws while nothing moves: nothing.
//
// A laptop that has been working is slower than one that has not. A run that is to be believed
// is made on a machine that has been left alone for a while, with nothing else running.
//
//   npm run soak              a minute of a night
//   npm run soak -- --long    ten minutes of one
//   npm run soak -- --plain   with plain controls, and no glass: what the glass costs is the difference
//   npm run soak -- --fitting the fitting room in place of a night: the sitter awake, breathing, the traces running
//   HEADLESS=1 npm run soak
//
// It prints a table of PASS and FAIL, and exits with 1 on any FAIL.

import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

/** A frame every sixtieth of a second has this long, in milliseconds. */
const BUDGET = 1000 / 60;
/**
 * A frame is in time that comes at the screen's next refresh, and is dropped if it comes at the
 * one after or later. The browser's own count of when a frame began wanders a millisecond or two
 * about a sixtieth of a second, so a frame is not held to 16.7 ms to the hair: one that missed
 * its refresh comes twice that after the one before, and there is nothing between. Milliseconds.
 */
const IN_TIME = 20;
const DROPPED = 1.5 * BUDGET;
/** What is asked of a night that plays. */
const TARGET = { inTime: 0.95, dropped: 0.01, longest: 50 };
/** The fewest device pixels each room is drawn with for one CSS pixel, at the tier a laptop is given: the floor of its picture. */
const FLOORS = { bedroom: 1, studio: 1.25 };

const { values } = parseArgs({
  options: {
    long: { type: 'boolean', default: false },
    plain: { type: 'boolean', default: false },
    fitting: { type: 'boolean', default: false }
  }
});
const seconds = values.long ? 600 : 60;
const FLOOR = values.fitting ? FLOORS.studio : FLOORS.bedroom;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  // Plain controls are a visitor's choice in Settings, kept by the page: here it is made for them.
  if (values.plain) await page.addInitScript(() => localStorage.setItem('remulator:plain-controls', 'on'));
  await page.goto(origin);
  await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
  const drawn = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.framesDrawn);

  // Into a night, which plays from its first minute at the speed of a clock.
  await page.locator('button[data-sleeper="sam"]').click();
  await page.getByRole('button', { name: 'Fit the band' }).click();
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  if (!values.fitting) {
    const slide = page.getByRole('slider', { name: 'Slide to say good night' });
    await slide.focus();
    await page.keyboard.press('End');
    await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
    await page.waitForFunction(
      () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom',
      null,
      {
        timeout: 15_000
      }
    );
    const guide = page.locator('[data-guide]');
    await guide.getByRole('button', { name: 'Skip the guide' }).click();
    await guide.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Pause' }).waitFor();
  }
  // The room has come up out of the dark and the lamp has gone out; or the band has settled on the sitter's head.
  await page.waitForTimeout(4000);

  const backend = await page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.backend);
  console.log(
    `Drawn with ${backend}. ${seconds} seconds of ${values.fitting ? 'the fitting room, the sitter awake,' : 'a night, played'} with the traces open${values.plain ? ', and plain controls' : ''}.`
  );
  // What the page's own thread spends, by the browser's count of it: on everything, and on script alone.
  const browserCounts = await page.context().newCDPSession(page);
  await browserCounts.send('Performance.enable');
  const spent = async () => {
    const { metrics } = await browserCounts.send('Performance.getMetrics');
    const of = (name) => metrics.find((metric) => metric.name === name)?.value ?? 0;
    return { work: of('TaskDuration'), script: of('ScriptDuration'), layout: of('LayoutDuration') + of('RecalcStyleDuration') };
  };
  const before = await spent();
  const played = await page.evaluate(
    (seconds) =>
      new Promise((done) => {
        const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
        const [gaps, tasks] = [[], []];
        const watch = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) tasks.push(entry.duration);
        });
        watch.observe({ type: 'longtask' });
        const from = stage.framesDrawn;
        let [last, fewest] = [0, Infinity];
        const start = performance.now();
        const tick = (now) => {
          if (last) gaps.push(now - last);
          last = now;
          fewest = Math.min(fewest, stage.showing.pixels);
          if (now - start < seconds * 1000) return requestAnimationFrame(tick);
          watch.disconnect();
          done({ gaps, tasks, fewest, drew: stage.framesDrawn - from });
        };
        requestAnimationFrame(tick);
      }),
    seconds
  );

  const after = await spent();

  // Paused, and left to come to rest: what is drawn after that is drawn for nothing. One who sits awake is never still.
  let still = null;
  if (!values.fitting) {
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.waitForTimeout(3000);
    const rested = await drawn();
    await page.waitForTimeout(3000);
    still = (await drawn()) - rested;
  }

  const frames = played.gaps.length;
  const inTime = played.gaps.filter((gap) => gap <= IN_TIME).length / frames;
  const dropped = played.gaps.filter((gap) => gap >= DROPPED).length / frames;
  const longest = played.tasks.length ? Math.max(...played.tasks) : 0;
  const sorted = [...played.gaps].sort((a, b) => a - b);
  const rows = [
    [
      'Frames in time (at the next refresh: no more than 20 ms apart)',
      `${(100 * inTime).toFixed(1)} %`,
      `at least ${100 * TARGET.inTime} %`,
      inTime >= TARGET.inTime
    ],
    [
      'Frames dropped (25 ms apart or more)',
      `${(100 * dropped).toFixed(2)} %`,
      `under ${100 * TARGET.dropped} %`,
      dropped < TARGET.dropped
    ],
    [
      'Longest piece of work on the page’s thread',
      longest ? `${longest.toFixed(0)} ms, ${played.tasks.length} over 50 ms` : 'none over 50 ms',
      `none over ${TARGET.longest} ms`,
      longest <= TARGET.longest
    ],
    ['Fewest device pixels drawn for one CSS pixel', played.fewest.toFixed(2), `at least ${FLOOR}`, played.fewest >= FLOOR - 1e-6],
    ...(still === null ? [] : [['Frames drawn in three seconds, paused and still', String(still), '0', still === 0]])
  ];
  const wide = Math.max(...rows.map((row) => row[0].length));
  for (const [what, value, target, pass] of rows) {
    console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${what.padEnd(wide)}  ${value.padEnd(24)} ${target}`);
    failed ||= !pass;
  }
  console.log(
    `  ${frames} frames of the page, ${played.drew} of them drawn by the stage; the middle one came ${sorted[Math.floor(frames / 2)].toFixed(1)} ms after the one before, and one in a hundred ${sorted[Math.floor(frames * 0.99)].toFixed(1)} ms or more.`
  );
  const each = (seconds) => ((1000 * seconds) / frames).toFixed(1);
  console.log(
    `  The page's own thread worked ${each(after.work - before.work)} ms for each frame: ${each(after.script - before.script)} ms of it script, ${each(after.layout - before.layout)} ms laying the page out.`
  );
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
process.exit(failed ? 1 : 0);
