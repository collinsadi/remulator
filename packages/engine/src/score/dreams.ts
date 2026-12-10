// What the sleeper is living through, second by second: nothing, an experience that would be lost
// on waking, or one that would be recalled. No recording shows it outright. It is drawn by rule
// from the stage of the moment, the hour of the night and the sleeper's own readiness to recall a
// dream, and it leaves a trace at the back of the head, which the synthesizer draws.
//
// Nothing here looks ahead, and nothing here changes how the night is slept: what a second holds
// depends on the night up to that second, and the drivers never read it.

import { clamp, exp, pow } from '../core/maths.ts';
import { stream, STREAM, uniform } from '../core/rng.ts';
import type { Tuned } from '../model/causes.ts';
import { cueing, dialogue, experience, hotZone, lucid as lucidParams, report } from '../params/dreams.ts';
import type { DreamReport } from '../types.ts';
import { REM, WAKE, type DriverRun } from './drivers.ts';
import { K_COMPLEX_MICROVOLTS, SPINDLE_MICROVOLTS, SPINDLE_SECONDS } from './labels.ts';
import { addEvent, createTable, firstFrom, type EventTable } from './table.ts';
import type { SlowWaves, Spindles } from './waves.ts';

/** What a moment of sleep holds. */
export const LIVED = { none: 0, unrecalled: 1, recalled: 2 } as const;

export interface Dreams {
  /** For each second, one of LIVED. Nothing, while the sleeper is awake. */
  lived: Uint8Array;
  /** For each second, how far the trace of an experience has come at the back of the head: 0 to 1. */
  trace: Float32Array;
  /** The stretches of sleep through which what is lived stays the same: `lived` is one of LIVED. */
  experiences: EventTable<'start' | 'duration' | 'lived'>;
  /** For each second of sleep, the stage it is counted as: one of N1, N2, N3, R. */
  stages: Uint8Array;
  /** For each second, 1 while a dream is lucid. */
  lucid: Uint8Array;
  /** For each second, 1 while a dream holds a cue that was taken into it. */
  cued: Uint8Array;
  /** The stretches of a dream that is lucid: `signal` is when the sleeper began to signal it with the eyes, or -1. */
  lucidity: EventTable<'start' | 'duration' | 'signal'>;
  /** The movements of the eyes made on purpose, to signal a lucid dream or to answer, for the eyes' own table: `dx` in degrees, to the right. */
  signals: { start: number; duration: number; dx: number }[];
  /** What came of each question: `outcome` one of ANSWERED, `given` the times the eyes went left and back (-1 where it cannot be read), `start` when the answer began (-1 for none). */
  answers: { at: number; asked: number; outcome: number; given: number; start: number }[];
}

/** What came of a question, by number. */
export const ANSWERED = { correct: 0, incorrect: 1, unclear: 2, none: 3 } as const;

/** What of the sleeper the dream layer reads: their readiness to recall a dream and to become lucid, and whether they were asked to signal it. */
export interface Dreamer {
  recall: number;
  lucid: number;
  signal: boolean;
  /** The questions put to the sleeper: when, and their right answers. */
  questions: readonly { at: number; answer: number }[];
  /** The cues given: when, and of what kind (0 a sound, 1 a light, 2 a vibration). */
  cues: readonly { at: number; kind: number }[];
}

/** The seconds to a slot. A draw is for a slot of the night: its place, never its turn. */
const SLOT = 10;
// Which draw of a slot is for what.
const X = { changes: 0, which: 1, story: 2, vivid: 3, lucid: 4, signal: 5, answer: 6, answerAfter: 7, otherAnswer: 8, cue: 9 } as const;
/** How far past the depth at which N2 gives way to N3 the sleep must go before it counts as the other. */
const HOLD = 0.01;
/** The stages the shares are given for, by number: as `DREAM_STAGES`. */
export const [N1, N2, N3, R] = [0, 1, 2, 3] as const;

/**
 * The share of moments that hold an experience that would be recalled, and the share that hold one
 * that would be lost, for a moment of sleep: in a stage (one of N1, N2, N3, R), at an hour of the
 * night, for a sleeper who recalls a dream as readily as `recall` says (0 to 1; one half is the usual).
 */
