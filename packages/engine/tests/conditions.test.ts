import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { createNight } from '../src/night.ts';
import { partial, periodic } from '../src/params/acts.ts';
import { muscle } from '../src/params/events.ts';
import { ACT, CAUSE, NREM, REM, WAKE } from '../src/score/drivers.ts';
import { buildScore, type Score } from '../src/score/score.ts';
import { summarize, summarizeSigns, type NightSigns, type NightSummary } from '../src/score/summary.ts';
import type { EventTable } from '../src/score/table.ts';
import type { ConditionId, NightConfig } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

/** The night of one of a few sleepers of 35, with a condition as severe as is said, or with none. */
const nightOf = (seed: number, id?: ConditionId, severity = 1): NightConfig => ({
  ...ordinaryNight(seed, 35, seed % 2 ? 'female' : 'male'),
  conditions: id ? [{ id, severity }] : []
});
const SEEDS = [41, 42, 43, 44, 45, 46, 47, 48];
const mean = (values: number[]): number => {
  const kept = values.filter((value) => value === value);
  return kept.reduce((sum, value) => sum + value, 0) / kept.length;
};

interface Figures {
  scores: Score[];
  summary: NightSummary[];
  signs: NightSigns[];
}
const cache = new Map<string, Figures>();
/** The nights of the eight sleepers with a condition, and their figures. Made once for each condition and severity. */
function nights(id?: ConditionId, severity = 1): Figures {
  const key = `${id ?? 'none'} ${severity}`;
  let found = cache.get(key);
  if (!found) {
    const scores = SEEDS.map((seed) => buildScore(nightOf(seed, id, severity)));
    found = { scores, summary: scores.map(summarize), signs: scores.map(summarizeSigns) };
    cache.set(key, found);
  }
  return found;
}
const report = (id: ConditionId | undefined, pick: (summary: NightSummary) => number, severity = 1): number =>
  mean(nights(id, severity).summary.map(pick));
const sign = (id: ConditionId | undefined, pick: (signs: NightSigns) => number, severity = 1): number =>
  mean(nights(id, severity).signs.map(pick));

/** One checksum of what a score holds of the night's course: its stages, its arousals, what the body did. */
function sumOf(score: Score): string {
  const sum = checksum();
  sum.add(score.labels.stages);
  sum.add(score.drivers.depth);
  sum.add(score.tracks.tone);
  for (const table of [score.drivers.arousals, score.drivers.acts, score.drivers.partials, score.eyes, score.heartbeats] as EventTable[]) {
    sum.add(new Uint32Array([table.count]));
    sum.add(table.columns.start!.subarray(0, table.count));
  }
  return sum.digest();
}

const ALL: ConditionId[] = [
  'obstructive-apnea',
  'central-apnea',
  'insomnia',
  'narcolepsy',
  'rem-behaviour-disorder',
  'periodic-limb-movements',
  'bruxism',
  'sleepwalking',
  'nightmares',
  'depression',
  'jet-lag'
];

describe('every condition', () => {
  const ordinary = sumOf(buildScore(nightOf(41)));

  it.each(ALL)('makes another night of it at its most severe, and the same night when it is set to none: %s', (id) => {
    expect(sumOf(buildScore(nightOf(41, id, 0)))).toBe(ordinary);
    expect(sumOf(buildScore(nightOf(41, id, 1)))).not.toBe(ordinary);
  });

  it.each(ALL)('can be taken up at any second and is the same night: %s', (id) => {
    const config = nightOf(43, id, 1);
    const whole = buildScore(config);
    for (const from of [3111, 9000, 17250])
      expect([id, from, sumOf(buildScore(config, { resume: { from, score: whole } }))]).toEqual([id, from, sumOf(whole)]);
  });
});

