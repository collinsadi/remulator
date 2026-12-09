import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { patchesOf, tunedFor, tuningOf } from '../src/model/causes.ts';
import { sleeperModel } from '../src/model/sleeper.ts';
import { tuned, untuned, type Patch } from '../src/model/tuning.ts';
import { createNight } from '../src/night.ts';
import { runDrivers, type DriverRun } from '../src/score/drivers.ts';
import type { EventTable } from '../src/score/table.ts';
import { ordinaryNight } from './fixtures.ts';

/** One checksum for what a run of the drivers holds of the night before a second, or of all of it. */
function fingerprint(run: DriverRun, before = run.seconds): string {
  const sum = checksum();
  for (const name of ['hidden', 'depth', 'pressure', 'clockDrive', 'cycle', 'drowsy', 'aroused', 'position', 'unrest'] as const)
    sum.add(run[name].subarray(0, before));
  for (const table of [run.arousals, run.wakeBouts, run.nremEpisodes, run.remPeriods] as EventTable[]) {
    const started = Array.from(table.columns.start!.subarray(0, table.count)).filter((start) => start < before - 60);
    sum.add(Float64Array.from(started));
  }
  return sum.digest();
}

/** One checksum for a night's stages and half a minute of what a laboratory records of it. */
function nightSum(night: ReturnType<typeof createNight>): string {
  const sum = checksum();
  sum.add(night.score.labels.stages);
  const fit = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 } as const;
  for (const group of night.signals({ device: 'psg', fit, room: night.config.night.room }, { from: 9000, to: 9030 }).streams)
    for (const channel of group.data) sum.add(channel);
  return sum.digest();
}

describe('what makes a night unlike an ordinary one', () => {
  const config = ordinaryNight(7);

  it('is nothing, for a night with no condition and nothing taken: every parameter is as registered', () => {
    expect(patchesOf(config)).toEqual([]);
    const tuning = tuningOf(config);
    expect(tuning.plain).toBe(true);
    // The sleeper's own numbers are the ones their traits and the register give.
    const night = tunedFor(config.sleeper, tuning);
    expect(night.sleeper).toEqual(sleeperModel(config.sleeper));
    expect(night.at(3600)).toBe(false);
    expect(night.sleeper).toEqual(sleeperModel(config.sleeper));
  });

  it('leaves the night the same night, where a patch is there and does nothing', () => {
    const plain = runDrivers(config, tunedFor(config.sleeper, untuned()));
    const nothing: Patch = { from: 'nothing', changes: [{ id: 'onset.minutes', times: 5 }], amount: 0 };
    const never: Patch = { from: 'never', changes: [{ id: 'arousal.per_hour_at_25', times: 4 }], course: () => 0 };
    for (const patch of [nothing, never]) {
      const run = runDrivers(config, tunedFor(config.sleeper, tuned([patch])));
      expect(fingerprint(run)).toBe(fingerprint(plain));
      expect(run.checkpoints).toEqual(plain.checkpoints);
    }
  });

  it('reaches the engine as changes to parameters: a night that takes far longer to fall asleep in', () => {
    const plain = runDrivers(config, tunedFor(config.sleeper, untuned()));
    const slow = runDrivers(config, tunedFor(config.sleeper, tuned([{ from: 'a test', changes: [{ id: 'onset.minutes', times: 6 }] }])));
    const asleepAt = (run: DriverRun): number => run.wakeBouts.columns.duration[0]!;
    expect(asleepAt(slow)).toBeGreaterThan(2 * asleepAt(plain));
    // The sleeper's own numbers follow the parameters they are worked out from.
    const restless = tunedFor(config.sleeper, tuned([{ from: 'a test', changes: [{ id: 'arousal.per_hour_at_25', times: 3 }] }]));
    expect(restless.sleeper.arousalRate).toBeCloseTo(3 * sleeperModel(config.sleeper).arousalRate, 12);
    const more = runDrivers(config, restless);
    expect(more.arousals.count).toBeGreaterThan(1.8 * plain.arousals.count);
  });

  it('changes nothing before the second a patch comes on, and is the night taken up from there', () => {
    const from = 4 * 3600;
    const patch: Patch = {
      from: 'from the fifth hour',
      changes: [
        { id: 'arousal.per_hour_at_25', times: 5 },
        { id: 'nrem.peak_depth_base', times: 0.3 }
      ],
      course: (seconds) => (seconds >= from ? 1 : 0)
    };
    const plain = runDrivers(config, tunedFor(config.sleeper, untuned()));
    const changed = runDrivers(config, tunedFor(config.sleeper, tuned([patch])));
    // The past is fixed: all that was before that second is the plain night's, to the bit.
    expect(fingerprint(changed, from)).toBe(fingerprint(plain, from));
    expect(changed.checkpoints.subarray(0, from)).toEqual(plain.checkpoints.subarray(0, from));
    expect(fingerprint(changed)).not.toBe(fingerprint(plain));
    const after = (run: DriverRun): number =>
      Array.from(run.arousals.columns.start.subarray(0, run.arousals.count)).filter((start) => start >= from).length;
    expect(after(changed)).toBeGreaterThan(2 * after(plain));
    // A branch: the plain night, taken up at that second with the patch, is the patched night run straight through.
    const branched = runDrivers(config, tunedFor(config.sleeper, tuned([patch])), { resume: { from, run: plain } });
    expect(fingerprint(branched)).toBe(fingerprint(changed));
    expect(branched.checkpoints).toEqual(changed.checkpoints);
    // And taken up from anywhere, the patched night is itself.
    for (const second of [0, 1, from - 1, from, from + 1, 6 * 3600])
      expect(fingerprint(runDrivers(config, tunedFor(config.sleeper, tuned([patch])), { resume: { from: second, run: changed } }))).toBe(
        fingerprint(changed)
      );
  });

  it('is asked of a configuration in one place: nothing else in the engine reads a condition or a substance', () => {
    const source = join(import.meta.dirname, '../src');
    const files = (readdirSync(source, { recursive: true }) as string[]).filter((name) => name.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(60);
    // The command line writes them into a configuration from what it is given: it reads none.
    const readers = files
      .filter((name) => !name.replaceAll('\\', '/').startsWith('cli/'))
      .filter((name) => /\.(conditions|substances)\b/.test(readFileSync(join(source, name), 'utf8')));
    expect(readers.map((name) => name.replaceAll('\\', '/'))).toEqual(['model/causes.ts']);
  });

  it('gives the same night for a condition whose table is not written yet as for none', () => {
    const named = createNight({
      ...config,
      conditions: [{ id: 'insomnia', severity: 1 }],
      substances: [{ id: 'caffeine', dose: 1, takenAt: '21:00' }]
    });
    // When a table is written this is the test that says so: the night is then another night.
    expect(nightSum(named)).toBe(nightSum(createNight(config)));
  });
});
