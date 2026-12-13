// A rat's day as a laboratory scores it: one stage for each epoch of four seconds, wake, NREM or REM,
// with the intermediate stage and the two kinds of wake as marks beside it. Here the stage of an
// epoch is the state the rat was in for most of it; where two states share an epoch evenly, the one
// it ends in.

import { NREM, REM, WAKE } from '../score/drivers.ts';
import { RAT, stageNames } from '../species.ts';
import type { RatDay } from './day.ts';

/** The epoch most laboratories that publish open recordings of rats score in. */
export const RAT_EPOCH = RAT.epoch;
/** The stages, by their codes: the same numbers as the day's states. */
export const RAT_STAGE_NAMES = stageNames(RAT.stages);

export interface RatStages {
  epochSeconds: number;
  /** WAKE, NREM or REM for each epoch. */
  stages: Uint8Array;
  /** 1 for an epoch most of which is in a long wake. */
  longWake: Uint8Array;
  /** 1 for an epoch any of which is in the intermediate stage. */
  intermediate: Uint8Array;
  /** 1 for an epoch whose start is in the light. */
  light: Uint8Array;
}

export function ratStages(day: RatDay, epochSeconds = RAT_EPOCH): RatStages {
  const epochs = Math.floor(day.seconds / epochSeconds);
  const stages = new Uint8Array(epochs);
  const longWake = new Uint8Array(epochs);
  const intermediate = new Uint8Array(epochs);
  const light = new Uint8Array(epochs);
  const counts = [0, 0, 0];
  for (let e = 0; e < epochs; e += 1) {
    const from = e * epochSeconds;
    counts[WAKE] = counts[NREM] = counts[REM] = 0;
    let long = 0;
    for (let t = from; t < from + epochSeconds; t += 1) {
      counts[day.hidden[t]!] += 1;
      long += day.longWake[t]!;
      if (day.intermediate[t]) intermediate[e] = 1;
    }
    let stage = day.hidden[from + epochSeconds - 1]!;
    for (const state of [WAKE, NREM, REM]) if (counts[state]! > counts[stage]!) stage = state;
    stages[e] = stage;
    longWake[e] = 2 * long > epochSeconds ? 1 : 0;
    light[e] = day.light[from]!;
  }
  return { epochSeconds, stages, longWake, intermediate, light };
}

/** The day's stages as a table, one row an epoch, with the time of day each began at. */
export function ratStagesCsv(day: RatDay, lightsOn: string, epochSeconds = RAT_EPOCH): string {
  const scored = ratStages(day, epochSeconds);
  const [hours, minutes] = lightsOn.split(':').map(Number) as [number, number];
  const rows = ['epoch,start_s,clock,stage,long_wake,intermediate,light'];
  for (let e = 0; e < scored.stages.length; e += 1) {
    const start = e * epochSeconds;
    const clock = Math.floor((hours * 3600 + minutes * 60 + start) % 86400);
    const hh = String(Math.floor(clock / 3600)).padStart(2, '0');
    const mm = String(Math.floor((clock % 3600) / 60)).padStart(2, '0');
    const ss = String(clock % 60).padStart(2, '0');
    rows.push(
      `${e + 1},${start},${hh}:${mm}:${ss},${RAT_STAGE_NAMES[scored.stages[e]!]},${scored.longWake[e]},${scored.intermediate[e]},${scored.light[e]}`
    );
  }
  return rows.join('\n') + '\n';
}

/**
 * What no scorer sees, epoch by epoch: the sleep pressure at the epoch's end, and how deep its NREM
 * was (the mean depth over its seconds of NREM; nothing where it has none).
 */
export function ratTruthCsv(day: RatDay, epochSeconds = RAT_EPOCH): string {
  const epochs = Math.floor(day.seconds / epochSeconds);
  const rows = ['epoch,start_s,pressure,depth'];
  for (let e = 0; e < epochs; e += 1) {
    const from = e * epochSeconds;
    let sum = 0;
    let n = 0;
    for (let t = from; t < from + epochSeconds; t += 1) {
      if (day.hidden[t] !== NREM) continue;
      sum += day.depth[t]!;
      n += 1;
    }
    const depth = n > 0 ? sum / n : 0;
    rows.push(`${e + 1},${from},${day.pressure[from + epochSeconds - 1]!.toFixed(4)},${depth.toFixed(4)}`);
  }
  return rows.join('\n') + '\n';
}
