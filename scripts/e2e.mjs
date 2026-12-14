// An end-to-end run of the built site in Chrome.
//
//   npm run e2e                         build, then run
//   SCREENSHOTS=some-folder npm run e2e also keep a picture of the page at each of its sizes, and of the sleeper at each of six
//   HEADED=1 npm run e2e                show the browser while it runs
//   CHROME_PATH=/path/to/chrome         use a particular Chrome
//   ONLY='Things happen' npm run e2e    run the steps whose names hold these words, and no others: for a step that
//                                       opens a page of its own. It says at the end that it was not the whole run.
//
// It fails on any console error or warning, and on any request to another origin.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { contentSecurityPolicy } from '../app/policy.ts';

const SIZES = [
  [1440, 900],
  [1280, 720],
  [390, 844]
];
/** The sizes of window the sleeper is looked for at: a phone, two laptops, and three monitors of a desk, the last a wide one. */
const SEEN_AT = [
  [390, 844],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440]
];
const shots = process.env.SCREENSHOTS;

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
/** The Studio stands a folder down from the site's first page. */
const studio = `${origin}/studio/`;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: !process.env.HEADED
});
/** Counts the audio contexts a page makes: the page is to make none until it is asked to be heard. */
const countAudio = () => {
  const Real = window.AudioContext;
  window.audioMade = 0;
  if (!Real) return;
  window.AudioContext = class extends Real {
    constructor(...rest) {
      super(...rest);
      window.audioMade += 1;
    }
  };
};
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await context.addInitScript(countAudio);
/**
 * A visitor who has already answered the one question of a first visit. Every page but the
 * first is opened as theirs, so that each step begins where it is about. Left to itself the
 * answer is a beginner's, who has turned single keys on: the three steps of a first night are a
 * beginner's. Where a step needs everything in reach, it is an expert's.
 */
async function visitor(options, level = 'beginner') {
  const theirs = await browser.newContext(options);
  await theirs.addInitScript(countAudio);
  await theirs.addInitScript((level) => {
    try {
      localStorage.setItem('remulator:level', level);
      if (level === 'beginner') localStorage.setItem('remulator:single-keys', 'on');
      // Whoever comes for the first time chooses who sleeps, at either level. An expert's page of a step is opened by
      // someone who has been here before, and is shown the night at once.
      if (level === 'expert') localStorage.setItem('remulator:visited', 'yes');
    } catch {
      // A page that keeps nothing asks its question: no step opens one.
    }
  }, level);
  return theirs;
}
const page = await context.newPage();

// Everything the page says and asks for is kept, to be checked at the end.
const problems = [];
const requested = new Set();
page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`));
page.on('pageerror', (error) => problems.push(String(error)));
page.on('request', (request) => requested.add(new URL(request.url()).origin));

/** The words a step's name has to hold for it to be run, where only some are asked for. */
const only = process.env.ONLY;
async function step(name, run) {
  if (only && !name.includes(only)) return;
  process.stdout.write(`${name} … `);
  await run();
  console.log('ok');
}

/**
 * A stand-in for a model served on this computer: it answers as the OpenAI chat form does, from a
 * script, and keeps every request it was sent. Asked to go somewhere it calls jump_to; asked to move
 * the camera on or to be taken to the fitting room it calls do_action; asked to be shown the bed it
 * calls move_camera; asked to take the sleeper to a dream and show her face it proposes a plan of three steps; asked
 * to set up a first night it proposes the way there as a plan, from who sleeps to good night; asked where the visitor
 * is it says; asked for an older sleeper it proposes the change; told what a tool answered it says so; asked
 * what it can do
 * it answers with a long numbered list, a few characters at a time; asked anything else it brings a
 * number of its own.
 */
async function chatStandIn() {
  const { createServer } = await import('node:http');
  const bodies = [];
  const server = createServer(async (request, response) => {
    const allow = {
      'access-control-allow-origin': request.headers.origin ?? '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST'
    };
    if (request.method === 'OPTIONS') return response.writeHead(204, allow).end();
    if (request.url === '/v1/models')
      return response.writeHead(200, { ...allow, 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = JSON.parse(text);
    bodies.push(body);
    const last = body.messages.at(-1);
    const asked = body.messages.findLast((message) => message.role === 'user')?.content ?? '';
    const pieces = [];
    const say = (content) => pieces.push({ choices: [{ index: 0, delta: { content } }] });
    const call = (name, input) =>
      pieces.push({
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [
                { index: 0, id: `call-${bodies.length}`, type: 'function', function: { name, arguments: JSON.stringify(input) } }
              ]
            }
          }
        ]
      });
    if (last.role === 'tool')
      say(
        asked.startsWith('Make')
          ? 'The sleeper is older now.'
          : asked.startsWith('Move')
            ? 'The camera has moved.'
            : asked.startsWith('Show me')
              ? 'Here is the whole bed, a little nearer.'
              : asked.startsWith('Take me')
                ? 'Here is the fitting room.'
                : asked.startsWith('Take her')
                  ? 'Here she is, in her first dream.'
                  : asked.startsWith('Set up')
                    ? 'Kai is asleep.'
                    : 'This is the night an hour after lights out.'
      );
    else if (asked.startsWith('Go to')) call('jump_to', { t_s: 3600 });
    else if (asked.startsWith('Move')) call('do_action', { action: 'look' });
    else if (asked.startsWith('Show me')) call('move_camera', { place: 'bed', round_deg: 0, up_deg: 0, nearer: 1.25 });
    else if (asked.startsWith('Take me')) call('do_action', { action: 'fitting-room' });
    else if (asked.startsWith('Take her')) {
      const step = { do: 'action', action: 'none', place: 'none', t_s: 0, changes: [] };
      call('propose_plan', {
        steps: [
          { ...step, do: 'go', t_s: 1800 },
          { ...step, action: 'next-rem' },
          { ...step, do: 'camera', place: 'face' }
        ]
      });
    } else if (asked.startsWith('Set up')) {
      const step = { do: 'action', action: 'none', place: 'none', t_s: 0, changes: [] };
      call('propose_plan', {
        steps: [
          { ...step, do: 'change', changes: [{ path: 'sleeper', value: 'kai' }] },
          { ...step, action: 'go-on' },
          { ...step, action: 'fit' },
          { ...step, action: 'good-night' }
        ]
      });
    } else if (asked.startsWith('Where am I')) say('In the fitting room, at the checks.');
    else if (asked.startsWith('Make')) call('propose_changes', { changes: [{ path: 'sleeper.age', value: '70' }] });
    else if (asked.startsWith('What can you do')) {
      const things = [
        'Set the scene',
        'Explain',
        'Find',
        'Go',
        'Tell the dream',
        'Plan cues',
        'Write code',
        'Tutor',
        'Say what is beyond it'
      ];
      const list = `Here is what I can do:\n\n${things.map((thing, i) => `${i + 1}. ${thing}.`).join('\n')}\n`;
      for (const bit of list.match(/[\s\S]{1,4}/g)) say(bit);
    } else say('There were 4321 spindles in this night.');
    pieces.push({
      choices: [
        {
          index: 0,
          delta: {},
          finish_reason: last.role !== 'tool' && /^(Go to|Make|Move|Show me|Take me|Take her|Set up)/.test(asked) ? 'tool_calls' : 'stop'
        }
      ]
    });
    pieces.push({ choices: [], usage: { prompt_tokens: 1200, completion_tokens: 40 } });
    response.writeHead(200, { ...allow, 'content-type': 'text/event-stream' });
    for (const piece of pieces) response.write(`data: ${JSON.stringify(piece)}\n\n`);
    response.end('data: [DONE]\n\n');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    });
  return { origin: `http://127.0.0.1:${server.address().port}`, bodies, close };
}

const stage = (target = page) => target.locator('[data-stage]');
/** The buttons along the top of the page, in their order: each by what it does. */
const barOf = (target = page) =>
  target.evaluate(() =>
    [...document.querySelectorAll('[data-bar] [data-action], [data-bar] [data-palette-button]')]
      .filter((button) => button.getClientRects().length > 0)
      .map((button) => button.getAttribute('data-action') ?? 'search')
  );
/** Does an action from the search: two presses, with its name typed between them. */
async function search(typed, target = page) {
  await target.keyboard.press('ControlOrMeta+k');
  await target.locator('[data-palette]').waitFor();
  await target.keyboard.type(typed);
  await target.keyboard.press('Enter');
  await target.locator('[data-palette]').waitFor({ state: 'detached' });
}
/** Opens the "More" of a sheet, if it is not open already: an expert finds it open. */
async function unfolded(sheet) {
  const more = sheet.getByRole('button', { name: 'More' });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
}
/** The words in view inside `root` that take more than one line. A note's words stand on one, or behind a question mark. */
const onTwoLines = (root) =>
  root.evaluate((element) => {
    const found = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const holder = node.parentElement;
      if (!holder || !node.textContent.trim() || holder.closest('[popover]') || !holder.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.bottom)));
      if (lines.size > 1) found.push(node.textContent.trim());
    }
    return found;
  });
const stageInfo = () =>
  page.evaluate(() => {
    const made = document.querySelector('[data-stage] canvas[data-own-context]').stage;
    return { backend: made.backend, frames: made.framesDrawn, showing: made.showing };
  });

/** Waits until the stage has drawn nothing for a while: whatever was moving has come to rest. */
async function atRest() {
  let before = -1;
  for (let tries = 0; tries < 30; tries += 1) {
    const now = (await stageInfo()).frames;
    if (now === before) return;
    before = now;
    await page.waitForTimeout(400);
  }
  assert.fail('the stage went on drawing');
}

