import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { EPOCH, REASONS, STAGE } from '../src/score/labels.ts';
import { buildScore, type Score } from '../src/score/score.ts';
import { summarize } from '../src/score/summary.ts';
import type { EventTable } from '../src/score/table.ts';
import { ordinaryNight } from './fixtures.ts';

const tables = (score: Score): EventTable[] =>
  [
    score.slowWaves,
    score.spindles,
    score.vertexWaves,
    score.sawtooth,
    score.eyes,
    score.twitches,
    score.breaths,
    score.heartbeats
  ] as EventTable[];

function fingerprint(score: Score): string {
  const sum = checksum().add(score.labels.stages).add(score.labels.reasons).add(score.tracks.alpha).add(score.tracks.tone);
  for (const table of tables(score)) {
    sum.add(new Uint32Array([table.count]));
    for (const name of table.names) sum.add(table.columns[name]!.subarray(0, table.count));
  }
  return sum.digest();
}

describe('the score of a night', () => {
  const score = buildScore(ordinaryNight(7));

  it('is the same for the same night, and differs for another', () => {
    expect(fingerprint(buildScore(ordinaryNight(7)))).toBe(fingerprint(score));
    expect(fingerprint(buildScore(ordinaryNight(8)))).not.toBe(fingerprint(score));
  });

  it('holds events of every kind, in order of time, with no number missing', () => {
    for (const table of tables(score)) {
      expect(table.count).toBeGreaterThan(0);
      const start = table.columns.start!;
      for (let i = 0; i < table.count; i += 1) {
        if (i > 0) expect(start[i]).toBeGreaterThanOrEqual(start[i - 1]!);
        for (const name of table.names) expect(Number.isFinite(table.columns[name]![i])).toBe(true);
      }
    }
  });

  it('gives every epoch a stage and the rule that decided it', () => {
    const { stages, reasons } = score.labels;
    expect(stages.length).toBe(score.seconds / EPOCH);
    for (let e = 0; e < stages.length; e += 1) {
      expect(stages[e]).toBeLessThanOrEqual(STAGE.R);
      expect(reasons[e]).toBeLessThan(REASONS.length);
      expect(REASONS[reasons[e]!]!.startsWith(['W', 'N1', 'N2', 'N3', 'R'][stages[e]!]!)).toBe(true);
    }
  });

  it('puts spindles and slow waves in NREM sleep, and rapid eye movements in REM', () => {
    const { stages } = score.labels;
    const at = (time: number) => stages[Math.floor(time / EPOCH)]!;
    let inNrem = 0;
    for (let i = 0; i < score.spindles.count; i += 1)
      if ([STAGE.N1, STAGE.N2, STAGE.N3].includes(at(score.spindles.columns.start[i]!) as 1)) inNrem += 1;
    expect(inNrem / score.spindles.count).toBeGreaterThan(0.95);
    let rapid = 0;
    let rapidInRem = 0;
    for (let i = 0; i < score.eyes.count; i += 1) {
      if (score.eyes.columns.kind[i] !== 0) continue;
      rapid += 1;
      if (at(score.eyes.columns.start[i]!) === STAGE.R) rapidInRem += 1;
    }
    expect(rapidInRem / rapid).toBeGreaterThan(0.9);
  });

  it('beats and breathes at a human rate all night', () => {
    expect((60 * score.heartbeats.count) / score.seconds).toBeGreaterThan(45);
    expect((60 * score.heartbeats.count) / score.seconds).toBeLessThan(80);
    expect((60 * score.breaths.count) / score.seconds).toBeGreaterThan(11);
    expect((60 * score.breaths.count) / score.seconds).toBeLessThan(19);
  });
});

describe('healthy nights, on average', () => {
  // A rough check that the whole is in a sane place. The published ranges are held, with their
  // sources, by the validation suite.
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const NIGHTS = 12;
  const nights = Array.from({ length: NIGHTS }, (_, i) => summarize(buildScore(ordinaryNight(100 + i))));

  it('look like a night of sleep', () => {
    expect(mean(nights.map((night) => night.efficiencyPercent))).toBeGreaterThan(82);
    expect(mean(nights.map((night) => night.efficiencyPercent))).toBeLessThan(96);
    expect(mean(nights.map((night) => night.sleepOnsetLatencyMinutes))).toBeGreaterThan(4);
    expect(mean(nights.map((night) => night.sleepOnsetLatencyMinutes))).toBeLessThan(25);
    const [n1, n2, n3, rem] = [0, 1, 2, 3].map((k) => mean(nights.map((night) => night.stagePercent[k]!)));
    expect(n1).toBeLessThan(15);
    expect(n2).toBeGreaterThan(35);
    expect(n3).toBeGreaterThan(12);
    expect(rem).toBeGreaterThan(15);
    expect(rem).toBeLessThan(30);
    expect(mean(nights.map((night) => night.remPeriods))).toBeGreaterThan(3);
  });

  it('are more broken in an older sleeper', () => {
    const older = Array.from({ length: NIGHTS }, (_, i) => summarize(buildScore(ordinaryNight(100 + i, 70))));
    expect(mean(older.map((night) => night.wakeAfterSleepOnsetMinutes))).toBeGreaterThan(
      mean(nights.map((night) => night.wakeAfterSleepOnsetMinutes)) + 15
    );
    expect(mean(older.map((night) => night.arousalIndex))).toBeGreaterThan(mean(nights.map((night) => night.arousalIndex)) + 3);
    expect(mean(older.map((night) => night.stagePercent[2]))).toBeLessThanOrEqual(mean(nights.map((night) => night.stagePercent[2])));
  }, 30_000);
});
