import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { averageSleeper } from '../src/model/sleeper.ts';
import { createNight } from '../src/night.ts';
import type { EventTable } from '../src/score/table.ts';
import type { NightConfig, UserEvent } from '../src/types.ts';
import { MODEL_VERSION } from '../src/version.ts';

// Whole nights, kept as two checksums each: one of what the score holds, one of half a minute of
// what a laboratory records. They were taken once, and an ordinary night must still be that
// night: anything added to the engine (a condition, a kind of event, a way of changing
// parameters) leaves a night it has no part in exactly as it was. Where the model is changed on
// purpose, they are taken again, on purpose, with a line in docs/decisions.md saying why:
//
//   TAKE_NIGHTS=1 npx vitest run packages/engine/tests/ordinary-nights.test.ts
//
// What is summed is listed here by name: each second of the drivers, each table's columns, the
// tracks, the stages. Something new that the engine keeps (a column that says how much air a
// breath moves, a field of the state saved at each second) is not a change to a night that has
// none of it, and is not in the list until it is put there. The saved state itself is not
// summed: it is how a night is taken up again, and the tests of that hold it.

interface Kept {
  seed: number;
  age: number;
  sex: 'female' | 'male';
  sleepDebtHours: number;
  events: UserEvent[];
  score: string;
  signals: string;
}
const file = new URL('./ordinary-nights.json', import.meta.url);
const kept = JSON.parse(readFileSync(file, 'utf8')) as { model: number; nights: Kept[] };

function taken(night: Omit<Kept, 'score' | 'signals'>): { score: string; signals: string } {
  const config: NightConfig = {
    seed: night.seed,
    sleeper: averageSleeper(night.age, night.sex, night.seed),
    night: {
      bedtime: '23:00',
      alarm: '07:00',
      sleepDebtHours: night.sleepDebtHours,
      startingPosition: 'back',
      room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
    },
    conditions: [],
    substances: [],
    events: night.events
  };
  const made = createNight(config);
  const { score } = made;
  const run = score.drivers;
  const sum = checksum();
  for (const name of ['hidden', 'depth', 'pressure', 'clockDrive', 'cycle', 'drowsy', 'aroused', 'position', 'unrest'] as const)
    sum.add(run[name]);
  const tables: [EventTable, readonly string[]][] = [
    [run.arousals, ['start', 'duration', 'awakening', 'cause', 'from']],
    [run.wakeBouts, ['start', 'duration', 'full']],
    [run.moves, ['start', 'duration', 'from', 'to']],
    [run.nremEpisodes, ['start', 'duration', 'peakDepth', 'planned']],
    [run.remPeriods, ['start', 'duration', 'index']],
    [run.sounds, ['start', 'at', 'loudness', 'outcome']],
    [score.slowWaves, ['start', 'duration', 'amplitude', 'isolated', 'evoked', 'travel', 'depth', 'lean']],
    [score.spindles, ['start', 'duration', 'frequency', 'slowing', 'amplitude', 'fast', 'phase']],
    [score.vertexWaves, ['start', 'duration', 'amplitude']],
    [score.sawtooth, ['start', 'duration', 'frequency', 'amplitude']],
    [score.eyes, ['start', 'duration', 'kind', 'dx', 'dy']],
    [score.twitches, ['start', 'duration', 'strength']],
    [score.breaths, ['start', 'duration', 'inShare', 'depth']],
    [score.heartbeats, ['start', 'rr']]
  ];
  for (const [table, columns] of tables) {
    sum.add(new Uint32Array([table.count]));
    for (const name of columns) sum.add(table.columns[name]!.subarray(0, table.count));
  }
  for (const name of ['alpha', 'tone', 'eyesOpen', 'arousalAlpha', 'arousalTone'] as const) sum.add(score.tracks[name]);
  sum.add(score.labels.stages);
  sum.add(score.labels.reasons);
  const signals = checksum();
  const fit = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };
  for (const group of made.signals({ device: 'psg', fit, room: config.night.room }, { from: 12000, to: 12030 }).streams)
    for (const channel of group.data) signals.add(channel);
  return { score: sum.digest(), signals: signals.digest() };
}

describe('an ordinary night', () => {
  if (process.env.TAKE_NIGHTS) {
    it('is taken again, on purpose', () => {
      const nights = kept.nights.map(({ seed, age, sex, sleepDebtHours, events }) => {
        const night = { seed, age, sex, sleepDebtHours, events };
        return { ...night, ...taken(night) };
      });
      writeFileSync(file, `${JSON.stringify({ model: MODEL_VERSION, nights }, null, 2)}\n`);
    });
    return;
  }

  it('is kept for the model the engine has now', () => {
    expect(kept.model).toBe(MODEL_VERSION);
    expect(kept.nights.length).toBeGreaterThanOrEqual(4);
    // Among them: a young and an old sleeper, a woman and a man, a night with a debt of sleep, and one that sounds are dropped on.
    expect(kept.nights.some((night) => night.events.length > 0)).toBe(true);
    expect(kept.nights.some((night) => night.sleepDebtHours > 0)).toBe(true);
    expect(new Set(kept.nights.map((night) => night.sex)).size).toBe(2);
  });

  for (const night of kept.nights) {
    it(`is the night it was: seed ${night.seed}, ${night.sex} of ${night.age}`, () => {
      expect(taken(night)).toEqual({ score: night.score, signals: night.signals });
    });
  }
});