export function sharesOf(
  shares: typeof experience,
  stage: number,
  hours: number,
  recall: number,
  into: [number, number] = [0, 0]
): [number, number] {
  const recalled = shares.recalled[stage]!;
  const unrecalled = shares.unrecalled[stage]!;
  // The sleeper's own readiness: as many times the odds one way as the other.
  let odds = pow(shares.trait, 2 * (recall - 0.5));
  // Later in the night more is recalled, in N2 and N3: counted from the hour at which the stage has its own shares.
  if (stage === N2 || stage === N3) odds *= pow(shares.later, hours - shares.middles[stage - 1]!);
  const rest = 1 - recalled;
  const now = (recalled * odds) / (recalled * odds + rest);
  into[0] = now;
  // What is not recalled keeps its own two shares of what is left.
  into[1] = rest > 0 ? (unrecalled * (1 - now)) / rest : 0;
  return into;
}

/** What the scoring rules count as a sign of N2: a K-complex or a spindle large and long enough to be seen. */
export interface Signs {
  slowWaves: SlowWaves;
  spindles: Spindles;
}

export function buildDreams(seed: number, run: DriverRun, night: Tuned, dreamer: Dreamer, signs: Signs): Dreams {
  const { recall } = dreamer;
  const shares = night.of(experience);
  const draws = stream(seed, STREAM.dreams);
  const n = run.seconds;
  const lived = new Uint8Array(n);
  const trace = new Float32Array(n);
  const stages = new Uint8Array(n);
  const lucid = new Uint8Array(n);
  const lucidity: Dreams['lucidity'] = createTable(['start', 'duration', 'signal'], 16);
  const signals: Dreams['signals'] = [];
  const share: [number, number] = [0, 0];
  // A dream that has turned lucid: from when, and when its signal is to be given.
  let lucidFrom = -1;
  let signalAt = -1;
  const endLucid = (at: number): void => {
    if (lucidFrom < 0) return;
    // The signal is given only if the dream is still lucid when its last movement is made.
    const given = signalAt >= 0 && signalAt + 5 * lucidParams.signalGap <= at;
    addEvent(lucidity, { start: lucidFrom, duration: at - lucidFrom, signal: given ? signalAt : -1 });
    if (given) {
      const [d, gap] = [lucidParams.signalDegrees, lucidParams.signalGap];
      // Left, right, left, right, and back to the middle: each a quick movement of the eyes.
      [-d, 2 * d, -2 * d, 2 * d, -d].forEach((dx, k) =>
        signals.push({ start: signalAt + k * gap, duration: 0.02 + 0.0022 * Math.abs(dx), dx })
      );
    }
    lucidFrom = -1;
    signalAt = -1;
  };

  // When a scorer would have seen a sign of N2, in time order: a K-complex, or a spindle.
  const seen: number[] = [];
  const { slowWaves, spindles } = signs;
  for (let i = 0; i < slowWaves.count; i += 1)
    if (slowWaves.columns.amplitude[i]! >= K_COMPLEX_MICROVOLTS) seen.push(slowWaves.columns.start[i]!);
  for (let i = 0; i < spindles.count; i += 1) {
    if (spindles.columns.duration[i]! >= SPINDLE_SECONDS && spindles.columns.amplitude[i]! >= SPINDLE_MICROVOLTS)
      seen.push(spindles.columns.start[i]!);
  }
  seen.sort((a, b) => a - b);
  let nextSign = 0;
  let lastSign = -Infinity;
  let nextArousal = 0;
  let lastArousal = -Infinity;

  // One slot after another. What a slot holds is what the slot before held, unless the sleeper has
  // only now fallen asleep, has gone from one stage into another, or the draw says it changes: then
  // it is drawn anew, from the shares of the moment. The stage of the moment is told as a scorer
  // tells it, from what has already happened: REM; N3 where the sleep is deep; N2 where a K-complex
  // or a spindle has come since the last arousal; N1 where none has. N3 is counted as left only when
  // the sleep has come a little out of it, so that sleep that wavers at the edge does not draw again and again.
  let holds: number = LIVED.none;
  let asleep = false;
  let stage: number = N1;
  // The cues in order of time, and when the last one given in REM sleep was: a lucid dream is more likely for a while after it.
  const cues = [...dreamer.cues].sort((a, b) => a.at - b.at);
  let nextCue = 0;
  let lastRemCue = -Infinity;
  for (let slot = 0; slot * SLOT < n; slot += 1) {
    const first = slot * SLOT;
    for (; nextSign < seen.length && seen[nextSign]! <= first; nextSign += 1) lastSign = seen[nextSign]!;
    for (; nextCue < cues.length && cues[nextCue]!.at <= first; nextCue += 1) {
      const at = Math.floor(cues[nextCue]!.at);
      if (at < n && run.hidden[at] === REM) lastRemCue = cues[nextCue]!.at;
    }
    for (; nextArousal < run.arousals.count && run.arousals.columns.start[nextArousal]! <= first; nextArousal += 1) {
      lastArousal = run.arousals.columns.start[nextArousal]! + run.arousals.columns.duration[nextArousal]!;
    }
    night.at(first);
    const hidden = run.hidden[first]!;
    if (hidden === WAKE) {
      asleep = false;
      holds = LIVED.none;
      endLucid(first);
      continue;
    }
    const depth = run.depth[first]!;
    let now: number;
    if (hidden === REM) now = R;
    else if (depth > shares.deepest + HOLD || (stage === N3 && depth > shares.deepest - HOLD)) now = N3;
    else now = lastSign > lastArousal ? N2 : N1;
    const moved = now !== stage;
    stage = now;
    const stays = exp(-SLOT / (now === R ? shares.lastsRem : shares.lasts));
    if (!asleep || moved || uniform(draws, slot, X.changes) >= stays) {
      sharesOf(shares, now, first / 3600, recall, share);
      const draw = uniform(draws, slot, X.which);
      holds = draw < share[0] ? LIVED.recalled : draw < share[0] + share[1] ? LIVED.unrecalled : LIVED.none;
      // A dream drawn anew is another dream: one that was lucid is over.
      endLucid(first);
    }
    asleep = true;
    // A dream in REM may turn lucid, more readily for a sleeper given to it, and more readily late in the night.
    if (lucidFrom < 0 && now === R && holds === LIVED.recalled && dreamer.lucid > 0) {
      const after = first - lastRemCue < cueing.lucidMinutes * 60 ? cueing.lucidAfter : 1;
      if (uniform(draws, slot, X.lucid) < (after * dreamer.lucid * (first / 3600 / 4)) / lucidParams.slots) {
        lucidFrom = first;
        const [soonest, latest] = lucidParams.signalAfter;
        signalAt = dreamer.signal ? first + soonest + (latest - soonest) * uniform(draws, slot, X.signal) : -1;
      }
    }
    // An awakening inside the slot ends it there.
    for (let t = first; t < first + SLOT && t < n; t += 1) {
      if (run.hidden[t] === WAKE) {
        endLucid(t);
        break;
      }
      lived[t] = holds;
      stages[t] = now;
      if (lucidFrom >= 0) lucid[t] = 1;
    }
  }

  // The trace comes and goes over some seconds, behind what is lived. The stretches are listed as they are found.
  const step = 1 / hotZone.seconds;
  const experiences: Dreams['experiences'] = createTable(['start', 'duration', 'lived'], 256);
  let level = 0;
  let from = -1;
  for (let t = 0; t <= n; t += 1) {
    const awake = t === n || run.hidden[t] === WAKE;
    if (from >= 0 && (awake || lived[t] !== lived[from])) {
      addEvent(experiences, { start: from, duration: t - from, lived: lived[from]! });
      from = -1;
    }
    if (t === n) break;
    if (!awake && from < 0) from = t;
    level = lived[t] === LIVED.none ? Math.max(0, level - step) : Math.min(1, level + step);
    trace[t] = level;
  }
  endLucid(n);

  // The cues. One given during a dream that does not wake the sleeper may be taken into it, more readily in REM
  // sleep: from then on the dream holds it, for as long as it goes on.
  const cued = new Uint8Array(n);
  for (const { at, kind } of cues) {
    const second = Math.floor(at);
    if (second < 0 || second >= n || lived[second] === LIVED.none || run.hidden[Math.min(n - 1, second + 3)] === WAKE) continue;
    const enters = cueing.enters[kind]! * (stages[second] === R ? 1 : 0.5);
    if (uniform(draws, second, X.cue) >= enters) continue;
    for (let t = second; t < n && lived[t] === lived[second] && run.hidden[t] !== WAKE; t += 1) cued[t] = 1;
  }

  // The questions. A sleeper answers only while the dream is lucid, and then not always, nor always rightly.
  // Whether, and how, is drawn by the second the question is put in.
  const answers: Dreams['answers'] = [];
  for (const { at, answer } of [...dreamer.questions].sort((a, b) => a.at - b.at)) {
    const second = Math.max(0, Math.min(n - 1, Math.floor(at)));
    let outcome: number = ANSWERED.none;
    if (lucid[second]) {
      const draw = uniform(draws, second, X.answer);
      const [correct, incorrect, unclear] = dialogue.shares;
      outcome =
        draw < correct!
          ? ANSWERED.correct
          : draw < correct! + incorrect!
            ? ANSWERED.incorrect
            : draw < correct! + incorrect! + unclear!
              ? ANSWERED.unclear
              : ANSWERED.none;
    }
    if (outcome === ANSWERED.none) {
      answers.push({ at, asked: answer, outcome, given: -1, start: -1 });
      continue;
    }
    const [soonest, latest] = dialogue.after;
    const start = at + soonest + (latest - soonest) * uniform(draws, second, X.answerAfter);
    // A wrong answer is another number of times; one that cannot be read is a few small movements.
    const other = 1 + ((answer + Math.floor(1 + 3 * uniform(draws, second, X.otherAnswer))) % 4);
    const given =
      outcome === ANSWERED.correct ? answer : outcome === ANSWERED.incorrect ? (other === answer ? 1 + (answer % 4) : other) : -1;
    const [d, gap] = [dialogue.degrees, dialogue.gap];
    const moves =
      given > 0
        ? [-d, ...Array.from({ length: 2 * given - 1 }, (_, k) => (k % 2 === 0 ? 2 * d : -2 * d)), -d]
        : [-0.35 * d, 0.6 * d, -0.25 * d];
    moves.forEach((dx, k) => signals.push({ start: start + k * gap, duration: 0.02 + 0.0022 * Math.abs(dx), dx }));
    answers.push({ at, asked: answer, outcome, given, start });
  }
  signals.sort((a, b) => a.start - b.start);
  return { lived, trace, experiences, stages, lucid, cued, lucidity, signals, answers };
}

