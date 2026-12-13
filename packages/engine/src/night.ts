// A night: the one thing the rest of the project asks questions of. It is made from a
// configuration, holds the score, and answers with the timeline, the events, the body at a
// moment, and the signals any device would record over any stretch.

import { bodyAt } from './body.ts';
import { brainAt, CORTEX_PATCHES } from './brain.ts';
import { deviceById } from './devices.ts';
import { createContact, electrodePlaces, type Contact } from './lens/contact.ts';
import { fitKey } from './lens/fit.ts';
import { createLens, type Lens as DeviceLens } from './lens/lens.ts';
import { createSensorLens, type SensorLens } from './sensors/lens.ts';
import { ANSWERED, reportOf } from './score/dreams.ts';
import { ACT, APNEA, HEARD, inOrder, WAKE } from './score/drivers.ts';
import { EPOCH, REASONS, STAGE_NAMES } from './score/labels.ts';
import { buildScore, type Score } from './score/score.ts';
import { overlapping, type EventTable } from './score/table.ts';
import { createHead } from './head/sphere.ts';
import type { EventWeights } from './synth/cortex-events.ts';
import { eventWeights } from './synth/patches.ts';
import { createSources, type Sources } from './synth/sources.ts';
import type {
  Answer,
  EventKind,
  Experience,
  Lens,
  Night,
  NightConfig,
  SignalBlock,
  SleepEvent,
  TimeRange,
  Timeline,
  UserEvent
} from './types.ts';

/** A night, with what the engine's own tools need beside the public questions. */
export interface EngineNight extends Night {
  readonly score: Score;
  /** The sources of the night. Made when first asked for. */
  readonly sources: Sources;
  /** The lens of a device for this night, kept once made. */
  lensFor(lens: Lens): DeviceLens;
  /** What the device's other sensors record on this night, as it is worn: null for a device that has none. Kept once made. */
  sensorsFor(lens: Lens): SensorLens | null;
  branch(event: UserEvent): EngineNight;
}

/** The kinds of event a night holds, in the order their ids are numbered. */
export const EVENT_KINDS: readonly EventKind[] = [
  'slow-oscillation',
  'k-complex',
  'spindle',
  'vertex-wave',
  'sawtooth-wave',
  'eye-movement',
  'blink',
  'arousal',
  'awakening',
  'breath',
  'heartbeat',
  'movement',
  'position-change',
  'cue',
  'limb-movement',
  'teeth-grinding',
  'sleep-talking',
  'apnea',
  'hypopnea',
  'partial-arousal'
];
/** What each act of the body is called among the events. */
const ACT_KINDS: Readonly<Record<number, EventKind>> = {
  [ACT.kick]: 'limb-movement',
  [ACT.grind]: 'teeth-grinding',
  [ACT.talk]: 'sleep-talking'
};
const ID_SPAN = 16777216;
/** What a moment of sleep holds, by the number the score keeps for it. */
const EXPERIENCES: readonly Experience[] = ['none', 'unrecalled', 'recalled'];
/** What came of a question, by the number the score keeps for it. */
const OUTCOMES: readonly Answer['outcome'][] = ['correct', 'incorrect', 'unclear', 'none'];

interface Reader {
  table: EventTable;
  /** The kind of row `i`, or null if the row is not an event of the ground truth. */
  kind(i: number): EventKind | null;
  /** The columns that go into an event's values. */
  values: readonly string[];
  /** Any value of row `i` that is not a column of its table. */
  more?(i: number): Readonly<Record<string, number>>;
  /** Tells apart two tables that give the same kind. */
  family: number;
}

