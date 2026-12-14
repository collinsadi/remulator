import { describe, expect, it } from 'vitest';
import { createNight } from '@remulator/engine';
import { PATHS, SETTINGS, applied, settingAt } from '../src/copilot/changes.ts';
import type { ToolHandler, ToolOutcome } from '../src/copilot/loop.ts';
import { accepted, sameNight, type Change } from '../src/copilot/proposals.ts';
import { changeTools, MOST_CHANGES } from '../src/copilot/tools/change.ts';
import type { World } from '../src/copilot/tutor.ts';
import { RANGES } from '../src/session/settings.ts';
import { configOf, firstSetup, withDevice, withEvent, type Setup } from '../src/session/setup.ts';

const first = firstSetup();
const night = createNight(configOf(first));
let setup: Setup = first;
let hidden = new Set<number>();
const world: World = {
  night: () => ({ view: night, score: night.score }),
  setup: () => setup,
  lightsOut: () => first.night.bedtime,
  playhead: () => 0,
  seek: () => undefined,
  setSpeed: () => undefined,
  act: () => false,
  offers: () => false,
  phase: () => 'night',
  camera: () => ({ room: 'bedroom', view: 'bed' }),
  frame: () => undefined,
  hidden: () => hidden,
  mystery: () => false,
  graded: () => null,
  past: () => [],
  signals: () => Promise.reject(new Error('not asked for'))
};
const tool = (name: string): ToolHandler => changeTools(world).find((one) => one.spec.name === name)!;
async function propose(name: string, input: unknown): Promise<Change> {
  const outcome: ToolOutcome = await tool(name).run(input);
  if (outcome.kind !== 'proposal') throw new Error(JSON.stringify(outcome));
  return outcome.change as Change;
}
async function refused(name: string, input: unknown): Promise<string> {
  const outcome = await tool(name).run(input);
  if (outcome.kind !== 'invalid') throw new Error(`not refused: ${JSON.stringify(outcome)}`);
  return outcome.reason;
}

describe('the settings a proposal may change', () => {
  it('each reads the night’s value, and is refused that same value back, so no proposal shows a change that is none', () => {
    expect(new Set(PATHS).size).toBe(PATHS.length);
    for (const setting of SETTINGS) {
      if (setting.path.startsWith('band.') && setting.path !== 'band.device' && first.deviceId === 'psg') continue;
      const result = applied(first, [{ path: setting.path, value: setting.read(first) }]);
      // The time of something not taken cannot be set at all, the same time or another.
      const untaken = /^taken\.[a-z-]+\.at$/.test(setting.path) && !first.substances.some((one) => setting.path === `taken.${one.id}.at`);
      expect(result, setting.path).toBe(
        untaken
          ? `${setting.path.slice(0, -3)}.at needs ${setting.path.slice(0, -3)} above 0 first.`
          : `${setting.path} is ${setting.read(first)} already.`
      );
    }
  });

  it('keeps each number to its sheet’s range and steps', () => {
    const age = settingAt('sleeper.age')!;
    expect(age.may).toBe(`from ${RANGES.age.from} to ${RANGES.age.to} years, a whole number`);
    expect(age.write(first, '17')).toMatch(/sleeper.age must be a number from 18 to 85/);
    expect(age.write(first, '86')).toMatch(/must be/);
    expect(age.write(first, '40.5')).toMatch(/must be/);
    expect(age.write(first, 'forty')).toMatch(/must be/);
    expect((age.write(first, '85') as Setup).profile.age).toBe(85);
    const head = settingAt('sleeper.head_cm')!;
    expect(typeof head.write(first, '56.5')).toBe('object');
    expect(head.write(first, '56.3')).toMatch(/steps of 0.5/);
    const noise = settingAt('night.noise_db')!;
    expect(noise.write(first, '42')).toMatch(/steps of 5/);
    expect((noise.write(first, '50') as Setup).night.room.noiseDb).toBe(50);
  });

  it('keeps a choice to its choices, a time to a clock, and yes or no to yes or no', () => {
    expect(settingAt('sleeper.sex')!.write(first, 'other')).toMatch(/one of female, male/);
    expect(settingAt('condition.insomnia')!.write(first, 'very')).toMatch(/one of none, mild, moderate, severe/);
    expect(settingAt('night.lights_out')!.write(first, '25:00')).toMatch(/HH:MM/);
    expect((settingAt('night.lights_out')!.write(first, '22:30') as Setup).night.bedtime).toBe('22:30');
    expect(settingAt('protocol.mask')!.write(first, 'true')).toMatch(/yes or no/);
  });

  it('applies changes in order, and says what each changed', () => {
    const made = applied(first, [
      { path: 'condition.insomnia', value: 'severe' },
      { path: 'taken.caffeine', value: '2' },
      { path: 'taken.caffeine.at', value: '22:00' },
      { path: 'night.warmth_c', value: '26' }
    ]);
    if (typeof made === 'string') throw new Error(made);
    expect(made.setup.conditions).toEqual([{ id: 'insomnia', severity: 1 }]);
    expect(made.setup.substances).toEqual([{ id: 'caffeine', dose: 2, takenAt: '22:00' }]);
    expect(made.changed.map((one) => [one.label, one.before, one.after])).toEqual([
      ['Insomnia', 'None', 'Severe'],
      ['Coffee', '0', '2'],
      ['Coffee: taken at', '21:00', '22:00'],
      ['Warmth', String(first.night.room.temperatureC), '26']
    ]);
  });

  it('refuses a time for what was not taken, a fit for glued cups, and a setting that is not one', () => {
    expect(applied(first, [{ path: 'taken.caffeine.at', value: '22:00' }])).toMatch(/needs taken.caffeine above 0/);
    const lab = withDevice(first, 'psg');
    expect(applied(lab, [{ path: 'band.tension', value: '0.5' }])).toMatch(/glued on/);
    expect(applied(withDevice(first, 'forehead-4'), [{ path: 'band.tension', value: '0.35' }])).toMatchObject({
      changed: [{ after: '0.35' }]
    });
    expect(applied(first, [{ path: 'sleeper.mood', value: 'calm' }])).toMatch(/not a setting/);
  });
});

