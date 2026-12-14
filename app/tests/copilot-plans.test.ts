import { describe, expect, it } from 'vitest';
import { createNight } from '@remulator/engine';
import type { Place } from '../src/copilot/context.ts';
import { modelById } from '../src/copilot/models.ts';
import { STOPPED, isPlan, ranText, runPlan, selectorOf, undoKey, undoOf, undoStep, type Hands, type Plan } from '../src/copilot/plans.ts';
import { createCopilot, type Entry } from '../src/copilot/session.ts';
import { planTool } from '../src/copilot/tools/plan.ts';
import type { Phase, World } from '../src/copilot/tutor.ts';
import { configOf, firstSetup, type Setup } from '../src/session/setup.ts';
import { clockText } from '../src/traces/layout.ts';
import { call, end, say, scripted } from './scripted-provider.ts';

const first = firstSetup();
const night = createNight(configOf(first));

/** Where each step of the way to a night leads, as the page takes it. */
const WAY: Record<string, [Phase, Phase]> = {
  'go-on': ['sleeper', 'band'],
  fit: ['band', 'fitting'],
  'good-night': ['fitting', 'night'],
  'fitting-room': ['night', 'fitting']
};

/** A page as a plan sees it: a night in the bedroom, or a step of the way to it in the fitting room; and what was done to it. */
function page(options: { scoring?: boolean; refuse?: string; phase?: Phase } = {}) {
  let setup: Setup = first;
  let phase: Phase = options.phase ?? 'night';
  const room = () => (phase === 'night' ? 'bedroom' : 'studio');
  const did: string[] = [];
  const world: World = {
    night: () => (phase === 'night' ? { view: night, score: night.score } : null),
    setup: () => setup,
    lightsOut: () => first.night.bedtime,
    playhead: () => 3600,
    seek: (seconds) => void did.push(`seek ${seconds}`),
    setSpeed: () => undefined,
    act: (id) => {
      if (id === options.refuse) return false;
      const way = WAY[id];
      if (way && way[0] !== phase) return false;
      did.push(`act ${id}`);
      if (way) phase = way[1];
      return true;
    },
    offers: (id) => !WAY[id] || WAY[id][0] === phase,
    phase: () => phase,
    camera: () => ({ room: room(), view: phase === 'night' ? 'bed' : 'seated' }),
    frame: (view) => void did.push(`frame ${view}`),
    hidden: () => (options.scoring ? new Set([0]) : new Set()),
    mystery: () => false,
    graded: () => null,
    past: () => [],
    signals: () => Promise.reject(new Error('not asked for'))
  };
  const hands: Hands = {
    world,
    apply: (next) => {
      setup = next;
      did.push('apply');
    },
    snapshot: () => ({ setup, phase }),
    restore: (_kept, part) => void did.push(`restore ${part}`),
    light: (step) => {
      did.push(`light ${step.title}`);
      return () => did.push('out');
    },
    settled: () => Promise.resolve(),
    pause: () => Promise.resolve()
  };
  return { world, hands, did, setup: () => setup, phase: () => phase };
}

const step = (one: Partial<{ do: string; action: string; place: string; t_s: number; changes: unknown[] }>) => ({
  do: 'action',
  action: 'none',
  place: 'none',
  t_s: 0,
  changes: [],
  ...one
});

async function planned(world: World, steps: unknown[]): Promise<Plan> {
  const made = await planTool(world).run({ steps });
  if (made.kind !== 'proposal' || !isPlan(made.change)) throw new Error(JSON.stringify(made));
  return made.change;
}

