// The stage of every 30-second epoch, by the scoring rules sleep laboratories use, applied to what
// was generated. The hidden state of the sleeper is never read here: only what a scorer could see
// (the alpha rhythm, spindles and K-complexes, vertex waves, slow waves, eye movements, chin tone,
// arousals). So the label and the picture cannot disagree, and each label comes with the rule that
// decided it.
//
// The rules are those of the AASM scoring manual as restated in open sources; each is paraphrased
// where it is applied. docs/science/scoring-rules.md lists them with where each was read.

import type { SleeperModel } from '../model/sleeper.ts';
import { muscle, slowWave as sw } from '../params/events.ts';
import { PEOPLE, stageNames, stageNumbers } from '../species.ts';
import type { DriverRun } from './drivers.ts';
import { EYE, type EyeMovements } from './eyes.ts';
import type { Tracks } from './tracks.ts';
import type { SlowWaves, Spindles, VertexWaves } from './waves.ts';

export const EPOCH = PEOPLE.epoch;

/** Stages, by number. */
export const STAGE = stageNumbers(PEOPLE.stages);
export const STAGE_NAMES = stageNames(PEOPLE.stages);

/** Why an epoch got its stage. The texts are what the interface and the reports show. */
export const REASONS = [
  /* 0 */ 'W: alpha rhythm, or the eye movements of wake, fill more than half the epoch',
  /* 1 */ 'N1: the signs of wake fill half the epoch or less, and nothing yet marks N2',
  /* 2 */ 'N1: an arousal interrupted N2 or N3, and no K-complex or spindle has followed yet',
  /* 3 */ 'N2: begins with a K-complex or a spindle that is not part of an arousal',
  /* 4 */ 'N2: continues, with no arousal since the last K-complex or spindle',
  /* 5 */ 'N2: slow waves no longer fill a fifth of the epoch after N3, and no arousal has come',
  /* 6 */ 'N3: slow waves of more than 75 µV at the front fill a fifth of the epoch or more',
  /* 7 */ 'R: rapid eye movements, low chin tone, and an EEG with no K-complexes or spindles',
  /* 8 */ 'R: continues, with chin tone still low and nothing to end it',
  /* 9 */ 'R: the stretch just before definite REM, with low chin tone and no K-complex or spindle',
  /* 10 */ 'N2: a K-complex or a spindle with no rapid eye movements ended REM',
  /* 11 */ 'N1: chin tone rose out of REM, or slow eye movements followed an arousal in REM',
  /* 12 */ 'N2: more of the epoch lies between K-complexes or spindles than with rapid eye movements',
  /* 13 */ 'R: rapid eye movements and low chin tone; K-complexes or spindles fill less than half the epoch'
] as const;

export interface Labels {
  /** One stage for each epoch. */
  stages: Uint8Array;
  /** For each epoch, the place in REASONS of the rule that decided it. */
  reasons: Uint8Array;
  /** For each arousal of the drivers, 1 if a scorer would count it: 3 seconds long, after 10 seconds of sleep. */
  arousalScored: Uint8Array;
}

export interface LabelInput {
  run: DriverRun;
  tracks: Tracks;
  sleeper: SleeperModel;
  slowWaves: SlowWaves;
  spindles: Spindles;
  vertexWaves: VertexWaves;
  eyes: EyeMovements;
}

// What counts as visible to a scorer.
const ALPHA_VISIBLE = 0.3; // strength of alpha, against the usual, from which it shows in the trace
const SLOW_WAVE_MICROVOLTS = 75; // the scoring rule's size for slow wave activity
export const K_COMPLEX_MICROVOLTS = 60; // a slow wave this large stands out from the background as a K-complex
export const SPINDLE_SECONDS = 0.5; // the scoring rule's shortest spindle
export const SPINDLE_MICROVOLTS = 6; // a spindle this high stands clear of the background
const QUICK_DEGREES = 3; // a quick eye movement this large shows in the eye channels
const LOW_TONE_TIMES = 1.7; // chin tone within this many times its level in REM counts as low
const AROUSAL_SECONDS = 3; // the scoring rule's shortest arousal
const SLEEP_BEFORE_AROUSAL = 10; // seconds of sleep the rule asks for before one
const ROLLS_AFTER_AROUSAL = 20; // seconds after an arousal within which rolling eyes belong to it