/** Drags over the scene, from a point where nothing covers it: so many CSS pixels right and down, in a few moves. */
async function dragScene(right, down, from = [300, 230]) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  for (let move = 1; move <= 8; move += 1) await page.mouse.move(from[0] + (right * move) / 8, from[1] + (down * move) / 8);
  await page.mouse.up();
}
const UNTURNED = { round: 0, high: 0, near: 1 };
/** Where the stage has the sleeper and the camera, without what the sleeper wears. */
const placed = ({ room, pose, view, turned }) => ({ room, pose, view, turned });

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
    response = await page.goto(studio);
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
    await still.goto(studio);
    await still.locator('[data-stage="still"]').waitFor({ timeout: 30_000 });
    // Both pages open on the same card, the one question of a first visit, once the workbench has loaded.
    await still.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
    await page.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
    await still.waitForTimeout(300);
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

  await step('A first visit is asked one question, and nothing else, before anyone is chosen', async () => {
    const card = page.locator('[data-first-night="level"]');
    assert.match(await card.textContent(), /How comfortable are you with sleep recordings\?/);
    assert.match(await card.textContent(), /You can change this at any time in Settings\./);
    // Two answers, and no first step behind the card: nobody is chosen, and there is no head to fit or look into.
    assert.deepEqual(await card.locator('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-level'))), [
      'beginner',
      'expert'
    ]);
    assert.equal(await page.locator('[data-first-night="sleeper"], [data-deck]').count(), 0);
    assert.equal(
      await page.locator('[data-bar] [data-action="inside"], [data-bar] [data-action="sites"], [data-bar] [data-action="look"]').count(),
      0
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('remulator:level')), null);
    // Someone new to sleep recordings: the first step follows, and the answer is kept.
    await card.getByRole('button', { name: /New to them/ }).click();
    await page.locator('[data-first-night="sleeper"]').waitFor();
    assert.equal(await card.count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('remulator:level')), 'beginner');
    // A beginner's single keys are off until they are turned on: Settings says so, with the level they go with.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    assert.equal(await settings.getByRole('radio', { name: 'Beginner' }).getAttribute('aria-checked'), 'true');
    const keys = settings.getByRole('switch', { name: 'Single keys' });
    assert.equal(await keys.getAttribute('aria-checked'), 'false');
    await page.keyboard.press('Escape');
    await settings.waitFor({ state: 'detached' });
    await page.locator('[data-first-night="sleeper"]').waitFor();
  });

  await step('A first visit picks a sleeper, who is seated to be seen, and goes on to the band and back', async () => {
    const picker = page.locator('[data-first-night="sleeper"]');
    await picker.waitFor({ timeout: 30_000 });
    if (shots) await page.screenshot({ path: `${shots}/first-sleeper.png` });
    const stageOf = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.sleeper);
    /** Who a sleeper's file is of, by the folder it is in. */
    const who = (address) => /\/sleepers\/([a-z]+)\//.exec(address ?? '')?.[1] ?? null;
    const seats = (id) =>
      page.waitForFunction(
        (wanted) =>
          (document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.showing.sleeper ?? '').includes(`/sleepers/${wanted}/`),
        id,
        { timeout: 60_000 }
      );
    const card = (id) => picker.locator(`button[data-sleeper="${id}"]`);
    const goOn = picker.locator('[data-go-on]');
    // The one who sits in the room is the one who is chosen, and the way on names them.
    await seats('sam');
    assert.equal(await card('sam').getAttribute('aria-checked'), 'true');
    assert.equal(await goOn.textContent(), 'Go on with Sam');
    await atRest();
    const first = await page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.held);

    // Another is chosen while their largest file is held back: the card is theirs at once and the way on names them,
    // the line over the scene says that the scene is coming, and the one who sat there sits there still.
    let back = true;
    const files = /\/pack\/sleepers\/(maya|noa|leo|kai)\/sleeper\.bin$/;
    const slowly = async (route) => {
      while (back) await new Promise((resolve) => setTimeout(resolve, 100));
      await route.continue().catch(() => undefined);
    };
    await page.route(files, slowly);
    // Who the room holds is noted whenever it changes: of several asked for, only the last is to be seated.
    await page.evaluate(() => {
      const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
      window.seatedSince = [stage.showing.sleeper];
      window.seatedWatch = setInterval(() => {
        const now = stage.showing.sleeper;
        if (now !== window.seatedSince.at(-1)) window.seatedSince.push(now);
      }, 20);
    });
    await card('maya').click();
    assert.equal(await card('maya').getAttribute('aria-checked'), 'true');
    assert.equal(await card('sam').getAttribute('aria-checked'), 'false');
    assert.equal(await goOn.textContent(), 'Go on with Maya');
    const line = page.locator('[data-waiting="scene"]');
    await line.getByRole('progressbar', { name: 'Loading the 3D scene' }).waitFor({ timeout: 30_000 });
    assert.equal(who(await stageOf()), 'sam');
    if (shots) await page.screenshot({ path: `${shots}/first-sleeper-coming.png` });
    // Three more, one straight after another: each gives up the one before it.
    for (const id of ['noa', 'leo', 'kai']) await card(id).click();
    assert.equal(await goOn.textContent(), 'Go on with Kai');
    assert.equal(who(await stageOf()), 'sam');
    back = false;
    await seats('kai');
    await line.waitFor({ state: 'detached', timeout: 30_000 });
    await page.unroute(files, slowly);
    const since = await page.evaluate(() => {
      clearInterval(window.seatedWatch);
      return window.seatedSince;
    });
    assert.deepEqual(since.map(who), ['sam', 'kai'], `the room held, in turn: ${since.map(who).join(', ')}`);
    if (shots) {
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${shots}/first-sleeper-chosen.png` });
    }

    // The first is chosen again and comes back. All that was made of the one they replace is let go: the scene
    // holds no more on the graphics card than it held of the first when they first sat there.
    await card('sam').click();
    await seats('sam');
    await atRest();
    const again = await page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.held);
    assert.ok(
      again.shapes <= first.shapes && again.pictures <= first.pictures && again.bytes <= first.bytes * 1.02,
      `the scene held ${JSON.stringify(first)} and now holds ${JSON.stringify(again)}`
    );
    process.stdout.write(`(${(first.bytes / 1e6).toFixed(0)} MB held, ${(again.bytes / 1e6).toFixed(0)} MB after two changes) `);

    // On with the first: the band's step names them, is said as it comes, and has a way back at its head.
    await goOn.click();
    const band = page.locator('[data-first-night="band"]');
    await band.waitFor();
    assert.equal(await band.locator('h2').textContent(), 'Put a band on Sam');
    assert.equal(await band.locator('h2').evaluate((heading) => heading === document.activeElement), true);
    const way = band.getByRole('button', { name: 'Back to choosing who sleeps' });
    const box = await way.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, `the way back is ${box.width} by ${box.height}`);
    // By the keys: the way back is one step before the heading, and Enter takes it.
    await page.keyboard.press('Shift+Tab');
    assert.equal(await way.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Enter');
    await picker.waitFor();
    // Whoever was chosen is chosen still, and the keys are at their card.
    assert.equal(await card('sam').getAttribute('aria-checked'), 'true');
    assert.equal(await card('sam').evaluate((button) => button === document.activeElement), true);
    assert.equal(who(await stageOf()), 'sam');
    // Among the six the arrows only move: nobody is fetched for being passed over. Space or Enter chooses.
    await page.keyboard.press('ArrowRight');
    assert.equal(await card('sam').getAttribute('aria-checked'), 'true');
    assert.equal(await card('sam').evaluate((button) => button === document.activeElement), false);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await card('sam').evaluate((button) => button === document.activeElement), true);
    // On again, by the keys: the way on is the next stop.
    await page.keyboard.press('Tab');
    assert.equal(await goOn.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Enter');
    await page.locator('[data-workbench][data-phase="band"]').waitFor();
    if (shots) await page.screenshot({ path: `${shots}/first-band.png` });
    const { showing } = await stageInfo();
    assert.deepEqual(placed(showing), { room: 'studio', pose: 'upright', view: 'seated', turned: UNTURNED });
    // Nothing is worn until a band is fitted.
    assert.equal(showing.band, null);
  });

  await step('In the fitting room the camera goes to its places, and round the sitter in a hand', async () => {
    const showing = async () => (await stageInfo()).showing;
    // The scene is a thing on the page with a name, which the keyboard can reach.
    const scene = stage();
    assert.equal(await scene.getAttribute('role'), 'application');
    assert.equal(await scene.getAttribute('aria-label'), 'The scene');
    assert.equal(await scene.getAttribute('tabindex'), '0');
    assert.match(await page.locator(`[id="${await scene.getAttribute('aria-describedby')}"]`).textContent(), /arrow keys/);

    // The button sends the camera from place to place, and says each time where it will go next.
    const look = page.locator('[data-action="look"]');
    for (const [says, then] of [
      ['Look at the eyes', 'eyes'],
      ['Look at the side of the head', 'side'],
      ['Look at the head and shoulders', 'seated']
    ]) {
      assert.equal(await look.getAttribute('aria-label'), says);
      await look.click();
      await page.locator(`[data-action="look"][data-looking="${then}"]`).waitFor({ timeout: 5_000 });
      assert.equal((await showing()).view, then);
      if (shots && then !== 'seated') {
        await atRest();
        await page.screenshot({ path: `${shots}/fitting-${then}.png` });
      }
    }

    // A drag over the scene turns the camera about the sitter. The scene goes with the hand: the camera, the other way.
    await dragScene(-150, 0);
    let now = await showing();
    assert.ok(Math.abs(now.turned.round - 45) < 0.01, `round ${now.turned.round}`);
    assert.equal(now.turned.high, 0);
    if (shots) {
      await atRest();
      await page.screenshot({ path: `${shots}/fitting-three-quarter.png` });
    }
    // The press took the focus from nothing: the keys still do what they did.
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-stage')), false);
    // It goes all the way round the sitter, and half way round is half way round from either side.
    await dragScene(-500, 0);
    now = await showing();
    assert.ok(Math.abs(now.turned.round - -165) < 0.01, `round ${now.turned.round}`);
    if (shots) {
      await atRest();
      await page.screenshot({ path: `${shots}/fitting-from-behind.png` });
    }
    // But not over the top of the sitter, nor under the floor, nor into the head, nor through the wall.
    await dragScene(0, 600);
    assert.ok(Math.abs((await showing()).turned.high - 52) < 0.5, `high ${(await showing()).turned.high}`);
    await dragScene(0, -640, [300, 660]);
    assert.ok(Math.abs((await showing()).turned.high - -13) < 0.5, `high ${(await showing()).turned.high}`);
    await page.mouse.move(300, 230);
    await page.mouse.wheel(0, -4000);
    assert.ok(Math.abs((await showing()).turned.near - 1.7) < 1e-6, `near ${(await showing()).turned.near}`);
    await page.mouse.wheel(0, 9000);
    const far = (await showing()).turned.near;
    assert.ok(far >= 0.5 && far < 0.75, `near ${far}`);
    // A double press puts the camera back where its place has it, and so does being sent to a place.
    await page.mouse.dblclick(300, 230);
    assert.deepEqual((await showing()).turned, UNTURNED);
    await dragScene(90, -40);
    assert.notDeepEqual((await showing()).turned, UNTURNED);
    await look.click();
    assert.deepEqual(placed(await showing()), { room: 'studio', pose: 'upright', view: 'eyes', turned: UNTURNED });
    await look.click();
    await look.click();
    assert.equal((await showing()).view, 'seated');
    // Beside what the workbench shows, the scene is still the scene: a drag there turns it too.
    await dragScene(-60, 0, [40, 500]);
    assert.ok(Math.abs((await showing()).turned.round - 18) < 0.01, `round ${(await showing()).turned.round}`);
    await page.mouse.dblclick(40, 500);
    // The picture is drawn with all the pixels this window has: fewer are drawn only while frames come late, and never below what the room allows.
    const { pixels } = await showing();
    assert.ok(pixels >= 1 && pixels <= 2, `${pixels} device pixels`);
    // And when the hand is off it, the camera comes to rest and nothing more is drawn.
    await atRest();
    const { frames } = await stageInfo();
    await page.waitForTimeout(1000);
    assert.equal((await stageInfo()).frames, frames);
  });

  await step('The band is fitted in a second step, and the sitter does what is asked', async () => {
    await page.getByRole('button', { name: 'Fit the band' }).click();
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });

    // In the fitting room the sleeper sits awake with the band on, and does what is asked.
    assert.equal(await page.locator('[data-workbench]').getAttribute('data-phase'), 'fitting');
    const { showing } = await stageInfo();
    assert.deepEqual(placed(showing), { room: 'studio', pose: 'upright', view: 'seated', turned: UNTURNED });
    // The band is on the sitter's head: an electrode drawn for each place the engine listens at, and no part of it inside the skin.
    assert.deepEqual(showing.band.electrodes.map((one) => one.place).sort(), ['AF7', 'AF8', 'Fpz', 'TP10', 'TP9']);
    assert.ok(showing.band.clearance > 0 && showing.band.clearance < 0.003, `clear by ${showing.band.clearance}`);
    // The two on the forehead are level with each other and as far to either side; the two behind the ears are lower and further back.
    const at = Object.fromEntries(showing.band.electrodes.map((one) => [one.place, one.at]));
    assert.ok(Math.abs(at.AF7[1] - at.AF8[1]) < 0.004 && Math.abs(at.AF7[0] + at.AF8[0] - 2 * at.Fpz[0]) < 0.004, JSON.stringify(at));
    assert.ok(at.AF7[0] > at.Fpz[0] + 0.03 && at.TP9[0] > at.AF7[0], JSON.stringify(at));
    assert.ok(at.TP9[1] < at.AF7[1] - 0.015 && at.TP9[2] < at.AF7[2] - 0.08, JSON.stringify(at));
    if (shots) {
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${shots}/first-fitted.png` });
    }
    // Each electrode's mark is told how it touches the head, as the trace beside it is: and from close, where there is room, it is named.
    await page.waitForFunction(() =>
      document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.band.electrodes.every((one) => one.contact !== null)
    );
    const named = () =>
      page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('[data-band-labels] [data-electrode]')].map((one) => [
            one.dataset.electrode,
            [one.textContent, one.style.opacity]
          ])
        )
      );
    assert.ok(
      Object.values(await named()).every(([, shown]) => shown === '0'),
      JSON.stringify(await named())
    );
    const look = page.locator('[data-action="look"]');
    await look.click();
    await page.waitForFunction(() => document.querySelector('[data-band-labels] [data-electrode="AF7"]')?.style.opacity === '1', null, {
      timeout: 5_000
    });
    const close = await named();
    for (const place of ['AF7', 'AF8', 'Fpz']) assert.match(close[place][0], new RegExp(`^${place} · (Good|Fair|Poor|Off)$`));
    assert.deepEqual([close.AF7[1], close.AF8[1], close.Fpz[1]], ['1', '1', '1']);
    // Behind the ears there is nothing to be seen from in front, and nothing named.
    assert.deepEqual([close.TP9[1], close.TP10[1]], ['0', '0']);
    if (shots) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${shots}/fitting-contact.png` });
    }
    // The band can be taken hold of where it is seen, and moved: up the head, and round it. The camera stays where it was.
    const worn = async () => Object.fromEntries((await stageInfo()).showing.band.electrodes.map((one) => [one.place, one.at]));
    const mark = (place) =>
      page.evaluate((place) => {
        const one = document
          .querySelector('[data-stage] canvas[data-own-context]')
          .stage.marks()
          .find((mark) => mark.place === place);
        return [one.x, one.y];
      }, place);
    /** Waits until the band is drawn somewhere else than it was: what a pull asks goes by way of the engine. */
    const moved = async (was) => {
      await page.waitForFunction(
        (was) => {
          const now = document
            .querySelector('[data-stage] canvas[data-own-context]')
            .stage.showing.band.electrodes.find((one) => one.place === 'Fpz').at;
          return now.some((value, axis) => Math.abs(value - was[axis]) > 1e-6);
        },
        was.Fpz,
        { timeout: 5_000 }
      );
      return worn();
    };
    // (The camera has to have come to rest in its new place first: the band is taken hold of where it is seen.)
    await page.waitForTimeout(1500);
    const [before, turnedBefore] = [await worn(), (await stageInfo()).showing.turned];
    await dragScene(0, -40, await mark('AF7'));
    const raised = await moved(before);
    assert.ok(raised.AF7[1] > before.AF7[1] + 0.002 && raised.TP9[1] > before.TP9[1] + 0.002, `${before.AF7} became ${raised.AF7}`);
    assert.deepEqual((await stageInfo()).showing.turned, turnedBefore);
    assert.ok((await stageInfo()).showing.band.clearance > 0);
    // Pulled to the right of the picture, its front goes toward the sleeper's left.
    await dragScene(45, 0, await mark('AF7'));
    const round = await moved(raised);
    assert.ok(round.Fpz[0] > raised.Fpz[0] + 0.003, `${raised.Fpz} became ${round.Fpz}`);
    // Pulled back by as much each way, it is about where it was. A double press on it puts it back as it was designed to sit.
    await dragScene(-45, 40, await mark('AF7'));
    const back = await moved(round);
    assert.ok(Math.hypot(...back.AF7.map((value, axis) => value - before.AF7[axis])) < 0.004, `${before.AF7} became ${back.AF7}`);
    await dragScene(0, -30, await mark('AF7'));
    await moved(back);
    await page.mouse.dblclick(...(await mark('AF7')));
    await page.waitForFunction(
      (was) => {
        const now = document
          .querySelector('[data-stage] canvas[data-own-context]')
          .stage.showing.band.electrodes.find((one) => one.place === 'AF7').at;
        return now.every((value, axis) => value === was[axis]);
      },
      before.AF7,
      { timeout: 5_000 }
    );
    assert.deepEqual(await worn(), before);
    // A press that is not on the band is still the camera's.
    await dragScene(-30, 0, [200, 150]);
    assert.notDeepEqual((await stageInfo()).showing.turned, turnedBefore);
    await page.mouse.dblclick(200, 150);
    assert.deepEqual((await stageInfo()).showing.turned, turnedBefore);

    // A beginner who has asked about nothing yet is shown that they can, where the pointer is: on a channel's label, here.
    await page.locator('[data-trace-labels] button').first().hover();
    await page.locator('[data-ask-hint]').waitFor();
    assert.equal(await page.locator('[data-ask-hint]').textContent(), 'What is this?');
    await page.mouse.move(700, 200);
    await page.locator('[data-ask-hint]').waitFor({ state: 'detached' });
    // A beginner's fitting room: the band's own rows with nothing beside them, and four buttons along the top, and the Copilot's.
    const rows = await page.locator('[data-trace-deck] canvas').getAttribute('aria-label');
    assert.match(rows, /the 4 channels of the device \(Forehead band, 4 channels\)/);
    assert.doesNotMatch(rows, /for comparison/);
    assert.deepEqual(await barOf(), ['look', 'inside', 'copilot', 'search', 'settings']);
    // A letter pressed by mistake does nothing: a beginner's single keys are off.
    await page.keyboard.press('x');
    assert.equal((await stageInfo()).showing.through, false);
    // The rest is a search away. The head can be looked through: the hair gives way, the band is drawn faint, and
    // the standard sites are on the scalp. What was asked for joins the row, where it is turned off again.
    await search('standard sites');
    const sites = page.locator('[data-action="sites"]');
    await sites.waitFor();
    assert.equal(await sites.getAttribute('aria-pressed'), 'true');
    assert.equal((await stageInfo()).showing.through, true);
    if (shots) {
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${shots}/fitting-sites.png` });
    }
    await sites.click();
    assert.equal(await sites.getAttribute('aria-pressed'), 'false');
    assert.equal((await stageInfo()).showing.through, false);
    // So are the laboratory's rows, under the band's: the back of the head is where closing the eyes shows.
    const beside = () => page.locator('[data-trace-deck] canvas').getAttribute('aria-label');
    await search('Compare with the sleep laboratory');
    const compare = page.locator('[data-bar] [data-action="compare"]');
    await compare.waitFor();
    assert.equal(await compare.getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(() =>
      /for comparison, 6 channels/.test(document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? '')
    );
    await compare.click();
    assert.equal(await compare.getAttribute('aria-pressed'), 'false');
    await page.waitForFunction(
      () => !/for comparison/.test(document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? '')
    );
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    assert.doesNotMatch(await beside(), /for comparison/);
    assert.deepEqual(await barOf(), ['compare', 'look', 'sites', 'inside', 'copilot', 'search', 'settings']);
    await look.click();
    await look.click();
    await page.locator('[data-action="look"][data-looking="seated"]').waitFor();
    await page.getByRole('button', { name: 'Close your eyes' }).click();
    const said = page.locator('[data-last-asked]');
    await said.waitFor();
    assert.match(await said.textContent(), /Asked at 23:00:0\d: Sam closed their eyes\./);
    if (shots) {
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${shots}/first-fitting.png` });
    }
  });

  await step('Good night is the third step, and the night runs by itself', async () => {
    const slide = page.getByRole('slider', { name: 'Slide to say good night' });
    await slide.focus();
    await page.keyboard.press('End');
    await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    // The sleeper has lain down: the fitting room has given way to the bedroom, and the night begins as it was set to.
    await page.waitForFunction(
      () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom',
      null,
      { timeout: 15_000 }
    );
    assert.equal((await stageInfo()).showing.pose, 'back');
    if (shots) {
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${shots}/first-night.png` });
    }
    // A first night is guided, and runs by itself from its first moment.
    await page.locator('[data-guide="lights-out"]').waitFor({ timeout: 15_000 });
    await page.waitForFunction(
      () => Number(document.querySelector('[data-transport] [role="slider"]')?.getAttribute('aria-valuenow')) > 21
    );
  });

  await step('The guide stops at what the night holds, and can be left at any point', async () => {
    const guide = page.locator('[data-guide]');
    const at = () => guide.getAttribute('data-guide');
    const stage = () => page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuetext');
    assert.match(await guide.textContent(), /1 of [5-8]/);
    const seen = [await at()];
    // Each moment is where the engine's own account of the night says it is.
    for (let i = 0; i < 8 && (await guide.getByRole('button', { name: 'Next' }).count()) > 0; i += 1) {
      await guide.getByRole('button', { name: 'Next' }).click();
      const moment = await at();
      seen.push(moment);
      await page.locator('[data-trace-deck][data-ready]').waitFor();
      if (moment === 'spindle' || moment === 'k-complex') {
        const word = moment === 'spindle' ? 'Spindle' : 'K-complex';
        await page.locator(`[data-trace-marks] li[title="${word}"]`).first().waitFor({ timeout: 10_000 });
      }
      if (moment === 'spindle') {
        // What the caption speaks of says what it is when it is asked, and the guide is where it was.
        await guide.getByRole('button', { name: 'What is a spindle?' }).click();
        const answer = page.locator('[data-answer-to="event:spindle"]');
        await answer.waitFor();
        assert.match(await answer.textContent(), /^SpindleA short burst of a faster rhythm/);
        await page.keyboard.press('Escape');
        await answer.waitFor({ state: 'detached' });
        assert.equal(await at(), 'spindle');
      }
      if (moment === 'deep')
        await page.waitForFunction(() =>
          /Deep sleep \(N3\)$/.test(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuetext'))
        );
      if (moment === 'rem') {
        // The caption speaks of the eyes: the camera goes to the face.
        await page.locator('[data-action="look"][data-looking="face"]').waitFor({ timeout: 5_000 });
        if (shots) {
          await page.waitForTimeout(2500);
          await page.screenshot({ path: `${shots}/guide-rem.png` });
        }
        // The caption comes a few seconds before the eyes first dart: the stage is REM by then or about to be.
        await page.waitForFunction(
          () => /REM sleep \(R\)$/.test(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuetext')),
          null,
          {
            timeout: 20_000
          }
        );
        break;
      }
    }
    assert.deepEqual(seen.slice(0, 2), ['lights-out', 'sleep']);
    for (const moment of ['k-complex', 'spindle', 'deep', 'rem'])
      assert.ok(seen.includes(moment), `the guide never reached ${moment}: ${seen}`);
    // A beginner is told the stage in words, with its letter after.
    assert.match(await stage(), /, REM sleep \(R\)$/);
    // Back is a step back; leaving it ends it for good.
    await guide.getByRole('button', { name: 'Back' }).click();
    assert.equal(await at(), seen.at(-2));
    await guide.getByRole('button', { name: 'Skip the guide' }).click();
    await guide.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Pause' }).click();
    // The playhead is moved at once, and fast, through hours in which the sleeper lies one way and then another:
    // when the stage has come to rest the sleeper lies as the engine has them at the moment the playhead stands at,
    // whatever the stage was in the middle of when the jumps came.
    {
      const { configOf, firstSetup } = await import('../app/src/session/setup.ts');
      const { createNight } = await import('@remulator/engine');
      const night = createNight(configOf(firstSetup()));
      // The first half hour after which the sleeper has lain two other ways and lies as at lights-out again.
      const lay = night.body(0).position;
      let [others, back] = [new Set(), 0];
      for (let at = 300; at < night.duration && !back; at += 300) {
        const lies = night.body(at).position;
        if (lies !== lay) others.add(lies);
        else if (others.size >= 2) back = at;
      }
      assert.ok(back > 0, 'the night has the sleeper turn twice and come back');
      await page.locator('[data-transport] [role="slider"]').focus();
      await page.keyboard.press('Home');
      for (let jump = 0; jump < back / 300; jump += 1) await page.keyboard.press('Shift+ArrowRight');
      const drawn = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.framesDrawn);
      for (let tries = 0, before = -1; tries < 40 && before !== (await drawn()); tries += 1) {
        before = await drawn();
        await page.waitForTimeout(500);
      }
      assert.equal((await stageInfo()).showing.pose, night.body(back).position, 'after the jumps the sleeper lies as the engine has them');
      await page.keyboard.press('Home');
    }
    // The guide gives the camera back: it looks at the whole bed again.
    await page.locator('[data-action="look"][data-looking="bed"]').waitFor({ timeout: 5_000 });
    const look = page.locator('[data-action="look"]');
    // And whoever is looking can move it: to the face, over the shoulder, and back to the bed.
    for (const [says, then] of [
      ['Look at the face', 'face'],
      ['Look over the shoulder', 'shoulder'],
      ['Look at the whole bed', 'bed']
    ]) {
      assert.equal(await look.getAttribute('aria-label'), says);
      await look.click();
      await page.locator(`[data-action="look"][data-looking="${then}"]`).waitFor({ timeout: 5_000 });
    }

    // Back to lights-out at real speed, for the steps that follow.
    const speed = page.getByRole('button', { name: /^Speed/ });
    for (let i = 0; i < 6 && !/^Speed: 1 times/.test(await speed.getAttribute('aria-label')); i += 1) await speed.click();
    await page.locator('[data-transport] [role="slider"]').focus();
    await page.keyboard.press('Home');
  });

  await step('A beginner’s night is in plain words, and the laboratory’s are one press further', async () => {
    const slider = page.locator('[data-transport] [role="slider"]');
    // A stage is said in words, with its letter after: beside the clock, and to a reader that speaks.
    const said = page.locator('[data-stage-said]');
    assert.equal(await said.getAttribute('data-stage-said'), 'words');
    // (What is seen of it: the words that say what a press does are for a reader that speaks.)
    assert.match(await said.innerText(), /Awake \(W\)$/);
    assert.match(await slider.getAttribute('aria-valuetext'), /, Awake \(W\)$/);
    // The line over the traces says what is happening. "Why this stage?" gives the rule it was scored by, and the
    // same press gives the plain words back.
    const line = page.locator('[data-epoch-rule]');
    assert.equal(await line.getAttribute('data-said'), 'plain');
    assert.match(
      await line.textContent(),
      /^Awake\. The relaxed rhythm of closed eyes, or eyes that blink and look about, fills most of these 30 seconds\./
    );
    await line.getByRole('button', { name: 'Why this stage?' }).click();
    assert.equal(await line.getAttribute('data-said'), 'rule');
    assert.match(await line.textContent(), /^Epoch 1 · W: /);
    await line.getByRole('button', { name: 'In plain words' }).click();
    assert.equal(await line.getAttribute('data-said'), 'plain');
    // So does the page in words, for anyone who cannot see it.
    assert.match(await page.locator('[data-trace-deck] canvas').getAttribute('aria-label'), /On this page: Awake \(W\)\. /);
    if (shots) await page.screenshot({ path: `${shots}/beginner-night.png` });

    // Something was asked about in the guide: the hint that things can be asked about is not shown again.
    await page.locator('[data-trace-labels] button').first().hover();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-ask-hint]').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('remulator:asked')), 'yes');
    await page.mouse.move(700, 200);

    // Over the traces: how tall they are and whether what happened is marked. The length of a page and which way
    // is up are behind "More", and go back behind it.
    const tool = (name) => page.locator(`[data-deck-tools] [data-action="${name}"]`);
    assert.equal(await page.getByRole('group', { name: 'Height of the traces' }).isVisible(), true);
    assert.equal(await tool('marks').isVisible(), true);
    assert.equal(await tool('page').isVisible(), false);
    assert.equal(await tool('polarity').isVisible(), false);
    const more = tool('tools');
    assert.equal(await more.getAttribute('aria-expanded'), 'false');
    await more.click();
    assert.equal(await more.getAttribute('aria-expanded'), 'true');
    assert.equal(await tool('page').isVisible(), true);
    assert.equal(await tool('polarity').isVisible(), true);
    await more.click();
    assert.equal(await tool('page').isVisible(), false);

    // Along the top: the four a beginner is shown, and the two that were asked for in the fitting room. What was
    // looked at there is not carried into the night: the laboratory's rows are off until they are asked for here.
    assert.deepEqual(await barOf(), ['compare', 'look', 'sites', 'inside', 'copilot', 'search', 'settings']);
    assert.equal(await page.locator('[data-bar] [data-action="compare"]').getAttribute('aria-pressed'), 'false');
    assert.doesNotMatch(await page.locator('[data-trace-deck] canvas').getAttribute('aria-label'), /for comparison/);
    // A link to the night is a search away too.
    await search('Copy a link to this night');
    await page.locator('[data-word]').waitFor();
    await page.locator('[data-word]').getByRole('button', { name: 'Dismiss' }).click();

    // The band's fit is three choices in words. Each sets the four numbers, which are behind "More" with each electrode's contact.
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    const band = page.getByRole('dialog', { name: 'Band' });
    await band.getByRole('radio', { name: 'How it is worn' }).click();
    const fit = band.getByRole('radiogroup', { name: 'The fit' });
    assert.deepEqual(await fit.getByRole('radio').allTextContents(), ['Worn well', 'A little loose', 'Worn badly']);
    assert.equal(await fit.getByRole('radio', { name: 'Worn well' }).getAttribute('aria-checked'), 'true');
    assert.equal(await band.getByRole('slider', { name: 'How tight' }).count(), 0);
    await fit.getByRole('radio', { name: 'Worn badly' }).click();
    await fit.getByRole('radio', { name: 'Worn badly', checked: true }).waitFor();
    await band.getByRole('button', { name: 'More' }).click();
    await band.getByRole('slider', { name: 'How tight' }).waitFor();
    assert.match(await band.locator('[data-fit]').textContent(), /Loose.*12 mm.*8° back/s);
    await band.locator('[data-contacts]').waitFor();
    await fit.getByRole('radio', { name: 'Worn well' }).click();
    await fit.getByRole('radio', { name: 'Worn well', checked: true }).waitFor();
    assert.match(await band.locator('[data-fit]').textContent(), /As designed.*As designed.*As designed/s);
    await page.keyboard.press('Escape');
    await band.waitFor({ state: 'detached' });
    await page.locator('[data-deck][aria-busy="false"]').waitFor();
    await page.locator('[data-trace-deck][data-ready]').waitFor();

    // The night's number is behind "More" in the Night sheet.
    await page.getByRole('button', { name: 'Night', exact: true }).click();
    const night = page.getByRole('dialog', { name: 'Night' });
    assert.equal(await night.getByRole('button', { name: 'More' }).getAttribute('aria-expanded'), 'false');
    assert.equal(await night.getByRole('spinbutton', { name: 'Night number' }).count(), 0);
    await night.getByRole('button', { name: 'More' }).click();
    await night.getByRole('spinbutton', { name: 'Night number' }).waitFor();
    await page.keyboard.press('Escape');
    await night.waitFor({ state: 'detached' });
  });

  await step('The level is changed in Settings, and an expert has the laboratory’s conventions and everything in reach', async () => {
    // Nothing is asked again: the level is a row of Settings, and single keys go with it until they are set by hand.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('radio', { name: 'Expert' }).click();
    await settings.getByRole('radio', { name: 'Expert', checked: true }).waitFor({ timeout: 5000 });
    await settings.getByRole('switch', { name: 'Single keys', checked: true }).waitFor({ timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('remulator:level')), 'expert');
    await page.keyboard.press('Escape');
    await settings.waitFor({ state: 'detached' });
    assert.equal(await page.locator('[data-first-night="level"]').count(), 0);

    // The stage by its letter, and the line over the traces as the rule: with the plain words a press away.
    const said = page.locator('[data-stage-said]');
    assert.equal(await said.getAttribute('data-stage-said'), 'letters');
    assert.match(await said.innerText(), /\d\sW$/);
    assert.match(await page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuetext'), /, W$/);
    const line = page.locator('[data-epoch-rule]');
    assert.equal(await line.getAttribute('data-said'), 'rule');
    assert.match(await line.textContent(), /^Epoch 1 · W: /);
    await line.getByRole('button', { name: 'In plain words' }).click();
    assert.match(await line.textContent(), /^Awake\. /);
    await line.getByRole('button', { name: 'Why this stage?' }).click();
    assert.equal(await line.getAttribute('data-said'), 'rule');
    // Every tool is over the traces, with nothing left to unfold; and every button is along the top.
    const tool = (name) => page.locator(`[data-deck-tools] [data-action="${name}"]`);
    for (const name of ['page', 'marks', 'polarity']) assert.equal(await tool(name).isVisible(), true, name);
    assert.equal(await tool('tools').count(), 0);
    assert.deepEqual(await barOf(), ['compare', 'look', 'sites', 'inside', 'link', 'copilot', 'search', 'settings']);
    if (shots) await page.screenshot({ path: `${shots}/expert-night.png` });
    // The sheets open whole: the night's number is among the Night sheet's rows, and the band's four numbers are in its second part.
    await page.getByRole('button', { name: 'Night', exact: true }).click();
    const night = page.getByRole('dialog', { name: 'Night' });
    await night.getByRole('spinbutton', { name: 'Night number' }).waitFor();
    assert.equal(await night.getByRole('button', { name: 'More' }).getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    await night.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    const band = page.getByRole('dialog', { name: 'Band' });
    await band.getByRole('radio', { name: 'How it is worn' }).click();
    await band.getByRole('slider', { name: 'How tight' }).waitFor();
    await band.locator('[data-contacts]').waitFor();
    assert.equal(await band.getByRole('radiogroup', { name: 'The fit' }).count(), 0);
    await page.keyboard.press('Escape');
    await band.waitFor({ state: 'detached' });
  });

  await step('A thing says what it is where it stands: a stage, a label, a number, a mark, a control', async () => {
    const answer = page.locator('[data-answer-to]');
    const slider = page.locator('[data-transport] [role="slider"]');
    const focused = (selector) => page.evaluate((selector) => document.activeElement?.matches(selector) ?? false, selector);
    // The stage beside the clock. The answer is a dialog with a name; the focus goes into it, and Escape gives it back.
    await page.locator('[data-stage-said]').click();
    await answer.waitFor();
    assert.equal(await answer.getAttribute('data-answer-to'), 'stage:W');
    assert.equal(await answer.getAttribute('role'), 'dialog');
    assert.match(await answer.textContent(), /^Awake \(W\)Awake, or awake again for a while in the night\./);
    assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-answer-to]') !== null), true);
    // The thing is marked for as long as its answer is open.
    assert.equal(await page.locator('[data-stage-said]').getAttribute('data-asking'), '');
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });
    assert.equal(await focused('[data-stage-said]'), true);
    assert.equal(await page.locator('[data-asking]').count(), 0);

    // A channel's label: where its two places are, what that part of the head shows, and how they touch at this moment.
    await page.locator('[data-trace-labels] button').nth(1).click();
    await answer.waitFor();
    assert.match(
      await answer.textContent(),
      /^AF7One channel is the difference between two places\. This one: the left of the forehead, toward the temple \(AF7\), measured against the middle of the forehead \(Fpz\)\./
    );
    assert.match(
      await answer.locator('[data-answer-here]').textContent(),
      /^This one\. At this moment AF7 (touches (well|fairly|poorly)|is off) \(\d+(\.\d)? [kM]Ω\), and Fpz (touches (well|fairly|poorly)|is off) \(\d+(\.\d)? [kM]Ω\)\.$/
    );
    if (shots) await page.screenshot({ path: `${shots}/ask-label.png` });
    // A press on another thing asks about that one; a second press on the same thing puts its answer away.
    await page.locator('[data-scale]').click();
    await page.locator('[data-answer-to="unit:uV"]').waitFor();
    assert.match(await answer.textContent(), /^Microvolt \(µV\)A millionth of a volt\./);
    await page.locator('[data-scale]').click();
    await answer.waitFor({ state: 'detached' });
    // Each has a finger's room, though the rows may be closer than that: a press between two labels is taken for the nearer.
    const rows = await page
      .locator('[data-trace-labels] button')
      .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
    assert.ok(
      rows.every((height) => height >= 44),
      `${rows}`
    );
    await page
      .locator('[data-trace-labels] button')
      .last()
      .click({ position: { x: 30, y: 36 } });
    await page.locator('[data-answer-to="control:polarity"]').waitFor();
    assert.match(await answer.textContent(), /negative is drawn upward/);
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });
    // The labels are one stop for the Tab key, and the arrows go from one to the next.
    await page.locator('[data-trace-labels] button').first().focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused('[data-ask="channel:forehead-4:AF7"]'), true);
    // (Four channels, and the line that says which way is up.)
    assert.deepEqual(
      await page.locator('[data-trace-labels] button').evaluateAll((buttons) => buttons.map((button) => button.tabIndex)),
      [-1, 0, -1, -1, -1]
    );
    // The question mark asks about whatever has the focus.
    await page.keyboard.press('?');
    await page.locator('[data-answer-to="channel:forehead-4:AF7"]').waitFor();
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });

    // A mark over the traces: what kind of thing it is, and this one in its own numbers.
    await slider.focus();
    const spindles = page.locator('[data-trace-marks] li[title="Spindle"] button');
    for (let pages = 0; pages < 80 && (await spindles.count()) === 0; pages += 1) await page.keyboard.press('ArrowRight');
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    await spindles.first().click();
    await answer.waitFor();
    const first = await answer.getAttribute('data-answer-to');
    assert.match(first, /^event:spindle:\d+$/);
    assert.match(await answer.textContent(), /^SpindleA short burst of a faster rhythm/);
    assert.match(
      await answer.locator('[data-answer-here]').textContent(),
      /^This one\. \d+\.\d Hz for \d\.\d s, \d+ µV at its largest\. The (faster|slower) kind/
    );
    if (shots) await page.screenshot({ path: `${shots}/ask-mark.png` });
    // "See another" goes to the next one in the night: the night is there, and the answer is of that one.
    const was = Number(await slider.getAttribute('aria-valuenow'));
    await answer.locator('[data-answer-another]').click();
    await page.waitForFunction((first) => {
      const now = document.querySelector('[data-answer-to]')?.getAttribute('data-answer-to');
      return now && now !== first && document.querySelector(`[data-ask="${now}"]`) !== null;
    }, first);
    assert.match(await answer.getAttribute('data-answer-to'), /^event:spindle:\d+$/);
    assert.ok(Number(await slider.getAttribute('aria-valuenow')) > was, 'the night has gone on to the next spindle');
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });
    // A mark is a few pixels tall, and has a finger's room about it: a press that lands just under one is taken for
    // the mark it is nearest.
    const bar = await page.locator('[data-trace-marks] li[title="Spindle"]').first().boundingBox();
    assert.ok(bar.height < 8, `a mark is ${bar.height} px tall`);
    assert.ok((await spindles.first().boundingBox()).height >= 44);
    await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height + 12);
    await answer.waitFor();
    assert.match(await answer.getAttribute('data-answer-to'), /^event:/);
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });

    // A control does its own work at a press. It says what it is for at a question mark while it has the focus…
    const marks = page.locator('[data-deck-tools] [data-action="marks"]');
    const shown = await marks.getAttribute('aria-pressed');
    await marks.focus();
    await page.keyboard.press('?');
    await page.locator('[data-answer-to="control:marks"]').waitFor();
    assert.match(await answer.textContent(), /^Mark what happened, or hide the marksMarks over the traces show where the engine made/);
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });
    assert.equal(await focused('[data-action="marks"]'), true);
    // …at a press while the question mark is held down…
    const polarity = page.locator('[data-deck-tools] [data-action="polarity"]');
    await page.keyboard.down('?');
    await polarity.click();
    await page.keyboard.up('?');
    await page.locator('[data-answer-to="control:polarity"]').waitFor();
    assert.equal(await polarity.getAttribute('aria-pressed'), 'false');
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });
    // …and at a press that is held. None of the three does what the control does.
    const held = await marks.boundingBox();
    await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
    await page.mouse.down();
    await page.locator('[data-answer-to="control:marks"]').waitFor({ timeout: 3000 });
    await page.mouse.up();
    assert.equal(await marks.getAttribute('aria-pressed'), shown);
    await page.keyboard.press('Escape');
    await answer.waitFor({ state: 'detached' });
    // A press that is not held still does the control's work.
    await marks.click();
    assert.notEqual(await marks.getAttribute('aria-pressed'), shown);
    await marks.click();
    assert.equal(await marks.getAttribute('aria-pressed'), shown);
    assert.equal(await answer.count(), 0);

    // Back to lights-out, for the steps that follow.
    await slider.focus();
    await page.keyboard.press('Home');
  });

  await step('Nothing is drawn in the bedroom while the night stands still', async () => {
    // Back at lights-out the sleeper turns onto their back again and the lamp comes on: that is seen, and takes a few seconds.
    let before = (await stageInfo()).frames;
    for (let tries = 0; tries < 20; tries += 1) {
      await page.waitForTimeout(700);
      const now = (await stageInfo()).frames;
      if (now === before) break;
      before = now;
    }
    // Then the sleeper has settled, the camera is at rest and the clock is not running.
    const { frames, showing } = await stageInfo();
    assert.deepEqual(placed(showing), { room: 'bedroom', pose: 'back', view: 'bed', turned: UNTURNED });
    // The sleeper has gone to bed with the band on.
    assert.equal(showing.band.electrodes.length, 5);
    await page.waitForTimeout(1500);
    assert.equal((await stageInfo()).frames, frames);
  });

  await step('In the bedroom a hand turns the camera so far, and the keys turn it for whoever has them on the scene', async () => {
    const showing = async () => (await stageInfo()).showing;
    // Toward the foot of the bed and toward its head: each way it stops, on the side the room is seen from.
    await dragScene(600, 0);
    const foot = (await showing()).turned.round;
    await dragScene(300, 0);
    assert.equal((await showing()).turned.round, foot);
    await dragScene(-700, 0, [900, 230]);
    const head = (await showing()).turned.round;
    await dragScene(-300, 0, [900, 230]);
    assert.equal((await showing()).turned.round, head);
    assert.ok(foot < -25 && foot > -60 && head > 20 && head < 60, `from ${foot} to ${head}`);
    if (shots) {
      await atRest();
      await page.screenshot({ path: `${shots}/bed-turned.png` });
    }
    // Never from under the bed, and never from straight above it.
    await dragScene(0, -300, [300, 330]);
    const low = (await showing()).turned.high;
    await dragScene(0, 320, [300, 20]);
    const high = (await showing()).turned.high;
    assert.ok(low < 0 && low > -9 && high > 20 && high < 40, `from ${low} to ${high}`);
    await page.mouse.dblclick(300, 230);
    assert.deepEqual((await showing()).turned, UNTURNED);

    // With the focus on the scene the arrow keys are the camera's, and the night stays where it is.
    const place = () => page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow');
    const scale = () => page.locator('[data-scale]').textContent();
    const [was, gain] = [await place(), await scale()];
    await stage().focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('+');
    const keyed = (await showing()).turned;
    assert.ok(
      Math.abs(keyed.round - 24) < 1e-6 && Math.abs(keyed.high - 6) < 1e-6 && Math.abs(keyed.near - 1.15) < 1e-6,
      JSON.stringify(keyed)
    );
    assert.equal(await place(), was);
    assert.equal(await scale(), gain);
    await page.keyboard.press('Home');
    assert.deepEqual((await showing()).turned, UNTURNED);
    // Off the scene, the same keys are the night's again.
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('ArrowRight');
    assert.notEqual(await place(), was);
    assert.deepEqual((await showing()).turned, UNTURNED);
    await page.locator('[data-transport] [role="slider"]').focus();
    await page.keyboard.press('Home');
    await atRest();
  });

  await step('The band is drawn where it is worn, and not at all for a laboratory', async () => {
    const sheet = page.getByRole('dialog');
    const drawn = async () => Object.fromEntries((await stageInfo()).showing.band.electrodes.map((one) => [one.place, one.at]));
    const designed = await drawn();
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    await sheet.getByRole('radio', { name: 'How it is worn' }).click();
    // Moved up the head, the band is drawn higher: its electrodes are where the engine now listens.
    const higher = sheet.getByRole('slider', { name: 'Higher on the head' });
    await higher.focus();
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowRight');
    const raised = await drawn();
    assert.ok(raised.AF7[1] > designed.AF7[1] + 0.003 && raised.TP9[1] > designed.TP9[1] + 0.003, `${designed.AF7} became ${raised.AF7}`);
    assert.ok((await stageInfo()).showing.band.clearance > 0);
    if (shots) {
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await atRest();
      await page.screenshot({ path: `${shots}/band-raised.png` });
      await page.getByRole('button', { name: 'Band', exact: true }).click();
      await higher.focus();
    }
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowLeft');
    assert.deepEqual(await drawn(), designed);
    // A laboratory's cups are glued on: no band is drawn for it, and a cup is at each place on the head it listens at.
    await sheet.getByRole('radio', { name: 'Which band' }).click();
    await page.locator('[data-device="psg"]').click();
    await page.waitForFunction(
      () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.band?.kind === 'gel-cup'
    );
    const glued = (await stageInfo()).showing.band;
    assert.deepEqual(glued.electrodes.map((one) => one.place).sort(), ['C3', 'C4', 'E1', 'E2', 'F3', 'F4', 'M1', 'M2', 'O1', 'O2']);
    assert.ok(glued.clearance > 0 && glued.clearance < 0.003, `clear by ${glued.clearance}`);
    await page.locator('[data-device="forehead-4"]').click();
    assert.deepEqual(await drawn(), designed);
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    await page.locator('[data-deck][aria-busy="false"]').waitFor();
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    await atRest();
  });

  await step('A visit after the first opens on the workbench', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('remulator:visited')), 'yes');
  });

  await step('The night is made in a Worker, and its first page of traces is drawn', async () => {
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await page.locator('[data-transport]').count(), 1);
    // The traces are marks on the ground: a fair share of the canvas is neither ground nor grid.
    const inked = await page.evaluate(() => {
      const canvas = document.querySelector('[data-trace-deck] canvas');
      const { data } = canvas.getContext('2d').getImageData(120, 0, canvas.width - 160, canvas.height);
      let bright = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 150) bright += 1;
      return bright / (data.length / 4);
    });
    process.stdout.write(`(${(inked * 100).toFixed(1)}% of the plot is trace) `);
    assert.ok(inked > 0.01 && inked < 0.5, `the plot holds traces: ${inked}`);
    const label = await page.locator('[data-trace-deck] canvas').getAttribute('aria-label');
    // (By now the visitor reads sleep recordings: the stage is given by its letter.)
    assert.match(label, /the 4 channels of the device \(Forehead band, 4 channels\).*Epoch 1: W\./);
    // The ribbon draws each stage in its own colour: the five are in the page where it stands, and
    // the night it shows holds most of them.
    const shown = await page.evaluate(() => {
      const canvas = document.querySelector('[data-transport] [role="slider"] canvas');
      const style = getComputedStyle(canvas);
      const tokens = ['wake', 'rem', 'n1', 'n2', 'n3'].map((name) => style.getPropertyValue(`--color-stage-${name}`).trim().toLowerCase());
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      const seen = new Set();
      for (let i = 0; i < data.length; i += 4)
        seen.add(`#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
      return { tokens, drawn: tokens.filter((token) => seen.has(token)).length };
    });
    assert.equal(new Set(shown.tokens.filter(Boolean)).size, 5, `five stage colours in the page: ${shown.tokens.join(' ')}`);
    assert.ok(shown.drawn >= 4, `the ribbon draws the night's stages in their colours: ${shown.drawn} of 5`);
  });

  await step('Playing moves through the night, and pausing stops it', async () => {
    const clock = () => page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow').then(Number);
    assert.equal(await clock(), 0);
    await page.getByRole('button', { name: /^Speed/ }).click();
    await page.getByRole('button', { name: /^Speed/ }).click();
    await page.getByRole('button', { name: 'Play' }).click();
    // Played this fast, the page holds two minutes, drawn close.
    await page.locator('[data-page-note]').waitFor();
    assert.match(await page.locator('[data-page-note]').textContent(), /2 minutes to a page/);
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Pause' }).click();
    // Paused, it is a page of thirty seconds again.
    await page.locator('[data-page-note]').waitFor({ state: 'detached' });
    const reached = await clock();
    assert.ok(reached >= 15 && reached <= 60, `about a second at thirty times real speed: ${reached} s`);
    await page.waitForTimeout(400);
    assert.equal(await clock(), reached);
  });

  await step('The room is silent until it is listened to, and no audio is made before the loudspeaker is pressed', async () => {
    const listen = page.locator('[data-transport] [data-action="listen"]');
    assert.equal(await listen.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => window.audioMade), 0, 'audio contexts made by a night that was played and never listened to');
    await listen.click();
    assert.equal(await listen.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.audioMade), 1);
    await listen.click();
    assert.equal(await listen.getAttribute('aria-pressed'), 'false');
    await listen.click();
    assert.equal(await page.evaluate(() => window.audioMade), 1, 'the one context is kept');
    await listen.click();
  });

  await step('Next REM lands in REM, and the keyboard moves the playhead', async () => {
    await page.getByRole('button', { name: 'Next REM period' }).click();
    const slider = page.locator('[data-transport] [role="slider"]');
    assert.match(await slider.getAttribute('aria-valuetext'), /, R$/);
    const before = Number(await slider.getAttribute('aria-valuenow'));
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(Number(await slider.getAttribute('aria-valuenow')), before + 30);
    await page.keyboard.press('Home');
    assert.equal(Number(await slider.getAttribute('aria-valuenow')), 0);
    await page.locator('[data-trace-deck][data-ready]').waitFor();
  });

  await step('A sound dropped on the night is answered, and marked where it fell', async () => {
    const slider = page.locator('[data-transport] [role="slider"]');
    await slider.focus();
    // An hour in, the sleeper is asleep.
    for (let i = 0; i < 12; i += 1) await page.keyboard.press('Shift+ArrowRight');
    assert.equal(Number(await slider.getAttribute('aria-valuenow')), 3600);
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    await page.getByRole('button', { name: 'Make a sound in the room, here' }).click();
    const said = page.locator('[data-last-sound]');
    await said.waitFor({ timeout: 15_000 });
    const text = await said.textContent();
    assert.match(
      text,
      /A sound of 65 dB at 00:00:00: (the sleeper did not stir|the sleeper answered with a K-complex and slept on|it caused an arousal|it woke the sleeper)\./
    );
    process.stdout.write(`(${text.trim().replace(/^· /, '')}) `);
    await page.locator('[data-trace-marks] li[title="Sound"]').waitFor({ timeout: 15_000 });
    await page.keyboard.press('Home');
    await page.locator('[data-trace-deck][data-ready]').waitFor();
  });

  await step('The dock opens a sheet, and Escape closes it and gives the focus back', async () => {
    const opener = page.getByRole('button', { name: 'Sleeper', exact: true });
    await opener.click();
    const sheet = page.getByRole('dialog', { name: 'Sleeper' });
    await sheet.waitFor();
    assert.equal(await sheet.locator('button[data-sleeper]').count(), 6);
    assert.equal(await sheet.locator('button[data-sleeper="sam"]').getAttribute('aria-checked'), 'true');
    if (shots) await page.screenshot({ path: `${shots}/sheet-sleeper.png` });
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await opener.evaluate((button) => button === document.activeElement), true);
  });

  await step('Another sleeper, and another night of theirs, are each a new night', async () => {
    const bench = page.locator('[data-workbench]');
    const ribbon = () => page.locator('[data-transport] [role="slider"] canvas').evaluate((canvas) => canvas.toDataURL());
    const before = await ribbon();
    await page.getByRole('button', { name: 'Sleeper', exact: true }).click();
    await page.locator('button[data-sleeper="kai"]').click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(await bench.getAttribute('data-sleeper'), 'kai');
    assert.equal(await bench.getAttribute('data-age'), '74');
    await page.locator('[data-deck][aria-busy="false"]').waitFor();
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    const older = await ribbon();
    assert.notEqual(older, before, 'the ribbon is of another night');

    await page.getByRole('button', { name: 'Night', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Night' });
    await unfolded(sheet);
    await sheet.getByRole('button', { name: 'Make another' }).click();
    await unfolded(sheet);
    if (shots) {
      // The sheet has grown in by now.
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${shots}/sheet-night.png` });
    }
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(await bench.getAttribute('data-seed'), '8');
    await page.locator('[data-deck][aria-busy="false"]').waitFor();
    assert.notEqual(await ribbon(), older, 'and the next night is another again');
  });

  await step('The band can be changed, and compared with the laboratory on the same page', async () => {
    const bench = page.locator('[data-workbench]');
    const plot = page.locator('[data-trace-deck] canvas');
    const ribbon = () => page.locator('[data-transport] [role="slider"] canvas').evaluate((canvas) => canvas.toDataURL());
    const before = await ribbon();
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Band' });
    assert.equal(await sheet.getByRole('radiogroup', { name: 'The devices' }).getByRole('radio').count(), 5);
    if (shots) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${shots}/sheet-band.png` });
    }
    await sheet.locator('[data-device="dry-headband"]').click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(await bench.getAttribute('data-device'), 'dry-headband');
    await page.waitForFunction(() =>
      /the 5 channels of the device/.test(document.querySelector('[data-trace-deck] canvas').getAttribute('aria-label'))
    );
    // The night is the same night: a device only listens.
    assert.equal(await ribbon(), before);

    const compare = page.getByRole('button', { name: 'Compare with the sleep laboratory' });
    await compare.click();
    await page.locator('button[aria-label="Compare with the sleep laboratory"][aria-pressed="true"]').waitFor({ timeout: 5_000 });
    await page.waitForFunction(() =>
      /Under them for comparison, 6 channels of a sleep laboratory: F4-M1, C4-M1, O2-M1, E1-M2, E2-M2, Chin\./.test(
        document.querySelector('[data-trace-deck] canvas').getAttribute('aria-label')
      )
    );
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    if (shots) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${shots}/compare.png` });
    }
    // The picture is put into words: the device, its channels and how each touches the head, which way is up, and the scale.
    assert.match(
      await plot.getAttribute('aria-label'),
      /Dry headband, front and back\): F7-O1 \(contact \w+\), .*seconds, negative up, the scale bar 50 microvolts\. Epoch \d+:/
    );

    // How the band is worn changes how it touches the head and what it records, and the sheet
    // says how it touches. The night is not made again: a band only listens.
    const traces = () => plot.evaluate((canvas) => canvas.toDataURL());
    // The page of traces as it stands once nothing more is being drawn on it.
    let worn = await traces();
    for (let still = 0; still < 2;) {
      await page.waitForTimeout(250);
      const now = await traces();
      still = now === worn ? still + 1 : 0;
      worn = now;
    }
    const nights = await bench.getAttribute('data-nights');
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    await sheet.getByRole('radio', { name: 'How it is worn' }).click();
    const contacts = page.locator('[data-contacts]');
    assert.equal(await contacts.locator('li').count(), 4);
    const told = await contacts.textContent();
    const good = (text) => text.split('Good').length - 1;
    assert.ok(good(told) > 0, told);
    await sheet.getByRole('slider', { name: 'How tight' }).focus();
    await page.keyboard.press('Home');
    await page.waitForFunction((was) => document.querySelector('[data-contacts]').textContent !== was, told);
    const loose = await contacts.textContent();
    assert.ok(good(loose) < good(told), `${told} became ${loose}`);
    if (shots) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${shots}/sheet-band-loose.png` });
    }
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    // The page of traces is drawn again when the samples of the loose band arrive.
    await page.waitForFunction((was) => document.querySelector('[data-trace-deck] canvas').toDataURL() !== was, worn);
    assert.equal(await bench.getAttribute('data-nights'), nights);
    assert.equal(await ribbon(), before);
    // Worn as designed again, it touches the head and records as it did.
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    await sheet.getByRole('slider', { name: 'How tight' }).focus();
    for (let i = 0; i < 10; i += 1) await page.keyboard.press('ArrowRight');
    await page.waitForFunction((was) => document.querySelector('[data-contacts]').textContent === was, told);
    await sheet.getByRole('radio', { name: 'Which band' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.waitForFunction((was) => document.querySelector('[data-trace-deck] canvas').toDataURL() === was, worn);

    // The laboratory has nothing to be compared with but itself.
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    await page.locator('[data-device="psg"]').click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(await compare.count(), 0);
    await page.getByRole('button', { name: 'Band', exact: true }).click();
    await page.locator('[data-device="forehead-4"]').click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  await step('The page of traces can be ten seconds long, taller, and without its marks', async () => {
    const plot = page.locator('[data-trace-deck] canvas');
    const tools = page.locator('[data-deck-tools]');
    const slider = page.locator('[data-transport] [role="slider"]');
    await slider.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 12; i += 1) await page.keyboard.press('Shift+ArrowRight');
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    const thirty = await plot.evaluate((canvas) => canvas.toDataURL());

    await tools.getByRole('radio', { name: '10 s' }).click();
    await page.waitForFunction(() => /for 10 seconds/.test(document.querySelector('[data-trace-deck] canvas').getAttribute('aria-label')));
    await page.waitForTimeout(400);
    const ten = await plot.evaluate((canvas) => canvas.toDataURL());
    assert.notEqual(ten, thirty, 'ten seconds are drawn wider than thirty');

    await tools.getByRole('button', { name: 'Draw the traces larger' }).click();
    await page.waitForTimeout(300);
    assert.notEqual(await plot.evaluate((canvas) => canvas.toDataURL()), ten, 'and taller when asked');
    if (shots) await page.screenshot({ path: `${shots}/ten-seconds.png` });

    // Positive up turns the head's channels over, and back.
    let taller = await plot.evaluate((canvas) => canvas.toDataURL());
    for (let still = 0; still < 2;) {
      await page.waitForTimeout(250);
      const now = await plot.evaluate((canvas) => canvas.toDataURL());
      still = now === taller ? still + 1 : 0;
      taller = now;
    }
    const turn = tools.getByRole('button', { name: /^Draw positive up/ });
    await turn.click();
    await page.waitForFunction((was) => document.querySelector('[data-trace-deck] canvas').toDataURL() !== was, taller);
    await turn.click();
    await page.waitForFunction((was) => document.querySelector('[data-trace-deck] canvas').toDataURL() === was, taller);

    const marks = tools.getByRole('button', { name: /^Mark what happened/ });
    assert.equal(await marks.getAttribute('aria-pressed'), 'true');
    await marks.click();
    assert.equal(await page.locator('[data-trace-marks]').count(), 0);

    // At its limit a height button says it is unavailable, and the key that pressed it keeps the focus.
    const larger = tools.getByRole('button', { name: 'Draw the traces larger' });
    await larger.focus();
    await page.keyboard.press('Enter');
    assert.equal(await tools.locator('[data-scale]').textContent(), '10 µV');
    assert.equal(await larger.getAttribute('aria-disabled'), 'true');
    await page.keyboard.press('Enter');
    assert.equal(await tools.locator('[data-scale]').textContent(), '10 µV');
    assert.ok(await larger.evaluate((button) => button === document.activeElement), 'the focus stays on it');
    await tools.getByRole('button', { name: 'Draw the traces smaller' }).click();

    // As it was, for the steps that follow.
    await marks.click();
    await tools.getByRole('button', { name: 'Draw the traces smaller' }).click();
    await tools.getByRole('radio', { name: '30 s' }).click();
    await page.waitForFunction(() => /for 30 seconds/.test(document.querySelector('[data-trace-deck] canvas').getAttribute('aria-label')));
  });

  await step('The palette does all that the buttons do, and a key does the common things', async () => {
    const place = () => page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow').then(Number);
    // What the buttons of the page can do now.
    const pressed = await page.evaluate(() =>
      [...document.querySelectorAll('[data-action]:not([disabled])')]
        .filter((element) => !element.closest('[data-palette]'))
        .map((element) => element.getAttribute('data-action'))
    );
    assert.ok(pressed.includes('band') && pressed.includes('play') && pressed.includes('marks'), `${pressed}`);
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.locator('[data-palette]');
    await palette.waitFor();
    const listed = await palette
      .locator('[role="option"]')
      .evaluateAll((options) => options.map((option) => option.getAttribute('data-action')));
    for (const id of new Set(pressed)) assert.ok(listed.includes(id), `the palette does not list ${id}`);
    for (const id of ['back', 'forward', 'guide']) assert.ok(listed.includes(id), `the palette does not list ${id}`);
    if (shots) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${shots}/palette.png` });
    }

    // Typing narrows the list, and Enter does the first of what is left.
    await page.keyboard.type('link');
    assert.deepEqual(
      await palette.locator('[role="option"]').evaluateAll((options) => options.map((option) => option.getAttribute('data-action'))),
      ['link']
    );
    await page.keyboard.press('Enter');
    await palette.waitFor({ state: 'detached' });
    await page.locator('[data-word]').waitFor();
    // It opens a sheet as the dock does, and Escape closes the palette with nothing done.
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('band');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'Band' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.keyboard.press('ControlOrMeta+k');
    await palette.waitFor();
    await page.keyboard.press('Escape');
    await palette.waitFor({ state: 'detached' });

    // From anywhere on the page: M hides the marks and shows them, the arrows turn the page.
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    const marks = page.locator('button[data-action="marks"]');
    const before = await marks.getAttribute('aria-pressed');
    await page.keyboard.press('m');
    assert.notEqual(await marks.getAttribute('aria-pressed'), before);
    await page.keyboard.press('m');
    assert.equal(await marks.getAttribute('aria-pressed'), before);
    const was = await place();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(
      (earlier) => Number(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuenow')) > earlier,
      was
    );
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(
      (earlier) => Number(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuenow')) <= earlier,
      was
    );
    // Space plays and pauses when nothing else has the focus.
    await page.keyboard.press(' ');
    await page.getByRole('button', { name: 'Pause' }).waitFor();
    await page.keyboard.press(' ');
    await page.getByRole('button', { name: 'Play' }).waitFor();

    // The single keys can be turned off: a letter then does nothing, and Space and the arrows still work.
    const single = async (on) => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      const keys = page.getByRole('dialog', { name: 'Settings' }).getByRole('switch', { name: 'Single keys' });
      if ((await keys.getAttribute('aria-checked')) !== String(on)) await keys.click();
      assert.equal(await keys.getAttribute('aria-checked'), String(on));
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    };
    await single(false);
    await page.keyboard.press('m');
    assert.equal(await marks.getAttribute('aria-pressed'), before);
    await page.keyboard.press(' ');
    await page.getByRole('button', { name: 'Pause' }).waitFor();
    await page.keyboard.press(' ');
    await page.getByRole('button', { name: 'Play' }).waitFor();
    await single(true);
    await page.keyboard.press('m');
    assert.notEqual(await marks.getAttribute('aria-pressed'), before);
    await page.keyboard.press('m');
  });

  await step('The engine in the page makes the same nights as the one here', async () => {
    const { fingerprint } = await import('../packages/engine/src/selfcheck.ts');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const shown = page.locator('[data-fingerprint]');
    await shown.waitFor({ timeout: 20_000 });
    const theirs = await shown.textContent();
    process.stdout.write(`(${theirs}) `);
    assert.equal(theirs, fingerprint());
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });

  await step('A shared link reopens the same night', async () => {
    const bench = page.locator('[data-workbench]');
    const slider = page.locator('[data-transport] [role="slider"]');
    await slider.focus();
    await page.keyboard.press('Home');
    // An hour in, with the laboratory beside the band: the link carries both.
    for (let i = 0; i < 12; i += 1) await page.keyboard.press('Shift+ArrowRight');
    const compare = page.getByRole('button', { name: 'Compare with the sleep laboratory' });
    if ((await compare.getAttribute('aria-pressed')) !== 'true') await compare.click();
    await page.waitForFunction(() =>
      /Under them for comparison/.test(document.querySelector('[data-trace-deck] canvas').getAttribute('aria-label'))
    );
    await page.locator('[data-trace-deck][data-ready]').waitFor();
    await page.getByRole('button', { name: 'Copy a link to this night' }).click();
    await page.locator('[data-word]').waitFor();
    assert.match(page.url(), /#night=1\.[A-Za-z0-9_-]+$/);
    const picture = (target) =>
      Promise.all(
        ['[data-transport] [role="slider"] canvas', '[data-trace-deck] canvas'].map((selector) =>
          target.locator(selector).evaluate((canvas) => canvas.toDataURL())
        )
      );
    const wanted = {
      sleeper: await bench.getAttribute('data-sleeper'),
      age: await bench.getAttribute('data-age'),
      seed: await bench.getAttribute('data-seed'),
      device: await bench.getAttribute('data-device')
    };

    // Someone else opens the link: no first visit to go through, and the same night to the pixel. (They are shown
    // as much at first as whoever made it: a beginner's ribbon is a little shorter, for the stage's name in words.)
    const other = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
    await other.goto(page.url());
    await other.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const theirs = other.locator('[data-workbench]');
    assert.deepEqual(
      {
        sleeper: await theirs.getAttribute('data-sleeper'),
        age: await theirs.getAttribute('data-age'),
        seed: await theirs.getAttribute('data-seed'),
        device: await theirs.getAttribute('data-device')
      },
      wanted
    );
    assert.equal(await other.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow'), '3600');
    await other.waitForTimeout(600);
    await page.waitForTimeout(600);
    const [theirRibbon, theirTraces] = await picture(other);
    const [ribbon, traces] = await picture(page);
    assert.ok(theirRibbon === ribbon, 'the ribbon is the same');
    assert.ok(theirTraces === traces, 'the page of traces is the same');
    await other.context().close();
  });

  await step('The next visit finds the night as it was left', async () => {
    const bench = page.locator('[data-workbench]');
    const left = {
      sleeper: await bench.getAttribute('data-sleeper'),
      age: await bench.getAttribute('data-age'),
      seed: await bench.getAttribute('data-seed'),
      device: await bench.getAttribute('data-device'),
      at: await page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow')
    };
    assert.notEqual(left.sleeper, 'sam', 'the night on show is no longer the one a first visit opens on');
    // Leaving the page keeps the place the night is at.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const again = await context.newPage();
    await again.goto(studio);
    await again.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const theirs = again.locator('[data-workbench]');
    assert.deepEqual(
      {
        sleeper: await theirs.getAttribute('data-sleeper'),
        age: await theirs.getAttribute('data-age'),
        seed: await theirs.getAttribute('data-seed'),
        device: await theirs.getAttribute('data-device'),
        at: await again.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow')
      },
      left
    );
    // No first steps, and no guide: both have been seen.
    assert.equal(await again.locator('[data-first-night], [data-guide]').count(), 0);
    await again.close();
  });

  await step('A recording ends when the battery does, and the page says so', async () => {
    // Ten and a half hours in bed, in a headset whose battery lasts nine.
    const packed = { m: 0, s: 'sam', k: 7, d: 'saline-14', n: { bedtime: '21:00', alarm: '07:30' }, t: 9 * 3600 + 120 };
    const long = await context.newPage();
    await long.goto(`${studio}#night=1.${Buffer.from(JSON.stringify(packed)).toString('base64url')}`);
    await long.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const note = long.locator('[data-battery-note]');
    await note.waitFor();
    assert.match(await note.textContent(), /The battery ran out at 06:00:00\. Nothing was recorded after that\./);
    if (shots) await long.screenshot({ path: `${shots}/battery-ended.png` });
    // Before it ran out there is no such note.
    await long.locator('[data-transport] [role="slider"]').focus();
    await long.keyboard.press('Home');
    await note.waitFor({ state: 'detached' });
    await long.close();
  });

  await step('A night is scored by hand: an hour with the keyboard alone, with no stage and no mark on the page, then graded', async () => {
    // Sam's seventh night, three hours in, through a forehead band.
    const packed = { m: 0, s: 'sam', k: 7, d: 'forehead-4', t: 3 * 3600 };
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const scorer = await theirs.newPage();
    scorer.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    scorer.on('pageerror', (error) => problems.push(String(error)));
    await scorer.goto(`${studio}#night=1.${Buffer.from(JSON.stringify(packed)).toString('base64url')}`);
    await scorer.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const bar = scorer.locator('[data-score-bar]');
    const line = scorer.locator('[data-score-line]');
    const scored = () => bar.getAttribute('data-scored').then(Number);
    const atPage = () => bar.locator('[role="slider"]').getAttribute('aria-valuenow').then(Number);
    const onPage = (wanted) =>
      scorer.waitForFunction(
        (page) => Number(document.querySelector('[data-score-bar] [role="slider"]')?.getAttribute('aria-valuenow')) === page,
        wanted
      );

    // The Score sheet is reached from the search, and a stretch begun from it, with the keyboard alone.
    await scorer.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await scorer.keyboard.press('ControlOrMeta+k');
    await scorer.locator('[data-palette]').waitFor();
    await scorer.keyboard.type('score the night');
    await scorer.keyboard.press('Enter');
    const sheet = scorer.getByRole('dialog', { name: 'Score' });
    await sheet.waitFor();
    const start = sheet.locator('[data-score="start"]');
    for (let tabs = 0; tabs < 12 && !(await start.evaluate((button) => button === document.activeElement)); tabs += 1)
      await scorer.keyboard.press('Tab');
    await scorer.keyboard.press('Enter');
    await sheet.waitFor({ state: 'detached' });
    await bar.waitFor();
    // The focus is on the bar, where the keys that say a stage are its own.
    await scorer.waitForFunction(() => document.querySelector('[data-score-bar]')?.contains(document.activeElement));
    if (shots) {
      await scorer.waitForTimeout(600);
      await scorer.screenshot({ path: `${shots}/score.png` });
    }

    // Nothing on the page says what the engine scored: the transport, its stage and the rule over the traces are gone, no
    // mark is drawn, and the dock's setup is held. The laboratory's rows are on show under the band's.
    assert.equal(await scorer.locator('[data-transport]').count(), 0);
    assert.equal(await scorer.locator('[data-epoch-rule]').count(), 0);
    assert.equal(await scorer.locator('button[data-action="marks"]').isVisible(), false);
    assert.doesNotMatch(
      await scorer.locator('[data-deck]').innerText(),
      /\b(N1|N2|N3)\b|REM sleep|Settled sleep|Deep sleep|Light sleep|Awake/
    );
    const summary = await scorer.locator('[data-trace-deck] canvas').getAttribute('aria-label');
    assert.doesNotMatch(summary, /\b(N1|N2|N3|REM)\b|stage|asleep|awake|spindle|K-complex/i);
    assert.match(summary, /for comparison/);
    assert.deepEqual(
      await scorer
        .locator('[data-dock] button')
        .evaluateAll((buttons) => buttons.map((button) => `${button.dataset.action}${button.disabled ? ' held' : ''}`)),
      ['sleeper held', 'band held', 'night held', 'neurons held', 'dreams held', 'learn held', 'score']
    );
    // The stretch is the hour from the page that was on show.
    const first = Number(await line.getAttribute('data-epoch'));
    assert.equal(first, 360);
    assert.equal(await atPage(), 1);
    assert.equal(await bar.locator('[role="slider"]').getAttribute('aria-valuemax'), '120');

    // A hint comes a step at a time, three of them, and names no stage.
    for (let steps = 0; steps < 3; steps += 1) await scorer.keyboard.press('h');
    const hinted = await line.innerText();
    assert.match(hinted, /\?.+Look .+\./);
    assert.doesNotMatch(hinted, /\b(W|N1|N2|N3|R|REM)\b|awake|wake/i);
    assert.equal(await bar.locator('button[data-action="hint"]').isDisabled(), true);

    // A stage said goes on to the next page; Z takes it back and goes back to it.
    await scorer.keyboard.press('2');
    await onPage(2);
    assert.equal(await scored(), 1);
    await scorer.keyboard.press('z');
    await onPage(1);
    assert.equal(await scored(), 0);

    // Half an hour, a key a page: what is scored is kept, and the page loaded again offers to go on with it.
    const keys = ['w', '1', '2', '2', '3', 'r'];
    for (let page = 0; page < 60; page += 1) await scorer.keyboard.press(keys[page % keys.length]);
    assert.equal(await scored(), 60);
    await scorer.reload();
    await scorer.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await scorer.getByRole('button', { name: 'Score', exact: true }).click();
    const again = scorer.getByRole('dialog', { name: 'Score' });
    await again.locator('[data-score="go-on"]').click();
    await again.waitFor({ state: 'detached' });
    await bar.waitFor();
    await scorer.waitForFunction(() => document.querySelector('[data-score-bar]')?.contains(document.activeElement));
    assert.equal(await scored(), 60);
    assert.equal(await atPage(), 61);
    for (let page = 60; page < 120; page += 1) await scorer.keyboard.press(keys[page % keys.length]);
    assert.equal(await scored(), 120);

    // G grades: the share that agrees, kappa, a table of what was said for what, and the pages scored otherwise with their rules.
    await scorer.keyboard.press('g');
    const graded = scorer.getByRole('dialog', { name: 'Graded' });
    await graded.waitFor();
    assert.equal(await graded.locator('[data-graded]').getAttribute('data-pages'), '120');
    assert.match(
      await graded.locator('[data-graded-sum]').innerText(),
      /^120 pages scored\. \d+ % agree with the engine: Cohen’s kappa -?\d\.\d\d, /
    );
    const table = await graded
      .locator('[data-confusion] tbody tr')
      .evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('td')].slice(0, 5).map((cell) => Number(cell.textContent))));
    assert.equal(
      table.flat().reduce((sum, one) => sum + one, 0),
      120
    );
    const agreed = table.reduce((sum, row, at) => sum + row[at], 0);
    assert.equal(await graded.locator('[data-miss]').count(), 120 - agreed);
    assert.match(
      await graded.locator('[data-miss]').first().innerText(),
      /^Epoch \d+ · \d\d:\d\d(:\d\d)? · You said (W|N1|N2|N3|R)\. The engine scored it (W|N1|N2|N3|R): [a-z]/
    );
    if (shots) {
      await scorer.waitForTimeout(600);
      await scorer.screenshot({ path: `${shots}/graded.png` });
    }
    // The engine's stage of every page, read off the grade: those scored otherwise are listed, the rest were as said.
    const truth = Array.from({ length: 120 }, (_, at) => ['W', 'N1', 'N2', 'N2', 'N3', 'R'][at % 6]);
    for (const [epoch, stage] of await graded
      .locator('[data-miss]')
      .evaluateAll((items) => items.map((item) => [Number(item.dataset.miss), item.dataset.truth])))
      truth[epoch - first] = stage;

    // A page scored otherwise is gone back to: it says what it was given and why, and its marks can be shown again.
    const missed = graded.locator('[data-miss]').first();
    const where = Number(await missed.getAttribute('data-miss'));
    await missed.getByRole('button', { name: 'Go to it' }).click();
    await graded.waitFor({ state: 'detached' });
    await onPage(where - first + 1);
    assert.match(await line.innerText(), /You said (W|N1|N2|N3|R)\. The engine scored it (W|N1|N2|N3|R): /);
    assert.equal(await scorer.locator('button[data-action="marks"]').isVisible(), true);

    // Scored again as the engine scored it, page by page with the keyboard, the stretch agrees on every page: a kappa of 1.
    await bar.locator('[role="slider"]').focus();
    await scorer.keyboard.press('Home');
    await onPage(1);
    const key = { W: 'w', N1: '1', N2: '2', N3: '3', R: 'r' };
    for (const stage of truth) await scorer.keyboard.press(key[stage]);
    await scorer.keyboard.press('g');
    await graded.waitFor();
    assert.equal(await graded.locator('[data-graded]').getAttribute('data-kappa'), '1.00');
    assert.equal(await graded.locator('[data-miss]').count(), 0);
    await scorer.keyboard.press('Escape');
    await graded.waitFor({ state: 'detached' });

    // Stopping gives the night back: the transport and its stage, and the dock.
    await bar.getByRole('button', { name: 'Stop scoring' }).click();
    await scorer.locator('[data-transport]').waitFor();
    assert.equal(await scorer.locator('[data-dock] button:disabled').count(), 0);
    // The grades are listed under the sheet's More, in this browser.
    await scorer.getByRole('button', { name: 'Score', exact: true }).click();
    const listed = scorer.getByRole('dialog', { name: 'Score' });
    await listed.waitFor();
    const more = listed.getByRole('button', { name: 'More' });
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    assert.ok((await listed.locator('[data-past-grades] li').count()) >= 2);
    await scorer.keyboard.press('Escape');
    await listed.waitFor({ state: 'detached' });
    await theirs.close();
  });

  await step('The lesson on scoring ends in Score: its pages are scored, graded, and those scored otherwise shown again', async () => {
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const learner = await theirs.newPage();
    learner.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    learner.on('pageerror', (error) => problems.push(String(error)));
    await learner.goto(`${studio}#learn=score-a-stretch`);
    const guide = learner.locator('[data-guide][data-lesson="score-a-stretch"]');
    await guide.waitFor({ timeout: 30_000 });
    for (let steps = 0; steps < 2; steps += 1) await guide.getByRole('button', { name: 'Next' }).click();
    await guide.getByRole('button', { name: 'Done' }).click();
    const end = learner.getByRole('dialog', { name: 'Score a stretch of night' });
    await end.waitFor();
    // Scoring is what is left to do: it is the tinted action, and finishing without it the other way out.
    const score = end.locator('[data-lesson-score]');
    assert.equal(await score.textContent(), 'Score these 12 pages');
    await score.click();
    await guide.waitFor({ state: 'detached' });
    const bar = learner.locator('[data-score-bar]');
    await bar.waitFor();
    assert.equal(await bar.locator('[role="slider"]').getAttribute('aria-valuemax'), '12');
    // The lesson is remembered as taken, and the address no longer names it.
    assert.equal(await learner.evaluate(() => localStorage.getItem('remulator:learned')), '["score-a-stretch"]');
    assert.equal(new URL(learner.url()).hash, '');
    // Every page said to be wake: the first four are, and pages of sleep follow.
    for (let page = 0; page < 12; page += 1) await bar.locator('[data-say="W"]').click();
    await bar.locator('button[data-action="grade"]').click();
    const graded = learner.getByRole('dialog', { name: 'Graded' });
    await graded.waitFor();
    assert.equal(await graded.locator('[data-graded]').getAttribute('data-pages'), '12');
    assert.ok((await graded.locator('[data-miss]').count()) >= 1);
    await graded.locator('[data-miss]').first().getByRole('button', { name: 'Go to it' }).click();
    await graded.waitFor({ state: 'detached' });
    assert.match(await learner.locator('[data-score-line]').innerText(), /You said W\. The engine scored it (N1|N2|N3|R): /);
    await theirs.close();
  });

  await step('Events are marked on a night being scored, by a drag or from the keyboard, taken back, and graded with it', async () => {
    // Leo's nineteenth night with obstructive sleep apnea at its most severe, two hours in, through the laboratory.
    const packed = { m: 0, s: 'leo', k: 19, d: 'psg', t: 2 * 3600, h: [['obstructive-apnea', 1]] };
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const marker = await theirs.newPage();
    marker.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    marker.on('pageerror', (error) => problems.push(String(error)));
    await marker.goto(`${studio}#night=1.${Buffer.from(JSON.stringify(packed)).toString('base64url')}`);
    await marker.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await marker.getByRole('button', { name: 'Score', exact: true }).click();
    const sheet = marker.getByRole('dialog', { name: 'Score' });
    await sheet.locator('[data-score="start"]').click();
    await sheet.waitFor({ state: 'detached' });
    const bar = marker.locator('[data-score-bar]');
    await bar.waitFor();
    const layer = marker.locator('[data-mark-layer]');
    const form = marker.getByRole('dialog', { name: 'Mark an event' });
    const onPage = (wanted) =>
      marker.waitForFunction(
        (page) => Number(document.querySelector('[data-score-bar] [role="slider"]')?.getAttribute('aria-valuenow')) === page,
        wanted
      );
    /** Drags across the traces from one second of the night to another, on the page on show. */
    const drag = async (from, to) => {
      const box = await layer.boundingBox();
      const pageFrom = Number(await layer.getAttribute('data-from'));
      const perSecond = Number(await layer.getAttribute('data-per-second'));
      const x = (second) => box.x + (second - pageFrom) * perSecond;
      await marker.mouse.move(x(from), box.y + box.height / 2);
      await marker.mouse.down();
      await marker.mouse.move(x((from + to) / 2), box.y + box.height / 2, { steps: 4 });
      await marker.mouse.move(x(to), box.y + box.height / 2, { steps: 4 });
      await marker.mouse.up();
    };
    const marked = () => bar.locator('button[data-action="mark"]').getAttribute('data-marked').then(Number);
    const first = Number(await layer.getAttribute('data-from'));
    assert.equal(first, 2 * 3600);

    // A drag across the traces asks what was dragged over: it is offered with the seconds the drag began and ended at.
    await drag(first + 5, first + 20);
    await form.waitFor();
    // To a tenth of a second, as far as a pixel allows.
    assert.ok(Math.abs(Number(await form.locator('[data-mark-from]').inputValue()) - 5) <= 0.1);
    assert.ok(Math.abs(Number(await form.locator('[data-mark-to]').inputValue()) - 20) <= 0.1);
    await form.getByRole('radio', { name: 'Apnea' }).click();
    await form.locator('[data-mark-it]').click();
    await form.waitFor({ state: 'detached' });
    assert.equal(await marker.locator('[data-marked-span="Apnea"]').count(), 1);
    assert.equal(await marked(), 1);
    // Z takes back a mark, as it does a stage.
    await bar.locator('button[data-action="mark"]').focus();
    await marker.keyboard.press('z');
    await marker.locator('[data-marked-span]').waitFor({ state: 'detached' });
    assert.equal(await marked(), 0);

    // From the keyboard alone: E opens the form over the middle of the page, the seconds are typed, the kind chosen with the arrows.
    await marker.keyboard.press('e');
    await form.waitFor();
    assert.equal(await form.locator('[data-mark-from]').inputValue(), '10');
    await form.locator('[data-mark-from]').fill('3');
    await form.locator('[data-mark-to]').fill('8.5');
    await form.getByRole('radio', { name: 'Arousal' }).focus();
    await marker.keyboard.press('ArrowRight');
    await marker.keyboard.press('ArrowRight');
    await marker.keyboard.press('ArrowRight');
    assert.equal(await form.getByRole('radio', { name: 'Leg movement' }).getAttribute('aria-checked'), 'true');
    assert.equal(await form.locator('[data-mark-it]').innerText(), 'Mark a leg movement');
    await form.locator('[data-mark-to]').focus();
    await marker.keyboard.press('Enter');
    await form.waitFor({ state: 'detached' });
    assert.equal(await marker.locator('[data-marked-span="Leg movement"]').count(), 1);
    // A mark that does not fit the page is not made.
    await bar.locator('button[data-action="mark"]').click();
    await form.waitFor();
    await form.locator('[data-mark-to]').fill('31');
    assert.equal(await form.locator('[data-mark-it]').isDisabled(), true);
    // The marks of the page are listed in the form, each to be taken off.
    assert.equal(await form.locator('[data-page-mark]').count(), 1);
    await form
      .locator('[data-page-mark]')
      .getByRole('button', { name: /^Take it off: Leg movement, 3 to 8\.5 seconds$/ })
      .click();
    assert.equal(await form.locator('[data-page-mark]').count(), 0);
    await marker.keyboard.press('Escape');
    await form.waitFor({ state: 'detached' });
    assert.equal(await marked(), 0);

    // Twenty pages scored and one arousal marked: the grade sets the marks against the events the engine counts on them.
    await drag(first + 12, first + 16);
    await form.waitFor();
    await form.locator('[data-mark-it]').click();
    await form.waitFor({ state: 'detached' });
    await bar.locator('[data-say="N2"]').focus();
    for (let page = 0; page < 20; page += 1) await marker.keyboard.press('2');
    await marker.keyboard.press('g');
    const graded = marker.getByRole('dialog', { name: 'Graded' });
    await graded.waitFor();
    const marks = graded.locator('[data-marks-graded]');
    await marks.waitFor();
    // Ten minutes of the most severe apnea hold events the engine counts, and the one arousal marked is in the table.
    const before = Number(await marks.getAttribute('data-missed-events'));
    assert.ok(before >= 2, `${before} events missed in ten minutes of severe apnea`);
    assert.equal(await marks.locator('[data-mark-kind="arousal"]').count(), 1);
    const missed = marks.locator('[data-missed-event]').first();
    const kind = await missed.getAttribute('data-missed-event');
    const [start, end] = [Number(await missed.getAttribute('data-start')), Number(await missed.getAttribute('data-end'))];
    const found = async () => Number(await marks.locator(`[data-mark-kind="${kind}"] td`).nth(1).innerText());
    const foundBefore = await found();
    if (shots) {
      await marker.waitForTimeout(600);
      await marker.screenshot({ path: `${shots}/marks-graded.png` });
    }

    // An event missed is gone back to, and marked where the grade says it is: graded again, it is found.
    await missed.getByRole('button', { name: 'Go to it' }).click();
    await graded.waitFor({ state: 'detached' });
    const page = Math.floor(start / 30);
    await onPage(page - first / 30 + 1);
    const [left, right] = [Math.max(start, page * 30), Math.min(end, page * 30 + 30)];
    const inset = Math.min(0.5, (right - left) / 4);
    await drag(left + inset, right - inset);
    await form.waitFor();
    const named = { arousal: 'Arousal', apnea: 'Apnea', hypopnea: 'Hypopnea', 'limb-movement': 'Leg movement' };
    await form.getByRole('radio', { name: named[kind] }).click();
    await form.locator('[data-mark-it]').click();
    await form.waitFor({ state: 'detached' });
    if (shots) {
      await marker.waitForTimeout(400);
      await marker.screenshot({ path: `${shots}/marked.png` });
    }
    await bar.locator('button[data-action="grade"]').click();
    await graded.waitFor();
    assert.equal(Number(await marks.getAttribute('data-missed-events')), before - 1);
    assert.equal(await found(), foundBefore + 1);
    await theirs.close();
  });

  await step('A mystery sleeper: their night is scored with what they have out of sight, then named, told and graded', async () => {
    // The visitor's own night is Sam's seventh.
    const packed = { m: 0, s: 'sam', k: 7, d: 'forehead-4' };
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const solver = await theirs.newPage();
    solver.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    solver.on('pageerror', (error) => problems.push(String(error)));
    await solver.goto(`${studio}#night=1.${Buffer.from(JSON.stringify(packed)).toString('base64url')}`);
    await solver.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const bench = solver.locator('[data-workbench]');
    const sheet = solver.getByRole('dialog', { name: 'Score' });
    const bar = solver.locator('[data-score-bar]');
    const slider = bar.locator('[role="slider"]');
    const theirNight = async () => {
      await solver.waitForFunction(() => document.querySelector('[data-score="their-night"]')?.disabled === false, null, {
        timeout: 30_000
      });
      await sheet.locator('[data-score="their-night"]').click();
      await sheet.waitFor({ state: 'detached' });
      await bar.waitFor();
      await solver.waitForFunction(() => document.querySelector('[data-score-bar]')?.contains(document.activeElement));
    };

    // They are met from the Score sheet: who they are and what they say, and nothing of what they have.
    await solver.locator('[data-dock] [data-action="score"]').click();
    await sheet.locator('[data-score="meet"]').click();
    const card = sheet.locator('[data-case]');
    await card.waitFor();
    const met = await solver.evaluate(() => localStorage.getItem('remulator:mystery'));
    assert.match(met, /^[a-z-]+\.[a-z]+\.\d+$/);
    const [condition, sleeper, seed] = met.split('.');
    // Who they are, then what is said: in their own words, or with whoever says it named first (whoever shares the room,
    // their doctor).
    assert.match(await card.innerText(), /^A mystery sleeper\n+[A-Z][a-z]+, \d+\n+(?:[A-Z][^:\n“]*: )?“/);
    await solver.waitForFunction(() => document.querySelector('[data-score="their-night"]')?.disabled === false, null, { timeout: 30_000 });
    assert.equal(await bench.getAttribute('data-sleeper'), sleeper);
    assert.equal(await bench.getAttribute('data-seed'), seed);
    assert.equal(await bench.getAttribute('data-device'), 'psg');
    if (shots) {
      await solver.waitForTimeout(600);
      await solver.screenshot({ path: `${shots}/mystery-card.png` });
    }
    await theirNight();

    // The whole night is theirs to score, from lights out. Nothing on the page names a condition, no link to the night is
    // offered, and no stage or mark is shown.
    assert.equal(await slider.getAttribute('aria-valuemax'), '960');
    assert.equal(await slider.getAttribute('aria-valuenow'), '1');
    const page = (await solver.locator('body').innerText()).toLowerCase();
    for (const word of [
      'apnea',
      'insomnia',
      'narcolepsy',
      'behaviour disorder',
      'limb movements',
      'grinding',
      'sleepwalking',
      'nightmare',
      'depression',
      'jet lag'
    ])
      assert.equal(page.includes(word), false, word);
    assert.equal(await solver.locator('[data-action="link"]').count(), 0);
    assert.equal(await solver.locator('[data-transport]').count(), 0);
    assert.equal(await solver.locator('button[data-action="marks"]').isVisible(), false);

    // A few pages are scored; a reload brings the visitor's own night back, and the mystery is there to go on with.
    for (const key of ['w', 'w', 'w', 'w', '1', '2']) await solver.keyboard.press(key);
    await solver.waitForFunction(() => document.querySelector('[data-score-bar]')?.getAttribute('data-scored') === '6');
    await solver.reload();
    await solver.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await bench.getAttribute('data-sleeper'), 'sam');
    assert.equal(await bench.getAttribute('data-seed'), '7');
    await solver.locator('[data-dock] [data-action="score"]').click();
    assert.match(await sheet.locator('[data-score="meet"]').innerText(), /^Go on with [A-Z][a-z]+, \d+$/);
    await sheet.locator('[data-score="meet"]').click();
    await theirNight();
    assert.equal(await bar.getAttribute('data-scored'), '6');
    assert.equal(await slider.getAttribute('aria-valuenow'), '7');

    // Grading asks first what they have, and grades nothing until it is said.
    await solver.keyboard.press('g');
    const graded = solver.getByRole('dialog', { name: 'Graded' });
    await graded.waitFor();
    assert.equal(await graded.locator('[data-graded]').count(), 0);
    assert.equal(await graded.locator('[data-condition]').count(), 11);
    assert.match(await graded.innerText(), /not a diagnostic tool, not medical advice/);
    assert.equal(await graded.locator('[data-name]').isDisabled(), true);
    // It is said wrongly on purpose: the first that is not theirs.
    const wrong = await graded
      .locator('[data-condition]')
      .evaluateAll((buttons, truth) => buttons.map((button) => button.dataset.condition).find((id) => id !== truth), condition);
    await graded.locator(`[data-condition="${wrong}"]`).click();
    if (shots) await solver.screenshot({ path: `${shots}/mystery-naming.png` });
    await graded.locator('[data-name]').click();
    const debrief = graded.locator('[data-debrief]');
    await debrief.waitFor();
    assert.equal(await debrief.getAttribute('data-truth'), condition);
    assert.equal(await debrief.getAttribute('data-said'), wrong);
    assert.equal(await debrief.getAttribute('data-right'), 'false');
    const told = await debrief.innerText();
    assert.match(told, /^Not this time\. [A-Z][a-z]+ has .+, set to (moderate|severe)\./);
    assert.match(told, /would show otherwise\./);
    assert.match(told, /not a diagnostic tool, not medical advice/);
    assert.ok((await debrief.locator('[data-sign]').count()) >= 1);
    assert.equal(await graded.locator('[data-graded]').getAttribute('data-pages'), '6');
    if (shots) {
      await solver.waitForTimeout(400);
      await solver.screenshot({ path: `${shots}/mystery-debrief.png` });
    }

    // A moment that shows it is gone to: the night is on show as it is, with the stage and the marks.
    const where = Math.floor(Number(await debrief.locator('[data-sign]').first().getAttribute('data-page')));
    await debrief.locator('[data-sign]').first().getByRole('button', { name: 'Go to it' }).click();
    await graded.waitFor({ state: 'detached' });
    await solver.waitForFunction(
      (wanted) => document.querySelector('[data-score-line]')?.getAttribute('data-epoch') === String(wanted),
      where
    );
    assert.match(await solver.locator('[data-score-line]').innerText(), /^Epoch \d+ · (Not scored\.|You said)/);
    assert.equal(await solver.locator('button[data-action="marks"]').isVisible(), true);

    // Stopped, their night is the visitor's own, and the mystery is listed as named.
    await bar.locator('[data-action="stop-scoring"]').click();
    await solver.locator('[data-transport]').waitFor();
    assert.equal(await bench.getAttribute('data-seed'), seed);
    assert.equal(await solver.evaluate(() => localStorage.getItem('remulator:mystery')), null);
    await solver.locator('[data-dock] [data-action="score"]').click();
    const more = sheet.getByRole('button', { name: 'More' });
    if ((await more.getAttribute('aria-expanded')) === 'false') await more.click();
    assert.match(await sheet.locator('[data-past-mysteries]').innerText(), /You said .+\. It was .+\./);
    assert.match(await sheet.locator('[data-past-grades]').innerText(), /a mystery · 6 pages/);
    assert.equal(await sheet.locator('[data-score="meet"]').innerText(), 'Meet them');
    await theirs.close();
  });

  await step(
    'Real or Remulator: two pages of one stage, one of them real, told once chosen, counted, and more with no network',
    async () => {
      const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert');
      const real = await theirs.newPage();
      real.on(
        'console',
        (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
      );
      real.on('pageerror', (error) => problems.push(String(error)));
      // The way to it is in Score.
      await real.goto(studio);
      await real.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
      await real.getByRole('button', { name: 'Score', exact: true }).click();
      const sheet = real.getByRole('dialog', { name: 'Score' });
      await sheet.waitFor();
      await sheet.locator('a[data-score="real"]').click();
      await real.waitForURL(`${origin}/real/`);
      const pair = (count) => real.locator(`[data-pair="${count}"][data-ready]`);
      await pair(1).waitFor({ timeout: 60_000 });
      if (shots) {
        await real.waitForTimeout(400);
        await real.screenshot({ path: `${shots}/real-pair.png` });
      }
      // Two pages, both drawn, and the one stage both are of named: nothing says which is real.
      assert.equal(await real.locator('[data-page]').count(), 2);
      assert.equal(await real.locator('[data-real]').count(), 0);
      const both = await real.locator('[data-both]').getAttribute('data-both');
      assert.ok(['W', 'N1', 'N2', 'N3', 'R'].includes(both), both);
      const inked = await real.locator('[data-page] canvas').evaluateAll((canvases) =>
        canvases.map((canvas) => {
          const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          let lit = 0;
          for (let at = 0; at < data.length; at += 4) if (data[at] > 120) lit += 1;
          return lit;
        })
      );
      assert.ok(
        inked.every((lit) => lit > 2000),
        `pixels drawn: ${inked.join(', ')}`
      );
      // Chosen, the pair is told: which page is real, and each page's stage, the one named for both.
      await real.locator('[data-choose="a"]').click();
      await real.locator('[data-told]').waitFor();
      assert.equal(await real.locator('[data-real]').count(), 1);
      assert.deepEqual(await real.locator('[data-page]').evaluateAll((pages) => pages.map((page) => page.dataset.stage)), [both, both]);
      const right = (await real.locator('[data-page="a"]').getAttribute('data-real')) !== null;
      assert.equal(await real.locator('[data-told]').getAttribute('data-told'), right ? 'right' : 'wrong');
      const tally = real.locator('[data-tally]');
      assert.deepEqual([await tally.getAttribute('data-pairs'), await tally.getAttribute('data-right')], ['1', right ? '1' : '0']);
      assert.match(await real.locator('[data-credit]').innerText(), /Bitbrain Open Access Sleep \(BOAS\) dataset[\s\S]*CC0/);
      if (shots) await real.screenshot({ path: `${shots}/real-told.png` });
      // Once open, the page needs no network: two more pairs come with it off.
      await theirs.setOffline(true);
      for (const [count, page] of [
        [2, 'b'],
        [3, 'a']
      ]) {
        await real.locator('[data-next]').click();
        await pair(count).waitFor({ timeout: 30_000 });
        await real.locator(`[data-choose="${page}"]`).click();
        await real.locator('[data-told]').waitFor();
      }
      assert.equal(await tally.getAttribute('data-pairs'), '3');
      await theirs.setOffline(false);
      // The count is kept in the browser: there when the page is loaded again, by stage, and started again when asked.
      await real.reload();
      await real.locator('[data-tally][data-pairs="3"]').waitFor({ timeout: 30_000 });
      assert.ok((await real.locator('[data-tally-stage]').count()) >= 1);
      await real.locator('[data-forget]').click();
      await real.locator('[data-tally][data-pairs="0"]').waitFor();
      await theirs.close();
    }
  );

  await step('The built site holds each sleeper’s files, as the pack lists them', async () => {
    const folder = 'app/dist/pack/sleepers/sam';
    const { files } = JSON.parse(readFileSync(`${folder}/contents.json`, 'utf8'));
    assert.ok(files.length > 10, `${files.length} files are listed`);
    for (const { name, bytes } of files) assert.equal(statSync(`${folder}/${name}`).size, bytes, name);
    // And they are the files the lock names.
    const lock = JSON.parse(readFileSync('tools/assets/pack.lock.json', 'utf8'));
    assert.deepEqual(Object.keys(lock.sleepers.sam.files).sort(), files.map((file) => file.name).sort());
  });

  await step('A sleeper’s 3D says how much of it has come, can be stopped, and can be asked for after all', async () => {
    const slow = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    const said = [];
    slow.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
    // The largest of the files is held back.
    let held = true;
    await slow.route(/\/pack\/sleepers\/sam\/sleeper\.bin$/, async (route) => {
      while (held) await new Promise((resolve) => setTimeout(resolve, 100));
      await route.continue().catch(() => undefined);
    });
    await slow.goto(studio);
    // It is said over the scene itself, where the sleeper will be.
    const line = slow.locator('[data-waiting="scene"]');
    const bar = line.getByRole('progressbar', { name: 'Loading the 3D scene' });
    await bar.waitFor({ timeout: 30_000 });
    // The other files come: what is here grows, and is said in megabytes.
    await slow.waitForFunction(
      () => Number(document.querySelector('[data-waiting="scene"] [role="progressbar"]')?.getAttribute('aria-valuenow')) > 20
    );
    assert.match(await bar.getAttribute('aria-valuetext'), /^[0-9]+\.[0-9] of [0-9]+\.[0-9] megabytes$/);
    assert.match(await line.textContent(), /The 3D scene\s*[0-9]+\.[0-9] of [0-9]+\.[0-9] MB/);
    // Less than all of it is here while one file is held back, and what is seen is the still.
    assert.ok(Number(await bar.getAttribute('aria-valuenow')) < 100);
    assert.equal(await stage(slow).getAttribute('data-stage'), 'poster');
    if (shots) await slow.screenshot({ path: `${shots}/arriving.png` });
    // Stopped: the line goes, another beside the buttons says what is seen, and the still stays, whatever comes afterwards.
    await line.getByRole('button', { name: 'Stop loading the 3D scene' }).click();
    const stopped = slow.locator('[data-arriving="stopped"]');
    await stopped.waitFor();
    await line.waitFor({ state: 'detached' });
    assert.match(await stopped.textContent(), /The 3D scene is not loaded\. This is a still\./);
    held = false;
    await slow.waitForTimeout(1500);
    assert.equal(await stage(slow).getAttribute('data-stage'), 'poster');
    if (shots) await slow.screenshot({ path: `${shots}/arriving-stopped.png` });
    // Asked for after all: it comes, the line goes, and the scene is live with the sleeper in it.
    await stopped.getByRole('button', { name: 'Load the 3D scene' }).click();
    await slow.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await line.waitFor({ state: 'detached' });
    assert.equal(await slow.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.pose), 'upright');
    assert.deepEqual(said, []);
    await slow.context().close();
  });

  await step('With the network and the processor slowed, the stage says what is waited for, and is never long without it', async () => {
    const waited = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    waited.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    waited.on('pageerror', (error) => problems.push(String(error)));
    // A line of six megabits a second, and a processor a quarter as fast.
    const slowed = await waited.context().newCDPSession(waited);
    await slowed.send('Network.enable');
    await slowed.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 80,
      downloadThroughput: (6 * 1024 * 1024) / 8,
      uploadThroughput: (1024 * 1024) / 8
    });
    await slowed.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // The engine's own code is held back, so that the first night is not made at once.
    let held = true;
    await waited.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      while (held) await new Promise((resolve) => setTimeout(resolve, 100));
      await route.continue().catch(() => undefined);
    });
    // Twenty times a second, from before the page's own code runs: what is waited for, and what is on the page to say so.
    await waited.addInitScript(() => {
      const kept = [];
      window.kept = kept;
      const look = () => {
        const line = document.querySelector('[data-waiting]');
        const waits = [];
        if (!document.querySelector('[data-workbench]')) waits.push('the controls');
        if (
          document.querySelector('[data-stage]')?.getAttribute('data-stage') !== 'live' &&
          !document.querySelector('[data-arriving="stopped"]')
        )
          waits.push('the scene');
        if (document.querySelector('[data-skeleton], [data-deck][aria-busy="true"]')) waits.push('the night');
        kept.push([
          performance.now(),
          waits.join(', '),
          line && line.getBoundingClientRect().height > 0 ? line.textContent.replace(/\s+/g, ' ').trim() : ''
        ]);
      };
      const start = () => {
        look();
        setInterval(look, 50);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
      else start();
    });
    await waited.goto(studio);
    await waited.locator('[data-stage="live"]').waitFor({ timeout: 120_000 });
    await waited.locator('button[data-sleeper="sam"]').click();
    await waited.locator('[data-go-on]').click();
    await waited.getByRole('button', { name: 'Fit the band' }).click();
    // The fitting room is waiting for its night: the outline of the traces is there, and the stage says why.
    await waited.locator('[data-skeleton]').waitFor({ timeout: 30_000 });
    await waited.locator('[data-waiting="night"]').waitFor({ timeout: 5000 });
    if (shots) await waited.screenshot({ path: `${shots}/waiting-night.png` });
    held = false;
    await waited.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 120_000 });
    await waited.locator('[data-waiting]').waitFor({ state: 'detached' });
    await waited.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await waited.keyboard.press('End');
    await waited.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 60_000 });
    await waited.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 120_000 });
    await waited.locator('[data-guide]').getByRole('button', { name: 'Skip the guide' }).click();
    await waited.locator('[data-guide]').waitFor({ state: 'detached' });
    await waited.waitForTimeout(1000);
    // Another band, and then another night.
    await waited.getByRole('button', { name: 'Band', exact: true }).click();
    await waited.getByRole('dialog').waitFor();
    await waited.getByRole('dialog').getByRole('radio').nth(1).click();
    await waited.keyboard.press('Escape');
    await waited.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 120_000 });
    await waited.waitForTimeout(2000);
    await waited.getByRole('button', { name: 'Night', exact: true }).click();
    await waited.getByRole('dialog').waitFor();
    await unfolded(waited.getByRole('dialog'));
    await waited.getByRole('dialog').getByRole('button', { name: 'Make another' }).click();
    await waited.keyboard.press('Escape');
    await waited.waitForTimeout(3000);
    const kept = await waited.evaluate(() => window.kept);
    // The stretches in which something was waited for and nothing said so.
    let [from, longest, where] = [null, 0, ''];
    for (const [at, waits, line] of kept) {
      if (waits && !line) from ??= [at, waits];
      else if (from) {
        if (at - from[0] > longest) [longest, where] = [at - from[0], `${from[1]}, ${(from[0] / 1000).toFixed(1)} s in`];
        from = null;
      }
    }
    assert.ok(from === null, 'the page was still waiting, with nothing said, when it was left');
    assert.ok(longest <= 500, `${longest.toFixed(0)} ms went by with nothing said of ${where}`);
    // Each thing that was waited for was said in its own words, and how much of the files had come was said in figures.
    const lines = [...new Set(kept.map(([, , line]) => line.replace(/[0-9]+\.[0-9] of/, 'N of')).filter(Boolean))];
    for (const wanted of [/^Starting the 3D scene/, /^The 3D scene ?N of [0-9]+\.[0-9] MB/, /^Building the 3D scene/, /^Making the night/])
      assert.ok(
        lines.some((line) => wanted.test(line)),
        `${wanted} was not said: ${lines.join(' | ')}`
      );
    // And nothing is said once nothing is waited for.
    assert.equal(await waited.locator('[data-waiting]').count(), 0);
    if (shots) console.log(`\n    said: ${lines.join(' | ')}; the longest with nothing said, ${longest.toFixed(0)} ms`);
    await waited.context().close();
  });

  await step('The head can be looked into: the cortex is there, and the page says that it is a model', async () => {
    const looked = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    const said = [];
    looked.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
    looked.on('pageerror', (error) => said.push(String(error)));
    const inside = () => looked.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.inside);
    await looked.goto(studio);
    await looked.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    // Before a sleeper is chosen there is no head to look into, and no button for it.
    assert.equal(await looked.getByRole('button', { name: 'See inside the head' }).count(), 0);
    await looked.locator('button[data-sleeper="sam"]').click();
    await looked.locator('[data-go-on]').click();
    await looked.getByRole('button', { name: 'Fit the band' }).click();
    await looked.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const button = looked.getByRole('button', { name: 'See inside the head' });
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    assert.equal(await inside(), false);
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    await looked.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.inside === true);
    // For as long as it is looked at, the page says what it is, and what it is not.
    const note = looked.locator('[data-inside-note]');
    await note.waitFor();
    assert.match(
      (await note.textContent()).replace(/\s+/g, ' '),
      /A model of fifteen patches of cortex.*It is not a picture of single cells\./
    );
    await looked.waitForTimeout(1500);
    if (shots) await looked.screenshot({ path: `${shots}/inside-fitting.png` });
    // It holds into the night, where the cortex is told what it is making as the night plays.
    await looked.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await looked.keyboard.press('End');
    await looked.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
    await looked.locator('[data-guide]').getByRole('button', { name: 'Skip the guide' }).click();
    await looked.locator('[data-guide]').waitFor({ state: 'detached' });
    assert.equal(await inside(), true);
    await looked.getByRole('button', { name: 'Next REM period' }).click();
    await looked.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.setView('face'));
    await looked.waitForTimeout(4000);
    if (shots) await looked.screenshot({ path: `${shots}/inside-night.png` });
    // The palette's key does what the button does: the head is whole again, and the note is gone.
    await looked.locator('[data-stage]').focus();
    await looked.keyboard.press('i');
    await looked.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.inside === false);
    await note.waitFor({ state: 'detached' });
    assert.equal(await looked.getByRole('button', { name: 'See inside the head' }).getAttribute('aria-pressed'), 'false');
    // The note can be closed. A small button stands in its place, and whoever closed it with a key is on that button.
    const focused = (locator) => locator.evaluate((element) => element === document.activeElement);
    const about = looked.getByRole('button', { name: 'About this view' });
    await looked.keyboard.press('i');
    await note.waitFor();
    assert.equal(await about.count(), 0);
    const close = note.getByRole('button', { name: 'Close this note' });
    await close.focus();
    await looked.keyboard.press('Enter');
    await note.waitFor({ state: 'detached' });
    await about.waitFor();
    assert.ok(await focused(about), 'the focus is on the button that brings the note back');
    if (shots) await looked.screenshot({ path: `${shots}/inside-note-closed.png` });
    // It stays closed: on the next visit the head is looked into and the note is not there, and the button is.
    const again = async () => {
      await looked.reload();
      await looked.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 30_000 });
      await looked.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
      await looked.getByRole('button', { name: 'See inside the head' }).click();
      await looked.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.inside === true);
    };
    await again();
    await about.waitFor();
    assert.equal(await note.count(), 0);
    // The button brings it back, with what it says, and it is open on the visit after that.
    await about.click();
    await note.waitFor();
    assert.match((await note.textContent()).replace(/\s+/g, ' '), /A model of fifteen patches of cortex/);
    assert.ok(await focused(close), 'the focus is on the button that closes the note');
    assert.equal(await about.count(), 0);
    await again();
    await note.waitFor();
    // In a window as narrow as a phone the note is not over the head it is about: it stands over the traces.
    await looked.setViewportSize({ width: 390, height: 844 });
    await looked.waitForTimeout(1200);
    const [noted, head, deck] = await looked.evaluate(() => {
      const box = (element) => element.getBoundingClientRect().toJSON();
      const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
      return [box(document.querySelector('[data-inside-note]')), stage.subject(), box(document.querySelector('[data-deck]'))];
    });
    assert.ok(
      noted.bottom <= deck.top + 1 && noted.top >= (head.top + head.bottom) / 2,
      `the note, from ${noted.top} to ${noted.bottom}, is under the head (${head.top} to ${head.bottom})`
    );
    if (shots) await looked.screenshot({ path: `${shots}/inside-note-phone.png` });
    assert.deepEqual(said, []);
    await looked.context().close();
  });

  await step('Hair worn another way is drawn that way: long hair hangs, and lies on the pillow', async () => {
    const worn = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    const said = [];
    worn.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
    worn.on('pageerror', (error) => said.push(String(error)));
    const hair = () => worn.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.hair);
    await worn.goto(studio);
    await worn.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await worn.locator('button[data-sleeper="sam"]').click();
    await worn.locator('[data-go-on]').click();
    await worn.getByRole('button', { name: 'Fit the band' }).click();
    await worn.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    // As the sleeper comes, their hair is a crop.
    assert.equal(await hair(), 'crop');
    await worn.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await worn.keyboard.press('End');
    await worn.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
    await worn.locator('[data-guide]').getByRole('button', { name: 'Skip the guide' }).click();
    await worn.locator('[data-guide]').waitFor({ state: 'detached' });
    await worn.getByRole('button', { name: 'Pause' }).click();
    const wear = async (way) => {
      await worn.getByRole('button', { name: 'Sleeper', exact: true }).click();
      const sheet = worn.getByRole('dialog', { name: 'Sleeper' });
      await sheet.waitFor();
      const ways = sheet.getByRole('radiogroup', { name: 'Hair' });
      if (!(await ways.isVisible().catch(() => false))) await sheet.getByRole('button', { name: 'More' }).click();
      await ways.getByRole('radio', { name: way, exact: true }).click();
      await worn.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await worn.locator('[data-deck][aria-busy="false"]').waitFor();
    };
    // Locs and braids hang. This sleeper's hair is coily: worn loose it stands out from the head, and is drawn as a deep crop.
    for (const [way, drawn] of [
      ['Locs', 'long'],
      ['Loose', 'crop'],
      ['Braids', 'long'],
      ['Shaved', 'crop'],
      ['Cropped', 'crop']
    ]) {
      await wear(way);
      await worn.waitForFunction(
        (drawn) => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.hair === drawn,
        drawn
      );
      if (shots && way !== 'Cropped' && way !== 'Shaved') {
        await worn.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.setView('face'));
        await worn.waitForTimeout(2500);
        await worn.screenshot({ path: `${shots}/hair-${way.toLowerCase()}.png` });
      }
    }
    assert.deepEqual(said, []);
    await worn.context().close();
  });

  await step('The sleeper’s body of a moment is drawn in the frame the page’s own change for it is painted in', async () => {
    const framed = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    // Before the page's own code: every animation frame is counted, and it is known whether a frame's callbacks are running.
    await framed.addInitScript(() => {
      const probe = { phase: 0, inFrame: false, stamp: -1 };
      window.probe = probe;
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        ask((now) => {
          if (now !== probe.stamp) {
            probe.stamp = now;
            probe.phase += 1;
          }
          probe.inFrame = true;
          callback(now);
          probe.inFrame = false;
        });
    });
    await framed.goto(studio);
    await framed.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await framed.locator('button[data-sleeper="sam"]').click();
    await framed.locator('[data-go-on]').click();
    await framed.getByRole('button', { name: 'Fit the band' }).click();
    await framed.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await framed.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await framed.keyboard.press('End');
    await framed.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
    await framed.locator('[data-guide]').getByRole('button', { name: 'Skip the guide' }).click();
    await framed.locator('[data-guide]').waitFor({ state: 'detached' });
    await framed.waitForTimeout(2500);
    // The night plays. Each time the page tells the stage of a moment's body, and each time the stage draws, is noted.
    const { told, drew } = await framed.evaluate(
      () =>
        new Promise((done) => {
          const probe = window.probe;
          const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
          const [told, drew] = [[], []];
          const tell = stage.setBody;
          stage.setBody = (body) => {
            told.push({ phase: probe.phase, inFrame: probe.inFrame });
            return tell(body);
          };
          const stop = stage.onFrame(() => drew.push(probe.phase));
          setTimeout(() => {
            stop();
            stage.setBody = tell;
            done({ told, drew });
          }, 4000);
        })
    );
    assert.ok(told.length > 150, `the stage was told of ${told.length} moments in four seconds`);
    // The page changes after a frame's callbacks: its own change is painted with the next frame. The
    // stage draws that moment in the next frame's callbacks, and so is painted with it.
    assert.equal(told.filter((one) => one.inFrame).length, 0);
    const frames = new Set(drew);
    const next = told.slice(0, -1).filter((one) => frames.has(one.phase + 1)).length;
    assert.ok(next >= 0.98 * (told.length - 1), `${next} of ${told.length - 1} moments were drawn in the frame after they were told`);
    await framed.context().close();
  });

  await step('A machine is measured for its tier once, and is given the same one each time it is measured', async () => {
    const given = [];
    for (let run = 0; run < 3; run += 1) {
      const fresh = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
      await fresh.goto(studio);
      await fresh.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
      const told = await fresh.evaluate(() => {
        const { tier, measured } = document.querySelector('[data-stage] canvas[data-own-context]').stage;
        return { tier, measured, kept: JSON.parse(localStorage.getItem('remulator:tier')) };
      });
      // What the measurement gave is what is drawn at, and what the page keeps for the next visit.
      assert.ok(told.measured > 0, `the measurement took ${told.measured} ms`);
      assert.deepEqual(told.kept, { tier: told.tier, by: 'measured' });
      given.push(told);
      // The next visit does not measure again.
      await fresh.reload();
      await fresh.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
      assert.deepEqual(
        await fresh.evaluate(() => {
          const { tier, measured } = document.querySelector('[data-stage] canvas[data-own-context]').stage;
          return { tier, measured };
        }),
        { tier: told.tier, measured: null }
      );
      await fresh.context().close();
    }
    assert.deepEqual(
      [...new Set(given.map((one) => one.tier))].length,
      1,
      `the tiers given were ${given.map((one) => one.tier).join(', ')}`
    );
    process.stdout.write(`(${given[0].tier}; the measurement took ${given.map((one) => one.measured.toFixed(1)).join(', ')} ms) `);
  });

  await step('A visitor who chooses another tier has the scene made again at it', async () => {
    const chosen = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
    const said = [];
    chosen.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
    await chosen.goto(studio);
    await chosen.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await chosen.locator('button[data-sleeper="sam"]').click();
    await chosen.locator('[data-go-on]').click();
    const drawn = () =>
      chosen.evaluate(() => {
        const { tier, showing } = document.querySelector('[data-stage] canvas[data-own-context]').stage;
        return { tier, pixels: showing.pixels, pose: showing.pose };
      });
    const before = await drawn();
    await chosen.getByRole('button', { name: 'Settings' }).click();
    // It is set once and left: among what Settings keeps folded for a beginner.
    await unfolded(chosen.getByRole('dialog', { name: 'Settings' }));
    const detail = chosen.getByRole('radiogroup', { name: 'The scene’s detail' });
    await detail.waitFor();
    // The sheet says what this computer was measured for, and shows it chosen.
    assert.equal(
      await detail.getByRole('radio', { checked: true }).textContent(),
      { finest: 'Finest', fine: 'Fine', light: 'Light', lightest: 'Lightest' }[before.tier]
    );
    await detail.getByRole('radio', { name: 'Lightest', exact: true }).click();
    await chosen.waitForFunction(
      () => {
        const made = document.querySelector('[data-stage] canvas[data-own-context]')?.stage;
        return (
          made?.tier === 'lightest' && made.showing.pose === 'upright' && document.querySelector('[data-stage]').dataset.stage === 'live'
        );
      },
      null,
      { timeout: 30_000 }
    );
    // The lightest tier draws one device pixel for a CSS pixel at most, where the finer ones draw two.
    const after = await drawn();
    assert.ok(after.pixels <= 1 + 1e-9, `the lightest tier drew ${after.pixels} device pixels`);
    assert.ok(before.tier === 'lightest' || before.pixels > after.pixels);
    assert.deepEqual(await chosen.evaluate(() => JSON.parse(localStorage.getItem('remulator:tier'))), { tier: 'lightest', by: 'chosen' });
    if (shots) await chosen.screenshot({ path: `${shots}/tier-lightest.png` });
    // And back to the finest: the choice holds over a reload.
    await detail.getByRole('radio', { name: 'Finest', exact: true }).click();
    await chosen.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.tier === 'finest', null, {
      timeout: 30_000
    });
    await chosen.reload();
    await chosen.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    assert.equal(await chosen.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.tier), 'finest');
    assert.deepEqual(said, []);
    await chosen.context().close();
  });

  await step('A scene whose GPU is taken from the page is made again, with the still shown meanwhile', async () => {
    const taken = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    const said = [];
    // The browser itself says that the context was lost: that is what this step does to it.
    taken.on('console', (message) => {
      if (['error', 'warning'].includes(message.type()) && !/CONTEXT_LOST_WEBGL/.test(message.text())) said.push(message.text());
    });
    // Drawn with WebGL 2, whose context a page can be made to lose.
    await taken.addInitScript(() => delete Navigator.prototype.gpu);
    await taken.goto(studio);
    await taken.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    assert.equal(await taken.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.backend), 'webgl2');
    await taken.evaluate(() => {
      const canvas = document.querySelector('[data-stage] canvas[data-own-context]');
      window.first = canvas;
      canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    });
    // Another scene, on a canvas of its own, comes in over the still, with the sleeper seated in it.
    await taken.waitForFunction(
      () => {
        const canvas = document.querySelector('[data-stage] canvas[data-own-context]');
        return (
          canvas !== window.first &&
          canvas?.stage?.showing.pose === 'upright' &&
          document.querySelector('[data-stage]').dataset.stage === 'live'
        );
      },
      null,
      { timeout: 30_000 }
    );
    assert.deepEqual(said, []);
    await taken.context().close();
  });

  await step('Every style block in the page is one the policy allows by its hash', async () => {
    const blocks = await page.evaluate(() => [...document.querySelectorAll('style')].map((style) => style.textContent));
    const allowed = contentSecurityPolicy('header');
    for (const text of blocks) {
      const hash = `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;
      assert.ok(allowed.includes(`'${hash}'`), `a style block is not in the policy: ${text.slice(0, 60)}…`);
    }
  });

  await step('A wait, a failure and a browser that lacks something each have a shape of their own', async () => {
    const visited = () => localStorage.setItem('remulator:visited', 'yes');
    const picture = async (target, name) => {
      if (!shots) return;
      await target.waitForTimeout(300);
      await target.screenshot({ path: `${shots}/state-${name}.png` });
    };

    // The engine's program is slow to arrive: the deck is there in outline while the night is made.
    const slow = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    await slow.addInitScript(visited);
    await slow.route(/\/assets\/worker-[^/]*\.js$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await slow.goto(studio);
    await slow.locator('[data-skeleton]').waitFor({ timeout: 20_000 });
    assert.equal(await slow.locator('[data-skeleton] .sr-only').textContent(), 'Making the night.');
    await picture(slow, 'waiting');
    await slow.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await slow.context().close();

    // It never arrives: the page says so in plain words, and starting it again works once it can.
    const stopped = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    await stopped.addInitScript(visited);
    let blocked = true;
    await stopped.route(/\/assets\/worker-[^/]*\.js$/, (route) => (blocked ? route.abort() : route.continue()));
    await stopped.goto(studio);
    const failure = stopped.locator('[data-error]');
    await failure.waitFor({ timeout: 20_000 });
    assert.match(await failure.textContent(), /The night could not be made\..*Nothing is lost/);
    await picture(stopped, 'engine-stopped');
    blocked = false;
    await failure.getByRole('button', { name: 'Start the engine again' }).click();
    await stopped.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await stopped.context().close();

    // A browser that lets the page keep nothing: every visit is a first one, and Settings says why.
    const forgetful = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    await forgetful.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        }
      });
    });
    await forgetful.goto(studio);
    // Nothing is kept, the answer to the first question among it: it is asked, and the answer holds for the visit.
    await forgetful.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
    await forgetful.locator('button[data-level="expert"]').click();
    // The steps are the same at either level: who sleeps, the band, the fitting room, good night.
    await forgetful.locator('[data-first-night="sleeper"] [data-go-on]').click();
    await forgetful.getByRole('button', { name: 'Fit the band' }).click();
    await forgetful.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await forgetful.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await forgetful.keyboard.press('End');
    await forgetful.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 30_000 });
    // An expert's night is not guided.
    assert.equal(await forgetful.locator('[data-first-night], [data-guide]').count(), 0);
    await forgetful.reload();
    await forgetful.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
    await forgetful.locator('button[data-level="beginner"]').click();
    await forgetful.locator('[data-first-night="sleeper"]').waitFor({ timeout: 30_000 });
    // Whoever says, while choosing, that they read sleep recordings after all goes on choosing: the level says what
    // is shown first, and nothing of where a first visit is.
    await search('Level: Expert', forgetful);
    await forgetful.locator('[data-first-night="sleeper"]').waitFor();
    assert.equal(await forgetful.locator('[data-deck]').count(), 0);
    await forgetful.getByRole('button', { name: 'Settings' }).click();
    await forgetful.locator('[data-note="storage"]').waitFor();
    await picture(forgetful, 'nothing-kept');
    await forgetful.context().close();

    // A browser that cannot draw the moving scene: the still stands in, and the night works as anywhere.
    const flat = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    await flat.addInitScript(() => {
      localStorage.setItem('remulator:visited', 'yes');
      Object.defineProperty(navigator, 'gpu', { value: undefined });
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) {
        return /webgl|webgpu/.test(kind) ? null : original.call(this, kind, ...rest);
      };
    });
    await flat.goto(studio);
    await flat.locator('[data-stage="still"]').waitFor({ timeout: 30_000 });
    await flat.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await flat.getByRole('button', { name: 'Settings' }).click();
    await flat.locator('[data-note="scene"]').waitFor();
    // Nor can it draw the glass: the controls are plain ones, and Settings says so where the choice would be.
    await flat.locator('[data-note="glass"]').waitFor();
    assert.equal(await flat.getByRole('switch', { name: 'Plain controls' }).count(), 0);
    await picture(flat, 'no-moving-scene');
    await flat.context().close();
  });

  await step('The plain look draws every control, with no glass and nothing missing', async () => {
    const plain = await (await visitor({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
    const said = [];
    plain.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') said.push(message.text());
    });
    await plain.addInitScript(() => {
      localStorage.setItem('remulator:visited', 'yes');
      localStorage.setItem('remulator:guided', 'yes');
      localStorage.setItem('remulator:plain-controls', 'on');
    });
    await plain.goto(studio);
    await plain.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await plain.evaluate(() => document.documentElement.hasAttribute('data-plain')), true);

    // A slider is there to see and to hold, and the keys move it.
    await plain.getByRole('button', { name: 'Sleeper', exact: true }).click();
    const age = plain.getByRole('dialog', { name: 'Sleeper' }).getByRole('slider', { name: 'Age' });
    const held = await age.boundingBox();
    assert.ok(held.height >= 40 && held.width > 300, `the slider is ${held.width} by ${held.height}`);
    const before = await age.getAttribute('aria-valuetext');
    await age.focus();
    await plain.keyboard.press('ArrowRight');
    await plain.waitForFunction((was) => document.querySelector('input.plain-range')?.getAttribute('aria-valuetext') !== was, before);
    await plain.keyboard.press('ArrowLeft');
    if (shots) {
      await plain.waitForTimeout(500);
      await plain.screenshot({ path: `${shots}/plain-sleeper.png` });
    }
    await plain.keyboard.press('Escape');
    // The sheet has gone before the next one is asked for: a press that lands on its way out opens nothing.
    await plain.getByRole('dialog').waitFor({ state: 'detached' });

    // The switch that chose the look is there too, and on, with no word beside it that is not the app's.
    await plain.getByRole('button', { name: 'Settings', exact: true }).click();
    const look = plain.getByRole('switch', { name: 'Plain controls' });
    assert.equal(await look.isChecked(), true);
    const size = await look.boundingBox();
    assert.ok(size.width >= 44 && size.height >= 28, `the switch is ${size.width} by ${size.height}`);
    assert.equal(await plain.getByText('Notifications').count(), 0);
    if (shots) {
      // Once the sheet has come all the way in.
      await plain.waitForTimeout(500);
      await plain.screenshot({ path: `${shots}/plain-settings.png` });
    }
    assert.deepEqual(said, []);
    await plain.context().close();
  });

  await step('A beginner’s first view of every sheet fits a small window, with five things to set or fewer', async () => {
    // The level is set from the search as well as in Settings. A beginner's sheets open folded; an expert's open whole.
    const level = async (name) => {
      await page.keyboard.press('ControlOrMeta+k');
      await page.locator('[data-palette]').waitFor();
      await page.keyboard.type(`Level: ${name}`);
      await page.keyboard.press('Enter');
      await page.locator('[data-palette]').waitFor({ state: 'detached' });
      // The action is done once the palette has gone.
      await page.waitForFunction((wanted) => localStorage.getItem('remulator:level') === wanted, name.toLowerCase(), { timeout: 5000 });
    };
    await level('Beginner');
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const name of ['Sleeper', 'Band', 'Night', 'Neurons', 'Dreams', 'Score', 'Settings']) {
      await page.getByRole('button', { name, exact: true }).click();
      const sheet = page.getByRole('dialog', { name });
      await sheet.waitFor();
      await page.waitForTimeout(300);
      const view = await sheet.evaluate((element) => {
        const body = [...element.querySelectorAll('div')].find((div) => getComputedStyle(div).overflowY === 'auto');
        // The glass kit keeps a checkbox a pixel wide inside its switch, for a form to read: that is not a second thing to set.
        const shown = (node) => node.offsetParent !== null && !node.closest('[hidden]') && node.offsetWidth > 2;
        // A group of choices is one thing to set; so is each slider, switch, field and button of its own.
        const groups = [...body.querySelectorAll('[role="radiogroup"]')].filter(shown);
        // A question mark that holds words sets nothing.
        const alone = [...body.querySelectorAll('button, [role="slider"], [role="switch"], input, select')].filter(
          (node) => shown(node) && node.type !== 'hidden' && !node.matches('[data-hint]') && !groups.some((group) => group.contains(node))
        );
        // Nothing of the sheet lies under its own edge: only the part under its head scrolls.
        return {
          spills: body.scrollHeight - body.clientHeight,
          things: groups.length + alone.length,
          under: element.scrollHeight - element.clientHeight
        };
      });
      assert.ok(view.spills <= 0, `${name} scrolls by ${view.spills} px at 1280 × 720`);
      assert.ok(view.under <= 0, `${view.under} px of ${name} lie under its own edge`);
      assert.ok(view.things <= 5, `${name} opens on ${view.things} things to set`);
      // The glass kit writes a label of its own beside a switch that is given none.
      assert.equal(await sheet.getByText('Notifications').count(), 0);
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
    }
    // An expert has the rest in reach without a press: the same sheet opens with its "More" unfolded.
    await level('Expert');
    await page.getByRole('button', { name: 'Night', exact: true }).click();
    const whole = page.getByRole('dialog', { name: 'Night' });
    assert.equal(await whole.getByRole('button', { name: 'More' }).getAttribute('aria-expanded'), 'true');
    await whole.getByRole('slider', { name: 'Sleep owed' }).waitFor();
    await page.keyboard.press('Escape');
    await whole.waitFor({ state: 'detached' });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await step(
    'Words that do not fit on one line are behind a question mark: shown on a hover, kept by a press, put away by Escape',
    async () => {
      const page = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
      page.on(
        'console',
        (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
      );
      page.on('pageerror', (error) => problems.push(String(error)));
      await page.goto(studio);
      await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
      const said = async (button) => page.locator(`[id="${await button.getAttribute('aria-describedby')}"]`);
      const open = async (name) => {
        await page.getByRole('button', { name, exact: true }).click();
        const sheet = page.getByRole('dialog', { name });
        await sheet.waitFor();
        // The pointer goes to the sheet's title, off any question mark that came to lie under it as the sheet arrived.
        await sheet.getByRole('heading', { name, exact: true }).hover();
        await page.waitForTimeout(350);
        return sheet;
      };
      const shut = async (sheet) => {
        await page.keyboard.press('Escape');
        await sheet.waitFor({ state: 'detached' });
      };
      let sheet = await open('Dreams');
      const heading = sheet.getByRole('heading', { name: 'Dreams', exact: true });
      // Words that fit stand on their line, with no question mark.
      await sheet.getByText('The sleeper is called until they wake, and asked what was going on.').waitFor();
      assert.equal(await sheet.getByRole('button', { name: 'About Wake and ask' }).count(), 0);
      // Words that do not are the question mark's description, and are not on the sheet until they are asked for.
      const schedule = sheet.getByRole('button', { name: 'About Woken on a schedule', exact: true });
      const words = await said(schedule);
      assert.match(await words.textContent(), /^As in studies that wake sleepers through the night/);
      assert.equal(await words.isVisible(), false);
      // A pointer resting on the question mark shows them, and they go a moment after it has left.
      await schedule.hover();
      await words.waitFor({ state: 'visible' });
      await heading.hover();
      await words.waitFor({ state: 'hidden' });
      // A press keeps them. Escape puts them away and leaves the sheet open; so does a press anywhere else.
      await schedule.click();
      await heading.hover();
      await page.waitForTimeout(500);
      assert.ok(await words.isVisible(), 'the words are kept once the pointer has left');
      await page.keyboard.press('Escape');
      await words.waitFor({ state: 'hidden' });
      assert.ok(await sheet.isVisible(), 'Escape put the words away, not the sheet');
      await schedule.click();
      await words.waitFor({ state: 'visible' });
      await heading.click();
      await words.waitFor({ state: 'hidden' });
      // From the keyboard: brought to the question mark, they are shown; taken on from it, they go.
      await sheet.locator('[data-action="wake-ask"]').focus();
      await page.keyboard.press('Tab');
      await words.waitFor({ state: 'visible' });
      assert.ok(await schedule.evaluate((element) => element === document.activeElement), 'the focus is on the question mark');
      await page.keyboard.press('Tab');
      await words.waitFor({ state: 'hidden' });
      // Beside the title: how the dreams are drawn.
      const drawn = await said(sheet.getByRole('button', { name: 'About Dreams', exact: true }));
      assert.match(await drawn.textContent(), /The words of a dream are always invented/);
      // In a row that is a switch's label the mark is only to be seen. A press on it, or on its words, leaves the switch as it
      // was, and the words are still the switch's, for a screen reader.
      const lucid = sheet.getByRole('button', { name: /^Lucid dreams/ });
      if ((await lucid.getAttribute('aria-expanded')) !== 'true') await lucid.click();
      const signal = sheet.getByRole('switch', { name: /^Asked to signal a lucid dream.*when they know they are dreaming/ });
      await signal.waitFor({ state: 'attached', timeout: 5000 });
      const row = sheet.locator('label').filter({ has: page.getByRole('switch', { name: /^Asked to signal a lucid dream/ }) });
      const was = await signal.isChecked();
      await row.locator('[data-hint]').click();
      await row.locator('[data-hint-words]').waitFor({ state: 'visible' });
      await row.locator('[data-hint-words]').click();
      assert.equal(await signal.isChecked(), was);
      await page.keyboard.press('Escape');
      await row.locator('[data-hint-words]').waitFor({ state: 'hidden' });
      await shut(sheet);
      // On a phone more words are behind a question mark: a row that has room for its words on a laptop has none there.
      const bedtime = 'Bedtime. Sleep comes sooner at the hour the body clock expects it.';
      sheet = await open('Night');
      await sheet.getByText(bedtime).waitFor();
      assert.equal(await sheet.getByRole('button', { name: 'About Lights out', exact: true }).count(), 0);
      await shut(sheet);
      await page.setViewportSize({ width: 390, height: 844 });
      sheet = await open('Night');
      await sheet.getByRole('button', { name: 'About Lights out', exact: true }).waitFor();
      assert.equal((await sheet.locator('p', { hasText: bedtime }).boundingBox())?.height, 0);
      await shut(sheet);
      await page.context().close();
    }
  );

  await step('Each of the six sleepers lies in the bed when chosen, with their own hair, and every band and the kit fit them', async () => {
    const cast = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
    cast.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`));
    cast.on('pageerror', (error) => problems.push(String(error)));
    await cast.goto(studio);
    await cast.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await cast.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    const bench = cast.locator('[data-workbench]');
    // Who each is, by the engine's cast, and how the stage draws their hair: worn long, as a crop, or not at all.
    const all = [
      ['maya', '24', 'long'],
      ['noa', '38', 'long'],
      ['leo', '52', 'none'],
      ['ada', '63', 'long'],
      ['kai', '74', 'crop'],
      ['sam', '31', 'crop']
    ];
    for (const [id, age, hair] of all) {
      // A sleeper who is not in the bed yet has their files fetched: the one who was there first has theirs already.
      const fetched =
        id === 'sam' ? null : cast.waitForResponse((response) => response.url().endsWith(`/pack/sleepers/${id}/sleeper.gltf`));
      await cast.getByRole('button', { name: 'Sleeper', exact: true }).click();
      await cast.locator(`button[data-sleeper="${id}"]`).click();
      await cast.keyboard.press('Escape');
      await cast.getByRole('dialog').waitFor({ state: 'detached' });
      assert.equal((await fetched)?.ok() ?? true, true, `${id}'s file`);
      assert.equal(await bench.getAttribute('data-sleeper'), id);
      assert.equal(await bench.getAttribute('data-age'), age);
      await cast.locator('[data-deck][aria-busy="false"]').waitFor();
      await cast.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
      await cast.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
      await cast.waitForFunction(
        (drawn) => document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.showing.hair === drawn,
        hair,
        { timeout: 30_000 }
      );
      // The band is on their head, clear of the skin, wherever that head's sites are.
      await cast.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.band !== null, null, {
        timeout: 15_000
      });
      const { band } = await cast.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing);
      assert.ok(band.clearance > 0 && band.clearance < 0.004, `${id}: the band is clear of the head by ${band.clearance}`);
      if (shots) {
        await cast.waitForTimeout(1200);
        await cast.screenshot({ path: `${shots}/cast-${id}.png` });
      }
      // Every band there is to wear is put on this head in turn, and the laboratory's kit glued to it: each is made
      // for its kind of electrode, has a place for every electrode the engine listens at, and lies clear of the skin.
      await cast.getByRole('button', { name: 'Band', exact: true }).click();
      const bands = cast.getByRole('dialog', { name: 'Band' });
      for (const [device, kind, places] of [
        ['frontal-2', 'hydrogel', 3],
        ['dry-headband', 'dry-pins', 4],
        ['saline-14', 'saline-felt', 15],
        ['psg', 'gel-cup', 10],
        ['forehead-4', 'dry-fabric', 5]
      ]) {
        await bands.locator(`[data-device="${device}"]`).click();
        await cast.waitForFunction(
          (made) => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.band?.kind === made,
          kind,
          { timeout: 15_000 }
        );
        const worn = (await cast.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing)).band;
        assert.equal(worn.electrodes.length, places, `${id} in ${device}: a place for every electrode`);
        assert.ok(worn.clearance > 0 && worn.clearance < 0.004, `${id} in ${device}: clear of the head by ${worn.clearance}`);
        for (const { place, at } of worn.electrodes) assert.ok(at.every(Number.isFinite), `${id} in ${device}: ${place} is somewhere`);
      }
      await cast.keyboard.press('Escape');
      await cast.getByRole('dialog').waitFor({ state: 'detached' });
    }
    await cast.context().close();
  });

  await step('The sleeper is seen at every size, from a phone to a wide monitor', async () => {
    const sized = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    sized.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    sized.on('pageerror', (error) => problems.push(String(error)));
    await sized.goto(studio);
    await sized.locator('[data-stage="live"]').waitFor({ timeout: 30_000 });
    await sized.locator('button[data-sleeper="sam"]').click();
    await sized.locator('[data-go-on]').click();
    await sized.getByRole('button', { name: 'Fit the band' }).click();
    await sized.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    /** Where the head and shoulders are, what is over them, and what the page gives the traces: once the camera has come to rest. */
    const seen = async () => {
      let before = '';
      for (let tries = 0; tries < 40; tries += 1) {
        await sized.waitForTimeout(200);
        const now = await sized.evaluate(() =>
          JSON.stringify(document.querySelector('[data-stage] canvas[data-own-context]').stage.subject())
        );
        if (now === before && now !== 'null') break;
        before = now;
      }
      return sized.evaluate(() => {
        const boxes = (selector) =>
          [...document.querySelectorAll(selector)]
            .map((part) => part.getBoundingClientRect())
            .filter((box) => box.width > 1 && box.height > 1);
        const subject = document.querySelector('[data-stage] canvas[data-own-context]').stage.subject();
        const [name, buttons] = [boxes('[data-page-name] > *'), boxes('[data-bar] [data-scene-glass]')];
        const deck = document.querySelector('[data-deck]').getBoundingClientRect();
        // What is over the head and shoulders: whatever takes a press at any of a grid of points across them, and is not the scene's own.
        const over = new Set();
        for (let across = 0; across <= 10; across += 1)
          for (let down = 0; down <= 10; down += 1) {
            const [x, y] = [
              subject.left + ((subject.right - subject.left) * across) / 10,
              subject.top + ((subject.bottom - subject.top) * down) / 10
            ];
            if (x < 0 || y < 0 || x > innerWidth - 1 || y > innerHeight - 1) over.add('the edge of the window');
            else {
              const hit = document.elementFromPoint(x, y);
              if (hit && !hit.closest('[data-stage]'))
                over.add(hit.closest('[aria-label]')?.getAttribute('aria-label') ?? hit.tagName.toLowerCase());
            }
          }
        // The row along the top is in the sleeper's way where it reaches over them from either side.
        const under = name.some((box) => box.right > subject.left) || buttons.some((box) => box.left < subject.right);
        const top = under ? Math.max(...name.map((box) => box.bottom), ...buttons.map((box) => box.bottom)) : 0;
        return {
          over: [...over],
          tall: (subject.bottom - subject.top) / (deck.top - top),
          wide: (subject.right - subject.left) / innerWidth,
          traces: deck.height,
          share: deck.height / innerHeight,
          rows: new Set(buttons.map((box) => Math.round(box.top))).size,
          crossed: name.some((one) => buttons.some((other) => one.right > other.left && one.left < other.right && one.bottom > other.top))
        };
      });
    };
    const said = [];
    const at = async (room, floor) => {
      for (const [width, height] of SEEN_AT) {
        await sized.setViewportSize({ width, height });
        const now = await seen();
        const where = `${room}, ${width} × ${height}`;
        assert.deepEqual(now.over, [], `${where}: something is over the head and shoulders`);
        assert.ok(now.rows <= 1 && !now.crossed, `${where}: the buttons are one row, clear of the page's name`);
        assert.ok(
          now.tall >= floor.tall,
          `${where}: the head and shoulders take ${(100 * now.tall).toFixed(0)} % of the height that is free`
        );
        assert.ok(now.wide >= floor.wide, `${where}: the head and shoulders take ${(100 * now.wide).toFixed(0)} % of the window's width`);
        // The traces open no taller than they always have, and no taller in a taller window.
        assert.ok(now.share <= 0.4401, `${where}: the traces take ${(100 * now.share).toFixed(0)} % of the height`);
        said.push(
          `${where}: ${(100 * now.tall).toFixed(0)} % of the free height, ${(100 * now.wide).toFixed(0)} % of the width; the traces ${now.traces.toFixed(0)} px`
        );
        if (shots)
          await sized.screenshot({
            path: `${shots}/size-${width}x${height}-${room.includes('fitting') ? 'fitting' : 'night'}${room.includes('expert') ? '-expert' : ''}.png`
          });
        if (room.startsWith('the night') && height >= 1080)
          assert.ok(Math.abs(now.traces - 396) <= 2, `${where}: four rows are ${now.traces.toFixed(0)} px tall`);
      }
    };
    // One who sits is framed by the head and shoulders, which take over half of what is free.
    await at('the fitting room', { tall: 0.5, wide: 0.12 });
    await sized.setViewportSize({ width: 1440, height: 900 });
    await sized.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await sized.keyboard.press('End');
    await sized.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 15_000 });
    await sized.locator('[data-guide]').getByRole('button', { name: 'Skip the guide' }).click();
    await sized.locator('[data-guide]').waitFor({ state: 'detached' });
    await sized.getByRole('button', { name: 'Pause' }).click();
    // One who lies is seen with the whole bed, or as much of it as a narrow window holds: the head and shoulders are a part of that picture.
    await at('the night', { tall: 0.2, wide: 0.1 });
    // An expert's row along the top is longer, and their fitting room has the laboratory's rows under the band's: the sleeper is seen as well.
    await sized.setViewportSize({ width: 1440, height: 900 });
    await search('Level: Expert', sized);
    await sized.locator('[data-bar] [data-action="link"]').waitFor();
    await at('the night, as an expert', { tall: 0.2, wide: 0.1 });
    await sized.setViewportSize({ width: 1440, height: 900 });
    await search('Go to the fitting room', sized);
    await sized.locator('[data-workbench][data-phase="fitting"]').waitFor();
    await sized.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await sized.waitForFunction(() =>
      /for comparison/.test(document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? '')
    );
    // The bedroom gives way to the fitting room, and the camera goes to the one who sits: only then is there anything to measure.
    await sized.waitForFunction(
      () => {
        const { room, pose, view } = document.querySelector('[data-stage] canvas[data-own-context]').stage.showing;
        return room === 'studio' && pose === 'upright' && view === 'seated';
      },
      null,
      { timeout: 15_000 }
    );
    await sized.waitForTimeout(1500);
    await at('the fitting room, as an expert', { tall: 0.5, wide: 0.12 });
    if (shots) console.log(`\n    ${said.join('\n    ')}`);
    await sized.context().close();
  });

  await step('Someone who reads sleep recordings takes the same steps, and their night is not guided', async () => {
    const theirs = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    theirs.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    theirs.on('pageerror', (error) => problems.push(String(error)));
    const showing = () => theirs.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing);
    const rows = () => theirs.locator('[data-trace-deck] canvas').getAttribute('aria-label');
    await theirs.goto(studio);
    await theirs.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
    await theirs.locator('button[data-level="expert"]').click();

    // Who sleeps is chosen at either level: the first step, with nothing of a night yet, and the first of the six chosen.
    const picker = theirs.locator('[data-first-night="sleeper"]');
    await picker.waitFor({ timeout: 30_000 });
    assert.equal(await theirs.locator('[data-deck]').count(), 0);
    assert.equal(await picker.locator('button[data-sleeper="sam"]').getAttribute('aria-checked'), 'true');
    // Another is chosen, and is seated to be seen before the visitor goes on.
    await picker.locator('button[data-sleeper="maya"]').click();
    assert.equal(await picker.locator('[data-go-on]').textContent(), 'Go on with Maya');
    await theirs.waitForFunction(
      () => (document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.showing.sleeper ?? '').includes('/sleepers/maya/'),
      null,
      { timeout: 60_000 }
    );
    assert.equal((await showing()).room, 'studio');
    if (shots) {
      await theirs.waitForTimeout(800);
      await theirs.screenshot({ path: `${shots}/expert-sleeper.png` });
    }
    await picker.locator('[data-go-on]').click();

    // The band's step, with the way back to the choosing, and the fitting room: the steps are the same at either
    // level. In an expert's fitting room the laboratory's rows are beside the band's from the first.
    const bandStep = theirs.locator('[data-first-night="band"]');
    await bandStep.waitFor();
    assert.equal(await bandStep.locator('h2').textContent(), 'Put a band on Maya');
    await bandStep.getByRole('button', { name: 'Back to choosing who sleeps' }).click();
    await picker.waitFor();
    assert.equal(await picker.locator('button[data-sleeper="maya"]').getAttribute('aria-checked'), 'true');
    await picker.locator('[data-go-on]').click();
    await bandStep.getByRole('button', { name: 'Fit the band' }).click();
    await theirs.locator('[data-workbench][data-phase="fitting"]').waitFor();
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.match(await rows(), /Under them for comparison, 6 channels of a sleep laborator/);
    if (shots) {
      await theirs.waitForTimeout(1500);
      await theirs.screenshot({ path: `${shots}/expert-first-fitting.png` });
    }
    await theirs.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await theirs.keyboard.press('End');

    // Good night, and no guide: the one they chose, the forehead band, the ordinary night at lights-out, at rest.
    const bench = theirs.locator('[data-workbench][data-phase="night"]');
    await bench.waitFor({ timeout: 30_000 });
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await bench.getAttribute('data-sleeper'), 'maya');
    assert.equal(await bench.getAttribute('data-device'), 'forehead-4');
    assert.equal(await theirs.locator('[data-first-night], [data-guide]').count(), 0);
    const slider = theirs.locator('[data-transport] [role="slider"]');
    assert.equal(await slider.getAttribute('aria-valuenow'), '0');
    await theirs.getByRole('button', { name: 'Play' }).waitFor();
    assert.match(await slider.getAttribute('aria-valuetext'), /, W$/);
    assert.match(await theirs.locator('[data-epoch-rule]').textContent(), /^Epoch 1 · W: /);
    assert.deepEqual(await barOf(theirs), ['compare', 'look', 'sites', 'inside', 'link', 'copilot', 'search', 'settings']);
    for (const name of ['page', 'marks', 'polarity'])
      assert.equal(await theirs.locator(`[data-deck-tools] [data-action="${name}"]`).isVisible(), true, name);
    await theirs.waitForFunction(
      () => document.querySelector('[data-stage] canvas[data-own-context]')?.stage?.showing.room === 'bedroom',
      null,
      {
        timeout: 30_000
      }
    );
    if (shots) {
      await theirs.waitForTimeout(1500);
      await theirs.screenshot({ path: `${shots}/expert-first.png` });
    }
    // An expert's single keys are on from the first: R goes to the first REM period.
    await theirs.keyboard.press('r');
    await theirs.waitForFunction(() =>
      /, R$/.test(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuetext'))
    );
    const left = await slider.getAttribute('aria-valuenow');
    assert.ok(Number(left) > 3000, `the first REM period is at ${left} s`);

    // The fitting room is a search away at any time: the same sleeper sits up, awake, with the band on.
    await search('Go to the fitting room', theirs);
    await theirs.locator('[data-workbench][data-phase="fitting"]').waitFor();
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await theirs.waitForFunction(
      () => {
        const { room, pose } = document.querySelector('[data-stage] canvas[data-own-context]').stage.showing;
        return room === 'studio' && pose === 'upright';
      },
      null,
      { timeout: 15_000 }
    );
    // An expert's fitting room has the laboratory's rows beside the band's: the back of the head is where closing the eyes shows.
    assert.match(await rows(), /Under them for comparison, 6 channels of a sleep laborator/);
    assert.deepEqual(await barOf(theirs), ['compare', 'look', 'sites', 'inside', 'copilot', 'search', 'settings']);
    // They can be put away there, and brought back: the button says which.
    const beside = theirs.locator('[data-bar] [data-action="compare"]');
    assert.equal(await beside.getAttribute('aria-pressed'), 'true');
    await beside.click();
    assert.equal(await beside.getAttribute('aria-pressed'), 'false');
    await theirs.waitForFunction(
      () => !/for comparison/.test(document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? '')
    );
    await beside.click();
    await theirs.waitForFunction(() =>
      /for comparison/.test(document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? '')
    );
    await theirs.locator('[data-trace-deck][data-ready]').waitFor();
    // The head can be looked through: the hair gives way, the band is drawn faint, and the standard sites are on the scalp.
    const sites = theirs.locator('[data-action="sites"]');
    assert.equal(await sites.getAttribute('aria-pressed'), 'false');
    await sites.click();
    assert.equal(await sites.getAttribute('aria-pressed'), 'true');
    assert.equal((await showing()).through, true);
    // The key does what the button does.
    await theirs.keyboard.press('x');
    assert.equal(await sites.getAttribute('aria-pressed'), 'false');
    assert.equal((await showing()).through, false);
    // The sitter does what is asked, as on a first visit.
    await theirs.getByRole('button', { name: 'Close your eyes' }).click();
    await theirs.locator('[data-last-asked]').waitFor();
    assert.match(await theirs.locator('[data-last-asked]').textContent(), /Maya closed their eyes\./);
    if (shots) {
      await theirs.waitForTimeout(2500);
      await theirs.screenshot({ path: `${shots}/expert-fitting.png` });
    }
    // There is no first night to begin: the way out is back to the night, which is where it was left and at rest.
    assert.equal(await theirs.getByRole('slider', { name: 'Slide to say good night' }).count(), 0);
    await theirs.getByRole('slider', { name: 'Slide to go back to the night' }).focus();
    await theirs.keyboard.press('End');
    await bench.waitFor({ timeout: 15_000 });
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await slider.getAttribute('aria-valuenow'), left);
    await theirs.getByRole('button', { name: 'Play' }).waitFor();
    assert.equal(await theirs.locator('[data-guide]').count(), 0);
    await theirs.waitForFunction(
      () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom',
      null,
      {
        timeout: 15_000
      }
    );

    // The Band sheet goes there too, from where a band's fit is set.
    await theirs.getByRole('button', { name: 'Band', exact: true }).click();
    const band = theirs.getByRole('dialog', { name: 'Band' });
    await band.getByRole('radio', { name: 'How it is worn' }).click();
    await band.locator('button[data-action="fitting-room"]').click();
    await band.waitFor({ state: 'detached' });
    await theirs.locator('[data-workbench][data-phase="fitting"]').waitFor();
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await theirs.getByRole('slider', { name: 'Slide to go back to the night' }).focus();
    await theirs.keyboard.press('End');
    await bench.waitFor({ timeout: 15_000 });
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await slider.getAttribute('aria-valuenow'), left);

    // The next visit asks nothing, and opens on the night as it was left.
    await theirs.reload();
    await bench.waitFor({ timeout: 30_000 });
    await theirs.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await theirs.locator('[data-first-night]').count(), 0);
    assert.equal(await slider.getAttribute('aria-valuenow'), left);
    await theirs.context().close();
  });

  await step(
    'Learn: a link opens a lesson, the sheet lists them by part, and each is taken over the night on show or its own',
    async () => {
      const learner = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
      learner.on(
        'console',
        (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
      );
      learner.on('pageerror', (error) => problems.push(String(error)));
      const bench = learner.locator('[data-workbench]');
      const guide = learner.locator('[data-guide]');
      const slider = learner.locator('[data-transport] [role="slider"]');
      const ready = () => learner.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
      const said = () => slider.getAttribute('aria-valuetext');

      // A link to a lesson opens the Studio on a night that has all the lesson shows, with the lesson at its first step.
      await learner.goto(`${studio}#learn=rem-sleep`);
      await guide.waitFor({ timeout: 30_000 });
      await ready();
      assert.equal(await guide.getAttribute('data-lesson'), 'rem-sleep');
      assert.equal(await guide.getAttribute('data-guide'), 'first');
      assert.match(await guide.textContent(), /^REM sleep · 1 of 4REM sleepThe trace is low and mixed/);
      assert.equal(await bench.getAttribute('data-sleeper'), 'sam');
      // The night is where the lesson's first step is: in REM sleep, with the laboratory's rows under the band's for the chin.
      await learner.waitForFunction(() =>
        /, R$/.test(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuetext'))
      );
      await learner.waitForFunction(() =>
        /for comparison/.test(document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? '')
      );
      // While a lesson is taken, who sleeps, what with and when are held, and so is scoring the night; Learn is not.
      assert.deepEqual(
        await learner
          .locator('[data-dock] button')
          .evaluateAll((buttons) => buttons.map((button) => `${button.dataset.action}${button.disabled ? ' held' : ''}`)),
        ['sleeper held', 'band held', 'night held', 'neurons held', 'dreams held', 'learn', 'score held']
      );
      if (shots) {
        await learner.waitForTimeout(1500);
        await learner.screenshot({ path: `${shots}/lesson-step.png` });
      }
      // The next step is the eyes: the page is ten seconds long for it, and what is said of the dart is its own numbers.
      await guide.getByRole('button', { name: 'Next' }).click();
      await learner.locator('[data-guide="dart"]').waitFor();
      assert.equal(await learner.locator('[role="radiogroup"][aria-label="Length of a page"] [aria-checked="true"]').textContent(), '10 s');
      assert.match(await guide.textContent(), /A quick turn: \d+° (to the (left|right)|up|down)/);
      assert.match(await said(), /, R$/);
      // What the caption speaks of can be asked about, as anywhere.
      await guide.getByRole('button', { name: 'Why do the eyes show in the traces?' }).click();
      await learner.locator('[data-answer-to="event:eye-movement"]').waitFor();
      await learner.keyboard.press('Escape');
      await learner.locator('[data-answer-to]').waitFor({ state: 'detached' });
      // Back is a step back; the steps end in "Done".
      await guide.getByRole('button', { name: 'Back' }).click();
      await learner.locator('[data-guide="first"]').waitFor();
      for (let steps = 0; steps < 6 && (await guide.getByRole('button', { name: 'Next' }).count()) > 0; steps += 1)
        await guide.getByRole('button', { name: 'Next' }).click();
      assert.equal(await guide.getAttribute('data-guide'), 'longest');
      assert.match(await guide.textContent(), /REM sleep · 4 of 4/);

      // After the last step: what can now be done, one thing to try, the words to know, and two questions.
      await guide.getByRole('button', { name: 'Done' }).click();
      const end = learner.getByRole('dialog', { name: 'REM sleep' });
      await end.waitFor();
      await learner.getByRole('button', { name: 'Play' }).waitFor();
      assert.match(await end.textContent(), /You can nowTell REM sleep from wake\..*TryPress “Next REM” in the transport/s);
      // Each word to know is said there, in the words it is said in anywhere.
      const words = end.locator('[data-lesson-words] details');
      assert.equal(await words.count(), 3);
      await words.first().locator('summary').click();
      assert.match(await words.first().textContent(), /^REM sleep \(R\)The sleep most vivid dreams come from/);
      // A question is answered as soon as a choice is made, with its reason in this night's own numbers.
      const questions = end.locator('[data-lesson-check] > li');
      assert.equal(await questions.count(), 2);
      await questions.nth(0).getByRole('button', { name: 'The heart is slow' }).click();
      assert.match(
        await questions.nth(0).locator('[data-lesson-answer]').textContent(),
        /^Not quite: The chin is slack\. In REM sleep the muscles are held slack/
      );
      await questions.nth(0).getByRole('button', { name: 'The chin is slack' }).click();
      assert.match(await questions.nth(0).locator('[data-lesson-answer]').textContent(), /^Yes\. In REM sleep/);
      await questions.nth(1).getByRole('button').first().click();
      assert.match(
        await questions.nth(1).locator('[data-lesson-answer]').textContent(),
        /^(Yes\.|Not quite: [\d h min]+\.) \d+ (h \d+ )?min after sleep began\. This night has \d+ stretches of it\.$/
      );
      if (shots) {
        await learner.waitForTimeout(500);
        await learner.screenshot({ path: `${shots}/lesson-end.png` });
      }
      // "Back to the night" goes back to the last step; "Finish" ends the lesson, which is remembered as taken.
      await end.getByRole('button', { name: 'Back to the night' }).click();
      await end.waitFor({ state: 'detached' });
      assert.equal(await guide.getAttribute('data-guide'), 'longest');
      await guide.getByRole('button', { name: 'Done' }).click();
      await end.locator('[data-lesson-finish]').click();
      await guide.waitFor({ state: 'detached' });
      assert.equal(await learner.evaluate(() => localStorage.getItem('remulator:learned')), '["rem-sleep"]');
      // The address no longer names the lesson, and the dock is the visitor's again.
      assert.equal(new URL(learner.url()).hash, '');
      assert.equal(await learner.locator('[data-dock] button:disabled').count(), 0);

      // The Learn sheet lists the lessons by part, and says which have been taken.
      const open = async () => {
        await learner.getByRole('button', { name: 'Learn', exact: true }).click();
        const sheet = learner.getByRole('dialog', { name: 'Learn' });
        await sheet.waitFor();
        return sheet;
      };
      let sheet = await open();
      assert.deepEqual(
        await sheet
          .locator('[data-part]')
          .evaluateAll((parts) =>
            parts.map((part) => `${part.querySelector('h3').textContent}: ${part.querySelectorAll('button[data-lesson]').length}`)
          ),
        [
          'A night: 8',
          'The signals: 5',
          'A band is a lens: 6',
          'Breathing, conditions and substances: 18',
          'Dreams: 3',
          'Score it yourself: 1',
          'How sleep is switched: 5'
        ]
      );
      assert.equal(await sheet.locator('[data-lesson-done]').count(), 1);
      assert.match(await sheet.locator('button[data-lesson="rem-sleep"]').textContent(), /Taken$/);
      if (shots) {
        await learner.waitForTimeout(600);
        await learner.screenshot({ path: `${shots}/learn-sheet.png` });
      }
      const lessons = await sheet.locator('button[data-lesson]').evaluateAll((buttons) => buttons.map((button) => button.dataset.lesson));
      assert.equal(lessons.length, 46);
      await learner.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });

      // Every lesson opens at its first step, with nothing lacking: over the night on show, or in a night of its own where no ordinary
      // night holds what it shows. And it has its own address while it is taken.
      for (const id of lessons) {
        sheet = await open();
        await sheet.locator(`button[data-lesson="${id}"]`).click();
        await sheet.waitFor({ state: 'detached' });
        await learner.locator(`[data-guide][data-lesson="${id}"]`).waitFor({ timeout: 15_000 });
        await ready();
        assert.match(await guide.textContent(), / · 1 of [3-8]/, id);
        assert.equal(await guide.locator('[data-lesson-lacks]').count(), 0, `${id} lacks something in the first night`);
        assert.equal(new URL(learner.url()).hash, `#learn=${id}`);
        await guide.getByRole('button', { name: id === 'a-night' ? 'Skip the guide' : 'Leave the lesson' }).click();
        await guide.waitFor({ state: 'detached' });
      }
      await learner.getByRole('button', { name: 'Pause' }).click();

      // A lesson may set the band for a step: each band in turn listens to the same moment, and the visitor's own is back afterwards.
      assert.equal(await bench.getAttribute('data-device'), 'forehead-4');
      sheet = await open();
      await sheet.locator('button[data-lesson="what-a-band-covers"]').click();
      // Until the sheet has left, the page under it takes no press: a Next pressed sooner would be lost.
      await sheet.waitFor({ state: 'detached' });
      await learner.locator('[data-guide="device-psg"]').waitFor({ timeout: 15_000 });
      const heard = [];
      for (let steps = 0; steps < 5; steps += 1) {
        await ready();
        heard.push(`${await bench.getAttribute('data-device')} ${await slider.getAttribute('aria-valuenow')}`);
        // The head is looked through for it, to where that band's electrodes sit among the standard sites.
        assert.equal(
          await learner.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.through),
          true
        );
        if (steps === 4) break;
        // The next step is on show once the band it asks for is the one the page listens with: on a busy machine that
        // is not at once.
        const was = await bench.getAttribute('data-device');
        await guide.getByRole('button', { name: 'Next' }).click();
        await learner.waitForFunction((before) => document.querySelector('[data-workbench]')?.getAttribute('data-device') !== before, was, {
          timeout: 15_000
        });
      }
      assert.deepEqual(
        heard.map((one) => one.split(' ')[0]),
        ['psg', 'forehead-4', 'frontal-2', 'dry-headband', 'saline-14']
      );
      await guide.getByRole('button', { name: 'Leave the lesson' }).click();
      await guide.waitFor({ state: 'detached' });
      assert.equal(await bench.getAttribute('data-device'), 'forehead-4');
      assert.equal(
        await learner.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.through),
        false
      );

      // A night that has nothing of what a lesson shows says so, and a night that has it is a press away.
      await learner
        .getByRole('button', { name: 'Pause' })
        .click()
        .catch(() => undefined);
      await learner.getByRole('button', { name: 'Night', exact: true }).click();
      const night = learner.getByRole('dialog', { name: 'Night' });
      await night.getByLabel('Alarm').fill('23:40');
      await learner.keyboard.press('Escape');
      await night.waitFor({ state: 'detached' });
      await learner.locator('[data-deck][aria-busy="false"]').waitFor();
      await ready();
      assert.equal(await slider.getAttribute('aria-valuemax'), '2400');
      sheet = await open();
      await sheet.locator('button[data-lesson="rem-sleep"]').click();
      await sheet.waitFor({ state: 'detached' });
      await learner.locator('[data-guide="none"]').waitFor({ timeout: 15_000 });
      assert.match(await guide.textContent(), /Not in this nightThis night holds nothing of what the lesson shows\./);
      await guide.getByRole('button', { name: 'Take it in a night that does' }).click();
      await learner.locator('[data-guide="first"]').waitFor({ timeout: 30_000 });
      await ready();
      assert.equal(await slider.getAttribute('aria-valuemax'), '28800');
      assert.equal(await guide.locator('[data-lesson-lacks]').count(), 0);
      // Left, the visitor's own short night is back.
      await guide.getByRole('button', { name: 'Leave the lesson' }).click();
      await guide.waitFor({ state: 'detached' });
      await learner.locator('[data-deck][aria-busy="false"]').waitFor();
      await ready();
      assert.equal(await slider.getAttribute('aria-valuemax'), '2400');
      await learner.context().close();

      // Someone who has never been here follows the first page's link to the first lesson: the one question, then the lesson.
      const newcomer = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
      newcomer.on(
        'console',
        (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
      );
      newcomer.on('pageerror', (error) => problems.push(String(error)));
      await newcomer.goto(`${studio}#learn=a-night`);
      await newcomer.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
      await newcomer.locator('button[data-level="beginner"]').click();
      await newcomer.locator('[data-guide="lights-out"][data-lesson="a-night"]').waitFor({ timeout: 30_000 });
      assert.equal(await newcomer.locator('[data-first-night]').count(), 0);
      assert.match(await newcomer.locator('[data-guide]').textContent(), /^A night at a glance · 1 of [5-8]Lights out/);
      await newcomer.context().close();
    }
  );

  await step(
    'Things happen: a night is given a condition, something is made to happen in it, and it is put beside another and shared',
    async () => {
      const things = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
      const said = [];
      things.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      things.on('pageerror', (error) => said.push(String(error)));
      const made = async (on) => {
        await on.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
        await on.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
      };
      const ribbonOf = (on) => on.locator('[data-transport] [role="slider"] canvas').evaluate((canvas) => canvas.toDataURL());
      const palette = async (on, typed) => {
        await on.keyboard.press('ControlOrMeta+k');
        await on.locator('[data-palette]').waitFor();
        await on.keyboard.type(typed);
        await on.keyboard.press('Enter');
        await on.locator('[data-palette]').waitFor({ state: 'detached' });
      };
      /** The figures of the sheet that puts two nights side by side, once the other night is made: this night's, and the other's. */
      const figures = async (sheet) => {
        await sheet.locator('[data-beside-figures][aria-busy="false"]').waitFor({ timeout: 60_000 });
        const rows = await sheet
          .locator('[data-figure]')
          .evaluateAll((all) => all.map((row) => [row.dataset.figure, [Number(row.dataset.this), Number(row.dataset.other)]]));
        return Object.fromEntries(rows);
      };
      await things.goto(studio);
      await made(things);
      const plain = await ribbonOf(things);

      // A night to start from that names a condition. The sheet says what the page is, and the preset is only a set of
      // the same settings: the condition stands under it, with how severe it is.
      await things.getByRole('button', { name: 'Night', exact: true }).click();
      let sheet = things.getByRole('dialog', { name: 'Night' });
      await sheet.waitFor();
      assert.equal(await sheet.locator('[data-night]').count(), 6);
      assert.equal(await sheet.locator('select[data-condition]').inputValue(), 'none');
      await sheet.locator('[data-night="apnea"]').click();
      assert.equal(await sheet.locator('[data-night="apnea"]').getAttribute('aria-checked'), 'true');
      assert.match(
        await sheet.locator('[data-not-a-diagnosis]').textContent(),
        /simulated.*learning and research.*not a diagnostic tool.*not medical advice/
      );
      assert.equal(await sheet.locator('select[data-condition]').inputValue(), 'obstructive-apnea');
      await sheet.locator('[aria-label="How severe"]').getByRole('radio', { name: 'Moderate', checked: true }).waitFor();
      if (shots) await things.screenshot({ path: `${shots}/night-sheet-condition.png` });
      await things.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await made(things);
      assert.notEqual(await ribbonOf(things), plain, 'the ribbon is of another night');

      // Its signature, beside the same night with nothing given: breathing events of a moderate apnea, the arousals
      // that end them, and the oxygen that falls. With a mask, none of it.
      await palette(things, 'side by side');
      let beside = things.getByRole('dialog', { name: 'Side by side' });
      await beside.waitFor();
      assert.deepEqual(await beside.locator('[data-beside]').evaluateAll((all) => all.map((one) => one.dataset.beside)), [
        'mask',
        'plain',
        'after'
      ]);
      await beside.locator('[data-beside="plain"]').click();
      let seen = await figures(beside);
      assert.ok(seen.breathing[0] >= 15 && seen.breathing[0] < 30, `${seen.breathing[0]} breathing events an hour is not a moderate apnea`);
      assert.ok(seen.breathing[1] < 1, `${seen.breathing[1]} breathing events an hour with nothing given`);
      assert.ok(seen.arousals[0] > seen.arousals[1] + 5, `arousals an hour: ${seen.arousals}`);
      assert.ok(seen.oxygen[0] < seen.oxygen[1] - 3, `lowest oxygen: ${seen.oxygen}`);
      assert.ok(seen.deep[0] < seen.deep[1], `deep sleep: ${seen.deep}`);
      process.stdout.write(`(${seen.breathing[0].toFixed(1)} breathing events an hour; `);
      await beside.locator('[data-beside="mask"]').click();
      seen = await figures(beside);
      assert.ok(seen.breathing[1] < 1, `${seen.breathing[1]} breathing events an hour under the mask`);
      process.stdout.write(`${seen.breathing[1].toFixed(1)} under the mask) `);
      assert.match(await beside.locator('[data-not-a-diagnosis]').textContent(), /not a diagnostic tool/);
      if (shots) await things.screenshot({ path: `${shots}/beside-mask.png` });
      await things.keyboard.press('Escape');
      await beside.waitFor({ state: 'detached' });

      // Something made to happen: the plus lists eight things, and what is chosen happens at the playhead. The page
      // says what came of it, by the night's own account.
      const slider = things.locator('[data-transport] [role="slider"]');
      await slider.focus();
      for (let i = 0; i < 12; i += 1) await things.keyboard.press('Shift+ArrowRight');
      assert.equal(Number(await slider.getAttribute('aria-valuenow')), 3600);
      await made(things);
      const plus = things.getByRole('button', { name: 'Make something happen, here' });
      assert.equal(await plus.getAttribute('aria-expanded'), 'false');
      await plus.click();
      const list = things.getByRole('menu');
      await list.waitFor();
      assert.equal(await plus.getAttribute('aria-expanded'), 'true');
      assert.deepEqual(await list.getByRole('menuitem').evaluateAll((all) => all.map((one) => one.dataset.happening)), [
        'sound',
        'awakening',
        'apnea',
        'leg-kick',
        'teeth-grinding',
        'sleep-talking',
        'roll-over',
        'cpap-on'
      ]);
      // It is a menu: it opens with the focus on its first line, the arrows move through it, and Escape gives the focus back.
      assert.equal(await things.evaluate(() => document.activeElement?.getAttribute('data-happening')), 'sound');
      await things.keyboard.press('ArrowDown');
      assert.equal(await things.evaluate(() => document.activeElement?.getAttribute('data-happening')), 'awakening');
      // The arrows are the menu's while it is open: the page of traces does not turn.
      assert.equal(Number(await slider.getAttribute('aria-valuenow')), 3600);
      if (shots) await things.screenshot({ path: `${shots}/plus.png` });
      await things.keyboard.press('Escape');
      await list.waitFor({ state: 'detached' });
      assert.equal(await plus.evaluate((button) => button === document.activeElement), true);
      // A breath that stops: the page says for how long, and marks it over the traces with the rest of what happened.
      const done = things.locator('[data-last-done]');
      await plus.click();
      await list.getByRole('menuitem', { name: /^A breath that stops/ }).click();
      await list.waitFor({ state: 'detached' });
      await things.locator('[data-last-done="apnea"]').waitFor({ timeout: 15_000 });
      assert.match(await done.textContent(), /A breath stopped at 00:00:00, for \d+ seconds/);
      await made(things);
      await things.locator('[data-trace-marks] li[title="Apnea"]').first().waitFor({ timeout: 15_000 });
      if (shots) await things.screenshot({ path: `${shots}/breath-stopped.png` });
      await plus.click();
      await list.getByRole('menuitem', { name: /^Wake the sleeper/ }).click();
      await list.waitFor({ state: 'detached' });
      await things.locator('[data-last-done="awakening"]').waitFor({ timeout: 15_000 });
      // Woken, the sleeper is asked what was going on: the line says what they told, in the engine's own facts.
      assert.match(
        await done.textContent(),
        /Called to wake at 00:00:00: (it woke the sleeper\. Asked, they (told a dream: .+|said there had been .+)|the sleeper was already awake\. They had been awake)\./
      );
      await made(things);

      // The what-if: the night with what was done, beside the night before it was done. The two are one night up to
      // the moment, and two after it.
      await done.getByRole('button', { name: 'Side by side' }).click();
      beside = things.getByRole('dialog', { name: 'Side by side' });
      await beside.waitFor();
      assert.equal(await beside.locator('[data-beside="before"]').getAttribute('aria-checked'), 'true');
      await figures(beside);
      const [now, before] = await beside.locator('[data-ribbon]').evaluateAll((all) => all.map((one) => one.dataset.ribbon));
      // Stages are written with one or two letters: up to the hour they are the same text, whatever its length.
      const upTo = (stages, epochs) =>
        stages
          .match(/N[123]|W|R/g)
          .slice(0, epochs)
          .join(' ');
      assert.equal(upTo(now, 120), upTo(before, 120), 'the hour before the call is the same hour');
      assert.notEqual(now, before, 'the night after the call is another night');
      if (shots) await things.screenshot({ path: `${shots}/beside-before.png` });
      // Going to the night before it undoes it: the last thing done is the breath again.
      await beside.locator('[data-beside-go]').click();
      await beside.waitFor({ state: 'detached' });
      await things.locator('[data-last-done="apnea"]').waitFor({ timeout: 15_000 });
      await made(things);

      // The mask, put on in the middle of the night: from there on the list offers to take it off.
      await plus.click();
      await list.getByRole('menuitem', { name: /^Put the mask on/ }).click();
      await things.locator('[data-last-done="cpap-on"]').waitFor({ timeout: 15_000 });
      assert.match(await done.textContent(), /The mask went on at 00:00:00/);
      await made(things);
      await plus.click();
      assert.equal(await list.getByRole('menuitem').last().getAttribute('data-happening'), 'cpap-off');
      await things.keyboard.press('Escape');
      const masked = await ribbonOf(things);

      // Shared: the link opens the same night, with the condition and the mask that went on in it.
      await things.getByRole('button', { name: 'Copy a link to this night' }).click();
      const link = await things.evaluate(() => location.href);
      assert.match(link, /#night=1\./);
      const other = await things.context().newPage();
      other.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      other.on('pageerror', (error) => said.push(String(error)));
      await other.goto(link);
      await made(other);
      await other.locator('[data-last-done="cpap-on"]').waitFor({ timeout: 15_000 });
      assert.equal(await ribbonOf(other), masked, 'the link opens the same night');
      await other.getByRole('button', { name: 'Night', exact: true }).click();
      sheet = other.getByRole('dialog', { name: 'Night' });
      await sheet.waitFor();
      assert.equal(await sheet.locator('select[data-condition]').inputValue(), 'obstructive-apnea');

      // The night after: the same sleeper, the next number, and the sleep this night leaves owing.
      assert.equal(await sheet.getByRole('spinbutton', { name: 'Night number' }).inputValue(), '7');
      await sheet.locator('[data-night-after]:not([disabled])').click();
      await sheet.getByRole('spinbutton', { name: 'Night number' }).waitFor();
      assert.equal(await sheet.getByRole('spinbutton', { name: 'Night number' }).inputValue(), '8');
      // What is given goes with the sleeper into the next night; what was done to the last one does not.
      assert.equal(await sheet.locator('select[data-condition]').inputValue(), 'obstructive-apnea');
      await other.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await made(other);
      assert.equal(await other.locator('[data-last-done]').count(), 0);
      assert.notEqual(await ribbonOf(other), masked);
      await other.close();

      // On a screen as narrow as a phone the plus is behind the search: each thing is found there by its name.
      await things.setViewportSize({ width: 390, height: 844 });
      await things.waitForTimeout(600);
      assert.equal(await plus.isVisible(), false);
      assert.equal(await things.getByRole('button', { name: 'Make a sound in the room, here' }).isVisible(), true);
      await palette(things, 'Stop a breath');
      await things.locator('[data-last-done="apnea"]').waitFor({ timeout: 15_000 });
      // Under the mask the throat does not close, and the page does not say that it did.
      assert.match(await done.textContent(), /A breath was to stop at 00:00:00\. Nothing came of it/);
      assert.deepEqual(said, []);
      await things.context().close();
    }
  );

  await step(
    'On the stage: a mask is worn from the moment it is put on, and the band is where the sleeper’s turns have carried it',
    async () => {
      const seen = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
      const said = [];
      seen.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      seen.on('pageerror', (error) => said.push(String(error)));
      const showing = () => seen.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing);
      const made = async () => {
        await seen.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
        await seen.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
      };
      // The night the page opens on, asked of the engine here: when the sleeper first turns over, and how far the band rides then.
      const { configOf, firstSetup, lensOf } = await import('../app/src/session/setup.ts');
      const { createNight } = await import('@remulator/engine');
      const night = createNight(configOf(firstSetup()));
      const lens = lensOf(firstSetup());
      const turn = night.events({ from: 600, to: night.duration }, ['position-change'])[0];
      assert.ok(turn, 'the sleeper turns over in the night');
      const [before, after] = [Math.floor(turn.start / 30) * 30 - 30, Math.floor(turn.start / 30) * 30 + 60];
      const rode = night.wornAt(lens, after).heightMm - night.wornAt(lens, before).heightMm;
      assert.ok(Math.abs(rode) > 0.05 && Math.abs(rode) < 12, `the band rides ${rode} mm at the first turn`);

      await seen.goto(studio);
      await made();
      await seen.waitForFunction(
        () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom',
        null,
        {
          timeout: 30_000
        }
      );
      const slider = seen.locator('[data-transport] [role="slider"]');
      const goTo = async (second) => {
        await slider.focus();
        await seen.keyboard.press('Home');
        for (let step = 0; step < Math.floor(second / 300); step += 1) await seen.keyboard.press('Shift+ArrowRight');
        for (let step = 0; step < (second % 300) / 30; step += 1) await seen.keyboard.press('ArrowRight');
        assert.equal(Number(await slider.getAttribute('aria-valuenow')), second);
      };
      // No mask is worn until one is put on.
      assert.equal((await showing()).mask, false);

      // Before the turn the band is where it was put on, and after it a little way up or down the head: as far as the
      // night says, and drawn there.
      await goTo(before);
      await seen.waitForTimeout(600);
      const first = (await showing()).band.electrodes.find((one) => one.place === 'AF7').at;
      await goTo(after);
      await seen.waitForFunction(
        (was) => {
          const now = document
            .querySelector('[data-stage] canvas[data-own-context]')
            .stage.showing.band?.electrodes.find((one) => one.place === 'AF7')?.at;
          return now && Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]) > 1e-5;
        },
        first,
        { timeout: 15_000 }
      );
      const second = (await showing()).band.electrodes.find((one) => one.place === 'AF7').at;
      const moved = Math.hypot(second[0] - first[0], second[1] - first[1], second[2] - first[2]) * 1000;
      assert.ok(
        Math.abs(moved - Math.abs(rode)) < 0.6,
        `the electrode is drawn ${moved.toFixed(2)} mm from where it was, and the band rode ${rode.toFixed(2)} mm`
      );
      process.stdout.write(`(the band rode ${rode.toFixed(1)} mm) `);

      // The mask, put on at the playhead: the sleeper wears it from there, and not before.
      await seen.keyboard.press('ControlOrMeta+k');
      await seen.locator('[data-palette]').waitFor();
      await seen.keyboard.type('Put the mask on');
      await seen.keyboard.press('Enter');
      await seen.locator('[data-palette]').waitFor({ state: 'detached' });
      await seen.locator('[data-last-done="cpap-on"]').waitFor({ timeout: 15_000 });
      await made();
      await seen.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.mask === true, null, {
        timeout: 15_000
      });
      await seen.waitForTimeout(1500);
      if (shots) await seen.screenshot({ path: `${shots}/mask-night.png` });
      await goTo(before);
      await seen.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.mask === false, null, {
        timeout: 15_000
      });
      await goTo(after);
      await seen.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.mask === true, null, {
        timeout: 15_000
      });
      // In the fitting room nobody wears it.
      await seen.keyboard.press('ControlOrMeta+k');
      await seen.locator('[data-palette]').waitFor();
      await seen.keyboard.type('fitting room');
      await seen.keyboard.press('Enter');
      await seen.waitForFunction(
        () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'studio',
        null,
        {
          timeout: 30_000
        }
      );
      assert.equal((await showing()).mask, false);
      assert.deepEqual(said, []);
      await seen.context().close();
    }
  );

  await step(
    'Dreams: what is lived now, in truth and as the band can read it; a sleeper woken and asked; a question to a lucid dreamer; a light on the closed eyes',
    async () => {
      const page = await (await visitor({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }, 'expert')).newPage();
      const said = [];
      page.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      page.on('pageerror', (error) => said.push(String(error)));
      // Kai's ordinary night, opened a minute into a dream of REM sleep that would be recalled.
      const { configOf, firstSetup, withSleeper } = await import('../app/src/session/setup.ts');
      const { linkOf } = await import('../app/src/session/link.ts');
      const { createNight } = await import('@remulator/engine');
      const setup = withSleeper(firstSetup(), 'kai');
      const night = createNight(configOf(setup));
      const { start, duration, lived } = night.score.dreams.experiences.columns;
      let moment = -1;
      for (let i = 0; i < night.score.dreams.experiences.count && moment < 0; i += 1) {
        const at = start[i] + 60;
        if (lived[i] === 2 && duration[i] > 120 && at > 3 * 3600 && night.score.drivers.hidden[at] === 2) moment = at;
      }
      assert.ok(moment > 0, 'the night has a moment of REM dreaming to open on');
      await page.goto(`${studio}${linkOf(setup, { time: moment })}`);
      await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
      await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });

      // The sheet, from the dock: in truth there is a dream, and the forehead band cannot read it.
      await page.getByRole('button', { name: 'Dreams', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Dreams' });
      await sheet.waitFor();
      assert.equal(await sheet.locator('[data-dream-truth]').textContent(), 'Dreaming: a dream they could tell if woken now.');
      assert.match(
        await sheet.locator('[data-dream-band="cannot"]').textContent(),
        /cannot tell: it has no electrode at the back of the head/
      );
      // Its first view fits, as every sheet's does.
      const spill = await sheet
        .locator('.overflow-y-auto')
        .first()
        .evaluate((body) => body.scrollHeight - body.clientHeight);
      assert.ok(spill <= 1, `the first view of the Dreams sheet spills by ${spill} px`);

      // Woken and asked: what they said, its shape the engine's, its words said to be invented.
      await sheet.locator('[data-action="wake-ask"]').click();
      await sheet.locator('[data-dream-reports] li').first().waitFor({ timeout: 30_000 });
      assert.match(
        await sheet.locator('[data-dream-reports] li').first().textContent(),
        /^\d\d:\d\d:\d\d · Asked what was going on, they (told a dream: .+ An invented story: Remulator decides only whether there was a dream, and its shape\.|said there had been a dream, and could not say what it was\.|said nothing: there had been no dream\.)$/
      );
      // Woken on a schedule as well: the night is made again with the calls in it, hours of them before this moment.
      await sheet.getByRole('radio', { name: 'Every 20 min' }).click();
      await page.waitForFunction(() => document.querySelectorAll('[data-dream-reports] li').length >= 3, null, { timeout: 30_000 });
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });

      // With the laboratory's montage the band line reads the back of the head: the same night, opened afresh by its link.
      await page.goto('about:blank');
      await page.goto(`${studio}${linkOf({ ...setup, deviceId: 'psg' }, { time: moment })}`);
      await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Dreams', exact: true }).click();
      await sheet.waitFor();
      await sheet.locator('[data-dream-band="reads"]').waitFor();
      await page.waitForFunction(() => !/Reading the band/.test(document.querySelector('[data-dream-band]')?.textContent ?? ''), null, {
        timeout: 30_000
      });
      assert.match(await sheet.locator('[data-dream-band]').textContent(), /^Slow waves at the back of the head are (low|high|as usual)/);

      // Lucid dreams: the switch is carried by the link, and a question gets its answer.
      await sheet.locator('[data-fold="Lucid dreams and cues"] > button').click();
      // A sound comes through the room; a light or a vibration only from a band that has one, and the laboratory's has none.
      assert.deepEqual(await sheet.locator('[data-cue]').evaluateAll((all) => all.map((one) => [one.dataset.cue, one.disabled])), [
        ['sound', false],
        ['light', true],
        ['vibration', true]
      ]);
      await sheet.getByRole('switch', { name: /Asked to signal a lucid dream/ }).click();
      await sheet.locator('[data-question="3"]').click();
      await sheet.locator('[data-dream-answers] li').first().waitFor({ timeout: 30_000 });
      assert.match(
        await sheet.locator('[data-dream-answers] li').first().textContent(),
        /· asked for 3: (answered \d, (rightly|wrongly)|moved the eyes, but the answer cannot be read|no answer)$/
      );
      await page.keyboard.press('Escape');

      // A band that has a light shines it on the closed eyes for a cue: the frontal band, the same moment.
      await page.goto('about:blank');
      await page.goto(`${studio}${linkOf({ ...setup, deviceId: 'frontal-2' }, { time: moment })}`);
      await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
      const lit = () => page.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.light);
      assert.equal(await lit(), 0, 'no light shines before a cue');
      await page.getByRole('button', { name: 'Dreams', exact: true }).click();
      await sheet.waitFor();
      await sheet.locator('[data-fold="Lucid dreams and cues"] > button').click();
      const light = sheet.locator('[data-cue="light"]');
      assert.equal(await light.isDisabled(), false, 'the frontal band can give a light');
      await light.click();
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      // The light comes on as the night goes on from the moment it was given, and goes out a few seconds later.
      await page.getByRole('button', { name: 'Play' }).click();
      await page.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.light > 0.5, null, {
        timeout: 10_000
      });
      await page.waitForFunction(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.light === 0, null, {
        timeout: 20_000
      });
      await page.getByRole('button', { name: 'Pause' }).click();
      assert.deepEqual(said, []);
      await page.context().close();
    }
  );

  await step(
    'Neurons: a night to start from changes the hypnogram, the traces and the sleeper, and the sheet says what it is',
    async () => {
      const board = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
      const said = [];
      board.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      board.on('pageerror', (error) => said.push(String(error)));
      const made = async () => {
        await board.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
        await board.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
      };
      /** How far open the eyes are in the body the page last told the stage to draw. */
      const eyes = () => board.evaluate(() => window.toldBody?.eyesOpen ?? null);
      const traces = () => board.locator('[data-trace-deck] canvas').getAttribute('aria-label');
      const ribbonOf = () => board.locator('[data-transport] [role="slider"] canvas').evaluate((canvas) => canvas.toDataURL());
      const slider = board.locator('[data-transport] [role="slider"]');
      const goTo = async (second) => {
        await slider.focus();
        await board.keyboard.press('Home');
        for (let step = 0; step < Math.floor(second / 300); step += 1) await board.keyboard.press('Shift+ArrowRight');
        for (let step = 0; step < (second % 300) / 30; step += 1) await board.keyboard.press('ArrowRight');
        assert.equal(Number(await slider.getAttribute('aria-valuenow')), second);
        await board.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
      };
      /** Opens the sheet from the dock, and waits for it to have come in. */
      const open = async () => {
        await board.getByRole('button', { name: 'Neurons', exact: true }).click();
        const sheet = board.getByRole('dialog', { name: 'Neurons' });
        await sheet.waitFor();
        return sheet;
      };

      // The nights the board starts from, asked of the engine here. In each, a moment is found at which the sleeper's
      // eyes are open in one night and shut in the other: there the traces and the sleeper are another night's.
      const { configOf, firstSetup } = await import('../app/src/session/setup.ts');
      const { NEURON_PRESETS, withNeuronPreset } = await import('../app/src/sheets/neurons.ts');
      const { createNight } = await import('@remulator/engine');
      const nightOf = (setup) => createNight(configOf(setup));
      const ordinary = nightOf(firstSetup());
      const plain = ordinary.timeline().stages;
      const nights = NEURON_PRESETS.slice(1).map((preset) => {
        const night = nightOf(withNeuronPreset(firstSetup(), preset));
        const stages = night.timeline().stages;
        const epoch = stages.findIndex((stage, index) => {
          const second = index * 30;
          const [here, there] = [night.body(second).eyesOpen, ordinary.body(second).eyesOpen];
          return index > 0 && (stage === 'W') !== (plain[index] === 'W') && Math.abs(here - there) > 0.5;
        });
        assert.ok(epoch > 0, `${preset.id}: no moment at which the eyes are open in one night and shut in the other`);
        return { preset, night, stages, second: epoch * 30 };
      });

      await board.goto(studio);
      await made();
      await board.waitForFunction(
        () => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.room === 'bedroom',
        null,
        { timeout: 30_000 }
      );
      const ribbon = await ribbonOf();
      // What the page tells the stage of the body, moment by moment, is kept: the last of it is what is drawn.
      await board.evaluate(() => {
        const stage = document.querySelector('[data-stage] canvas[data-own-context]').stage;
        const tell = stage.setBody;
        stage.setBody = (body) => {
          window.toldBody = body;
          return tell(body);
        };
      });
      /** Waits until the body the stage was last told of has its eyes as far open as the engine here says. */
      const eyesAre = (open) =>
        board.waitForFunction((wanted) => Math.abs((window.toldBody?.eyesOpen ?? -1) - wanted) < 0.02, open, { timeout: 15_000 });
      // The ordinary night at each of those moments: what its traces say, and how far open its eyes are.
      const before = [];
      for (const { second } of nights) {
        await goTo(second);
        await eyesAre(ordinary.body(second).eyesOpen);
        before.push({ traces: await traces(), open: await eyes() });
      }

      // The sheet says what it is before anything is set: a teaching model, what it leaves out, no dose, no diagnosis.
      let sheet = await open();
      assert.match(await sheet.getByText(/^A teaching model of five groups/).textContent(), /hold sleep on and off/);
      assert.match(await sheet.locator('[data-hint-words="sheet"]').textContent(), /night is made again/);
      const about = await sheet.locator('[data-teaching-model]').textContent();
      assert.match(about, /teaching model/);
      assert.match(about, /no dose of anything is shown/);
      assert.match(about, /Not on this board: the parafacial zone; the median preoptic nucleus/);
      assert.match(await sheet.locator('[data-not-a-diagnosis]').textContent(), /simulated.*not a diagnostic tool.*not medical advice/);
      assert.equal(await sheet.locator('[data-neurons-preset]').count(), NEURON_PRESETS.length);
      assert.equal(await sheet.locator('[data-neurons-preset="as-it-is"]').getAttribute('aria-checked'), 'true');
      // With nothing set there is one ribbon, the night's own; each of the five strips is as it is, and says what it does.
      assert.equal(await sheet.locator('[data-neurons-ribbons] [role="img"]').count(), 1);
      assert.deepEqual(
        await sheet.locator('[data-group]').evaluateAll((all) => all.map((one) => [one.dataset.group, Number(one.dataset.level)])),
        [
          ['orexin', 1],
          ['wake-tone', 1],
          ['preoptic', 1],
          ['adenosine', 1],
          ['clock', 1]
        ]
      );
      // Every strip names its sources, each a link to where it was read.
      const stands = sheet.getByRole('button', { name: 'What each strip stands on' });
      if ((await stands.getAttribute('aria-expanded')) !== 'true') await stands.click();
      const links = await sheet.locator('[data-group-about] a').evaluateAll((all) => all.map((one) => one.href));
      assert.ok(links.length >= 5 && links.every((href) => href.startsWith('https://europepmc.org/article/MED/')), `${links}`);
      if (shots) await board.screenshot({ path: `${shots}/neurons-as-it-is.png` });
      await board.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });

      for (const [index, { preset, night, stages, second }] of nights.entries()) {
        sheet = await open();
        await sheet.locator(`[data-neurons-preset="${preset.id}"]`).click();
        assert.equal(await sheet.locator(`[data-neurons-preset="${preset.id}"]`).getAttribute('aria-checked'), 'true');
        assert.equal(await sheet.locator('[data-neurons-about]').textContent(), preset.about);
        // Two ribbons on one clock: this night over the same night with every group as it is. Each is the night the
        // engine makes here.
        await sheet.locator('[data-neurons-ribbons] [data-ribbon]').nth(1).waitFor({ timeout: 60_000 });
        await board.waitForFunction(
          (wanted) => document.querySelector('[data-neurons-ribbons] [data-ribbon]')?.dataset.ribbon === wanted,
          stages.join(''),
          { timeout: 60_000 }
        );
        const [now, asItIs] = await sheet
          .locator('[data-neurons-ribbons] [data-ribbon]')
          .evaluateAll((all) => all.map((one) => one.dataset.ribbon));
        assert.equal(now, stages.join(''), `${preset.id}: the ribbon is not the night the engine makes`);
        assert.equal(asItIs, plain.join(''), `${preset.id}: the ribbon under it is not the ordinary night`);
        // The strip of the group it sets stands where it was set, and what takes of a group is said on its strip.
        for (const [group, level] of Object.entries(preset.groups)) {
          assert.equal(Number(await sheet.locator(`[data-group="${group}"]`).getAttribute('data-level')), level);
        }
        if (preset.coffee) {
          const strip = sheet.locator('[data-group="adenosine"]');
          const [first, last] = [Number(await strip.getAttribute('data-level')), Number(await strip.getAttribute('data-level-end'))];
          assert.ok(first < 0.6 && last > first && last < 1, `adenosine with coffee: ${first} at lights-out, ${last} by the alarm`);
          assert.match(
            await strip.locator('[data-strip-says]').textContent(),
            /^With coffee, it is at 55 % at lights-out and at \d+ % by the alarm\./
          );
        }
        // No dose of anything, anywhere on the sheet.
        assert.doesNotMatch(await sheet.textContent(), /\bmg\b|milligram|\bcups?\b/i);
        // The sheet's head stays where it is: nothing of the sheet lies under its own edge, to be scrolled to.
        assert.deepEqual(await sheet.evaluate((element) => [element.scrollTop, element.scrollHeight - element.clientHeight]), [0, 0]);
        if (shots) await board.screenshot({ path: `${shots}/neurons-${preset.id}.png` });
        await board.keyboard.press('Escape');
        await sheet.waitFor({ state: 'detached' });
        await made();

        // The hypnogram of the page is another, and at the moment found the traces and the sleeper are this night's.
        assert.notEqual(await ribbonOf(), ribbon, `${preset.id}: the ribbon of the page is the ordinary night's`);
        await goTo(second);
        await eyesAre(night.body(second).eyesOpen);
        assert.ok(Math.abs((await eyes()) - before[index].open) > 0.5, `${preset.id}: the eyes are as they were`);
        assert.notEqual(await traces(), before[index].traces, `${preset.id}: the page of traces says what it said of the ordinary night`);
      }
      process.stdout.write(`(${nights.map(({ preset, second }) => `${preset.id} at ${Math.round(second / 60)} min`).join(', ')}) `);

      // Back as it is, the night is the ordinary night again, to the ribbon.
      sheet = await open();
      await sheet.locator('[data-neurons-preset="as-it-is"]').click();
      await board.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await made();
      assert.equal(await ribbonOf(), ribbon);

      // A group set by hand is no night to start from, and the page of the sheet says so. A link carries it.
      sheet = await open();
      await sheet.getByRole('radiogroup', { name: 'The clock: how much of it' }).getByRole('radio', { name: 'Twice as much' }).click();
      await board.waitForFunction(() => document.querySelector('[data-group="clock"]')?.dataset.level === '2', null, { timeout: 15_000 });
      assert.match(await sheet.locator('[data-neurons-about]').textContent(), /^A board set by hand/);
      assert.equal(await sheet.locator('[data-neurons-preset][aria-checked="true"]').count(), 0);
      await board.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await made();
      await board.keyboard.press('ControlOrMeta+k');
      await board.locator('[data-palette]').waitFor();
      await board.keyboard.type('link');
      await board.keyboard.press('Enter');
      await board.locator('[data-word]').waitFor();
      const { openLink } = await import('../app/src/session/link.ts');
      assert.deepEqual(openLink(new URL(board.url()).hash)?.setup.groups, { clock: 2 });

      // In a window as narrow as a phone the dock has no room for it: it is in the Night sheet, and a search away.
      const phone = await (await visitor({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }, 'beginner')).newPage();
      phone.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      phone.on('pageerror', (error) => said.push(String(error)));
      await phone.addInitScript(() => localStorage.setItem('remulator:visited', 'yes'));
      await phone.goto(studio);
      await phone.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
      assert.equal(await phone.locator('[data-dock] [data-action="neurons"]').isVisible(), false);
      await phone.getByRole('button', { name: 'Night', exact: true }).click();
      const night = phone.getByRole('dialog', { name: 'Night' });
      await night.waitFor();
      const more = night.getByRole('button', { name: 'More' });
      if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
      await night.locator('[data-open-neurons]').click();
      const small = phone.getByRole('dialog', { name: 'Neurons' });
      await small.waitFor();
      // A beginner has the nights to start from, and the five strips a press away.
      assert.equal(await small.getByRole('button', { name: /^The five groups/ }).getAttribute('aria-expanded'), 'false');
      await small.locator('[data-neurons-preset="no-orexin"]').click();
      await small.locator('[data-neurons-ribbons] [data-ribbon]').nth(1).waitFor({ timeout: 60_000 });
      if (shots) await phone.screenshot({ path: `${shots}/neurons-phone.png` });
      await phone.keyboard.press('Escape');
      await small.waitFor({ state: 'detached' });
      // Score is not in a phone's dock either: the Night sheet opens it.
      assert.equal(await phone.locator('[data-dock] [data-action="score"]').isVisible(), false);
      await phone.getByRole('button', { name: 'Night', exact: true }).click();
      await night.waitFor();
      if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
      await night.locator('[data-open-score]').click();
      await phone.getByRole('dialog', { name: 'Score' }).waitFor();
      await phone.keyboard.press('Escape');
      await phone.getByRole('dialog', { name: 'Score' }).waitFor({ state: 'detached' });
      // From a phone's width up to a tablet held upright, all seven have room, with less about each.
      for (const width of [640, 700, 767, 768]) {
        await phone.setViewportSize({ width, height: 900 });
        await phone.locator('[data-dock] [data-action="score"]').waitFor();
        const dock = await phone.locator('[data-dock]').boundingBox();
        assert.ok(dock.x >= 0 && dock.x + dock.width <= width, `at ${width} the dock runs from ${dock.x} to ${dock.x + dock.width}`);
      }
      await phone.close();

      assert.deepEqual(said, [], `the page said: ${said.join(' | ')}`);
      await board.close();
    }
  );

  await step('Files: a recording the engine’s own to the byte, its tables and the scenario, each saved from the page', async () => {
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }, 'expert');
    try {
      const mine = await theirs.newPage();
      const said = [];
      mine.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
      mine.on('pageerror', (error) => said.push(String(error)));
      await mine.goto(studio);
      await mine.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 60_000 });
      await mine.getByRole('button', { name: 'Play' }).waitFor({ timeout: 60_000 });
      await mine.keyboard.press('ControlOrMeta+k');
      await mine.locator('[data-palette]').waitFor();
      await mine.locator('[data-palette] [role="option"][data-action="files"]').click();
      const sheet = mine.getByRole('dialog', { name: 'Files' });
      await sheet.waitFor();
      // Its notes stand on a line each, the rest behind a question mark.
      assert.deepEqual(await onTwoLines(sheet), []);
      assert.match(await sheet.locator('[data-files-size]').textContent(), /^About \d+ MB, made here\./);

      // The night on show, made again here by the same engine from the same setup.
      const { configOf, firstSetup, lensOf } = await import('../app/src/session/setup.ts');
      const engine = await import('@remulator/engine');
      const setup = firstSetup();
      const night = engine.createNight(configOf(setup));
      const saved = async (press) => {
        const [download] = await Promise.all([mine.waitForEvent('download', { timeout: 180_000 }), press()]);
        return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
      };

      // A band's other sensors are asked for by a switch. The forehead band's light needs more than
      // 16 bits: with them the file is BDF+, and choosing EDF+ leaves them out.
      await sheet.getByRole('radio', { name: 'Forehead band, 4 channels' }).click();
      const others = sheet.getByRole('switch', { name: /^Its other sensors/ });
      const megabytes = async () => Number((await sheet.locator('[data-files-size]').textContent()).match(/^About (\d+) MB/)[1]);
      const without = await megabytes();
      await others.click();
      await sheet.getByRole('radio', { name: 'BDF+', checked: true }).waitFor();
      assert.ok((await megabytes()) > 3 * without, `${await megabytes()} MB with the sensors, ${without} MB without`);
      if (shots) {
        // The switch and the format slide to their places before the picture.
        await sheet.page().waitForTimeout(500);
        await sheet.screenshot({ path: `${shots}/files-sensors.png` });
      }
      await sheet.getByRole('radio', { name: 'EDF+' }).click();
      await sheet.getByRole('switch', { name: /^Its other sensors/, checked: false }).waitFor();
      assert.equal(await megabytes(), without);

      // The smallest of the devices, which has no other sensors: made while the night plays on, told as it goes, then saved.
      await sheet.getByRole('radio', { name: 'Frontal band, 2 channels' }).click();
      assert.equal(await others.count(), 0);
      const recording = saved(() => sheet.locator('[data-files-save="recording"]').click());
      await sheet.getByRole('progressbar', { name: 'Making the recording' }).waitFor();
      const file = await recording;
      assert.equal(file.name, `remulator-${setup.sleeperId}-${setup.seed}-frontal-2.edf`);
      const direct = engine.recordNight(night, lensOf(setup, 'frontal-2'), { format: 'edf' });
      const whole = createHash('sha256').update(direct.header);
      for (let index = 0; index < direct.records; index += 1) whole.update(direct.record(index));
      assert.equal(file.bytes.length, direct.bytes);
      assert.equal(createHash('sha256').update(file.bytes).digest('hex'), whole.digest('hex'));
      await sheet
        .locator('[data-files-said="recording"]')
        .getByText(/^Saved as remulator-.+-frontal-2\.edf, \d+ MB\.$/)
        .waitFor();

      const hypnogram = await saved(() => sheet.locator('[data-files-save="hypnogram"]').click());
      assert.equal(hypnogram.name, `remulator-${setup.sleeperId}-${setup.seed}-hypnogram.csv`);
      assert.equal(hypnogram.bytes.toString('utf8'), engine.stagesCsv(night));
      const events = await saved(() => sheet.locator('[data-files-save="events"]').click());
      assert.equal(events.bytes.toString('utf8'), engine.eventsCsv(night));
      const scenario = await saved(() => sheet.locator('[data-files-save="scenario"]').click());
      const read = JSON.parse(scenario.bytes.toString('utf8'));
      assert.equal(read.schema, 1);
      assert.equal(read.model, engine.MODEL_VERSION);
      assert.deepEqual(read.config, JSON.parse(JSON.stringify(configOf(setup))));
      assert.deepEqual(read.lens, JSON.parse(JSON.stringify(lensOf(setup))));
      // Read back as the night command reads it, it makes the night on show again: the same truth, by hash.
      const again = engine.readScenario(scenario.bytes.toString('utf8'));
      const truthOf = (made) =>
        createHash('sha256')
          .update(JSON.stringify(engine.truthOf(made)))
          .digest('hex');
      assert.equal(truthOf(engine.createNight(again.config)), truthOf(night));
      assert.ok(read.link.startsWith(`${studio}#`), read.link);
      assert.deepEqual(said, []);
    } finally {
      await theirs.close();
    }
  });

  await step('Live stream: a bridge on this computer is paired, streamed to and cued, and each refusal says why', async () => {
    const { spawn } = await import('node:child_process');
    const { request } = await import('node:http');
    const { createServer } = await import('node:net');
    const { configOf, firstSetup, withEvent } = await import('../app/src/session/setup.ts');
    const { clockText } = await import('../app/src/traces/layout.ts');
    const { NOT_LET_THROUGH, NOT_LET_THROUGH_NOTE } = await import('../app/src/engine/stream.ts');
    const engine = await import('@remulator/engine');
    /** A port nothing listens on, for now. */
    const free = () =>
      new Promise((resolve) => {
        const server = createServer();
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          server.close(() => resolve(port));
        });
      });
    const [port, command, nowhere] = [await free(), await free(), await free()];
    const code = '246810';
    // The bridge, run as a developer runs it, with this copy of the site let in.
    const bridge = spawn(
      'uv',
      ['run', 'tools/bridge/bridge.py', '--port', port, '--command-port', command, '--code', code, '--origin', origin].map(String),
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let printed = '';
    bridge.stdout.on('data', (chunk) => (printed += chunk));
    bridge.stderr.on('data', (chunk) => (printed += chunk));
    const printing = async (words) => {
      for (let tries = 0; tries < 600 && !printed.includes(words); tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(printed.includes(words), `the bridge printed: ${printed}`);
    };
    /** A cue, sent as a program sends one: over HTTP, with none of a browser's headers. */
    const cue = (body) =>
      new Promise((resolve, reject) => {
        const text = JSON.stringify(body);
        const asked = request(
          {
            host: '127.0.0.1',
            port: command,
            path: '/cue',
            method: 'POST',
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }
          },
          async (response) => {
            let got = '';
            for await (const chunk of response) got += chunk;
            resolve({ status: response.statusCode, body: JSON.parse(got) });
          }
        );
        asked.on('error', reject);
        asked.end(text);
      });
    /** Opens the Studio as an expert who has been before, waits for the night, and opens the sheet from the search. */
    const atNight = async (mine, at) => {
      await mine.goto(at);
      await mine.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 90_000 });
      await mine.getByRole('button', { name: 'Play' }).waitFor({ timeout: 90_000 });
      return mine;
    };
    const opened = async (mine) => {
      await mine.keyboard.press('ControlOrMeta+k');
      await mine.locator('[data-palette]').waitFor();
      await mine.locator('[data-palette] [role="option"][data-action="stream"]').click();
      const sheet = mine.getByRole('dialog', { name: 'Live stream' });
      await sheet.waitFor();
      return sheet;
    };
    const saying = (mine, words, timeout = 90_000) =>
      mine.waitForFunction((words) => document.querySelector('[data-stream-said]')?.textContent?.includes(words), words, { timeout });
    const setup = firstSetup();

    try {
      await printing(`The pairing code: ${code}`);
      const theirs = await visitor({ viewport: { width: 1440, height: 900 } }, 'expert');
      try {
        const mine = await theirs.newPage();
        const said = [];
        mine.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
        mine.on('pageerror', (error) => said.push(String(error)));
        await atNight(mine, studio);
        // An hour in, where the sleeper is asleep.
        const slider = mine.locator('[data-transport] [role="slider"]');
        await slider.focus();
        for (let i = 0; i < 12; i += 1) await mine.keyboard.press('Shift+ArrowRight');
        assert.equal(Number(await slider.getAttribute('aria-valuenow')), 3600);
        const sheet = await opened(mine);
        // A copy served from this computer is asked nothing, and the sheet says so before anything is pressed. Each note
        // stands on one line, with what more there is to say behind its question mark.
        const shown = async (name) => (await sheet.locator(`[data-${name}]`).innerText()).trim();
        const behind = (name) => sheet.locator(`[data-${name}] [role="tooltip"]`).textContent();
        assert.equal(await shown('stream-browser'), 'Served from this computer: nothing to allow.');
        assert.match(await behind('stream-browser'), /no browser asks before it reaches the bridge/);
        assert.equal(await shown('stream-from'), `Forehead band, 4 channels, from ${clockText(setup.night.bedtime, 3600)}.`);
        assert.match(await behind('stream-from'), /^Where the night on show is now/);
        assert.deepEqual(await onTwoLines(sheet), []);
        // This run's bridge is on a port of its own, set under More.
        await unfolded(sheet);
        await sheet.getByRole('textbox', { name: 'Address' }).fill(`ws://127.0.0.1:${port}`);

        // A wrong code: the bridge refuses it, and the page says so.
        await sheet.getByRole('textbox', { name: 'Pairing code' }).fill('111111');
        await sheet.locator('[data-stream-connect]').click();
        await saying(mine, 'That is not the pairing code the bridge printed.');

        // The right one: the night streams from where it is, and the night on show plays on from there at its own pace.
        await sheet.getByRole('textbox', { name: 'Pairing code' }).fill(code);
        await sheet.locator('[data-stream-connect]').click();
        // The band's other sensors stream beside its EEG: the sheet counts them, and the bridge names them all.
        await saying(mine, 'Streaming as Remulator-EEG (forehead-4) and 3 more streams.');
        await printing(
          `from ${clockText(setup.night.bedtime, 3600)} on the night's clock, as Remulator-EEG (forehead-4), ` +
            'Remulator-Motion (forehead-4), Remulator-Optics (forehead-4), Remulator-Battery (forehead-4).'
        );
        await mine.getByRole('button', { name: 'Pause' }).waitFor();
        await mine.waitForTimeout(2000);
        const playhead = Number(await slider.getAttribute('aria-valuenow'));
        assert.ok(playhead > 3600 && playhead < 3630, `the playhead is at ${playhead}`);

        // A program sends a sound back: the sleeper hears it, and the bridge, the sheet and the night on show say what came of it.
        const answered = await cue({ loudnessDb: 95, id: 'from-a-program' });
        assert.equal(answered.status, 200, JSON.stringify(answered.body));
        const { at, outcome } = answered.body;
        assert.ok(Number.isInteger(at) && at > 3600, `the cue was played at ${at}`);
        const words = {
          nothing: 'the sleeper did not stir',
          'k-complex': 'the sleeper answered with a K-complex and slept on',
          arousal: 'it caused an arousal',
          awakening: 'it woke the sleeper',
          awake: 'the sleeper was already awake'
        }[outcome];
        const clock = clockText(setup.night.bedtime, at);
        process.stdout.write(`(a sound of 95 dB at ${clock}: ${words}) `);
        await sheet.locator('[data-stream-cues] li').first().waitFor({ timeout: 15_000 });
        assert.equal(
          await sheet.locator('[data-stream-cues] li').first().textContent(),
          `A sound of 95 dB at ${clock} (from-a-program): ${words}.`
        );
        await mine.locator('[data-last-sound]').waitFor({ timeout: 15_000 });
        assert.ok((await mine.locator('[data-last-sound]').textContent()).includes(`A sound of 95 dB at ${clock}: ${words}.`));
        // The engine here, given the same sound, makes the same of it.
        const cued = engine.createNight(configOf(withEvent(setup, { kind: 'sound', at, loudnessDb: 95 })));
        assert.equal(engine.outcomeAt(cued, at), outcome);

        // Stopped from the page: the bridge hears why.
        await sheet.locator('[data-stream-stop]').click();
        await saying(mine, 'The stream ended. Stopped from the page.', 10_000);
        await printing('Stopped from the page.');

        // An address where nothing listens: the page says so, and the browser says it in the console.
        await sheet.getByRole('textbox', { name: 'Address' }).fill(`ws://127.0.0.1:${nowhere}`);
        await sheet.locator('[data-stream-connect]').click();
        await saying(mine, `Nothing answered at ws://127.0.0.1:${nowhere}.`);
        assert.deepEqual(
          said.filter((line) => !line.includes(`ws://127.0.0.1:${nowhere}/`)),
          []
        );
      } finally {
        await theirs.close();
      }

      // A site this browser has been told not to let reach this computer: Chrome made to take a copy of the site for a
      // public one, with that refused. The sheet says so before anything is pressed, and the browser refuses the connection.
      const site = await preview({ root: 'app', preview: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'silent' });
      const away = site.resolvedUrls.local[0].replace(/\/$/, '');
      const elsewhere = await chromium.launch({
        ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
        headless: !process.env.HEADED,
        args: [`--ip-address-space-overrides=127.0.0.1:${new URL(away).port}=public`]
      });
      try {
        const refusing = await elsewhere.newContext({ viewport: { width: 1440, height: 900 } });
        await refusing.addInitScript(() => {
          localStorage.setItem('remulator:level', 'expert');
          localStorage.setItem('remulator:visited', 'yes');
        });
        const mine = await refusing.newPage();
        const said = [];
        mine.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
        mine.on('pageerror', (error) => said.push(String(error)));
        const devtools = await refusing.newCDPSession(mine);
        const { targetInfo } = await devtools.send('Target.getTargetInfo');
        let refused = 0;
        for (const name of ['loopback-network', 'local-network-access']) {
          try {
            await devtools.send('Browser.setPermission', {
              permission: { name },
              setting: 'denied',
              origin: away,
              browserContextId: targetInfo.browserContextId
            });
            refused += 1;
          } catch {
            // Not a permission this Chrome has.
          }
        }
        assert.ok(refused > 0, 'Chrome took neither name of the permission to reach this computer');
        await atNight(mine, `${away}/studio/`);
        const sheet = await opened(mine);
        assert.equal((await sheet.locator('[data-stream-browser]').innerText()).trim(), NOT_LET_THROUGH_NOTE.line);
        assert.equal(await sheet.locator('[data-stream-browser] [role="tooltip"]').textContent(), NOT_LET_THROUGH);
        await unfolded(sheet);
        await sheet.getByRole('textbox', { name: 'Address' }).fill(`ws://127.0.0.1:${port}`);
        await sheet.getByRole('textbox', { name: 'Pairing code' }).fill(code);
        await sheet.locator('[data-stream-connect]').click();
        await saying(mine, NOT_LET_THROUGH);
        // It was the browser that refused, and the bridge heard nothing of it.
        assert.ok(
          said.some((line) => line.includes('ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS')),
          `the page said: ${said.join(' | ')}`
        );
        assert.deepEqual(
          said.filter((line) => !line.includes('ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS')),
          []
        );
        assert.equal(printed.match(/^Streaming /gm)?.length, 1);
      } finally {
        await elsewhere.close();
        await site.close();
      }
    } finally {
      bridge.kill('SIGINT');
    }
  });

  await step('The site says what it is made with, and where a problem is reported', async () => {
    const made = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
    const said = [];
    made.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
    made.on('pageerror', (error) => said.push(String(error)));
    const source = 'https://github.com/collinsadi/remulator';
    await made.goto(studio);
    await made.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
    // Settings ends with the ways out of the site: each opens apart from the night, and tells the place it leads to nothing.
    await made.getByRole('button', { name: 'Settings' }).click();
    const settings = made.getByRole('dialog', { name: 'Settings' });
    await settings.waitFor();
    assert.deepEqual(
      await settings
        .locator('[data-links] a')
        .evaluateAll((all) => all.map((one) => [one.textContent, one.getAttribute('href'), one.target, one.rel])),
      [
        ['Report a problem', `${source}/issues/new/choose`, '_blank', 'noreferrer'],
        ['Credits and licences', '../licences.txt', '_blank', 'noreferrer'],
        ['The source', source, '_blank', 'noreferrer']
      ]
    );
    // What it is made with is a file of the site's own: the credit each thing is owed, and the licences in full.
    const file = await made.evaluate(async () => {
      const answer = await fetch('../licences.txt');
      return { status: answer.status, type: answer.headers.get('content-type'), text: await answer.text() };
    });
    assert.equal(file.status, 200);
    assert.match(file.type, /^text\/plain/);
    for (const words of [
      'Remulator: what it is made with',
      '  - Liquid Glass UI, the glass controls. MIT. Liquid Glass UI © 2026 Bilal Abdullah Gürşen.',
      'Copyright (c) 2026 Bilal Abdullah Gürşen',
      'Copyright © 2010-2026 three.js authors',
      'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
      'SIL OPEN FONT LICENSE Version 1.1',
      'Built from GNM Head 3.0, Copyright 2026 Google LLC',
      'Copyright (c) 2026 Collins Adi'
    ])
      assert.ok(file.text.includes(words), `the licences do not hold "${words}"`);
    await made.keyboard.press('Escape');
    await settings.waitFor({ state: 'detached' });

    // The first page ends with who makes it and the same ways out.
    await made.goto(`${origin}/`);
    assert.deepEqual(
      await made.locator('footer .by a').evaluateAll((all) => all.map((one) => [one.textContent.trim(), one.getAttribute('href')])),
      [
        ['Collins Adi · Duet Dreaming', 'https://duetdreaming.com'],
        ['Report a problem', `${source}/issues/new/choose`],
        ['Credits and licences', './licences.txt'],
        ['The source', source]
      ]
    );
    for (const link of await made.locator('footer .by a').all()) {
      const box = await link.boundingBox();
      assert.ok(box.height >= 44, `a link of the foot is ${box.height} px high`);
    }
    assert.deepEqual(said, []);
    await made.context().close();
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

  await step('The site opens on a page of words: small, whole without its script, and one press from the Studio', async () => {
    const first = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    const [said, asked] = [[], []];
    first.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
    first.on('pageerror', (error) => said.push(String(error)));
    first.on('request', (request) => asked.push(request.url()));
    await first.goto(`${origin}/`);
    await first.getByRole('heading', { level: 1 }).waitFor();
    await first.waitForLoadState('networkidle');
    // It asks its own origin for a handful of things, and for nothing of the Studio's: no 3D, no engine, no glass, no sleeper.
    assert.ok(
      asked.every((url) => new URL(url).origin === origin),
      `asked elsewhere: ${asked.join(' ')}`
    );
    assert.ok(asked.length <= 7, `the first page asked for ${asked.length} things`);
    assert.ok(!asked.some((url) => /\/(stage|Workbench|worker|studio|runtime|src)-|\/pack\/|poster\.webp/.test(url)), asked.join(' '));
    // The page, its stylesheet and its script weigh ten kilobytes at most, as a host sends them.
    const manifest = JSON.parse(readFileSync('app/dist/.vite/manifest.json', 'utf8'));
    const entry = manifest['index.html'];
    const files = ['index.html', ...(entry.css ?? []), entry.file, ...(entry.imports ?? []).map((name) => manifest[name].file)];
    const weight = files.reduce((sum, file) => sum + gzipSync(readFileSync(`app/dist/${file}`)).length, 0) / 1000;
    assert.ok(weight <= 10, `the first page is ${weight.toFixed(1)} kB gzipped`);
    // What a link to the site is shown with: each page names its own whole address, a title, a line, and the one picture.
    const site = 'https://remulator.duetdreaming.com';
    for (const [file, address] of [
      ['index.html', `${site}/`],
      ['studio/index.html', `${site}/studio/`],
      ['real/index.html', `${site}/real/`]
    ]) {
      const html = readFileSync(`app/dist/${file}`, 'utf8');
      const tag = (name) => new RegExp(`<meta\\s+(?:property|name)="${name}"\\s+content="([^"]*)"`).exec(html)?.[1];
      assert.equal(/<link rel="canonical" href="([^"]*)"/.exec(html)?.[1], address, file);
      assert.equal(tag('og:url'), address, file);
      assert.equal(tag('og:image'), `${site}/social.jpg`, file);
      assert.deepEqual([tag('og:image:width'), tag('og:image:height'), tag('twitter:card')], ['1200', '630', 'summary_large_image'], file);
      for (const name of ['description', 'og:title', 'og:description', 'og:image:alt', 'og:site_name'])
        assert.ok((tag(name) ?? '').length >= 9, `${file} has no ${name}`);
      assert.ok(
        tag('description').length <= 160,
        `${file}: a description of ${tag('description').length} characters is cut short where it is shown`
      );
    }
    // The picture is the site's own file, of the size the pages say.
    assert.deepEqual(
      await first.evaluate(async () => {
        const answer = await fetch('./social.jpg');
        const image = await createImageBitmap(await answer.blob());
        return [answer.status, answer.headers.get('content-type'), image.width, image.height];
      }),
      [200, 'image/jpeg', 1200, 630]
    );
    // One action, at the top and at the foot, and the name of who makes it.
    const actions = first.getByRole('link', { name: 'Open the Studio' });
    assert.equal(await actions.count(), 2);
    assert.equal(await first.getByRole('link', { name: 'Collins Adi · Duet Dreaming' }).getAttribute('href'), 'https://duetdreaming.com');
    // Under the one action, said quietly: the first of the lessons, by its own address in the Studio.
    assert.equal(
      await first.getByRole('link', { name: 'Or begin with a lesson: a night at a glance' }).getAttribute('href'),
      './studio/#learn=a-night'
    );
    // Nothing spills sideways, from a phone to a wide monitor.
    for (const [width, height] of [
      [390, 844],
      [1280, 720],
      [1440, 900],
      [2560, 1440],
      [3440, 1440]
    ]) {
      await first.setViewportSize({ width, height });
      await first.waitForTimeout(150);
      assert.ok((await first.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `it spills sideways at ${width} px`);
      if (shots) await first.screenshot({ path: `${shots}/first-page-${width}.png` });
    }
    if (shots) {
      await first.setViewportSize({ width: 1440, height: 900 });
      await first.emulateMedia({ reducedMotion: 'reduce' });
      await first.reload();
      await first.screenshot({ path: `${shots}/first-page-whole.png`, fullPage: true });
      await first.emulateMedia({ reducedMotion: 'no-preference' });
    }
    // The press: the Studio opens, at its own address.
    await first.setViewportSize({ width: 1440, height: 900 });
    await first.goto(`${origin}/`);
    await actions.first().click();
    await first.waitForURL(studio);
    await first.locator('[data-stage]').waitFor();
    assert.deepEqual(said, []);
    await first.context().close();

    // With no script at all the page is whole: nothing waits to be shown.
    const plain = await (
      await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, javaScriptEnabled: false })
    ).newPage();
    await plain.goto(`${origin}/`);
    const hidden = await plain
      .locator('[data-reveal]')
      .evaluateAll((parts) => parts.filter((part) => getComputedStyle(part).opacity !== '1').length);
    assert.equal(hidden, 0);
    assert.equal(await plain.getByRole('link', { name: 'Open the Studio' }).count(), 2);
    await plain.context().close();
  });

  await step('A link to a night that was given out when the Studio stood at the root still opens that night', async () => {
    const packed = { m: 0, s: 'kai', k: 3, d: 'forehead-4', t: 1800 };
    const link = `#night=1.${Buffer.from(JSON.stringify(packed)).toString('base64url')}`;
    const old = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    // The first page is not drawn on the way: its words are never on the screen.
    await old.addInitScript(() => {
      window.drawn = [];
      new MutationObserver(() => document.querySelector('h1') && window.drawn.push(location.pathname)).observe(document, {
        childList: true,
        subtree: true
      });
    });
    await old.goto(`${origin}/${link}`);
    await old.waitForURL((url) => url.pathname === '/studio/' && url.hash === link, { timeout: 15_000 });
    const bench = old.locator('[data-workbench][data-phase="night"]');
    await bench.waitFor({ timeout: 30_000 });
    assert.equal(await bench.getAttribute('data-sleeper'), 'kai');
    assert.equal(await bench.getAttribute('data-seed'), '3');
    assert.equal(await bench.getAttribute('data-device'), 'forehead-4');
    // An address of the root with nothing of a night in it stays where it is.
    await old.goto(`${origin}/#content`);
    await old.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(new URL(old.url()).pathname, '/');
    await old.context().close();
  });

  await step(
    'The Copilot, with a model on this computer: it moves the night, a change waits for Accept, an invented number is set aside',
    async () => {
      const standIn = await chatStandIn();
      const theirs = await visitor({ viewport: { width: 1440, height: 900 } }, 'expert');
      // Whatever happens, the stand-in and the page are closed: an open server would keep the run from ending.
      try {
        const mine = await theirs.newPage();
        const reached = new Set();
        const said = [];
        mine.on('request', (request) => reached.add(new URL(request.url()).origin));
        mine.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(message.text()));
        mine.on('pageerror', (error) => said.push(String(error)));
        await mine.goto(studio);
        const bench = mine.locator('[data-workbench][data-phase="night"]');
        await bench.waitFor({ timeout: 60_000 });
        // An expert's night opens at rest, so the playhead is where the Copilot puts it.
        await mine.getByRole('button', { name: 'Play' }).waitFor({ timeout: 60_000 });
        const age = await bench.getAttribute('data-age');
        const button = mine.getByRole('button', { name: 'Copilot', exact: true });
        await button.click();
        const panel = mine.getByRole('complementary', { name: 'Copilot' });
        // Without a key, it says what one would add, once, and is a conversation all the same; the set-up is a press away.
        // Opened, it has the focus, and Escape closes it.
        const note = panel.locator('[data-copilot-first-note]');
        await note.waitFor({ timeout: 30_000 });
        assert.match(
          await note.getByRole('tooltip', { includeHidden: true }).textContent(),
          /^With a key of your own, the Copilot sets up a night/
        );
        await mine.waitForFunction(() => document.activeElement?.closest('[data-copilot]') !== null);
        await mine.keyboard.press('Escape');
        await panel.waitFor({ state: 'detached' });
        await button.click();
        await panel.getByRole('button', { name: 'Set up' }).click();
        await panel.locator('[data-copilot-setup]').waitFor();
        assert.equal(await note.count(), 0);
        // Set up, every note stands on one line, and what more there is to say is behind a question mark. The rule for a
        // key stays in view, with its reasons behind its mark.
        const setUp = panel.locator('[data-copilot-setup]');
        assert.deepEqual(await onTwoLines(setUp), []);
        const rule = panel.locator('[data-copilot-key-rule]');
        assert.equal((await rule.innerText()).trim(), 'Use a key with a spending limit.');
        assert.match(
          await rule.getByRole('tooltip', { includeHidden: true }).textContent(),
          /can be read by anything else running in this page/
        );
        await panel.getByRole('radio', { name: 'This computer' }).click();
        await panel.getByRole('textbox', { name: 'Address' }).fill(`${standIn.origin}/v1`);
        await panel.getByRole('button', { name: 'Check' }).click();
        await panel.getByRole('radio', { name: 'stand-in', checked: true }).waitFor();
        assert.deepEqual(await onTwoLines(setUp), []);
        await panel.getByRole('button', { name: 'Done' }).click();
        assert.equal(
          await panel.locator('[data-sent-line]').textContent(),
          'Sent to the server on this computer: your words, the current settings, where you are in the app, and the facts for the stretch in view.'
        );
        const words = panel.getByRole('textbox', { name: 'Ask about this night' });
        const ask = async (text) => {
          await words.fill(text);
          await panel.getByRole('button', { name: 'Send' }).click();
        };
        // It finds and goes: the playhead is where it said.
        await ask('Go to an hour after lights out.');
        await panel.locator('[data-answer="done"]').getByText('This is the night an hour after lights out.').waitFor();
        const at = Number(await mine.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow'));
        assert.ok(at >= 3600 && at < 3700, `the playhead is at ${at}`);
        // It does what a visitor can, through the page's own controls: the camera goes on to its next place.
        const looking = await mine.locator('[data-action="look"]').getAttribute('data-looking');
        await ask('Move the camera on.');
        await panel.locator('[data-answer="done"]').getByText('The camera has moved.').waitFor();
        assert.notEqual(await mine.locator('[data-action="look"]').getAttribute('data-looking'), looking);
        // And puts it at a place it names, turned from there as a hand would turn it: the stage is told the turn.
        await ask('Show me the whole bed, a little nearer.');
        await panel.locator('[data-answer="done"]').getByText('Here is the whole bed, a little nearer.').waitFor();
        await mine.locator('[data-action="look"][data-looking="bed"]').waitFor();
        const turned = await mine.evaluate(() => document.querySelector('[data-stage] canvas[data-own-context]').stage.showing.turned);
        assert.deepEqual(turned, { round: 0, high: 0, near: 1.25 });
        // A change is a card the app draws, and nothing changes until it is accepted.
        await ask('Make the sleeper seventy.');
        const card = panel.locator('[data-proposal="waiting"]');
        await card.waitFor();
        assert.match(await card.textContent(), /Age.*70/);
        assert.equal(await bench.getAttribute('data-age'), age);
        assert.equal(await words.isDisabled(), true);
        await card.getByRole('button', { name: 'Accept' }).click();
        await mine.locator('[data-workbench][data-age="70"]').waitFor();
        await panel.locator('[data-proposal="accepted"]').waitFor();
        await panel.getByText('The sleeper is older now.').waitFor();
        // An answer with a number the simulator did not give is not shown: the simulator's own words stand in its place.
        await ask('How many spindles were there?');
        await panel.locator('[data-answer="set-aside"] [data-built-in]').waitFor();
        assert.equal(await panel.getByText('4321').count(), 0);
        // Why, in a line, and the rule behind a question mark.
        const why = panel.locator('[data-answer="set-aside"] [data-answer-note]');
        assert.match(await why.textContent(), /^Set aside for a number it was not given\./);
        await why.getByRole('button', { name: 'Why it was set aside' }).waitFor();
        if (shots) await panel.screenshot({ path: `${shots}/copilot-note.png` });
        // A long numbered list is let through whole, as it streams: its markers are not numbers.
        await ask('What can you do?');
        await panel.locator('[data-answer="done"] li').getByText('Say what is beyond it.').waitFor();
        assert.equal(await panel.locator('[data-answer="done"] ol').last().locator('li').count(), 9);
        if (shots) await panel.screenshot({ path: `${shots}/copilot-set-aside.png` });
        // Several steps are one plan, in the app's words, taken with one tap: each is done with the page's own control, lit
        // while it is used, and each can then be taken back.
        await ask('Take her to her first dream, and show me her face.');
        const plan = panel.locator('[data-plan="waiting"]');
        await plan.waitFor();
        const lines = (await plan.locator('li').allInnerTexts()).map((line) => line.replace(/^\d\s*/, '').trim());
        assert.equal(lines.length, 3);
        assert.match(lines[0], /^Go to \d\d:\d\d:\d\d$/);
        assert.deepEqual(lines.slice(1), ['Go to the next REM period', 'Look at the face']);
        await plan.getByRole('button', { name: 'Do it' }).click();
        await mine.locator('[data-action="next-rem"][data-lit]').waitFor({ timeout: 5000 });
        await panel.locator('[data-plan="ran"]').waitFor({ timeout: 30000 });
        await panel.getByText('Here she is, in her first dream.').waitFor();
        assert.deepEqual(await panel.locator('[data-plan="ran"] li').evaluateAll((items) => items.map((item) => item.dataset.step)), [
          'done',
          'done',
          'done'
        ]);
        assert.equal(await mine.locator('[data-lit]').count(), 0);
        await mine.locator('[data-action="look"][data-looking="face"]').waitFor();
        const slider = mine.locator('[data-transport] [role="slider"]');
        const rem = Number(await slider.getAttribute('aria-valuenow'));
        assert.ok(rem > 1800, `the first REM period after half an hour is at ${rem}`);
        assert.match(
          JSON.stringify(standIn.bodies.at(-1).messages.at(-1)),
          /every step was done: 1\. Go to [\d:]+; 2\. Go to the next REM period; 3\. Look at the face\./
        );
        if (shots) await panel.screenshot({ path: `${shots}/copilot-plan.png` });
        await panel.getByRole('button', { name: 'Take back: Look at the face' }).click();
        await mine.locator('[data-action="look"][data-looking="bed"]').waitFor();
        await panel.getByRole('button', { name: 'Take back: Go to the next REM period' }).click();
        await mine.waitForFunction(
          (before) => Number(document.querySelector('[data-transport] [role="slider"]').getAttribute('aria-valuenow')) < before,
          rem
        );
        assert.deepEqual(await panel.locator('[data-plan="ran"] li').evaluateAll((items) => items.map((item) => item.dataset.step)), [
          'done',
          'undone',
          'undone'
        ]);
        // What was sent is there to read, as it was sent.
        const first = panel.locator('[data-answer="done"]').first();
        await first.getByText('See what was sent').click();
        assert.match(await first.locator('pre').textContent(), /You:\nGo to an hour after lights out\.\n\n<settings>/);
        // Open, it stays within the panel, as does all the rest: the tools' answers have no spaces to wrap at.
        const conversation = panel.getByRole('log', { name: 'The conversation' });
        assert.ok(
          await conversation.evaluate((element) => element.scrollWidth <= element.clientWidth),
          'nothing in the conversation is wider than the panel'
        );
        // It goes with the visitor to the fitting room, and stays open there, beside what is on show; it is told where it
        // is, and that the night waits.
        await ask('Take me to the fitting room.');
        await panel.locator('[data-answer="done"]').getByText('Here is the fitting room.').waitFor();
        await mine.locator('[data-workbench][data-phase="fitting"]').waitFor();
        const checks = await mine.locator('[data-first-night="checks"]').boundingBox();
        const aside = await panel.boundingBox();
        assert.ok(checks.x + checks.width <= aside.x, `the checks beside the panel: ${checks.x + checks.width} ≤ ${aside.x}`);
        if (shots) {
          await mine.screenshot({ path: `${shots}/copilot-fitting-room-1440.png` });
          await mine.setViewportSize({ width: 1280, height: 720 });
          await mine.waitForTimeout(600);
          await mine.screenshot({ path: `${shots}/copilot-fitting-room-1280.png` });
          await mine.setViewportSize({ width: 1440, height: 900 });
        }
        await ask('Where am I?');
        await panel.locator('[data-answer="done"]').getByText('In the fitting room, at the checks.').waitFor();
        const told = standIn.bodies.at(-1).messages.findLast((message) => message.role === 'user').content;
        assert.match(told, /\nwhere the visitor is: in the fitting room, at the checks, with the night waiting where it was left, /);
        assert.match(told, /\nno night is on show\n/);
        // Each request carried what may be sent, and none of what current models refuse.
        assert.ok(standIn.bodies.length >= 5);
        for (const body of standIn.bodies) {
          for (const field of ['temperature', 'top_p', 'top_k', 'tool_choice']) assert.equal(field in body, false, field);
          assert.equal(body.model, 'stand-in');
        }
        // Escape closes the panel, and the focus goes back to what opened it.
        await words.focus();
        await mine.keyboard.press('Escape');
        await panel.waitFor({ state: 'detached' });
        await mine.waitForFunction(() => document.activeElement?.getAttribute('data-action') === 'copilot');
        // It went to the page's own origin and to the stand-in, nowhere else, and said nothing wrong on the way.
        assert.deepEqual(
          [...reached].filter((one) => one !== origin && one !== 'null'),
          [standIn.origin]
        );
        assert.deepEqual(said, []);
      } finally {
        await theirs.close();
        await standIn.close();
      }
    }
  );

  await step('The Copilot on the way to a first night: one plan chooses who sleeps, fits the band and says good night', async () => {
    const standIn = await chatStandIn();
    const theirs = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    try {
      const first = await theirs.newPage();
      first.on(
        'console',
        (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
      );
      first.on('pageerror', (error) => problems.push(String(error)));
      await first.goto(studio);
      await first.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
      await first.locator('button[data-level="expert"]').click();
      const picker = first.locator('[data-first-night="sleeper"]');
      await picker.waitFor({ timeout: 30_000 });
      // It is there from the first step, set up here for the model on this computer.
      await first.getByRole('button', { name: 'Copilot', exact: true }).click();
      const panel = first.getByRole('complementary', { name: 'Copilot' });
      await panel.getByRole('button', { name: 'Set up' }).click({ timeout: 30_000 });
      await panel.locator('[data-copilot-setup]').waitFor();
      await panel.getByRole('radio', { name: 'This computer' }).click();
      await panel.getByRole('textbox', { name: 'Address' }).fill(`${standIn.origin}/v1`);
      await panel.getByRole('button', { name: 'Check' }).click();
      await panel.getByRole('radio', { name: 'stand-in', checked: true }).waitFor();
      await panel.getByRole('button', { name: 'Done' }).click();
      await panel.getByRole('textbox', { name: 'Ask about this night' }).fill('Set up Kai with the band, and begin the night.');
      await panel.getByRole('button', { name: 'Send' }).click();
      // The way to the night is one plan, in the app's words; nothing is done before the visitor's yes.
      const plan = panel.locator('[data-plan="waiting"]');
      await plan.waitFor();
      assert.deepEqual(
        (await plan.locator('li').allInnerTexts()).map((line) => line.replace(/^\d\s*/, '').trim()),
        [
          'Sleeper becomes Kai',
          'Go on with the sleeper chosen, to put a band on',
          'Fit the band',
          'Say good night: the night begins, or goes on'
        ]
      );
      assert.equal(await picker.locator('button[data-sleeper="kai"]').getAttribute('aria-checked'), 'false');
      // Each control is written down as it is lit, so that none is missed however briefly it is lit on a busy page.
      await first.evaluate(() => {
        window.lit = [];
        new MutationObserver((changes) => {
          for (const { target } of changes)
            if (target.hasAttribute('data-lit')) window.lit.push(target.getAttribute('data-action') ?? target.getAttribute('data-sleeper'));
        }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-lit'] });
      });
      await plan.getByRole('button', { name: 'Do it' }).click();
      await panel
        .locator('[data-plan="ran"]')
        .waitFor({ timeout: 90_000 })
        .catch(async (error) => {
          throw new Error(`${error.message}\n${await panel.locator('[data-plan]').innerText()}`);
        });
      assert.match(await panel.locator('[data-plan="ran"]').innerText(), /Done: all 4 steps\./);
      // Each step was taken with the control a visitor would use: Kai's card, and each step's own button.
      assert.deepEqual(await first.evaluate(() => window.lit), ['kai', 'go-on', 'fit', 'good-night']);
      await first.locator('[data-workbench][data-phase="night"]').waitFor();
      await panel.getByText('Kai is asleep.').waitFor();
      assert.match(
        JSON.stringify(standIn.bodies.at(-1).messages.at(-1)),
        /every step was done: 1\. Sleeper becomes Kai; 2\. Go on with the sleeper chosen, to put a band on; 3\. Fit the band; 4\. Say good night/
      );
      if (shots) await panel.screenshot({ path: `${shots}/copilot-first-night.png` });
      // Good night taken back: the checks again, with the night not yet begun.
      await panel.getByRole('button', { name: 'Take back: Say good night: the night begins, or goes on' }).click();
      await first.locator('[data-workbench][data-phase="fitting"]').waitFor();
      assert.match(await first.locator('[data-first-night="checks"]').textContent(), /Slide to say good night/);
    } finally {
      await theirs.close();
      await standIn.close();
    }
  });

  await step('The Copilot without a key does what the palette does: the face, faster, the next REM, another night proposed', async () => {
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert');
    try {
      const mine = await theirs.newPage();
      const reached = new Set();
      mine.on('request', (request) => reached.add(new URL(request.url()).origin));
      mine.on(
        'console',
        (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
      );
      mine.on('pageerror', (error) => problems.push(String(error)));
      await mine.goto(studio);
      const bench = mine.locator('[data-workbench][data-phase="night"]');
      await bench.waitFor({ timeout: 60_000 });
      await mine.getByRole('button', { name: 'Play' }).waitFor({ timeout: 60_000 });
      await mine.getByRole('button', { name: 'Copilot', exact: true }).click();
      const panel = mine.getByRole('complementary', { name: 'Copilot' });
      // Without a key it opens on a conversation, and says that nothing is sent.
      const words = panel.getByRole('textbox', { name: 'Say what to do' });
      await words.waitFor({ timeout: 30_000 });
      await mine.waitForFunction(() => document.activeElement?.id === 'copilot-words');
      assert.equal(
        await panel.locator('[data-sent-line]').textContent(),
        'Nothing is sent: without a key, what you type is found and done on this page.'
      );
      const answers = panel.locator('[data-answer]');
      const say = async (text) => {
        const before = await answers.count();
        await words.fill(text);
        await words.press('Enter');
        await answers.nth(before).waitFor();
        return (await answers.nth(before).innerText()).trim();
      };
      // The face, as the camera's own button would frame it.
      assert.equal(await say('Show the face'), 'Done: Look at the face. By hand: the buttons at the top of the page.');
      await mine.locator('[data-action="look"][data-looking="face"]').waitFor();
      // Faster, from the speed it plays at; and the next REM period.
      const speed = mine.locator('[data-transport] [data-action="speed"]');
      const was = Number((await speed.innerText()).replace('×', ''));
      const faster = await say('faster');
      const now = Number(faster.match(/plays at ([0-9]+)×/)?.[1]);
      assert.ok(now > was, faster);
      assert.equal((await speed.innerText()).trim(), `${now}×`);
      const slider = mine.locator('[data-transport] [role="slider"]');
      const at = Number(await slider.getAttribute('aria-valuenow'));
      assert.equal(await say('next REM'), 'Done: Go to the next REM period. By hand: the transport under the traces.');
      await mine.waitForFunction(
        (was) => Number(document.querySelector('[data-transport] [role="slider"]')?.getAttribute('aria-valuenow')) > was,
        at
      );
      // How a thing is done is said, not done; another question is for a key.
      assert.equal(await say('How do I score?'), 'Score the night yourself. By hand: the dock along the foot of the page.');
      assert.match(await say('What is a spindle?'), /^Without a key, questions are not answered here/);
      // Another night is a card the app draws, and nothing changes until it is accepted.
      const seed = await bench.getAttribute('data-seed');
      await words.fill('another night');
      await words.press('Enter');
      const card = panel.locator('[data-proposal="waiting"]');
      await card.waitFor();
      assert.equal(await words.isDisabled(), true);
      assert.equal(await bench.getAttribute('data-seed'), seed);
      if (shots) await panel.screenshot({ path: `${shots}/copilot-keyless.png` });
      await card.getByRole('button', { name: 'Accept' }).click();
      await panel.locator('[data-proposal="accepted"]').waitFor();
      await mine.waitForFunction((seed) => document.querySelector('[data-workbench]')?.getAttribute('data-seed') !== seed, seed);
      // It went nowhere but the page's own origin.
      assert.deepEqual(
        [...reached].filter((one) => one !== origin && one !== 'null'),
        []
      );
    } finally {
      await theirs.close();
    }
  });

  await step('Forgetting is asked first: Escape and Cancel keep everything, and the answer that agrees forgets it', async () => {
    const asked = await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage();
    asked.on(
      'console',
      (message) => ['error', 'warning'].includes(message.type()) && problems.push(`${message.type()}: ${message.text()}`)
    );
    asked.on('pageerror', (error) => problems.push(String(error)));
    await asked.goto(studio);
    // The night is shown at once, and kept as it goes.
    await asked.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await asked.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = asked.getByRole('dialog', { name: 'Settings' });
    await settings.waitFor();
    const more = settings.getByRole('button', { name: 'More' });
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    const forget = settings.getByRole('button', { name: 'Forget it all' });
    const question = asked.getByRole('alertdialog', { name: 'Forget it all?' });
    const kept = () => asked.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('remulator:')));
    const focused = () => asked.evaluate(() => document.activeElement?.textContent?.trim());
    const held = await kept();
    assert.ok(held.includes('remulator:level'), `the visitor has something kept: ${held.join(', ')}`);
    const stillKept = async () => {
      const now = await kept();
      assert.deepEqual(
        held.filter((key) => !now.includes(key)),
        [],
        'nothing is forgotten'
      );
    };
    // Opened from the keyboard, the question starts on Cancel; Escape steps back to the sheet, and the focus to the button.
    await forget.focus();
    await asked.keyboard.press('Enter');
    await question.waitFor();
    assert.equal(await focused(), 'Cancel');
    // Each keeps the place and the ground the page gives it, over the UI library's reset of a popup's: the sheet stands
    // in from the edges, and the question in the middle of the page, on a ground of its own, its words in from its edge.
    await asked.waitForTimeout(700);
    const sheetBox = await settings.boundingBox();
    assert.ok(sheetBox.x > 100 && sheetBox.width < 900, `the sheet in its place: ${JSON.stringify(sheetBox)}`);
    const pane = await question.boundingBox();
    assert.ok(
      Math.abs(pane.x + pane.width / 2 - 720) < 4 && Math.abs(pane.y + pane.height / 2 - 450) < 4,
      `the question in the middle: ${JSON.stringify(pane)}`
    );
    const titleBox = await question.getByRole('heading', { name: 'Forget it all?' }).boundingBox();
    assert.ok(titleBox.x - pane.x >= 16, `its words in from its edge: ${titleBox.x - pane.x} px`);
    await asked.keyboard.press('Escape');
    await question.waitFor({ state: 'detached' });
    assert.ok(await settings.isVisible(), 'the sheet stays');
    assert.equal(await focused(), 'Forget it all');
    await stillKept();
    // Cancel keeps everything too.
    await forget.click();
    await question.getByRole('button', { name: 'Cancel' }).click();
    await question.waitFor({ state: 'detached' });
    await stillKept();
    // The answer that agrees forgets it all: the button says so, keeps the focus, and asks nothing more.
    await forget.click();
    await question.getByRole('button', { name: 'Forget it all' }).click();
    await question.waitFor({ state: 'detached' });
    await settings.getByRole('status').filter({ hasText: 'The next visit starts from the first steps.' }).waitFor();
    assert.deepEqual(await kept(), []);
    const done = settings.getByRole('button', { name: 'Forgotten' });
    assert.equal(await done.getAttribute('aria-disabled'), 'true');
    assert.equal(await focused(), 'Forgotten');
    // (A pointer is refused by an unavailable button: the key that has the focus presses it.)
    await asked.keyboard.press('Enter');
    await asked.waitForTimeout(300);
    assert.equal(await question.count(), 0);
    await asked.context().close();
  });

  // A laboratory rat: one page of its own, carried through the steps named for it.
  /** Keeps what a page says that is wrong, to be asked for at the end of a step. */
  const listened = (target, said) => {
    target.on('console', (message) => ['error', 'warning'].includes(message.type()) && said.push(`${message.type()}: ${message.text()}`));
    target.on('pageerror', (error) => said.push(String(error)));
    return target;
  };
  const ratSaid = [];
  let rat = null;
  const ratSlider = () => rat.locator('[data-transport] [role="slider"]');
  const ratTraces = () => rat.locator('[data-trace-deck] canvas').getAttribute('aria-label');
  /** What the rat's cage shows: how far its room's lights are on, and whether the implant's cable hangs into it. */
  const cageShows = () =>
    rat.evaluate(() => {
      const { lit, tethered } = document.querySelector('[data-cage] canvas[data-own-context]').stage.showing;
      return { lit, tethered };
    });
  const cageFrames = () => rat.evaluate(() => document.querySelector('[data-cage] canvas[data-own-context]').stage.framesDrawn);
  /** How the rat in the cage is shown: its pose, how open its eyes are and how full its chest; or null for an empty cage. */
  const ratShown = () => rat.evaluate(() => document.querySelector('[data-cage] canvas[data-own-context]').stage.showing.rat);
  /** Waits until the rat in the cage is in a pose, with its eyes so far open. */
  const ratPosed = (pose, eyes) =>
    rat.waitForFunction(
      ([pose, eyes]) => {
        const shown = document.querySelector('[data-cage] canvas[data-own-context]')?.stage?.showing.rat;
        return shown?.pose === pose && shown.eyes === eyes;
      },
      [pose, eyes]
    );
  /** Waits until the cage has drawn nothing for a while, and gives back how many frames it had drawn by then. */
  const cageAtRest = async () => {
    let before = -1;
    for (let tries = 0; tries < 20; tries += 1) {
      const now = await cageFrames();
      if (now === before) return now;
      before = now;
      await rat.waitForTimeout(400);
    }
    return before;
  };

  await step('A laboratory rat is offered below the six, and its day comes on a bench of its own, under its cage', async () => {
    const theirs = await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true }, 'expert');
    rat = listened(await theirs.newPage(), ratSaid);
    await rat.goto(studio);
    await rat.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
    await rat.locator('[data-dock] [data-action="sleeper"]').click();
    const sheet = rat.getByRole('dialog', { name: 'Sleeper' });
    await sheet.waitFor();
    // Set apart: below the six, outside the group the arrow keys move through.
    assert.equal(await sheet.locator('button[data-sleeper]').count(), 6);
    assert.equal(await sheet.locator('[data-rat-card]').count(), 1);
    assert.equal(await sheet.locator('[role="radiogroup"] [data-rat-card]').count(), 0);
    await sheet.locator('[data-rat-card]').click();
    const bench = rat.locator('[data-rat-bench]');
    await bench.waitFor({ timeout: 30_000 });
    await rat.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await bench.getAttribute('data-seed'), '1');
    assert.equal(await bench.getAttribute('data-implant'), 'rat-tethered');
    // Its cage is drawn above the day by a stage of its own: the people's rooms are not set out for it. It is lit, for a
    // day that begins at lights-on, and has the tethered implant's cable. The rat is in it, as it is at the playhead;
    // the address no longer names the night.
    assert.equal(await rat.locator('[data-stage]').count(), 0);
    await rat.locator('[data-cage="live"]').waitFor({ timeout: 30_000 });
    assert.deepEqual(await cageShows(), { lit: 1, tethered: true });
    await rat.waitForFunction(() => document.querySelector('[data-cage] canvas[data-own-context]')?.stage?.showing.rat);
    assert.ok(['awake', 'curled', 'slack'].includes((await ratShown()).pose));
    // At rest, the cage draws nothing.
    const still = await cageAtRest();
    await rat.waitForTimeout(1000);
    assert.equal(await cageFrames(), still, 'the cage draws nothing at rest');
    assert.equal(await rat.getByRole('heading', { level: 1 }).textContent(), 'A laboratory rat’s day');
    assert.equal(new URL(rat.url()).hash, '');
    // From lights-on, with the lights on: a page of four seconds of three channels.
    assert.match(await ratTraces(), /^Traces of the 3 channels of a tethered implant, from 07:00:00 to 07:00:04$/);
    assert.equal(await ratSlider().getAttribute('aria-valuenow'), '0');
    assert.match(await ratSlider().getAttribute('aria-valuetext'), /^07:00:00, (Awake|Awake, briefly|NREM sleep|REM sleep), lights on$/);
    // The line over the traces gives the epoch by the number the day's tables give it, and the rule that scored it.
    assert.match(await rat.locator('[data-epoch-line]').textContent(), /^Epoch 1 of 21,600 · (W|NREM|REM): .+$/);
    // The EEG is drawn smaller and larger, as on a person's bench, and its scale bar says so.
    const scale = rat.locator('[data-deck] [data-scale]');
    const page = () =>
      rat
        .locator('[data-trace-deck] canvas')
        .first()
        .evaluate((canvas) => canvas.toDataURL());
    assert.equal(await scale.textContent(), '200 µV');
    const drawn = await page();
    await rat.getByRole('button', { name: 'Draw the traces smaller' }).click();
    assert.equal(await scale.textContent(), '500 µV');
    assert.equal(
      await rat.getByRole('button', { name: 'Draw the traces smaller' }).getAttribute('aria-disabled'),
      'true',
      'no smaller than half'
    );
    await rat.waitForTimeout(200);
    assert.notEqual(await page(), drawn, 'the traces are drawn again');
    await rat.getByRole('button', { name: 'Draw the traces larger' }).click();
    await rat.getByRole('button', { name: 'Draw the traces larger' }).click();
    assert.equal(await scale.textContent(), '100 µV');
    await rat.getByRole('button', { name: 'Draw the traces smaller' }).click();
    assert.equal(await scale.textContent(), '200 µV');
    if (shots) {
      await rat.screenshot({ path: `${shots}/rat-bench.png` });
      // And at the other two sizes the Studio is looked at.
      for (const [width, height] of SIZES.slice(1)) {
        await rat.setViewportSize({ width, height });
        await rat.waitForTimeout(500);
        await rat.screenshot({ path: `${shots}/rat-bench-${width}.png` });
      }
      await rat.setViewportSize({ width: 1440, height: 900 });
    }
    assert.deepEqual(ratSaid, []);
  });

  await step(
    'A laboratory rat’s day plays, goes to its next REM period, marks what a reader would, and turns its lights off at twelve hours',
    async () => {
      await rat.getByRole('button', { name: 'Play' }).click();
      await rat.waitForTimeout(1500);
      // Playing, the rat breathes: its chest is not as full from one moment to the next.
      const chests = [];
      for (let look = 0; look < 5; look += 1) {
        chests.push((await ratShown()).chest);
        await rat.waitForTimeout(130);
      }
      assert.ok(new Set(chests).size > 1, `the rat breathes: ${chests}`);
      await rat.getByRole('button', { name: 'Pause' }).click();
      assert.ok(Number(await ratSlider().getAttribute('aria-valuenow')) > 0, 'the day moved on');
      await rat.locator('[data-action="next-rem"]').click();
      assert.match(await ratSlider().getAttribute('aria-valuetext'), /, REM sleep, lights (on|off)$/);
      // In REM sleep the rat lies slack, its eyes shut.
      await ratPosed('slack', 0);
      const rem = Number(await ratSlider().getAttribute('aria-valuenow'));
      assert.equal(rem % 4, 0, 'a REM period begins with an epoch');
      // Back through the NREM before it, an epoch at a time, a spindle is marked; on through the REM, a twitch of the neck.
      const found = async (kind, key) => {
        await ratSlider().focus();
        for (let tries = 0; tries < 60; tries += 1) {
          // Each page is asked of the rat's engine as the playhead comes to it: it is given a moment to come.
          const mark = rat.locator(`[data-trace-marks] li[title="${kind}"]`);
          if (
            await mark
              .first()
              .waitFor({ timeout: 250 })
              .then(
                () => true,
                () => false
              )
          )
            return true;
          await rat.keyboard.press(key);
        }
        return false;
      };
      await rat.keyboard.press('ArrowLeft');
      assert.ok(await found('Spindle', 'ArrowLeft'), 'a spindle in the NREM before REM');
      await rat.locator('[data-action="next-rem"]').click();
      assert.ok(await found('Twitch', 'ArrowRight'), 'a twitch in REM');
      // Twelve hours from lights-on, by the keys: the clock says 19:00 and the lights are off.
      await ratSlider().focus();
      await rat.keyboard.press('Home');
      for (let hour = 0; hour < 12; hour += 1) await rat.keyboard.press('PageDown');
      assert.equal(await ratSlider().getAttribute('aria-valuenow'), '43200');
      assert.match(await ratSlider().getAttribute('aria-valuetext'), /^19:00:00, .+, lights off$/);
      assert.match(await rat.locator('[data-epoch-line]').textContent(), /^Epoch 10,801 of 21,600 · (W|NREM|REM): /);
      // And in the cage, the room's lamps go out over a moment, and the red lamp comes on.
      await rat.waitForFunction(() => document.querySelector('[data-cage] canvas[data-own-context]')?.stage?.showing.lit === 0);
      if (shots) await rat.screenshot({ path: `${shots}/rat-bench-dark.png` });
      assert.deepEqual(ratSaid, []);
    }
  );

  await step('A laboratory rat’s things say what they are in a rat’s words: its stage, a channel, a mark and a control', async () => {
    const answer = rat.locator('[data-answer-to]');
    const put = async () => {
      await rat.keyboard.press('Escape');
      await answer.waitFor({ state: 'detached' });
    };
    // The stage, pressed, at the start of a REM period.
    await rat.locator('[data-action="next-rem"]').click();
    await rat.locator('[data-stage-said]').click();
    await answer.waitFor();
    assert.equal(await answer.getAttribute('data-answer-to'), 'rat-stage:REM');
    assert.equal(await answer.locator('h2').textContent(), 'REM sleep');
    assert.match(await answer.textContent(), /twitches break through/);
    await put();
    // A channel, by its label: the neck, and the implant's own filters.
    await rat.locator('[data-trace-labels] button[data-ask="rat-channel:rat-tethered:EMG Neck"]').click();
    await answer.waitFor();
    assert.match(await answer.textContent(), /muscles of the neck.+Filtered from 10 to 100 Hz\./);
    await put();
    // A twitch on the page, by its time on the day's clock and how long it lasts.
    const twitch = rat.locator('[data-trace-marks] button[data-ask^="rat-mark:twitch:"]').first();
    await ratSlider().focus();
    for (let tries = 0; tries < 60 && !(await twitch.isVisible()); tries += 1) {
      await rat.keyboard.press('ArrowRight');
      await rat.waitForTimeout(150);
    }
    await twitch.click();
    await answer.waitFor();
    assert.equal(await answer.locator('h2').textContent(), 'Twitch');
    assert.match(
      await answer.locator('[data-answer-here]').textContent(),
      /^This one\. At \d\d:\d\d:\d\d, (\d+ milliseconds|\d+\.\d seconds) long\.$/
    );
    if (shots) await rat.screenshot({ path: `${shots}/rat-asked.png` });
    await put();
    // A control, asked about with the question mark while it has the focus: what it does to a day.
    await rat.locator('[data-action="play"]').focus();
    await rat.keyboard.press('?');
    await answer.waitFor();
    assert.equal(await answer.getAttribute('data-answer-to'), 'rat-control:play');
    assert.match(await answer.textContent(), /The day runs like a recording/);
    await put();
    assert.equal(
      await rat.locator('[data-action="play"]').evaluate((button) => button === document.activeElement),
      true,
      'the focus is back'
    );
    // As it was, for the steps that follow: twelve hours from lights-on.
    await ratSlider().focus();
    await rat.keyboard.press('Home');
    for (let hour = 0; hour < 12; hour += 1) await rat.keyboard.press('PageDown');
    assert.equal(await ratSlider().getAttribute('aria-valuenow'), '43200');
    assert.deepEqual(ratSaid, []);
  });

  await step('A laboratory rat’s day is linked, and its link opens the same day at the same moment for anyone', async () => {
    await rat.locator('[data-action="link"]').click();
    assert.match(new URL(rat.url()).hash, /^#day=1\./);
    const said = [];
    const other = listened(
      await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage(),
      said
    );
    await other.goto(rat.url());
    await other.locator('[data-rat-bench][data-seed="1"][data-implant="rat-tethered"]').waitFor({ timeout: 30_000 });
    await other.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    assert.equal(await other.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow'), '43200');
    await other.waitForTimeout(600);
    await rat.waitForTimeout(600);
    const picture = (target) =>
      Promise.all(
        ['[data-day-ribbon] canvas', '[data-trace-deck] canvas'].map((selector) =>
          target.locator(selector).evaluate((canvas) => canvas.toDataURL())
        )
      );
    const [[theirRibbon, theirTraces], [ribbon, traces]] = await Promise.all([picture(other), picture(rat)]);
    assert.ok(theirRibbon === ribbon, 'the ribbon is the same');
    assert.ok(theirTraces === traces, 'the page of traces is the same');
    await other.context().close();
    assert.deepEqual(said, []);
  });

  await step('A laboratory rat’s day is set up in its own sheets: another day, the other implant, and a table saved', async () => {
    await rat.locator('[data-dock] [data-action="day"]').click();
    const day = rat.getByRole('dialog', { name: 'Day' });
    await day.waitFor();
    assert.deepEqual(await onTwoLines(day), []);
    await day.locator('[data-action="another-day"]').click();
    await rat.locator('[data-rat-bench][data-seed="2"]').waitFor();
    await rat.keyboard.press('Escape');
    await day.waitFor({ state: 'detached' });

    // Through a transmitter: two channels, the one between the screws and the neck's.
    await rat.locator('[data-dock] [data-action="implant"]').click();
    const implant = rat.getByRole('dialog', { name: 'Implant' });
    await implant.waitFor();
    assert.deepEqual(await onTwoLines(implant), []);
    assert.equal(await implant.locator('[data-implant-channels] li').count(), 3);
    await implant.getByRole('radio', { name: 'A telemetered implant' }).click();
    await rat.locator('[data-rat-bench][data-implant="rat-telemetered"]').waitFor();
    assert.equal(await implant.locator('[data-implant-channels] li').count(), 2);
    assert.deepEqual(await onTwoLines(implant), []);
    if (shots) await implant.screenshot({ path: `${shots}/rat-implant.png` });
    await rat.keyboard.press('Escape');
    await implant.waitFor({ state: 'detached' });
    await rat.waitForFunction(() =>
      /^Traces of the 2 channels of a telemetered implant/.test(
        document.querySelector('[data-trace-deck] canvas')?.getAttribute('aria-label') ?? ''
      )
    );
    // The cage has no cable now: it stands on the receiver that hears the implant.
    await rat.waitForFunction(() => document.querySelector('[data-cage] canvas[data-own-context]')?.stage?.showing.tethered === false);

    // Its size said before it is made, and a table saved: a row an epoch, with the time of day and the light.
    await rat.locator('[data-dock] [data-action="files"]').click();
    const files = rat.getByRole('dialog', { name: 'Files' });
    await files.waitFor();
    assert.deepEqual(await onTwoLines(files), []);
    assert.match(await files.locator('[data-rat-files-size]').textContent(), /^About 91 MB, made here\./);
    const [download] = await Promise.all([
      rat.waitForEvent('download', { timeout: 60_000 }),
      files.locator('[data-files-save="stages"]').click()
    ]);
    assert.equal(download.suggestedFilename(), 'remulator-rat-2-stages.csv');
    const rows = readFileSync(await download.path(), 'utf8')
      .trim()
      .split('\n');
    assert.equal(rows[0], 'epoch,start_s,clock,stage,long_wake,intermediate,light');
    assert.equal(rows.length, 1 + 86_400 / 4);
    assert.match(rows[1], /^1,0,07:00:00,(W|NREM|REM),[01],[01],1$/);
    await rat.keyboard.press('Escape');
    assert.deepEqual(ratSaid, []);
  });

  await step('A laboratory rat’s day is kept for the next visit, and a person chosen on its bench brings a night back', async () => {
    await rat.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const said = [];
    const again = listened(await rat.context().newPage(), said);
    await again.goto(studio);
    await again.locator('[data-rat-bench][data-seed="2"][data-implant="rat-telemetered"]').waitFor({ timeout: 30_000 });
    await again.locator('[data-dock] [data-action="sleeper"]').click();
    const sheet = again.getByRole('dialog', { name: 'Sleeper' });
    await sheet.waitFor();
    assert.equal(await sheet.locator('[data-rat-card]').getAttribute('aria-current'), 'true');
    assert.equal(await sheet.locator('button[data-sleeper][aria-checked="true"]').count(), 0);
    await sheet.locator('button[data-sleeper="kai"]').click();
    await again.locator('[data-workbench][data-sleeper="kai"]').waitFor({ timeout: 60_000 });
    await again.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
    await again.locator('[data-stage]').waitFor();
    // And the next visit opens on a person's night.
    await again.reload();
    await again.locator('[data-workbench]').waitFor({ timeout: 60_000 });
    assert.equal(await again.locator('[data-rat-bench]').count(), 0);
    await rat.context().close();
    assert.deepEqual([...ratSaid, ...said], []);
  });

  await step('A laboratory rat’s day is forgotten with everything else, and not kept again as the page is left', async () => {
    const said = [];
    const forgetful = listened(
      await (await visitor({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'expert')).newPage(),
      said
    );
    await forgetful.goto(studio);
    await forgetful.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 60_000 });
    await forgetful.locator('[data-dock] [data-action="sleeper"]').click();
    await forgetful.getByRole('dialog', { name: 'Sleeper' }).locator('[data-rat-card]').click();
    await forgetful.locator('[data-rat-bench]').waitFor({ timeout: 30_000 });
    const kept = () => forgetful.evaluate(() => [localStorage.getItem('remulator:day'), localStorage.getItem('remulator:showing')]);
    const [day, showing] = await kept();
    assert.match(day, /^#day=1\./);
    assert.equal(showing, 'rat');
    await forgetful.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = forgetful.getByRole('dialog', { name: 'Settings' });
    await settings.waitFor();
    await unfolded(settings);
    await settings.getByRole('button', { name: 'Forget it all' }).click();
    const question = forgetful.getByRole('alertdialog', { name: 'Forget it all?' });
    await question.getByRole('button', { name: 'Forget it all' }).click();
    await question.waitFor({ state: 'detached' });
    await settings.getByRole('status').filter({ hasText: 'The next visit starts from the first steps.' }).waitFor();
    // Leaving the page does not keep the day again.
    await forgetful.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.deepEqual(await kept(), [null, null]);
    await forgetful.context().close();
    assert.deepEqual(said, []);
  });

  await step('The first load is the shell alone: the workbench, the glass, the 3D and the engine come after it', async () => {
    const manifest = JSON.parse(readFileSync('app/dist/.vite/manifest.json', 'utf8'));
    // The entry script and all that loads with it at once.
    const shell = new Set();
    (function collect(chunk) {
      if (!chunk || shell.has(chunk.file)) return;
      shell.add(chunk.file);
      for (const imported of chunk.imports ?? []) collect(manifest[imported]);
    })(manifest['studio/index.html']);
    const weight = [...shell].reduce((sum, file) => sum + gzipSync(readFileSync(`app/dist/${file}`)).length, 0) / 1000;
    // Well inside its budget of 250 kB, and watched closer than that: an import in the wrong place once doubled it, and nothing said so.
    assert.ok(weight <= 100, `the shell is ${weight.toFixed(1)} kB gzipped`);
    const later = Object.values(manifest)
      .map((chunk) => chunk.file)
      .filter((file) => file.endsWith('.js') && !shell.has(file));
    for (const part of ['Workbench', 'stage', 'worker', 'Panel', 'anthropic', 'RatBench', 'rat-worker'])
      assert.ok(
        later.some((file) => file.includes(`/${part}-`)),
        `${part} loads later`
      );
  });

  await step('Nothing went wrong, and nothing went anywhere else', async () => {
    assert.deepEqual(problems, []);
    assert.deepEqual(
      [...requested].filter((visited) => visited !== origin && visited !== 'null'),
      []
    );
  });

  console.log(only ? `\nThe steps named "${only}" passed. The others were not run.` : '\nAll steps passed.');
} catch (error) {
  console.log('failed\n');
  console.error(error);
  if (problems.length) console.error('\nThe page reported:\n ', problems.join('\n  '));
  process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
