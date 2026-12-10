// The night in the large: a handful of slow drivers, stepped once a second.
//
// Sleep pressure and the body clock set when sleep comes and how deep it goes. A cycle of NREM and
// REM turns over about every hour and a half. Within each NREM episode sleep deepens and lightens.
// Arousals and awakenings come by chance, or are caused by what happens to the sleeper. Body
// position changes a few times a night.
//
// Everything a later second depends on is in one small record of state, saved at every step, so
// the loop can be taken up again from any second and gives the same night as running straight
// through. That is what lets a what-if branch recompute only what follows the change.

import { clamp, cos, exp, pow, sin, smoothstep, TAU } from '../core/maths.ts';
import { normal, stream, STREAM, uniform, uniformOpen, type Stream } from '../core/rng.ts';
import { clockHours, secondsBetween } from '../core/time.ts';
import type { Tuned } from '../model/causes.ts';
import { pressureAtBedtime } from '../model/sleeper.ts';
import * as bodily from '../params/acts.ts';
import * as breathing from '../params/breathing.ts';
import * as registered from '../params/structure.ts';
import type { NightConfig, UserEvent } from '../types.ts';
import { addEvent, createTable, keepUpTo, type EventTable } from './table.ts';

/** The hidden state of the sleeper: what is really going on, before anyone scores it. */
export const WAKE = 0;
export const NREM = 1;
export const REM = 2;

/** Body positions, by number. */
export const POSITIONS = ['back', 'left', 'right', 'front', 'upright'] as const;
const BACK = 0;

/** Why an arousal happened. */
export const CAUSE = {
  chance: 0,
  remEnd: 1,
  sound: 2,
  forced: 3,
  movement: 4,
  grinding: 5,
  talking: 6,
  breathing: 7,
  parasomnia: 8
} as const;

/**
 * The kinds of breathing event, by number. In an apnea no air moves: with the throat closed and
 * the chest still trying (obstructive), with no effort at all (central), or the one and then the
 * other (mixed). In a hypopnea too little moves: the throat is narrowed, or the effort wanes.
 */
export const APNEA = { obstructive: 0, central: 1, mixed: 2, hypopnea: 3, centralHypopnea: 4 } as const;

/** What a sleeper's body does in sleep, by number: a limb moves, the jaw grinds, the sleeper talks. */
export const ACT = { kick: 0, grind: 1, talk: 2 } as const;

/** What an awake sleeper was asked to do, by number. */
export const ASKED = { eyesOpen: 0, eyesClosed: 1, lookLeft: 2, lookRight: 3, blink: 4, clench: 5 } as const;

/** How loud a sound is taken to be when its loudness is not given, in decibels. */
const QUIET_CALL = 60;

/**
 * The visitor's events in the order they are taken in. The order is total: by the moment, then
 * the kind, then the loudness. Two logs that hold the same events are one log, however they were
 * written down, and two events at one instant never leave the night to the order they came in.
 */
export function inOrder(events: readonly UserEvent[]): UserEvent[] {
  return [...events].sort(
    (a, b) => a.at - b.at || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || (b.loudnessDb ?? QUIET_CALL) - (a.loudnessDb ?? QUIET_CALL)
  );
}

const ASKED_BY_KIND: Readonly<Record<string, number>> = {
  'eyes-open': ASKED.eyesOpen,
  'eyes-closed': ASKED.eyesClosed,
  'look-left': ASKED.lookLeft,
  'look-right': ASKED.lookRight,
  blink: ASKED.blink,
  clench: ASKED.clench
};

/** What a sound did to the sleeper. */
export const HEARD = { nothing: 0, kComplex: 1, arousal: 2, awakening: 3, awake: 4 } as const;

export interface DriverRun {
  /** Length of the night in whole seconds. Every array below holds one value for each. */
  seconds: number;
  hidden: Uint8Array;
  /** Depth of NREM sleep, 0 to 1. Zero in wake and REM. */
  depth: Float32Array;
  /** Sleep pressure, 0 to 1. */
  pressure: Float32Array;
  /** The body clock's push toward wake, -1 to 1. */
  clockDrive: Float32Array;
  /** Where the NREM-REM cycle stands: rising through an NREM episode, falling through a REM period. */
  cycle: Float32Array;
  /** While awake, how near sleep is: 0 alert, 1 on the brink. */
  drowsy: Float32Array;
  /** 1 during a brief arousal from which sleep continues. */
  aroused: Uint8Array;
  position: Uint8Array;
  /** The swell and ebb of the arousal rate, as a logarithm. */
  unrest: Float32Array;

  arousals: EventTable<'start' | 'duration' | 'awakening' | 'cause' | 'from'>;
  wakeBouts: EventTable<'start' | 'duration' | 'full'>;
  moves: EventTable<'start' | 'duration' | 'from' | 'to'>;
  nremEpisodes: EventTable<'start' | 'duration' | 'peakDepth' | 'planned'>;
  remPeriods: EventTable<'start' | 'duration' | 'index'>;
  /**
   * What the visitor's sounds and wake-up calls did. `start` is when the effect began, `at` when
   * the sound was made, `outcome` one of HEARD.
   */
  sounds: EventTable<'start' | 'at' | 'loudness' | 'outcome'>;
  /**
   * What the sleeper's body did: `kind` is one of ACT, `start` when the body is seen to move (the
   * heart stirs a moment before), `strength` the height of the muscles' activity in microvolts,
   * `side` the limb that moved (-1 the left, 1 the right, 0 where there is no side), and `aroused`
   * says that an arousal came with it.
   */
  acts: EventTable<'start' | 'duration' | 'kind' | 'strength' | 'side' | 'aroused'>;
  /**
   * Breathing that stopped or grew shallow: `kind` is one of APNEA, `flow` how much of the usual
   * flow of air was left (nothing, in an apnea), and `aroused` says how it ended: with no arousal
   * (0), with an arousal of its own as its time was up (1), or cut short by an arousal or an
   * awakening that came from elsewhere (2). How long one is to last is settled when it begins
   * (`planned`), and `duration` is how long it did last.
   */
  apneas: EventTable<'start' | 'duration' | 'planned' | 'kind' | 'flow' | 'aroused'>;
  /**
   * Arousals out of deep sleep that do not reach the cortex: the body rouses and moves while the
   * EEG goes on in slow waves. `kind` is 0 for a quiet one (sitting up, walking) and 1 for a terror.
   */
  partials: EventTable<'start' | 'duration' | 'kind'>;
  /** What the sleeper was asked to do while awake: `start` is when, `kind` one of ASKED. */
  asked: EventTable<'start' | 'kind'>;
  /** True if the sleeper stays awake throughout: the fitting room. */
  awake: boolean;

