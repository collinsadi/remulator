// From the engine's own rate to a device's.
//
// The sources are made 256 times a second. Some devices sample at another rate: 250 times a
// second, or 128. A sample of the device is a weighted sum of the engine's samples round its own
// moment, with weights that also keep out what the lower rate cannot carry. A block of the night
// starts on a whole sample at every rate, so the weights of a block are the same for every block,
// and a stretch reached by a jump is resampled exactly as it is when played through.
//
// A device's own clock runs a little fast or slow. Counted by that clock, a sample falls at a
// moment that slides against the engine's samples through the night, and its weights are found
// for where it falls: from a table of the same weights at 256 places between two samples, joined
// by straight lines. A sample still depends only on its own number, so a jump still equals playing.

import { sin, TAU } from '../core/maths.ts';
import { BLOCK, FS } from '../synth/background.ts';

/** How far the weights reach each way, in periods of the lower of the two rates. */
const REACH = 12;
/** The share of the lower rate's band that is kept whole. Above it the weights roll off. */
const KEPT = 0.92;

export interface Resampler {
  /** Samples a second out. */
  readonly rate: number;
  /** Samples out for each block in. */
  readonly perBlock: number;
  /** Samples needed before the block, and after it, at the engine's rate. */
  readonly margin: number;
  /**
   * Resamples one block. `input` holds `margin` samples before the block, the block itself, and
   * `margin` samples after it. `out` takes `perBlock` samples.
   */
  block(input: Float32Array, out: Float32Array): void;
}

/** The weight the engine's sample `x` samples away from a moment has in a sample of the device taken at that moment. */
function weightAt(x: number, cut: number, reach: number): number {
  // A sinc at the cut-off under a raised-cosine window that reaches zero at the reach.
  const turn = (cut * x) / 2;
  const sinc = x === 0 ? 1 : sin(TAU * turn) / (TAU * turn);
  const edge = x / (reach + 1);
  const window = edge <= -1 || edge >= 1 ? 0 : 0.5 + 0.5 * sin(TAU * (0.25 + edge / 2));
  return sinc * window;
}

/**
 * A resampler to `rate` samples a second. `delaySeconds` takes every sample that much late: a
 * converter that reads its channels one after another takes each a little after the one before.
 */
export function createResampler(rate: number, delaySeconds = 0): Resampler {
  const perBlock = (rate * BLOCK) / FS;
  if (!Number.isInteger(perBlock) || rate <= 0 || rate > FS) {
    throw new RangeError(`A device cannot sample ${rate} times a second: a block of the night must hold a whole number of samples.`);
  }
  // In samples of the engine: the cut-off as a share of its rate, and how far the weights reach.
  const cut = (KEPT * rate) / FS;
  const reach = Math.ceil((REACH * FS) / rate);
  const taps = 2 * reach + 1;
  // The weights of each sample out. Sample m sits at m × FS / rate samples in.
  const first = new Int32Array(perBlock);
  const weights = new Float64Array(perBlock * taps);
  const delay = delaySeconds * FS;
  if (!(delay >= 0 && delay < 1)) throw new RangeError('A channel can be taken late by less than one sample of the engine.');
  for (let m = 0; m < perBlock; m += 1) {
    const at = (m * FS) / rate + delay;
    const centre = Math.round(at);
    first[m] = centre - reach;
    let sum = 0;
    for (let k = 0; k < taps; k += 1) {
      const weight = weightAt(centre - reach + k - at, cut, reach);
      weights[m * taps + k] = weight;
      sum += weight;
    }
    // A steady level comes through unchanged.
    for (let k = 0; k < taps; k += 1) weights[m * taps + k] = weights[m * taps + k]! / sum;
  }

  return {
    rate,
    perBlock,
    margin: reach + 1,
    block(input, out) {
      const offset = reach + 1;
      for (let m = 0; m < perBlock; m += 1) {
        const from = offset + first[m]!;
        let sum = 0;
        for (let k = 0; k < taps; k += 1) sum += weights[m * taps + k]! * input[from + k]!;
        out[m] = sum;
      }
    }
  };
}

/** A resampler that counts its samples by a clock of the device's own. */
export interface ClockedResampler {
  /** Samples a second out, by the device's clock. */
  readonly rate: number;
  /** Samples in four seconds of the device's clock. */
  readonly perBlock: number;
  /** The engine's samples that block `index` of the device needs, counted from the start of the night: the first, and one past the last. */
  needs(index: number): { from: number; to: number };
  /** Resamples block `index` of the device. `input` holds the engine's samples from number `from` on. */
  block(index: number, input: Float32Array, from: number, out: Float32Array): void;
}

/** Places between two of the engine's samples at which the weights are held. */
const PHASES = 256;

/**
 * A resampler for a device whose clock runs `fast` times as fast as the night's: 1.00002 for a
 * clock twenty parts in a million fast. Sample n of the device is taken n / (rate × fast) seconds
 * into the night, and `delaySeconds` later for a channel a converter reads after others.
 */
export function createClockedResampler(rate: number, fast: number, delaySeconds = 0): ClockedResampler {
  const perBlock = (rate * BLOCK) / FS;
  if (!Number.isInteger(perBlock) || rate <= 0 || rate > FS) {
    throw new RangeError(`A device cannot sample ${rate} times a second: a block of the night must hold a whole number of samples.`);
  }
  if (!(fast > 0.999 && fast < 1.001)) throw new RangeError('A clock can run fast or slow by less than a part in a thousand.');
  const cut = (KEPT * rate) / FS;
  const reach = Math.ceil((REACH * FS) / rate);
  // The weights of the engine's samples from `reach` before the moment to `reach + 1` after it,
  // for a moment at each place between two samples.
  const taps = 2 * reach + 2;
  const bank = new Float64Array((PHASES + 1) * taps);
  for (let p = 0; p <= PHASES; p += 1) {
    let sum = 0;
    for (let k = 0; k < taps; k += 1) {
      const weight = weightAt(k - reach - p / PHASES, cut, reach);
      bank[p * taps + k] = weight;
      sum += weight;
    }
    for (let k = 0; k < taps; k += 1) bank[p * taps + k] = bank[p * taps + k]! / sum;
  }
  /** Where sample `n` of the device falls, in samples of the engine from the start of the night. */
  const at = (n: number): number => (n / rate / fast + delaySeconds) * FS;

  return {
    rate,
    perBlock,
    needs(index) {
      return { from: Math.floor(at(index * perBlock)) - reach, to: Math.floor(at((index + 1) * perBlock - 1)) + reach + 2 };
    },
    block(index, input, from, out) {
      for (let m = 0; m < perBlock; m += 1) {
        const moment = at(index * perBlock + m);
        const whole = Math.floor(moment);
        const place = (moment - whole) * PHASES;
        const phase = Math.floor(place);
        const share = place - phase;
        const first = whole - reach - from;
        let [low, high] = [0, 0];
        for (let k = 0; k < taps; k += 1) {
          const sample = input[first + k]!;
          low += bank[phase * taps + k]! * sample;
          high += bank[(phase + 1) * taps + k]! * sample;
        }
        out[m] = low + share * (high - low);
      }
    }
  };
}
