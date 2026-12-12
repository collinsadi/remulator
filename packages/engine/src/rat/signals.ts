// A rat's signals through its day, as an implant's screws and wires pick them up before its
// amplifier: the cortex under a frontal and a parietal screw, each against a quiet reference far
// away; the hippocampus's theta, heard through the cortex above it; and the muscles of the neck,
// between two wires in them.
//
// They are made four seconds at a time (a block is an epoch) from noise keyed by the day's seed and
// by the sample's place in the day, as the person's cortex is (see synth/background.ts): any stretch
// can be made on its own and agrees with any other that overlaps it. Each state has a background of
// its own, shaped from the same noise, and where the state changes one background gives way to the
// next over half a second. The theta of the hippocampus is one rhythm, heard at both screws. The
// spindles, the twitches and the heartbeats are added on top.

import { exp, PI, sin, smoothstep, TAU } from '../core/maths.ts';
import { normal, stream, STREAM } from '../core/rng.ts';
import { cortex as cp, neck as np, spindles as sp, theta as tp } from '../params/rat.ts';
import { NREM, REM, WAKE } from '../score/drivers.ts';
import { overlapping } from '../score/table.ts';
import {
  BIN_HZ,
  BINS,
  binGain,
  BLOCK,
  compact,
  FADE,
  FADE_IN,
  FS,
  noiseSpectrum,
  toSignal,
  type NoiseSpectrum
} from '../synth/background.ts';
import { muscleNoise } from '../synth/body-sources.ts';
import { spindleAt } from '../synth/waveforms.ts';
import type { RatDay } from './day.ts';
import { beatsBetween, ratEvents, type RatEvents } from './events.ts';

/** Samples a second of every signal. */
export const RAT_FS = FS;
/** Samples in a block: four seconds, an epoch. */
export const RAT_BLOCK = BLOCK;

export interface RatBlock {
  /** The cortex under the frontal screw, in microvolts against a quiet reference far away. */
  frontal: Float32Array;
  /** The cortex under the parietal screw, the same way. */
  parietal: Float32Array;
  /** The neck's muscles, in microvolts between the two wires. */
  neck: Float32Array;
}

/** What a scorer reads of one second of a rat's recording, as the signals are made. */
export interface RatSecond {
  /** The spread of the neck's activity, before its twitches and the heartbeat, in microvolts. */
  tone: number;
  /** The power the parietal screw's signal is made with at 0.5 to 4 Hz, the slow waves' band, in µV². */
  slow: number;
  /** The same at 6 to 9 Hz, theta's band. */
  theta: number;
}

export interface RatSignals {
  readonly day: RatDay;
  readonly events: RatEvents;
  /** How many blocks the day holds. */
  readonly blocks: number;
  /** The signals over block `index`: BLOCK samples of each, from `index` times four seconds. */
  block(index: number): RatBlock;
  /** What a scorer reads of second `at`, without making the signals. */
  second(at: number): RatSecond;
}

/** The bands a scorer reads at the parietal screw: the slow waves' and theta's, in hertz. */
export const RAT_SLOW_BAND = [0.5, 4] as const;
export const RAT_THETA_BAND = [6, 9] as const;

// The backgrounds: one for each kind of wake, REM, the intermediate stage, and NREM at each step of depth.
const QUIET = 0;
const ACTIVE = 1;
const REM_BASIS = 2;
const BETWEEN = 3;
const NREM_BASIS = 4;
const DEPTH_STEPS = 24;
/** How long one background takes to give way to the next where the state changes. */
const HALF_RAMP = 0.25;
const SPAN = BLOCK + FADE;
const SQRT_TAU = Math.sqrt(TAU);

// One heartbeat as the neck's wires pick it up: its R and S waves, each a smooth hump. When each
// comes after the beat (s), how wide it is (s) and how tall, as a share of the R wave.
const QRS: readonly (readonly [number, number, number])[] = [
  [0, 0.004, 1],
  [0.009, 0.004, -0.35]
];

interface Shaping {
  frontal: Float32Array;
  parietal: Float32Array;
  /** The hippocampus's theta, as the parietal screw hears it; null where there is none. */
  theta: Float32Array | null;
}

interface Mixed {
  frontal: Float32Array;
  parietal: Float32Array;
}

/** The background: flat at the lowest frequencies, falling off as the square of the frequency above the knee. */
function flat(hz: number, level: number, knee: number): number {
  const x = hz / knee;
  return level / (1 + x * x);
}

/** A hump of power about a frequency: `power` in all, spread with a standard deviation of `width`. */
function bump(hz: number, centre: number, width: number, power: number): number {
  const x = (hz - centre) / width;
  return (power / (width * SQRT_TAU)) * exp(-0.5 * x * x);
}

