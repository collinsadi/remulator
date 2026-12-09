import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { tunedFor } from '../src/model/causes.ts';
import { untuned } from '../src/model/tuning.ts';
import type { NightConfig } from '../src/types.ts';
import { NREM, REM, runDrivers, WAKE, wakeDrive, type DriverRun } from '../src/score/drivers.ts';
import type { EventTable } from '../src/score/table.ts';
import { ordinaryNight } from './fixtures.ts';

/** One checksum for everything a run of the drivers holds. */
function fingerprint(run: DriverRun): string {
  const sum = checksum();
  for (const name of [
    'hidden',
    'depth',
    'pressure',
    'clockDrive',
    'cycle',
    'drowsy',
    'aroused',
    'position',
    'unrest',
    'checkpoints'
  ] as const) {
    sum.add(run[name]);
  }
  for (const table of [run.arousals, run.wakeBouts, run.moves, run.nremEpisodes, run.remPeriods] as EventTable[]) {
    sum.add(new Uint32Array([table.count]));
    for (const name of table.names) sum.add(table.columns[name]!.subarray(0, table.count));
  }
  return sum.digest();
}

/** A night's sleeper with every parameter as it is registered: an ordinary night's. */
const ordinary = (config: NightConfig) => tunedFor(config.sleeper, untuned());

describe('the slow drivers', () => {
  const config = ordinaryNight(7);
  const run = runDrivers(config, ordinary(config));

  it('cover the night, a value a second', () => {
    expect(run.seconds).toBe(8 * 3600);
    expect(run.hidden.length).toBe(run.seconds);
    expect(run.checkpoints.length % run.seconds).toBe(0);
  });

  it('give the same night for the same seed, and another for another', () => {
    expect(fingerprint(runDrivers(config, ordinary(config)))).toBe(fingerprint(run));
    expect(fingerprint(runDrivers(ordinaryNight(8), ordinary(config)))).not.toBe(fingerprint(run));
  });

  it('can be taken up from any second and give the same night as running straight through', () => {
    const whole = fingerprint(run);
    for (const from of [0, 1, 777, 3600, 9999, 20000, run.seconds - 1, run.seconds]) {
      expect(fingerprint(runDrivers(config, ordinary(config), { resume: { from, run } })), `from second ${from}`).toBe(whole);
    }
  });

  it('start awake, fall asleep, and pass through NREM and REM', () => {
    expect(run.hidden[0]).toBe(WAKE);
    const seen = new Set(run.hidden);
    expect(seen).toEqual(new Set([WAKE, NREM, REM]));
    const firstSleep = run.hidden.indexOf(NREM);
    const firstRem = run.hidden.indexOf(REM);
    expect(firstSleep).toBeGreaterThan(60);
    expect(firstRem).toBeGreaterThan(firstSleep + 30 * 60);
  });

  it('keep every value in its range', () => {
    for (let t = 0; t < run.seconds; t += 1) {
      expect(run.depth[t]).toBeGreaterThanOrEqual(0);
      expect(run.depth[t]).toBeLessThanOrEqual(1);
      expect(run.pressure[t]).toBeGreaterThan(0);
      expect(run.pressure[t]).toBeLessThan(1);
      if (run.hidden[t] !== NREM) expect(run.depth[t]).toBe(0);
      if (run.hidden[t] !== WAKE) expect(run.drowsy[t]).toBe(0);
    }
  });

  it('let sleep pressure fall across the night', () => {
    expect(run.pressure[run.seconds - 1]!).toBeLessThan(run.pressure[0]! * 0.4);
  });

  it('list events in order of time, each closed and inside the night', () => {
    for (const table of [run.arousals, run.wakeBouts, run.moves, run.nremEpisodes, run.remPeriods] as EventTable<'start' | 'duration'>[]) {
      for (let i = 0; i < table.count; i += 1) {
        const start = table.columns.start[i]!;
        if (i > 0) expect(start).toBeGreaterThanOrEqual(table.columns.start[i - 1]!);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(start).toBeLessThan(run.seconds);
        expect(table.columns.duration[i]).toBeGreaterThan(0);
      }
    }
  });

  it('leave ten seconds of sleep between one arousal and the next', () => {
    const { start, duration } = run.arousals.columns;
    for (let i = 1; i < run.arousals.count; i += 1) expect(start[i]! - (start[i - 1]! + duration[i - 1]!)).toBeGreaterThanOrEqual(9);
  });
});

describe('how often a sleeper turns over', () => {
  it('is about what free-living sleepers of that age show: near two times an hour', () => {
    // Skarpsno et al. 2017 report 1.8 changes of position an hour, give or take 0.7 from one
    // person to the next, at 20 to 34. The chances of a turn at an arousal and at an awakening
    // are set to give it.
    let [turns, hours] = [0, 0];
    for (let seed = 1; seed <= 16; seed += 1) {
      const config = ordinaryNight(seed, 27, seed % 2 ? 'female' : 'male');
      const run = runDrivers(config, ordinary(config));
      turns += run.moves.count;
      hours += run.seconds / 3600;
    }
    expect(turns / hours).toBeGreaterThan(1.3);
    expect(turns / hours).toBeLessThan(2.5);
  });
});

describe("the body clock's push toward wake", () => {
  it('peaks in the evening and is lowest in the small hours', () => {
    let peak = 0;
    let trough = 0;
    for (let hour = 0; hour < 24; hour += 0.25) {
      if (wakeDrive(hour) > wakeDrive(peak)) peak = hour;
      if (wakeDrive(hour) < wakeDrive(trough)) trough = hour;
    }
    expect(peak).toBeCloseTo(20.5, 0);
    expect(trough).toBeGreaterThan(3.5);
    expect(trough).toBeLessThan(5.5);
    expect(wakeDrive(peak)).toBeCloseTo(1, 1);
    expect(wakeDrive(trough)).toBeCloseTo(-1, 1);
  });
});
