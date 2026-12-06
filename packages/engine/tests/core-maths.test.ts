import { describe, expect, it } from 'vitest';
import { acos, asin, atan, atan2, cos, exp, expm1, log, log10, log2, normalQuantile, pow, pow2, sin, tanh } from '../src/core/maths.ts';
import { stream, STREAM, uniform } from '../src/core/rng.ts';

// The engine's maths is judged here against the platform's. The platform's own functions may differ
// by a unit in the last place from one machine to the next, so the comparison allows a few.

const ULP = 2 ** -52;
const s = stream(11, STREAM.test, 3);
const between = (index: number, low: number, high: number) => low + (high - low) * uniform(s, index);

/** The largest error of `ours` against `theirs` over n points, in units in the last place of the result. */
function worst(n: number, point: (i: number) => number, ours: (x: number) => number, theirs: (x: number) => number, floor = 0): number {
  let most = 0;
  for (let i = 0; i < n; i += 1) {
    const x = point(i);
    const want = theirs(x);
    const scale = Math.max(Math.abs(want), floor) * ULP;
    most = Math.max(most, Math.abs(ours(x) - want) / scale);
  }
  return most;
}

describe("the engine's own maths", () => {
  it('has exact powers of two', () => {
    for (const k of [-1074, -1022, -52, -1, 0, 1, 10, 52, 1023]) expect(pow2(k)).toBe(2 ** k);
    expect(pow2(1024)).toBe(Infinity);
    expect(pow2(-1075)).toBe(0);
  });

  it('exp is within 2 units in the last place', () => {
    expect(worst(20000, (i) => between(i, -700, 700), exp, Math.exp)).toBeLessThanOrEqual(2);
    expect(worst(20000, (i) => between(i, -2, 2), exp, Math.exp)).toBeLessThanOrEqual(2);
    expect(exp(0)).toBe(1);
    expect(exp(-800)).toBe(0);
    expect(exp(800)).toBe(Infinity);
    expect(exp(NaN)).toBeNaN();
  });

  it('log is within 2 units in the last place', () => {
    expect(worst(20000, (i) => exp(between(i, -700, 700)), log, Math.log, 1e-300)).toBeLessThanOrEqual(2);
    expect(worst(20000, (i) => between(i, 0.5, 2), log, Math.log, 1e-3)).toBeLessThanOrEqual(2);
    expect(log(1)).toBe(0);
    expect(log(0)).toBe(-Infinity);
    expect(log(-1)).toBeNaN();
    expect(log(5e-324)).toBeCloseTo(Math.log(5e-324), 10);
    expect(log2(8)).toBeCloseTo(3, 14);
    expect(log10(1000)).toBeCloseTo(3, 14);
  });

  it('sin and cos are within 2 units in the last place of 1', () => {
    expect(worst(40000, (i) => between(i, -50, 50), sin, Math.sin, 1)).toBeLessThanOrEqual(2);
    expect(worst(40000, (i) => between(i, -50, 50), cos, Math.cos, 1)).toBeLessThanOrEqual(2);
    expect(worst(20000, (i) => between(i, -1e5, 1e5), sin, Math.sin, 1)).toBeLessThanOrEqual(4);
    expect(sin(0)).toBe(0);
    expect(cos(0)).toBe(1);
    expect(sin(Infinity)).toBeNaN();
  });

  it('sin is as good as the platform near zero, where the answer is small', () => {
    expect(worst(20000, (i) => between(i, -0.5, 0.5), sin, Math.sin)).toBeLessThanOrEqual(2);
  });

  it('atan and its relatives are within a few units in the last place', () => {
    expect(worst(20000, (i) => between(i, -30, 30), atan, Math.atan, 1e-3)).toBeLessThanOrEqual(6);
    expect(worst(20000, (i) => between(i, -1, 1), asin, Math.asin, 1e-3)).toBeLessThanOrEqual(8);
    expect(worst(20000, (i) => between(i, -1, 1), acos, Math.acos, 1e-3)).toBeLessThanOrEqual(8);
    for (const [y, x] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [0, 1]
    ] as const) {
      expect(atan2(y, x)).toBeCloseTo(Math.atan2(y, x), 14);
    }
    expect(atan2(0, 0)).toBe(0);
  });

  it('pow and tanh are close', () => {
    expect(
      worst(
        20000,
        (i) => between(i, 0.01, 100),
        (x) => pow(x, 0.37),
        (x) => Math.pow(x, 0.37)
      )
    ).toBeLessThanOrEqual(4);
    expect(worst(20000, (i) => between(i, -5, 5), tanh, Math.tanh)).toBeLessThanOrEqual(4);
    expect(worst(20000, (i) => between(i, -1e-3, 1e-3), tanh, Math.tanh)).toBeLessThanOrEqual(4);
    expect(worst(20000, (i) => between(i, -2, 2), expm1, Math.expm1)).toBeLessThanOrEqual(4);
    expect(pow(2, 0)).toBe(1);
    expect(pow(0, 2)).toBe(0);
    expect(tanh(100)).toBe(1);
    expect(tanh(-100)).toBe(-1);
  });

  it('knows the quantiles of the normal distribution', () => {
    expect(normalQuantile(0.5)).toBe(0);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 7);
    expect(normalQuantile(0.1)).toBeCloseTo(-1.2815515655446004, 7);
    expect(normalQuantile(1e-9)).toBeCloseTo(-5.997807015007686, 6);
    expect(normalQuantile(1 - 1e-9)).toBeCloseTo(5.997807015007686, 6);
    expect(normalQuantile(0)).toBe(-Infinity);
    expect(normalQuantile(2)).toBeNaN();
  });
});
