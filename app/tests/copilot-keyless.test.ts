import { describe, expect, it } from 'vitest';
import { createNight } from '@remulator/engine';
import { ACTIONS, type ActionId } from '../src/actions/actions.ts';
import { HELP, NOT_FOUND, NO_ONE, NO_PLAYER, QUESTIONS, commandFor, type Here } from '../src/copilot/commands.ts';
import { createKeyless } from '../src/copilot/keyless.ts';
import type { Hands } from '../src/copilot/plans.ts';
import type { Entry } from '../src/copilot/session.ts';
import type { Phase, World } from '../src/copilot/tutor.ts';
import { configOf, firstSetup, type Setup } from '../src/session/setup.ts';

/** What the page offers at night: all but the fitting room's steps and a scorer's own. */
const AT_NIGHT = (id: ActionId): boolean => {
  const action = ACTIONS.find((one) => one.id === id)!;
  return action.where !== 'steps' && !('scoring' in action);
};
/** What it offers at the checks of the fitting room: the checks and good night, the camera and the sheets. */
const AT_CHECKS = (id: ActionId): boolean =>
  id.startsWith('ask-') || ['good-night', 'look', 'sleeper', 'band', 'settings', 'copilot'].includes(id);

const night = (over: Partial<Here> = {}): Here => ({
  phase: 'night',
  room: 'bedroom',
  offers: AT_NIGHT,
  player: { playing: false, speed: 30 },
  ...over
});
const checks = (over: Partial<Here> = {}): Here => ({ phase: 'fitting', room: 'studio', offers: AT_CHECKS, player: null, ...over });

