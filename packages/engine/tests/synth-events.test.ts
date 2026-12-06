import { describe, expect, it } from 'vitest';
import { slowWave as sw } from '../src/params/events.ts';
import { buildScore } from '../src/score/score.ts';
import { troughOf } from '../src/score/waves.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import { addCortexEvents, slowWaveDelay, type EventWeights } from '../src/synth/cortex-events.ts';
import { sawtoothAt, slowWaveAt, spindleAt, spindleEnvelope, vertexWaveAt } from '../src/synth/waveforms.ts';
import { ordinaryNight } from './fixtures.ts';
import { ROUGH_PATCHES } from './measure.ts';

/** A shape sampled finely over its length, with a little before and after. */
function sampled(shape: (since: number) => number, duration: number, steps = 4000): number[] {
  const out: number[] = [];
  for (let i = -20; i <= steps + 20; i += 1) out.push(shape((i / steps) * duration));
  return out;
}
const span = (values: number[]): number => Math.max(...values) - Math.min(...values);
const largestStep = (values: number[]): number => Math.max(...values.slice(1).map((value, i) => Math.abs(value - values[i]!)));

describe('the shapes of events', () => {
  it('draws a slow wave of size 1: down first, then up, from rest to rest', () => {
    for (const isolated of [false, true]) {
      const wave = sampled((since) => slowWaveAt(since, 1.2, isolated), 1.2);
      expect(span(wave)).toBeCloseTo(1, 3);
      expect(wave[0]).toBe(0);
      expect(wave[wave.length - 1]).toBe(0);
      expect(largestStep(wave)).toBeLessThan(0.002);
      expect(wave.indexOf(Math.min(...wave))).toBeLessThan(wave.indexOf(Math.max(...wave)));
    }
    // The trough is where the score says it is, which is what spindles are timed against.
    const wave = sampled((since) => slowWaveAt(since, 1, false), 1);
    expect((wave.indexOf(Math.min(...wave)) - 20) / 4000).toBeCloseTo(troughOf(0, 1), 2);
    expect(troughOf(0, 1)).toBeCloseTo(sw.negativeShare / 2, 6);
  });

  it('makes a wave that stands alone deeper and sharper than one in a train', () => {
    const train = sampled((since) => slowWaveAt(since, 1, false), 1);
    const alone = sampled((since) => slowWaveAt(since, 1, true), 1);
    expect(Math.min(...alone)).toBeLessThan(Math.min(...train));
    // Sharper: it spends less time below half its depth.
    const below = (wave: number[]) => wave.filter((value) => value < Math.min(...wave) / 2).length;
    expect(below(alone)).toBeLessThan(below(train));
  });

  it('draws a spindle that waxes and wanes at its own frequency, and slows', () => {
    const envelope = sampled((since) => spindleEnvelope(since, 1), 1);
    expect(Math.max(...envelope)).toBeCloseTo(1, 3);
    expect(envelope[0]).toBe(0);
    expect(envelope[envelope.length - 1]).toBe(0);

    // The frequency over a stretch of a long spindle, from how often it crosses zero.
    const frequency = (hz: number, slowing: number, from: number, to: number): number => {
      let count = 0;
      let last = spindleAt(from, 6, hz, slowing, 0);
      for (let t = from + 0.0005; t < to; t += 0.0005) {
        const now = spindleAt(t, 6, hz, slowing, 0);
        if (last < 0 !== now < 0) count += 1;
        last = now;
      }
      return count / (2 * (to - from));
    };
    expect(frequency(13.5, 0, 0.5, 5.5)).toBeCloseTo(13.5, 0);
    // With a slowing of 1 Hz a second it runs at 12 Hz round 1.5 s and at 9 Hz round 4.5 s.
    expect(frequency(13.5, -1, 0.5, 2.5)).toBeCloseTo(12, 0);
    expect(frequency(13.5, -1, 3.5, 5.5)).toBeCloseTo(9, 0);
    const spindle = sampled((since) => spindleAt(since, 1, 13.5, -0.4, 0.3), 1);
    expect(Math.max(...spindle.map(Math.abs))).toBeGreaterThan(0.9);
    expect(Math.max(...spindle.map(Math.abs))).toBeLessThanOrEqual(1);
  });

  it('draws a vertex sharp wave of size 1 with its sharp peak downward and first', () => {
    const wave = sampled((since) => vertexWaveAt(since, 0.2), 0.2);
    expect(span(wave)).toBeCloseTo(1, 2);
    expect(-Math.min(...wave)).toBeGreaterThan(2 * Math.max(...wave));
    expect(wave.indexOf(Math.min(...wave))).toBeLessThan(wave.indexOf(Math.max(...wave)));
    expect(largestStep(wave)).toBeLessThan(0.01);
  });

  it('draws sawtooth waves that climb slowly and fall fast', () => {
    const wave = sampled((since) => sawtoothAt(since, 2, 3), 2, 8000);
    expect(span(wave)).toBeGreaterThan(0.9);
    expect(span(wave)).toBeLessThanOrEqual(1);
    const rising = wave.slice(1).filter((value, i) => value > wave[i]!).length;
    const falling = wave.slice(1).filter((value, i) => value < wave[i]!).length;
    expect(rising / falling).toBeGreaterThan(2);
  });
});

