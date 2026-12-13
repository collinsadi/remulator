// Brings the page policy up to date with what the built pages really carry.
//
// The glass kit adds its styles to the page as inline blocks. The policy allows a block only by
// the hash of its exact contents, so this opens each built page, reads every such block, and
// writes their hashes down. It then writes the host's configuration from the same policy.
//
//   npm run policy     build the pages, collect the hashes, write both files, build again

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import * as prettier from 'prettier';
import { preview } from 'vite';

/** The pages that carry the glass kit: the Studio, and the page that measures the glass where it is built. */
const PAGES = ['/studio/', '/bench.html?glass=live'].filter((page) => page === '/studio/' || existsSync('app/dist/bench.html'));

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
});

const blocks = new Set();
try {
  for (const path of PAGES) {
    const page = await browser.newPage();
    await page.goto(origin + path);
    await page.locator('[data-stage="live"], [data-stage="still"]').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    const collect = async () => {
      for (const text of await page.evaluate(() => [...document.querySelectorAll('style')].map((style) => style.textContent)))
        blocks.add(text);
    };
    await collect();
    // A sheet brings controls of its own, and their styles with them: each is opened in turn.
    if (path === '/studio/') {
      // A first visit is asked its level, then goes through its three steps, which bring controls of their own. (An
      // expert's night is not guided, so nothing stands over the dock.)
      await page.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
      await page.locator('button[data-level="expert"]').click();
      await page.locator('[data-first-night="sleeper"]').waitFor({ timeout: 30_000 });
      await page.locator('button[data-sleeper="sam"]').click();
      await page.locator('[data-go-on]').click();
      await page.getByRole('button', { name: 'Fit the band' }).click();
      await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      await collect();
      await page.getByRole('slider', { name: 'Slide to say good night' }).focus();
      await page.keyboard.press('End');
      await page.locator('[data-dock]').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      await collect();
      for (const name of ['Sleeper', 'Band', 'Night', 'Neurons', 'Settings']) {
        await page.getByRole('button', { name, exact: true }).click();
        const sheet = page.getByRole('dialog', { name });
        await sheet.waitFor();
        // A sheet in parts shows one at a time: each is looked at, and the first is left showing.
        const parts = sheet.getByRole('radiogroup', { name: 'What the sheet shows' }).getByRole('radio');
        for (let part = (await parts.count()) - 1; part >= 0; part -= 1) {
          await parts.nth(part).click();
          const folded = sheet.getByRole('button', { name: 'More', expanded: false });
          if (await folded.count()) await folded.click();
          await page.waitForTimeout(500);
          await collect();
        }
        const more = sheet.getByRole('button', { name: 'More', expanded: false });
        if (await more.count()) await more.click();
        await page.waitForTimeout(500);
        await collect();
        await page.keyboard.press('Escape');
        await sheet.waitFor({ state: 'detached' });
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}

const hashes = [...blocks].map((text) => `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`).sort();
const about = 'Hashes of the style blocks the glass kit adds to the page. Written by `npm run policy`; never edited by hand.';
// As the formatter writes it, which the check holds it to: one hash fits on one line.
const where = 'app/policy.style-hashes.json';
await writeFile(
  where,
  await prettier.format(JSON.stringify({ about, hashes }), { ...(await prettier.resolveConfig(where)), filepath: where })
);

// Read the policy only now, so it carries the hashes just written.
const { hostConfiguration } = await import(`../app/policy.ts?now=${Date.now()}`);
await writeFile('vercel.json', `${JSON.stringify(hostConfiguration(), null, 2)}\n`);

console.log(`${hashes.length} style block${hashes.length === 1 ? '' : 's'} allowed by hash; vercel.json written.`);
