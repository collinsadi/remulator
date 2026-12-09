import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { groupsOf, patchesOf } from '../src/model/causes.ts';
import { CLAIMS, GROUP_IDS, GROUPS, levelPatches, MISSING, NOT_SHOWN, TEACHING_MODEL } from '../src/model/mechanisms.ts';
import { tuned } from '../src/model/tuning.ts';
import { createNight } from '../src/night.ts';
import { mechanisms as how } from '../src/params/mechanisms.ts';
import { buildScore, type Score } from '../src/score/score.ts';
import { summarize, type NightSummary } from '../src/score/summary.ts';
import type { EventTable } from '../src/score/table.ts';
import type { GroupId, Levels, NightConfig } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

/** One checksum of what a score holds of the night's course: its stages, its arousals, what the body did. */
function sumOf(score: Score): string {
  const sum = checksum();
  sum.add(score.labels.stages);
  sum.add(score.drivers.depth);
  sum.add(score.tracks.tone);
  for (const table of [score.drivers.arousals, score.drivers.acts, score.eyes, score.heartbeats] as EventTable[]) {
    sum.add(new Uint32Array([table.count]));
    sum.add(table.columns.start!.subarray(0, table.count));
  }
  return sum.digest();
}
const SEEDS = [41, 42, 43, 44, 45, 46, 47, 48];
const nightOf = (seed: number, levels?: Levels): NightConfig => ({
  ...ordinaryNight(seed, 35, seed % 2 ? 'female' : 'male'),
  ...(levels ? { levels } : {})
});
const mean = (values: number[]): number => {
  const kept = values.filter((value) => value === value);
  return kept.reduce((sum, value) => sum + value, 0) / kept.length;
};
const cache = new Map<string, NightSummary[]>();
/** The figures of the eight sleepers' nights with these levels. */
function figures(levels?: Levels): NightSummary[] {
  const key = JSON.stringify(levels ?? {});
  let found = cache.get(key);
  if (!found) {
    found = SEEDS.map((seed) => summarize(buildScore(nightOf(seed, levels))));
    cache.set(key, found);
  }
  return found;
}
const over = (levels: Levels | undefined, pick: (summary: NightSummary) => number): number => mean(figures(levels).map(pick));