  /** The state before each second, so the loop can be taken up from any of them. */
  checkpoints: Float64Array;
}

// Which draw a random number is for, within one second of the drivers' stream.
const D = {
  walk: 0,
  depth: 1,
  unrest: 2,
  arousal: 3,
  arousalOffset: 4,
  arousalSeconds: 5,
  awakens: 6,
  wakeSeconds: 7,
  skipsRem: 8,
  knock: 10,
  moves: 11,
  moveTo: 12,
  nremLength: 13,
  nremDepth: 14,
  remLength: 15,
  remEnds: 16,
  bridge: 17,
  moveSeconds: 18,
  soundDelay: 19,
  soundMargin: 20,
  actArouses: 21,
  actSeconds: 22,
  actSide: 23,
  actStrength: 24,
  apnea: 25,
  apneaOffset: 26,
  apneaSeconds: 27,
  apneaShallow: 28,
  apneaMixed: 29,
  apneaFlow: 30,
  apneaArouses: 31,
  remAtOnset: 32,
  remAtOnsetMinutes: 33,
  plmRun: 34,
  plmCount: 35,
  plmOffset: 36,
  plmInterval: 37,
  grind: 38,
  remLimb: 40,
  remTalk: 41,
  remActOffset: 42,
  partial: 43,
  partialOffset: 44,
  partialSeconds: 45,
  partialKind: 46,
  partialWakes: 47
} as const;

// The fields of the saved state.
const FIELDS = [
  'hidden',
  's',
  'walk',
  'depth',
  'cycle',
  'nremPlan',
  'remPlan',
  'peakDepth',
  'unrest',
  'arousedUntil',
  'lastArousalEnd',
  'position',
  'wakeLeft',
  'wakeStart',
  'wakeFull',
  'wasRem',
  'remLeft',
  'depthBeforeWake',
  'bridgeLeft',
  'sleptOnce',
  'remIndex',
  'episodeStart',
  'remStart',
  'bout',
  'episode',
  'remRow',
  'skippedRem',
  'lastSound',
  'apneaEnd',
  'apneaRow',
  'lastApneaEnd',
  'plmNext',
  'plmLeft',
  'partialEnd',
  'partialOpen'
] as const;
type Field = (typeof FIELDS)[number];
type State = Record<Field, number>;
export const STATE_SIZE = FIELDS.length;

/**
 * Writes the state down, field by field in the order of FIELDS. It is done every second of the
 * night, so each field is named outright instead of looked up by name.
 */
function saveState(st: State, out: Float64Array, at: number): void {
  out[at + 0] = st.hidden;
  out[at + 1] = st.s;
  out[at + 2] = st.walk;
  out[at + 3] = st.depth;
  out[at + 4] = st.cycle;
  out[at + 5] = st.nremPlan;
  out[at + 6] = st.remPlan;
  out[at + 7] = st.peakDepth;
  out[at + 8] = st.unrest;
  out[at + 9] = st.arousedUntil;
  out[at + 10] = st.lastArousalEnd;
  out[at + 11] = st.position;
  out[at + 12] = st.wakeLeft;
  out[at + 13] = st.wakeStart;
  out[at + 14] = st.wakeFull;
  out[at + 15] = st.wasRem;
  out[at + 16] = st.remLeft;
  out[at + 17] = st.depthBeforeWake;
  out[at + 18] = st.bridgeLeft;
  out[at + 19] = st.sleptOnce;
  out[at + 20] = st.remIndex;
  out[at + 21] = st.episodeStart;
  out[at + 22] = st.remStart;
  out[at + 23] = st.bout;
  out[at + 24] = st.episode;
  out[at + 25] = st.remRow;
  out[at + 26] = st.skippedRem;
  out[at + 27] = st.lastSound;
  out[at + 28] = st.apneaEnd;
  out[at + 29] = st.apneaRow;
  out[at + 30] = st.lastApneaEnd;
  out[at + 31] = st.plmNext;
  out[at + 32] = st.plmLeft;
  out[at + 33] = st.partialEnd;
  out[at + 34] = st.partialOpen;
}

/** The body clock's push toward wake at a clock time: a skewed sine that peaks in the evening. With the clock as a night has it, or as it is registered. */
export function wakeDrive(hours: number, clock: typeof registered.clock = registered.clock): number {
  // The skewed sine rises for 8 hours and falls for 16; turned upside down it builds slowly through
  // the day and falls away fast in the night. Its upside-down peak sits 1.045 radians before zero.
  const theta = (TAU * (hours - clock.wakePeak)) / 24 - 1.045;
  let value = 0;
  for (let k = 0; k < clock.harmonics.length; k += 1) value += clock.harmonics[k]! * sin((k + 1) * theta);
  return -value;
}

/** How much longer or shorter the body clock makes a REM period at a clock time. */
export function remDrive(hours: number, clock: typeof registered.clock = registered.clock): number {
  return 1 + clock.remSwing * cos((TAU * (hours - clock.remPeak)) / 24);
}

/** Where an NREM episode is taking the depth of sleep, as a share of its deepest point. */
function episodeShape(cycle: number, nrem: typeof registered.nrem): number {
  const start = nrem.startShare;
  if (cycle < nrem.riseUntil) return start + (1 - start) * smoothstep(0, nrem.riseUntil, cycle);
  if (cycle < nrem.holdUntil) return 1;
  return 1 - (1 - nrem.endShare) * smoothstep(nrem.holdUntil, 1, cycle);
}

/**
 * For each second of the night, the moment an arousal or an awakening starts in it, or Infinity.
 * `aroused` says which whole seconds lie inside an arousal; the second in which one starts is
 * only partly inside it, and this says from when.
 */
