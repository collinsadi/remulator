// The truth of a night, as data to keep beside a recording: every stage with the rule that
// decided it, every event the engine made, the figures of a sleep report, and the settings that
// make the same night again. A recording holds what a device saw; this holds what happened.

import type { EngineNight } from '../night.ts';
import { slowWave as sw } from '../params/events.ts';
import { POSITIONS } from '../score/drivers.ts';
import { EPOCH, REASONS, STAGE_NAMES } from '../score/labels.ts';
import { summarize, type NightSummary } from '../score/summary.ts';
import type { EventTable } from '../score/table.ts';
import type { Answer, DreamReport, NightConfig } from '../types.ts';
import { MODEL_VERSION } from '../version.ts';

/** A table of events as plain lists: the names of its columns, then one list of numbers for each event. */
export interface TruthTable {
  columns: string[];
  rows: number[][];
}

export interface Truth {
  model: number;
  config: NightConfig;
  seconds: number;
  summary: NightSummary;
  epochSeconds: typeof EPOCH;
  /** One for each epoch. */
  stages: string[];
  /** What the scoring rules counted: enough for anyone to apply the rules again to the events below. */
  scoring: {
    /** The size, in microvolts, from which a slow wave counts toward N3, as it reads on the trace. */
    slowWaveMicrovolts: number;
    /** How much larger a slow wave reads on the trace than the size it is listed with. */
    slowWaveReadsLarger: number;
    /** The share of an epoch that such waves must fill for N3. */
    slowWaveShare: number;
  };
  /** For each epoch, which entry of `ruleTexts` decided its stage. */
  rules: number[];
  ruleTexts: string[];
  /** For each epoch, the position of the body when it began. */
  positions: string[];
  /** One value for each minute: the depth of NREM sleep (0 in wake and REM) and the tone of the chin muscle. */
  minutes: { depth: number[]; tone: number[] };
  events: Record<string, TruthTable>;
  /** What the sleeper said each time a call woke them. Its words are not the engine's. */
  reports: DreamReport[];
  /** What came of each question put to the sleeper. */
  answers: Answer[];
  /** When a click was aimed at a slow oscillation, where the night's protocol aims them. */
  clicks: number[];
}

/** To the fourth decimal: finer than any use of the truth, and it keeps the file small. */
const rounded = (value: number): number => (Number.isFinite(value) ? Math.round(value * 10000) / 10000 : value);

function tableOf(table: EventTable, extra: Record<string, ArrayLike<number>> = {}): TruthTable {
  const names = [...table.names];
  const added = Object.keys(extra);
  const rows: number[][] = [];
  for (let i = 0; i < table.count; i += 1) {
    const row = names.map((name) => rounded(table.columns[name]![i]!));
    for (const name of added) row.push(rounded(extra[name]![i]!));
    rows.push(row);
  }
  return { columns: [...names, ...added], rows };
}

export function truthOf(night: EngineNight): Truth {
  const { score } = night;
  const run = score.drivers;
  const epochs = score.labels.stages.length;
  const perMinute = (values: ArrayLike<number>): number[] => {
    const out: number[] = [];
    for (let t = 0; t + 60 <= score.seconds; t += 60) {
      let sum = 0;
      for (let k = 0; k < 60; k += 1) sum += values[t + k]!;
      out.push(rounded(sum / 60));
    }
    return out;
  };
  return {
    model: MODEL_VERSION,
    config: night.config,
    seconds: score.seconds,
    summary: summarize(score),
    epochSeconds: EPOCH,
    scoring: { slowWaveMicrovolts: 75, slowWaveReadsLarger: sw.readsLarger, slowWaveShare: 0.2 },
    stages: Array.from(score.labels.stages, (stage) => STAGE_NAMES[stage]!),
    rules: Array.from(score.labels.reasons),
    ruleTexts: [...REASONS],
    positions: Array.from({ length: epochs }, (_, epoch) => POSITIONS[run.position[epoch * EPOCH]!]!),
    minutes: { depth: perMinute(run.depth), tone: perMinute(score.tracks.tone) },
    events: {
      slowWaves: tableOf(score.slowWaves),
      spindles: tableOf(score.spindles),
      vertexWaves: tableOf(score.vertexWaves),
      sawtoothWaves: tableOf(score.sawtooth),
      eyeMovements: tableOf(score.eyes),
      twitches: tableOf(score.twitches),
      arousals: tableOf(run.arousals, { scored: score.labels.arousalScored }),
      wakeBouts: tableOf(run.wakeBouts),
      positionChanges: tableOf(run.moves),
      remPeriods: tableOf(run.remPeriods),
      breaths: tableOf(score.breaths),
      heartbeats: tableOf(score.heartbeats),
      sounds: tableOf(run.sounds),
      acts: tableOf(run.acts),
      breathing: tableOf(score.breathing),
      partialArousals: tableOf(run.partials),
      // What was lived, stretch by stretch: 0 nothing, 1 an experience that would not be recalled, 2 one that would.
      experiences: tableOf(score.dreams.experiences),
      // The stretches of a dream that was lucid: `signal` is when the sleeper began to signal it with the eyes, or -1.
      lucidity: tableOf(score.dreams.lucidity)
    },
    reports: night.reports(),
    clicks: [...score.clicks],
    answers: night.answers()
  };
}
