import { beforeAll, describe, expect, it } from 'vitest';
import { castMember, createNight, deviceById, sizeFor, type EngineNight, type EventKind } from '@remulator/engine';
import type { ToolHandler, ToolOutcome } from '../src/copilot/loop.ts';
import { deviceFacts } from '../src/copilot/tools/device.ts';
import { readTools } from '../src/copilot/tools/read.ts';
import { SEARCHABLE } from '../src/copilot/tools/shape.ts';
import { windowTool } from '../src/copilot/tools/window.ts';
import { BANDS, bandsOf, compareTool } from '../src/copilot/tools/compare.ts';
import { gradingTool } from '../src/copilot/tools/grading.ts';
import { grade, type Grade } from '../src/score/grade.ts';
import type { PastGrade } from '../src/score/kept.ts';
import type { World } from '../src/copilot/tutor.ts';
import { configOf, firstSetup, withCondition, withDevice, withSubstance, withWakeEvery, type Setup } from '../src/session/setup.ts';

let night: EngineNight;
let setup: Setup;
let at = 0;
let speed = 1;
let hidden = new Set<number>();
let mystery = false;
let graded: Grade | null = null;
let past: PastGrade[] = [];
// Why the app holds the playhead where it is, while it does.
let held: string | null = null;
const world: World = {
  night: () => ({ view: night, score: night.score }),
  setup: () => setup,
  lightsOut: () => '23:00',
  playhead: () => at,
  seek: (seconds) => held ?? void (at = seconds),
  setSpeed: (value) => held ?? void (speed = value),
  act: () => false,
  offers: () => false,
  phase: () => 'night',
  camera: () => ({ room: 'bedroom', view: 'bed' }),
  frame: () => undefined,
  hidden: () => hidden,
  mystery: () => mystery,
  graded: () => graded,
  past: () => past,
  signals: (lens, range) => Promise.resolve(night.signals(lens, range))
};

beforeAll(() => {
  setup = withSubstance(withCondition(firstSetup(), 'obstructive-apnea', 2 / 3), 'caffeine', 2, '21:00');
  night = createNight(configOf(setup));
});

const tool = (name: string): ToolHandler => readTools(world).find((one) => one.spec.name === name)!;
async function run(name: string, input: unknown): Promise<ToolOutcome> {
  return tool(name).run(input);
}
async function read(name: string, input: unknown): Promise<Record<string, unknown>> {
  const outcome = await run(name, input);
  if (outcome.kind !== 'result') throw new Error(`${name} refused: ${JSON.stringify(outcome)}`);
  return JSON.parse(outcome.content) as Record<string, unknown>;
}
const search = (change: Record<string, unknown> = {}) => ({
  kinds: ['spindle'],
  stage: 'any',
  from_s: 0,
  to_s: night.duration,
  relation: 'none',
  other_kind: 'none',
  within_s: 0,
  limit: 5,
  ...change
});
const all = (kind: EventKind) => night.events({ from: 0, to: night.duration }, [kind]);

/** Every key anywhere in a schema. */
function keysOf(schema: unknown): string[] {
  if (Array.isArray(schema)) return schema.flatMap(keysOf);
  if (schema && typeof schema === 'object') return Object.entries(schema).flatMap(([key, value]) => [key, ...keysOf(value)]);
  return [];
}

describe('the tools’ shapes', () => {
  it('fit what a provider holds a model to: closed objects, every field required, no numeric limits, no unions', () => {
    const tools = readTools(world);
    expect(tools.map((one) => one.spec.name)).toEqual(['get_overview', 'find_events', 'jump_to', 'set_speed', 'dream_report_facts']);
    for (const one of tools) {
      const input = one.spec.input as {
        type: string;
        properties: Record<string, unknown>;
        required: string[];
        additionalProperties: boolean;
      };
      expect(input.type).toBe('object');
      expect(input.additionalProperties).toBe(false);
      expect([...input.required].sort()).toEqual(Object.keys(input.properties).sort());
      for (const banned of [
        'minimum',
        'maximum',
        'exclusiveMinimum',
        'exclusiveMaximum',
        'multipleOf',
        'minLength',
        'maxLength',
        'anyOf',
        'oneOf',
        'allOf',
        'not'
      ])
        expect(keysOf(input), `${one.spec.name} ${banned}`).not.toContain(banned);
      expect(one.spec.description.length).toBeGreaterThan(20);
    }
  });

  it('leave breaths and heartbeats out of what may be named', () => {
    expect(SEARCHABLE).not.toContain('breath');
    expect(SEARCHABLE).not.toContain('heartbeat');
    expect(SEARCHABLE).toContain('spindle');
  });
});

