// The sources outside the cortex: where the eyes point, what each muscle is doing, the heart's
// electrical cycle, the breath. Each is given over one block of the night, from the score alone,
// so any block can be made on its own.

import { clamp, cos, exp, sin, smoothstep, TAU } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { fillNoise, stream, STREAM, uniform, type Stream } from '../core/rng.ts';
import { grinding as grindParams, talking as talkParams } from '../params/acts.ts';
import { snore as snoreParams } from '../params/breathing.ts';
import { blood, eyes as ey, muscle as mu, pickup } from '../params/events.ts';
import { ACT, ASKED, WAKE } from '../score/drivers.ts';
import { EYE } from '../score/eyes.ts';
import type { Score } from '../score/score.ts';
import { firstFrom, overlapping } from '../score/table.ts';
import { BLOCK, FS } from './background.ts';

/** Samples a second of the slow sources: breathing. */
export const SLOW_FS = 32;
/** Slow samples in a block. */
export const SLOW_BLOCK = (BLOCK / FS) * SLOW_FS;

// ---------------------------------------------------------------- the eyes

export interface Gaze {
  /** Degrees to the sleeper's right. */
  h: Float32Array;
  /** Degrees upward. */
  v: Float32Array;
  /** How far the lids are into a blink, 0 to 1. */
  blink: Float32Array;
}

/** How long an eye movement is still felt in where the eyes point. By then the slowest drift back has run out. */
const GAZE_MEMORY = 60;

/** Where the eyes point at one moment: [degrees right, degrees up, blink]. Both eyes move together. */
export function gazeAt(score: Score, time: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const table = score.eyes;
  const { start, duration, kind, dx, dy } = table.columns;
  let h = 0;
  let v = 0;
  let blink = 0;
  const first = firstFrom(table, time - GAZE_MEMORY);
  for (let i = first; i < table.count && start[i]! < time; i += 1) {
    const since = time - start[i]!;
    const length = duration[i]!;
    if (kind[i] === EYE.blink) {
      if (since < length) {
        const s = sin((TAU / 2) * (since / length));
        blink = Math.max(blink, s * s);
      }
      continue;
    }
    // The eyes swing to the new place, then drift back toward the middle.
    const reached = since >= length ? 1 : smoothstep(0, length, since);
    const drift = kind[i] === EYE.rapid ? ey.returnSeconds : kind[i] === EYE.roll ? 5 : 3;
    const held = since > length ? exp(-(since - length) / drift) : 1;
    h += dx[i]! * reached * held;
    v += dy[i]! * reached * held;
  }
  out[0] = clamp(h, -45, 45);
  out[1] = clamp(v, -35, 35);
  out[2] = blink;
  return out;
}

/**
 * Where the eyes point over a block: `gazeAt` at every sample, worked out event by event so that
 * the slow drift back after each movement costs one multiplication a sample.
 */
export function gazeBlock(score: Score, index: number): Gaze | null {
  const from = (index * BLOCK) / FS;
  const table = score.eyes;
  const [first, end] = overlapping(table, from - GAZE_MEMORY, from + BLOCK / FS);
  // A block with no eye movement near it is still.
  if (first === end) return null;
  const h = new Float32Array(BLOCK);
  const v = new Float32Array(BLOCK);
  const blink = new Float32Array(BLOCK);
  const { start, duration, kind, dx, dy } = table.columns;
  const dt = 1 / FS;
  for (let i = Math.max(0, firstFrom(table, from - GAZE_MEMORY)); i < end; i += 1) {
    const begins = start[i]!;
    const length = duration[i]!;
    // The first sample that falls after the event has begun.
    const a = Math.max(0, Math.floor((begins - from) * FS) + 1);
    if (kind[i] === EYE.blink) {
      const b = Math.min(BLOCK, Math.ceil((begins + length - from) * FS));
      for (let n = a; n < b; n += 1) {
        const s = sin((TAU / 2) * ((from + n * dt - begins) / length));
        if (s * s > blink[n]!) blink[n] = s * s;
      }
      continue;
    }
    const drift = kind[i] === EYE.rapid ? ey.returnSeconds : kind[i] === EYE.roll ? 5 : 3;
    const fade = exp(-dt / drift);
    let held = -1;
    // The last sample at which the movement is still remembered.
    const b = Math.min(BLOCK, Math.floor((begins + GAZE_MEMORY - from) * FS) + 1);
    for (let n = a; n < b; n += 1) {
      const since = from + n * dt - begins;
      let share: number;
      if (since < length) share = smoothstep(0, length, since);
      else {
        held = held < 0 ? exp(-(since - length) / drift) : held * fade;
        share = held;
      }
      h[n] = h[n]! + dx[i]! * share;
      v[n] = v[n]! + dy[i]! * share;
    }
  }
  for (let n = 0; n < BLOCK; n += 1) {
    h[n] = clamp(h[n]!, -45, 45);
    v[n] = clamp(v[n]!, -35, 35);
  }
  return { h, v, blink };
}

