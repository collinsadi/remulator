// Clips of the sleeper, for judging how the body is drawn: the built site in Chrome, recorded.
//
//   npm run clip -- --out folder                    the rehearsal of body states, seen from the bed and from the face
//   npm run clip -- --out folder --what dream       a stretch of a REM period, close on the face, with the traces
//   HEADLESS=1 npm run clip -- --out folder
//
// The rehearsal is a minute of a body written out by rule (app/tests/rehearsal.ts): the airway
// closes and breaths are fought for until it opens; a dream; a limb that moves; a turn onto a
// side. It is played to the stage of a night that is paused, with the page's panels put away,
// so that what is seen is the sleeper and nothing the rehearsal does not drive. The dream is the
// night itself, played as a clock goes: the eyes move under their lids as the traces of the
// forehead say they do, in the same picture.
//
// The clips are for looking at and are kept wherever --out says: they are not part of the repository.

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { REHEARSAL_SECONDS, rehearsalAt } from '../app/tests/rehearsal.ts';

/**
 * How many moments of the rehearsal are told for each second of it: as many as the frames that are
 * drawn, for an eye's jump is over in three of them. And how long a clip of the dream is, in seconds.
 */
const TOLD = 60;
const DREAM_SECONDS = 20;

const { values } = parseArgs({ options: { out: { type: 'string' }, what: { type: 'string', default: 'rehearsal' } } });
if (!values.out || !['rehearsal', 'dream'].includes(values.what)) {
  console.error('Say where the clips are to be kept, and what of: npm run clip -- --out folder [--what rehearsal|dream]');
  process.exit(2);
}
await mkdir(values.out, { recursive: true });

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
/** The Studio stands a folder down from the site's first page. */
const studio = `${origin}/studio/`;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

/**
 * Records one clip. `play` is given the page once a night is open, and a way to say "from here":
 * the pictures the browser shows from then until `play` is done are kept, each with its moment,
 * and put together as a film that runs as they came.
 */
async function clip(name, play) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(studio);
  await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
  // A first visit is asked one question before anything else: it is answered as someone new to sleep recordings would.
  await page.locator('[data-first-night="level"] button[data-level="beginner"]').click();
  await page.locator('button[data-sleeper="sam"]').click();
  await page.getByRole('button', { name: 'Fit the band' }).click();
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await page.getByRole('slider', { name: 'Slide to say good night' }).focus();
  await page.keyboard.press('End');
  await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
  await page.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom', null, {
    timeout: 15_000
  });
  const guide = page.locator('[data-guide]');
  await guide.getByRole('button', { name: 'Skip the guide' }).click();
  await guide.waitFor({ state: 'detached' });

  const pictures = join(values.out, `${name}-pictures`);
  await rm(pictures, { recursive: true, force: true });
  await mkdir(pictures, { recursive: true });
  const shown = await context.newCDPSession(page);
  const kept = [];
  shown.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(pictures, `${String(kept.length).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    kept.push({ file, at: metadata.timestamp });
    void shown.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
  });
  await play(page, () =>
    shown.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 })
  );
  await shown.send('Page.stopScreencast');
  await context.close();
  if (kept.length < 2) throw new Error(`${name}: the browser showed ${kept.length} pictures`);

  // Each picture is held for as long as it was on show: the film runs as the page did.
  const list = join(pictures, 'list.txt');
  const lines = kept.flatMap((one, place) => [
    `file '${resolve(one.file)}'`,
    `duration ${Math.max(0.001, (kept[place + 1]?.at ?? one.at + 1 / 60) - one.at).toFixed(4)}`
  ]);
  writeFileSync(list, `${[...lines, `file '${resolve(kept.at(-1).file)}'`].join('\n')}\n`);
  const film = join(values.out, `${name}.mp4`);
  const made = spawnSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vsync', 'vfr', '-pix_fmt', 'yuv420p', '-an', film],
    { encoding: 'utf8' }
  );
  const seconds = kept.at(-1).at - kept[0].at;
  if (made.status === 0) {
    await rm(pictures, { recursive: true, force: true });
    console.log(
      `${name}: ${seconds.toFixed(1)} seconds in ${kept.length} pictures (${(kept.length / seconds).toFixed(0)} a second), kept as ${film}`
    );
  } else {
    // No ffmpeg here to make a film of them: the pictures are kept as they came, with the list of how long each was shown.
    console.log(
      `${name}: ${kept.length} pictures kept in ${pictures}${made.stderr ? ` (${made.stderr.trim().slice(0, 160)})` : ' (no ffmpeg was found)'}`
    );
  }
}

try {
  if (values.what === 'rehearsal') {
    const told = Array.from({ length: REHEARSAL_SECONDS * TOLD + 1 }, (_, moment) => rehearsalAt(moment / TOLD));
    for (const place of ['bed', 'face']) {
      await clip(`rehearsal-${place}`, async (page, from) => {
        await page.getByRole('button', { name: 'Pause' }).click();
        // The page's panels are put away, and the names by the band's electrodes with them: the body is what is looked at.
        await page.evaluate(() => {
          for (const panel of document.querySelectorAll('main > :not([data-stage]), [data-band-labels]')) panel.style.display = 'none';
        });
        // The page says once more what part of the window its panels leave free. After that the stage is told: all of it.
        await page.waitForTimeout(600);
        await page.evaluate((place) => {
          const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
          stage.setFree({ top: 0, bottom: 1 });
          // The room is lit as in the morning.
          stage.setClock({ hour: 7, since: 8 * 3600 });
          stage.setView(place);
          stage.setBody(null);
        }, place);
        await page.waitForTimeout(2500);
        await from();
        await page.evaluate(
          ([told, each, seconds]) =>
            new Promise((done) => {
              const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
              const start = performance.now();
              const tick = (now) => {
                const at = (now - start) / 1000;
                stage.setBody(told[Math.min(told.length - 1, Math.round(at * each))]);
                if (at < seconds) requestAnimationFrame(tick);
                else done();
              };
              requestAnimationFrame(tick);
            }),
          [told, TOLD, REHEARSAL_SECONDS]
        );
      });
    }
  } else {
    await clip('dream-face', async (page, from) => {
      // To a REM period in which the sleeper lies on their back, if the night has one among its first: from
      // over the face both eyes are seen then. The camera is at the face, and goes round with a sleeper who turns over.
      await page.getByRole('button', { name: 'Pause' }).click();
      await page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.setView('face'));
      let lies = null;
      for (let period = 0; period < 6 && lies !== 'back'; period += 1) {
        const next = page.getByRole('button', { name: 'Next REM period' });
        if (!(await next.isEnabled().catch(() => false))) break;
        await next.click();
        await page.waitForTimeout(3000);
        lies = await page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.pose);
      }
      await page.evaluate((over) => {
        const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
        // As near as the place allows: the lids are what is looked at. Over the face of one who lies on their back.
        stage.turn(null);
        stage.turn({ round: 0, high: over ? 50 : 0, near: 2.2 });
      }, lies === 'back');
      await page.waitForTimeout(2000);
      await from();
      await page.getByRole('button', { name: 'Play' }).click();
      await page.waitForTimeout(DREAM_SECONDS * 1000);
    });
  }
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
