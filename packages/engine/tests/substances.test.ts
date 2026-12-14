import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { patchesOf, tuningOf } from '../src/model/causes.ts';
import * as structure from '../src/params/structure.ts';
import { substances as what } from '../src/params/substances.ts';
import { buildScore, type Score } from '../src/score/score.ts';
import { type NightSigns, type NightSummary, summarize, summarizeSigns } from '../src/score/summary.ts';
import type { EventTable } from '../src/score/table.ts';
import type { NightConfig, Substance, SubstanceId } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

/** The night of a sleeper of 35, 23:00 to 07:00, after what was taken. */
const nightAfter = (seed: number, ...taken: Substance[]): NightConfig => ({
  ...ordinaryNight(seed, 35, seed % 2 ? 'female' : 'male'),
  substances: taken
});
const took = (id: SubstanceId, dose: number, takenAt: string): Substance => ({ id, dose, takenAt });
const SEEDS = [51, 52, 53, 54, 55, 56, 57, 58];
const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** What a night shows that these tests read. */
interface Shown {
  readonly summary: NightSummary;
  readonly signs: NightSigns;
  readonly spindles: number;
}
const shownBy = new Map<string, Shown[]>();
/**
 * What the eight sleepers' nights show after what was taken. A night made again from the same settings is the same
 * night, so each is made once, and only what is read of it is kept.
 */
function shownAfter(taken: Substance[]): Shown[] {
  const key = JSON.stringify(taken);
  let shown = shownBy.get(key);
  if (shown === undefined) {
    shown = SEEDS.map((seed) => {
      const score = buildScore(nightAfter(seed, ...taken));
      return { summary: summarize(score), signs: summarizeSigns(score), spindles: score.spindles.count };
    });
    shownBy.set(key, shown);
  }
  return shown;
}
/** The mean of a figure over the eight sleepers' nights after what was taken. */
const over = (pick: (shown: Shown) => number, ...taken: Substance[]): number => mean(shownAfter(taken).map(pick));
const report = (pick: (summary: NightSummary) => number, ...taken: Substance[]): number => over((shown) => pick(shown.summary), ...taken);
const sign = (pick: (signs: NightSigns) => number, ...taken: Substance[]): number => over((shown) => pick(shown.signs), ...taken);

/** One checksum of the course of a night, or of its first seconds. */
function sumOf(score: Score, upTo = score.seconds): string {
  const sum = checksum();
  for (const name of ['hidden', 'depth', 'pressure', 'aroused', 'position'] as const) sum.add(score.drivers[name].subarray(0, upTo));
  sum.add(score.tracks.tone.subarray(0, upTo));
  sum.add(score.labels.stages.subarray(0, Math.floor(upTo / 30) - 1));
  for (const table of [
    score.drivers.arousals,
    score.spindles,
    score.slowWaves,
    score.eyes,
    score.breaths,
    score.heartbeats
  ] as EventTable[]) {
    let count = 0;
    while (count < table.count && table.columns.start![count]! < upTo) count += 1;
    sum.add(new Uint32Array([count]));
    sum.add(table.columns.start!.subarray(0, count));
  }
  return sum.digest();
}

const ALL: SubstanceId[] = ['caffeine', 'alcohol', 'cannabis', 'sleeping-pill', 'antidepressant', 'melatonin', 'withdrawal'];

describe('every substance', () => {
  const ordinary = sumOf(buildScore(nightAfter(51)));

  it.each(ALL)('makes another night of it, and the same night when none of it was taken: %s', (id) => {
    expect(sumOf(buildScore(nightAfter(51, took(id, 0, '22:00'))))).toBe(ordinary);
    expect(sumOf(buildScore(nightAfter(51, took(id, 1, '22:00'))))).not.toBe(ordinary);
  });

  it.each(ALL)('can be taken up at any second and is the same night: %s', (id) => {
    const config = nightAfter(53, took(id, 2, '21:30'));
    const whole = buildScore(config);
    for (const from of [2000, 12345])
      expect([id, from, sumOf(buildScore(config, { resume: { from, score: whole } }))]).toEqual([id, from, sumOf(whole)]);
  });

  it('does more for a second unit, and less than as much again', () => {
    const lost = (cups: number): number =>
      report((s) => s.totalSleepMinutes) - report((s) => s.totalSleepMinutes, took('caffeine', cups, '21:00'));
    const [one, two, four] = [lost(1), lost(2), lost(4)];
    expect(one).toBeGreaterThan(1);
    expect(two).toBeGreaterThan(one);
    expect(two).toBeLessThan(2 * one + 3);
    expect(four).toBeGreaterThan(two);
    expect(what.more).toBeGreaterThan(0);
    expect(what.more).toBeLessThan(1);
  });
});