export function buildLabels({ run, tracks, sleeper, slowWaves, spindles, vertexWaves, eyes }: LabelInput): Labels {
  const seconds = run.seconds;
  const epochs = Math.floor(seconds / EPOCH);
  const stages = new Uint8Array(epochs);
  const reasons = new Uint8Array(epochs);
  const secondOf = (time: number): number => Math.min(seconds - 1, Math.max(0, Math.floor(time)));

  // ---------------------------------------------------------------- what a scorer sees, second by second

  // Low chin tone: no higher than a little above the level this chin falls to when it is slack.
  // A scorer reads that level off the whole recording. Here it is taken as known from the start,
  // and never measured over the night: what a night holds later must not change what is scored
  // before it.
  const slack = muscle.rem * LOW_TONE_TIMES;
  const lowTone = new Uint8Array(seconds);
  for (let t = 0; t < seconds; t += 1) lowTone[t] = tracks.tone[t]! <= slack ? 1 : 0;

  // The eyes. Slow rolling movements, each from its start to its end; and quick ones large enough
  // to see. A scorer cannot tell a waking glance from a rapid eye movement of REM by its shape:
  // what tells them apart is the chin, slack in REM and not in wake.
  const rolls: { from: number; to: number }[] = [];
  const rolling = new Uint8Array(seconds);
  const quickAt: number[] = [];
  for (let i = 0; i < eyes.count; i += 1) {
    const start = eyes.columns.start[i]!;
    const kind = eyes.columns.kind[i]!;
    if (kind === EYE.roll) {
      const to = start + eyes.columns.duration[i]!;
      rolls.push({ from: start, to });
      for (let t = secondOf(start); t <= secondOf(to); t += 1) rolling[t] = 1;
    } else if (kind === EYE.rapid || kind === EYE.glance) {
      const dx = eyes.columns.dx[i]!;
      const dy = eyes.columns.dy[i]!;
      if (dx * dx + dy * dy >= QUICK_DEGREES * QUICK_DEGREES) quickAt.push(start);
    }
  }
  /** Whether the eyes roll at some time in the seconds after a moment that belong to it. */
  const rollsAfter = (time: number): boolean => rolls.some((roll) => roll.to > time && roll.from < time + ROLLS_AFTER_AROUSAL);

  // The signs of wake. In a sleeper with a visible alpha rhythm: alpha, or open eyes.
  const wakeSign = new Uint8Array(seconds);
  if (sleeper.alphaStrength >= ALPHA_VISIBLE) {
    for (let t = 0; t < seconds; t += 1) {
      wakeSign[t] = tracks.eyesOpen[t] || tracks.alpha[t]! * sleeper.alphaStrength >= ALPHA_VISIBLE ? 1 : 0;
    }
  } else {
    // In a sleeper who shows no alpha, wake is read from the eyes: open, or moving quickly while
    // the chin is not slack. It lasts until something shows sleep: the eyes roll, a vertex wave,
    // a spindle or a large slow wave comes, or the eyes move quickly with the chin slack, as in REM.
    const signs: { time: number; wake: number }[] = [];
    for (const time of quickAt) signs.push({ time, wake: lowTone[secondOf(time)] ? 0 : 1 });
    for (const roll of rolls) signs.push({ time: roll.from, wake: 0 });
    for (let i = 0; i < vertexWaves.count; i += 1) signs.push({ time: vertexWaves.columns.start[i]!, wake: 0 });
    for (let i = 0; i < spindles.count; i += 1) {
      if (spindles.columns.duration[i]! < SPINDLE_SECONDS || spindles.columns.amplitude[i]! < SPINDLE_MICROVOLTS) continue;
      signs.push({ time: spindles.columns.start[i]!, wake: 0 });
    }
    for (let i = 0; i < slowWaves.count; i += 1) {
      if (slowWaves.columns.amplitude[i]! >= K_COMPLEX_MICROVOLTS) signs.push({ time: slowWaves.columns.start[i]!, wake: 0 });
    }
    signs.sort((a, b) => a.time - b.time || a.wake - b.wake);
    // The night begins awake.
    let awake = 1;
    let next = 0;
    for (let t = 0; t < seconds; t += 1) {
      for (; next < signs.length && signs[next]!.time < t + 1; next += 1) awake = signs[next]!.wake;
      if (tracks.eyesOpen[t]) awake = 1;
      wakeSign[t] = awake;
    }
  }

  // Arousals, in order. One is scored only if it lasts 3 seconds and 10 seconds of sleep came
  // before it, and only a scored one counts in the rules below.
  const arousalStart: number[] = [];
  const arousalScored = new Uint8Array(run.arousals.count);
  // The end of the latest arousal so far, scored or not: an arousal is not sleep.
  let lastEnd = -Infinity;
  for (let i = 0; i < run.arousals.count; i += 1) {
    const start = run.arousals.columns.start[i]!;
    const duration = run.arousals.columns.duration[i]!;
    let scored = start >= SLEEP_BEFORE_AROUSAL && duration >= AROUSAL_SECONDS && start - lastEnd >= SLEEP_BEFORE_AROUSAL;
    if (start + duration > lastEnd) lastEnd = start + duration;
    for (let t = Math.max(0, Math.floor(start) - SLEEP_BEFORE_AROUSAL); t < Math.floor(start) && scored; t += 1)
      if (wakeSign[t]) scored = false;
    if (!scored) continue;
    arousalScored[i] = 1;
    arousalStart.push(start);
  }
  const arousalWithin = (from: number, to: number): boolean => {
    for (const start of arousalStart) if (start >= from && start < to) return true;
    return false;
  };

  // K-complexes and spindles a scorer would count, with their times. A K-complex tied to an
  // arousal (one that begins while it lasts, or within a second of its end) counts for nothing.
  // A spindle is never tied.
  const marks: number[] = [];
  for (let i = 0; i < slowWaves.count; i += 1) {
    if (slowWaves.columns.amplitude[i]! < K_COMPLEX_MICROVOLTS) continue;
    const start = slowWaves.columns.start[i]!;
    const end = start + slowWaves.columns.duration[i]!;
    if (!arousalWithin(start, end + 1)) marks.push(start);
  }
  for (let i = 0; i < spindles.count; i += 1) {
    if (spindles.columns.duration[i]! < SPINDLE_SECONDS || spindles.columns.amplitude[i]! < SPINDLE_MICROVOLTS) continue;
    marks.push(spindles.columns.start[i]!);
  }
  marks.sort((a, b) => a - b);

  // ---------------------------------------------------------------- epoch by epoch

  const wakeShare = new Float64Array(epochs);
  const slowShare = new Float64Array(epochs);
  const toneLow = new Uint8Array(epochs);
  const lastWake = new Int32Array(epochs).fill(-1);
  for (let e = 0; e < epochs; e += 1) {
    let wake = 0;
    let low = 0;
    for (let t = e * EPOCH; t < (e + 1) * EPOCH; t += 1) {
      if (wakeSign[t]) {
        wake += 1;
        lastWake[e] = t;
      }
      low += lowTone[t]!;
    }
    wakeShare[e] = wake / EPOCH;
    toneLow[e] = low > EPOCH / 2 ? 1 : 0;
  }
  for (let i = 0; i < slowWaves.count; i += 1) {
    // A scorer measures the trace, where the background adds to the wave.
    if (slowWaves.columns.amplitude[i]! + sw.readsLarger < SLOW_WAVE_MICROVOLTS) continue;
    const start = slowWaves.columns.start[i]!;
    const end = start + slowWaves.columns.duration[i]!;
    for (let e = Math.floor(start / EPOCH); e <= Math.floor(end / EPOCH) && e < epochs; e += 1) {
      const overlap = Math.min(end, (e + 1) * EPOCH) - Math.max(start, e * EPOCH);
      if (overlap > 0) slowShare[e] = slowShare[e]! + overlap / EPOCH;
    }
  }

  // The events of each epoch, in order of time: a K-complex or spindle (1), a quick eye movement
  // seen with low chin tone (2), an arousal (3). An event belongs to the epoch it starts in.
  type Mark = { time: number; kind: 1 | 2 | 3 };
  const inEpoch: Mark[][] = Array.from({ length: epochs }, () => []);
  const place = (time: number, kind: 1 | 2 | 3) => {
    const e = Math.floor(time / EPOCH);
    if (e >= 0 && e < epochs) inEpoch[e]!.push({ time, kind });
  };
  for (const time of marks) place(time, 1);
  for (const time of quickAt) if (lowTone[secondOf(time)]) place(time, 2);
  for (const time of arousalStart) place(time, 3);
  for (const list of inEpoch) list.sort((a, b) => a.time - b.time || a.kind - b.kind);

  // First the stages that an epoch shows by itself: W and N3, and definite R.
  const UNSET = 255;
  const definiteR = new Uint8Array(epochs);
  for (let e = 0; e < epochs; e += 1) {
    stages[e] = UNSET;
    if (wakeShare[e]! > 0.5) {
      stages[e] = STAGE.W;
      reasons[e] = 0;
    } else if (slowShare[e]! >= 0.2) {
      stages[e] = STAGE.N3;
      reasons[e] = 6;
    } else if (toneLow[e] && inEpoch[e]!.some((mark) => mark.kind === 2)) {
      // Rapid eye movements with low tone. If K-complexes or spindles share the epoch, the stretches
      // that lie between two of them with no eye movement between are N2; the epoch is R unless
      // those stretches are most of it.
      let between = 0;
      let lastMark = -1;
      let shared = false;
      for (const mark of inEpoch[e]!) {
        if (mark.kind === 2) lastMark = -1;
        else if (mark.kind === 1) {
          shared = true;
          if (lastMark >= 0) between += mark.time - lastMark;
          lastMark = mark.time;
        }
      }
      if (between > EPOCH / 2) {
        stages[e] = STAGE.N2;
        reasons[e] = 12;
      } else {
        definiteR[e] = 1;
        stages[e] = STAGE.R;
        reasons[e] = shared ? 13 : 7;
      }
    }
  }

  // Then the rest, in order. `state` is what sleep is at the end of the epoch before: it carries
  // N2 on until an arousal, and R on until something ends it. `n1Reason` is the rule an N1 epoch
  // is given: 1 at sleep onset and after wake, 2 once an arousal has interrupted N2 or N3, 11 once
  // R has ended without a K-complex or spindle.
  let state: number = STAGE.W;
  let n1Reason = 1;
  for (let e = 0; e < epochs; e += 1) {
    const events = inEpoch[e]!;
    const from = e * EPOCH;
    const before = e > 0 ? stages[e - 1]! : STAGE.W;

    if (stages[e] === STAGE.W) {
      // Sleep that follows wake starts as N1. A K-complex or spindle in the second half of a W
      // epoch, after its last second of wake, has already begun N2.
      state = STAGE.N1;
      n1Reason = 1;
      for (const mark of events) {
        if (mark.kind === 1 && mark.time >= from + EPOCH / 2 && mark.time >= lastWake[e]! + 1) state = STAGE.N2;
      }
      continue;
    }
    if (stages[e] === STAGE.N3) {
      state = STAGE.N3;
      // An arousal after the slow waves leaves N1 behind it, as it does in N2, until a K-complex
      // or spindle begins N2 again.
      for (const mark of events) {
        if (mark.kind === 3) {
          state = STAGE.N1;
          n1Reason = 2;
        } else if (mark.kind === 1 && state === STAGE.N1) state = STAGE.N2;
      }
      continue;
    }
    if (definiteR[e]) {
      state = STAGE.R;
      // What comes after the last eye movement of the epoch decides how sleep leaves it. A
      // K-complex or spindle begins N2, and an arousal after that interrupts it as anywhere. An
      // arousal with slow eye movements behind it ends R in N1.
      let lastQuick = -Infinity;
      for (const mark of events) if (mark.kind === 2) lastQuick = mark.time;
      for (const mark of events) {
        if (mark.time <= lastQuick) continue;
        if (mark.kind === 1) state = STAGE.N2;
        else if (state === STAGE.N2) {
          state = STAGE.N1;
          n1Reason = 2;
        } else if (state === STAGE.R && rollsAfter(mark.time)) {
          state = STAGE.N1;
          n1Reason = 11;
        }
      }
      continue;
    }
    if (stages[e] === STAGE.N2) {
      // Decided above, as the larger part of an epoch that mixes eye movements with K-complexes or spindles.
      state = STAGE.N2;
      continue;
    }

    if (state === STAGE.R) {
      // REM continues without eye movements while chin tone stays low and nothing ends it. An
      // arousal alone does not end it; one followed by slow eye movements does.
      const firstHalfMark = events.some((mark) => mark.kind === 1 && mark.time < from + EPOCH / 2);
      const laterMark = events.some((mark) => mark.kind === 1);
      if (firstHalfMark) {
        stages[e] = STAGE.N2;
        reasons[e] = 10;
        state = STAGE.N2;
      } else if (!toneLow[e] || events.some((mark) => mark.kind === 3 && rollsAfter(mark.time))) {
        stages[e] = STAGE.N1;
        reasons[e] = 11;
        state = laterMark ? STAGE.N2 : STAGE.N1;
        n1Reason = 11;
      } else {
        stages[e] = STAGE.R;
        reasons[e] = 8;
        state = laterMark ? STAGE.N2 : STAGE.R;
      }
      continue;
    }

    // N1 or N2. Walk the epoch: an arousal turns N2 into N1; a K-complex or spindle turns N1 into
    // N2. The epoch takes whichever holds most of it.
    let inN2 = state === STAGE.N2 || state === STAGE.N3;
    const afterN3 = state === STAGE.N3;
    let n2Time = 0;
    let at = from;
    let begun = false;
    let interrupted = false;
    for (const mark of events) {
      if (mark.kind === 2) continue;
      if (inN2) n2Time += mark.time - at;
      at = mark.time;
      if (mark.kind === 3) {
        if (inN2) {
          interrupted = true;
          n1Reason = 2;
        }
        inN2 = false;
      } else {
        if (!inN2) begun = true;
        inN2 = true;
      }
    }
    if (inN2) n2Time += from + EPOCH - at;
    if (n2Time > EPOCH / 2) {
      stages[e] = STAGE.N2;
      // N2 begins in this epoch, or it came in from the epoch before: on from N3, on from N2, out
      // of R, or begun by a K-complex or spindle late in an epoch of N1 or W.
      reasons[e] = begun ? 3 : afterN3 ? 5 : before === STAGE.N2 ? 4 : before === STAGE.R ? 10 : 3;
    } else {
      stages[e] = STAGE.N1;
      reasons[e] = interrupted ? 2 : n1Reason;
    }
    state = inN2 ? STAGE.N2 : STAGE.N1;
    if (inN2) n1Reason = 1;
  }

  // Last, REM reaches back from each definite R epoch over the sleep just before it, as far as
  // chin tone is low and there is no K-complex or spindle, no arousal, and no rolling of the eyes.
  for (let e = 1; e < epochs; e += 1) {
    if (!definiteR[e]) continue;
    // A K-complex, a spindle or an arousal before the first eye movement of the definite epoch stops the reach at once.
    const first = inEpoch[e]![0];
    if (first && first.kind !== 2) continue;
    for (let b = e - 1; b >= 0; b -= 1) {
      if (stages[b] === STAGE.W || stages[b] === STAGE.N3 || stages[b] === STAGE.R || !toneLow[b]) break;
      if (inEpoch[b]!.some((mark) => mark.kind === 1 || mark.kind === 3)) break;
      // The epoch after a K-complex or spindle that came late in the one before is where N2 began
      // or went on: the reach stops there.
      if (b > 0 && inEpoch[b - 1]!.some((mark) => mark.kind === 1 && mark.time >= (b - 1) * EPOCH + EPOCH / 2)) break;
      let rolls = false;
      for (let t = b * EPOCH; t < (b + 1) * EPOCH; t += 1) if (rolling[t]) rolls = true;
      if (rolls) break;
      stages[b] = STAGE.R;
      reasons[b] = 9;
    }
  }

  return { stages, reasons, arousalScored };
}