// ---------------------------------------------------------------- what the body does in sleep

/**
 * How far an act of the body has got at a moment: from 0, not at all, to 1, in full. `since` is
 * how long ago it began and `length` how long it lasts. A limb moves at once and is let go
 * slowly. A jaw that grinds waits a moment, then closes and rests in turn. A mouth that talks
 * opens and closes with its syllables. The muscles' activity and the body that is drawn both
 * follow it, so that what is seen is what is recorded.
 */
export function actAt(kind: number, since: number, length: number): number {
  if (since < 0 || since > length) return 0;
  if (kind === ACT.kick) return smoothstep(0, 0.12, since) * (1 - smoothstep(length - Math.min(0.6, length / 2), length, since));
  if (kind === ACT.grind) {
    const closing = since - grindParams.jawAfter;
    if (closing < 0) return 0;
    const within = closing * grindParams.hz - Math.floor(closing * grindParams.hz);
    const worked = grindParams.burstShare;
    return smoothstep(0, 0.08, within) * (1 - smoothstep(worked - 0.08, worked, within));
  }
  const opens = 0.6 + 0.4 * Math.abs(sin((TAU / 2) * talkParams.syllablesHz * since));
  return opens * smoothstep(0, 0.15, since) * (1 - smoothstep(length - 0.25, length, since));
}

// ---------------------------------------------------------------- muscle

/** The muscles the engine models, by number. */
export const MUSCLE = { chin: 0, leftLeg: 1, rightLeg: 2, forehead: 3, leftTemple: 4, rightTemple: 5, leftNeck: 6, rightNeck: 7 } as const;
export const MUSCLES = 8;

// The colour of muscle noise: broad, most of it between 20 and 110 Hz. A short filter, fixed for
// good, so the noise of any stretch needs only a few samples before it.
const TAPS = 33;
const MUSCLE_FILTER = (() => {
  const taps = new Float64Array(TAPS);
  const middle = (TAPS - 1) / 2;
  const low = 22 / FS;
  const high = 112 / FS;
  let power = 0;
  for (let k = 0; k < TAPS; k += 1) {
    const x = k - middle;
    // The difference of two low-pass filters, under a window that tapers its ends.
    const pass = x === 0 ? 2 * (high - low) : (sin(TAU * high * x) - sin(TAU * low * x)) / ((TAU / 2) * x);
    const window = 0.54 - 0.46 * cos((TAU * k) / (TAPS - 1));
    taps[k] = pass * window;
    power += taps[k]! * taps[k]!;
  }
  // Scaled so that white noise of spread 1 comes out with spread 1.
  const scale = 1 / Math.sqrt(power);
  for (let k = 0; k < TAPS; k += 1) taps[k] = taps[k]! * scale;
  return taps;
})();

const noiseScratch = new Float64Array(BLOCK + TAPS - 1);

/** Muscle noise of spread 1 over a block. */
export function muscleNoise(s: Stream, index: number, out: Float32Array): void {
  fillNoise(s, index * BLOCK - (TAPS - 1), noiseScratch);
  for (let n = 0; n < BLOCK; n += 1) {
    let sum = 0;
    for (let k = 0; k < TAPS; k += 1) sum += MUSCLE_FILTER[k]! * noiseScratch[n + k]!;
    out[n] = sum;
  }
}

/** How much tone each muscle holds, as a share of the chin's. */
const MUSCLE_SHARE = [1, pickup.leg, pickup.leg, pickup.forehead, pickup.temple, pickup.temple, pickup.neck, pickup.neck];

/** How much of a clench of the jaw each muscle takes, as a share of the temples'. */
const CLENCH_SHARE = [0.8, 0, 0, 0.2, 1, 1, 0.15, 0.15];
/** How much of a sleeper's talk each muscle takes, as a share of the chin's. */
const TALK_SHARE = [1, 0, 0, 0.1, 0.3, 0.3, 0.2, 0.2];
/** How much of a limb's movement the other leg shows, as a share of the one that moves. */
const OTHER_LEG = 0.12;

