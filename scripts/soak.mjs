// A night, played: the built site in Chrome on this machine's own GPU, in a window of 1440 × 900
// at two device pixels for each CSS pixel, with the traces open. For a minute, or for ten with
// --long, it counts how far apart the page's frames come, how long the longest piece of work on
// the page's own thread took, how few pixels the stage came down to, and how often a piece of
// glass over the scene was taken down and put up again: glass that is taken down is seen to
// blink. Then the night is paused, and it counts what the stage draws while nothing moves: nothing.
//
// A laptop that has been working is slower than one that has not. A run that is to be believed
// is made on a machine that has been left alone for a while, with nothing else running.
//
//   npm run soak              a minute of a night
//   npm run soak -- --long    ten minutes of one
//   npm run soak -- --plain   with plain controls, and no glass: what the glass costs is the difference
//   npm run soak -- --fitting the fitting room in place of a night: the sitter awake, breathing, the traces running
//   npm run soak -- --rat     a laboratory rat's day in place of a night: its cage, the rat in it breathing as its day goes
//   npm run soak -- --speed 30   the night played at thirty times the speed of a clock
//   npm run soak -- --sleeper maya   another of the six sleepers in the bed: hair worn long costs more to draw than a crop
//   npm run soak -- --size 2560x1440   in a window of another size. The frame's budget is for 1440 × 900:
//                             in a window of another size the rows about frames are told and not judged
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
    fitting: { type: 'boolean', default: false },
    rat: { type: 'boolean', default: false },
    speed: { type: 'string', default: '1' },
    size: { type: 'string', default: '1440x900' },
    sleeper: { type: 'string', default: 'sam' }
  }
});
const seconds = values.long ? 600 : 60;
const [width, height] = values.size.split('x').map(Number);
if (!/^[a-z]+$/.test(values.sleeper)) {
  console.error('A sleeper is named as the cast names them: sam, maya.');
  process.exit(2);
}
if (values.rat && (values.fitting || values.speed !== '1')) {
  console.error('A rat’s day is played at the speed of a clock, on its own bench: not with --fitting or --speed.');
  process.exit(2);
}
if (!(width >= 320 && height >= 320)) {
  console.error('A size is written as 2560x1440.');
  process.exit(2);
}
/** The window the frame's budget is for. In another, how frames come is told and not judged. */
const judged = width === 1440 && height === 900;
// The rat's cage is drawn as the Studio's room is, with as few pixels at the least.
const FLOOR = values.fitting || values.rat ? FLOORS.studio : FLOORS.bedroom;
/** What holds the scene that is played: the people's stage, or the rat's cage. */
const SCENE = values.rat ? '[data-cage]' : '[data-stage]';

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
/** The Studio stands a folder down from the site's first page. */
const studio = `${origin}/studio/`;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

