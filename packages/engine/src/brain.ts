// What the cortex is doing at one moment, patch by patch, worked out from the score with the same
// shapes and the same weights the synthesizer uses. A view of the brain draws this, so what it
// shows is what the traces hold: a slow wave crossing the head, spindles over the centre, the
// alpha rhythm while the eyes are closed.

import { clamp, smoothstep } from './core/maths.ts';
import { background as bg, topography } from './params/spectra.ts';
import { REGIONS } from './params/registry.ts';
import { NREM, REM, WAKE } from './score/drivers.ts';
import type { Score } from './score/score.ts';
import { overlapping } from './score/table.ts';
import { gazeAt } from './synth/body-sources.ts';
import { slowWaveDelay, slowWaveLean, traceAt, type EventWeights } from './synth/cortex-events.ts';
import { hotZone } from './params/dreams.ts';
import { nremLevel, slowLeft } from './synth/levels.ts';
import { PATCHES } from './synth/patches.ts';
import { createSwell, type Swell } from './synth/swell.ts';
import { sawtoothAt, slowWaveAt, spindleEnvelope, vertexWaveAt } from './synth/waveforms.ts';
import type { BrainState, CortexPatch } from './types.ts';

/** The patches, as the public interface names them. */
export const CORTEX_PATCHES: readonly CortexPatch[] = PATCHES.map((patch) => ({
  name: patch.name,
  region: REGIONS[patch.region]!,
  side: patch.side,
  direction: patch.direction
}));

const gaze: [number, number, number] = [0, 0, 0];

/** How much of the slow activity the trace of a dream takes away where it takes the most. */
const DEEPEST = 1 - Math.min(...hotZone.slow);

export function emptyBrain(): BrainState {
  const count = PATCHES.length;
  return {
    slow: new Float32Array(count),
    spindle: new Float32Array(count),
    sharp: new Float32Array(count),
    alpha: new Float32Array(count),
    level: new Float32Array(count),
    dream: new Float32Array(count),
    gaze: [0, 0]
  };
}

// The swell of each night's background, made once for a night and kept with its score.
const swells = new WeakMap<Score, Swell>();

export function brainAt(score: Score, weights: EventWeights, time: number, into: BrainState = emptyBrain()): BrainState {
  const t = clamp(time, 0, score.seconds - 1e-6);
  const second = Math.floor(t);
  const run = score.drivers;
  const count = PATCHES.length;
  const { slow, spindle, sharp, alpha, level, dream } = into;
  slow.fill(0);
  spindle.fill(0);
  sharp.fill(0);

  // Slow waves, each reaching the patches one after another.
  {
    const table = score.slowWaves;
    const { start, duration, amplitude, isolated, travel, lean } = table.columns;
    const [first, end] = overlapping(table, t - 0.3, t);
    for (let i = first; i < end; i += 1) {
      const trace = traceAt(score, start[i]!);
      for (let p = 0; p < count; p += 1) {
        const since = t - start[i]! - slowWaveDelay(travel[i]!, PATCHES[p]!);
        const size = amplitude[i]! * weights.slowWave[p]! * slowWaveLean(lean[i]!, PATCHES[p]!) * slowLeft(PATCHES[p]!.region, trace);
        slow[p] = slow[p]! + size * slowWaveAt(since, duration[i]!, isolated[i] === 1);
      }
    }
  }

  // Spindles: how full each is, where it lives. The fast rhythm itself is left to the traces.
  {
    const table = score.spindles;
    const { start, duration, amplitude, fast } = table.columns;
    const [first, end] = overlapping(table, t, t);
    for (let i = first; i < end; i += 1) {
      const where = fast[i] === 1 ? weights.fastSpindle : weights.slowSpindle;
      const full = amplitude[i]! * spindleEnvelope(t - start[i]!, duration[i]!);
      for (let p = 0; p < count; p += 1) spindle[p] = spindle[p]! + full * (where[p]! < 0 ? -where[p]! : where[p]!);
    }
  }

  // Vertex sharp waves and sawtooth waves.
  {
    const table = score.vertexWaves;
    const { start, duration, amplitude } = table.columns;
    const [first, end] = overlapping(table, t, t);
    for (let i = first; i < end; i += 1) {
      const shape = amplitude[i]! * vertexWaveAt(t - start[i]!, duration[i]!);
      for (let p = 0; p < count; p += 1) sharp[p] = sharp[p]! + shape * weights.vertex[p]!;
    }
  }
  {
    const table = score.sawtooth;
    const { start, duration, frequency, amplitude } = table.columns;
    const [first, end] = overlapping(table, t, t);
    for (let i = first; i < end; i += 1) {
      const shape = amplitude[i]! * sawtoothAt(t - start[i]!, duration[i]!, frequency[i]!);
      for (let p = 0; p < count; p += 1) sharp[p] = sharp[p]! + shape * weights.sawtooth[p]!;
    }
  }

  // The alpha rhythm: there in relaxed wake, back for a moment in an arousal. As in the traces,
  // the state of a second is reached over that second.
  const before = second > 0 ? second - 1 : 0;
  const now = t - second;
  let strength = score.tracks.alpha[before]! * (1 - now) + score.tracks.alpha[second]! * now;
  const arousals = run.arousals;
  const [firstArousal, endArousal] = overlapping(arousals, t - 1, t + 1);
  for (let a = firstArousal; a < endArousal; a += 1) {
    const from = arousals.columns.start[a]!;
    const to = from + arousals.columns.duration[a]!;
    const envelope = smoothstep(from, from + 0.25, t) * (1 - smoothstep(to - 0.1, to + 0.4, t));
    if (envelope * score.tracks.arousalAlpha[a]! > strength) strength = envelope * score.tracks.arousalAlpha[a]!;
  }
  strength *= score.sleeper.alphaStrength;

  // The size of the background: the square root of its power at 1 Hz, which is what a patch's
  // slow activity is scaled by.
  const hidden = run.hidden[second]!;
  const power =
    hidden === WAKE
      ? bg.alpha.aperiodic.at1Hz
      : hidden === REM
        ? bg.rem.aperiodic.at1Hz
        : nremLevel(run.depth[second]!, score.sleeper.slowWaveAmplitude);
  const size = Math.sqrt(power);
  let swell = swells.get(score);
  if (!swell) {
    swell = createSwell(score, count);
    swells.set(score, swell);
  }
  for (let p = 0; p < count; p += 1) {
    const region = PATCHES[p]!.region;
    alpha[p] = strength * topography.alpha[region]!;
    // As in the traces, the level swells and ebbs from moment to moment, and in sleep there is less of it where an experience leaves its trace.
    const trace = hidden === WAKE ? 0 : score.dreams.trace[second]!;
    const left = slowLeft(region, trace);
    level[p] = size * (hidden === NREM ? topography.slow[region]! : topography.fast[region]!) * swell.at(p, t) * left;
    // Where the mark is: as a share of where it is deepest.
    dream[p] = (trace * (1 - hotZone.slow[region]!)) / DEEPEST;
  }

  gazeAt(score, t, gaze);
  into.gaze[0] = gaze[0];
  into.gaze[1] = gaze[1];
  return into;
}
