// Makes the picture a link to the site is shown with (app/public/social.jpg, 1200 × 630) and the one for
// the repository's own page (docs/images/social-preview.jpg, 1280 × 640), from the built site in Chrome:
// a sleeper asleep, up close, over a strip of that moment's own traces, with the name and one line.
// The moment is found by rule in the night, so the pictures are the same each time they are made.
//
//   npm run social            build, open the Studio in Chrome, write both pictures
//   HEADLESS=1 npm run social

import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { createNight } from '@remulator/engine';
import { linkOf } from '../app/src/session/link.ts';
import { configOf, firstSetup, withSleeper } from '../app/src/session/setup.ts';

/** Who is pictured: one of the six, on the ordinary night a first visit opens on. */
const WHO = 'kai';
/** The pictures: where each goes, and its size. */
const PICTURES = [
  { path: 'app/public/social.jpg', width: 1200, height: 630 },
  { path: 'docs/images/social-preview.jpg', width: 1280, height: 640 }
];
/** What is written on them. */
const WORDS = {
  name: 'Remulator',
  lines: ['A simulated night of sleep,', 'as a headband records it.'],
  where: 'remulator.duetdreaming.com'
};
/** The window the scene is pictured in, and how many device pixels are drawn for each of its own. */
const [WIDTH, HEIGHT, SCALE] = [1440, 900, 2];

// The moment pictured: a minute and a half into the first deep sleep of the night that lasts three minutes or more.
const setup = withSleeper(firstSetup(), WHO);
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