let failed = false;
try {
  // Two device pixels for each CSS pixel, as on a laptop's own screen; one in a window wider than a laptop has, as on a desk monitor.
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width > 1920 ? 1 : 2 });
  // Plain controls are a visitor's choice in Settings, kept by the page: here it is made for them.
  if (values.plain) await page.addInitScript(() => localStorage.setItem('remulator:plain-controls', 'on'));
  await page.goto(studio);
  await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
  const drawn = () => page.evaluate((holder) => document.querySelector(`${holder} canvas[data-own-context]`).stage.framesDrawn, SCENE);

  // Into a night, which plays from its first minute at the speed of a clock.
  // A first visit is asked one question before anything else: it is answered as someone new to sleep recordings would.
  await page.locator('[data-first-night="level"] button[data-level="beginner"]').click();
  await page.locator(`button[data-sleeper="${values.sleeper}"]`).click();
  await page.locator('[data-go-on]').click();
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
  if (values.rat) {
    // The rat, chosen below the six as a visitor chooses it, once a night is under way: its day on its own bench, under
    // its cage, played from lights-on.
    await page.locator('[data-dock] [data-action="sleeper"]').click();
    await page.getByRole('dialog', { name: 'Sleeper' }).locator('[data-rat-card]').click();
    await page.locator('[data-rat-bench]').waitFor({ timeout: 30_000 });
    await page.locator('[data-cage="live"]').waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => document.querySelector('[data-cage] canvas[data-own-context]')?.stage?.showing.rat);
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Play' }).click();
  } else if (!values.fitting) {
    const speed = page.getByRole('button', { name: /^Speed/ });
    for (let turn = 0; turn < 8 && !new RegExp(`^Speed: ${values.speed} times`).test(await speed.getAttribute('aria-label')); turn += 1)
      await speed.click();
    if (!new RegExp(`^Speed: ${values.speed} times`).test(await speed.getAttribute('aria-label'))) {
      console.error(`The night cannot be played at ${values.speed} times: the transport has no such speed.`);
      process.exit(2);
    }
  }
  // The room has come up out of the dark and the lamp has gone out; or the band has settled on the sitter's head.
  await page.waitForTimeout(4000);

  const backend = await page.evaluate((holder) => document.querySelector(`${holder} canvas[data-own-context]`).stage.backend, SCENE);
  const what = values.rat
    ? 'a laboratory rat’s day, played,'
    : values.fitting
      ? 'the fitting room, the sitter awake,'
      : `a night, played${values.speed === '1' ? '' : ` at ${values.speed} times`}`;
  console.log(
    `Drawn with ${backend}. ${seconds} seconds of ${what} with the traces open${values.plain ? ', and plain controls' : ''}, in a window of ${width} × ${height}.`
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
    ([seconds, holder]) =>
      new Promise((done) => {
        const stage = document.querySelector(`${holder} canvas[data-own-context]`).stage;
        const [gaps, tasks] = [[], []];
        const watch = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) tasks.push(entry.duration);
        });
        watch.observe({ type: 'longtask' });
        // Glass that is ready says so on its host, and takes the word away when it is taken down.
        let downs = 0;
        const glass = new MutationObserver((records) => {
          for (const record of records)
            if (record.target.hasAttribute('data-glass-host') && !record.target.hasAttribute('data-glass-ready')) downs += 1;
        });
        glass.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-glass-ready'] });
        const from = stage.framesDrawn;
        let [last, fewest] = [0, Infinity];
        const start = performance.now();
        const tick = (now) => {
          if (last) gaps.push(now - last);
          last = now;
          fewest = Math.min(fewest, stage.showing.pixels);
          if (now - start < seconds * 1000) return requestAnimationFrame(tick);
          watch.disconnect();
          glass.disconnect();
          done({
            gaps,
            tasks,
            fewest,
            downs,
            pieces: document.querySelectorAll('[data-glass-host]').length,
            drew: stage.framesDrawn - from
          });
        };
        requestAnimationFrame(tick);
      }),
    [seconds, SCENE]
  );

  const after = await spent();

  // Paused, and left to come to rest: what is drawn after that is drawn for nothing. One who sits awake is never still.
  // A rat's day paused holds the rat as it is at the playhead, mid-breath.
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
  // A row that is told and not judged has nothing for its pass: how frames come in a window the budget is not for.
  const told = (pass) => (judged ? pass : null);
  const rows = [
    [
      'Frames in time (at the next refresh: no more than 20 ms apart)',
      `${(100 * inTime).toFixed(1)} %`,
      `at least ${100 * TARGET.inTime} %`,
      told(inTime >= TARGET.inTime)
    ],
    [
      'Frames dropped (25 ms apart or more)',
      `${(100 * dropped).toFixed(2)} %`,
      `under ${100 * TARGET.dropped} %`,
      told(dropped < TARGET.dropped)
    ],
    [
      'Longest piece of work on the page’s thread',
      longest ? `${longest.toFixed(0)} ms, ${played.tasks.length} over 50 ms` : 'none over 50 ms',
      `none over ${TARGET.longest} ms`,
      told(longest <= TARGET.longest)
    ],
    ['Fewest device pixels drawn for one CSS pixel', played.fewest.toFixed(2), `at least ${FLOOR}`, told(played.fewest >= FLOOR - 1e-6)],
    // Glass that is taken down shows its plain stand-in for a frame or two: a blink. Nothing about a night that plays takes glass down.
    [
      'Glass over the scene taken down while it played',
      `${played.downs} times, of ${played.pieces} pieces`,
      '0',
      values.plain ? null : played.downs === 0
    ],
    ...(still === null ? [] : [['Frames drawn in three seconds, paused and still', String(still), '0', still === 0]])
  ];
  const wide = Math.max(...rows.map((row) => row[0].length));
  for (const [what, value, target, pass] of rows) {
    console.log(`  ${pass === null ? 'told' : pass ? 'PASS' : 'FAIL'}  ${what.padEnd(wide)}  ${value.padEnd(24)} ${target}`);
    failed ||= pass === false;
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