describe('insomnia', () => {
  it('takes long to fall asleep, lies awake in the night, and sleeps less and less deeply', () => {
    expect(report('insomnia', (s) => s.sleepOnsetLatencyMinutes)).toBeGreaterThan(report(undefined, (s) => s.sleepOnsetLatencyMinutes) * 2);
    expect(report('insomnia', (s) => s.wakeAfterSleepOnsetMinutes)).toBeGreaterThan(
      report(undefined, (s) => s.wakeAfterSleepOnsetMinutes) * 1.4
    );
    expect(report('insomnia', (s) => s.efficiencyPercent)).toBeLessThan(report(undefined, (s) => s.efficiencyPercent) - 8);
    expect(report('insomnia', (s) => s.stageMinutes[3])).toBeLessThan(report(undefined, (s) => s.stageMinutes[3]));
    // Half way there, it is half way.
    const mild = report('insomnia', (s) => s.efficiencyPercent, 1 / 3);
    expect(mild).toBeLessThan(report(undefined, (s) => s.efficiencyPercent));
    expect(mild).toBeGreaterThan(report('insomnia', (s) => s.efficiencyPercent));
  });
});

describe('narcolepsy', () => {
  it('goes into REM sleep within minutes of falling asleep on some nights, falls asleep at once, and sleeps a broken night', () => {
    const early = (figures: Figures): number => figures.summary.filter((s) => s.remLatencyMinutes <= 15).length;
    expect(early(nights())).toBe(0);
    expect(early(nights('narcolepsy'))).toBeGreaterThanOrEqual(2);
    expect(early(nights('narcolepsy'))).toBeLessThan(SEEDS.length);
    expect(report('narcolepsy', (s) => s.sleepOnsetLatencyMinutes)).toBeLessThan(report(undefined, (s) => s.sleepOnsetLatencyMinutes));
    expect(report('narcolepsy', (s) => s.awakenings)).toBeGreaterThan(report(undefined, (s) => s.awakenings) * 1.4);
    // A night that goes straight into REM has a first NREM episode of minutes, and its first REM period is not passed over.
    for (const score of nights('narcolepsy').scores) {
      const first = score.drivers.nremEpisodes.columns.planned[0]!;
      if (first < 14 * 60)
        expect(score.drivers.remPeriods.columns.start[0]! - score.drivers.nremEpisodes.columns.start[0]!).toBeLessThan(40 * 60);
    }
  });
});

describe('depression', () => {
  it('comes to REM sleep early, with busy eyes, sleeps less deeply and wakes before morning', () => {
    expect(report('depression', (s) => s.remLatencyMinutes)).toBeLessThan(report(undefined, (s) => s.remLatencyMinutes) * 0.8);
    expect(sign('depression', (s) => s.eyeMovementsPerMinuteRem)).toBeGreaterThan(sign(undefined, (s) => s.eyeMovementsPerMinuteRem) * 1.1);
    expect(report('depression', (s) => s.stagePercent[2])).toBeLessThan(report(undefined, (s) => s.stagePercent[2]) * 0.9);
    expect(sign('depression', (s) => s.wakeLastTwoHoursMinutes)).toBeGreaterThan(sign(undefined, (s) => s.wakeLastTwoHoursMinutes) * 1.25);
    // It falls asleep as anyone does.
    expect(report('depression', (s) => s.sleepOnsetLatencyMinutes)).toBeCloseTo(
      report(undefined, (s) => s.sleepOnsetLatencyMinutes),
      6
    );
  });
});

describe('nightmares', () => {
  it('wake the sleeper out of REM sleep, with the heart racing, and leave REM sleep in pieces', () => {
    expect(sign('nightmares', (s) => s.remAwakenings)).toBeGreaterThan(sign(undefined, (s) => s.remAwakenings) * 1.5);
    expect(sign('nightmares', (s) => s.heartRiseOutOfRem)).toBeGreaterThan(sign(undefined, (s) => s.heartRiseOutOfRem) * 1.6);
    expect(sign('nightmares', (s) => s.remStretchMinutes)).toBeLessThan(sign(undefined, (s) => s.remStretchMinutes) * 0.8);
    // NREM sleep is broken no more often than it was.
    const inNrem = (figures: Figures): number =>
      mean(
        figures.scores.map((score) => {
          const { count, columns } = score.drivers.arousals;
          let found = 0;
          for (let i = 0; i < count; i += 1) if (columns.from[i] === NREM && columns.cause[i] === CAUSE.chance) found += 1;
          return found;
        })
      );
    expect(inNrem(nights('nightmares'))).toBeLessThan(inNrem(nights()) * 1.2);
  });
});