describe('a command typed without a key', () => {
  it('moves the camera to the place named, in the room on show', () => {
    expect(commandFor('show the face', night())).toEqual({ kind: 'camera', view: 'face' });
    expect(commandFor('Show the face', checks())).toEqual({ kind: 'camera', view: 'eyes' });
    expect(commandFor('I need to see the sleeper’s face properly', night())).toEqual({ kind: 'camera', view: 'face' });
    expect(commandFor('look at the whole bed', night())).toEqual({ kind: 'camera', view: 'bed' });
    expect(commandFor('over the shoulder', night())).toEqual({ kind: 'camera', view: 'shoulder' });
    // Before anyone is chosen to sleep, no one is on show to be looked at.
    expect(commandFor('show the face', checks({ phase: 'sleeper' }))).toEqual({ kind: 'say', said: NO_ONE });
    // A place named in what is not a look is the thing to do, not the camera.
    expect(commandFor('roll her onto her side', night())).toEqual({ kind: 'propose', id: 'roll' });
    expect(commandFor('close your eyes', checks())).toEqual({ kind: 'act', id: 'ask-eyes-closed' });
  });

  it('plays faster or slower from the speed it plays at, and says so at either end', () => {
    expect(commandFor('faster', night())).toEqual({ kind: 'speed', speed: 120 });
    expect(commandFor('speed up', night())).toEqual({ kind: 'speed', speed: 120 });
    expect(commandFor('slow down', night())).toEqual({ kind: 'speed', speed: 4 });
    expect(commandFor('real time', night())).toEqual({ kind: 'speed', speed: 1 });
    expect(commandFor('faster', night({ player: { playing: true, speed: 600 } }))).toEqual({
      kind: 'say',
      said: 'The night plays as fast as it can already, at 600×.'
    });
    expect(commandFor('slower', night({ player: { playing: true, speed: 1 } }))).toEqual({
      kind: 'say',
      said: 'The night plays as slowly as it can already, in real time.'
    });
    expect(commandFor('faster', checks({ phase: 'band' }))).toEqual({ kind: 'say', said: NO_PLAYER });
    // "Slow waves" are not a speed.
    expect(commandFor('slow waves', night()).kind).not.toBe('speed');
  });

  it('plays or pauses only where it is not doing so already; in the fitting room, start is good night', () => {
    expect(commandFor('start', night())).toEqual({ kind: 'play', on: true });
    expect(commandFor('play the night', night())).toEqual({ kind: 'play', on: true });
    expect(commandFor('start', night({ player: { playing: true, speed: 30 } }))).toEqual({
      kind: 'say',
      said: 'The night is playing already.'
    });
    expect(commandFor('pause', night({ player: { playing: true, speed: 30 } }))).toEqual({ kind: 'play', on: false });
    expect(commandFor('stop', night())).toEqual({ kind: 'say', said: 'The night is paused already.' });
    expect(commandFor('start', checks())).toEqual({ kind: 'propose', id: 'good-night' });
    expect(commandFor('start the night', checks())).toEqual({ kind: 'propose', id: 'good-night' });
  });

  it('finds the rest as the palette does: done at once, proposed where it changes the night, or said where it is done', () => {
    expect(commandFor('next REM', night())).toEqual({ kind: 'act', id: 'next-rem' });
    expect(commandFor('go to the next REM period', night())).toEqual({ kind: 'act', id: 'next-rem' });
    expect(commandFor('another night', night())).toEqual({ kind: 'propose', id: 'another' });
    expect(commandFor('make a sound', night())).toEqual({ kind: 'propose', id: 'sound' });
    expect(commandFor('change the sleeper', night())).toEqual({ kind: 'act', id: 'sleeper' });
    expect(commandFor('open the band sheet', night())).toEqual({ kind: 'act', id: 'band' });
    expect(commandFor('take me to the fitting room', night())).toEqual({ kind: 'act', id: 'fitting-room' });
    expect(commandFor('take a lesson', night())).toEqual({ kind: 'act', id: 'learn' });
    expect(commandFor('next REM', checks())).toEqual({
      kind: 'say',
      said: 'Go to the next REM period is not offered at this moment. By hand: the transport under the traces.'
    });
    // A scorer's own, a lesson and the Copilot itself are said, not done.
    const scoring = night({ offers: (id) => AT_NIGHT(id) || id.startsWith('say-') });
    expect(commandFor('N2', scoring)).toEqual({ kind: 'say', said: 'Scoring is yours to do. By hand: the transport under the traces.' });
    expect(commandFor('take the guided night', night())).toEqual({
      kind: 'say',
      said: 'The guided night is a lesson of its own. By hand: Settings, the last of the buttons at the top.'
    });
    expect(commandFor('blah blah', night())).toEqual({ kind: 'say', said: NOT_FOUND });
    expect(commandFor('help', night())).toEqual({ kind: 'say', said: HELP });
    expect(commandFor('What can I say?', night())).toEqual({ kind: 'say', said: HELP });
  });

  it('answers how a thing is done with where it is done by hand, and leaves other questions to a model', () => {
    expect(commandFor('How do I score?', night())).toEqual({
      kind: 'say',
      said: 'Score the night yourself. By hand: the dock along the foot of the page.'
    });
    expect(commandFor('how can I see her face', night())).toEqual({
      kind: 'say',
      said: 'Move the camera to its next place. By hand: the buttons at the top of the page.'
    });
    expect(commandFor('where is the band sheet', night())).toEqual({
      kind: 'say',
      said: 'Choose the band, and how it is worn. By hand: the dock along the foot of the page.'
    });
    expect(commandFor('What is a spindle?', night())).toEqual({ kind: 'say', said: QUESTIONS });
    expect(commandFor('explain', night())).toEqual({ kind: 'built-in', job: 'explain' });
    expect(commandFor('What is in view?', night())).toEqual({ kind: 'built-in', job: 'explain' });
    expect(commandFor('tell the last dream', night())).toEqual({ kind: 'built-in', job: 'dream' });
    expect(commandFor('what did she dream', night())).toEqual({ kind: 'built-in', job: 'dream' });
    // A dream to go to is the player's.
    expect(commandFor('next dream', night())).toEqual({ kind: 'act', id: 'next-rem' });
  });
});

const first = firstSetup();
const made = createNight(configOf(first));
const WAY: Partial<Record<ActionId, [Phase, Phase]>> = { 'good-night': ['fitting', 'night'], 'fitting-room': ['night', 'fitting'] };

/** A page without a key: a night in the bedroom, or the checks of the fitting room; and what was done to it. */
function keyless(start: Phase = 'night') {
  let setup: Setup = first;
  let phase: Phase = start;
  const did: string[] = [];
  const world: World = {
    night: () => (phase === 'night' ? { view: made, score: made.score } : null),
    setup: () => setup,
    lightsOut: () => first.night.bedtime,
    playhead: () => 3600,
    seek: () => undefined,
    setSpeed: (speed) => void did.push(`speed ${speed}`),
    act: (id) => {
      const way = WAY[id];
      if (way && way[0] !== phase) return false;
      did.push(`act ${id}`);
      if (way) phase = way[1];
      return true;
    },
    offers: (id) => (phase === 'night' ? AT_NIGHT(id) : AT_CHECKS(id)),
    phase: () => phase,
    camera: () => ({ room: phase === 'night' ? 'bedroom' : 'studio', view: phase === 'night' ? 'bed' : 'seated' }),
    frame: (view) => void did.push(`frame ${view}`),
    hidden: () => new Set(),
    mystery: () => false,
    graded: () => null,
    past: () => [],
    signals: () => Promise.reject(new Error('not asked for'))
  };
  const hands: Omit<Hands, 'world' | 'apply'> = {
    snapshot: () => ({ phase }),
    restore: (kept, part) => {
      did.push(`restore ${part}`);
      if (part === 'phase') phase = (kept as { phase: Phase }).phase;
    },
    light: (step) => {
      did.push(`light ${step.title}`);
      return () => undefined;
    },
    settled: () => Promise.resolve(),
    pause: () => Promise.resolve()
  };
  const copilot = createKeyless({
    world,
    hands,
    builtIn: (job) => (job === 'dream' ? 'No one has been woken and asked about a dream.' : 'Awake.'),
    apply: (change) => {
      setup = change.setup;
      did.push(`apply ${change.kind}`);
    },
    player: () => (phase === 'night' ? { playing: false, speed: 30 } : null)
  });
  return { copilot, did, phase: () => phase, setup: () => setup };
}