describe('a plan the Copilot proposes', () => {
  it('names each step in the app’s own words, in order', async () => {
    const { world } = page();
    const plan = await planned(world, [
      step({ do: 'change', changes: [{ path: 'sleeper.age', value: '70' }] }),
      step({ action: 'next-rem' }),
      step({ do: 'camera', place: 'face' }),
      step({ do: 'go', t_s: 5400 })
    ]);
    expect(plan.steps.map((one) => one.title)).toEqual([
      'Age becomes 70',
      'Go to the next REM period',
      'Look at the face',
      `Go to ${clockText(first.night.bedtime, 5400)}`
    ]);
  });

  it('checks each step against the page as the steps before it leave it', async () => {
    const { world } = page();
    // Once the fitting room is gone to, its places are the camera's, and there is no night to move through.
    const there = await planned(world, [step({ action: 'fitting-room' }), step({ do: 'camera', place: 'eyes' })]);
    expect(there.steps.map((one) => one.title)).toEqual(['Go to the fitting room', 'Look at the eyes']);
    const face = await planTool(world).run({ steps: [step({ action: 'fitting-room' }), step({ do: 'camera', place: 'face' })] });
    expect(face).toMatchObject({
      kind: 'invalid',
      reason: expect.stringMatching(/^Step 2: face is a place in the bedroom, and the fitting room/)
    });
    const go = await planTool(world).run({ steps: [step({ action: 'fitting-room' }), step({ do: 'go', t_s: 60 })] });
    expect(go).toMatchObject({ kind: 'invalid', reason: expect.stringMatching(/^Step 2: no night is on show/) });
    // Two changes: the second is checked against the setup the first leaves.
    const two = await planned(world, [
      step({ do: 'change', changes: [{ path: 'sleeper.age', value: '70' }] }),
      step({ do: 'change', changes: [{ path: 'sleeper.age', value: '71' }] })
    ]);
    expect(two.steps.map((one) => one.title)).toEqual(['Age becomes 70', 'Age becomes 71']);
  });

  it('refuses what a plan may not hold, and what is out of range', async () => {
    const { world } = page();
    const refused = async (steps: unknown[]) => planTool(world).run({ steps });
    expect(await refused([step({ action: 'play' })])).toMatchObject({
      kind: 'invalid',
      reason: expect.stringMatching(/from 2 to 8 steps/)
    });
    expect(await refused(Array.from({ length: 9 }, () => step({ action: 'play' })))).toMatchObject({ kind: 'invalid' });
    // The visitor's own scoring, a lesson and the Copilot itself are not a plan's.
    for (const action of ['say-w', 'guide', 'copilot'])
      expect(await refused([step({ action: 'play' }), step({ action })])).toMatchObject({
        kind: 'invalid',
        reason: expect.stringMatching(/^Step 2: action must be/)
      });
    expect(await refused([step({ action: 'play' }), step({ do: 'go', t_s: 1e9 })])).toMatchObject({
      kind: 'invalid',
      reason: expect.stringMatching(/^Step 2: t_s must be from 0 to/)
    });
    expect(
      await refused([step({ action: 'play' }), step({ do: 'change', changes: [{ path: 'sleeper.age', value: '300' }] })])
    ).toMatchObject({
      kind: 'invalid',
      reason: expect.stringMatching(/^Step 2: /)
    });
    const scoring = page({ scoring: true });
    expect(await planTool(scoring.world).run({ steps: [step({ action: 'play' }), step({ action: 'another' })] })).toMatchObject({
      kind: 'invalid',
      reason: expect.stringMatching(/while the visitor scores it/)
    });
  });
});

describe('a plan on the way to a night', () => {
  it('follows the visitor through the fitting room’s steps, each from where the one before leaves them', async () => {
    const { world } = page({ phase: 'sleeper' });
    const plan = await planned(world, [
      step({ do: 'change', changes: [{ path: 'sleeper', value: 'kai' }] }),
      step({ action: 'go-on' }),
      step({ action: 'fit' }),
      step({ action: 'ask-eyes-closed' }),
      step({ do: 'camera', place: 'eyes' }),
      step({ action: 'good-night' }),
      step({ do: 'go', t_s: 3600 }),
      step({ do: 'camera', place: 'face' })
    ]);
    expect(plan.steps.map((one) => one.title)).toEqual([
      'Sleeper becomes Kai',
      'Go on with the sleeper chosen, to put a band on',
      'Fit the band',
      'Ask the sleeper to close their eyes',
      'Look at the eyes',
      'Say good night: the night begins, or goes on',
      `Go to ${clockText(first.night.bedtime, 3600)}`,
      'Look at the face'
    ]);
  });

  it('refuses a step for another moment of the way', async () => {
    const refused = async (phase: Phase, steps: unknown[]) => planTool(page({ phase }).world).run({ steps });
    expect(await refused('sleeper', [step({ action: 'fit' }), step({ action: 'good-night' })])).toMatchObject({
      kind: 'invalid',
      reason:
        'Step 1: Fit the band is for when the visitor is putting a band on the sleeper; they will be choosing who sleeps when this step comes.'
    });
    expect(await refused('band', [step({ action: 'ask-blink' }), step({ action: 'fit' })])).toMatchObject({
      kind: 'invalid',
      reason: 'Step 1: the sleeper is asked that at the checks; the visitor will be putting a band on the sleeper.'
    });
    expect(await refused('sleeper', [step({ do: 'camera', place: 'eyes' }), step({ action: 'go-on' })])).toMatchObject({
      kind: 'invalid',
      reason: expect.stringMatching(/^Step 1: no one is on show to be looked at/)
    });
    expect(await refused('fitting', [step({ action: 'next-rem' }), step({ action: 'good-night' })])).toMatchObject({ kind: 'proposal' });
    expect(await refused('fitting', [step({ action: 'another' }), step({ action: 'good-night' })])).toMatchObject({
      kind: 'invalid',
      reason: 'Step 1: no night is on show when this step comes.'
    });
  });

  it('takes the steps with the page’s own actions, and takes each back by the step it left', async () => {
    const { world, hands, did, phase } = page({ phase: 'band' });
    const plan = await planned(world, [step({ action: 'fit' }), step({ action: 'good-night' })]);
    const ran = await runPlan(plan, hands, () => undefined);
    expect(ran.stopped).toBeNull();
    expect(phase()).toBe('night');
    expect(did.filter((line) => line.startsWith('act'))).toEqual(['act fit', 'act good-night']);
    expect(plan.steps.map(undoOf)).toEqual([{ put: 'phase' }, { put: 'phase' }]);
    did.length = 0;
    expect(undoStep(plan.steps[1]!, ran.done[1]!.before, hands)).toBeUndefined();
    expect(did).toEqual(['restore phase']);
  });
});