const STAGE_NAMES = ['N1', 'N2', 'N3', 'R'] as const;
const EXPERIENCE_NAMES = ['none', 'unrecalled', 'recalled'] as const;

/**
 * What a sleeper woken at a moment says of what was going on: read from the second the call took
 * effect in, the last that is still sleep, and from draws keyed by that second, so the same
 * awakening always gives the same report.
 */
export function reportOf(seed: number, run: DriverRun, dreams: Dreams, at: number): DreamReport {
  const second = Math.max(0, Math.min(run.seconds - 1, Math.floor(at)));
  const told: DreamReport = { at, stage: 'W', experience: 'awake', length: null, vivid: null, story: null, lucid: null, cue: null };
  if (run.hidden[second] === WAKE) return told;
  const stage = dreams.stages[second]!;
  told.stage = STAGE_NAMES[stage]!;
  told.experience = EXPERIENCE_NAMES[dreams.lived[second]!]!;
  if (dreams.lived[second] !== LIVED.recalled) return told;
  // How long it had gone on: from the start of the stretch it belongs to.
  const table = dreams.experiences;
  const row = Math.max(0, firstFrom(table, second + 1) - 1);
  const age = second + 1 - table.columns.start[row]!;
  told.length = age < report.shortUnder ? 'short' : age < report.longFrom ? 'medium' : 'long';
  const draws = stream(seed, STREAM.dreams);
  told.story = uniform(draws, second, X.story) < report.story[stage]!;
  told.vivid = clamp(report.vivid[stage]! + 0.3 * (uniform(draws, second, X.vivid) - 0.5), 0, 1);
  told.lucid = dreams.lucid[second] === 1;
  told.cue = dreams.cued[second] === 1;
  return told;
}
