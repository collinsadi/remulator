// Makes the two pictures at the head of the README, from the built site in Chrome: a sleeper asleep
// in the bedroom, and a night in the Studio. Both are of one sleeper's ordinary night, in its first
// deep sleep, so they are the same pictures each time they are made.
//
//   npm run pictures            build, open the Studio in Chrome, write docs/images/sleeper.webp and night.webp
//   HEADLESS=1 npm run pictures

import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { createNight } from '@remulator/engine';
import { linkOf } from '../app/src/session/link.ts';
import { configOf, firstSetup, withSleeper } from '../app/src/session/setup.ts';

const OUT = 'docs/images';
/** The window the Studio is pictured in, and how many device pixels are drawn for each of its own. */
const [WIDTH, HEIGHT, SCALE] = [1440, 900, 1.5];
/** How far a picture is pressed: a README's pictures are looked at small, and fetched by everyone who opens it. */
const QUALITY = 0.8;

/** Who is pictured: one of the six, on the ordinary night a first visit opens on. */
const WHO = 'kai';
const setup = withSleeper(firstSetup(), WHO);

// The moment pictured: a minute and a half into the first deep sleep of that night that lasts three minutes or more.
const stages = createNight(configOf(setup)).timeline().stages;
const deep = stages.findIndex((_, epoch) => stages.slice(epoch, epoch + 6).join() === 'N3,N3,N3,N3,N3,N3');
if (deep < 0) throw new Error('The night has no deep sleep to picture.');
const second = (deep + 3) * 30;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

/** A picture as WebP, pressed by the browser itself: nothing else on the machine is needed for it. */
async function pressed(page, png) {
  const base64 = await page.evaluate(
    async ({ data, quality }) => {
      // The picture is handed over as text and read back here: the page fetches nothing for it.
      const png = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
      const image = await createImageBitmap(new Blob([png], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      canvas.getContext('2d').drawImage(image, 0, 0);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    },
    { data: png.toString('base64'), quality: QUALITY }
  );
  return Buffer.from(base64, 'base64');
}

try {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE });
  // Someone who reads sleep recordings and has been here before: the Studio opens on the night, with every tool in reach.
  await context.addInitScript(() => {
    localStorage.setItem('remulator:level', 'expert');
    localStorage.setItem('remulator:visited', 'yes');
  });
  const page = await context.newPage();
  // The night is opened as anyone is sent it: by its link.
  await page.goto(`${origin}/studio/${linkOf(setup)}`);
  await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
  const stage = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing);
  await page.waitForFunction(
    (who) => {
      const showing = document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.showing;
      // The stage names who is seated by the address their files came from.
      return showing?.room === 'bedroom' && (showing.sleeper ?? '').includes(`/sleepers/${who}/`);
    },
    WHO,
    { timeout: 60_000 }
  );

  // To the moment, by the keys of the ribbon: five minutes at a press with Shift, an epoch without.
  const slider = page.locator('[data-transport] [role="slider"]');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let step = 0; step < Math.floor(second / 300); step += 1) await page.keyboard.press('Shift+ArrowRight');
  for (let step = 0; step < (second % 300) / 30; step += 1) await page.keyboard.press('ArrowRight');
  if (Number(await slider.getAttribute('aria-valuenow')) !== second) throw new Error(`The night is not at ${second} s.`);
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
  // Nothing has the focus in a picture, and the camera and the light have come to rest.
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.mouse.move(WIDTH / 2, 8);
  await page.waitForTimeout(4000);

  await mkdir(OUT, { recursive: true });
  const night = await pressed(page, await page.screenshot({ type: 'png' }));
  await writeFile(`${OUT}/night.webp`, night);
  console.log(`${OUT}/night.webp: ${Math.round(WIDTH * SCALE)} × ${Math.round(HEIGHT * SCALE)}, ${(night.length / 1000).toFixed(0)} kB.`);

  // The sleeper alone, from the camera's place at the face: the scene itself, with nothing over it.
  for (let press = 0; press < 8 && (await stage()).view !== 'face'; press += 1) {
    await page.locator('[data-bar] [data-action="look"]').click();
    await page.waitForTimeout(300);
  }
  if ((await stage()).view !== 'face') throw new Error('The camera did not come to the face.');
  await page.waitForTimeout(4000);
  const base64 = await page.evaluate(async () => {
    const blob = await document.querySelector('[data-stage] canvas[data-own-context]').stage.capture('image/webp', 0.86);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  });
  const sleeper = Buffer.from(base64, 'base64');
  await writeFile(`${OUT}/sleeper.webp`, sleeper);
  console.log(`${OUT}/sleeper.webp: ${(sleeper.length / 1000).toFixed(0)} kB.`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