describe('a plan carried out', () => {
  it('does each step with the page’s hands, its control lit while it is done', async () => {
    const { world, hands, did, setup } = page();
    const plan = await planned(world, [
      step({ do: 'change', changes: [{ path: 'sleeper.age', value: '70' }] }),
      step({ action: 'next-rem' }),
      step({ do: 'camera', place: 'face' })
    ]);
    const states: string[] = [];
    const ran = await runPlan(plan, hands, (index, state) => states.push(`${index} ${state}`));
    expect(ran).toMatchObject({ done: [{ index: 0 }, { index: 1 }, { index: 2 }], stopped: null });
    expect(did).toEqual([
      'light Age becomes 70',
      'apply',
      'out',
      'light Go to the next REM period',
      'act next-rem',
      'out',
      'light Look at the face',
      'frame face',
      'out'
    ]);
    expect(states).toEqual(['0 doing', '0 done', '1 doing', '1 done', '2 doing', '2 done']);
    expect(setup().profile.age).toBe(70);
    expect(ranText(plan, ran)).toBe(
      'The visitor accepted the plan, and every step was done: 1. Age becomes 70; 2. Go to the next REM period; 3. Look at the face.'
    );
  });

  it('stops at the first step that cannot be done, and says why', async () => {
    const { world, hands, did } = page({ refuse: 'next-rem' });
    const plan = await planned(world, [step({ action: 'play' }), step({ action: 'next-rem' }), step({ do: 'camera', place: 'face' })]);
    const ran = await runPlan(plan, hands, () => undefined);
    expect(ran).toMatchObject({ done: [{ index: 0 }], stopped: { index: 1, why: 'It is not offered at this moment.' } });
    expect(did).not.toContain('frame face');
    expect(ranText(plan, ran)).toBe(
      'The visitor accepted the plan. Done: 1. Play or pause the night. Step 2, Go to the next REM period, could not be done: It is not offered at this moment. Nothing after it was done.'
    );
  });

  it('stops between steps when the visitor stops it', async () => {
    const { world, hands } = page();
    const plan = await planned(world, [step({ action: 'play' }), step({ action: 'marks' })]);
    const stop = new AbortController();
    const ran = await runPlan(plan, hands, (index, state) => index === 0 && state === 'done' && stop.abort(), stop.signal);
    expect(ran).toMatchObject({ done: [{ index: 0 }], stopped: { index: 1, why: STOPPED } });
  });

  it('takes a step back by the part of the page it changed, or by doing it again', async () => {
    const { world, hands, did } = page();
    const plan = await planned(world, [
      step({ do: 'change', changes: [{ path: 'sleeper.age', value: '70' }] }),
      step({ action: 'marks' }),
      step({ action: 'larger' }),
      step({ action: 'night' }),
      step({ action: 'link' })
    ]);
    expect(plan.steps.map(undoOf)).toEqual([{ put: 'setup' }, { again: 'marks' }, { again: 'smaller' }, { put: 'sheet' }, null]);
    expect(plan.steps.map(undoKey)).toEqual(['setup', 'marks', 'size', 'sheet', null]);
    did.length = 0;
    expect(undoStep(plan.steps[0]!, { kept: true }, hands)).toBeUndefined();
    expect(undoStep(plan.steps[2]!, null, hands)).toBeUndefined();
    expect(undoStep(plan.steps[4]!, null, hands)).toBe('There is nothing to take back.');
    expect(did).toEqual(['restore setup', 'act smaller']);
  });

  it('lights the control a visitor would use for each step', async () => {
    const { world } = page();
    const plan = await planned(world, [
      step({ action: 'next-rem' }),
      step({ do: 'camera', place: 'face' }),
      step({ do: 'go', t_s: 60 }),
      step({ do: 'change', changes: [{ path: 'protocol.wake_every_min', value: '20' }] }),
      step({ do: 'change', changes: [{ path: 'band.height_mm', value: '5' }] }),
      step({ do: 'change', changes: [{ path: 'sleeper', value: 'kai' }] })
    ]);
    expect(plan.steps.map(selectorOf)).toEqual([
      '[data-action="next-rem"]',
      '[data-action="look"]',
      '[role="slider"][aria-label="Place in the night"]',
      '[data-action="dreams"]',
      '[data-action="band"]',
      '[data-action="sleeper"], [data-first-night="sleeper"] [data-sleeper="kai"]'
    ]);
  });
});

