import { describe, expect, it } from 'vitest';
import { fft, fftPlan } from '../src/core/fft.ts';
import { cos, sin, TAU } from '../src/core/maths.ts';
import { fillNormal, stream, STREAM } from '../src/core/rng.ts';

describe('the Fourier transform', () => {
  it('refuses a length that is not a power of two', () => {
    expect(() => fftPlan(12)).toThrow(RangeError);
  });

  it('puts a pure tone in one bin', () => {
    const n = 256;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      re[i] = cos((TAU * 5 * i) / n);
      im[i] = sin((TAU * 5 * i) / n);
    }
    fft(fftPlan(n), re, im);
    for (let k = 0; k < n; k += 1) {
      expect(re[k]).toBeCloseTo(k === 5 ? n : 0, 9);
      expect(im[k]).toBeCloseTo(0, 9);
    }
  });

  it('comes back to the signal when turned around, and keeps its energy', () => {
    const n = 1024;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    fillNormal(stream(3, STREAM.test, 4), 0, re);
    fillNormal(stream(3, STREAM.test, 5), 0, im);
    const wasRe = Float64Array.from(re);
    const wasIm = Float64Array.from(im);
    const energy = (a: Float64Array, b: Float64Array) => a.reduce((sum, v, i) => sum + v * v + b[i]! * b[i]!, 0);
    const before = energy(re, im);

    const plan = fftPlan(n);
    fft(plan, re, im);
    expect(energy(re, im) / n).toBeCloseTo(before, 6);
    fft(plan, re, im, true);
    for (let i = 0; i < n; i += 1) {
      expect(re[i]).toBeCloseTo(wasRe[i]!, 12);
      expect(im[i]).toBeCloseTo(wasIm[i]!, 12);
    }
  });
});