describe('when it was taken', () => {
  const strengthAt = (taken: Substance, seconds: number, which = 0): number => {
    const patch = patchesOf(nightAfter(51, taken))[which]!;
    return (patch.amount ?? 1) * (patch.course ? patch.course(seconds) : 1);
  };

  it('is the last time the clock showed that hour before lights-out, or a moment of the night itself', () => {
    // An hour before bed, coffee is at its strongest as the night begins, and half of it is left six hours on.
    const evening = took('caffeine', 1, '22:00');
    expect(strengthAt(evening, 0)).toBeCloseTo(1, 9);
    expect(strengthAt(evening, what.caffeine.halfLife * 3600)).toBeCloseTo(0.5, 9);
    // At the moment of lights-out it has only begun to be taken up.
    expect(strengthAt(took('caffeine', 1, '23:00'), 0)).toBe(0);
    expect(strengthAt(took('caffeine', 1, '23:00'), 1800)).toBeCloseTo(0.5, 9);
    // In the morning: sixteen hours before bed, and not eight hours after it.
    const morning = strengthAt(took('caffeine', 1, '07:00'), 0);
    expect(morning).toBeGreaterThan(0.1);
    expect(morning).toBeLessThan(0.25);
    // At two in the night: nothing before it, and its rise after.
    const inTheNight = took('caffeine', 1, '02:00');
    expect(strengthAt(inTheNight, 3 * 3600 - 1)).toBe(0);
    expect(strengthAt(inTheNight, 3 * 3600 + 1800)).toBeCloseTo(0.5, 9);
  });

  it('changes nothing of the night before it', () => {
    const [with_, without] = [buildScore(nightAfter(52, took('caffeine', 3, '02:00'))), buildScore(nightAfter(52))];
    const taken = 3 * 3600;
    expect(sumOf(with_, taken)).toBe(sumOf(without, taken));
    expect(sumOf(with_)).not.toBe(sumOf(without));
  });

  it('is cleared: alcohol at a steady rate, and the restlessness it leaves comes after', () => {
    const drinks = took('alcohol', 3, '22:00');
    // In the blood: the three drinks less an hour's clearing as the night begins, and none five hours after they were drunk.
    expect(strengthAt(drinks, 0)).toBeCloseTo(1 + (3 - what.alcohol.clearedPerHour - 1) * what.more, 9);
    const cleared = (3 / what.alcohol.clearedPerHour - 1) * 3600;
    expect(strengthAt(drinks, cleared + 60)).toBe(0);
    expect(strengthAt(drinks, cleared - 1800)).toBeGreaterThan(0);
    // What follows: nothing while there is alcohol left, all of it half an hour after, and gone some hours on.
    expect(strengthAt(drinks, cleared - 60, 1)).toBe(0);
    expect(strengthAt(drinks, cleared + 1800, 1)).toBeCloseTo(1 + 2 * what.more, 9);
    expect(strengthAt(drinks, cleared + 1800 + what.alcohol.reboundHours * 3600 + 60, 1)).toBe(0);
  });

  it('does not matter for what is taken every day', () => {
    for (const id of ['antidepressant', 'melatonin', 'withdrawal'] as const) {
      expect(sumOf(buildScore(nightAfter(51, took(id, 1, '08:00'))))).toBe(sumOf(buildScore(nightAfter(51, took(id, 1, '21:00')))));
      expect(patchesOf(nightAfter(51, took(id, 1, '08:00')))[0]!.course).toBeUndefined();
    }
  });
});