const last = (entries: readonly Entry[]): Entry => entries.at(-1)!;

describe('the Copilot without a key', () => {
  it('does what is asked at once, and says what was done and where it is done by hand', async () => {
    const { copilot, did } = keyless();
    await copilot.ask('show the face', 'ask');
    await copilot.ask('faster', 'ask');
    await copilot.ask('next REM', 'ask');
    expect(did).toEqual(['frame face', 'speed 120', 'act next-rem']);
    const lines = copilot
      .state()
      .entries.map((entry) => (entry.kind === 'asked' ? `> ${entry.words}` : entry.kind === 'answer' ? entry.text : entry.kind));
    expect(lines).toEqual([
      '> show the face',
      'Done: Look at the face. By hand: the buttons at the top of the page.',
      '> faster',
      'Done: the night plays at 120×. By hand: the transport under the traces.',
      '> next REM',
      'Done: Go to the next REM period. By hand: the transport under the traces.'
    ]);
    // Nothing is sent, and nothing is counted.
    expect(copilot.state().spent).toBe(0);
  });

  it('answers in the simulator’s own words what is in view and the dream last told', async () => {
    const { copilot } = keyless();
    await copilot.ask('Explain what is in view.', 'explain');
    expect(last(copilot.state().entries)).toMatchObject({ kind: 'answer', builtIn: 'Awake.', text: '', story: false });
    await copilot.ask('what did she dream?', 'ask');
    expect(last(copilot.state().entries)).toMatchObject({ builtIn: 'No one has been woken and asked about a dream.' });
  });

  it('proposes another night, which is made only on the visitor’s yes, and nothing more is asked while it waits', async () => {
    const { copilot, did, setup } = keyless();
    await copilot.ask('another night', 'ask');
    const proposal = last(copilot.state().entries);
    expect(proposal).toMatchObject({ kind: 'proposal', state: 'waiting' });
    await copilot.ask('next REM', 'ask');
    expect(copilot.state().entries).toHaveLength(2);
    expect(did).toEqual([]);
    await copilot.decide(proposal.id, true);
    expect(last(copilot.state().entries)).toMatchObject({ kind: 'proposal', state: 'accepted' });
    expect(did).toEqual(['apply go']);
    expect(setup().seed).not.toBe(first.seed);
  });

  it('proposes good night at the checks as a step the visitor decides on, lit as it is done, and taken back', async () => {
    const { copilot, did, phase } = keyless('fitting');
    await copilot.ask('start the night', 'ask');
    const plan = last(copilot.state().entries);
    expect(plan).toMatchObject({ kind: 'plan', state: 'waiting' });
    expect(phase()).toBe('fitting');
    await copilot.decide(plan.id, true);
    expect(did).toEqual(['light Say good night: the night begins, or goes on', 'act good-night']);
    expect(phase()).toBe('night');
    expect(last(copilot.state().entries)).toMatchObject({ kind: 'plan', state: 'ran', steps: [{ state: 'done', undoable: true }] });
    copilot.undo(plan.id, 0);
    expect(phase()).toBe('fitting');
    expect(last(copilot.state().entries)).toMatchObject({ steps: [{ state: 'undone', undoable: false }] });
    expect(copilot.state().busy).toBe(false);
  });

  it('says why where a thing is not offered, and does nothing', async () => {
    const { copilot, did } = keyless('fitting');
    await copilot.ask('next REM', 'ask');
    await copilot.ask('show the face', 'ask');
    expect(did).toEqual(['frame eyes']);
    const said = copilot.state().entries.filter((entry) => entry.kind === 'answer');
    expect(said.map((entry) => entry.kind === 'answer' && entry.text)).toEqual([
      'Go to the next REM period is not offered at this moment. By hand: the transport under the traces.',
      'Done: Look at the eyes. By hand: the buttons at the top of the page.'
    ]);
  });
});
