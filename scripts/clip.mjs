// Clips of the sleeper, for judging how the body is drawn: the built site in Chrome, recorded.
//
//   npm run clip -- --out folder                    the rehearsal of body states, seen from the bed and from the face
//   npm run clip -- --out folder --what dream       a stretch of a REM period, close on the face, with the traces
//   npm run clip -- --out folder --what happens     what happens in a night, as the engine makes it: an apnea and the
//                                                   breath that ends it, a leg, the jaw, a turn, the mask, a sound
//   npm run clip -- --out folder --what happens --only sound
//                                                   those of them whose name holds a word
//   HEADLESS=1 npm run clip -- --out folder
//
// The rehearsal is a minute of a body written out by rule (app/tests/rehearsal.ts): the airway
// closes and breaths are fought for until it opens; a dream; a limb that moves; a turn onto a
// side. It is played to the stage of a night that is paused, with the page's panels put away,
// so that what is seen is the sleeper and nothing the rehearsal does not drive. The dream is the
// night itself, played as a clock goes: the eyes move under their lids as the traces of the
// forehead say they do, in the same picture. What happens is the night too: each clip opens a
// night by its link, a few seconds before a thing the engine made in it (a throat that closes by
// a condition's own doing, or a thing a visitor made happen), and plays through it as a clock goes.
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