describe('what each does', () => {
  it('coffee: sleep comes slower, is lighter and shorter', () => {
    const cups = took('caffeine', 2, '21:00');
    expect(report((s) => s.sleepOnsetLatencyMinutes, cups)).toBeGreaterThan(report((s) => s.sleepOnsetLatencyMinutes) * 1.1);
    expect(report((s) => s.stagePercent[2], cups)).toBeLessThan(report((s) => s.stagePercent[2]));
    expect(report((s) => s.totalSleepMinutes, cups)).toBeLessThan(report((s) => s.totalSleepMinutes));
  });

  it('alcohol: sleep comes fast and holds while it lasts, with less REM; then the night is restless', () => {
    const drinks = took('alcohol', 3, '22:00');
    expect(report((s) => s.sleepOnsetLatencyMinutes, drinks)).toBeLessThan(report((s) => s.sleepOnsetLatencyMinutes));
    expect(sign((s) => s.wakeFirstHalfMinutes, drinks)).toBeLessThan(sign((s) => s.wakeFirstHalfMinutes));
    expect(sign((s) => s.wakeSecondHalfMinutes, drinks)).toBeGreaterThan(sign((s) => s.wakeSecondHalfMinutes) * 1.1);
    expect(sign((s) => s.remFirstHalfMinutes, drinks)).toBeLessThan(sign((s) => s.remFirstHalfMinutes));
    expect(sign((s) => s.n3FirstHalfMinutes, drinks)).toBeGreaterThan(sign((s) => s.n3FirstHalfMinutes));
  });

  it('a sleeping pill: fewer awakenings, more spindles, smaller slow waves', () => {
    const pill = took('sleeping-pill', 1, '22:45');
    expect(report((s) => s.awakenings, pill)).toBeLessThan(report((s) => s.awakenings) * 0.9);
    expect(sign((s) => s.slowWaveMicrovoltsEarly, pill)).toBeLessThan(sign((s) => s.slowWaveMicrovoltsEarly) * 0.95);
    expect(over((shown) => shown.spindles, pill)).toBeGreaterThan(over((shown) => shown.spindles) * 1.03);
  });

  it('an antidepressant: REM late and short, and eyes, chin and legs that move where they should not', () => {
    const daily = took('antidepressant', 1, '08:00');
    expect(report((s) => s.remLatencyMinutes, daily)).toBeGreaterThan(report((s) => s.remLatencyMinutes) * 1.15);
    expect(report((s) => s.stagePercent[3], daily)).toBeLessThan(report((s) => s.stagePercent[3]) * 0.85);
    expect(sign((s) => s.eyeMovementsPerMinuteLight)).toBeLessThan(0.05);
    expect(sign((s) => s.eyeMovementsPerMinuteLight, daily)).toBeGreaterThan(0.1);
    expect(sign((s) => s.limbSeriesPerHour, daily)).toBeGreaterThan(3);
    expect(sign((s) => s.chinActiveShareRem, daily)).toBeGreaterThan(sign((s) => s.chinActiveShareRem) * 1.5);
  });

  it('cannabis, melatonin and the nights after stopping, each in its own way', () => {
    // Cannabis: what it does is small beside the difference between two nights, so it is read off the night's parameters.
    const smoked = tuningOf(nightAfter(51, took('cannabis', 1, '22:30')));
    smoked.at(1800);
    expect(smoked.of(structure.rem).longestMinutes).toBeLessThan(structure.rem.longestMinutes * 0.9);
    expect(smoked.of(structure.onset).minutes).toBeLessThan(structure.onset.minutes * 0.9);
    smoked.at(7 * 3600);
    expect(smoked.of(structure.rem).longestMinutes).toBeGreaterThan(structure.rem.longestMinutes * 0.9);
    expect(report((s) => s.sleepOnsetLatencyMinutes, took('melatonin', 1, '21:00'))).toBeLessThan(
      report((s) => s.sleepOnsetLatencyMinutes)
    );
    const stopped = took('withdrawal', 1, '08:00');
    expect(report((s) => s.remLatencyMinutes, stopped)).toBeLessThan(report((s) => s.remLatencyMinutes) * 0.9);
    expect(sign((s) => s.eyeMovementsPerMinuteRem, stopped)).toBeGreaterThan(sign((s) => s.eyeMovementsPerMinuteRem) * 1.1);
    expect(report((s) => s.sleepOnsetLatencyMinutes, stopped)).toBeGreaterThan(report((s) => s.sleepOnsetLatencyMinutes));
  });
});