function readers(score: Score): Reader[] {
  const run = score.drivers;
  const column = (table: EventTable, name: string): Float64Array => (table.columns as Record<string, Float64Array>)[name]!;
  return [
    {
      table: score.slowWaves,
      kind: (i) => (column(score.slowWaves, 'isolated')[i] ? 'k-complex' : 'slow-oscillation'),
      values: ['amplitude', 'travel', 'evoked'],
      family: 0
    },
    { table: score.spindles, kind: () => 'spindle', values: ['frequency', 'amplitude', 'fast'], family: 1 },
    { table: score.vertexWaves, kind: () => 'vertex-wave', values: ['amplitude'], family: 2 },
    { table: score.sawtooth, kind: () => 'sawtooth-wave', values: ['frequency', 'amplitude'], family: 3 },
    {
      table: score.eyes,
      kind: (i) => (column(score.eyes, 'kind')[i] === 2 ? 'blink' : 'eye-movement'),
      values: ['dx', 'dy', 'kind'],
      family: 4
    },
    // Whether the scoring rules count it: one too short, or too soon after wake, is not marked by a scorer.
    {
      table: run.arousals,
      kind: (i) => (column(run.arousals, 'awakening')[i] ? null : 'arousal'),
      values: ['cause'],
      more: (i) => ({ scored: score.labels.arousalScored[i]! }),
      family: 5
    },
    // The first bout of wake is the time it takes to fall asleep, which is no awakening.
    { table: run.wakeBouts, kind: (i) => (i === 0 ? null : 'awakening'), values: ['full'], family: 6 },
    { table: score.breaths, kind: () => 'breath', values: ['depth'], family: 7 },
    { table: score.heartbeats, kind: () => 'heartbeat', values: ['rr'], family: 8 },
    {
      table: run.moves,
      kind: (i) => (column(run.moves, 'from')[i] === column(run.moves, 'to')[i] ? 'movement' : 'position-change'),
      values: ['from', 'to'],
      family: 9
    },
    { table: run.sounds, kind: () => 'cue', values: ['at', 'loudness', 'outcome'], family: 10 },
    { table: run.acts, kind: (i) => ACT_KINDS[column(run.acts, 'kind')[i]!] ?? null, values: ['strength', 'side', 'aroused'], family: 11 },
    // Breathing that stopped or grew shallow, where a scorer would count it: see the score's own account of it.
    {
      table: score.breathing,
      kind(i) {
        if (!column(score.breathing, 'counts')[i]) return null;
        const which = column(score.breathing, 'kind')[i];
        return which === APNEA.hypopnea || which === APNEA.centralHypopnea ? 'hypopnea' : 'apnea';
      },
      values: ['kind', 'flow', 'aroused', 'fall'],
      family: 12
    },
    { table: run.partials, kind: () => 'partial-arousal', values: ['kind'], family: 13 }
  ];
}

/** Finds what was made for `key`, or makes it. Only the `limit` last asked for are held. */
function kept<T>(held: Map<string, T>, key: string, limit: number, make: () => T): T {
  let found = held.get(key);
  if (found === undefined) found = make();
  else held.delete(key);
  held.set(key, found);
  if (held.size > limit) held.delete(held.keys().next().value!);
  return found;
}

/** What can be asked of a night without making a signal: everything a view needs on the thread that draws. */
export type NightView = Omit<Night, 'signals' | 'branch'>;

function viewOf(score: Score, weights: () => EventWeights): NightView {
  const tables = readers(score);
  // The contact of each device asked about so far, as it is fitted.
  const contacts = new Map<string, Contact>();
  const contactOf = (lens: Lens): Contact =>
    kept(contacts, `${lens.device} ${fitKey(lens.fit)}`, 24, () => {
      const device = deviceById(lens.device);
      return createContact(score, device, electrodePlaces(device), lens.fit);
    });

  function timeline(): Timeline {
    const run = score.drivers;
    return {
      epochSeconds: EPOCH,
      stages: Array.from(score.labels.stages, (stage) => STAGE_NAMES[stage]!),
      rules: Array.from(score.labels.reasons, (reason) => REASONS[reason]!),
      drivers: {
        depth: run.depth,
        pressure: run.pressure,
        clock: run.clockDrive,
        cycle: run.cycle,
        drowsy: run.drowsy,
        unrest: run.unrest,
        alpha: score.tracks.alpha,
        tone: score.tracks.tone
      }
    };
  }

  function events(range: TimeRange, kinds?: EventKind[]): SleepEvent[] {
    const found: SleepEvent[] = [];
    for (const reader of tables) {
      const columns = reader.table.columns as Record<string, Float64Array>;
      const [first, end] = overlapping(reader.table, range.from, range.to);
      for (let i = first; i < end; i += 1) {
        const kind = reader.kind(i);
        if (kind === null || (kinds && !kinds.includes(kind))) continue;
        const values: Record<string, number> = {};
        for (const name of reader.values) values[name] = columns[name]![i]!;
        if (reader.more) Object.assign(values, reader.more(i));
        found.push({ id: reader.family * ID_SPAN + i, kind, start: columns.start![i]!, duration: columns.duration?.[i] ?? 0, values });
      }
    }
    // By time; two that start together keep the order of their kinds, so the order is always the same.
    return found.sort((a, b) => a.start - b.start || EVENT_KINDS.indexOf(a.kind) - EVENT_KINDS.indexOf(b.kind) || a.id - b.id);
  }

  return {
    config: score.config,
    duration: score.seconds,
    timeline,
    events,
    body: (t) => bodyAt(score, t),
    patches: CORTEX_PATCHES,
    brain: (t, into) => brainAt(score, weights(), t, into),
    dream(t) {
      const second = Math.max(0, Math.min(score.seconds - 1, Math.floor(t)));
      const awake = score.drivers.hidden[second] === WAKE;
      return {
        experience: awake ? null : EXPERIENCES[score.dreams.lived[second]!]!,
        lucid: score.dreams.lucid[second] === 1,
        cued: !awake && score.dreams.cued[second] === 1,
        trace: score.dreams.trace[second]!
      };
    },
    reports() {
      // Each call to wake that was made, by the moment it took effect: the night keeps what it did beside when it was made.
      const made = new Set(
        [
          ...score.config.events.filter((event) => event.kind === 'awakening').map((event) => event.at),
          ...(score.config.protocol?.awakenings ?? [])
        ].map((at) => Math.max(0, at))
      );
      const { sounds } = score.drivers;
      const told = [];
      for (let i = 0; i < sounds.count; i += 1) {
        const outcome = sounds.columns.outcome[i];
        if (!made.has(sounds.columns.at[i]!) || (outcome !== HEARD.awakening && outcome !== HEARD.awake)) continue;
        told.push(reportOf(score.config.seed, score.drivers, score.dreams, sounds.columns.start[i]!));
      }
      return told;
    },
    answers() {
      return score.dreams.answers.map(({ at, asked, outcome, given, start }) => ({
        at,
        asked,
        outcome: OUTCOMES[outcome]!,
        given: outcome === ANSWERED.correct || outcome === ANSWERED.incorrect ? given : null,
        start: start >= 0 ? start : null
      }));
    },
    contact(lens, t) {
      const made = contactOf(lens);
      const second = Math.floor(t);
      return made.places.map((place, e) => ({ place, kohm: made.kohm(e, second), state: made.state(e, second) }));
    },
    wornAt(lens, t) {
      const ridden = contactOf(lens).ridden(Math.floor(t));
      return ridden === 0 ? lens.fit : { ...lens.fit, heightMm: lens.fit.heightMm + ridden };
    }
  };
}