describe('a change to the night, proposed', () => {
  it('names every setting and its limits in words in the tool’s description', () => {
    const shape = JSON.stringify(tool('propose_changes').spec.input);
    expect(shape).toContain('sleeper.age (Age): from 18 to 85 years, a whole number');
    expect(shape).toContain('band.tension (How tight): from 0 to 1 from loose to tight, in steps of 0.05');
    for (const banned of ['minimum', 'maximum', 'minItems', 'maxItems', 'anyOf']) expect(shape).not.toContain(`"${banned}"`);
  });

  it('becomes a proposal with each setting before and after, made from the night as it is', async () => {
    setup = first;
    const change = await propose('propose_changes', { changes: [{ path: 'sleeper.age', value: '70' }] });
    expect(change).toMatchObject({ tool: 'propose_changes', branch: null, changed: [{ path: 'sleeper.age', label: 'Age', after: '70' }] });
    expect(change.from).toBe(first);
    expect(change.to.profile.age).toBe(70);
  });

  it('is refused while the visitor scores, with too many changes, or with a value out of range', async () => {
    hidden = new Set([3]);
    expect(await refused('propose_changes', { changes: [{ path: 'sleeper.age', value: '70' }] })).toMatch(/scores/);
    hidden = new Set();
    const many = Array.from({ length: MOST_CHANGES + 1 }, () => ({ path: 'sleeper.age', value: '70' }));
    expect(await refused('propose_changes', { changes: many })).toMatch(/at most|to 12/);
    expect(await refused('propose_changes', { changes: [] })).toMatch(/from 1/);
    expect(await refused('propose_changes', { changes: [{ path: 'night.light_lux', value: '45' }] })).toMatch(/from 0 to 40 lux/);
  });

  it('drops an event the transport offers at its moment, and refuses a mask taken off that is not on', async () => {
    const change = await propose('add_event', { kind: 'sound', t_s: 3600 });
    expect(change.events).toEqual([{ kind: 'sound', name: 'A sound in the room', at: '00:00:00', at_s: 3600 }]);
    expect(change.to.events).toHaveLength(first.events.length + 1);
    expect(await refused('add_event', { kind: 'cpap-off', t_s: 3600 })).toMatch(/off already/);
    expect(await refused('add_event', { kind: 'question', t_s: 3600 })).toMatch(/kind must be/);
    expect(await refused('add_event', { kind: 'sound', t_s: night.duration + 1 })).toMatch(/t_s must be/);
  });

  it('makes a what-if night beside the night on show, named by the app from what it changes', async () => {
    const change = await propose('branch_night', {
      changes: [{ path: 'protocol.mask', value: 'yes' }],
      events: [{ kind: 'sound', t_s: 600 }]
    });
    expect(change).toMatchObject({
      tool: 'branch_night',
      branch: 'What if: A mask at night: yes, A sound in the room',
      changed: [{ before: 'no', after: 'yes' }]
    });
    expect(change.to.mask).toBe(true);
    expect(change.to.events.at(-1)).toMatchObject({ kind: 'sound', at: 600 });
    expect(JSON.stringify(tool('branch_night').spec.input)).not.toContain('label');
    expect(await refused('branch_night', { changes: [], events: [] })).toMatch(/at least one/);
  });
});

describe('a proposal decided', () => {
  it('goes to the night proposed, or puts a what-if beside it, or does nothing where the night was changed by hand', async () => {
    setup = first;
    const change = await propose('propose_changes', { changes: [{ path: 'night.sleep_owed_h', value: '12' }] });
    expect(accepted(change, first)).toEqual({ kind: 'go', setup: change.to });
    const moved = withEvent(first, { kind: 'sound', at: 100, loudnessDb: 65 });
    expect(sameNight(first, moved)).toBe(false);
    expect(accepted(change, moved)).toEqual({ kind: 'stale' });
    const what = await propose('branch_night', { changes: [{ path: 'night.sleep_owed_h', value: '24' }], events: [] });
    expect(accepted(what, { ...first })).toEqual({ kind: 'beside', name: 'What if: Sleep owed: 24', setup: what.to });
  });
});