describe('events over the cortex', () => {
  const score = buildScore(ordinaryNight(11));
  const count = ROUGH_PATCHES.length;
  const none = (): Float64Array => new Float64Array(count);
  const everywhere = (): Float64Array => new Float64Array(count).fill(1);
  const silent = (): Float32Array[] => ROUGH_PATCHES.map(() => new Float32Array(BLOCK));
  const only = (kind: keyof EventWeights): EventWeights => {
    const weights: EventWeights = { slowWave: none(), fastSpindle: none(), slowSpindle: none(), vertex: none(), sawtooth: none() };
    weights[kind] = everywhere();
    return weights;
  };
  const patch = (name: string): number => ROUGH_PATCHES.findIndex((p) => p.name === name);

  /** A slow wave with no other within three seconds of it, that lies whole inside one block. */
  function loneWave(): number {
    const { start, duration } = score.slowWaves.columns;
    for (let i = 1; i < score.slowWaves.count - 1; i += 1) {
      const inBlock = start[i]! - Math.floor(start[i]! / 4) * 4;
      const clear = start[i]! - (start[i - 1]! + duration[i - 1]!) > 3 && start[i + 1]! - (start[i]! + duration[i]!) > 3;
      if (clear && inBlock > 0.2 && inBlock + duration[i]! < 3.6) return i;
    }
    throw new Error('no such wave in this night');
  }

  it('gives each slow wave its size, and lets it travel across the head', () => {
    const i = loneWave();
    const { start, duration, amplitude, travel } = score.slowWaves.columns;
    const block = silent();
    addCortexEvents(score, ROUGH_PATCHES, only('slowWave'), Math.floor(start[i]! / 4), block);
    const front = block[patch('Fz')]!;
    const back = block[patch('O1')]!;
    expect(Math.max(...front) - Math.min(...front)).toBeCloseTo(amplitude[i]!, 0);
    const troughAt = (signal: Float32Array): number => signal.indexOf(Math.min(...signal)) / FS;
    const lag = troughAt(back) - troughAt(front);
    const expected = slowWaveDelay(travel[i]!, ROUGH_PATCHES[patch('O1')]!) - slowWaveDelay(travel[i]!, ROUGH_PATCHES[patch('Fz')]!);
    expect(lag).toBeCloseTo(expected, 2);
    expect(Math.abs(expected)).toBeGreaterThan(0.01);
    expect(duration[i]).toBeGreaterThan(0.5);
  });

  it('draws an event that crosses from one block to the next without a seam', () => {
    const { start, duration, frequency, slowing, amplitude, phase } = score.spindles.columns;
    let i = 0;
    while (Math.floor(start[i]! / 4) === Math.floor((start[i]! + duration[i]!) / 4) || start[i]! - start[Math.max(0, i - 1)]! < 3) i += 1;
    const index = Math.floor(start[i]! / 4);
    const first = silent();
    const second = silent();
    const weights = only('fastSpindle');
    weights.slowSpindle = everywhere();
    addCortexEvents(score, ROUGH_PATCHES, weights, index, first);
    addCortexEvents(score, ROUGH_PATCHES, weights, index + 1, second);
    // At the vertex a spindle has no lag: compare with the spindle drawn straight from the score.
    const cz = patch('Cz');
    for (const [signal, block] of [
      [first[cz]!, index],
      [second[cz]!, index + 1]
    ] as const) {
      for (let n = 0; n < BLOCK; n += 16) {
        const time = block * 4 + n / FS;
        if (time < start[i]! || time > start[i]! + duration[i]!) continue;
        expect(signal[n]).toBeCloseTo(amplitude[i]! * spindleAt(time - start[i]!, duration[i]!, frequency[i]!, slowing[i]!, phase[i]!), 3);
      }
    }
    expect(Math.max(...second[cz]!.map(Math.abs))).toBeGreaterThan(0);
  });

  it('adds to what is there, and the same whenever it is asked', () => {
    const index = Math.floor(score.slowWaves.columns.start[loneWave()]! / 4);
    const weights = only('slowWave');
    const once = silent();
    const onTop = ROUGH_PATCHES.map(() => new Float32Array(BLOCK).fill(5));
    addCortexEvents(score, ROUGH_PATCHES, weights, index, once);
    addCortexEvents(score, ROUGH_PATCHES, weights, index + 40, silent());
    addCortexEvents(score, ROUGH_PATCHES, weights, index, onTop);
    for (let n = 0; n < BLOCK; n += 7) expect(onTop[0]![n]! - 5).toBeCloseTo(once[0]![n]!, 4);
  });
});