export function arousalStarts(run: DriverRun): Float64Array {
  const starts = new Float64Array(run.seconds).fill(Infinity);
  const { start } = run.arousals.columns;
  for (let i = 0; i < run.arousals.count; i += 1) {
    const second = Math.floor(start[i]!);
    if (second >= 0 && second < run.seconds && start[i]! < starts[second]!) starts[second] = start[i]!;
  }
  return starts;
}

/** How many times likelier than in N2 an arousal is, at a depth of NREM sleep. */
function arousalFactor(depth: number, arousal: typeof registered.arousal): number {
  if (depth < 0.25) return arousal.inN1 + (1 - arousal.inN1) * smoothstep(0.1, 0.25, depth);
  return 1 + (arousal.inN3 - 1) * smoothstep(0.5, 0.7, depth);
}

const SQRT_MINUTE = 0.12909944487358055; // √(1/60): a second, in the square root of minutes

export interface DriverOptions {
  /** Take the loop up from this second of an earlier run of the same night, instead of from the start. */
  resume?: { from: number; run: DriverRun };
}

/**
 * Runs the slow drivers for a night. With `resume`, everything before that second is taken from
 * the earlier run as it stands, and the loop goes on from the state saved there.
 *
 * Every parameter is read as the night has it at the second being stepped (`night`, see
 * ../model/tuning.ts): the groups below are the night's own copies, kept up to date in place.
 */