try {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE });
  // Someone who reads sleep recordings and has been here before, with the scene at its finest.
  await context.addInitScript(() => {
    localStorage.setItem('remulator:level', 'expert');
    localStorage.setItem('remulator:visited', 'yes');
    localStorage.setItem('remulator:tier', JSON.stringify({ tier: 'finest', by: 'chosen' }));
  });
  const page = await context.newPage();
  await page.goto(`${origin}/studio/${linkOf(setup)}`);
  await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
  const stage = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing);
  await page.waitForFunction(
    (who) => {
      const showing = document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.showing;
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
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.mouse.move(WIDTH / 2, 8);

  // The camera's place at the face, and the scene come to rest.
  for (let press = 0; press < 8 && (await stage()).view !== 'face'; press += 1) {
    await page.locator('[data-bar] [data-action="look"]').click();
    await page.waitForTimeout(300);
  }
  if ((await stage()).view !== 'face') throw new Error('The camera did not come to the face.');
  await page.waitForTimeout(4000);

  // That moment's page of traces, as the Studio draws it: white lines on its own dark ground.
  const traces = (await page.locator('[data-trace-deck] canvas').first().screenshot({ type: 'png' })).toString('base64');

  for (const { path, width, height } of PICTURES) {
    const base64 = await page.evaluate(
      async ({ width, height, traces, words }) => {
        const canvas = document.querySelector('[data-stage] canvas[data-own-context]');
        const scene = await createImageBitmap(await canvas.stage.capture('image/png'));
        const strip = await createImageBitmap(
          new Blob([Uint8Array.from(atob(traces), (character) => character.charCodeAt(0))], { type: 'image/png' })
        );
        const family = '"Inter Tight Variable", system-ui, sans-serif';
        await Promise.all([document.fonts.load(`300 72px ${family}`), document.fonts.load(`500 30px ${family}`)]);

        const picture = new OffscreenCanvas(width, height);
        const pen = picture.getContext('2d');
        const unit = height / 630;

        // The sleeper, up close: head and shoulders across about half the picture, the head right of the middle.
        const each = scene.width / canvas.clientWidth;
        const subject = canvas.stage.subject();
        const box = {
          left: subject.left * each,
          top: subject.top * each,
          right: subject.right * each,
          bottom: subject.bottom * each
        };
        const cropWidth = Math.min(scene.width, Math.max((box.right - box.left) / 0.5, width));
        const cropHeight = (cropWidth * height) / width;
        const [middleX, middleY] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
        const cropX = Math.max(0, Math.min(scene.width - cropWidth, middleX - cropWidth * 0.66));
        const cropY = Math.max(0, Math.min(scene.height - cropHeight, middleY - cropHeight * 0.42));
        pen.drawImage(scene, cropX, cropY, cropWidth, cropHeight, 0, 0, width, height);

        // Shade under the words and under the traces, so that both are read over any part of the room.
        const side = pen.createLinearGradient(0, 0, width * 0.62, 0);
        side.addColorStop(0, 'rgb(6 8 12 / 0.9)');
        side.addColorStop(0.55, 'rgb(6 8 12 / 0.55)');
        side.addColorStop(1, 'rgb(6 8 12 / 0)');
        pen.fillStyle = side;
        pen.fillRect(0, 0, width, height);
        const foot = pen.createLinearGradient(0, height * 0.6, 0, height);
        foot.addColorStop(0, 'rgb(6 8 12 / 0)');
        foot.addColorStop(1, 'rgb(6 8 12 / 0.88)');
        pen.fillStyle = foot;
        pen.fillRect(0, 0, width, height);

        // The traces: two of the band's rows across the foot, without their labels, their dark ground let through,
        // fading upward and running off the picture's lower edge.
        const band = new OffscreenCanvas(width, Math.round(160 * unit));
        const ink = band.getContext('2d');
        ink.drawImage(
          strip,
          strip.width * 0.09,
          strip.height * 0.24,
          strip.width * 0.91,
          strip.height * 0.52,
          0,
          0,
          band.width,
          band.height
        );
        const fade = ink.createLinearGradient(0, 0, 0, band.height);
        fade.addColorStop(0, 'rgb(0 0 0 / 0)');
        fade.addColorStop(0.35, 'rgb(0 0 0 / 1)');
        fade.addColorStop(1, 'rgb(0 0 0 / 1)');
        ink.globalCompositeOperation = 'destination-in';
        ink.fillStyle = fade;
        ink.fillRect(0, 0, band.width, band.height);
        pen.globalCompositeOperation = 'screen';
        pen.globalAlpha = 0.8;
        pen.drawImage(band, 0, height - band.height);
        pen.globalCompositeOperation = 'source-over';
        pen.globalAlpha = 1;

        // The mark and the name.
        const [left, top, tile] = [64 * unit, 60 * unit, 44 * unit];
        pen.save();
        pen.translate(left, top);
        pen.scale(tile / 30, tile / 30);
        pen.fillStyle = '#ffffff';
        pen.beginPath();
        pen.roundRect(0, 0, 30, 30, 8);
        pen.fill();
        pen.translate(3, 8);
        pen.fillStyle = '#0c0c0d';
        pen.fill(
          new Path2D(
            'M.55 5.73C.55 2.93 5.45 1.23 12 1.23s11.45 1.7 11.45 4.5c0 4.63-2.72 8.04-6.4 8.04-2.25 0-3.48-1.84-5.05-3.2-1.57 1.36-2.8 3.2-5.05 3.2-3.68 0-6.4-3.41-6.4-8.04Z'
          )
        );
        pen.strokeStyle = '#db8058';
        pen.lineWidth = 1.36;
        pen.lineCap = 'round';
        pen.stroke(new Path2D('M3.41 5.25c3.48-1.5 13.7-1.5 17.18 0'));
        pen.restore();
        pen.fillStyle = '#ffffff';
        pen.textBaseline = 'middle';
        pen.font = `500 ${30 * unit}px ${family}`;
        pen.fillText(words.name, left + tile + 16 * unit, top + tile / 2 + unit);

        // The line, large, and where the site is.
        pen.textBaseline = 'alphabetic';
        pen.font = `300 ${70 * unit}px ${family}`;
        pen.letterSpacing = `${-2.2 * unit}px`;
        words.lines.forEach((line, which) => pen.fillText(line, left - 3 * unit, (268 + which * 78) * unit));
        pen.letterSpacing = '0px';
        pen.fillStyle = 'rgb(255 255 255 / 0.72)';
        pen.font = `400 ${26 * unit}px ${family}`;
        pen.fillText(words.where, left, 420 * unit);

        const bytes = new Uint8Array(await (await picture.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(binary);
      },
      { width, height, traces, words: WORDS }
    );
    const file = Buffer.from(base64, 'base64');
    await mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true });
    await writeFile(path, file);
    console.log(`${path}: ${width} × ${height}, ${(file.length / 1000).toFixed(0)} kB.`);
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
