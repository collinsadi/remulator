// The filters of a recording device: high-pass, low-pass and notch, as an amplifier applies them.
//
// Each is a chain of second-order sections that looks only backward in time, as a real amplifier
// does, so a wave is delayed and skewed a little the way a recording shows it. The coefficients
// are worked out with the engine's own sine and cosine, so they are the same on every machine.

import { cos, PI, sin } from '../core/maths.ts';

/** One second-order section: y[n] = b0 x[n] + b1 x[n-1] + b2 x[n-2] - a1 y[n-1] - a2 y[n-2]. */
export interface Section {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** The damping of each second-order section of a filter of even order with the flattest pass band. */
function dampings(order: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < order / 2; k += 1) out.push(2 * cos((PI * (2 * k + 1)) / (2 * order)));
  return out;
}

function sections(hz: number, rate: number, order: number, high: boolean): Section[] {
  if (!(hz > 0 && hz < rate / 2)) throw new RangeError('A filter corner must lie between zero and half the sampling rate.');
  if (order !== 1 && order % 2 !== 0) throw new RangeError('A filter is of order 1 or of an even order.');
  const angle = (PI * hz) / rate;
  const k = sin(angle) / cos(angle);
  if (order === 1) {
    const norm = 1 / (1 + k);
    return high
      ? [{ b0: norm, b1: -norm, b2: 0, a1: (k - 1) * norm, a2: 0 }]
      : [{ b0: k * norm, b1: k * norm, b2: 0, a1: (k - 1) * norm, a2: 0 }];
  }
  return dampings(order).map((damping) => {
    const norm = 1 / (1 + damping * k + k * k);
    const a1 = 2 * (k * k - 1) * norm;
    const a2 = (1 - damping * k + k * k) * norm;
    return high ? { b0: norm, b1: -2 * norm, b2: norm, a1, a2 } : { b0: k * k * norm, b1: 2 * k * k * norm, b2: k * k * norm, a1, a2 };
  });
}

/** Lets through what is slower than `hz`. Order 1, or an even order. */
export const lowPass = (hz: number, rate: number, order = 2): Section[] => sections(hz, rate, order, false);

/** Lets through what is faster than `hz`. Order 1, or an even order. */
export const highPass = (hz: number, rate: number, order = 2): Section[] => sections(hz, rate, order, true);

/** Takes out one frequency. `sharpness` is the frequency over the width of the gap. */
export function notch(hz: number, rate: number, sharpness = 30): Section[] {
  const turn = (2 * PI * hz) / rate;
  const alpha = sin(turn) / (2 * sharpness);
  const norm = 1 / (1 + alpha);
  const middle = -2 * cos(turn) * norm;
  return [{ b0: norm, b1: middle, b2: norm, a1: middle, a2: (1 - alpha) * norm }];
}

/**
 * Runs a chain of sections over a signal, starting from rest, and writes the result over it.
 * Sums are kept in doubles; only the stored samples are single.
 */
export function filter(chain: readonly Section[], signal: Float32Array | Float64Array): void {
  for (const { b0, b1, b2, a1, a2 } of chain) {
    let z1 = 0;
    let z2 = 0;
    for (let n = 0; n < signal.length; n += 1) {
      const x = signal[n]!;
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      signal[n] = y;
    }
  }
}
