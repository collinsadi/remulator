// What the scoring rules read of a night, to keep beside its truth: the slow tracks at one value
// a second and the tables of events, none of it rounded, with the stage and the rule the engine
// gave every epoch. It is everything a second implementation of the rules needs to score the
// night again and compare, and nothing a scorer could not see in a recording.

import type { EngineNight } from '../night.ts';
import { muscle, slowWave as sw } from '../params/events.ts';
import { EPOCH, STAGE_NAMES } from '../score/labels.ts';
import type { EventTable } from '../score/table.ts';
import { MODEL_VERSION } from '../version.ts';

/** A table of events in full: the names of its columns, how many events, and each column as a list. */
export interface EvidenceTable {
  names: string[];
  count: number;
  columns: Record<string, number[]>;
}

export interface Evidence {
  model: number;
  seconds: number;
  epochSeconds: typeof EPOCH;
  /** What the engine decided: the stage of each epoch and the number of the rule that decided it. */
  stages: string[];
  rules: number[];
  /** For each arousal, 1 if the engine counts it as one a scorer would mark. */
  arousalScored: number[];
  /** How strong the sleeper's alpha rhythm is, against the usual sleeper's. */
  alphaStrength: number;
  /** How much larger a slow wave reads on the trace than the size it is listed with, in microvolts. */
  slowWaveReadsLarger: number;
  /** The level the chin falls to when it is slack, in microvolts: what low chin tone is counted from. */
  slackTone: number;
  /** One value for each second: the strength of the alpha rhythm, whether the eyes are open, the tone of the chin. */
  alpha: number[];
  eyesOpen: number[];
  tone: number[];
  slowWaves: EvidenceTable;
  spindles: EvidenceTable;
  vertexWaves: EvidenceTable;
  eyeMovements: EvidenceTable;
  arousals: EvidenceTable;
}

function tableOf(table: EventTable): EvidenceTable {
  const columns: Record<string, number[]> = {};
  for (const name of table.names) columns[name] = Array.from(table.columns[name]!.subarray(0, table.count));
  return { names: [...table.names], count: table.count, columns };
}

export function evidenceOf(night: EngineNight): Evidence {
  const { score } = night;
  const run = score.drivers;
  return {
    model: MODEL_VERSION,
    seconds: score.seconds,
    epochSeconds: EPOCH,
    stages: Array.from(score.labels.stages, (stage) => STAGE_NAMES[stage]!),
    rules: Array.from(score.labels.reasons),
    arousalScored: Array.from(score.labels.arousalScored.subarray(0, run.arousals.count)),
    alphaStrength: score.sleeper.alphaStrength,
    slowWaveReadsLarger: sw.readsLarger,
    slackTone: muscle.rem,
    alpha: Array.from(score.tracks.alpha),
    eyesOpen: Array.from(score.tracks.eyesOpen),
    tone: Array.from(score.tracks.tone),
    slowWaves: tableOf(score.slowWaves),
    spindles: tableOf(score.spindles),
    vertexWaves: tableOf(score.vertexWaves),
    eyeMovements: tableOf(score.eyes),
    arousals: tableOf(run.arousals)
  };
}