/** Nothing at the very lowest frequencies, which any recording removes, nor near the top of what the noise carries. */
function ends(hz: number): number {
  return smoothstep(0.05, 0.4, hz) * (1 - smoothstep(56, 63, hz));
}

/** The level and the knee of a background: wake's, or sleep's. */
function backgroundOf(basis: number): [number, number] {
  return basis === QUIET || basis === ACTIVE ? [cp.flatWake, cp.kneeWake] : [cp.flatSleep, cp.kneeSleep];
}

/** A rat's signals through its day. */
export function createRatSignals(day: RatDay): RatSignals {
  const events = ratEvents(day);
  const seed = day.seed;
  const frontalNoise = stream(seed, STREAM.ratCortex, 0);
  const parietalNoise = stream(seed, STREAM.ratCortex, 1);
  const thetaNoise = stream(seed, STREAM.ratCortex, 2);
  const muscle = stream(seed, STREAM.ratMuscle, 0);
  const moving = stream(seed, STREAM.ratMuscle, 1);
  const blocks = Math.ceil((day.seconds * FS) / BLOCK);
  const last = day.seconds - 1;

  // ---------------------------------------------------------------- the shaping of each background

  const shapings = new Map<number, Shaping>();
  function shapingFor(basis: number): Shaping {
    const known = shapings.get(basis);
    if (known) return known;
    const frontal = new Float32Array(BINS);
    const parietal = new Float32Array(BINS);
    const hasTheta = basis === ACTIVE || basis === REM_BASIS || basis === BETWEEN;
    const theta = hasTheta ? new Float32Array(BINS) : null;
    const depth = basis >= NREM_BASIS ? (basis - NREM_BASIS) / DEPTH_STEPS : 0;
    const [level, knee] = backgroundOf(basis);
    const back = cp.deltaBack * cp.deltaBack;
    for (let m = 0; m < BINS; m += 1) {
      const hz = m * BIN_HZ;
      const edge = ends(hz);
      const background = flat(hz, level, knee);
      const delta = depth > 0 ? bump(hz, cp.deltaHz, cp.deltaWidth, cp.deltaPower * depth) : 0;
      frontal[m] = binGain(background + delta) * edge;
      parietal[m] = binGain(background + delta * back) * edge;
      if (theta) {
        const power = basis === ACTIVE ? tp.wakePower : basis === REM_BASIS ? tp.remPower : tp.remPower * tp.intermediate;
        theta[m] = binGain(bump(hz, basis === ACTIVE ? tp.wakeHz : tp.remHz, tp.width, power)) * edge;
      }
    }
    compact(frontal);
    compact(parietal);
    if (theta) compact(theta);
    const made = { frontal, parietal, theta };
    shapings.set(basis, made);
    return made;
  }

  /** The power of the parietal screw's background in the slow waves' band and in theta's, as it is shaped. */
  const bands = new Map<number, { slow: number; theta: number }>();
  function bandsOf(basis: number): { slow: number; theta: number } {
    const known = bands.get(basis);
    if (known) return known;
    const depth = basis >= NREM_BASIS ? (basis - NREM_BASIS) / DEPTH_STEPS : 0;
    const [level, knee] = backgroundOf(basis);
    const back = cp.deltaBack * cp.deltaBack;
    const thetaPower =
      basis === ACTIVE ? tp.wakePower : basis === REM_BASIS ? tp.remPower : basis === BETWEEN ? tp.remPower * tp.intermediate : 0;
    const thetaHz = basis === ACTIVE ? tp.wakeHz : tp.remHz;
    let slow = 0;
    let theta = 0;
    for (let m = 0; m < BINS; m += 1) {
      const hz = m * BIN_HZ;
      const inSlow = hz >= RAT_SLOW_BAND[0] && hz < RAT_SLOW_BAND[1];
      const inTheta = hz >= RAT_THETA_BAND[0] && hz < RAT_THETA_BAND[1];
      if (!inSlow && !inTheta) continue;
      let density = flat(hz, level, knee);
      if (depth > 0) density += bump(hz, cp.deltaHz, cp.deltaWidth, cp.deltaPower * depth) * back;
      if (thetaPower > 0) density += bump(hz, thetaHz, tp.width, thetaPower);
      const edge = ends(hz);
      const power = density * edge * edge * BIN_HZ;
      if (inSlow) slow += power;
      else theta += power;
    }
    const made = { slow, theta };
    bands.set(basis, made);
    return made;
  }

  // ---------------------------------------------------------------- which background, when

  /** The step of depth the NREM of a block is made at: its mean depth, over its seconds and one on each side. */
  function stepOf(block: number): number {
    let sum = 0;
    let n = 0;
    for (let t = block * 4 - 1; t <= block * 4 + 4; t += 1) {
      const at = clampSecond(t);
      if (day.hidden[at] !== NREM) continue;
      sum += day.depth[at]!;
      n += 1;
    }
    return n > 0 ? Math.round((DEPTH_STEPS * sum) / n) : 0;
  }

  function clampSecond(t: number): number {
    return t < 0 ? 0 : t > last ? last : t;
  }

  function basisAt(second: number, step: number): number {
    const at = clampSecond(second);
    const state = day.hidden[at]!;
    if (state === WAKE) return day.longWake[at] === 1 ? ACTIVE : QUIET;
    if (state === REM) return REM_BASIS;
    return day.intermediate[at] === 1 ? BETWEEN : NREM_BASIS + Math.min(DEPTH_STEPS, step);
  }

  // ---------------------------------------------------------------- one block, before the hand-over

  const noises = new Map<number, { frontal: NoiseSpectrum; parietal: NoiseSpectrum; theta: NoiseSpectrum | null }>();
  function noiseOf(block: number, needTheta: boolean): { frontal: NoiseSpectrum; parietal: NoiseSpectrum; theta: NoiseSpectrum | null } {
    let known = noises.get(block);
    if (!known) {
      const frontal = noiseSpectrum(frontalNoise, block);
      const own = noiseSpectrum(parietalNoise, block);
      // The parietal screw's noise shares a part with the frontal's, in proportion to how alike the two are.
      const rest = Math.sqrt(1 - cp.alike * cp.alike);
      const re = new Float64Array(BINS);
      const im = new Float64Array(BINS);
      for (let m = 0; m < BINS; m += 1) {
        re[m] = cp.alike * frontal.re[m]! + rest * own.re[m]!;
        im[m] = cp.alike * frontal.im[m]! + rest * own.im[m]!;
      }
      known = { frontal, parietal: { re, im }, theta: null };
      noises.set(block, known);
      if (noises.size > 4) noises.delete(noises.keys().next().value!);
    }
    if (needTheta && !known.theta) {
      known.theta = noiseSpectrum(thetaNoise, block);
    }
    return known;
  }

  const shapedRe = new Float64Array(BINS);
  const shapedIm = new Float64Array(BINS);
  const made = [new Float32Array(SPAN), new Float32Array(SPAN), new Float32Array(SPAN)] as const;
  /** Noise shaped and brought back as a signal, into one of three buffers that are used again. */
  function shaped(noise: NoiseSpectrum, gain: Float32Array, into: 0 | 1 | 2): Float32Array {
    for (let m = 0; m < BINS; m += 1) {
      shapedRe[m] = gain[m]! * noise.re[m]!;
      shapedIm[m] = gain[m]! * noise.im[m]!;
    }
    return toSignal(shapedRe, shapedIm, made[into]);
  }

  /**
   * The cortex of a block as its own backgrounds make it, over the block and the half second that
   * runs on into the next: each sample from the backgrounds of the states around it.
   */
  const mixes = new Map<number, Mixed>();
  function mixedOf(block: number): Mixed {
    const known = mixes.get(block);
    if (known) return known;
    const step = stepOf(block);
    const first = block * 4 - 1;
    const bases: number[] = [];
    for (let t = first; t <= block * 4 + 5; t += 1) bases.push(basisAt(t, step));

    // How much of each background is heard at each sample.
    const weights = new Map<number, Float32Array>();
    const weight = (basis: number): Float32Array => {
      let w = weights.get(basis);
      if (!w) {
        w = new Float32Array(SPAN);
        weights.set(basis, w);
      }
      return w;
    };
    for (let n = 0; n < SPAN; n += 1) {
      const t = (block * BLOCK + n) / FS;
      const second = Math.floor(t);
      const within = t - second;
      const here = bases[second - first]!;
      let other = -1;
      let share = 0;
      if (within < HALF_RAMP) {
        const before = bases[second - 1 - first]!;
        if (before !== here) {
          other = before;
          share = 1 - smoothstep(-HALF_RAMP, HALF_RAMP, within);
        }
      } else if (within > 1 - HALF_RAMP) {
        const after = bases[second + 1 - first]!;
        if (after !== here) {
          other = after;
          share = smoothstep(1 - HALF_RAMP, 1 + HALF_RAMP, within);
        }
      }
      weight(here)[n] += 1 - share;
      if (other >= 0) weight(other)[n] += share;
    }

    const needTheta = [...weights.keys()].some((basis) => shapingFor(basis).theta !== null);
    const noise = noiseOf(block, needTheta);
    const frontal = new Float32Array(SPAN);
    const parietal = new Float32Array(SPAN);
    for (const [basis, w] of weights) {
      const shaping = shapingFor(basis);
      const f = shaped(noise.frontal, shaping.frontal, 0);
      const p = shaped(noise.parietal, shaping.parietal, 1);
      const th = shaping.theta && noise.theta ? shaped(noise.theta, shaping.theta, 2) : null;
      for (let n = 0; n < SPAN; n += 1) {
        const share = w[n]!;
        if (share === 0) continue;
        const rhythm = th ? th[n]! : 0;
        frontal[n] += share * (f[n]! + tp.front * rhythm);
        parietal[n] += share * (p[n]! + rhythm);
      }
    }
    const mixed = { frontal, parietal };
    mixes.set(block, mixed);
    if (mixes.size > 4) mixes.delete(mixes.keys().next().value!);
    return mixed;
  }

  // ---------------------------------------------------------------- the neck

  /** The spread of the neck's activity in a second, before its twitches. */
  function toneOf(second: number): number {
    const at = clampSecond(second);
    const state = day.hidden[at]!;
    if (state === NREM) return np.nrem;
    if (state === REM) return np.rem;
    if (day.longWake[at] !== 1) return np.quiet;
    // A rat up and about moves more in one second than in the next; the mean stays as given.
    return np.active * exp(np.moving * normal(moving, at) - 0.5 * np.moving * np.moving);
  }

  function neckOf(block: number): Float32Array {
    const out = new Float32Array(BLOCK);
    muscleNoise(muscle, block, out);
    const from = (block * BLOCK) / FS;
    const to = from + BLOCK / FS;
    // The tone, from one second's middle to the next, and the twitches on it.
    const [first, end] = overlapping(events.twitches, from, to);
    const { start, duration, size } = events.twitches.columns;
    const firstSecond = Math.floor(from - 0.5);
    const tones: number[] = [];
    for (let t = firstSecond; t <= Math.floor(to - 0.5) + 1; t += 1) tones.push(toneOf(t));
    for (let n = 0; n < BLOCK; n += 1) {
      const t = from + n / FS;
      const second = Math.floor(t - 0.5);
      const x = t - 0.5 - second;
      let level = tones[second - firstSecond]! * (1 - x) + tones[second + 1 - firstSecond]! * x;
      for (let i = first; i < end; i += 1) {
        const since = t - start[i]!;
        if (since <= 0 || since >= duration[i]!) continue;
        const s = sin((PI * since) / duration[i]!);
        level += size[i]! * s * s;
      }
      out[n] = out[n]! * level;
    }
    // The heartbeat, which shows where the neck is slack.
    for (const beat of beatsBetween(day, events, from - 0.05, to + 0.05)) {
      for (const [after, width, height] of QRS) {
        const centre = beat + after;
        const a = Math.max(0, Math.floor((centre - 4 * width - from) * FS));
        const b = Math.min(BLOCK, Math.ceil((centre + 4 * width - from) * FS));
        for (let n = a; n < b; n += 1) {
          const x = (from + n / FS - centre) / width;
          out[n] = out[n]! + np.heart * height * exp(-0.5 * x * x);
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- a block

  function block(index: number): RatBlock {
    if (!Number.isInteger(index) || index < 0 || index >= blocks) throw new RangeError(`No block ${index} in a day of ${blocks}.`);
    const mixed = mixedOf(index);
    const frontal = mixed.frontal.slice(0, BLOCK);
    const parietal = mixed.parietal.slice(0, BLOCK);
    if (index > 0) {
      // The block before runs on into this one: the two are cross-faded over the first half second.
      const before = mixedOf(index - 1);
      for (let n = 0; n < FADE; n += 1) {
        const w = FADE_IN[n]!;
        frontal[n] = w * frontal[n]! + (1 - w) * before.frontal[BLOCK + n]!;
        parietal[n] = w * parietal[n]! + (1 - w) * before.parietal[BLOCK + n]!;
      }
    }

    // The spindles, largest at the front.
    const from = (index * BLOCK) / FS;
    const to = from + BLOCK / FS;
    const [first, end] = overlapping(events.spindles, from, to);
    const { start, duration, hz, size, phase } = events.spindles.columns;
    for (let i = first; i < end; i += 1) {
      const a = Math.max(0, Math.floor((start[i]! - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((start[i]! + duration[i]! - from) * FS));
      for (let n = a; n < b; n += 1) {
        const value = size[i]! * spindleAt(from + n / FS - start[i]!, duration[i]!, hz[i]!, 0, phase[i]!);
        frontal[n] = frontal[n]! + value;
        parietal[n] = parietal[n]! + sp.back * value;
      }
    }
    return { frontal, parietal, neck: neckOf(index) };
  }

  function second(at: number): RatSecond {
    if (!Number.isInteger(at) || at < 0 || at > last) throw new RangeError(`No second ${at} in a day of ${day.seconds}.`);
    const { slow, theta } = bandsOf(basisAt(at, stepOf(Math.floor(at / 4))));
    return { tone: toneOf(at), slow, theta };
  }

  return { day, events, blocks, block, second };
}