describe('jet lag', () => {
  it('costs sleep, most of it in the first half of the night, and changes nothing of a night at home', () => {
    expect(report('jet-lag', (s) => s.totalSleepMinutes)).toBeLessThan(report(undefined, (s) => s.totalSleepMinutes) * 0.95);
    const added = (pick: (signs: NightSigns) => number): number => sign('jet-lag', pick) - sign(undefined, pick);
    expect(added((s) => s.wakeFirstHalfMinutes)).toBeGreaterThan(added((s) => s.wakeSecondHalfMinutes) + 5);
    expect(report('jet-lag', (s) => s.remLatencyMinutes)).toBeGreaterThan(report(undefined, (s) => s.remLatencyMinutes));
    // The clock's own drive is another, hour by hour, and the rest follows from it.
    const [away, home] = [nights('jet-lag').scores[0]!, nights().scores[0]!];
    expect(Array.from(away.drivers.clockDrive.subarray(0, 60))).not.toEqual(Array.from(home.drivers.clockDrive.subarray(0, 60)));
  });

  it('costs sleep whichever way a sleeper’s own clock leans, and puts the wake where their evening falls', () => {
    // Someone whose clock runs late is in bed before it is ready at home too. That is no part of the journey:
    // only what the six hours add counts, and for them the evening falls later in the night.
    const leaning = (chronotypeHours: number, severity: number): { asleep: number; first: number; second: number } => {
      const all = SEEDS.map((seed) => {
        const config = nightOf(seed, 'jet-lag', severity);
        const score = buildScore({ ...config, sleeper: { ...config.sleeper, chronotypeHours } });
        return { summary: summarize(score), signs: summarizeSigns(score) };
      });
      return {
        asleep: mean(all.map((one) => one.summary.totalSleepMinutes)),
        first: mean(all.map((one) => one.signs.wakeFirstHalfMinutes)),
        second: mean(all.map((one) => one.signs.wakeSecondHalfMinutes))
      };
    };
    for (const chronotypeHours of [-1, 0, 1.5]) {
      const [home, away] = [leaning(chronotypeHours, 0), leaning(chronotypeHours, 1)];
      expect([chronotypeHours, away.asleep < home.asleep * 0.95]).toEqual([chronotypeHours, true]);
    }
    const [early, late] = [-1, 1.5].map((hours) => {
      const [home, away] = [leaning(hours, 0), leaning(hours, 1)];
      return away.first - home.first - (away.second - home.second);
    });
    // The earlier the clock, the more of the wake is in the first half.
    expect(early!).toBeGreaterThan(late!);
  });
});

describe('periodic limb movements', () => {
  const ill = nights('periodic-limb-movements');

  it('come in runs, a movement every twenty seconds or so, in NREM sleep, some with an arousal', () => {
    expect(sign('periodic-limb-movements', (s) => s.limbSeriesPerHour)).toBeGreaterThan(15);
    expect(sign('periodic-limb-movements', (s) => s.limbSeriesPerHour, 1 / 3)).toBeLessThan(15);
    expect(sign(undefined, (s) => s.limbSeriesPerHour)).toBe(0);
    const interval = sign('periodic-limb-movements', (s) => s.limbIntervalSeconds);
    expect(interval).toBeGreaterThan(15);
    expect(interval).toBeLessThan(30);
    const aroused = sign('periodic-limb-movements', (s) => s.limbArousedShare);
    expect(aroused).toBeGreaterThan(0.1);
    expect(aroused).toBeLessThan(0.5);
    for (const score of ill.scores) {
      const { count, columns } = score.drivers.acts;
      expect(count).toBeGreaterThan(40);
      let close = 0;
      for (let i = 0; i < count; i += 1) {
        expect(columns.kind[i]).toBe(ACT.kick);
        // None is made in REM sleep: a run ends when NREM sleep does.
        expect(score.drivers.hidden[Math.floor(columns.start[i]!)]).not.toBe(REM);
        if (i > 0 && columns.start[i]! - columns.start[i - 1]! < periodic.closest - 1e-6) close += 1;
      }
      // Within a run no two are closer than the closest a run allows: only where one run ends and the next begins can they be.
      expect(close).toBeLessThan(count * 0.05);
    }
  });

  it('are movements like any other: listed, of one leg, and seen in that leg’s muscle', () => {
    const night = createNight(nightOf(41, 'periodic-limb-movements'));
    const listed = night.events({ from: 0, to: night.duration }, ['limb-movement']);
    expect(listed.length).toBe(night.score.drivers.acts.count);
    expect(new Set(listed.map((event) => event.values.side)).size).toBe(2);
  });
});