/**
 * The view of a night from its score alone, for the thread that draws. It makes no signals, so it
 * costs nothing to keep beside the engine that does: the body and the brain can be asked for on
 * every frame without a message to another thread.
 */
export function viewNight(score: Score): NightView {
  let weights: EventWeights | null = null;
  return viewOf(score, () => (weights ??= eventWeights(createHead(score.config.sleeper.headCircumferenceCm / 100))));
}

/**
 * A night's score in a form to hand to another thread: without the state saved at every second,
 * which only a branch needs and which is most of its size.
 */
export function portableScore(score: Score): Score {
  return { ...score, drivers: { ...score.drivers, checkpoints: new Float64Array(0) } };
}

function nightOf(config: NightConfig, score: Score, shared?: { from: Sources; before: number }): EngineNight {
  let sources: Sources | null = null;
  const lenses = new Map<string, DeviceLens>();
  const sensorLenses = new Map<string, SensorLens | null>();
  const getSources = (): Sources => (sources ??= createSources(score, shared));

  function lensFor(lens: Lens): DeviceLens {
    // A lens holds a device's filters and its last blocks. A band dragged about asks for one after
    // another: the few last asked for are kept.
    const clock = lens.clock ?? 'night';
    return kept(lenses, `${lens.device} ${lens.room.mainsHz} ${fitKey(lens.fit)} ${clock}`, 6, () =>
      createLens(getSources(), deviceById(lens.device), lens.room, lens.fit, clock)
    );
  }

  function sensorsFor(lens: Lens): SensorLens | null {
    // The sensors share the device's clock, its lost packets and its battery: the lens of the same
    // device, worn the same way, says what they are.
    const clock = lens.clock ?? 'night';
    return kept(sensorLenses, `${lens.device} ${lens.room.mainsHz} ${fitKey(lens.fit)} ${clock}`, 6, () =>
      createSensorLens(score, deviceById(lens.device), lensFor(lens).recording)
    );
  }

  return {
    ...viewOf(score, () => getSources().weights),
    config,
    score,
    get sources() {
      return getSources();
    },
    lensFor,
    sensorsFor,
    signals: (lens: Lens, range: TimeRange): SignalBlock => lensFor(lens).window(range),
    branch(event: UserEvent): EngineNight {
      // The same night with one more event. The score is taken up from the second the event falls
      // in, so nothing before it is made again, and nothing before it can change.
      const next: NightConfig = { ...config, events: inOrder([...config.events, event]) };
      const from = Math.max(0, Math.min(score.seconds, Math.floor(event.at)));
      // What the two nights have in common they make once: the branch asks this night for every block before the event.
      return nightOf(next, buildScore(next, { resume: { from, score } }), { from: getSources(), before: from });
    }
  };
}

/** Makes a night. The same configuration always gives the same night, to the last sample. */
export function createNight(config: NightConfig): EngineNight {
  return nightOf(config, buildScore(config));
}
