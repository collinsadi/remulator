import { describe, expect, it } from 'vitest';
import { patchesOf } from '../src/model/causes.ts';
import { debtAfter, nightAfter } from '../src/model/nights.ts';
import { createNight } from '../src/night.ts';
import { room as where } from '../src/params/room.ts';
import { pressure } from '../src/params/structure.ts';
import { buildScore } from '../src/score/score.ts';
import { summarize, summarizeSigns } from '../src/score/summary.ts';
import type { NightConfig, Room } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

const SEEDS = [61, 62, 63, 64, 65, 66, 67, 68];
const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const nightIn = (seed: number, room: Partial<Room> = {}): NightConfig => {
  const config = ordinaryNight(seed, 35, seed % 2 ? 'female' : 'male');
  return { ...config, night: { ...config.night, room: { ...config.night.room, ...room } } };
};

describe('the room', () => {
  const strengths = (room: Partial<Room>): Record<string, number> =>
    Object.fromEntries(patchesOf(nightIn(61, room)).map((patch) => [patch.from, patch.amount ?? 1]));

  it('changes nothing while it is quiet, dark and cool, or cold', () => {
    expect(patchesOf(nightIn(61))).toEqual([]);
    expect(patchesOf(nightIn(61, { noiseDb: where.quiet, lightLux: where.dark, temperatureC: where.warmest }))).toEqual([]);
    expect(patchesOf(nightIn(61, { temperatureC: 8 }))).toEqual([]);
  });

  it('counts noise by the ten decibels, light mostly from its first few lux, and heat by the degree', () => {
    expect(strengths({ noiseDb: 55 })).toEqual({ noise: 2 });
    expect(strengths({ lightLux: where.dim }).light).toBeCloseTo(where.dimShare, 9);
    expect(strengths({ lightLux: where.lit })).toEqual({ light: 1 });
    expect(strengths({ lightLux: 500 })).toEqual({ light: 1 });
    expect(strengths({ lightLux: 3 }).light).toBeGreaterThan(0);
    expect(strengths({ lightLux: 3 }).light).toBeLessThan(where.dimShare);
    expect(strengths({ temperatureC: where.hot })).toEqual({ heat: 1 });
    expect(strengths({ temperatureC: 28 }).heat).toBeCloseTo(0.5, 9);
    expect(strengths({ temperatureC: 45 })).toEqual({ heat: 1.5 });
    expect(Object.keys(strengths({ noiseDb: 60, lightLux: 10, temperatureC: 30 }))).toEqual(['noise', 'light', 'heat']);
  });

  it('breaks sleep when it is loud, lightens it when it is lit, and takes deep sleep and REM when it is hot', () => {
    const over = (room: Partial<Room>) => SEEDS.map((seed) => summarize(buildScore(nightIn(seed, room))));
    const quiet = over({});
    const of = (nights: ReturnType<typeof over>, pick: (night: (typeof quiet)[number]) => number): number => mean(nights.map(pick));
    const loud = over({ noiseDb: 55 });
    expect(of(loud, (s) => s.arousalIndex)).toBeGreaterThan(of(quiet, (s) => s.arousalIndex) * 1.15);
    expect(of(loud, (s) => s.wakeAfterSleepOnsetMinutes)).toBeGreaterThan(of(quiet, (s) => s.wakeAfterSleepOnsetMinutes));
    const lit = over({ lightLux: 40 });
    expect(of(lit, (s) => s.stagePercent[0])).toBeGreaterThan(of(quiet, (s) => s.stagePercent[0]) * 1.1);
    expect(of(lit, (s) => s.stagePercent[2])).toBeLessThan(of(quiet, (s) => s.stagePercent[2]) * 0.95);
    const hot = over({ temperatureC: 32 });
    expect(of(hot, (s) => s.wakeAfterSleepOnsetMinutes)).toBeGreaterThan(of(quiet, (s) => s.wakeAfterSleepOnsetMinutes) * 1.2);
    expect(of(hot, (s) => s.stagePercent[2])).toBeLessThan(of(quiet, (s) => s.stagePercent[2]) * 0.95);
    expect(of(hot, (s) => s.stagePercent[3])).toBeLessThan(of(quiet, (s) => s.stagePercent[3]));
    // Falling asleep is as it was: the room acts on sleep, not on its coming.
    expect(of(hot, (s) => s.sleepOnsetLatencyMinutes)).toBeCloseTo(
      of(quiet, (s) => s.sleepOnsetLatencyMinutes),
      6
    );
  });
});

