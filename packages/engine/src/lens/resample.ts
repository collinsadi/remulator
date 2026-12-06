// From the engine's own rate to a device's.
//
// The sources are made 256 times a second. Some devices sample at another rate: 250 times a
// second, or 128. A sample of the device is a weighted sum of the engine's samples round its own
// moment, with weights that also keep out what the lower rate cannot carry. A block of the night
// starts on a whole sample at every rate, so the weights of a block are the same for every block,
// and a stretch reached by a jump is resampled exactly as it is when played through.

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

export function createResampler(rate: number): Resampler {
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
  for (let m = 0; m < perBlock; m += 1) {
    const at = (m * FS) / rate;
    const centre = Math.round(at);
    first[m] = centre - reach;
    let sum = 0;
    for (let k = 0; k < taps; k += 1) {
      const x = centre - reach + k - at;
      // A sinc at the cut-off under a raised-cosine window that reaches zero at the reach.
      const turn = (cut * x) / 2;
      const sinc = x === 0 ? 1 : sin(TAU * turn) / (TAU * turn);
      const edge = x / (reach + 1);
      const window = edge <= -1 || edge >= 1 ? 0 : 0.5 + 0.5 * sin(TAU * (0.25 + edge / 2));
      const weight = sinc * window;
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
