// A rat's day scored as a laboratory's rules score it: wake, NREM or REM for each epoch of four
// seconds, read from what a scorer sees in the recording (the neck's tone, the power of the slow
// waves and of theta at the parietal screw, and the spindles), never from the rat's hidden state.
// Each epoch is scored from its own four seconds alone, and keeps the number of the rule that
// decided it. The rules, each with the paper it was read in, are in docs/science/rat.md; the
// validation tools apply them a second time, in other code, to the evidence this module writes.

import { neck as np, scoring as sc } from '../params/rat.ts';
import { NREM, REM, WAKE } from '../score/drivers.ts';
import { RAT_EPOCH, RAT_STAGE_NAMES } from './hypnogram.ts';
import type { RatSignals } from './signals.ts';

/** Why an epoch got its stage. The texts are what the reports show. */
export const RAT_REASONS = [
  /* 0 */ 'W: the neck’s tone is raised for more than half the epoch, and theta runs',
  /* 1 */ 'W: the neck’s tone is raised for more than half the epoch',
  /* 2 */ 'NREM: the slow waves outweigh theta, and the neck’s tone is not raised for long',
  /* 3 */ 'NREM: theta outweighs the slow waves, but spindles still come: the stage before REM',
  /* 4 */ 'REM: theta outweighs the slow waves, and the neck is slack',
  /* 5 */ 'W: theta outweighs the slow waves, and the neck is neither slack nor raised for long'
] as const;

/** What the rules read of a day: one value a second of each track, and the spindles. */
export interface RatEvidence {
  seconds: number;
  epochSeconds: number;
  /** The neck's tone in NREM sleep, from which raised and slack are counted: a scorer sets it for each animal. */
  sleepTone: number;
  /** The spread of the neck's activity in each second, in microvolts. */
  tone: Float64Array;
  /** The power at the parietal screw in the slow waves' band, 0.5 to 4 Hz, in each second (µV²). */
  slow: Float64Array;
  /** The same in theta's band, 6 to 9 Hz. */
  theta: Float64Array;
  /** When each spindle starts, in seconds from lights-on, in order of start; and how long it lasts. */
  spindleStart: Float64Array;
  spindleSeconds: Float64Array;
}

export interface RatScore {
  /** WAKE, NREM or REM for each epoch. */
  stages: Uint8Array;
  /** For each epoch, the place in RAT_REASONS of the rule that decided it. */
  reasons: Uint8Array;
}

/** What the rules read of a rat's day, a second at a time, from its signals as they are made. */
export function ratEvidence(signals: RatSignals): RatEvidence {
  const { day, events } = signals;
  const tone = new Float64Array(day.seconds);
  const slow = new Float64Array(day.seconds);
  const theta = new Float64Array(day.seconds);
  for (let t = 0; t < day.seconds; t += 1) {
    const second = signals.second(t);
    tone[t] = second.tone;
    slow[t] = second.slow;
    theta[t] = second.theta;
  }
  const { count, columns } = events.spindles;
  return {
    seconds: day.seconds,
    epochSeconds: RAT_EPOCH,
    sleepTone: np.nrem,
    tone,
    slow,
    theta,
    spindleStart: Float64Array.from(columns.start.subarray(0, count)),
    spindleSeconds: Float64Array.from(columns.duration.subarray(0, count))
  };
}

/** The stage of every epoch, and the rule that decided it. */
export function scoreRat(evidence: RatEvidence): RatScore {
  const { epochSeconds, sleepTone, tone, slow, theta, spindleStart, spindleSeconds } = evidence;
  const epochs = Math.floor(evidence.seconds / epochSeconds);
  const stages = new Uint8Array(epochs);
  const reasons = new Uint8Array(epochs);
  const raisedAbove = sc.raised * sleepTone;
  const slackBelow = sc.slack * sleepTone;
  const half = epochSeconds / 2;
  let longest = 0;
  for (const seconds of spindleSeconds) longest = Math.max(longest, seconds);
  let first = 0;

  for (let e = 0; e < epochs; e += 1) {
    const from = e * epochSeconds;
    const to = from + epochSeconds;
    let raised = 0;
    let slack = 0;
    let slowPower = 0;
    let thetaPower = 0;
    for (let t = from; t < to; t += 1) {
      if (tone[t]! > raisedAbove) raised += 1;
      else if (tone[t]! < slackBelow) slack += 1;
      slowPower += slow[t]!;
      thetaPower += theta[t]!;
    }
    // A spindle is in the epoch if any of it is.
    while (first < spindleStart.length && spindleStart[first]! + longest <= from) first += 1;
    let spindle = false;
    for (let i = first; i < spindleStart.length && spindleStart[i]! < to; i += 1) {
      if (spindleStart[i]! + spindleSeconds[i]! > from) {
        spindle = true;
        break;
      }
    }
    const thetaRuns = thetaPower > sc.thetaOver * slowPower;

    let stage: number;
    let reason: number;
    if (raised > half) [stage, reason] = [WAKE, thetaRuns ? 0 : 1];
    else if (!thetaRuns) [stage, reason] = [NREM, 2];
    else if (spindle) [stage, reason] = [NREM, 3];
    else if (slack > half) [stage, reason] = [REM, 4];
    else [stage, reason] = [WAKE, 5];
    stages[e] = stage;
    reasons[e] = reason;
  }
  return { stages, reasons };
}

/** The day as the rules score it, one row an epoch: when it starts, its stage, and the rule that decided it. */
export function ratScoredCsv(score: RatScore, epochSeconds = RAT_EPOCH): string {
  const rows = ['epoch,start_s,stage,rule'];
  for (let e = 0; e < score.stages.length; e += 1)
    rows.push(`${e + 1},${e * epochSeconds},${RAT_STAGE_NAMES[score.stages[e]!]},${score.reasons[e]}`);
  return rows.join('\n') + '\n';
}

/**
 * What the rules read of the day, to keep beside its truth: the tracks at one value a second and
 * the spindles, none of it rounded, with where the rules draw their lines and the stage and rule
 * the engine gave every epoch. Everything a second implementation of the rules needs.
 */
export function ratEvidenceJson(evidence: RatEvidence, score: RatScore): string {
  return JSON.stringify({
    seconds: evidence.seconds,
    epochSeconds: evidence.epochSeconds,
    stages: Array.from(score.stages, (stage) => RAT_STAGE_NAMES[stage]),
    rules: Array.from(score.reasons),
    sleepTone: evidence.sleepTone,
    raised: sc.raised,
    slack: sc.slack,
    thetaOver: sc.thetaOver,
    tone: Array.from(evidence.tone),
    slow: Array.from(evidence.slow),
    theta: Array.from(evidence.theta),
    spindles: { start: Array.from(evidence.spindleStart), seconds: Array.from(evidence.spindleSeconds) }
  });
}
