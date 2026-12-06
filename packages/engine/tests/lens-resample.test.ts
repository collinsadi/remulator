import { describe, expect, it } from 'vitest';
import { createResampler } from '../src/lens/resample.ts';
import { BLOCK, FS } from '../src/synth/background.ts';

/** A sine of a frequency over a block and its margins, at the engine's rate; and the same sine at a device's samples. */
function sine(hz: number, margin: number, phase = 0.3): Float32Array {
  return Float32Array.from({ length: BLOCK + 2 * margin }, (_, i) => Math.sin(2 * Math.PI * (hz * ((i - margin) / FS) + phase)));
}

describe("from the engine's rate to a device's", () => {
  it.each([250, 128, 256])('keeps what a device sampling %i times a second can carry', (rate) => {
    const resampler = createResampler(rate);
    expect(resampler.perBlock).toBe(rate * 4);
    const out = new Float32Array(resampler.perBlock);
    for (const hz of [0.5, 3, 11, 14, 30, 45]) {
      resampler.block(sine(hz, resampler.margin), out);
      let worst = 0;
      for (let m = 0; m < out.length; m += 1) worst = Math.max(worst, Math.abs(out[m]! - Math.sin(2 * Math.PI * (hz * (m / rate) + 0.3))));
      expect(worst, `${hz} Hz at ${rate}`).toBeLessThan(0.01);
    }
  });

  it('keeps a steady level exactly, and keeps out what the lower rate cannot carry', () => {
    const resampler = createResampler(128);
    const out = new Float32Array(resampler.perBlock);
    resampler.block(new Float32Array(BLOCK + 2 * resampler.margin).fill(7.5), out);
    for (const value of out) expect(value).toBeCloseTo(7.5, 5);
    // 100 Hz cannot be told from 28 Hz at 128 samples a second. It has to be gone before then.
    resampler.block(sine(100, resampler.margin), out);
    const size = Math.sqrt(out.reduce((sum, value) => sum + value * value, 0) / out.length);
    expect(size).toBeLessThan(0.005);
  });

  it('refuses a rate that leaves a block with a part of a sample', () => {
    expect(() => createResampler(200.1)).toThrow(/whole number of samples/);
    expect(() => createResampler(512)).toThrow(/whole number of samples/);
  });
});
