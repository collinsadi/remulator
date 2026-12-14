// The accessibility of the built site, checked in Chrome.
//
//   npm run a11y                 build, then run
//   HEADED=1 npm run a11y        show the browser while it runs
//
// Two things are asked. First, every screen of the app is put before an accessibility checker
// (axe-core), at a wide and a narrow size, with the glass and with the plain look, and nothing
// may be found. Second, a visitor with a keyboard and nothing else must be able to reach a night
// and move about in it.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const checker = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
// What is asked of a page: the A and AA criteria of WCAG 2.0 to 2.2, and the checker's own good practice.
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const SIZES = [
  [1440, 900],
  [390, 844]
];

const server = await preview({ root: 'app', preview: { port: 0, strictPort: false }, logLevel: 'silent' });
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
/** The Studio stands a folder down from the site's first page. */
const studio = `${origin}/studio/`;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: !process.env.HEADED
});

const found = [];
let screens = 0;

/** Puts the page as it stands before the checker. */
async function check(page, name) {
  screens += 1;
  // Through the debugger, which the page's own policy has no say over.
  await page.evaluate(checker);
  const violations = await page.evaluate(async (tags) => {
    const result = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({ target: node.target.join(' '), html: node.html.slice(0, 160), why: node.failureSummary }))
    }));
  }, RULES);
  for (const violation of violations) found.push({ name, ...violation });
  // Anything that can be pressed is large enough to press: 44 px where a finger does it, 40 px in the
  // dense rows of a wide screen. Two things are let be: a handle that a pointer drags, and the
  // choices of the glass kit's own tabs, which are 40 px at their largest.
  const least = page.viewportSize().width < 640 ? 44 : 40;
  const small = await page.evaluate((size) => {
    const pressed =
      'button, a[href], [role="radio"], [role="switch"], [role="slider"], [role="option"], input:not([type="hidden"]), select';
    const open = document.querySelector('[role="dialog"]');
    return [...(open ?? document).querySelectorAll(pressed)]
      .filter((element) => {
        if (element.closest('[aria-hidden="true"], [hidden]') || element.disabled) return false;
        const box = element.getBoundingClientRect();
        // A field kept for a screen reader alone is a dot on the page: nobody presses it.
        if (box.width <= 2 || box.height <= 2) return false;
        // A slider is pressed along its length: its height is what a finger has to find.
        const narrow = element.matches('[role="slider"]') ? box.height : Math.min(box.width, box.height);
        // A field that sits under a larger label it belongs to is pressed through the label.
        const label = element.closest('label');
        const reach = label
          ? Math.max(narrow, Math.min(label.getBoundingClientRect().width, label.getBoundingClientRect().height))
          : narrow;
        return reach < (element.closest('[data-glass-host]') ? Math.min(size, 40) : size) - 0.5;
      })
      .map((element) => {
        const box = element.getBoundingClientRect();
        return `${(element.getAttribute('aria-label') ?? element.textContent ?? element.tagName).trim().slice(0, 40)} (${Math.round(box.width)} × ${Math.round(box.height)})`;
      });
  }, least);
  if (small.length > 0)
    found.push({
      name,
      id: 'target-size',
      impact: 'project rule',
      help: `Anything pressed is ${least} px or more`,
      nodes: small.map((target) => ({ target, html: '', why: '' }))
    });
  // A level-one heading says what the page is. The checker lets a page without one pass while a dialog seems open on
  // it, and the Studio's scene, which fills the window, seems one to it: so it is asked here of every screen.
  const headed = await page.evaluate(() => document.querySelector('h1, [role="heading"][aria-level="1"]') !== null);
  if (!headed) found.push({ name, id: 'heading-one', impact: 'project rule', help: 'The page has a level-one heading', nodes: [] });
  process.stdout.write(
    violations.length || small.length || !headed
      ? `\n  ${name}: ${[...violations.map((violation) => violation.id), ...(small.length ? [`${small.length} small targets`] : []), ...(headed ? [] : ['no level-one heading'])].join(', ')}`
      : '.'
  );
}

