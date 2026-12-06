// The engine's own Fourier transform: radix 2, in place, with tables built from the engine's own
// sine and cosine, so a transform gives the same bits on every machine.

import { cos, sin, TAU } from './maths.ts';

export interface FftPlan {
  /** The length of the transform: a power of two. */
  readonly n: number;
  /** cos(2 pi k / n) and sin(2 pi k / n) for k below n / 2. */
  readonly cos: Float64Array;
  readonly sin: Float64Array;
  /** For each index, the index with its bits reversed. */
  readonly reversed: Uint32Array;
}

const plans = new Map<number, FftPlan>();

/** The tables for transforms of length n, made once for each length. */
export function fftPlan(n: number): FftPlan {
  const known = plans.get(n);
  if (known) return known;
  if (n < 2 || (n & (n - 1)) !== 0) throw new RangeError(`The length of a transform must be a power of two, not ${n}.`);

  const half = n / 2;
  const cosTable = new Float64Array(half);
  const sinTable = new Float64Array(half);
  for (let k = 0; k < half; k += 1) {
    cosTable[k] = cos((TAU * k) / n);
    sinTable[k] = sin((TAU * k) / n);
  }
  const reversed = new Uint32Array(n);
  let bitCount = 0;
  while (1 << bitCount < n) bitCount += 1;
  for (let i = 0; i < n; i += 1) {
    let r = 0;
    for (let b = 0; b < bitCount; b += 1) if (i & (1 << b)) r |= 1 << (bitCount - 1 - b);
    reversed[i] = r;
  }
  const plan = { n, cos: cosTable, sin: sinTable, reversed };
  plans.set(n, plan);
  return plan;
}

/**
 * The transform of a complex signal, in place.
 *
 * Forward: X[k] = sum over n of x[n] e^(-2 pi i k n / N). Inverse: the same with the sign of the
 * exponent turned and the result divided by N, so that the inverse of the forward is the signal.
 */
export function fft(plan: FftPlan, re: Float64Array, im: Float64Array, inverse = false): void {
  const n = plan.n;
  const reversed = plan.reversed;
  for (let i = 0; i < n; i += 1) {
    const j = reversed[i]!;
    if (j > i) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  const cosTable = plan.cos;
  const sinTable = plan.sin;
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0, t = 0; k < half; k += 1, t += step) {
        const wr = cosTable[t]!;
        const wi = sign * sinTable[t]!;
        const a = start + k;
        const b = a + half;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
    }
  }
  if (inverse) {
    const scale = 1 / n;
    for (let i = 0; i < n; i += 1) {
      re[i] = re[i]! * scale;
      im[i] = im[i]! * scale;
    }
  }
}