describe('the night after a night', () => {
  const config = nightIn(61);
  const score = buildScore(config);
  /** The same night with the alarm so many hours after lights-out. */
  const cutTo = (seed: number, hours: number): NightConfig => {
    const full = nightIn(seed);
    return { ...full, night: { ...full.night, alarm: `0${hours - 1}:00` } };
  };
  /** The night after a night of so many hours in bed, with its own alarm at seven. */
  const after = (seed: number, hours: number): NightConfig => {
    const first = cutTo(seed, hours);
    const next = nightAfter(first, buildScore(first));
    return { ...next, night: { ...next.night, alarm: '07:00' } };
  };

  it('is the same sleeper in the same room with the next seed, and nothing that was dropped on the first', () => {
    const marked = {
      ...config,
      conditions: [{ id: 'bruxism' as const, severity: 0.5 }],
      events: [{ kind: 'sound' as const, at: 3600, loudnessDb: 60 }]
    };
    const next = nightAfter(marked, buildScore(marked));
    expect(next.seed).toBe(config.seed + 1);
    expect(next.sleeper).toEqual(config.sleeper);
    expect(next.conditions).toEqual(marked.conditions);
    expect(next.night.room).toEqual(config.night.room);
    expect(next.events).toEqual([]);
    expect(next.night.bedtime).toBe(config.night.bedtime);
  });

  it('owes next to nothing after a full night, and hours after a short one or a long day', () => {
    expect(debtAfter(score)).toBeLessThan(1.2);
    const [six, four] = [6, 4].map((hours) => debtAfter(buildScore(cutTo(61, hours))));
    expect(six).toBeGreaterThan(2);
    expect(four).toBeGreaterThan(six + 2);
    expect(four).toBeLessThan(12);
    // A day that runs four hours longer owes those four hours more.
    expect(debtAfter(score, 20) - debtAfter(score, 16.5)).toBeCloseTo(3.5, 6);
    // What is owed is what the pressure at waking says: a sleeper who woke with a usual night's pressure owes nothing.
    expect(pressure.atWaking).toBeGreaterThan(0.1);
    expect(nightAfter(config, score).night.sleepDebtHours).toBe(debtAfter(score));
  });

  it('pays it back in deep sleep early in the night, and in sleep that comes sooner', () => {
    const figures = (hours: number) => SEEDS.map((seed) => buildScore(after(seed, hours)));
    const [rested, short] = [figures(8), figures(4)];
    const deepEarly = (scores: typeof rested): number => mean(scores.map((s) => summarizeSigns(s).n3FirstHalfMinutes));
    const onset = (scores: typeof rested): number => mean(scores.map((s) => summarize(s).sleepOnsetLatencyMinutes));
    expect(deepEarly(short)).toBeGreaterThan(deepEarly(rested) * 1.08);
    expect(onset(short)).toBeLessThan(onset(rested));
    // The pressure the night begins with is higher, and has come down to the usual by morning.
    expect(short[0]!.drivers.pressure[0]!).toBeGreaterThan(rested[0]!.drivers.pressure[0]! + 0.03);
    const last = short[0]!.seconds - 1;
    expect(Math.abs(short[0]!.drivers.pressure[last]! - rested[0]!.drivers.pressure[last]!)).toBeLessThan(0.06);
  });
});

describe('two nights that share a beginning', () => {
  const night = createNight(nightIn(61));
  const at = 4 * 3600 + 17.4;
  const branch = night.branch({ kind: 'sound', at, loudnessDb: 140 });

  it('share the blocks of what they have in common, and make their own from where they part', () => {
    const cut = Math.floor(at / 4);
    for (const index of [0, 10, 900, cut - 3]) expect(branch.sources.block(index)).toBe(night.sources.block(index));
    for (const index of [cut - 1, cut, cut + 5]) expect(branch.sources.block(index)).not.toBe(night.sources.block(index));
    // The blocks just before they part are not shared, and are the same to the sample.
    const [mine, theirs] = [branch.sources.block(cut - 1), night.sources.block(cut - 1)];
    expect(Array.from(mine.cortex[3]!)).toEqual(Array.from(theirs.cortex[3]!));
    expect(Array.from(mine.heart)).toEqual(Array.from(theirs.heart));
    // And after it they differ.
    expect(Array.from(branch.sources.block(cut + 5).heart)).not.toEqual(Array.from(night.sources.block(cut + 5).heart));
  });

  it('share them down a chain of branches too', () => {
    const second = branch.branch({ kind: 'leg-kick', at: at + 3600 });
    expect(second.sources.block(100)).toBe(night.sources.block(100));
    const later = Math.floor((at + 1800) / 4);
    expect(second.sources.block(later)).toBe(branch.sources.block(later));
    expect(second.sources.block(later)).not.toBe(night.sources.block(later));
  });
});