describe('bruxism', () => {
  it('grinds with arousals that would have come anyway: the sleep is the ordinary night’s', () => {
    for (const [k, score] of nights('bruxism').scores.entries()) {
      const well = nights().scores[k]!;
      expect(Array.from(score.labels.stages)).toEqual(Array.from(well.labels.stages));
      expect(Array.from(score.drivers.arousals.columns.start.subarray(0, score.drivers.arousals.count))).toEqual(
        Array.from(well.drivers.arousals.columns.start.subarray(0, well.drivers.arousals.count))
      );
      const { count, columns } = score.drivers.acts;
      expect(count).toBeGreaterThan(10);
      for (let i = 0; i < count; i += 1) {
        expect(columns.kind[i]).toBe(ACT.grind);
        expect(columns.aroused[i]).toBe(1);
        // Each begins as an arousal does.
        let found = false;
        for (let a = 0; a < score.drivers.arousals.count && !found; a += 1)
          found = Math.abs(score.drivers.arousals.columns.start[a]! - columns.start[i]!) < 0.02;
        expect(found).toBe(true);
      }
    }
    const perHour = sign('bruxism', (s) => s.grindingPerHour);
    expect(perHour).toBeGreaterThan(4);
    expect(perHour).toBeLessThan(8);
    const closings = sign('bruxism', (s) => s.grindingClosings);
    expect(closings).toBeGreaterThan(5.6);
    expect(closings).toBeLessThan(8.4);
  });
});

describe('REM sleep behaviour disorder', () => {
  it('keeps tone in the chin through part of REM sleep, a few seconds at a time, and twitches more', () => {
    expect(sign(undefined, (s) => s.chinActiveShareRem)).toBeLessThan(0.17);
    expect(sign('rem-behaviour-disorder', (s) => s.chinActiveShareRem)).toBeGreaterThan(0.18);
    for (const [k, score] of nights('rem-behaviour-disorder').scores.entries()) {
      const well = nights().scores[k]!;
      let [held, slack, inRem] = [0, 0, 0];
      for (let t = 0; t < score.seconds; t += 1) {
        if (score.drivers.hidden[t] !== REM || score.drivers.aroused[t]) continue;
        inRem += 1;
        if (score.tracks.tone[t]! >= 2 * muscle.rem) held += 1;
        else slack += 1;
      }
      expect(inRem).toBeGreaterThan(1500);
      expect(held / inRem).toBeGreaterThan(0.04);
      // Most of REM sleep is slack all the same, so that a scorer still reads it as REM.
      expect(slack / inRem).toBeGreaterThan(0.7);
      expect(score.twitches.count).toBeGreaterThan(well.twitches.count * 1.5);
    }
    expect(report('rem-behaviour-disorder', (s) => s.stagePercent[3])).toBeGreaterThan(report(undefined, (s) => s.stagePercent[3]) * 0.75);
  });

  it('acts its dreams out: limbs jerk and the sleeper talks in REM sleep, and sleeps on', () => {
    expect(sign('rem-behaviour-disorder', (s) => s.actsPerHourRem)).toBeGreaterThan(5);
    const kinds = new Set<number>();
    for (const score of nights('rem-behaviour-disorder').scores) {
      const { count, columns } = score.drivers.acts;
      for (let i = 0; i < count; i += 1) {
        kinds.add(columns.kind[i]!);
        expect(score.drivers.hidden[Math.floor(columns.start[i]!)]).toBe(REM);
        expect(columns.aroused[i]).toBe(0);
      }
    }
    expect([...kinds].sort()).toEqual([ACT.kick, ACT.talk]);
    // No arousal is added by it.
    expect(report('rem-behaviour-disorder', (s) => s.arousalIndex)).toBeLessThan(report(undefined, (s) => s.arousalIndex) * 1.1);
  });
});