const { values } = parseArgs({
  options: { out: { type: 'string' }, what: { type: 'string', default: 'rehearsal' }, only: { type: 'string' } }
});
if (!values.out || !['rehearsal', 'dream', 'happens'].includes(values.what)) {
  console.error('Say where the clips are to be kept, and what of: npm run clip -- --out folder [--what rehearsal|dream|happens]');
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
/**
 * `link`, where it is given, is a night's own link: the page opens on that night, at the moment the
 * link holds, as someone who reads sleep recordings is shown it. Without one the page is opened as
 * a first visit, and taken through its three steps to the night it begins with.
 */
async function clip(name, play, link) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  if (link) await context.addInitScript(() => localStorage.setItem('remulator:level', 'expert'));
  const page = await context.newPage();
  await page.goto(link ? `${studio}${link}` : studio);
  await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
  if (link) {
    await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
  } else {
    // A first visit is asked one question before anything else: it is answered as someone new to sleep recordings would.
    await page.locator('[data-first-night="level"] button[data-level="beginner"]').click();
    await page.locator('button[data-sleeper="sam"]').click();
    await page.locator('[data-go-on]').click();
    await page.getByRole('button', { name: 'Fit the band' }).click();
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await page.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await page.keyboard.press('End');
    await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
  }
  await page.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom', null, {
    timeout: 15_000
  });
  if (!link) {
    const guide = page.locator('[data-guide]');
    await guide.getByRole('button', { name: 'Skip the guide' }).click();
    await guide.waitFor({ state: 'detached' });
  }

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
  } else if (values.what === 'happens') {
    // What is filmed: things the engine made in a night, each from a few seconds before it. A night is opened by
    // its own link at that moment, and played as a clock goes, with the page's panels put away.
    const { linkOf } = await import('../app/src/session/link.ts');
    const { configOf, firstSetup, withCondition, withEvent } = await import('../app/src/session/setup.ts');
    const { createNight } = await import('@remulator/engine');
    const still = (night, from, to) => night.events({ from, to }, ['position-change', 'movement']).length === 0;
    /** A moment of settled sleep on the back with nothing else about to happen: where a thing is made to happen. */
    const settled = (night, after) => {
      const { stages } = night.timeline();
      for (let at = after; at + 60 < night.duration; at += 30) {
        const epoch = Math.floor(at / 30);
        if (stages[epoch] !== 'N2' || stages[epoch + 1] !== 'N2') continue;
        if (night.body(at).position !== 'back' || !still(night, at - 60, at + 40)) continue;
        if (night.events({ from: at - 5, to: at + 25 }, ['arousal', 'awakening', 'apnea', 'hypopnea']).length > 0) continue;
        return at + 8;
      }
      throw new Error('The night has no settled sleep on the back to film.');
    };
    const films = [];
    // A throat that closes of itself, in a sleeper whose breath stops: for twenty seconds or more, opened by an arousal.
    const ill = withCondition(firstSetup(), 'obstructive-apnea', 1);
    const illNight = createNight(configOf(ill));
    const apnea = illNight
      .events({ from: 1800, to: illNight.duration }, ['apnea'])
      .find(
        (one) =>
          one.duration >= 20 &&
          one.values.aroused === 1 &&
          illNight.body(one.start).position === 'back' &&
          still(illNight, one.start - 30, one.start + one.duration + 20)
      );
    if (!apnea) throw new Error('The night has no apnea of twenty seconds on the back to film.');
    for (const place of ['bed', 'face'])
      films.push({ name: `apnea-${place}`, setup: ill, from: apnea.start - 6, seconds: apnea.duration + 18, place });
    // Things made to happen in an ordinary night, as a visitor makes them: each is an event of the night itself.
    const plain = firstSetup();
    const night = createNight(configOf(plain));
    const at = settled(night, 3600);
    for (const [name, kind, place, seconds] of [
      ['leg', 'leg-kick', 'bed', 10],
      ['jaw', 'teeth-grinding', 'face', 14],
      ['talking', 'sleep-talking', 'face', 12],
      ['turn', 'roll-over', 'bed', 14],
      ['mask-face', 'cpap-on', 'face', 8],
      ['mask-bed', 'cpap-on', 'bed', 8]
    ])
      films.push({ name, setup: withEvent(plain, { kind, at }), from: at - 3, seconds, place });
    // A sound, with the head looked into from over the sleeper's shoulder. Twice: at a moment where it calls up a
    // K-complex, which crosses the cortex from the front, and at one where it arouses the sleeper, and the alpha
    // rhythm comes back for the length of the arousal. Which it does is the engine's to say: moments are tried in turn.
    const { HEARD } = await import('@remulator/engine');
    const heardAs = (outcome, after) => {
      for (let from = after; from + 600 < night.duration;) {
        const tried = settled(night, from);
        const heard = createNight(configOf(withEvent(plain, { kind: 'sound', at: tried, loudnessDb: 65 })));
        if (heard.events({ from: tried, to: tried + 4 }, ['cue'])[0]?.values.outcome === outcome) return tried;
        from = tried + 30;
      }
      throw new Error('No moment of the night answers a sound that way.');
    };
    for (const [name, outcome] of [
      ['sound-k-complex', HEARD.kComplex],
      ['sound-arousal', HEARD.arousal]
    ]) {
      const heard = heardAs(outcome, 3600);
      films.push({
        name,
        setup: withEvent(plain, { kind: 'sound', at: heard, loudnessDb: 65 }),
        from: heard - 3,
        seconds: 9,
        place: 'shoulder',
        inside: true
      });
    }
    for (const film of films) {
      if (values.only && !film.name.includes(values.only)) continue;
      await clip(
        film.name,
        async (page, from) => {
          // The camera at its place, by the page's own button for it.
          const look = page.locator('[data-action="look"]');
          for (let press = 0; press < 3 && (await look.getAttribute('data-looking')) !== film.place; press += 1) await look.click();
          await page.waitForFunction(
            (place) => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.view === place,
            film.place,
            { timeout: 10_000 }
          );
          if (film.inside) await page.locator('[data-action="inside"]').click();
          // The page's panels are put away, and the names by the band's electrodes with them: the body is what is looked at.
          await page.evaluate(() => {
            for (const panel of document.querySelectorAll('main > :not([data-stage]), [data-band-labels]'))
              panel.style.visibility = 'hidden';
          });
          await page.waitForTimeout(600);
          await page.evaluate((inside) => {
            const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
            stage.setFree({ top: 0, bottom: 1 });
            // Looked into, the head is seen from nearer: the cortex is what is looked at.
            if (inside) stage.turn({ near: 2.4 });
          }, Boolean(film.inside));
          await page.waitForTimeout(2500);
          await from();
          // The night is played by the page's own key for it: the clock that moves the traces moves the sleeper.
          await page.keyboard.press('Space');
          await page.waitForTimeout(film.seconds * 1000);
        },
        linkOf(film.setup, { time: film.from })
      );
    }
    console.log(
      `The apnea is ${apnea.duration.toFixed(0)} seconds from second ${apnea.start.toFixed(0)} of a night with severe sleep apnea; the rest are made at second ${at} of the first night.`
    );
  } else {
    // What is filmed: the twenty seconds of REM, lying on the back, in which the eyes move the most. They are found
    // by asking the engine for the night the page opens on, and reached with the transport's own keys, which go by
    // half minutes. A REM period begins with the eyes still: its first seconds would show nothing.
    const { configOf, firstSetup } = await import('../app/src/session/setup.ts');
    const { createNight } = await import('@remulator/engine');
    const night = createNight(configOf(firstSetup()));
    let dream = { at: -1, moved: 0, movements: 0 };
    for (let at = 0; at + DREAM_SECONDS < night.duration; at += 30) {
      const body = night.body(at + 1);
      if (body.stage !== 'R' || body.position !== 'back') continue;
      // And lying still on the back, from a minute before: a turn in bed would take the camera with it.
      if (night.body(Math.max(0, at - 60)).position !== 'back') continue;
      if (night.events({ from: Math.max(0, at - 60), to: at + DREAM_SECONDS }, ['position-change', 'movement']).length > 0) continue;
      const movements = night.events({ from: at + 2, to: at + DREAM_SECONDS }, ['eye-movement']);
      const moved = movements.reduce((sum, movement) => sum + Math.hypot(movement.values.dx, movement.values.dy), 0);
      if (moved > dream.moved) dream = { at, moved, movements: movements.length };
    }
    if (dream.at < 0) throw new Error('The night the page opens on has no REM sleep on the back to film.');
    await clip('dream-face', async (page, from) => {
      await page.getByRole('button', { name: 'Pause' }).click();
      const playhead = page.locator('[data-transport] [role="slider"]');
      await playhead.focus();
      await page.keyboard.press('Home');
      for (let step = 0; step < Math.floor(dream.at / 300); step += 1) await page.keyboard.press('Shift+ArrowRight');
      for (let step = 0; step < (dream.at % 300) / 30; step += 1) await page.keyboard.press('ArrowRight');
      // Nothing is drawn while a paused night is still: so the stage has come to rest when its count of frames stands.
      const drawn = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.framesDrawn);
      const atRest = async () => {
        for (let tries = 0; tries < 60; tries += 1) {
          const before = await drawn();
          await page.waitForTimeout(500);
          if ((await drawn()) === before) return;
        }
        throw new Error('The stage did not come to rest.');
      };
      // The sleeper turns onto their back, if they lay otherwise where the night was left. The film waits until
      // they have: a camera that was turned by hand is put back when a turn in bed ends.
      await page.waitForFunction(
        () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.pose === 'back',
        null,
        {
          timeout: 20_000
        }
      );
      await atRest();
      // The camera at the face, by the page's own button for it: the page is what tells the stage where to look from.
      const look = page.locator('[data-action="look"]');
      for (let press = 0; press < 3 && (await look.getAttribute('data-looking')) !== 'face'; press += 1) await look.click();
      await page.waitForFunction(
        () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.view === 'face',
        null,
        {
          timeout: 10_000
        }
      );
      await atRest();
      await page.evaluate(() => {
        const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
        // As near as the place allows: the lids are what is looked at. Over the face of one who lies on their back.
        stage.turn(null);
        stage.turn({ round: 0, high: 50, near: 2.2 });
      });
      await atRest();
      const turned = await page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.turned);
      if (!(turned.high > 20)) throw new Error('The camera did not go over the face.');
      await from();
      await page.getByRole('button', { name: 'Play' }).click();
      await page.waitForTimeout(DREAM_SECONDS * 1000);
    });
    // The time of night by the clock: the night begins at its bedtime.
    const [hour, minute] = firstSetup().night.bedtime.split(':').map(Number);
    const clock = (seconds) => new Date((hour * 3600 + minute * 60 + seconds) * 1000).toISOString().slice(11, 19);
    console.log(
      `The dream is ${DREAM_SECONDS} seconds from ${clock(dream.at)} of the night: ${dream.movements} movements of the eyes, ${dream.moved.toFixed(0)} degrees in all.`
    );
  }
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
