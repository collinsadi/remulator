// Draws the poster: the still that shows at once, before the live scene takes over from it.
// It is taken from the live scene itself, so the two match.
//
//   npm run poster          build, open the site in Chrome, write app/public/poster.webp
//   HEADLESS=1 npm run poster

import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

// As wide for its height as the stage's POSTER_ASPECT, at two device pixels for each CSS pixel.
const WIDTH = 1440;
const HEIGHT = 600;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
/** The Studio stands a folder down from the site's first page. */
const studio = `${origin}/studio/`;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2 });
  await page.goto(studio);
  await page.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
  const { backend, base64 } = await page.evaluate(async () => {
    const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
    const blob = await stage.capture('image/webp', 0.86);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { backend: stage.backend, base64: btoa(binary) };
  });
  const image = Buffer.from(base64, 'base64');
  await writeFile('app/public/poster.webp', image);
  console.log(`Poster written: ${WIDTH * 2} × ${HEIGHT * 2}, ${(image.length / 1000).toFixed(1)} kB, drawn with ${backend}.`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
