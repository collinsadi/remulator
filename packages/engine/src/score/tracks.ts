// Slow tracks that follow from the drivers, one value a second: how strong the alpha rhythm is,
// how much tone the chin muscle holds, whether the eyes are open. The scoring rules read them and
// the synthesizer draws them, so what is scored is what is seen.

import { clamp, exp, smoothstep, tanh } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { stream, STREAM, uniform } from '../core/rng.ts';
import type { Tuned } from '../model/causes.ts';
import { partial as partialParams } from '../params/acts.ts';
import * as events from '../params/events.ts';
import { ASKED, NREM, REM, WAKE, type DriverRun } from './drivers.ts';

export interface Tracks {
  /** Strength of the alpha rhythm, as a share of this sleeper's strength in relaxed wake. */
  alpha: Float32Array;
  /** Tone of the chin muscle: the height of its EMG in microvolts (RMS). */
  tone: Float32Array;
  /** 1 while the eyes are open. */
  eyesOpen: Uint8Array;
  /** For each arousal of the drivers, how much of its waking strength the alpha rhythm shows in it. */
  arousalAlpha: Float32Array;
  /** For each arousal of the drivers, how many times chin tone rises in it. */
  arousalTone: Float32Array;
}

// Which draw of the tracks' stream is for what.
const T = { flicker: 0, tone: 1, arousalAlpha: 2, arousalTone: 3, opens: 4, openAfter: 5, openFor: 6, held: 7 } as const;

export function buildTracks(seed: number, run: DriverRun, night: Tuned): Tracks {
  const [alphaParams, muscle, roused] = [night.of(events.alpha), night.of(events.muscle), night.of(partialParams)];
  const n = run.seconds;
  const draws = stream(seed, STREAM.tracks);
  const alpha = new Float32Array(n);
  const tone = new Float32Array(n);
  const eyesOpen = new Uint8Array(n);

  // The eyes open for a while in some of the longer awakenings. At lights-out they stay closed.
  // Whether they will open, and how far in, is settled as the awakening begins; they close again
  // after a while, or as soon as sleep nears. Nothing here looks ahead: the track up to any second
  // depends only on the night up to that second.
  const bouts = run.wakeBouts;
  for (let i = 1; i < bouts.count; i += 1) {
    const start = bouts.columns.start[i]!;
    const key = Math.floor(start);
    if (bouts.columns.full[i] !== 1 || uniform(draws, key, T.opens) > 0.5) continue;
    const from = Math.floor(start + 30 + 40 * uniform(draws, key, T.openAfter));
    const to = from + Math.floor(8 + 40 * uniform(draws, key, T.openFor));
    for (let t = from; t < to && t < n; t += 1) {
      if (run.hidden[t] !== WAKE || run.drowsy[t]! > 0.6) break;
      eyesOpen[t] = 1;
    }
  }

  // In the fitting room the sleeper sits awake with the eyes open, and opens or closes them when
  // asked. A request takes hold from the next whole second, while the sleeper is awake to hear it.
  if (run.awake) eyesOpen.fill(1);
  for (let i = 0; i < run.asked.count; i += 1) {
    const kind = run.asked.columns.kind[i]!;
    if (kind !== ASKED.eyesOpen && kind !== ASKED.eyesClosed) continue;
    const from = Math.floor(run.asked.columns.start[i]!) + 1;
    if (from >= n || run.hidden[from - 1] !== WAKE) continue;
    for (let t = from; t < n && run.hidden[t] === WAKE; t += 1) eyesOpen[t] = kind === ASKED.eyesOpen ? 1 : 0;
  }

  // Each arousal has its own strength of alpha and its own rise in muscle tone.
  const arousalAlpha = new Float32Array(n);
  const arousalTone = new Float32Array(n);
  const arousals = run.arousals;
  const alphaOf = new Float32Array(arousals.count);
  const toneOf = new Float32Array(arousals.count);
  for (let i = 0; i < arousals.count; i += 1) {
    const start = arousals.columns.start[i]!;
    const key = Math.floor(start);
    night.at(key);
    const [alphaLow, alphaHigh] = alphaParams.inArousal;
    const [toneLow, toneHigh] = muscle.arousalTimes;
    const a = alphaLow + (alphaHigh - alphaLow) * uniform(draws, key, T.arousalAlpha);
    const m = toneLow + (toneHigh - toneLow) * uniform(draws, key, T.arousalTone);
    alphaOf[i] = a;
    toneOf[i] = m;
    const end = Math.min(n, Math.ceil(start + arousals.columns.duration[i]!));
    for (let t = key; t < end; t += 1) {
      arousalAlpha[t] = a;
      arousalTone[t] = m;
    }
  }

  // The seconds in which the body is roused out of deep sleep while the cortex sleeps on.
  const rousedAt = new Uint8Array(n);
  for (let i = 0; i < run.partials.count; i += 1) {
    const [start, end] = [run.partials.columns.start[i]!, run.partials.columns.start[i]! + run.partials.columns.duration[i]!];
    for (let t = Math.ceil(start); t < end && t < n; t += 1) rousedAt[t] = 1;
  }

  for (let t = 0; t < n; t += 1) {
    night.at(t);
    const hidden = run.hidden[t]!;
    const depth = run.depth[t]!;

    // The alpha rhythm: there in relaxed wake with the eyes closed, dropping out as sleep nears,
    // back for a moment in an arousal.
    let strength = 0;
    if (hidden === WAKE) {
      const fade = smoothstep(alphaParams.fadeFrom, 0.97, run.drowsy[t]!);
      const flicker = 0.5 + 0.5 * tanh(1.3 * wander(draws, t, 9, T.flicker));
      strength = eyesOpen[t] ? 0.08 : 1 - fade * (0.55 + 0.45 * flicker);
    } else if (arousalAlpha[t]! > 0) {
      strength = arousalAlpha[t]! * (hidden === REM ? 0.7 : 1);
    }
    alpha[t] = strength;

    // Chin tone: high awake, lower in NREM and lower still as it deepens, lowest in REM.
    let level: number;
    let drift = muscle.wander;
    if (hidden === WAKE) level = muscle.wake * (1 - 0.25 * run.drowsy[t]!) * (eyesOpen[t] ? 1.3 : 1);
    else if (hidden === NREM) level = muscle.light + (muscle.deep - muscle.light) * smoothstep(0.2, 0.8, depth);
    else {
      level = muscle.rem;
      drift *= 0.4;
      // Tone that is kept where it should be let go, a few seconds at a time.
      if (muscle.remHeld > 0 && 0.5 + 0.5 * tanh(1.3 * wander(draws, t, 4, T.held)) < muscle.remHeld) level *= muscle.remHeldTimes;
    }
    level *= exp(drift * wander(draws, t, 70, T.tone));
    if (hidden !== WAKE && arousalTone[t]! > 0) level = Math.max(level * arousalTone[t]!, hidden === REM ? muscle.light : level);
    if (rousedAt[t]) level = Math.max(level, muscle.wake * roused.toneTimes);
    tone[t] = clamp(level, 0.3, 200);
  }

  return { alpha, tone, eyesOpen, arousalAlpha: alphaOf, arousalTone: toneOf };
}