describe('the night in numbers', () => {
  it('gives the stages in minutes, the report’s figures, a count of each kind of event, and what the sleeper has and took', async () => {
    const overview = await read('get_overview', {});
    expect(overview).toMatchObject({ sleeper: castMember(setup.sleeperId).name, lights_out: '23:00', length_s: night.duration });
    const stages = overview.stage_min as { stage: string; min: number; share_pct: number }[];
    expect(stages.reduce((sum, one) => sum + one.min, 0)).toBe(((overview.epochs as number) * 30) / 60);
    expect((overview.figures as { name: string }[]).map((figure) => figure.name)).toContain('Asleep');
    const kinds = (overview.events as { kinds: { kind: string; count: number }[] }).kinds;
    expect(kinds.find((one) => one.kind === 'spindle')!.count).toBe(all('spindle').length);
    expect(overview.conditions).toEqual([{ name: 'Obstructive sleep apnea', severity: 'moderate' }]);
    expect(overview.taken).toEqual([{ name: 'Coffee', amount: '2 cups', at: '21:00' }]);
  });

  it('gives no stage, no figure made from them, and no count of events on a page still to be scored', async () => {
    const stages = night.timeline().stages;
    hidden = new Set(stages.map((_, epoch) => epoch).filter((epoch) => epoch % 2 === 0));
    const overview = await read('get_overview', {});
    expect(overview.stages).toMatch(/hidden/);
    expect(overview).not.toHaveProperty('stage_min');
    expect(overview).not.toHaveProperty('figures');
    const spindles = all('spindle').filter((event) => !hidden.has(Math.floor(event.start / 30))).length;
    const kinds = (overview.events as { kinds: { kind: string; count: number }[] }).kinds;
    expect(kinds.find((one) => one.kind === 'spindle')?.count ?? 0).toBe(spindles);
    hidden = new Set();
  });

  it('leaves a mystery sleeper’s condition, what they took, and every event of their night unsaid', async () => {
    // A mystery's pages are all hidden until it is named.
    mystery = true;
    hidden = new Set(night.timeline().stages.map((_, epoch) => epoch));
    const overview = await read('get_overview', {});
    const text = JSON.stringify(overview);
    for (const said of ['Obstructive', 'Coffee', 'moderate', '"kind":"apnea"', '"kind":"hypopnea"', '"kind":"arousal"'])
      expect(text).not.toContain(said);
    expect(overview.events).toEqual({ count: 0, kinds: [] });
    expect(all('apnea').length).toBeGreaterThan(0);
    mystery = false;
    hidden = new Set();
  });

  it('says what a device records, what it cannot tell, and how it is worn', () => {
    const band = withDevice(firstSetup(), 'forehead-4');
    const facts = deviceFacts(deviceById('forehead-4'), band.fit, sizeFor(band.profile.headCircumferenceCm));
    expect(facts.cannot_tell).toEqual(expect.arrayContaining([expect.stringMatching(/^a dream/), expect.stringMatching(/^apneas/)]));
    expect(facts.fit).toMatchObject({ worn: 'well' });
    const lab = deviceFacts(deviceById('psg'), firstSetup().fit, 'M');
    expect(lab.cannot_tell).toEqual([]);
    expect(lab.fit).toMatch(/glued/);
    expect(lab.also_records).toContain('the muscles of the chin');
    const frontal = withDevice(firstSetup(), 'frontal-2');
    expect(deviceFacts(deviceById('frontal-2'), frontal.fit, sizeFor(frontal.profile.headCircumferenceCm)).brain_channels).toEqual([
      'F7-Fpz',
      'F8-Fpz'
    ]);
  });
});