/** The activity of one muscle over a block, in microvolts at an electrode over it. */
export function muscleBlock(score: Score, which: number, index: number): Float32Array {
  const out = new Float32Array(BLOCK);
  muscleNoise(stream(score.config.seed, STREAM.muscleNoise, which), index, out);
  const from = (index * BLOCK) / FS;
  const to = from + BLOCK / FS;
  const last = score.seconds - 1;
  const tone = score.tracks.tone;
  const share = MUSCLE_SHARE[which]!;
  const run = score.drivers;

  // The steady tone. The tone of a second is reached over that second, from the tone of the second
  // before, so that a sample never depends on a second that has not begun.
  const level = new Float32Array(BLOCK);
  for (let n = 0; n < BLOCK; n += 1) {
    const time = from + n / FS;
    const t = Math.min(last, Math.floor(time));
    const before = Math.max(0, t - 1);
    const now = time - Math.floor(time);
    level[n] = share * (tone[before]! * (1 - now) + tone[t]! * now);
  }

  // Twitches of REM show at the chin and, smaller, in the limbs.
  if (which <= MUSCLE.rightLeg) {
    const table = score.twitches;
    const [first, end] = overlapping(table, from, to);
    for (let i = first; i < end; i += 1) {
      const start = table.columns.start[i]!;
      const length = table.columns.duration[i]!;
      const size = table.columns.strength[i]! * (which === MUSCLE.chin ? 1 : 0.5);
      const a = Math.max(0, Math.ceil((start - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((start + length - from) * FS));
      for (let n = a; n < b; n += 1) {
        const s = sin((TAU / 2) * ((from + n / FS - start) / length));
        level[n] = level[n]! + size * s;
      }
    }
  }

  // A clench of the jaw, when an awake sleeper is asked for one: the muscles of the temples most,
  // the chin with them, the forehead and the neck a little.
  if (CLENCH_SHARE[which]! > 0) {
    const table = run.asked;
    const [first, end] = overlapping(table, from - mu.clenchSeconds - 1, to);
    for (let i = first; i < end; i += 1) {
      const asked = table.columns.start[i]!;
      if (table.columns.kind[i] !== ASKED.clench || run.hidden[Math.floor(asked)] !== WAKE) continue;
      const start = asked + ey.askedDelay;
      const stop = start + mu.clenchSeconds;
      for (let n = 0; n < BLOCK; n += 1) {
        const time = from + n / FS;
        const strength = smoothstep(start, start + 0.15, time) * (1 - smoothstep(stop - 0.25, stop, time));
        if (strength > 0) level[n] = level[n]! + mu.clench * CLENCH_SHARE[which]! * strength;
      }
    }
  }

  // What the body does in sleep: a leg that moves shows in that leg, a jaw that grinds in the muscles that
  // close it, a sleeper who talks at the chin. Each is as high as its row says, through the shape of the act.
  {
    const table = run.acts;
    const [first, end] = overlapping(table, from, to);
    for (let i = first; i < end; i += 1) {
      const [kind, start, length] = [table.columns.kind[i]!, table.columns.start[i]!, table.columns.duration[i]!];
      const moved = table.columns.side[i]! < 0 ? MUSCLE.leftLeg : MUSCLE.rightLeg;
      const legs = which === moved ? 1 : which === MUSCLE.leftLeg || which === MUSCLE.rightLeg ? OTHER_LEG : 0;
      const takes = kind === ACT.kick ? legs : (kind === ACT.grind ? CLENCH_SHARE : TALK_SHARE)[which]!;
      if (takes <= 0) continue;
      const a = Math.max(0, Math.ceil((start - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((start + length - from) * FS));
      for (let n = a; n < b; n += 1) level[n] = level[n]! + table.columns.strength[i]! * takes * actAt(kind, from + n / FS - start, length);
    }
  }

  // A body movement drives every muscle hard for as long as it lasts.
  {
    const table = run.moves;
    const [first, end] = overlapping(table, from - 1, to);
    for (let i = first; i < end; i += 1) {
      const start = table.columns.start[i]!;
      const stop = start + table.columns.duration[i]!;
      for (let n = 0; n < BLOCK; n += 1) {
        const time = from + n / FS;
        const strength = smoothstep(start, start + 0.3, time) * (1 - smoothstep(stop - 0.5, stop + 0.5, time));
        if (strength > 0) level[n] = level[n]! + mu.moveMicrovolts * strength * (which === MUSCLE.chin ? 1 : 0.8);
      }
    }
  }

  // A body that is roused out of deep sleep moves: every muscle works, in swells of a few seconds.
  {
    const table = run.partials;
    const [first, end] = overlapping(table, from - 1, to);
    for (let i = first; i < end; i += 1) {
      const start = table.columns.start[i]!;
      const stop = start + table.columns.duration[i]!;
      const draws = stream(score.config.seed, STREAM.muscle);
      for (let n = 0; n < BLOCK; n += 1) {
        const time = from + n / FS;
        const within = smoothstep(start, start + 0.5, time) * (1 - smoothstep(stop - 1, stop + 0.5, time));
        if (within <= 0) continue;
        const swell = 0.35 + 0.65 * smoothstep(-0.4, 0.9, wander(draws, time, 3, 40 + (which % 4)));
        level[n] = level[n]! + mu.moveMicrovolts * within * swell * (which === MUSCLE.chin ? 1 : 0.8);
      }
    }
  }

  for (let n = 0; n < BLOCK; n += 1) out[n] = out[n]! * level[n]!;
  return out;
}

// ---------------------------------------------------------------- the heart

// One heartbeat as five smooth waves: when each comes (as a share of the beat before and after the
// R wave), how wide it is, and how tall (in millivolts).
const WAVES: readonly (readonly [number, number, number])[] = [
  [-0.2, 0.025, 0.13], // P
  [-0.035, 0.008, -0.12], // Q
  [0, 0.0095, 1.15], // R
  [0.032, 0.009, -0.25], // S
  [0.27, 0.05, 0.3] // T
];

/** The heart's electrical cycle over a block, in millivolts, as a chest lead would show it. */
export function heartBlock(score: Score, index: number): Float32Array {
  const out = new Float32Array(BLOCK);
  const from = (index * BLOCK) / FS;
  const table = score.heartbeats;
  const { start, rr } = table.columns;
  const [first, end] = overlapping(table, from - 0.6, from + BLOCK / FS + 0.4);
  for (let i = Math.max(0, first - 1); i < Math.min(table.count, end + 1); i += 1) {
    const beat = start[i]!;
    // The T wave follows the R wave sooner when the heart beats faster.
    const stretch = Math.sqrt(clamp(rr[i]!, 0.4, 1.5));
    for (const [when, width, height] of WAVES) {
      const centre = beat + (when > 0.1 ? when * stretch : when);
      const a = Math.max(0, Math.floor((centre - 4 * width - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((centre + 4 * width - from) * FS));
      for (let n = a; n < b; n += 1) {
        const x = (from + n / FS - centre) / width;
        out[n] = out[n]! + height * exp(-0.5 * x * x);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the breath

export interface Breathing {
  /** Air moving in (positive) and out, in usual breaths a second. */
  flow: Float32Array;
  /** How far the belly is out above its resting level, as a share of a usual breath: the work of breathing, whether or not air moves. */
  volume: Float32Array;
  /** How far the chest is out, by the same measure. It goes with the belly, but against a closed throat, where it is drawn in. */
  chest: Float32Array;
}

/**
 * How full the chest is at one moment of a breath, as a share of how full that breath makes it.
 * `x` is how far through the breath, 0 to 1, and `inShare` the share of it spent breathing in.
 * Breathing in is a smooth swell; breathing out is passive, fast at first and then tailing off.
 * The belts read this, and a body that is drawn breathing is drawn by it.
 */
export function breathFullness(x: number, inShare: number): number {
  if (x < inShare) return (1 - cos((TAU / 2) * (x / inShare))) / 2;
  const left = Math.max(0, 1 - (x - inShare) / (1 - inShare));
  // u runs from 0 to 1 faster than the breath does, which puts most of the emptying early.
  const u = 1 - left * Math.sqrt(left) * Math.sqrt(Math.sqrt(left));
  return 1 - u * u * (3 - 2 * u);
}

/**
 * Flow and volume at one moment of a breath. `x` is how far through it, 0 to 1. The flow is the
 * rate of change of the volume, so the two always agree.
 */
function breathAt(x: number, seconds: number, inShare: number, depth: number, out: [number, number]): void {
  if (x < inShare) {
    const y = x / inShare;
    out[0] = (depth * (TAU / 4) * sin((TAU / 2) * y)) / (inShare * seconds);
  } else {
    const y = (x - inShare) / (1 - inShare);
    const left = 1 - y;
    const u = 1 - left * Math.sqrt(left) * Math.sqrt(Math.sqrt(left));
    out[0] = (-depth * 6 * u * (1 - u) * 1.75 * Math.sqrt(left) * Math.sqrt(Math.sqrt(left))) / ((1 - inShare) * seconds);
  }
  out[1] = depth * breathFullness(x, inShare);
}

/**
 * The flow of air at one moment of a breath of a usual size that moves all its air, in usual
 * breaths a second: in (positive) or out. `x` is how far through the breath, `seconds` how long it lasts.
 */
export function airflowAt(x: number, seconds: number, inShare: number): number {
  const at: [number, number] = [0, 0];
  breathAt(x, seconds, inShare, 1, at);
  return at[0];
}

export function breathingBlock(score: Score, index: number): Breathing {
  const flow = new Float32Array(SLOW_BLOCK);
  const volume = new Float32Array(SLOW_BLOCK);
  const chest = new Float32Array(SLOW_BLOCK);
  const from = (index * BLOCK) / FS;
  const table = score.breaths;
  const { start, duration, inShare, depth, air } = table.columns;
  const goesOut = table.columns.chest;
  let i = Math.max(0, firstFrom(table, from) - 1);
  const at: [number, number] = [0, 0];
  for (let n = 0; n < SLOW_BLOCK; n += 1) {
    const time = from + n / SLOW_FS;
    while (i + 1 < table.count && start[i + 1]! <= time) i += 1;
    if (table.count === 0 || time < start[i]!) continue;
    const x = (time - start[i]!) / duration[i]!;
    if (x >= 1) continue;
    breathAt(x, duration[i]!, inShare[i]!, depth[i]!, at);
    flow[n] = at[0] * air[i]!;
    volume[n] = at[1];
    chest[n] = at[1] * goesOut[i]!;
  }
  return { flow, volume, chest };
}

/** How loud a breath's snoring is at one moment of it, as a share of that breath's loudest: it sounds while air is drawn in. */
export function snoreAt(x: number, inShare: number): number {
  return x < inShare ? sin((TAU / 2) * (x / inShare)) : 0;
}

/**
 * The sound of snoring over one block, at the engine's rate, where 1 is snoring at its loudest.
 * Null while the sleeper makes none. The throat flutters at a pitch of its own for each breath,
 * and its sound is rich in overtones: three of them are made.
 */
export function snoreBlock(score: Score, index: number): Float32Array | null {
  const table = score.breaths;
  const { start, duration, inShare, snore } = table.columns;
  const from = (index * BLOCK) / FS;
  const to = from + BLOCK / FS;
  const draws = stream(score.config.seed, STREAM.breaths);
  const [lowest, highest] = snoreParams.hz;
  let out: Float32Array | null = null;
  for (let i = Math.max(0, firstFrom(table, from) - 1); i < table.count && start[i]! < to; i += 1) {
    const loud = snore[i]!;
    const sounds = inShare[i]! * duration[i]!;
    if (loud <= 0 || start[i]! + sounds <= from) continue;
    out ??= new Float32Array(BLOCK);
    const hz = lowest + (highest - lowest) * uniform(draws, Math.floor(start[i]!), 7);
    for (let n = Math.max(0, Math.ceil((start[i]! - from) * FS)); n < BLOCK; n += 1) {
      const since = from + n / FS - start[i]!;
      if (since >= sounds) break;
      const turn = hz * since;
      const phase = TAU * (turn - Math.floor(turn));
      const flutter = (sin(phase) + 0.55 * sin(2 * phase + 1) + 0.3 * sin(3 * phase + 2)) / 1.85;
      out[n] = loud * sin((TAU / 2) * (since / sounds)) * flutter;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the blood

/**
 * Oxygen in the blood at a whole second, in percent, as a fingertip reads it. A healthy sleeper:
 * steady in the high nineties, a little lower asleep than awake, drifting by half a point over
 * minutes. Breathing that stops takes it down, a while after the breath stopped.
 */
export function oxygenAt(score: Score, second: number): number {
  const t = clamp(second, 0, score.seconds - 1);
  const asleep = score.drivers.hidden[t] === WAKE ? 0 : 1;
  const drift = wander(stream(score.config.seed, STREAM.blood), second, 400);
  return clamp(blood.awake - blood.asleepDrop * asleep + blood.wander * drift - score.oxygenDips[t]!, 50, 100);
}