describe('the groups of neurons', () => {
  it('are five, each with a name, a place, what it does, a source and how firm that is', () => {
    expect(GROUP_IDS).toEqual(['orexin', 'wake-tone', 'preoptic', 'adenosine', 'clock']);
    for (const group of GROUPS) {
      for (const said of [group.name, group.transmitter, group.place]) expect(said.length, group.id).toBeGreaterThan(3);
      for (const line of [group.does, group.less, group.more, group.doubt]) expect(line, group.id).toMatch(/^[A-Z].*\.$/);
      // Each of its sources was read, says how much of it, and can be gone to.
      expect(group.sources.length, group.id).toBeGreaterThan(0);
      for (const source of group.sources) {
        expect(source.read, group.id).toBe(true);
        expect(source.citation.length, group.id).toBeGreaterThan(20);
        expect(source.where, group.id).toMatch(/as Europe PMC gives (it|them)/);
        expect(source.url, group.id).toMatch(/^https:\/\/europepmc\.org\/article\/MED\/\d+$/);
      }
      expect(['firm', 'supported', 'unsettled']).toContain(group.firm);
      // Each of its two tables changes parameters that a night is tuned through: one that did not would be refused here.
      for (const changes of [group.tables.less, group.tables.more]) {
        expect(changes.length, group.id).toBeGreaterThan(0);
        expect(() => tuned([{ from: group.id, changes }])).not.toThrow();
      }
    }
  });

  it('come with what is settled, what is being revised, and what is not here, each from a source that was read', () => {
    expect(CLAIMS.length).toBeGreaterThanOrEqual(5);
    for (const { claim, rests, firm, sources } of CLAIMS) {
      for (const line of [claim, rests]) expect(line, claim).toMatch(/^[A-Z].*\.$/);
      expect(['firm', 'supported', 'unsettled']).toContain(firm);
      expect(sources.length, claim).toBeGreaterThan(0);
      for (const source of sources)
        expect([claim, source.read, /^https:\/\/europepmc\.org\//.test(source.url)]).toEqual([claim, true, true]);
    }
    // Something of it is unsettled, and says so.
    expect(CLAIMS.some((one) => one.firm === 'unsettled')).toBe(true);
    for (const one of [
      ...MISSING.map(({ name, does, source }) => ({ name, said: does, source })),
      ...NOT_SHOWN.map(({ what, why, source }) => ({ name: what, said: why, source }))
    ]) {
      expect(one.said, one.name).toMatch(/^[A-Z].*\.$/);
      expect([one.name, one.source.read]).toEqual([one.name, true]);
    }
    expect(MISSING.length).toBeGreaterThanOrEqual(4);
    expect(TEACHING_MODEL).toMatch(/teaching model/);
    expect(TEACHING_MODEL).toMatch(/no dose/);
  });

  it('change nothing at the level they have in a healthy sleeper: the night is the same night', () => {
    const plain = nightOf(43);
    expect(patchesOf(plain)).toEqual([]);
    expect(patchesOf({ ...plain, levels: {} })).toEqual([]);
    const asTheyAre = Object.fromEntries(GROUP_IDS.map((id) => [id, 1])) as Levels;
    expect(patchesOf({ ...plain, levels: asTheyAre })).toEqual([]);
    expect(sumOf(buildScore({ ...plain, levels: asTheyAre }))).toBe(sumOf(buildScore(plain)));
    // A level is kept between none and twice.
    expect(levelPatches({ orexin: -3 }, [])[0]!.amount).toBe(1);
    expect(levelPatches({ orexin: 9 }, [])[0]!.amount).toBe(1);
  });

  it.each(GROUP_IDS)('make another night with none of it, and another with twice as much: %s', (id) => {
    const plain = sumOf(buildScore(nightOf(43)));
    const [none, twice] = [0, 2].map((level) => sumOf(buildScore(nightOf(43, { [id]: level }))));
    expect(none).not.toBe(plain);
    expect(twice).not.toBe(plain);
    expect(none).not.toBe(twice);
    // And less of the change the nearer the level is to a healthy sleeper's: the table for less is as strong as the
    // share of the group that is gone, counted in the table's own unit.
    const patch = (level: number) => patchesOf(nightOf(43, { [id]: level }))[0]!;
    const unit = GROUPS.find((group) => group.id === id)!.unit;
    expect(patch(0.5).amount! * unit).toBeCloseTo(0.5, 12);
    expect(patch(1.25).amount).toBeCloseTo(0.25, 12);
    expect(patch(0.5).changes).toBe(patch(0).changes);
    expect(patch(1.25).changes).not.toBe(patch(0).changes);
  });
});

describe('what each group does to a night', () => {
  const home = undefined;

  it('orexin: with none, REM sleep comes at once and the night is broken; that is narcolepsy, by the same table', () => {
    const early = (levels?: Levels): number => mean(figures(levels).map((night) => (night.remLatencyMinutes < 15 ? 1 : 0)));
    expect(early({ orexin: 0 })).toBeGreaterThan(0.3);
    expect(early(home)).toBe(0);
    expect(over({ orexin: 0 }, (s) => s.awakenings)).toBeGreaterThan(over(home, (s) => s.awakenings) * 1.4);
    expect(over({ orexin: 0 }, (s) => s.sleepOnsetLatencyMinutes)).toBeLessThan(over(home, (s) => s.sleepOnsetLatencyMinutes));
    // The condition is the group gone, in the same share: the two nights are one night.
    for (const [severity, level] of [
      [1, 0],
      [0.5, 0.5]
    ] as const) {
      const ill = buildScore({ ...nightOf(44), conditions: [{ id: 'narcolepsy', severity }] });
      expect(sumOf(buildScore(nightOf(44, { orexin: level })))).toBe(sumOf(ill));
    }
    // With twice as much the night holds: fewer awakenings.
    expect(over({ orexin: 2 }, (s) => s.awakenings)).toBeLessThan(over(home, (s) => s.awakenings));
  });

  it('wake tone: with none, sleep comes fast and REM early and long; with twice as much, slow, light and broken', () => {
    expect(over({ 'wake-tone': 0 }, (s) => s.sleepOnsetLatencyMinutes)).toBeLessThan(over(home, (s) => s.sleepOnsetLatencyMinutes) * 0.8);
    expect(over({ 'wake-tone': 0 }, (s) => s.remLatencyMinutes)).toBeLessThan(over(home, (s) => s.remLatencyMinutes));
    expect(over({ 'wake-tone': 0 }, (s) => s.stageMinutes[4])).toBeGreaterThan(over(home, (s) => s.stageMinutes[4]));
    expect(over({ 'wake-tone': 2 }, (s) => s.sleepOnsetLatencyMinutes)).toBeGreaterThan(
      over(home, (s) => s.sleepOnsetLatencyMinutes) * 1.3
    );
    expect(over({ 'wake-tone': 2 }, (s) => s.arousalIndex)).toBeGreaterThan(over(home, (s) => s.arousalIndex) * 1.3);
    expect(over({ 'wake-tone': 2 }, (s) => s.stageMinutes[3])).toBeLessThan(over(home, (s) => s.stageMinutes[3]));
    expect(over({ 'wake-tone': 2 }, (s) => s.stageMinutes[4])).toBeLessThan(over(home, (s) => s.stageMinutes[4]));
  });

  it('the preoptic group: with none, between two and three fifths of sleep is lost, and not all of it', () => {
    const [well, without] = [over(home, (s) => s.totalSleepMinutes), over({ preoptic: 0 }, (s) => s.totalSleepMinutes)];
    expect(without / well).toBeGreaterThan(0.5);
    expect(without / well).toBeLessThan(0.6);
    expect(over({ preoptic: 0 }, (s) => s.awakenings)).toBeGreaterThan(over(home, (s) => s.awakenings) * 1.5);
    // With twice as much, sleep is deeper and steadier.
    expect(over({ preoptic: 2 }, (s) => s.stageMinutes[3])).toBeGreaterThan(over(home, (s) => s.stageMinutes[3]));
    expect(over({ preoptic: 2 }, (s) => s.arousalIndex)).toBeLessThan(over(home, (s) => s.arousalIndex));
  });

  it('adenosine: a cup of coffee is its signal lowered by a share, and twice as much is a day twice as long', () => {
    // A cup at its highest all night, as a level: slower to fall asleep and less deep sleep, as coffee does.
    const cup = { adenosine: 1 - how.adenosine.cup };
    expect(over(cup, (s) => s.sleepOnsetLatencyMinutes)).toBeGreaterThan(over(home, (s) => s.sleepOnsetLatencyMinutes) * 1.2);
    expect(over(cup, (s) => s.stageMinutes[3])).toBeLessThan(over(home, (s) => s.stageMinutes[3]));
    // Coffee has no table of its own: it takes of this group. A cup an hour before bed is at its strongest at
    // lights-out, and is then the level's own patch, as strong.
    const coffee = patchesOf({ ...nightOf(43), substances: [{ id: 'caffeine', dose: 1, takenAt: '22:00' }] });
    const level = patchesOf(nightOf(43, cup));
    expect([coffee.length, level.length]).toEqual([1, 1]);
    expect(coffee[0]!.changes).toBe(level[0]!.changes);
    expect(coffee[0]!.course!(0)).toBeCloseTo(1, 9);
    expect(level[0]!.amount).toBeCloseTo(1, 9);
    expect(over({ adenosine: 2 }, (s) => s.sleepOnsetLatencyMinutes)).toBeLessThan(over(home, (s) => s.sleepOnsetLatencyMinutes) * 0.8);
    expect(over({ adenosine: 2 }, (s) => s.stageMinutes[3])).toBeGreaterThan(over(home, (s) => s.stageMinutes[3]));
  });

  it('the clock: with none, the night has no time of day, and a journey costs nothing', () => {
    // The clock's push toward wake is what the drivers keep of it: flat with no clock, and twice as wide with twice the clock.
    const swing = (levels?: Levels): number => {
      const drive = buildScore(nightOf(43, levels)).drivers.clockDrive;
      let [low, high] = [Infinity, -Infinity];
      for (const value of drive) [low, high] = [Math.min(low, value), Math.max(high, value)];
      return high - low;
    };
    expect(swing({ clock: 0 })).toBe(0);
    expect(swing({ clock: 2 })).toBeCloseTo(2 * swing(home), 6);
    // In the evening the clock still pushes toward wake: the less of it, the sooner sleep comes.
    const [none, home_, twice] = [{ clock: 0 }, home, { clock: 2 }].map((levels) => over(levels, (s) => s.sleepOnsetLatencyMinutes));
    expect(none!).toBeLessThan(home_! - 1);
    expect(twice!).toBeGreaterThan(home_! + 1);
    // A clock that a journey left six hours behind costs nothing where there is no clock, and more where there is twice as much.
    const lagged = (levels?: Levels): number =>
      mean(
        SEEDS.map((seed) => {
          const config = { ...nightOf(seed, levels), conditions: [{ id: 'jet-lag' as const, severity: 1 }] };
          return summarize(buildScore(config)).totalSleepMinutes;
        })
      );
    const asleep = over(home, (s) => s.totalSleepMinutes);
    expect(lagged(home)).toBeLessThan(asleep * 0.92);
    expect(lagged({ clock: 0 })).toBeGreaterThan(asleep * 0.97);
    expect(lagged({ clock: 2 })).toBeLessThan(lagged(home));
  });
});

describe('a condition or a substance that takes of a group', () => {
  const ill = (severity: number, levels?: Levels): NightConfig => ({
    ...nightOf(44, levels),
    conditions: [{ id: 'narcolepsy', severity }]
  });
  const cup = (levels?: Levels): NightConfig => ({ ...nightOf(44, levels), substances: [{ id: 'caffeine', dose: 1, takenAt: '22:00' }] });

  it('is that group at a lower level, and says so', () => {
    const half = groupsOf(ill(0.6)).orexin;
    expect([half.steady, half.by]).toEqual([true, ['narcolepsy']]);
    expect(half.level(0)).toBeCloseTo(0.4, 12);
    expect(half.set(0)).toBe(1);
    // Coffee an hour before bed: at lights-out a cup's share of the signal is blocked, and less of it by morning.
    const blocked = groupsOf(cup()).adenosine;
    expect([blocked.steady, blocked.by]).toEqual([false, ['caffeine']]);
    expect(blocked.level(0)).toBeCloseTo(1 - how.adenosine.cup, 9);
    expect(blocked.level(8 * 3600)).toBeGreaterThan(blocked.level(0));
    expect(blocked.level(8 * 3600)).toBeLessThan(1);
    // Nothing takes of the others, and a plain night has every group as it is.
    for (const id of GROUP_IDS) {
      const plain = groupsOf(nightOf(44))[id];
      expect([id, plain.steady, plain.by, plain.level(0), plain.level(20000)]).toEqual([id, true, [], 1, 1]);
    }
  });

  it('has its share of what a set level leaves: none of a group twice over is still none of it', () => {
    const sum = (config: NightConfig): string => sumOf(buildScore(config));
    // Narcolepsy at its most severe leaves no orexin, whatever the group is set to.
    expect(sum(ill(1, { orexin: 0 }))).toBe(sum(ill(1)));
    expect(sum(ill(1, { orexin: 2 }))).toBe(sum(ill(1)));
    expect(groupsOf(ill(1, { orexin: 2 })).orexin.level(0)).toBe(0);
    // Half of the neurons gone and what is left at half: a quarter. And at twice: as a healthy sleeper has it.
    expect(sum(ill(0.5, { orexin: 0.5 }))).toBe(sum(nightOf(44, { orexin: 0.25 })));
    expect(patchesOf(ill(0.5, { orexin: 2 }))).toEqual([]);
    expect(sum(ill(0.5, { orexin: 2 }))).toBe(sum(nightOf(44)));
    // Coffee blocks a share of whatever adenosine there is: of twice as much, twice as much is left.
    const [plain, doubled] = [groupsOf(cup()).adenosine, groupsOf(cup({ adenosine: 2 })).adenosine];
    expect(doubled.level(0)).toBeCloseTo(2 * plain.level(0), 9);
    expect(doubled.set(0)).toBe(2);
    // One patch for a group, whatever bears on it: nothing is applied twice.
    expect(patchesOf(ill(0.7, { orexin: 0.4 })).length).toBe(1);
    expect(patchesOf(cup({ adenosine: 0.5 })).length).toBe(1);
  });

  it('leaves the past as it was when the group is set in the night', () => {
    const plain = createNight(cup());
    const at = 4 * 3600;
    const set = plain.branch({ kind: 'level', at, group: 'adenosine', level: 2 });
    const before = (score: Score): string => {
      const sum = checksum();
      sum.add(score.drivers.hidden.subarray(0, at));
      sum.add(score.drivers.depth.subarray(0, at));
      return sum.digest();
    };
    expect(before(set.score)).toBe(before(plain.score));
    expect(sumOf(set.score)).not.toBe(sumOf(plain.score));
    const adenosine = groupsOf(set.score.config).adenosine;
    expect(adenosine.level(at - 1)).toBeLessThan(1);
    expect(adenosine.level(at)).toBeGreaterThan(1.5);
  });
});

describe('a level set in the night', () => {
  it('changes nothing before its moment, and is the level from then on', () => {
    const plain = createNight(nightOf(45));
    const at = 3 * 3600 + 600;
    const set = plain.branch({ kind: 'level', at, group: 'preoptic' satisfies GroupId, level: 0 });
    const before = (score: Score, cut: number): string => {
      const sum = checksum();
      sum.add(score.drivers.hidden.subarray(0, cut));
      sum.add(score.drivers.depth.subarray(0, cut));
      sum.add(score.labels.stages.subarray(0, Math.floor(cut / 30) - 1));
      return sum.digest();
    };
    expect(before(set.score, at)).toBe(before(plain.score, at));
    expect(sumOf(set.score)).not.toBe(sumOf(plain.score));
    // Made whole with the same event, it is the same night: reached a step at a time or all at once.
    const whole = createNight({ ...nightOf(45), events: [{ kind: 'level', at, group: 'preoptic', level: 0 }] });
    expect(sumOf(whole.score)).toBe(sumOf(set.score));
    // After its moment the night is as broken as a night without the group: more awake in what is left of it.
    const awakeAfter = (score: Score): number => {
      let awake = 0;
      for (let epoch = Math.ceil(at / 30); epoch < score.labels.stages.length; epoch += 1) if (score.labels.stages[epoch] === 0) awake += 1;
      return awake;
    };
    expect(awakeAfter(set.score)).toBeGreaterThan(awakeAfter(plain.score) * 1.5);
    // Set back, the rest of the night is the sleeper's own again in its parameters. Its table for more has no part
    // in a night in which it is never set over a healthy sleeper's.
    const then = (level: number) =>
      patchesOf({
        ...nightOf(45),
        events: [
          { kind: 'level', at, group: 'preoptic', level: 0 },
          { kind: 'level', at: at + 3600, group: 'preoptic', level }
        ]
      }).map((patch) => [patch.course!(at - 1), patch.course!(at), patch.course!(at + 3599), patch.course!(at + 3600)]);
    expect(then(1)).toEqual([[0, 1, 1, 0]]);
    expect(then(2)).toEqual([
      [0, 1, 1, 0],
      [0, 0, 0, 1]
    ]);
  });
});