describe('a search of the events', () => {
  it('finds events of a kind in a stage, counts all of them, and lists as many as asked', async () => {
    const stages = night.timeline().stages;
    const n2 = all('spindle').filter((event) => stages[Math.floor(event.start / 30)] === 'N2');
    const found = await read('find_events', search({ stage: 'N2' }));
    expect(found.count).toBe(n2.length);
    expect(found.listed).toBe(5);
    const listed = found.events as { id: number; kind: string; at: string; at_s: number; stage: string }[];
    expect(listed.every((one) => one.kind === 'spindle' && one.stage === 'N2')).toBe(true);
    expect(listed[0]!.id).toBe(n2[0]!.id);
    expect(listed[0]!.at).toMatch(/^\d\d:\d\d:\d\d$/);
    expect(listed[0]!.at_s).toBeCloseTo(n2[0]!.start, 1);
  });

  it('finds events by how they stand to events of another kind', async () => {
    const kcomplexes = all('k-complex');
    const after = all('spindle').filter((spindle) =>
      kcomplexes.some((k) => spindle.start >= k.start + k.duration && spindle.start - (k.start + k.duration) <= 5)
    );
    const found = await read('find_events', search({ relation: 'after', other_kind: 'k-complex', within_s: 5, limit: 50 }));
    expect(found.count).toBe(after.length);
  });

  const refusals: [string, Record<string, unknown>, RegExp][] = [
    ['no kinds', { kinds: [] }, /kinds/],
    ['a kind it does not search', { kinds: ['breath'] }, /kinds/],
    ['a time before the night', { from_s: -5 }, /from_s must be from 0/],
    ['a time after it', { to_s: 1e9 }, /to_s must be from 0/],
    ['a stretch that ends before it begins', { from_s: 600, to_s: 300 }, /more than from_s/],
    ['a relation without another kind', { relation: 'after' }, /other_kind/],
    ['too far apart', { within_s: 601 }, /within_s/],
    ['too many to list', { limit: 51 }, /limit/],
    ['a stage that is not one', { stage: 'N4' }, /stage/]
  ];
  for (const [what, change, reason] of refusals)
    it(`refuses ${what}, and says why`, async () => {
      const outcome = await run('find_events', search(change));
      expect(outcome.kind).toBe('invalid');
      expect(outcome.kind === 'invalid' && outcome.reason).toMatch(reason);
    });

  it('finds nothing on a page still to be scored', async () => {
    const page = Math.floor(all('spindle')[0]!.start / 30);
    hidden = new Set([page]);
    const found = await read('find_events', search({ from_s: page * 30, to_s: page * 30 + 30, limit: 50 }));
    expect(found.count).toBe(0);
    hidden = new Set();
  });
});

describe('moving about the night', () => {
  it('jumps to a moment, and says where it is', async () => {
    const answer = await read('jump_to', { t_s: 3600 });
    expect(at).toBe(3600);
    expect(answer).toMatchObject({ at: '00:00:00', at_s: 3600, epoch: 121 });
    expect(['W', 'N1', 'N2', 'N3', 'R']).toContain(answer.stage);
    hidden = new Set([120]);
    expect((await read('jump_to', { t_s: 3600 })).stage).toBe('hidden');
    hidden = new Set();
    expect((await run('jump_to', { t_s: night.duration + 1 })).kind).toBe('invalid');
  });

  it('sets a speed the player offers, and no other', async () => {
    await read('set_speed', { speed: 30 });
    expect(speed).toBe(30);
    expect((await run('set_speed', { speed: 7 })).kind).toBe('invalid');
  });

  it('leaves the playhead and the speed as they are where the app holds them, and says why', async () => {
    held = 'While a stretch is scored by hand, its pages are turned by hand.';
    const [before, going] = [at, speed];
    expect(await run('jump_to', { t_s: 60 })).toEqual({ kind: 'invalid', reason: held });
    expect(await run('set_speed', { speed: 120 })).toEqual({ kind: 'invalid', reason: held });
    expect([at, speed]).toEqual([before, going]);
    held = null;
  });
});

describe('a dream told', () => {
  it('gives what the engine decided of a time the sleeper was woken, and refuses one that did not happen', async () => {
    expect((await run('dream_report_facts', { awakening: 1 })).kind).toBe('invalid');
    const woken = createNight(configOf(withWakeEvery(firstSetup(), 90)));
    const reports = woken.reports();
    expect(reports.length).toBeGreaterThan(2);
    const asked = readTools({ ...world, night: () => ({ view: woken, score: woken.score }) }).find(
      (one) => one.spec.name === 'dream_report_facts'
    )!;
    const outcome = await asked.run({ awakening: 2 });
    expect(outcome.kind).toBe('result');
    const facts = JSON.parse(outcome.kind === 'result' ? outcome.content : '{}') as Record<string, unknown>;
    expect(facts).toMatchObject({ count: reports.length, awakening: 2, woken_from: reports[1]!.stage, experience: reports[1]!.experience });
    expect(facts.at).toMatch(/^\d\d:\d\d:\d\d$/);
    expect(['faint', 'clear', 'vivid', null]).toContain(facts.vivid);
    expect((await asked.run({ awakening: reports.length + 1 })).kind).toBe('invalid');
  });
});

