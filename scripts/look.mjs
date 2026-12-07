// Takes pictures of built assets in the real renderer: opens the look page in Chrome at each
// address of a list of shots and saves what it draws.
//
//   npm run look -- --out folder            the shots of the list below
//   npm run look -- --out folder --webgl    the same, drawn with WebGL 2
//   HEADLESS=1 npm run look -- --out folder
//
// The pictures are for judging the assets and are kept wherever --out says: they are not part of
// the repository.

import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

/** What is looked at, by name: each is an address of the look page. */
const SHOTS = {
  'head-three-quarter': 'asset=spike/head.glb',
  'head-front': 'asset=spike/head.glb&view=0,0,0.6',
  'head-eyes-left': 'asset=spike/head.glb&view=0,0,0.42&gaze=25,0',
  'head-eyes-up-right': 'asset=spike/head.glb&view=0,0,0.42&gaze=-20,15',
  'head-wink': 'asset=spike/head.glb&view=10,0,0.5&face=wink_left:1',
  'head-surprise': 'asset=spike/head.glb&view=-20,4,0.6&face=surprise:1',
  'head-turned': 'asset=spike/head.glb&view=0,4,0.7&turn=35,-8&face=happy:0.8'
};

const { values } = parseArgs({
  options: { out: { type: 'string' }, webgl: { type: 'boolean', default: false }, only: { type: 'string' } }
});
if (!values.out) {
  console.error('Say where the pictures go: --out folder');
  process.exit(2);
}
await mkdir(values.out, { recursive: true });

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const said = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') said.push(message.text());
  });
  page.on('pageerror', (error) => said.push(String(error)));
  for (const [name, address] of Object.entries(SHOTS)) {
    if (values.only && !name.includes(values.only)) continue;
    said.length = 0;
    await page.goto(`${origin}/look.html?${address}${values.webgl ? '&webgl=1' : ''}`);
    try {
      await page.locator('body[data-ready]').waitFor({ timeout: 30_000 });
    } catch {
      console.log(`${name}: nothing was drawn. ${said.join(' | ')}`);
      failed = true;
      continue;
    }
    // A frame after the first, so that what is saved is what stays on the screen.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const backend = await page.locator('body').getAttribute('data-ready');
    await page.screenshot({ path: `${values.out}/${name}${values.webgl ? '-webgl' : ''}.png` });
    console.log(`${name}: drawn with ${backend}${said.length ? `. The page said: ${said.join(' | ')}` : ''}`);
    if (said.length) failed = true;
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
process.exit(failed ? 1 : 0);