describe('a plan in the conversation', () => {
  function rig() {
    const { world, hands, did, setup } = page();
    const where: Place = { room: 'bedroom', step: null, view: 'bed', sheet: null, lesson: null, scoring: false };
    const steps = [step({ do: 'change', changes: [{ path: 'sleeper.age', value: '70' }] }), step({ action: 'marks' })];
    const provider = scripted([
      [call('p1', 'propose_plan', { steps }), end('tool_calls')],
      [say('Both are done.'), end()],
      [say('Noted.'), end()]
    ]);
    const { apply, snapshot, restore, light, settled, pause } = hands;
    const copilot = createCopilot({
      world,
      provider,
      providerName: 'Anthropic',
      main: { name: 'claude-sonnet-5-5', model: modelById('claude-sonnet-5-5') },
      quick: { name: 'claude-haiku-5-5', model: modelById('claude-haiku-5-5') },
      cap: 1,
      level: () => 'beginner',
      selection: () => null,
      device: () => first.deviceId,
      place: () => where,
      builtIn: () => 'The simulator’s own words.',
      stillHidden: () => ({ page: null, mystery: false }),
      apply: (made) => apply(made.setup),
      hands: { snapshot, restore, light, settled, pause },
      tools: [planTool(world)]
    });
    return { copilot, provider, did, setup };
  }
  const planOf = (entries: readonly Entry[]) => entries.find((entry): entry is Extract<Entry, { kind: 'plan' }> => entry.kind === 'plan')!;

  it('waits for the visitor, carries it out on their yes, and tells the model what was done', async () => {
    const { copilot, provider, setup } = rig();
    await copilot.ask('Make her seventy and mark what happens.', 'ask');
    expect(planOf(copilot.state().entries)).toMatchObject({ state: 'waiting', steps: [{ state: 'to do' }, { state: 'to do' }] });
    await copilot.decide(planOf(copilot.state().entries).id, true);
    expect(planOf(copilot.state().entries)).toMatchObject({
      state: 'ran',
      steps: [
        { state: 'done', undoable: true },
        { state: 'done', undoable: true }
      ]
    });
    expect(setup().profile.age).toBe(70);
    expect(JSON.stringify(provider.requests.at(-1)!.messages.at(-1))).toMatch(
      /every step was done: 1\. Age becomes 70; 2\. Mark what happened/
    );
  });

  it('takes a step back on the visitor’s press, and tells the model with the next question', async () => {
    const { copilot, provider, did } = rig();
    await copilot.ask('Make her seventy and mark what happens.', 'ask');
    const { id } = planOf(copilot.state().entries);
    await copilot.decide(id, true);
    did.length = 0;
    copilot.undo(id, 0);
    expect(did).toEqual(['restore setup']);
    expect(planOf(copilot.state().entries).steps).toMatchObject([
      { state: 'undone', undoable: false },
      { state: 'done', undoable: true }
    ]);
    // Taken back once, it cannot be taken back again.
    copilot.undo(id, 0);
    expect(did).toEqual(['restore setup']);
    await copilot.ask('What now?', 'ask');
    expect(JSON.stringify(provider.requests.at(-1)!.messages.at(-1))).toMatch(
      /taken back by the visitor since the last answer: Age becomes 70/
    );
  });

  it('does nothing on the visitor’s no', async () => {
    const { copilot, did } = rig();
    await copilot.ask('Make her seventy and mark what happens.', 'ask');
    await copilot.decide(planOf(copilot.state().entries).id, false);
    expect(planOf(copilot.state().entries)).toMatchObject({ state: 'declined' });
    expect(did).toEqual([]);
  });
});