export function runDrivers(config: NightConfig, night: Tuned, options: DriverOptions = {}): DriverRun {
  const { of, sleeper } = night;
  const [arousal, awakening, clock, nrem, onset] = [
    of(registered.arousal),
    of(registered.awakening),
    of(registered.clock),
    of(registered.nrem),
    of(registered.onset)
  ];
  const [positionParams, pressure, rem, sound] = [
    of(registered.position),
    of(registered.pressure),
    of(registered.rem),
    of(registered.sound)
  ];
  const [acts, limb, grinding, talking] = [of(bodily.acts), of(bodily.limb), of(bodily.grinding), of(bodily.talking)];
  const apnea = of(breathing.apnea);
  const [periodic, partial] = [of(bodily.periodic), of(bodily.partial)];
  const seconds = secondsBetween(config.night.bedtime, config.night.alarm);
  // The night begins as its parameters are at lights-out.
  night.at(0);
  const bedHour = clockHours(config.night.bedtime) - sleeper.clockShift;
  const draws: Stream = stream(config.seed, STREAM.drivers);
  const from = options.resume ? Math.min(options.resume.from, seconds) : 0;
  const earlier = options.resume?.run;

  const run: DriverRun = {
    seconds,
    hidden: new Uint8Array(seconds),
    depth: new Float32Array(seconds),
    pressure: new Float32Array(seconds),
    clockDrive: new Float32Array(seconds),
    cycle: new Float32Array(seconds),
    drowsy: new Float32Array(seconds),
    aroused: new Uint8Array(seconds),
    position: new Uint8Array(seconds),
    unrest: new Float32Array(seconds),
    arousals: earlier ? keepUpTo(earlier.arousals, from) : createTable(['start', 'duration', 'awakening', 'cause', 'from']),
    wakeBouts: earlier ? keepUpTo(earlier.wakeBouts, from) : createTable(['start', 'duration', 'full']),
    moves: earlier ? keepUpTo(earlier.moves, from) : createTable(['start', 'duration', 'from', 'to']),
    nremEpisodes: earlier ? keepUpTo(earlier.nremEpisodes, from) : createTable(['start', 'duration', 'peakDepth', 'planned']),
    remPeriods: earlier ? keepUpTo(earlier.remPeriods, from) : createTable(['start', 'duration', 'index']),
    sounds: earlier ? keepUpTo(earlier.sounds, from) : createTable(['start', 'at', 'loudness', 'outcome'], 16),
    acts: earlier ? keepUpTo(earlier.acts, from) : createTable(['start', 'duration', 'kind', 'strength', 'side', 'aroused'], 64),
    apneas: earlier ? keepUpTo(earlier.apneas, from) : createTable(['start', 'duration', 'planned', 'kind', 'flow', 'aroused'], 256),
    partials: earlier ? keepUpTo(earlier.partials, from) : createTable(['start', 'duration', 'kind'], 16),
    asked: createTable(['start', 'kind'], 16),
    awake: config.night.awake === true,
    checkpoints: new Float64Array(seconds * STATE_SIZE)
  };

  // In the fitting room the sleeper sits, whatever position the night is to begin in.
  const startPosition = POSITIONS.indexOf(config.night.awake === true ? 'upright' : config.night.startingPosition);
  const st: State = {
    hidden: WAKE,
    s: pressureAtBedtime(config.night.sleepDebtHours, of),
    walk: 0,
    depth: 0,
    cycle: 0,
    nremPlan: 1,
    remPlan: 1,
    peakDepth: 0,
    unrest: 0,
    arousedUntil: -1,
    lastArousalEnd: -1e9,
    position: startPosition < 0 ? 0 : startPosition,
    wakeLeft: 0,
    wakeStart: 0,
    wakeFull: 1,
    wasRem: 0,
    remLeft: 0,
    depthBeforeWake: 0,
    bridgeLeft: 0,
    sleptOnce: 0,
    remIndex: -1,
    episodeStart: -1,
    remStart: -1,
    bout: -1,
    episode: -1,
    remRow: -1,
    skippedRem: 0,
    lastSound: -1e9,
    apneaEnd: -1,
    apneaRow: -1,
    lastApneaEnd: -1e9,
    plmNext: -1,
    plmLeft: 0,
    partialEnd: -1e9,
    partialOpen: 0
  };

  if (earlier) {
    // Everything before the second to resume from stands as it was.
    // Events made before that second start at or before it, and are kept; later ones are made again.
    for (const name of ['depth', 'pressure', 'clockDrive', 'cycle', 'drowsy', 'unrest'] as const)
      run[name].set(earlier[name].subarray(0, from));
    for (const name of ['hidden', 'aroused', 'position'] as const) run[name].set(earlier[name].subarray(0, from));
    run.checkpoints.set(earlier.checkpoints.subarray(0, from * STATE_SIZE));
    if (from < seconds) for (let i = 0; i < STATE_SIZE; i += 1) st[FIELDS[i]!] = earlier.checkpoints[from * STATE_SIZE + i]!;
  } else {
    st.bout = addEvent(run.wakeBouts, { start: 0, duration: 0, full: 1 });
  }

  const lognormal = (median: number, spread: number, t: number, draw: number) => median * exp(spread * normal(draws, t, draw));

  // ---------------------------------------------------------------- transitions

  function planEpisode(t: number, first = false): void {
    st.cycle = 0;
    st.nremPlan =
      (nrem.minMinutes + nrem.pressureMinutes * st.s * sleeper.remHold) * 60 * exp(nrem.spread * normal(draws, t, D.nremLength));
    st.peakDepth = clamp(nrem.peakDepthBase + nrem.peakDepthGain * st.s + nrem.peakDepthSpread * normal(draws, t, D.nremDepth), 0.2, 1);
    if (first) {
      // The first episode of the night may be cut short, and now and then to a few minutes: REM then comes
      // almost at once, from sleep that has not had the time to deepen, and is not passed over.
      st.nremPlan *= nrem.firstShare;
      if (rem.atOnset > 0 && uniform(draws, t, D.remAtOnset) < rem.atOnset) {
        st.nremPlan = clamp(lognormal(rem.atOnsetMinutes * 60, 0.5, t, D.remAtOnsetMinutes), 60, 13 * 60);
        st.peakDepth = Math.min(st.peakDepth, nrem.remGateDepth);
        st.skippedRem = 1;
      }
    }
    st.episodeStart = t;
    st.episode = addEvent(run.nremEpisodes, { start: t, duration: 0, peakDepth: st.peakDepth, planned: st.nremPlan });
  }

  /**
   * How much likelier and longer awakenings are where the body clock pushes harder toward wake
   * than it does at the usual bedtime: in the evening zone, which a clock that has been left
   * behind brings into the night. Only what the shift adds counts: a sleeper who is in bed before
   * their own clock is ready is so at home too, and that is no part of this. Nothing, for a clock
   * that is where the sleeper's days have set it.
   */
  function displaced(t: number): number {
    if (clock.offset === 0) return 1;
    const ready = wakeDrive(clock.bedtime, clock);
    const held = (hour: number): number => Math.max(0, wakeDrive(hour, clock) - ready);
    const over = held(bedHour - clock.offset + t / 3600) - held(bedHour + t / 3600);
    return over > 0 ? exp(awakening.clockGain * over) : 1;
  }

  function closeEpisode(t: number): void {
    if (st.episode >= 0) run.nremEpisodes.columns.duration[st.episode] = t - st.episodeStart;
    st.episode = -1;
  }

  function fallAsleep(t: number): void {
    const awakeFor = t - st.wakeStart;
    run.wakeBouts.columns.duration[st.bout] = awakeFor;
    st.bout = -1;
    st.hidden = NREM;
    st.walk = 0;
    st.wakeLeft = 0;
    // An arousal needs a stretch of sleep to interrupt.
    st.lastArousalEnd = t;
    if (!st.sleptOnce || awakeFor > nrem.restartAfterMinutes * 60) {
      // The first sleep of the night, or sleep after a long stretch of wake: the cycle starts afresh.
      const first = !st.sleptOnce;
      st.sleptOnce = 1;
      closeEpisode(t);
      planEpisode(t, first);
      st.depth = onset.firstDepth;
    } else if (st.wasRem && st.remLeft > rem.resumeAbove) {
      // A REM period was broken off with much of it left: a short stretch of light sleep leads back in.
      st.bridgeLeft = Math.max(60, lognormal(rem.bridgeMinutes * 60, 0.5, t, D.bridge));
      st.depth = 0.15;
    } else if (st.wasRem) {
      planEpisode(t);
      st.depth = nrem.afterWake;
    } else {
      st.depth = Math.min(nrem.afterWake, Math.max(onset.firstDepth, st.depthBeforeWake));
    }
    st.wasRem = 0;
  }

  function enterRem(t: number, takenUpAgain: boolean): void {
    closeEpisode(t);
    st.hidden = REM;
    st.depth = 0;
    if (takenUpAgain) {
      st.cycle = st.remLeft;
    } else {
      st.remIndex += 1;
      st.cycle = 1;
      const hour = bedHour - clock.offset + t / 3600;
      const room = Math.max(0, 1 - st.s / rem.pressureLimit);
      const first = st.remIndex === 0 ? rem.firstShare : 1;
      const minutes = rem.longestMinutes * room * remDrive(hour, clock) * first * exp(rem.spread * normal(draws, t, D.remLength));
      st.remPlan = Math.max(rem.minMinutes, minutes) * 60;
    }
    st.remStart = t;
    st.remRow = addEvent(run.remPeriods, { start: t, duration: 0, index: st.remIndex });
  }

  function closeRem(t: number): void {
    if (st.remRow >= 0) run.remPeriods.columns.duration[st.remRow] = t - st.remStart;
    st.remRow = -1;
  }

  function maybeMove(time: number, t: number, chance: number): void {
    if (uniform(draws, t, D.moves) < chance) turn(time, t);
  }

  /** The sleeper turns to lie another way. */
  function turn(time: number, t: number): void {
    // A new position, by preference, that is not the one already held.
    const weights = positionParams.preference;
    const total = 1 - (st.position < weights.length ? weights[st.position]! : 0);
    let pick = uniform(draws, t, D.moveTo) * total;
    let to = st.position;
    for (let i = 0; i < weights.length; i += 1) {
      if (i === st.position) continue;
      to = i;
      pick -= weights[i]!;
      if (pick < 0) break;
    }
    addEvent(run.moves, { start: time, duration: 2 + 5 * uniform(draws, t, D.moveSeconds), from: st.position, to });
    st.position = to;
  }

  /**
   * A breathing event begins: of a throat that closes or narrows, or (`central`) of an effort that
   * stops or wanes. `kind` says which it is, where one is asked for by hand.
   */
  function beginApnea(time: number, t: number, central: boolean, kind = -1): void {
    const median = apnea.seconds * (st.hidden === REM ? apnea.remLonger : 1);
    const length = clamp(lognormal(median, apnea.secondsSpread, t, D.apneaSeconds), apnea.shortest, apnea.longest);
    let which = kind;
    if (which < 0) {
      const shallow = uniform(draws, t, D.apneaShallow) < apnea.hypopneas;
      if (central) which = shallow ? APNEA.centralHypopnea : APNEA.central;
      else if (shallow) which = APNEA.hypopnea;
      else which = uniform(draws, t, D.apneaMixed) < apnea.mixed ? APNEA.mixed : APNEA.obstructive;
    }
    const [least, most] = apnea.hypopneaFlow;
    const shallow = which === APNEA.hypopnea || which === APNEA.centralHypopnea;
    const flow = shallow ? least + (most - least) * uniform(draws, t, D.apneaFlow) : 0;
    st.apneaRow = addEvent(run.apneas, { start: time, duration: length, planned: length, kind: which, flow, aroused: 0 });
    st.apneaEnd = time + length;
  }

  /** The breathing event that is under way ends: `aroused` says how, as the table has it. */
  function endApnea(time: number, aroused: 0 | 1 | 2): void {
    if (st.apneaRow < 0) return;
    run.apneas.columns.duration[st.apneaRow] = time - run.apneas.columns.start[st.apneaRow]!;
    run.apneas.columns.aroused[st.apneaRow] = aroused;
    st.apneaRow = -1;
    st.apneaEnd = -1;
    st.lastApneaEnd = time;
  }

  /** `still` says that the sleeper does not turn over with it by chance: whatever brings it says so itself. */
  function awaken(time: number, t: number, cause: number, arousalSeconds: number, still = false): void {
    // Whoever wakes breathes again, and a run of leg movements is over.
    endApnea(time, 2);
    st.plmLeft = 0;
    const late = exp(awakening.latePressure * Math.max(0, onset.referencePressure - st.s)) * displaced(t);
    addEvent(run.arousals, { start: time, duration: arousalSeconds, awakening: 1, cause, from: st.hidden });
    st.lastArousalEnd = time + arousalSeconds;
    st.arousedUntil = -1;
    if (st.hidden === REM) {
      st.wasRem = 1;
      st.remLeft = st.cycle;
      closeRem(time);
    } else {
      st.wasRem = st.bridgeLeft > 0 ? 1 : 0;
      st.depthBeforeWake = st.depth;
      st.bridgeLeft = 0;
    }
    st.hidden = WAKE;
    st.depth = 0;
    st.wakeStart = time;
    // How long it lasts: mostly under a minute, now and then far longer. Longer with age, and
    // toward morning as sleep pressure runs out.
    const length = awakening.shortest * pow(uniformOpen(draws, t, D.wakeSeconds), -1 / awakening.tail) * sleeper.wakeLength * late;
    st.wakeLeft = Math.min(awakening.longest * 60, cause === CAUSE.forced ? Math.max(length, 120) : length);
    st.wakeFull = st.wakeLeft > 90 ? 1 : 0;
    st.walk = 0;
    st.bout = addEvent(run.wakeBouts, { start: time, duration: 0, full: st.wakeFull });
    if (!still) maybeMove(time, t, st.wakeFull ? awakening.movesWhenLong : awakening.movesWhenBrief);
  }

  function arouse(time: number, t: number, cause: number, still = false): void {
    const length = clamp(lognormal(arousal.seconds, arousal.secondsSpread, t, D.arousalSeconds), arousal.shortest, arousal.longest);
    const late = exp(awakening.latePressure * Math.max(0, onset.referencePressure - st.s)) * displaced(t);
    // The arousal that ends a breathing event is brief, and less often becomes an awakening.
    const chance =
      Math.min(0.95, sleeper.awakeningChance * late * (st.hidden === REM ? awakening.inRem : 1)) *
      (cause === CAUSE.breathing ? apnea.awakens : 1);
    if (cause === CAUSE.forced || uniform(draws, t, D.awakens) < chance) {
      awaken(time, t, cause, length, still);
      return;
    }
    addEvent(run.arousals, { start: time, duration: length, awakening: 0, cause, from: st.hidden });
    // An arousal opens the throat: whatever stopped the breath is over.
    endApnea(time, 2);
    st.arousedUntil = time + length;
    st.lastArousalEnd = time + length;
    // A jaw that grinds by habit does so with an arousal that has come anyway, in light sleep above all.
    if (grinding.withArousal > 0 && cause !== CAUSE.grinding && cause !== CAUSE.talking) {
      const where = st.hidden === NREM && st.depth < 0.5 ? 1 : grinding.elsewhere;
      if (uniform(draws, t, D.grind) < grinding.withArousal * where) make(ACT.grind, Math.min(t + 0.999, time + 0.01), t);
    }
    if (st.hidden === NREM) {
      const [low, high] = arousal.knock;
      st.depth *= 1 - (low + (high - low) * uniform(draws, t, D.knock)) * (cause === CAUSE.breathing ? apnea.lightens : 1);
    }
    if (!still) maybeMove(time, t, arousal.moves);
  }

  function leaveRem(t: number): void {
    closeRem(t);
    st.hidden = NREM;
    planEpisode(t);
    st.depth = rem.endDepth;
    const late = exp(awakening.latePressure * Math.max(0, onset.referencePressure - st.s)) * displaced(t);
    if (t >= st.lastArousalEnd + arousal.gap && uniform(draws, t, D.remEnds) < Math.min(0.9, rem.endsAwake * late)) {
      st.wasRem = 0;
      awaken(
        t,
        t,
        CAUSE.remEnd,
        clamp(lognormal(arousal.seconds, arousal.secondsSpread, t, D.arousalSeconds), arousal.shortest, arousal.longest)
      );
      // The REM period is over: sleep takes up the next NREM episode when it returns.
      st.wasRem = 0;
      st.depthBeforeWake = rem.endDepth;
    }
  }

  // ---------------------------------------------------------------- the loop

  // What is worked out from the parameters once, and again whenever one of them has moved.
  let [RISE_SECONDS, FALL_SECONDS, unrestKeep, unrestStep, unrestMean] = [0, 0, 0, 0, 0];
  const derive = (): void => {
    RISE_SECONDS = pressure.riseHours * 3600;
    FALL_SECONDS = pressure.fallHours * 3600;
    unrestKeep = 1 - 1 / (arousal.swingMinutes * 60);
    unrestStep = arousal.swing * Math.sqrt(2 / (arousal.swingMinutes * 60));
    unrestMean = (arousal.swing * arousal.swing) / 2;
  };

  // ---------------------------------------------------------------- what the visitor does

  // What an awake sleeper is asked to do. Each request stands at its own moment and depends on
  // nothing else, so the list is simply written down. Whether the sleeper is awake to hear it is
  // judged where it is used.
  // The visitor's events, and the calls to wake that a protocol schedules: each is a call like any other.
  const events = inOrder([...config.events, ...(config.protocol?.awakenings ?? []).map((at): UserEvent => ({ kind: 'awakening', at }))]);
  for (const event of events) {
    const kind = ASKED_BY_KIND[event.kind];
    if (kind !== undefined && event.at >= 0 && event.at < seconds) addEvent(run.asked, { start: event.at, kind });
  }

  // Each sound or wake-up call takes effect a moment after it is made. When, is settled by the
  // moment it is made, so a call never changes anything before itself.
  const calls = events
    .filter((event) => event.kind === 'sound' || event.kind === 'awakening')
    .map((event) => {
      const made = Math.max(0, event.at);
      // How long a sound takes to tell is as the night has it when the sound is made.
      night.at(Math.floor(made));
      const [soonest, latest] = sound.delay;
      const effect = made + soonest + (latest - soonest) * uniform(draws, Math.floor(made), D.soundDelay);
      return { at: made, effect, second: Math.floor(effect), wakes: event.kind === 'awakening', loudness: event.loudnessDb ?? QUIET_CALL };
    })
    .sort((a, b) => a.effect - b.effect || a.at - b.at);
  let call = 0;
  while (call < calls.length && calls[call]!.second < from) call += 1;

  // What the visitor has the sleeper's body do: a limb kicks, the jaw grinds, the sleeper talks, or
  // turns over. The body stirs before it is seen to: each is seen a moment after it is asked for,
  // and is made in the second in which it is seen. So nothing before the asking changes.
  const [TURN, STOP] = [-1, -2];
  const ASKED_OF_THE_BODY: Readonly<Record<string, number>> = {
    'leg-kick': ACT.kick,
    'teeth-grinding': ACT.grind,
    'sleep-talking': ACT.talk,
    'roll-over': TURN,
    apnea: STOP
  };
  const doings = events
    .filter((event) => ASKED_OF_THE_BODY[event.kind] !== undefined)
    .map((event) => {
      const made = Math.max(0, event.at);
      night.at(Math.floor(made));
      const kind = ASKED_OF_THE_BODY[event.kind]!;
      // The breath stops at the asking: there is nothing of it to be seen a moment before.
      const start = kind === STOP ? made : made + acts.lead;
      return { kind, start, second: Math.floor(start) };
    })
    .sort((a, b) => a.start - b.start || a.kind - b.kind);
  let doing = 0;
  while (doing < doings.length && doings[doing]!.second < from) doing += 1;

  function act(one: (typeof doings)[number], t: number): void {
    // Strictly inside this second, like everything that is made in it.
    const time = clamp(one.start, t + 0.001, t + 0.999);
    const asleep = st.hidden !== WAKE;
    // An arousal that has only just begun, or is still going on, is the one it comes with: it brings no second.
    const busy = t < st.lastArousalEnd;
    if (one.kind === TURN) {
      if (asleep && !busy) arouse(time, t, CAUSE.movement, true);
      turn(time, t);
      return;
    }
    if (one.kind === STOP) {
      // The throat closes on a sleeper: on one whose breath has not already stopped, and whose throat nothing holds open.
      if (asleep && st.apneaRow < 0 && apnea.heldOpen < 1) beginApnea(time, t, false, APNEA.obstructive);
      return;
    }
    make(one.kind, time, t);
  }

  /** An act of the body: a limb that moves, a jaw that grinds, a sleeper who talks. Asked for by hand, or come by a habit of the sleeper's. */
  function make(kind: number, time: number, t: number, quiet = false): void {
    const asleep = st.hidden !== WAKE;
    // An arousal that has only just begun, or is still going on, is the one it comes with: it brings no second.
    // Nor does an act that is `quiet`: the sleeper sleeps on through it.
    const busy = quiet || t < st.lastArousalEnd;
    const strength = exp(0.3 * normal(draws, t, D.actStrength));
    if (kind === ACT.kick) {
      // A limb moves whether its owner sleeps or not, and now and then sleep is broken by it.
      const duration = clamp(lognormal(limb.seconds, limb.secondsSpread, t, D.actSeconds), limb.shortest, limb.longest);
      const arouses = asleep && !busy && uniform(draws, t, D.actArouses) < limb.arouses;
      const side = uniform(draws, t, D.actSide) < 0.5 ? -1 : 1;
      addEvent(run.acts, {
        start: time,
        duration,
        kind: ACT.kick,
        strength: limb.microvolts * strength,
        side,
        aroused: arouses || (asleep && !quiet && busy) ? 1 : 0
      });
      if (arouses) arouse(Math.min(t + 0.999, time + 0.2), t, CAUSE.movement, true);
      return;
    }
    // The jaw grinds, and a sleeper talks, in sleep: one who lies awake does neither by this rule.
    if (!asleep) return;
    if (kind === ACT.grind) {
      // It comes with an arousal: the brain and the heart stir, and then the jaw closes, again and again.
      const closing = Math.max(grinding.fewest / grinding.hz, lognormal(grinding.seconds, grinding.secondsSpread, t, D.actSeconds));
      addEvent(run.acts, {
        start: time,
        duration: grinding.jawAfter + closing,
        kind: ACT.grind,
        strength: grinding.microvolts * strength,
        side: 0,
        aroused: 1
      });
      if (!busy) arouse(time, t, CAUSE.grinding, true);
      return;
    }
    const [briefest, longest] = talking.seconds;
    const arouses = !busy && uniform(draws, t, D.actArouses) < talking.arouses;
    addEvent(run.acts, {
      start: time,
      duration: briefest + (longest - briefest) * uniform(draws, t, D.actSeconds),
      kind: ACT.talk,
      strength: talking.microvolts * strength,
      side: 0,
      aroused: arouses || (!quiet && busy) ? 1 : 0
    });
    if (arouses) arouse(time, t, CAUSE.talking, true);
  }

  function hear(made: (typeof calls)[number], t: number): void {
    // Strictly inside this second, like every arousal.
    const time = clamp(made.effect, t + 0.001, t + 0.999);
    let outcome: number = HEARD.awake;
    if (st.hidden !== WAKE) {
      // An arousal that has only just begun, or is still going on, takes the sound's place.
      const busy = t < st.lastArousalEnd;
      const asleep = st.hidden;
      let margin = 1e9;
      if (!made.wakes) {
        const threshold =
          asleep === REM
            ? sound.thresholdRem
            : sound.thresholdLight + (sound.thresholdDeep - sound.thresholdLight) * smoothstep(0.2, 0.9, st.depth);
        const dulled = sound.habituation * exp(-(time - st.lastSound) / sound.habituationSeconds);
        margin = made.loudness - threshold - dulled + sound.scatter * normal(draws, t, D.soundMargin);
        st.lastSound = time;
      }
      outcome = HEARD.nothing;
      if (margin >= 0 && !busy) {
        arouse(time, t, margin >= sound.awakenAbove ? CAUSE.forced : CAUSE.sound);
        outcome = st.hidden === WAKE ? HEARD.awakening : HEARD.arousal;
      } else if (margin >= -sound.kComplexBelow && asleep === NREM && st.depth < 0.62 && !busy) {
        outcome = HEARD.kComplex;
      }
    }
    addEvent(run.sounds, { start: time, at: made.at, loudness: made.loudness, outcome });
  }

  night.at(from);
  derive();
  for (let t = from; t < seconds; t += 1) {
    saveState(st, run.checkpoints, t * STATE_SIZE);
    // The parameters as they are at this second.
    if (night.at(t)) derive();

    const hour = bedHour - clock.offset + t / 3600;
    const push = wakeDrive(hour, clock);
    run.hidden[t] = st.hidden;
    run.depth[t] = st.depth;
    run.pressure[t] = st.s;
    run.clockDrive[t] = push;
    run.cycle[t] = st.cycle;
    run.position[t] = st.position;
    run.unrest[t] = st.unrest;
    run.aroused[t] = st.hidden !== WAKE && t < st.arousedUntil ? 1 : 0;
    // In an awakening the sleeper is alert at first and drowses again as sleep comes back.
    run.drowsy[t] =
      st.hidden === WAKE ? (st.wakeLeft > 0 ? 1 - 0.65 * smoothstep(0, awakening.alertSeconds, st.wakeLeft) : clamp(st.walk, 0, 1)) : 0;

    if (st.hidden === WAKE) {
      for (; call < calls.length && calls[call]!.second === t; call += 1) hear(calls[call]!, t);
      for (; doing < doings.length && doings[doing]!.second === t; doing += 1) act(doings[doing]!, t);
      st.s += (1 - st.s) / RISE_SECONDS;
      if (st.wakeLeft > 0) {
        st.wakeLeft -= 1;
        if (st.wakeLeft <= 0) fallAsleep(t + 1);
      } else if (!run.awake) {
        const minutes = onset.minutes * exp(-onset.pressureGain * (st.s - onset.referencePressure) + onset.clockGain * push);
        st.walk += 1 / (minutes * 60) + onset.noise * SQRT_MINUTE * normal(draws, t, D.walk);
        if (st.walk < onset.floor) st.walk = 2 * onset.floor - st.walk;
        if (st.walk >= 1) fallAsleep(t + 1);
      }
      continue;
    }

    st.unrest = st.unrest * unrestKeep + unrestStep * normal(draws, t, D.unrest);
    const arousedNow = t < st.arousedUntil;

    if (st.hidden === NREM) {
      st.s -= st.s / FALL_SECONDS;
      if (st.bridgeLeft > 0) {
        // Light sleep on the way back into a REM period that was broken off.
        st.bridgeLeft -= 1;
        st.depth += (0.3 - st.depth) / 120;
        if (st.bridgeLeft <= 0) enterRem(t + 1, true);
      } else {
        st.cycle += 1 / st.nremPlan;
        const target = Math.max(nrem.lightest, st.peakDepth * episodeShape(st.cycle < 1 ? st.cycle : 1, nrem));
        if (target < st.depth) st.depth += (target - st.depth) / (nrem.lightenMinutes * 60);
        else if (!arousedNow) {
          // Back to settled N2 quickly; deeper than that, slowly.
          const settled = Math.min(target, nrem.lightest);
          if (st.depth < settled) st.depth += (settled - st.depth) / (nrem.settleMinutes * 60);
          st.depth += (target - st.depth) / (nrem.deepenMinutes * 60);
        }
        st.depth = clamp(st.depth + nrem.depthNoise * normal(draws, t, D.depth), 0.02, 1);
        if (st.cycle >= 1 && st.depth <= nrem.remGateDepth && !arousedNow) {
          if (st.remIndex < 0 && !st.skippedRem && uniform(draws, t, D.skipsRem) < rem.firstSkipped) {
            // The first REM period does not come: the NREM episode runs on into the next.
            st.skippedRem = 1;
            closeEpisode(t + 1);
            planEpisode(t + 1);
          } else enterRem(t + 1, false);
        }
      }
    } else {
      st.s -= (st.s * pressure.remFallShare) / FALL_SECONDS;
      st.cycle -= 1 / st.remPlan;
      if (st.cycle <= 0) leaveRem(t + 1);
    }

    // An arousal by chance. It needs sleep to interrupt, and a stretch of sleep since the last one.
    if (st.hidden !== WAKE && t >= st.lastArousalEnd + arousal.gap) {
      const factor = st.hidden === REM ? arousal.inRem : arousalFactor(st.depth, arousal);
      const hazard = sleeper.arousalRate * factor * exp(st.unrest - unrestMean);
      // It starts strictly inside this second, so that what was made before a second and what is
      // made from it on can always be told apart by their start.
      if (uniform(draws, t, D.arousal) < hazard) arouse(t + 0.001 + 0.998 * uniform(draws, t, D.arousalOffset), t, CAUSE.chance);
    }

    // Breathing that stops or grows shallow. An event under way ends when its time is up, with an arousal more often
    // than not; and at once, with none, if the throat was closed and air under pressure now holds it open. One may
    // begin in sleep, with some breathing since the last: likelier on the back, less likely in the deepest sleep,
    // a closing throat likelier in REM and an effort that stops less likely there.
    if (st.apneaRow >= 0) {
      const which = run.apneas.columns.kind[st.apneaRow]!;
      const closed = which !== APNEA.central && which !== APNEA.centralHypopnea;
      if (closed && apnea.heldOpen >= 1) {
        endApnea(t + 0.001, 0);
      } else if (st.apneaEnd < t + 1) {
        const time = clamp(st.apneaEnd, t + 0.001, t + 0.999);
        const arouses = t >= st.lastArousalEnd && uniform(draws, t, D.apneaArouses) < apnea.arouses;
        endApnea(time, arouses ? 1 : 0);
        if (arouses) arouse(time, t, CAUSE.breathing, true);
      }
    } else if ((apnea.perHour > 0 || apnea.centralPerHour > 0) && t >= st.lastApneaEnd + apnea.gap && t >= st.lastArousalEnd) {
      const lying = st.position === BACK ? apnea.onBack : 1;
      const deep = st.hidden === REM ? 1 : 1 + (apnea.inDeep - 1) * smoothstep(0.45, 0.8, st.depth);
      const closes = (apnea.perHour / 3600) * (1 - apnea.heldOpen) * (st.hidden === REM ? apnea.inRem : deep) * lying;
      const stops = (apnea.centralPerHour / 3600) * (st.hidden === REM ? apnea.centralInRem : deep) * lying;
      const drawn = uniform(draws, t, D.apnea);
      if (drawn < closes + stops) beginApnea(t + 0.001 + 0.998 * uniform(draws, t, D.apneaOffset), t, drawn >= closes);
    }

    // Leg movements in runs: the next of a run that is under way, or the first of a new one, in NREM sleep.
    if (st.plmLeft > 0) {
      if (st.hidden === REM) st.plmLeft = 0;
      else if (st.plmNext < t + 1) {
        make(ACT.kick, clamp(st.plmNext, t + 0.001, t + 0.999), t);
        st.plmLeft -= 1;
        st.plmNext += clamp(lognormal(periodic.interval, periodic.intervalSpread, t, D.plmInterval), periodic.closest, periodic.furthest);
      }
    } else if (periodic.perHour > 0 && st.hidden === NREM) {
      const deep = 1 + (periodic.inDeep - 1) * smoothstep(0.45, 0.8, st.depth);
      if (uniform(draws, t, D.plmRun) < (periodic.perHour / 3600) * deep) {
        st.plmLeft = Math.max(periodic.fewest, Math.round(lognormal(periodic.inRun, periodic.inRunSpread, t, D.plmCount)));
        st.plmNext = t + 1 + uniform(draws, t, D.plmOffset);
      }
    }

    // A dream acted out: in REM sleep a limb jerks, or the sleeper talks.
    if (st.hidden === REM && (limb.remPerHour > 0 || talking.remPerHour > 0)) {
      const time = t + 0.001 + 0.998 * uniform(draws, t, D.remActOffset);
      // The sleeper sleeps on through it: what is acted out belongs to the dream.
      if (uniform(draws, t, D.remLimb) < limb.remPerHour / 3600) make(ACT.kick, time, t, true);
      else if (uniform(draws, t, D.remTalk) < talking.remPerHour / 3600) make(ACT.talk, time, t, true);
    }

    // An arousal out of deep sleep that does not reach the cortex: the body rouses, and nothing here touches the
    // depth of sleep, so the slow waves go on through it. It ends by itself, now and then with the sleeper awake.
    if (st.partialOpen) {
      if (st.partialEnd < t + 1) {
        st.partialOpen = 0;
        if (st.hidden !== WAKE && uniform(draws, t, D.partialWakes) < partial.wakes) {
          const length = clamp(lognormal(arousal.seconds, arousal.secondsSpread, t, D.arousalSeconds), arousal.shortest, arousal.longest);
          awaken(clamp(st.partialEnd, t + 0.001, t + 0.999), t, CAUSE.parasomnia, length, true);
        }
      }
    } else if (partial.perHour > 0 && st.hidden === NREM && st.depth >= partial.fromDepth && t >= st.partialEnd + partial.gap) {
      if (uniform(draws, t, D.partial) < partial.perHour / 3600) {
        const start = t + 0.001 + 0.998 * uniform(draws, t, D.partialOffset);
        const length = clamp(lognormal(partial.seconds, partial.secondsSpread, t, D.partialSeconds), partial.shortest, partial.longest);
        addEvent(run.partials, { start, duration: length, kind: uniform(draws, t, D.partialKind) < partial.terrors ? 1 : 0 });
        st.partialEnd = start + length;
        st.partialOpen = 1;
      }
    }

    for (; call < calls.length && calls[call]!.second === t; call += 1) hear(calls[call]!, t);
    for (; doing < doings.length && doings[doing]!.second === t; doing += 1) act(doings[doing]!, t);
  }

  // The night ends with whatever was under way still open: close it at the last second.
  if (st.apneaRow >= 0) run.apneas.columns.duration[st.apneaRow] = seconds - run.apneas.columns.start[st.apneaRow]!;
  if (st.bout >= 0) run.wakeBouts.columns.duration[st.bout] = seconds - st.wakeStart;
  if (st.episode >= 0) run.nremEpisodes.columns.duration[st.episode] = seconds - st.episodeStart;
  if (st.remRow >= 0) run.remPeriods.columns.duration[st.remRow] = seconds - st.remStart;
  // Anything that would have begun exactly as the night ended did not happen.
  for (const table of [run.wakeBouts, run.nremEpisodes, run.remPeriods] as EventTable<'start'>[]) {
    while (table.count > 0 && table.columns.start[table.count - 1]! >= seconds) table.count -= 1;
  }
  return run;
}