/** Every screen of the app, in turn. */
async function everyScreen(page, label) {
  const at = (name) => `${label}, ${name}`;
  const open = async (name) => {
    await page.getByRole('button', { name, exact: true }).click();
    const sheet = page.getByRole('dialog', { name });
    await sheet.waitFor();
    await page.waitForTimeout(350);
    // A sheet comes in by degrees, and on a busy machine it may begin late: it is looked at once
    // nothing on the page is still on its way. Half faded in, its words would be found too faint.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((moving) => Number.isFinite(moving.effect?.getComputedTiming().endTime))
          .map((moving) => moving.finished.catch(() => undefined))
      )
    );
    return sheet;
  };
  const shut = async () => {
    await page.keyboard.press('Escape');
    // A sheet that closed a moment ago may still be leaving the page as this one closes: wait until none is left.
    await page.waitForFunction(() => document.querySelector('[role="dialog"]') === null);
  };

  // The site's first page, of words; then the Studio, screen by screen.
  await page.goto(`${origin}/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await check(page, at('the first page'));
  await page.goto(studio);
  // The one question of a first visit, answered as someone new to sleep recordings would.
  await page.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
  await check(page, at('the first question'));
  await page.locator('[data-first-night="level"] button[data-level="beginner"]').click();
  await page.locator('[data-first-night="sleeper"]').waitFor({ timeout: 30_000 });
  await check(page, at('who sleeps'));
  await page.locator('button[data-sleeper="sam"]').click();
  await page.locator('[data-go-on]').click();
  await page.locator('[data-first-night="band"]').waitFor();
  await check(page, at('the band to put on'));
  // The way back at the head of the step leads to the choosing, with whoever was chosen still chosen.
  await page.getByRole('button', { name: 'Back to choosing who sleeps' }).click();
  await page.locator('[data-first-night="sleeper"] button[data-sleeper="sam"][aria-checked="true"]').waitFor();
  await page.locator('[data-go-on]').click();
  await page.locator('[data-first-night="band"]').waitFor();
  await page.getByRole('button', { name: 'Fit the band' }).click();
  await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await check(page, at('the fitting room'));
  await page.getByRole('slider', { name: 'Slide to say good night' }).focus();
  await page.keyboard.press('End');
  await page.locator('[data-guide]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await check(page, at('the guided night'));
  await page.locator('[data-guide]').getByRole('button', { name: 'Skip the guide' }).click();
  await page.locator('[data-guide]').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Pause' }).click();
  await check(page, at('the night'));
  // A thing that is asked about answers beside itself: the stage by the clock, and a channel's label.
  await page.locator('[data-stage-said]').click();
  await page.locator('[data-answer-to]').waitFor();
  await check(page, at('the night, with a stage asked about'));
  await page.keyboard.press('Escape');
  await page.locator('[data-answer-to]').waitFor({ state: 'detached' });
  await page.locator('[data-trace-labels] button').first().click();
  await page.locator('[data-answer-to]').waitFor();
  await check(page, at('the night, with a channel asked about'));
  await page.keyboard.press('Escape');
  await page.locator('[data-answer-to]').waitFor({ state: 'detached' });
  // What a beginner is shown first has the rest a press away: the rule behind the stage, and the tools that were folded.
  await page.locator('[data-epoch-rule]').getByRole('button', { name: 'Why this stage?' }).click();
  await page.locator('[data-deck-tools] [data-action="tools"]').click();
  await page.locator('[data-deck-tools] [data-action="polarity"]').waitFor();
  await check(page, at('the night, with the rule and every tool'));
  await page.locator('[data-deck-tools] [data-action="tools"]').click();
  await page.locator('[data-epoch-rule]').getByRole('button', { name: 'In plain words' }).click();

  let sheet = await open('Sleeper');
  await check(page, at('the Sleeper sheet'));
  await sheet.getByRole('button', { name: 'More' }).click();
  await check(page, at('the Sleeper sheet, more'));
  await shut();
  sheet = await open('Band');
  await check(page, at('the Band sheet'));
  await sheet.getByRole('radio', { name: 'How it is worn' }).click();
  // The choice slides across: it is looked at once it has come to rest.
  await page.waitForTimeout(600);
  await check(page, at('the Band sheet, how it is worn'));
  await sheet.getByRole('button', { name: 'More' }).click();
  await sheet.getByRole('slider', { name: 'How tight' }).waitFor();
  await check(page, at('the Band sheet, how it is worn, more'));
  await sheet.getByRole('radio', { name: 'Which band' }).click();
  await shut();
  sheet = await open('Night');
  await check(page, at('the Night sheet'));
  await sheet.getByRole('button', { name: 'More' }).click();
  await check(page, at('the Night sheet, more'));
  // A condition, something taken and a room that is not as it comes: every fold opens, with all that it holds.
  await sheet.locator('[data-night="apnea"]').click();
  for (const fold of ['What the sleeper has', 'What was taken', 'The room']) {
    const button = sheet.getByRole('button', { name: new RegExp(`^${fold}`) });
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  }
  await check(page, at('the Night sheet, with a condition and every fold open'));
  await sheet.locator('[data-open-beside]').click();
  const beside = page.getByRole('dialog', { name: 'Side by side' });
  await beside.waitFor();
  await beside.locator('[data-beside-figures][aria-busy="false"]').waitFor({ timeout: 60_000 });
  await check(page, at('two nights side by side'));
  await shut();
  await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
  // The list behind the plus, where the bar has room for the plus.
  const plus = page.getByRole('button', { name: 'Make something happen, here' });
  if (await plus.isVisible()) {
    await plus.click();
    await page.getByRole('menu').waitFor();
    await check(page, at('the list of what can be made to happen'));
    await page.keyboard.press('Escape');
    await page.getByRole('menu').waitFor({ state: 'detached' });
  }
  // Back to an ordinary night, for what follows.
  sheet = await open('Night');
  await sheet.locator('[data-night="ordinary"]').click();
  await shut();
  await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
  // The night as files, from the row of the Night sheet that opens them.
  sheet = await open('Night');
  {
    const more = sheet.getByRole('button', { name: 'More' });
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  }
  await sheet.locator('[data-open-files]').click();
  await page.getByRole('dialog', { name: 'Files' }).waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((moving) => Number.isFinite(moving.effect?.getComputedTiming().endTime))
        .map((moving) => moving.finished.catch(() => undefined))
    )
  );
  await check(page, at('the Files sheet'));
  // The live stream, from the foot of the Files sheet.
  await page.getByRole('dialog', { name: 'Files' }).locator('[data-files-stream]').click();
  await page.getByRole('dialog', { name: 'Live stream' }).waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((moving) => Number.isFinite(moving.effect?.getComputedTiming().endTime))
        .map((moving) => moving.finished.catch(() => undefined))
    )
  );
  await check(page, at('the Live stream sheet'));
  await shut();
  // The groups of neurons: from the dock where it has room for them, and from the Night sheet where it has not.
  if (await page.getByRole('button', { name: 'Neurons', exact: true }).isVisible()) {
    sheet = await open('Neurons');
  } else {
    sheet = await open('Night');
    const more = sheet.getByRole('button', { name: 'More' });
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    await sheet.locator('[data-open-neurons]').click();
    sheet = page.getByRole('dialog', { name: 'Neurons' });
    await sheet.waitFor();
    await page.waitForTimeout(600);
  }
  await check(page, at('the Neurons sheet'));
  // A group turned off: the night is made again, the same night with every group as it is beside it, and every fold open.
  await sheet.locator('[data-neurons-preset="no-orexin"]').click();
  await sheet.locator('[data-neurons-ribbons] [data-ribbon]').nth(1).waitFor({ timeout: 60_000 });
  for (const fold of ['The five groups', 'What each strip stands on']) {
    const button = sheet.getByRole('button', { name: new RegExp(`^${fold}`) });
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  }
  await page.waitForTimeout(600);
  await check(page, at('the Neurons sheet, with a group off and every fold open'));
  await sheet.locator('[data-neurons-preset="as-it-is"]').click();
  await shut();
  await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
  // Dreams: from the dock where it has room, and from the Night sheet where it has not; then woken and asked, and its fold open.
  if (await page.getByRole('button', { name: 'Dreams', exact: true }).isVisible()) {
    sheet = await open('Dreams');
  } else {
    sheet = await open('Night');
    const more = sheet.getByRole('button', { name: 'More' });
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    await sheet.locator('[data-open-dreams]').click();
    sheet = page.getByRole('dialog', { name: 'Dreams' });
    await sheet.waitFor();
    await page.waitForTimeout(600);
  }
  await check(page, at('the Dreams sheet'));
  // Words behind a question mark, shown beside it.
  await sheet.locator('[data-hint="dream-rule"]').click();
  await sheet.locator('[data-hint-words="dream-rule"]').waitFor();
  await check(page, at('the Dreams sheet, with a note shown'));
  await page.keyboard.press('Escape');
  await sheet.locator('[data-hint-words="dream-rule"]').waitFor({ state: 'hidden' });
  await sheet.locator('[data-action="wake-ask"]').click();
  await sheet.locator('[data-dream-reports] li').first().waitFor({ timeout: 60_000 });
  const lucid = sheet.getByRole('button', { name: /^Lucid dreams/ });
  if ((await lucid.getAttribute('aria-expanded')) !== 'true') await lucid.click();
  await page.waitForTimeout(600);
  await check(page, at('the Dreams sheet, woken and asked, with its fold open'));
  await shut();
  await page.locator('[data-deck][aria-busy="false"]').waitFor({ timeout: 60_000 });
  sheet = await open('Settings');
  await check(page, at('Settings'));
  // The question asked before everything kept is forgotten, looked at and stepped back from.
  const more = sheet.getByRole('button', { name: 'More' });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await sheet.getByRole('button', { name: 'Forget it all' }).click();
  const question = page.getByRole('alertdialog', { name: 'Forget it all?' });
  await question.waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((moving) => Number.isFinite(moving.effect?.getComputedTiming().endTime))
        .map((moving) => moving.finished.catch(() => undefined))
    )
  );
  await check(page, at('Settings, asking before it forgets'));
  await page.keyboard.press('Escape');
  await question.waitFor({ state: 'detached' });
  await shut();
  // Learn: the list of lessons, a lesson at one of its steps, and what follows its last step.
  sheet = await open('Learn');
  await check(page, at('the Learn sheet'));
  await sheet.locator('button[data-lesson="settled-sleep"]').click();
  await page.locator('[data-guide][data-lesson="settled-sleep"]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await check(page, at('a lesson, at its first step'));
  for (let steps = 0; steps < 6 && (await page.locator('[data-guide]').getByRole('button', { name: 'Next' }).count()) > 0; steps += 1)
    await page.locator('[data-guide]').getByRole('button', { name: 'Next' }).click();
  await page.locator('[data-guide]').getByRole('button', { name: 'Done' }).click();
  const end = page.getByRole('dialog', { name: 'Settled sleep' });
  await end.waitFor();
  await page.waitForTimeout(350);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((moving) => Number.isFinite(moving.effect?.getComputedTiming().endTime))
        .map((moving) => moving.finished.catch(() => undefined))
    )
  );
  await end.locator('[data-lesson-words] summary').first().click();
  await end.locator('[data-lesson-check] > li').first().getByRole('button').first().click();
  await check(page, at('a lesson, at its end'));
  await end.locator('[data-lesson-finish]').click();
  await page.locator('[data-guide]').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Pause' }).click();

  // Score: the sheet, a stretch being scored with a hint given, and the grade. In a window as narrow as a phone the dock has
  // no room for it: it is a search away.
  const scoreSheet = async () => {
    if (await page.getByRole('button', { name: 'Score', exact: true }).isVisible()) return open('Score');
    await page.keyboard.press('ControlOrMeta+k');
    await page.locator('[data-palette]').waitFor();
    await page.locator('[data-palette] [role="option"][data-action="score"]').click();
    await page.locator('[data-palette]').waitFor({ state: 'detached' });
    const score = page.getByRole('dialog', { name: 'Score' });
    await score.waitFor();
    await page.waitForTimeout(600);
    return score;
  };
  sheet = await scoreSheet();
  await check(page, at('the Score sheet'));
  await sheet.locator('[data-score="start"]').click();
  await page.waitForFunction(() => document.querySelector('[role="dialog"]') === null);
  await page.locator('[data-score-bar]').waitFor();
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await page.locator('[data-score-bar] button[data-action="hint"]').click();
  await check(page, at('a night being scored, with a hint'));
  // An event marked from the bar's own button; the form again, with that mark listed in it. The grade then holds the marks.
  const mark = page.locator('[data-score-bar] button[data-action="mark"]');
  const marking = page.getByRole('dialog', { name: 'Mark an event' });
  await mark.click();
  await marking.waitFor();
  await marking.locator('[data-mark-it]').click();
  await marking.waitFor({ state: 'detached' });
  await mark.click();
  await marking.locator('[data-page-mark]').waitFor();
  await page.waitForTimeout(600);
  await check(page, at('an event being marked, with one on the page'));
  await shut();
  for (const stage of ['N2', 'N2', 'N3']) await page.locator(`[data-score-bar] [data-say="${stage}"]`).click();
  await page.locator('[data-score-bar] button[data-action="grade"]').click();
  const graded = page.getByRole('dialog', { name: 'Graded' });
  await graded.waitFor();
  await page.waitForTimeout(600);
  await check(page, at('a stretch graded'));
  await shut();
  await page.locator('[data-score-bar] button[data-action="stop-scoring"]').click();
  await page.locator('[data-transport]').waitFor();

  // The head looked into: with its note, and with the note closed and a button in its place. The note is left open.
  await page.getByRole('button', { name: 'See inside the head' }).click();
  await page.locator('[data-inside-note]').waitFor();
  await check(page, at('the head looked into'));
  await page.locator('[data-inside-note]').getByRole('button', { name: 'Close this note' }).click();
  await page.getByRole('button', { name: 'About this view' }).waitFor();
  await check(page, at('the head looked into, its note closed'));
  await page.getByRole('button', { name: 'About this view' }).click();
  await page.locator('[data-inside-note]').waitFor();
  await page.getByRole('button', { name: 'See inside the head' }).click();
  await page.locator('[data-inside-note]').waitFor({ state: 'detached' });

  await page.keyboard.press('ControlOrMeta+k');
  await page.locator('[data-palette]').waitFor();
  await check(page, at('the palette'));
  await page.keyboard.press('Escape');
  await page.locator('[data-palette]').waitFor({ state: 'detached' });

  // The Copilot, as it is until it has a key: a conversation that does what the palette does, with a change it proposes
  // waiting for an answer; then set up where it stands. In a window as narrow as a phone it is a search away.
  const copilot = page.getByRole('button', { name: 'Copilot', exact: true });
  const openCopilot = async () => {
    if (await copilot.isVisible()) await copilot.click();
    else {
      await page.keyboard.press('ControlOrMeta+k');
      await page.locator('[data-palette]').waitFor();
      await page.locator('[data-palette] [role="option"][data-action="copilot"]').click();
      await page.locator('[data-palette]').waitFor({ state: 'detached' });
    }
  };
  await openCopilot();
  const panel = page.locator('[data-copilot]');
  const words = panel.getByRole('textbox', { name: 'Say what to do' });
  await words.waitFor({ timeout: 30_000 });
  // A choice takes on its colours by degrees: the panel is looked at once nothing on the page is still on its way.
  const settle = async () => {
    await page.waitForTimeout(350);
    // The kit's lens travels on a spring of its own, which no stylesheet animation shows: it is waited out by the marks it leaves.
    await page.waitForFunction(() => !document.querySelector('[data-glass-moving], [data-glass-traveling]'), null, { timeout: 10_000 });
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((moving) => Number.isFinite(moving.effect?.getComputedTiming().endTime))
          .map((moving) => moving.finished.catch(() => undefined))
      )
    );
  };
  await settle();
  await check(page, at('the Copilot, without a key'));
  await words.fill('Show the face');
  await words.press('Enter');
  await panel.locator('[data-answer]').waitFor();
  await words.fill('another night');
  await words.press('Enter');
  await panel.locator('[data-proposal="waiting"]').waitFor();
  await settle();
  await check(page, at('the Copilot, without a key, a change to decide on'));
  await panel.locator('[data-proposal="waiting"]').getByRole('button', { name: 'Not now' }).click();
  await panel.getByRole('button', { name: 'Set up' }).click();
  await panel.locator('[data-copilot-setup]').waitFor();
  await settle();
  await check(page, at('the Copilot, to be set up'));
  await panel.getByRole('radio', { name: 'This computer' }).click();
  await panel.getByRole('textbox', { name: 'Address' }).waitFor();
  await settle();
  await check(page, at('the Copilot, to be set up with a model on this computer'));
  await panel.getByRole('radio', { name: 'Anthropic' }).click();
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });

  // In a window as narrow as a phone the row of buttons has no room for this one: it is a search away.
  const compare = page.getByRole('button', { name: 'Compare with the sleep laboratory' });
  if (await compare.isVisible()) await compare.click();
  else {
    await page.keyboard.press('ControlOrMeta+k');
    await page.locator('[data-palette]').waitFor();
    await page.locator('[data-palette] [role="option"][data-action="compare"]').click();
    await page.locator('[data-palette]').waitFor({ state: 'detached' });
  }
  await page.locator('[data-trace-deck][data-ready]').waitFor();
  await check(page, at('the night beside the laboratory'));

  // The same night as someone who reads sleep recordings is shown it: the level is a row of Settings.
  sheet = await open('Settings');
  await sheet.getByRole('radio', { name: 'Expert' }).click();
  await sheet.getByRole('radio', { name: 'Expert', checked: true }).waitFor();
  await shut();
  await page.locator('[data-epoch-rule][data-said="rule"]').waitFor();
  await check(page, at('the night, as an expert'));
  sheet = await open('Band');
  await sheet.getByRole('radio', { name: 'How it is worn' }).click();
  await page.waitForTimeout(600);
  await check(page, at('the Band sheet, how it is worn, as an expert'));
  // From there to the fitting room, where the sleeper sits up with the band on; and back to the night.
  await sheet.locator('button[data-action="fitting-room"]').click();
  await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await check(page, at('the fitting room, come back to'));
  // There, good night is a plan the Copilot proposes even without a key: decided on, carried out, and taken back.
  await openCopilot();
  const fitted = page.locator('[data-copilot]');
  await fitted.getByRole('textbox', { name: 'Say what to do' }).fill('start');
  await fitted.getByRole('textbox', { name: 'Say what to do' }).press('Enter');
  await fitted.locator('[data-plan="waiting"]').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(350);
  await check(page, at('the Copilot in the fitting room, a plan to decide on'));
  await fitted.locator('[data-plan="waiting"]').getByRole('button', { name: 'Do it' }).click();
  await fitted.locator('[data-plan="ran"]').waitFor({ timeout: 60_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(350);
  await check(page, at('the Copilot, a plan carried out'));
  await fitted
    .locator('[data-plan="ran"]')
    .getByRole('button', { name: /^Take back/ })
    .click();
  // The checks take the focus as they come back, so the panel is closed with its own button.
  await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
  await fitted.getByRole('button', { name: 'Close the Copilot' }).click();
  await fitted.waitFor({ state: 'detached' });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await page.getByRole('slider', { name: 'Slide to go back to the night' }).focus();
  await page.keyboard.press('End');
  await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });

  // A laboratory rat, chosen on the Sleeper sheet: its day on a bench of its own, each of its sheets, and back to a person.
  sheet = await open('Sleeper');
  await sheet.locator('[data-rat-card]').click();
  await page.locator('[data-rat-bench]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await check(page, at('a rat’s day'));
  // What its things say they are, in a rat's words: its stage, and a channel of its implant.
  for (const [thing, name] of [
    ['[data-stage-said]', 'a rat’s stage, asked'],
    ['[data-trace-labels] button', 'a rat’s channel, asked']
  ]) {
    await page.locator(thing).first().click();
    await page.locator('[data-answer-to]').waitFor();
    await check(page, at(name));
    await page.keyboard.press('Escape');
    await page.locator('[data-answer-to]').waitFor({ state: 'detached' });
  }
  for (const name of ['Sleeper', 'Day', 'Implant', 'Files', 'Settings']) {
    await open(name);
    await check(page, at(`a rat’s ${name} sheet`));
    await shut();
  }
  sheet = await open('Implant');
  await sheet.getByRole('radio', { name: 'A telemetered implant' }).click();
  await page.locator('[data-rat-bench][data-implant="rat-telemetered"]').waitFor();
  await page.waitForTimeout(600);
  await check(page, at('a rat’s Implant sheet, telemetered'));
  await shut();
  sheet = await open('Sleeper');
  await sheet.locator('button[data-sleeper="sam"]').click();
  await page.locator('[data-workbench][data-sleeper="sam"]').waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });

  // A mystery sleeper: met in the Score sheet, asked what they have as their night is graded, and told. Last, since their
  // night is the visitor's from then on.
  sheet = await scoreSheet();
  await sheet.locator('[data-score="meet"]').click();
  await page.waitForFunction(() => document.querySelector('[data-score="their-night"]')?.disabled === false, null, { timeout: 30_000 });
  await page.waitForTimeout(600);
  await check(page, at('a mystery sleeper met'));
  await sheet.locator('[data-score="their-night"]').click();
  await page.waitForFunction(() => document.querySelector('[role="dialog"]') === null);
  await page.locator('[data-score-bar]').waitFor();
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await page.locator('[data-score-bar] button[data-action="grade"]').click();
  const asked = page.getByRole('dialog', { name: 'Graded' });
  await asked.waitFor();
  await asked.locator('[data-condition]').first().click();
  await page.waitForTimeout(600);
  await check(page, at('a mystery, asked what they have'));
  await asked.locator('[data-name]').click();
  await asked.locator('[data-debrief]').waitFor();
  await check(page, at('a mystery, told'));
  await shut();
}

try {
  for (const [width, height] of SIZES) {
    for (const plain of [false, true]) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      if (plain) await page.addInitScript(() => localStorage.setItem('remulator:plain-controls', 'on'));
      await everyScreen(page, `${width} wide, ${plain ? 'plain' : 'glass'}`);
      await context.close();
    }
  }

  // Real or Remulator, a page of its own: a pair, and the pair told and counted.
  for (const [width, height] of SIZES) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(`${origin}/real/`);
    await page.locator('[data-pair="1"][data-ready]').waitFor({ timeout: 60_000 });
    await check(page, `${width} wide, Real or Remulator, a pair`);
    await page.locator('[data-choose="a"]').click();
    await page.locator('[data-told]').waitFor();
    await check(page, `${width} wide, Real or Remulator, the pair told and counted`);
    await context.close();
  }

  // The engine has stopped: the page that says so is a screen too.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    // Someone who has been here before, and has answered the first question.
    await page.addInitScript(() => {
      localStorage.setItem('remulator:visited', 'yes');
      localStorage.setItem('remulator:level', 'beginner');
    });
    await page.route(/\/assets\/worker-[^/]*\.js$/, (route) => route.abort());
    await page.goto(studio);
    await page.locator('[data-error]').waitFor({ timeout: 30_000 });
    await check(page, 'the engine stopped');
    await context.close();
  }
  // A first visit by someone who reads sleep recordings: the same steps, the laboratory's rows beside the band's in
  // the fitting room, and a night that is not guided.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(studio);
    await page.locator('[data-first-night="level"] button[data-level="expert"]').click({ timeout: 30_000 });
    await page.locator('[data-first-night="sleeper"]').waitFor({ timeout: 30_000 });
    await page.locator('[data-go-on]').click();
    await page.getByRole('button', { name: 'Fit the band' }).click();
    await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await check(page, 'an expert’s fitting room');
    await page.getByRole('slider', { name: 'Slide to say good night' }).focus();
    await page.keyboard.press('End');
    await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 30_000 });
    await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
    await check(page, 'an expert’s first screen');
    await context.close();
  }
  console.log(`\n${screens} screens checked.`);

  // ---------------------------------------------------------------- with a keyboard and nothing else

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(studio);
  await page.locator('[data-first-night="level"]').waitFor({ timeout: 30_000 });
  /** Presses Tab until what has the focus answers to `selector` and, if a name is given, is called that. */
  const tabTo = async (selector, name, most = 40) => {
    for (let presses = 1; presses <= most; presses += 1) {
      await page.keyboard.press('Tab');
      const there = await page.evaluate(
        ([wanted, called]) => {
          const element = document.activeElement;
          if (!element?.matches(wanted)) return false;
          return called === null || (element.getAttribute('aria-label') ?? element.textContent ?? '').trim() === called;
        },
        [selector, name ?? null]
      );
      if (there) return presses;
    }
    throw new Error(`Tab never reached ${selector}${name ? ` called ${name}` : ''}`);
  };
  const focusShows = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.activeElement);
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    });

  // The one question of a first visit is reached and answered with the keys.
  await tabTo('button[data-level="beginner"]');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  await page.locator('[data-first-night="sleeper"]').waitFor({ timeout: 30_000 });

  // The six sleepers are one stop for the Tab key: the keys are at the one who is chosen as the step comes. The arrows
  // go from one to the next without choosing them, and Enter chooses.
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('button[data-sleeper="sam"][aria-checked="true"]') ?? false),
    'the keys are at the sleeper who is chosen'
  );
  await page.keyboard.press('ArrowRight');
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('button[data-sleeper][aria-checked="false"]') ?? false),
    'the arrows move through the sleepers, and choose none'
  );
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => document.activeElement?.matches('button[data-sleeper="sam"][aria-checked="true"]') ?? false));
  // The way on is the next stop, and the band's step has the way back one stop before its heading.
  await tabTo('[data-go-on]');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  await page.locator('[data-first-night="band"]').waitFor();
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-first-night="band"] button[data-back]') ?? false));
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  await page.locator('[data-first-night="sleeper"]').waitFor();
  await tabTo('[data-go-on]');
  await page.keyboard.press('Enter');
  await page.locator('[data-first-night="band"]').waitFor();
  await tabTo('[data-first-night="band"] button', 'Fit the band');
  await page.keyboard.press('Enter');
  await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
  await tabTo('[role="slider"][aria-label="Slide to say good night"]');
  await page.keyboard.press('End');
  await page.locator('[data-guide]').waitFor({ timeout: 30_000 });
  // The guide can be stepped through and left.
  await tabTo('[data-guide] button', 'Next');
  await tabTo('[data-guide] button', 'Skip the guide', 4);
  await page.keyboard.press('Enter');
  await page.locator('[data-guide]').waitFor({ state: 'detached' });
  // The night can be paused, moved in and set up.
  await tabTo('[data-action="play"]');
  await page.keyboard.press('Enter');
  await page.locator('button[data-action="play"][aria-label="Play"]').waitFor();
  await tabTo('[data-transport] [role="slider"]');
  const before = Number(await page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow'));
  await page.keyboard.press('Shift+ArrowRight');
  assert.ok(
    Number(await page.locator('[data-transport] [role="slider"]').getAttribute('aria-valuenow')) > before,
    'the arrows move through the night'
  );
  // A thing is asked about with the keys: Enter on the stage beside the clock, and Escape gives the focus back.
  await tabTo('[data-stage-said]');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  await page.locator('[data-answer-to]').waitFor();
  assert.ok(await page.evaluate(() => document.activeElement?.closest('[data-answer-to]') !== null), 'the focus goes into the answer');
  await page.keyboard.press('Escape');
  await page.locator('[data-answer-to]').waitFor({ state: 'detached' });
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('[data-stage-said]') ?? false),
    'the focus goes back to what was asked about'
  );
  await tabTo('[data-dock] button');
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Sleeper' });
  await sheet.waitFor();
  // Focus is kept inside the sheet, and goes back to what opened it.
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), 'Tab stays inside an open sheet');
  }
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-dock] button') ?? false), 'focus returns to the dock');
  // What a beginner is shown first is added to with the keys: the rule behind the stage, and the tools that were folded.
  await tabTo('[data-epoch-rule] button', 'Why this stage?');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  await page.locator('[data-epoch-rule][data-said="rule"]').waitFor();
  assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-epoch-rule] button') ?? false), 'focus stays on the line');
  await tabTo('[data-deck-tools] [data-action="tools"]');
  await page.keyboard.press('Enter');
  await page.locator('[data-deck-tools] [data-action="polarity"]').waitFor();
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('[data-deck-tools] [data-action="tools"]') ?? false),
    'focus stays on the button that unfolded the tools'
  );
  // A lesson is taken with the keys: from the dock's last item, through its steps, and left.
  await tabTo('[data-dock] button[data-action="learn"]');
  await page.keyboard.press('Enter');
  const learn = page.getByRole('dialog', { name: 'Learn' });
  await learn.waitFor();
  await tabTo('button[data-lesson="awake"]');
  await page.keyboard.press('Enter');
  await page.locator('[data-guide][data-lesson="awake"]').waitFor({ timeout: 30_000 });
  await tabTo('[data-guide] button', 'Next');
  await page.keyboard.press('Enter');
  await page.locator('[data-guide="glance"]').waitFor();
  await tabTo('[data-guide] button', 'Leave the lesson', 6);
  await page.keyboard.press('Enter');
  await page.locator('[data-guide]').waitFor({ state: 'detached' });
  // The level itself is changed from the search, and the fitting room is gone back to, with nothing but keys.
  const typed = async (words) => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.locator('[data-palette]').waitFor();
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
    await page.locator('[data-palette]').waitFor({ state: 'detached' });
  };
  await typed('Level: Expert');
  await page.locator('[data-bar] [data-action="compare"]').waitFor();
  await typed('Go to the fitting room');
  await page.locator('[data-first-night="checks"]').waitFor({ timeout: 30_000 });
  await tabTo('[role="slider"][aria-label="Slide to go back to the night"]');
  await page.keyboard.press('End');
  await page.locator('[data-workbench][data-phase="night"]').waitFor({ timeout: 30_000 });
  // A laboratory rat's day, chosen from the Sleeper sheet, followed and set up with the keys; then a person again.
  await tabTo('[data-dock] button[data-action="sleeper"]');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Sleeper' }).waitFor();
  await tabTo('[data-rat-card]');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  const bench = page.locator('[data-rat-bench]');
  await bench.waitFor({ timeout: 30_000 });
  await page.locator('[data-trace-deck][data-ready]').waitFor({ timeout: 30_000 });
  await tabTo('[data-deck] button[data-action="larger"]');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('[data-deck] [data-scale]').textContent(), '100 µV');
  // At its limit the button says it is unavailable, and keeps the focus.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('[data-deck] [data-scale]').textContent(), '50 µV');
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('[data-deck] button[data-action="larger"][aria-disabled="true"]') ?? false),
    'the focus stays on a button at its limit'
  );
  await tabTo('[data-action="play"]');
  await page.keyboard.press('Enter');
  await page.locator('button[data-action="play"][aria-label="Pause"]').waitFor();
  await page.keyboard.press('Enter');
  await page.locator('button[data-action="play"][aria-label="Play"]').waitFor();
  const day = page.locator('[role="slider"][data-day-ribbon]');
  await tabTo('[role="slider"][data-day-ribbon]');
  assert.ok(await focusShows(), 'what has the focus is outlined');
  const at = Number(await day.getAttribute('aria-valuenow'));
  await page.keyboard.press('Shift+ArrowRight');
  assert.ok(Number(await day.getAttribute('aria-valuenow')) > at, 'the arrows move through the day');
  await tabTo('[data-action="next-rem"]');
  await page.keyboard.press('Enter');
  assert.match(await day.getAttribute('aria-valuetext'), /, REM sleep, lights (on|off)$/);
  // The stage, asked about from the keys, just before: its answer takes the focus, and Escape gives it back.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.locator('[data-answer-to="rat-stage:REM"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-answer-to]').waitFor({ state: 'detached' });
  assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-stage-said]') ?? false), 'the focus is back on the stage');
  await tabTo('[data-dock] button[data-action="day"]');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Day' }).waitFor();
  await tabTo('[data-action="another-day"]');
  await page.keyboard.press('Enter');
  await page.locator('[data-rat-bench][data-seed="2"]').waitFor({ timeout: 30_000 });
  // A question mark the Tab key passed keeps its words a moment, and an Escape in that moment puts them away first.
  await page.waitForFunction(() => ![...document.querySelectorAll('[data-hint-words]')].some((words) => words.matches(':popover-open')));
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Day' }).waitFor({ state: 'detached' });
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('[data-dock] button[data-action="day"]') ?? false),
    'focus returns to the dock'
  );
  // The dock's Sleeper is the one before its Day.
  await page.keyboard.press('Shift+Tab');
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('[data-dock] button[data-action="sleeper"]') ?? false),
    'Shift and Tab go back along the dock'
  );
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Sleeper' }).waitFor();
  // While the rat is chosen none of the six is: the Tab key stops at the first, and the arrows go along without choosing.
  await tabTo('[role="radio"][data-sleeper="maya"]');
  await page.keyboard.press('ArrowRight');
  assert.ok(
    await page.evaluate(() => document.activeElement?.matches('[role="radio"][data-sleeper="sam"]') ?? false),
    'the arrows go along'
  );
  assert.ok(await page.getByRole('dialog', { name: 'Sleeper' }).isVisible(), 'and choose no one');
  await page.keyboard.press('Enter');
  await page.locator('[data-workbench][data-sleeper="sam"]').waitFor({ timeout: 30_000 });
  await context.close();
  console.log('With a keyboard and nothing else: a night was reached, moved in and set up, at both levels; and a rat’s day.');

  if (found.length > 0) {
    console.log(`\n${found.length} findings:`);
    for (const one of found) {
      console.log(`\n${one.name}: ${one.id} (${one.impact}): ${one.help}`);
      for (const node of one.nodes.slice(0, 4))
        console.log(`  ${node.target}\n    ${node.html}\n    ${(node.why ?? '').replace(/\n\s*/g, ' ')}`);
    }
    process.exitCode = 1;
  } else {
    console.log('The checker found nothing.');
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
