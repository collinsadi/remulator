import { describe, expect, it } from 'vitest';
import { createNight } from '@remulator/engine';
import type { Place } from '../src/copilot/context.ts';
import { GIVEN_AWAY } from '../src/copilot/errors.ts';
import { modelById } from '../src/copilot/models.ts';
import { createCopilot, type CopilotOptions, type Entry, type Job } from '../src/copilot/session.ts';
import { changeTools } from '../src/copilot/tools/change.ts';
import { readTools } from '../src/copilot/tools/read.ts';
import type { StillHidden, World } from '../src/copilot/tutor.ts';
import { configOf, firstSetup, withEvent, type Setup } from '../src/session/setup.ts';
import { call, end, fail, say, scripted, used, type Step } from './scripted-provider.ts';

const first = firstSetup();
const night = createNight(configOf(first));

function rig(turns: Step[][], change: Partial<CopilotOptions> = {}) {
  let setup: Setup = first;
  let still: StillHidden = { page: null, mystery: false };
  let where: Place = { room: 'bedroom', step: null, view: 'bed', sheet: null, lesson: null, scoring: false };
  const applied: unknown[] = [];
  const world: World = {
    night: () => ({ view: night, score: night.score }),
    setup: () => setup,
    lightsOut: () => first.night.bedtime,
    playhead: () => 3600,
    seek: () => undefined,
    setSpeed: () => undefined,
    act: () => false,
    offers: () => false,
    phase: () => 'night',
    camera: () => ({ room: 'bedroom', view: 'bed' }),
    frame: () => undefined,
    hidden: () => new Set(),
    mystery: () => false,
    graded: () => null,
    past: () => [],
    signals: () => Promise.reject(new Error('not asked for'))
  };
  const provider = scripted(turns);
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
    builtIn: (job: Job) => `The simulator’s own words for ${job}.`,
    stillHidden: () => still,
    apply: (made) => void applied.push(made),
    hands: {
      snapshot: () => null,
      restore: () => undefined,
      light: () => () => undefined,
      settled: () => Promise.resolve(),
      pause: () => Promise.resolve()
    },
    tools: [...readTools(world), ...changeTools(world)],
    ...change
  });
  return {
    copilot,
    provider,
    applied,
    setSetup: (next: Setup) => void (setup = next),
    hide: (next: StillHidden) => void (still = next),
    go: (next: Place) => void (where = next)
  };
}
const answers = (entries: readonly Entry[]) =>
  entries.filter((entry): entry is Extract<Entry, { kind: 'answer' }> => entry.kind === 'answer');