describe('a stretch of the night', () => {
  const window = (input: unknown) => windowTool(world).run(input);
  async function look(input: unknown): Promise<Record<string, unknown>> {
    const outcome = await window(input);
    if (outcome.kind !== 'result') throw new Error(JSON.stringify(outcome));
    return JSON.parse(outcome.content) as Record<string, unknown>;
  }

  it('gives five minutes in detail: each page, the events, the sleeper, and each electrode for both devices', async () => {
    const from = 3600;
    const stretch = await look({ from_s: from, to_s: from + 300, lens: 'both' });
    const pages = stretch.pages as { page: number; at: string; stage: string }[];
    expect(pages.map((one) => one.page)).toEqual([121, 122, 123, 124, 125, 126, 127, 128, 129, 130]);
    expect(pages[0]).toEqual({ page: 121, at: '00:00:00', stage: night.timeline().stages[120] });
    const events = night.events({ from, to: from + 300 }, [...SEARCHABLE]).filter((event) => event.start >= from);
    expect((stretch.events as { count: number }).count).toBe(events.length);
    expect(stretch.sleeper).toMatchObject({ lying: night.body(from + 150).position });
    const devices = stretch.devices as { name: string; channels: { label: string; contact: string }[] }[];
    expect(devices.map((one) => one.name)).toContain('Sleep laboratory');
    expect(
      devices.every(
        (one) => one.channels.length > 0 && one.channels.every((channel) => ['good', 'fair', 'poor', 'off'].includes(channel.contact))
      )
    ).toBe(true);
    expect(JSON.stringify(stretch).length).toBeLessThan(5200);
  });

  it('gives a long stretch a page at a time, in short, and says how to see it in detail', async () => {
    const stretch = await look({ from_s: 0, to_s: 3600, lens: 'fitted' });
    expect(stretch.pages).toBe(120);
    expect((stretch.stages as string).split(',')).toEqual(night.timeline().stages.slice(0, 120));
    expect((stretch.events_per_page as string).split(',')).toHaveLength(120);
    expect(stretch.detail).toMatch(/300 seconds/);
    expect(JSON.stringify(stretch).length).toBeLessThan(5200);
  });

  it('shows a page still to be scored as hidden, with nothing of what happened on it', async () => {
    hidden = new Set([120, 121, 122, 123, 124, 125, 126, 127, 128, 129]);
    const stretch = await look({ from_s: 3600, to_s: 3900, lens: 'fitted' });
    expect((stretch.pages as { stage: string }[]).every((one) => one.stage === 'hidden')).toBe(true);
    expect(stretch.events).toMatchObject({ count: 0 });
    expect(stretch.sleeper).toBe('hidden');
    const long = await look({ from_s: 3000, to_s: 4200, lens: 'fitted' });
    expect(
      (long.stages as string)
        .split(',')
        .slice(20, 30)
        .every((one) => one === 'hidden')
    ).toBe(true);
    expect(
      (long.events_per_page as string)
        .split(',')
        .slice(20, 30)
        .every((one) => one === '-')
    ).toBe(true);
    hidden = new Set();
  });

  it('refuses a stretch too long, out of the night, or a device it does not know', async () => {
    expect(await window({ from_s: 0, to_s: 7201, lens: 'fitted' })).toMatchObject({ kind: 'invalid' });
    expect(await window({ from_s: -1, to_s: 100, lens: 'fitted' })).toMatchObject({ kind: 'invalid' });
    expect(await window({ from_s: 0, to_s: 100, lens: 'band' })).toMatchObject({ kind: 'invalid' });
  });
});

