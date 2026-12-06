import { describe, expect, it } from 'vitest';
import { createNight } from '../src/night.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import { addCortexEvents, type EventWeights } from '../src/synth/cortex-events.ts';
import { PATCHES } from '../src/synth/patches.ts';
import { ordinaryNight } from './fixtures.ts';

describe('the brain at one moment', () => {
  const night = createNight(ordinaryNight(6));
  const { score } = night;
  const count = PATCHES.length;
  const patch = (name: string): number => night.patches.findIndex((p) => p.name === name);

  it('names its patches, in the order every state lists them', () => {
    expect(night.patches.length).toBe(15);
    expect(night.patches.map((p) => p.name)).toEqual(PATCHES.map((p) => p.name));
    expect(new Set(night.patches.map((p) => p.region))).toEqual(new Set(['frontal', 'central', 'parietal', 'occipital', 'temporal']));
    const state = night.brain(1000);
    for (const list of [state.slow, state.spindle, state.sharp, state.alpha, state.level]) expect(list.length).toBe(15);
  });

  it('shows a slow wave exactly as the traces hold it, at every patch and every sample', () => {
    // The slow waves alone, drawn by the synthesizer over one block of deep sleep.
    let deepest = 0;
    for (let t = 0; t < score.seconds; t += 1) if (score.drivers.depth[t]! > score.drivers.depth[deepest]!) deepest = t;
    const index = Math.floor(deepest / 4);
    const weights = night.sources.weights;
    const only: EventWeights = {
      slowWave: weights.slowWave,
      fastSpindle: new Float64Array(count),
      slowSpindle: new Float64Array(count),
      vertex: new Float64Array(count),
      sawtooth: new Float64Array(count)
    };
    const drawn = PATCHES.map(() => new Float32Array(BLOCK));
    addCortexEvents(score, PATCHES, only, index, drawn);
    let largest = 0;
    for (let n = 0; n < BLOCK; n += 5) {
      const state = night.brain(index * 4 + n / FS);
      for (let p = 0; p < count; p += 1) {
        expect(state.slow[p]).toBeCloseTo(drawn[p]![n]!, 3);
        largest = Math.max(largest, Math.abs(state.slow[p]!));
      }
    }
    // A patch carries a part of what a channel reads: a channel hears several patches at once.
    expect(largest).toBeGreaterThan(15);
  });

  it('sees a slow wave reach the front of the head before the back, when it starts at the front', () => {
    const { start, duration, travel, amplitude } = score.slowWaves.columns;
    let found = -1;
    for (let i = 1; i < score.slowWaves.count - 1 && found < 0; i += 1) {
      const clear = start[i]! - (start[i - 1]! + duration[i - 1]!) > 3 && start[i + 1]! - (start[i]! + duration[i]!) > 3;
      if (clear && travel[i]! > 80 && amplitude[i]! > 80) found = i;
    }
    expect(found).toBeGreaterThan(0);
    const troughAt = (name: string): number => {
      let when = 0;
      let lowest = 0;
      for (let t = start[found]!; t < start[found]! + duration[found]! + 0.3; t += 0.002) {
        const value = night.brain(t).slow[patch(name)]!;
        if (value < lowest) {
          lowest = value;
          when = t;
        }
      }
      return when;
    };
    expect(troughAt('O1') - troughAt('Fp1')).toBeGreaterThan(0.04);
    expect(troughAt('Cz')).toBeGreaterThan(troughAt('Fp1'));
    expect(troughAt('O1')).toBeGreaterThan(troughAt('Cz'));
  });

  it('lights the patches a spindle lives on: the centre for a fast one, the front for a slow one', () => {
    const { start, duration, fast } = score.spindles.columns;
    const lit = (wanted: number): Float32Array => {
      for (let i = 0; i < score.spindles.count; i += 1) {
        if (fast[i] !== wanted || duration[i]! < 0.7) continue;
        const state = night.brain(start[i]! + duration[i]! * 0.45);
        if (state.spindle[patch('Cz')]! > 3 || state.spindle[patch('Fz')]! > 3) return Float32Array.from(state.spindle);
      }
      throw new Error('no such spindle');
    };
    const fastOne = lit(1);
    const slowOne = lit(0);
    expect(fastOne[patch('Cz')]).toBeGreaterThan(fastOne[patch('Fz')]!);
    expect(fastOne[patch('Cz')]).toBeGreaterThan(fastOne[patch('O1')]!);
    expect(slowOne[patch('Fz')]).toBeGreaterThan(slowOne[patch('Pz')]!);
    // Between spindles nothing is lit.
    let quiet = 0;
    while (quiet < score.spindles.count - 1 && start[quiet + 1]! - (start[quiet]! + duration[quiet]!) < 4) quiet += 1;
    expect(Math.max(...night.brain(start[quiet]! + duration[quiet]! + 2).spindle)).toBe(0);
  });

  it('carries the alpha rhythm in relaxed wake and loses it in deep sleep, where the background is largest', () => {
    const awake = night.brain(20);
    let deepest = 0;
    for (let t = 0; t < score.seconds; t += 1) if (score.drivers.depth[t]! > score.drivers.depth[deepest]!) deepest = t;
    const deep = night.brain(deepest + 0.5);
    expect(awake.alpha[patch('O1')]).toBeGreaterThan(0.2);
    expect(deep.alpha[patch('O1')]).toBe(0);
    expect(deep.level[patch('Fz')]).toBeGreaterThan(3 * awake.level[patch('Fz')]!);
  });

  it('has the eyes where the body has them, and fills the record it is handed', () => {
    const { start } = score.eyes.columns;
    const time = start[60]! + 0.04;
    const state = night.brain(time);
    expect(state.gaze).toEqual(night.body(time).gaze.left);
    const again = night.brain(time + 1, state);
    expect(again).toBe(state);
  });
});
