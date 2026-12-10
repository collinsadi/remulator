// The events of the cortex, added to its background: each slow wave, spindle, vertex sharp wave and
// train of sawtooth waves that overlaps a block, over the patches where it lives.

import { where } from '../params/events.ts';
import type { Score } from '../score/score.ts';
import { overlapping } from '../score/table.ts';
import { BLOCK, FS } from './background.ts';
import type { Patch } from './cortex.ts';
import { slowLeft } from './levels.ts';
import { sawtoothAt, slowWaveAt, spindleAt, vertexWaveAt } from './waveforms.ts';

/**
 * For each kind of event and each patch, how strongly the event shows there. The weights carry the
 * scale as well: an event of size 1 gives, through them, a deflection of 1 microvolt at the
 * derivation where a lab measures that kind of event.
 */
export interface EventWeights {
  slowWave: Float64Array;
  fastSpindle: Float64Array;
  slowSpindle: Float64Array;
  vertex: Float64Array;
  sawtooth: Float64Array;
}

/** How far back along the head a patch lies: -1 at the very front, 1 at the very back. */
export const backness = (patch: Patch): number => -patch.direction[2];

/** The time a slow wave takes to reach a patch after it starts, in seconds. `travel` is in milliseconds: positive from the front. */
export function slowWaveDelay(travel: number, patch: Patch): number {
  const back = (backness(patch) + 1) / 2;
  return ((travel >= 0 ? back : 1 - back) * (travel >= 0 ? travel : -travel)) / 1000;
}

/** How much of a slow wave a patch carries for the side it lies on: `lean` is positive toward the sleeper's right. */
export const slowWaveLean = (lean: number, patch: Patch): number => 1 + lean * patch.side;

/** How far the trace of an experience had come as a wave began: what the wave keeps for as long as it lasts. */
export function traceAt(score: Score, start: number): number {
  return score.dreams.trace[Math.max(0, Math.min(score.seconds - 1, Math.floor(start)))]!;
}

/** The lag of a spindle from patch to patch, in turns of its own rhythm. */
export const spindleLag = (patch: Patch): number => where.spindleLagFrontToBack * backness(patch) + 0.015 * patch.side;

export function addCortexEvents(score: Score, patches: readonly Patch[], weights: EventWeights, index: number, out: Float32Array[]): void {
  const from = (index * BLOCK) / FS;
  const to = from + BLOCK / FS;
  const dt = 1 / FS;

  // Slow waves, each reaching the patches one after another as it travels.
  {
    const table = score.slowWaves;
    const { start, duration, amplitude, isolated, travel, lean } = table.columns;
    const [first, end] = overlapping(table, from - 0.3, to);
    for (let i = first; i < end; i += 1) {
      const trace = traceAt(score, start[i]!);
      for (let p = 0; p < patches.length; p += 1) {
        const size = amplitude[i]! * weights.slowWave[p]! * slowWaveLean(lean[i]!, patches[p]!) * slowLeft(patches[p]!.region, trace);
        if (size === 0) continue;
        const begins = start[i]! + slowWaveDelay(travel[i]!, patches[p]!);
        const a = Math.max(0, Math.ceil((begins - from) * FS));
        const b = Math.min(BLOCK, Math.ceil((begins + duration[i]! - from) * FS));
        const target = out[p]!;
        for (let n = a; n < b; n += 1) target[n] = target[n]! + size * slowWaveAt(from + n * dt - begins, duration[i]!, isolated[i] === 1);
      }
    }
  }

  // Spindles: fast ones over the centre and back, slow ones at the front.
  {
    const table = score.spindles;
    const { start, duration, frequency, slowing, amplitude, fast, phase } = table.columns;
    const [first, end] = overlapping(table, from, to);
    for (let i = first; i < end; i += 1) {
      const where = fast[i] === 1 ? weights.fastSpindle : weights.slowSpindle;
      const a = Math.max(0, Math.ceil((start[i]! - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((start[i]! + duration[i]! - from) * FS));
      for (let p = 0; p < patches.length; p += 1) {
        const size = amplitude[i]! * where[p]!;
        if (size === 0) continue;
        const lag = phase[i]! + spindleLag(patches[p]!);
        const target = out[p]!;
        for (let n = a; n < b; n += 1) {
          target[n] = target[n]! + size * spindleAt(from + n * dt - start[i]!, duration[i]!, frequency[i]!, slowing[i]!, lag);
        }
      }
    }
  }

  // Vertex sharp waves.
  {
    const table = score.vertexWaves;
    const { start, duration, amplitude } = table.columns;
    const [first, end] = overlapping(table, from, to);
    for (let i = first; i < end; i += 1) {
      const a = Math.max(0, Math.ceil((start[i]! - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((start[i]! + duration[i]! - from) * FS));
      for (let p = 0; p < patches.length; p += 1) {
        const size = amplitude[i]! * weights.vertex[p]!;
        if (size === 0) continue;
        const target = out[p]!;
        for (let n = a; n < b; n += 1) target[n] = target[n]! + size * vertexWaveAt(from + n * dt - start[i]!, duration[i]!);
      }
    }
  }

  // Sawtooth waves.
  {
    const table = score.sawtooth;
    const { start, duration, frequency, amplitude } = table.columns;
    const [first, end] = overlapping(table, from, to);
    for (let i = first; i < end; i += 1) {
      const a = Math.max(0, Math.ceil((start[i]! - from) * FS));
      const b = Math.min(BLOCK, Math.ceil((start[i]! + duration[i]! - from) * FS));
      for (let p = 0; p < patches.length; p += 1) {
        const size = amplitude[i]! * weights.sawtooth[p]!;
        if (size === 0) continue;
        const target = out[p]!;
        for (let n = a; n < b; n += 1) target[n] = target[n]! + size * sawtoothAt(from + n * dt - start[i]!, duration[i]!, frequency[i]!);
      }
    }
  }
}