describe('sleepwalking and sleep terrors', () => {
  const all = nights('sleepwalking').scores.flatMap((score) =>
    Array.from({ length: score.drivers.partials.count }, (_, i) => ({
      score,
      start: score.drivers.partials.columns.start[i]!,
      length: score.drivers.partials.columns.duration[i]!,
      kind: score.drivers.partials.columns.kind[i]!
    }))
  );

  it('rouse the body out of deep sleep, early in the night, and leave the night’s sleep as it was', () => {
    expect(all.length).toBeGreaterThan(4);
    expect(nights().scores.every((score) => score.drivers.partials.count === 0)).toBe(true);
    for (const { score, start, length } of all) {
      const t = Math.floor(start);
      expect(score.drivers.hidden[t]).toBe(NREM);
      expect(score.drivers.depth[t]!).toBeGreaterThanOrEqual(partial.fromDepth - 0.02);
      expect(length).toBeGreaterThanOrEqual(partial.shortest);
      expect(length).toBeLessThanOrEqual(partial.longest);
    }
    expect(all.filter(({ score, start }) => start < score.seconds / 3).length / all.length).toBeGreaterThan(0.55);
    expect(report('sleepwalking', (s) => s.efficiencyPercent)).toBeGreaterThan(report(undefined, (s) => s.efficiencyPercent) - 1.5);
  });

  it('leave the cortex asleep: the depth of sleep holds and no arousal is scored, while the chin wakes and the heart races', () => {
    for (const { score, start, length, kind } of all) {
      const [t, end] = [Math.ceil(start), Math.floor(start + Math.min(length, 20))];
      // Sleep is as deep a few seconds in as it was, and the cortex shows no arousal of its own making.
      expect(score.drivers.depth[t + 5]!).toBeGreaterThan(score.drivers.depth[t - 2]! - 0.1);
      const { count, columns } = score.drivers.arousals;
      for (let i = 0; i < count; i += 1) expect(Math.abs(columns.start[i]! - start) < 0.5 && columns.cause[i] !== CAUSE.chance).toBe(false);
      for (let second = t; second < end; second += 1) expect(score.tracks.tone[second]!).toBeGreaterThan(muscle.wake);
      expect(score.tracks.tone[t - 2]!).toBeLessThan(muscle.light * 2);
      // The heart: over the episode's first seconds against the seconds before it.
      const rate = (from: number, to: number): number => {
        const beats = score.heartbeats;
        let [sum, found] = [0, 0];
        for (let i = 0; i < beats.count; i += 1) {
          if (beats.columns.start[i]! < from || beats.columns.start[i]! >= to) continue;
          sum += beats.columns.rr[i]!;
          found += 1;
        }
        return 60 / (sum / found);
      };
      expect(rate(start + 4, start + 14) - rate(start - 12, start - 2)).toBeGreaterThan(kind ? 28 : 12);
    }
  });

  it('are listed, move the body for as long as they last, and now and then end with the sleeper awake', () => {
    const night = createNight(
      nightOf(
        SEEDS.find((_, k) => nights('sleepwalking').scores[k]!.drivers.partials.count > 0)!,
        'sleepwalking'
      )
    );
    const [episode] = night.events({ from: 0, to: night.duration }, ['partial-arousal']);
    expect(episode).toBeDefined();
    expect(night.body(episode!.start + 3).limbMovement).toBe(1);
    expect(night.body(episode!.start - 5).limbMovement).toBe(0);
    // Over many nights some end in an awakening, and most do not.
    let [woke, counted] = [0, 0];
    for (let seed = 200; seed < 260; seed += 1) {
      const score = buildScore(nightOf(seed, 'sleepwalking'));
      for (let i = 0; i < score.drivers.partials.count; i += 1) {
        counted += 1;
        const end = score.drivers.partials.columns.start[i]! + score.drivers.partials.columns.duration[i]!;
        if (score.drivers.hidden[Math.min(score.seconds - 1, Math.floor(end) + 2)] === WAKE) woke += 1;
      }
    }
    expect(counted).toBeGreaterThan(30);
    expect(woke / counted).toBeGreaterThan(0.1);
    expect(woke / counted).toBeLessThan(0.5);
  });
});
