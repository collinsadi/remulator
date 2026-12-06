// An end-to-end run of the built site in Chrome.
//
//   npm run e2e                         build, then run
//   SCREENSHOTS=some-folder npm run e2e also keep a picture of the page at each of the three sizes
//   HEADED=1 npm run e2e                show the browser while it runs
//   CHROME_PATH=/path/to/chrome         use a particular Chrome
//
// It fails on any console error or warning, and on any request to another origin.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { contentSecurityPolicy } from '../app/policy.ts';

const SIZES = [
  [1440, 900],
  [1280, 720],
  [390, 844]
];
const shots = process.env.SCREENSHOTS;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: !process.env.HEADED
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();

// Everything the page says and asks for is kept, to be checked at the end.
const problems = [];
const requested = new Set();
page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`));
page.on('pageerror', (error) => problems.push(String(error)));
page.on('request', (request) => requested.add(new URL(request.url()).origin));

async function step(name, run) {
  process.stdout.write(`${name} … `);
  await run();
  console.log('ok');
}

const stage = (target = page) => target.locator('[data-stage]');
const stageInfo = () =>
  page.evaluate(() => {
    const made = document.querySelector('[data-stage] canvas[data-own-context]').stage;
    return { backend: made.backend, frames: made.framesDrawn };
  });

/** How far apart two pictures of the same size are: the mean difference per channel, and the share of pixels that differ plainly. */
async function difference(first, second) {
  const blank = await context.newPage();
  const result = await blank.evaluate(
    async ([a, b]) => {
      const load = async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const [one, two] = [await load(a), await load(b)];
      let sum = 0;
      let plain = 0;
      for (let i = 0; i < one.length; i += 4) {
        const d = Math.max(Math.abs(one[i] - two[i]), Math.abs(one[i + 1] - two[i + 1]), Math.abs(one[i + 2] - two[i + 2]));
        sum += d;
        if (d > 12) plain += 1;
      }
      const pixels = one.length / 4;
      return { sameSize: one.length === two.length, mean: sum / pixels, plainShare: plain / pixels };
    },
    [first.toString('base64'), second.toString('base64')]
  );
  await blank.close();
  return result;
}

try {
  let response;
  await step('The page opens with its mark and its name', async () => {
    response = await page.goto(origin);
    await page.getByText('Remulator', { exact: true }).waitFor();
  });

  await step('The page carries its policy, in the response and in itself', async () => {
    assert.equal(response.headers()['content-security-policy'], contentSecurityPolicy('header'));
    const written = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.equal(written, contentSecurityPolicy('page'));
  });

  await step('A still shows first, and the live scene takes over from it', async () => {
    await stage().waitFor();
    await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    const { backend, frames } = await stageInfo();
    assert.ok(['webgpu', 'webgl2'].includes(backend));
    assert.ok(frames >= 1, 'at least one frame was drawn');
    process.stdout.write(`(${backend}) `);
  });

  await step('The still matches the first live frame', async () => {
    // A second page that never gets the 3D shows the still alone.
    const still = await context.newPage();
    await still.route('**/assets/stage-*.js', (route) => route.abort());
    await still.goto(origin);
    await still.locator('[data-stage="still"]').waitFor({ timeout: 30_000 });
    const before = await still.screenshot();
    await still.close();
    await page.waitForTimeout(900);
    const after = await page.screenshot();
    const { sameSize, mean, plainShare } = await difference(before, after);
    assert.ok(sameSize, 'the two pictures are the same size');
    process.stdout.write(`(mean difference ${mean.toFixed(2)} of 255, ${(plainShare * 100).toFixed(2)}% of pixels plainly different) `);
    assert.ok(mean < 2.5, `the mean difference is small: ${mean.toFixed(2)}`);
    assert.ok(plainShare < 0.01, `few pixels differ plainly: ${(plainShare * 100).toFixed(2)}%`);
  });

  await step('Nothing is drawn while nothing moves', async () => {
    const { frames } = await stageInfo();
    await page.waitForTimeout(1500);
    assert.equal((await stageInfo()).frames, frames);
  });

  await step('Every style block in the page is one the policy allows by its hash', async () => {
    const blocks = await page.evaluate(() => [...document.querySelectorAll('style')].map((style) => style.textContent));
    const allowed = contentSecurityPolicy('header');
    for (const text of blocks) {
      const hash = `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;
      assert.ok(allowed.includes(`'${hash}'`), `a style block is not in the policy: ${text.slice(0, 60)}…`);
    }
  });

  await step('The page holds at three sizes', async () => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `nothing spills sideways at ${width} × ${height}`);
      if (shots) {
        await mkdir(shots, { recursive: true });
        await page.screenshot({ path: `${shots}/${width}x${height}.png` });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step('Nothing went wrong, and nothing went anywhere else', async () => {
    assert.deepEqual(problems, []);
    assert.deepEqual(
      [...requested].filter((visited) => visited !== origin && visited !== 'null'),
      []
    );
  });

  console.log('\nAll steps passed.');
} catch (error) {
  console.log('failed\n');
  console.error(error);
  if (problems.length) console.error('\nThe page reported:\n ', problems.join('\n  '));
  process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
