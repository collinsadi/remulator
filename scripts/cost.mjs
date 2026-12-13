// What a frame costs: the built site in Chrome on this machine's own GPU, in a window of
// 1440 × 900 at two device pixels for each CSS pixel. The stage is kept drawing, as it does while
// a night plays, and the GPU's own time for its frames is read back: every pass of each, the
// shadows' among them. Beside it, how far apart the frames came. Each room is measured from each
// of the camera's places, the bedroom at four hours of a night, and the rat's cage lit and dark.
//
// A GPU that is asked for one frame now and then runs slowly to save power, and the time it then
// takes says little: so the stage is kept drawing for a while before anything is counted. And a
// laptop that has been working is slower than one that has not: the stage then draws fewer
// pixels, and each line says how many it had come to.
//
//   npm run cost            build, open the site in Chrome, print the table
//   HEADLESS=1 npm run cost

import { chromium } from 'playwright-core';
import { preview } from 'vite';

/** A frame every sixtieth of a second has this long, in milliseconds. */
const BUDGET = 1000 / 60;
/** For how long the stage draws before anything is counted, and for how long it is then counted, in milliseconds. */
const WARM = 1500;
const COUNTED = 3000;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
/** The Studio stands a folder down from the site's first page. */
const studio = `${origin}/studio/`;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`${studio}?measure`);
  await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });

  /** What holds the scene being measured: the people's stage, and then the rat's cage. */
  let scene = '[data-stage]';
  /** Waits until the stage has drawn nothing for a while: the camera and the light have come to rest. */
  const atRest = async () => {
    let before = -1;
    for (let tries = 0; tries < 40; tries += 1) {
      const now = await page.evaluate((holder) => document.querySelector(`${holder} canvas[data-own-context]`).stage.framesDrawn, scene);
      if (now === before) return;
      before = now;
      await page.waitForTimeout(400);
    }
  };

  /**
   * The GPU's time for a frame while the stage draws one after another, and how the frames came:
   * the mean of the time between them, and the share of them that came late by half a frame or more.
   */
  const frame = () =>
    page.evaluate(
      async ([warm, counted, budget, holder]) => {
        const stage = document.querySelector(`${holder} canvas[data-own-context]`).stage;
        const wait = (ms) => new Promise((done) => setTimeout(done, ms));
        stage.setMotion(true);
        await wait(warm);
        const at = [];
        const stop = stage.onFrame(() => at.push(performance.now()));
        // The renderer tells the time of the frame it drew last: asked ten times a second, and the middle answer kept.
        const took = [];
        for (const until = performance.now() + counted; performance.now() < until;) {
          await wait(100);
          const time = await stage.gpuTime();
          if (time !== null) took.push(time);
        }
        stop();
        stage.setMotion(false);
        took.sort((a, b) => a - b);
        const apart = at.slice(1).map((time, place) => time - at[place]);
        return {
          gpu: took.length ? took[Math.floor(took.length / 2)] : null,
          apart: apart.reduce((sum, one) => sum + one, 0) / Math.max(1, apart.length),
          late: apart.filter((one) => one > 1.5 * budget).length / Math.max(1, apart.length),
          // The stage draws fewer pixels when its frames come late: how many it had come to by the end.
          pixels: stage.showing.pixels
        };
      },
      [WARM, COUNTED, BUDGET, scene]
    );

  const rows = [];
  const measure = async (room, what) => {
    await atRest();
    const took = await frame();
    rows.push({ room, what, took });
    const gpu = took.gpu === null ? 'not told' : `${took.gpu.toFixed(1).padStart(5)} ms`;
    const late = took.late > 0 ? `, ${(100 * took.late).toFixed(0)}% of them late` : '';
    console.log(
      `  ${what.padEnd(40)} ${gpu}   frames ${took.apart.toFixed(1)} ms apart${late}, at ${took.pixels.toFixed(2)} device pixels`
    );
  };
  /** Sends the camera to one of its places, where the stage has places, and turns it from there as a hand would. */
  const look = (view, turn) =>
    page.evaluate(
      ([holder, view, turn]) => {
        const stage = document.querySelector(`${holder} canvas[data-own-context]`).stage;
        if (view) stage.setView(view);
        stage.turn(null);
        if (turn) stage.turn(turn);
      },
      [scene, view, turn ?? null]
    );
  const info = await page.evaluate(() => {
    const canvas = document.querySelector('[data-stage] canvas[data-own-context]');
    return { backend: canvas.stage.backend, wide: canvas.width, tall: canvas.height };
  });

  // The fitting room, before the band is fitted: the sitter is still, and nothing else is drawn.
  // A first visit is asked one question before anything else: it is answered as someone new to sleep recordings would.
  await page.locator('[data-first-night="level"] button[data-level="beginner"]').click();
  await page.locator('button[data-sleeper="sam"]').click();
  await page.locator('[data-go-on]').click();
  await page.locator('[data-workbench][data-phase="band"]').waitFor();
  const fitting = await page.evaluate(() => {
    const canvas = document.querySelector('[data-stage] canvas[data-own-context]');
    return `${canvas.width} × ${canvas.height}`;
  });
  console.log(
    `Drawn with ${info.backend}. The time the GPU takes over a frame, while frames are drawn one after another; a frame has ${BUDGET.toFixed(1)} ms.`
  );
  console.log(`\nThe fitting room, ${fitting} pixels`);
  await look('seated');
  await measure('fitting room', 'head and shoulders');
  await look('seated', { near: 0.45 });
  await measure('fitting room', 'the sitter whole');
  await look('eyes');
  await measure('fitting room', 'the eyes');
  await look('eyes', { near: 1.7 });
  await measure('fitting room', 'the eyes, as near as it goes');
  await look('side');
  await measure('fitting room', 'the side of the head');
  await look('seated');

  // Into a night, which is then held still.
  await page.getByRole('button', { name: 'Fit the band' }).click();
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  const slide = page.getByRole('slider', { name: 'Slide to say good night' });
  await slide.focus();
  await page.keyboard.press('End');
  await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
  await page.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom', null, {
    timeout: 15_000
  });
  const guide = page.locator('[data-guide]');
  await guide.getByRole('button', { name: 'Skip the guide' }).click();
  await guide.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Pause' }).click();
  const bedroom = await page.evaluate(() => {
    const canvas = document.querySelector('[data-stage] canvas[data-own-context]');
    return `${canvas.width} × ${canvas.height}`;
  });
  console.log(`\nThe bedroom, ${bedroom} pixels`);
  for (const [name, hour, since] of [
    ['evening, the lamp on', 23, 0],
    ['night', 2, 3 * 3600],
    ['before dawn', 5.9, 6.9 * 3600],
    ['morning', 7, 8 * 3600]
  ]) {
    await page.evaluate(
      ([hour, since]) => document.querySelector('[data-stage] canvas[data-own-context]').stage.setClock({ hour, since }),
      [hour, since]
    );
    for (const [view, says] of [
      ['bed', 'the bed'],
      ['face', 'the face'],
      ['shoulder', 'over the shoulder']
    ]) {
      await look(view);
      await measure('bedroom', `${name}: ${says}`);
    }
  }
  await look('bed');

  // The rat's cage, on its own bench, chosen as a visitor chooses it: lit, from nearer, and in the dark by the red lamp.
  await page.locator('[data-dock] [data-action="sleeper"]').click();
  await page.getByRole('dialog', { name: 'Sleeper' }).locator('[data-rat-card]').click();
  await page.locator('[data-cage="live"]').waitFor({ timeout: 30_000 });
  scene = '[data-cage]';
  const cage = await page.evaluate(() => {
    const canvas = document.querySelector('[data-cage] canvas[data-own-context]');
    return `${canvas.width} × ${canvas.height}`;
  });
  console.log(`\nThe rat's cage, ${cage} pixels`);
  await look(null);
  await measure('cage', 'lit, from its place');
  await look(null, { near: 2 });
  await measure('cage', 'lit, as near as it goes');
  await look(null);
  await page.evaluate(() => document.querySelector('[data-cage] canvas[data-own-context]').stage.setLight(0, true));
  await measure('cage', 'in the dark, by the red lamp');

  const told = rows.filter((row) => row.took.gpu !== null);
  if (told.length === 0) console.log('\nThis browser will not tell the time its GPU takes: only how the frames came was measured.');
  else {
    const worst = told.reduce((most, row) => (row.took.gpu > most.took.gpu ? row : most));
    console.log(`\nThe dearest: ${worst.room}, ${worst.what}, ${worst.took.gpu.toFixed(1)} ms.`);
  }
  const late = rows.filter((row) => row.took.late > 0.01);
  console.log(
    late.length ? `Frames came late in: ${late.map((row) => `${row.room}, ${row.what}`).join('; ')}.` : 'No frame came late anywhere.'
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
