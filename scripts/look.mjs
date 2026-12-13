// Takes pictures of built assets in the real renderer: opens the look page in Chrome at each
// address of a list of shots and saves what it draws.
//
//   npm run look -- --out folder                      the shots of the list below, of the model's middle head
//   npm run look -- --out folder --asset sleepers/sam/head.gltf
//                                                     the same shots of another head
//   npm run look -- --out folder --only sites         those of them whose name holds a word
//   npm run look -- --out folder --webgl              the same, drawn with WebGL 2
//   npm run look -- --out folder --at 'asset=heads/middle.gltf&view=90,0,0.4' --name ear
//                                                     one picture of an address given here
//   npm run look -- --out folder --cage               the shots of the rat's cage: lit, dark, on its receiver, nearer, empty;
//                                                     and of the rat in it near, in each of its poses and at its face
//   HEADLESS=1 npm run look -- --out folder
//
// The pictures are for judging the assets and are kept wherever --out says: they are not part of
// the repository.

import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

/** What is looked at, by name: each is what follows the asset in an address of the look page. */
const SHOTS = {
  'head-three-quarter': '',
  'head-front': 'view=0,0,0.6',
  'head-eyes-left': 'view=0,0,0.42&gaze=25,0',
  'head-eyes-up': 'view=0,0,0.42&gaze=0,30&face=lids_up:1',
  'head-eyes-down': 'view=0,0,0.42&gaze=0,-30&face=lids_down:1',
  'head-asleep': 'view=10,0,0.5&face=eyes_closed:1,mouth_open:0.12',
  'head-eyes-closed-near': 'view=50,5,0.3&aim=0.03,0.30,0.09&face=eyes_closed:1',
  'head-half-closed': 'view=0,0,0.42&face=eyes_closed:0.5',
  'head-mouth-open': 'view=-25,4,0.6&face=eyes_closed:1,mouth_open:1',
  'head-mouth-open-side': 'view=90,0,0.6&face=eyes_closed:1,mouth_open:1',
  'head-frown': 'view=0,4,0.45&face=eyes_closed:1,brow_tension:1',
  'head-clench': 'view=-55,0,0.5&face=eyes_closed:1,jaw_clench:1',
  'head-twitch': 'view=0,0,0.5&face=eyes_closed:1,twitch:1',
  'head-turned': 'view=0,4,0.7&turn=35,-8&face=eyes_closed:1',
  'lid-over-cornea-straight': 'view=30,4,0.2&aim=0.031,0.303,0.10&face=eyes_closed:1&light=raking',
  'lid-over-cornea-left': 'view=30,4,0.2&aim=0.031,0.303,0.10&face=eyes_closed:1&light=raking&gaze=25,0',
  'lid-over-cornea-right': 'view=30,4,0.2&aim=0.031,0.303,0.10&face=eyes_closed:1&light=raking&gaze=-25,0',
  'lid-over-cornea-up': 'view=30,4,0.2&aim=0.031,0.303,0.10&face=eyes_closed:1&light=raking&gaze=0,20',
  'lid-over-cornea-left-without': 'view=30,4,0.2&aim=0.031,0.303,0.10&face=eyes_closed:1&light=raking&gaze=25,0&lids=0',
  'lid-over-cornea-head-turned': 'view=30,4,0.2&aim=0.031,0.303,0.10&face=eyes_closed:1&light=raking&gaze=25,0&turn=12,-6',
  'sites-front': 'sites=1&view=0,8,0.8',
  'sites-left': 'sites=1&view=90,8,0.8',
  'sites-back': 'sites=1&view=180,8,0.8',
  'sites-top': 'sites=1&view=0,82,0.85',
  'sites-behind-the-ear': 'sites=1&view=128,-6,0.36&aim=0.07,0.27,0.015',
  'sites-head-turned': 'sites=1&view=20,10,0.8&turn=40,-10'
};

/**
 * The rat's cage, by name: each is what follows `cage` in an address of the look page. The camera is turned from where
 * the bench puts it, as a hand may turn it: the rat's own shots are as near as a hand may bring it. The rat is curled up
 * asleep in each but where a shot says otherwise.
 */
const CAGE_SHOTS = {
  'cage-lit': '',
  'cage-dark': '&light=0',
  'cage-receiver': '&tether=0',
  'cage-near': '&turn=-12,14,1.9',
  'cage-side': '&turn=58,-10,1',
  'cage-above': '&turn=0,40,1.25',
  'cage-empty': '&rat=none',
  'rat-curled': '&turn=-14,10,2',
  'rat-awake': '&rat=awake&turn=-14,10,2',
  'rat-slack': '&rat=slack&turn=-14,10,2',
  'rat-face': '&rat=awake&turn=-40,4,2',
  'rat-dark': '&light=0&rat=slack&turn=-14,10,2'
};

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    webgl: { type: 'boolean', default: false },
    only: { type: 'string' },
    asset: { type: 'string', default: 'heads/middle.gltf' },
    at: { type: 'string' },
    cage: { type: 'boolean', default: false },
    name: { type: 'string', default: 'shot' }
  }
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
  const listed = values.cage
    ? Object.entries(CAGE_SHOTS).map(([name, rest]) => [name, `cage${rest}`])
    : Object.entries(SHOTS).map(([name, rest]) => [name, `asset=${values.asset}&${rest}`]);
  for (const [name, address] of values.at ? [[values.name, values.at]] : listed) {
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
    const sites = Number(await page.locator('body').getAttribute('data-sites'));
    const band = await page.locator('body').getAttribute('data-band');
    await page.screenshot({ path: `${values.out}/${name}${values.webgl ? '-webgl' : ''}.png` });
    console.log(
      `${name}: drawn with ${backend}${sites ? `, ${sites} sites marked` : ''}${band ? `, a band at ${band}` : ''}${said.length ? `. The page said: ${said.join(' | ')}` : ''}`
    );
    if (said.length) failed = true;
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
process.exit(failed ? 1 : 0);