describe('two devices compared', () => {
  const sine = (hz: number, amplitude: number, rate = 256, seconds = 30): Float32Array =>
    Float32Array.from({ length: rate * seconds }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate));

  it('measures a signal’s size and how its power is shared among the bands', () => {
    const alpha = bandsOf(sine(10, 50), 256);
    expect(alpha.rms).toBeCloseTo(50 / Math.SQRT2, 0);
    expect(alpha.shares[BANDS.findIndex((band) => band.name === 'alpha')]).toBeGreaterThan(0.95);
    expect(bandsOf(sine(2, 80, 200), 200).shares[0]).toBeGreaterThan(0.95);
    expect(bandsOf(sine(13.5, 20), 256).shares[BANDS.findIndex((band) => band.name === 'sigma')]).toBeGreaterThan(0.9);
    const mixed = bandsOf(
      Float32Array.from(sine(6, 30), (value, i) => value + sine(20, 30)[i]!),
      256
    );
    expect(mixed.shares[1]).toBeCloseTo(0.5, 1);
    expect(mixed.shares[4]).toBeCloseTo(0.5, 1);
  });

  it('gives each device’s channels, their mean, and the difference, for the same stretch', async () => {
    const outcome = await compareTool(world).run({ lens_a: 'psg', lens_b: 'forehead-4', from_s: 3600, to_s: 3660 });
    expect(outcome.kind).toBe('result');
    const compared = JSON.parse(outcome.kind === 'result' ? outcome.content : '{}') as Record<string, Record<string, unknown>>;
    expect(compared.a).toMatchObject({ name: 'Sleep laboratory', channels: 8 });
    expect(compared.b).toMatchObject({ name: 'Forehead band, 4 channels', channels: 4 });
    for (const side of [compared.a!, compared.b!]) {
      const mean = side.mean as Record<string, number>;
      const sum = BANDS.reduce((total, band) => total + mean[`${band.name}_pct`]!, 0);
      expect(Math.abs(sum - 100)).toBeLessThanOrEqual(3);
      expect(mean.rms_uv).toBeGreaterThan(0);
    }
    const a = compared.a!.mean as Record<string, number>;
    const b = compared.b!.mean as Record<string, number>;
    expect(compared.a_less_b).toMatchObject({ rms_uv: a.rms_uv! - b.rms_uv!, alpha_pct: a.alpha_pct! - b.alpha_pct! });
    expect(JSON.stringify(compared).length).toBeLessThan(5200);
  });

  it('refuses one device twice, too long a stretch, and a page still to be scored', async () => {
    const compare = compareTool(world);
    expect(await compare.run({ lens_a: 'psg', lens_b: 'psg', from_s: 0, to_s: 60 })).toMatchObject({ kind: 'invalid' });
    expect(await compare.run({ lens_a: 'psg', lens_b: 'frontal-2', from_s: 0, to_s: 301 })).toMatchObject({ kind: 'invalid' });
    expect(await compare.run({ lens_a: 'psg', lens_b: 'cap-64', from_s: 0, to_s: 60 })).toMatchObject({ kind: 'invalid' });
    hidden = new Set([121]);
    const refused = await compare.run({ lens_a: 'psg', lens_b: 'frontal-2', from_s: 3600, to_s: 3660 });
    expect(refused.kind === 'invalid' && refused.reason).toMatch(/yet to score/);
    hidden = new Set();
  });
});

describe('a grade explained', () => {
  it('has nothing to say before anything is graded', async () => {
    expect(await gradingTool(world).run({})).toMatchObject({ kind: 'invalid' });
  });

  it('gives Score’s own grade as the graded sheet writes it, with each page scored otherwise and its rule', async () => {
    const { stages, rules } = night.timeline();
    const said = new Map(stages.slice(120, 140).map((stage, k) => [120 + k, k < 4 ? (stage === 'W' ? 'N1' : 'W') : stage] as const));
    graded = grade(stages, rules, said);
    past = [{ at: 0, night: 'Sam', pages: 20, agreement: graded.agreement, kappa: graded.kappa }];
    const outcome = await gradingTool(world).run({});
    const summary = JSON.parse(outcome.kind === 'result' ? outcome.content : '{}') as Record<string, unknown>;
    expect(summary).toMatchObject({ pages: 20, agree: '80 %', kappa: graded.kappa.toFixed(2) });
    const otherwise = summary.otherwise as { count: number; pages: { page: number; engine: string; said: string; rule: string }[] };
    expect(otherwise.count).toBe(4);
    expect(otherwise.pages[0]).toMatchObject({ page: 121, engine: stages[120] });
    expect(otherwise.pages[0]!.rule).not.toMatch(/^(W|N1|N2|N3|R): /);
    expect(summary.before).toMatchObject({ count: 1 });
    graded = null;
    past = [];
  });
});