describe('the Copilot for a visit', () => {
  it('answers a question with what passed its checks, and keeps what was sent and what it cost', async () => {
    const { copilot, provider } = rig([
      [say('The night is long. '), say('It has a lot of light sleep.'), used({ input: 2000, output: 100 }), end()]
    ]);
    await copilot.ask('How did the night go?', 'ask');
    const [answer] = answers(copilot.state().entries);
    expect(answer).toMatchObject({ state: 'done', text: 'The night is long. It has a lot of light sleep.', story: false, tokens: 2100 });
    expect(answer!.usd).toBeGreaterThan(0);
    expect(copilot.state().spent).toBeCloseTo(answer!.usd!, 10);
    expect(answer!.sent).toMatchObject({ provider: 'Anthropic', model: 'claude-sonnet-5-5' });
    expect(answer!.sent!.messages[0]).toMatchObject({ role: 'user' });
    expect(provider.requests[0]!.messages[0]).toMatchObject({ role: 'user' });
    expect(copilot.state().busy).toBe(false);
  });

  it('tells the model where the visitor is in the app with what they say, as it is when they say it', async () => {
    const { copilot, provider, go } = rig([
      [say('Open the Night sheet from the dock.'), end()],
      [say('The plus at the end of the transport.'), end()]
    ]);
    await copilot.ask('How do I set up the night?', 'ask');
    go({ room: 'bedroom', step: null, view: 'face', sheet: 'Night', lesson: null, scoring: false });
    await copilot.ask('And how do I make a sound?', 'ask');
    const said = provider.requests.map((request) => request.messages.filter((message) => message.role === 'user').at(-1));
    expect(said[0]).toMatchObject({
      text: expect.stringContaining('<in_view>\nwhere the visitor is: in the bedroom, the camera looking at the whole bed, no sheet open\n')
    });
    expect(said[1]).toMatchObject({
      text: expect.stringContaining(
        '<in_view>\nwhere the visitor is: in the bedroom, the camera looking at the face, the Night sheet open\n'
      )
    });
  });

  it('gives the same state until something changes, as a screen that reads it as a store needs', async () => {
    const { copilot } = rig([[say('The night is long.'), end()]]);
    const before = copilot.state();
    expect(copilot.state()).toBe(before);
    let told = 0;
    copilot.subscribe(() => void (told += 1));
    await copilot.ask('How did the night go?', 'ask');
    const after = copilot.state();
    expect(told).toBeGreaterThan(0);
    expect(after).not.toBe(before);
    expect(copilot.state()).toBe(after);
    expect(answers(after.entries)[0]).toMatchObject({ state: 'done', text: 'The night is long.' });
  });

  it('sends small jobs to the quick model, and a dream is checked as a story', async () => {
    const { copilot, provider } = rig([[say('I was walking by the sea, and the light was strange.'), end()]]);
    await copilot.ask('Tell the dream.', 'dream');
    expect(provider.requests[0]!.model).toBe('claude-haiku-5-5');
    expect(answers(copilot.state().entries)[0]).toMatchObject({ state: 'done', story: true });
  });

  it('sets aside an answer with a number it was not given, and shows the simulator’s own words', async () => {
    const { copilot } = rig([[say('The sleeper woke 4321 times. '), say('That is a lot.'), end()]]);
    await copilot.ask('How often did they wake?', 'explain');
    expect(answers(copilot.state().entries)[0]).toMatchObject({
      state: 'set-aside',
      note: 'Set aside for a number it was not given.',
      more: expect.stringMatching(/^Every number in an answer must come from what the simulator sent/),
      builtIn: 'The simulator’s own words for explain.',
      text: ''
    });
  });

  it('sets aside a dream told with a clock time in it', async () => {
    const { copilot } = rig([[say('I dreamt it was 03:00 and I was late.'), end()]]);
    await copilot.ask('Tell the dream.', 'dream');
    expect(answers(copilot.state().entries)[0]).toMatchObject({
      state: 'set-aside',
      note: 'Set aside for reading as a measurement.',
      builtIn: 'The simulator’s own words for dream.'
    });
  });

  it('sets aside an answer that names what the visitor has yet to find', async () => {
    const { copilot, hide } = rig([[say('Look at the front of the head. '), say('This page is N2.'), end()]]);
    hide({ page: { marks: [] }, mystery: false });
    await copilot.ask('What stage is this?', 'explain');
    const [answer] = answers(copilot.state().entries);
    expect(answer).toMatchObject({ state: 'set-aside', builtIn: 'The simulator’s own words for explain.' });
    expect(answer).toMatchObject({ note: GIVEN_AWAY.line, more: GIVEN_AWAY.more });
    expect(answer!.text).toBe('Look at the front of the head.');
  });

  it('shows a proposal, and on the visitor’s yes makes the change and goes on', async () => {
    const { copilot, applied } = rig([
      [call('c1', 'propose_changes', { changes: [{ path: 'sleeper.age', value: '70' }] }), end('tool_calls')],
      [say('The sleeper is older now.'), end()]
    ]);
    await copilot.ask('Make them older.', 'ask');
    const proposal = copilot.state().entries.find((entry) => entry.kind === 'proposal')!;
    expect(proposal).toMatchObject({ state: 'waiting', change: { changed: [{ label: 'Age', after: '70' }] } });
    // Nothing more is asked while a proposal waits.
    await copilot.ask('And another thing?', 'ask');
    expect(copilot.state().entries.filter((entry) => entry.kind === 'asked')).toHaveLength(1);
    await copilot.decide(proposal.id, true);
    expect(applied).toEqual([{ kind: 'go', setup: expect.objectContaining({ profile: expect.objectContaining({ age: 70 }) }) }]);
    expect(copilot.state().entries.find((entry) => entry.kind === 'proposal')).toMatchObject({ state: 'accepted' });
    expect(answers(copilot.state().entries).at(-1)).toMatchObject({ state: 'done', text: 'The sleeper is older now.' });
  });

  it('makes no change where the night was changed by hand while the proposal waited', async () => {
    const { copilot, applied, setSetup, provider } = rig([
      [call('c1', 'propose_changes', { changes: [{ path: 'sleeper.age', value: '70' }] }), end('tool_calls')],
      [say('Nothing was changed.'), end()]
    ]);
    await copilot.ask('Make them older.', 'ask');
    const proposal = copilot.state().entries.find((entry) => entry.kind === 'proposal')!;
    setSetup(withEvent(first, { kind: 'sound', at: 100, loudnessDb: 65 }));
    await copilot.decide(proposal.id, true);
    expect(applied).toEqual([]);
    expect(copilot.state().entries.find((entry) => entry.kind === 'proposal')).toMatchObject({ state: 'stale' });
    const answered = provider.requests.at(-1)!.messages.at(-1)!;
    expect(JSON.stringify(answered)).toMatch(/changed the settings by hand/);
  });

  it('stops an answer on its way, and keeps what was shown', async () => {
    let release!: () => void;
    const until = new Promise<void>((resolve) => (release = resolve));
    const { copilot } = rig([[say('The first part. '), { type: 'pause', until }, say('The rest.'), end()]]);
    const asked = copilot.ask('Go on.', 'ask');
    await new Promise((resolve) => setTimeout(resolve, 20));
    copilot.stop();
    release();
    await asked;
    expect(answers(copilot.state().entries)[0]).toMatchObject({ state: 'stopped', text: 'The first part. ' });
  });

  it('says in plain words why a provider failed, and shows the simulator’s own words', async () => {
    const { copilot } = rig([[fail('bad_key')]]);
    await copilot.ask('Hello?', 'ask');
    const [answer] = answers(copilot.state().entries);
    expect(answer).toMatchObject({ state: 'failed', builtIn: 'The simulator’s own words for ask.' });
    expect(answer!.note).toMatch(/key/i);
  });

  it('sends nothing once the visit has reached its cap', async () => {
    const { copilot, provider } = rig([[say('Something.'), end()]], { cap: 0.25 });
    copilot.setCap(0.000001);
    await copilot.ask('Hello?', 'ask');
    expect(provider.requests).toHaveLength(0);
    expect(answers(copilot.state().entries)[0]).toMatchObject({ state: 'ended', builtIn: 'The simulator’s own words for ask.' });
  });
});
