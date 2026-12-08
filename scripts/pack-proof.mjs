// Shows that packing a sleeper's files does not change what is seen. For each of the six standard
// shots it takes four pictures: three of the sleeper as built, and one of the sleeper as packed.
// Pictures of the same files say how much the renderer itself differs from one drawing to the
// next: the most that any two of the three differ. The packed sleeper may differ from the built
// one by no more than that: it is set against whichever of the three it is nearest to.
//
// For each shot it writes one sheet: as built, as packed, and where the two differ, made sixteen
// times as plain. It prints, for each, how many pixels differ and by how much at most.
//
//   npm run pack:proof -- --sleeper sam --out some/folder
//   npm run pack:proof -- --sleeper sam --out some/folder --only eyes
//   npm run pack:proof -- --sleeper sam --out some/folder --trial name     a trial of "npm run pack -- --trial name"
//
// The renderer is not the same to the pixel from one drawing to the next: a few dozen pixels of a
// picture's 1.3 million, in one or two places, differ between two drawings of the same files. So
// "the same" is: no further from the built sleeper than the built sleeper is from itself, give
// or take two levels of 255 and thirty-two pixels.
//
// It exits with 1 if any shot of the packed sleeper differs by more than that.

import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

/** How much further from the built sleeper than the built sleeper is from itself the packed one may be, and still be the same: levels of 255, and pixels. */
const UNSEEN = { levels: 2, pixels: 32 };
/** The six standard shots, by the names the look page knows them by. */
const SIX = ['fitting-room', 'band', 'eyes', 'bed-at-night', 'sleeping-face', 'face-at-dawn'];

const { values } = parseArgs({
  options: { sleeper: { type: 'string', default: 'sam' }, out: { type: 'string' }, only: { type: 'string' }, trial: { type: 'string' } }
});
if (!values.out) {
  console.error('Say where the sheets go: --out folder');
  process.exit(2);
}
await mkdir(values.out, { recursive: true });

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: Boolean(process.env.HEADLESS)
});

/** How two pictures of the same size differ, and a sheet of the two with their difference beside them. Worked out in a page, which can read a picture. */
const compared = (page, before, after) =>
  page.evaluate(
    async ([one, other]) => {
      const read = async (data) => {
        const picture = new Image();
        picture.src = `data:image/png;base64,${data}`;
        await picture.decode();
        return picture;
      };
      const [first, second] = [await read(one), await read(other)];
      const [wide, tall] = [first.width, first.height];
      const sheet = Object.assign(document.createElement('canvas'), { width: 3 * wide + 16, height: tall });
      const pen = sheet.getContext('2d', { willReadFrequently: true });
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, sheet.width, tall);
      pen.drawImage(first, 0, 0);
      pen.drawImage(second, wide + 8, 0);
      const [a, b] = [pen.getImageData(0, 0, wide, tall).data, pen.getImageData(wide + 8, 0, wide, tall).data];
      const apart = pen.createImageData(wide, tall);
      let [different, most, sum] = [0, 0, 0];
      for (let at = 0; at < a.length; at += 4) {
        const by = Math.max(Math.abs(a[at] - b[at]), Math.abs(a[at + 1] - b[at + 1]), Math.abs(a[at + 2] - b[at + 2]));
        if (by) different += 1;
        most = Math.max(most, by);
        sum += by;
        const shown = Math.min(255, by * 16);
        apart.data.set([shown, shown, shown, 255], at);
      }
      pen.putImageData(apart, 2 * wide + 16, 0);
      return { pixels: wide * tall, different, most, mean: sum / (wide * tall), sheet: sheet.toDataURL('image/png').split(',')[1] };
    },
    [before.toString('base64'), after.toString('base64')]
  );

let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const desk = await browser.newPage();
  const shot = async (asset, name) => {
    await page.goto(`${origin}/look.html?shot=${name}&asset=${asset}`);
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
    // Half a second, and a frame after it: what is kept is what stays on the screen once everything has come to rest.
    await page.waitForTimeout(500);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return page.screenshot();
  };
  // The sleeper as the site is sent it, or as a trial of the pack step packed it.
  const [built, sent] = [
    `built/sleepers/${values.sleeper}/sleeper.gltf`,
    values.trial ? `trial/${values.trial}/${values.sleeper}/sleeper.gltf` : `sleepers/${values.sleeper}/sleeper.gltf`
  ];
  console.log(`${values.sleeper}: as built against as packed, and against itself. Pixels that differ, and by how much at most, of 255.\n`);
  for (const name of SIX) {
    if (values.only && !name.includes(values.only)) continue;
    const same3 = [await shot(built, name), await shot(built, name), await shot(built, name)];
    const packed = await shot(sent, name);
    const worse = (one, other) => (other.most > one.most || (other.most === one.most && other.different > one.different) ? other : one);
    const better = (one, other) => (worse(one, other) === one ? other : one);
    // How far the same files are from themselves, at most; and how far the packed ones are from the nearest of them.
    const pairs = [
      await compared(desk, same3[0], same3[1]),
      await compared(desk, same3[0], same3[2]),
      await compared(desk, same3[1], same3[2])
    ];
    const against = [
      await compared(desk, same3[0], packed),
      await compared(desk, same3[1], packed),
      await compared(desk, same3[2], packed)
    ];
    const [floor, change] = [pairs.reduce(worse), against.reduce(better)];
    await writeFile(`${values.out}/${name}.png`, Buffer.from(change.sheet, 'base64'));
    const said = (found) =>
      found.different ? `${found.different} (${((100 * found.different) / found.pixels).toFixed(3)} %), at most ${found.most}` : 'none';
    // No more apart than the same files are from themselves, give or take what is not seen.
    const same = change.most <= floor.most + UNSEEN.levels && change.different <= floor.different + UNSEEN.pixels;
    failed ||= !same;
    console.log(
      `  ${same ? 'SAME   ' : 'CHANGED'}  ${name.padEnd(14)} packed: ${said(change).padEnd(34)} the same files against themselves: ${said(floor)}`
    );
  }
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
process.exit(failed ? 1 : 0);
