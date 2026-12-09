import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { createNight, type EngineNight } from '../src/night.ts';
import { apnea } from '../src/params/breathing.ts';
import { APNEA, CAUSE, NREM, REM, WAKE } from '../src/score/drivers.ts';
import { buildScore } from '../src/score/score.ts';
import { summarize, summarizeBreathing } from '../src/score/summary.ts';
import type { EventTable } from '../src/score/table.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import { breathingBlock, oxygenAt, SLOW_BLOCK, SLOW_FS, snoreBlock } from '../src/synth/body-sources.ts';
import type { NightConfig, UserEvent } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

const config = ordinaryNight(7);
const night = createNight(config);
const run = night.score.drivers;

/** Moments of settled sleep of a kind, some minutes apart, with no arousal about. */
function moments(hidden: number, depth: [number, number], most: number, every = 240): number[] {
  const found: number[] = [];
  for (let t = 1500; t < run.seconds - 900 && found.length < most; t += 7) {
    if (run.hidden[t] !== hidden || run.depth[t]! < depth[0] || run.depth[t]! > depth[1]) continue;
    let quiet = true;
    for (let near = t - 20; near <= t + 3; near += 1) if (run.hidden[near] !== hidden || run.aroused[near]) quiet = false;
    if (!quiet) continue;
    found.push(t + 0.37);
    t += every;
  }
  return found;
}
const light = moments(NREM, [0.3, 0.55], 24);
const stop = (at: number): UserEvent => ({ kind: 'apnea', at });
const rowOf = <Name extends string>(table: EventTable<Name>, row: number) =>
  Object.fromEntries(table.names.map((name) => [name, table.columns[name][row]!])) as Record<Name, number>;
/** The breaths that began in a stretch of a night. */
function breathsIn(of: EngineNight, from: number, to: number) {
  const table = of.score.breaths;
  const found = [];
  for (let i = 0; i < table.count; i += 1) if (table.columns.start[i]! >= from && table.columns.start[i]! < to) found.push(rowOf(table, i));
  return found;
}
/** The flow of air, the belly and the chest over a stretch, at the slow rate. */
function breathing(of: EngineNight, from: number, to: number) {
  const [flow, belly, chest]: number[][] = [[], [], []];
  for (let block = Math.floor(from / 4); block <= Math.floor(to / 4); block += 1) {
    const made = breathingBlock(of.score, block);
    for (let n = 0; n < SLOW_BLOCK; n += 1) {
      const time = block * 4 + n / SLOW_FS;
      if (time < from || time >= to) continue;
      flow.push(made.flow[n]!);
      belly.push(made.volume[n]!);
      chest.push(made.chest[n]!);
    }
  }
  return { flow, belly, chest };
}
const most = (values: number[]): number => values.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
/** Beats a minute over a stretch. */
function heartRate(of: EngineNight, from: number, to: number): number {
  const beats = of.events({ from, to }, ['heartbeat']).filter((beat) => beat.start >= from && beat.start < to);
  return 60 / (beats.reduce((sum, beat) => sum + beat.values.rr!, 0) / beats.length);
}

/** One checksum for what a night holds before a second. */
function before(of: EngineNight, cut: number): string {
  const sum = checksum();
  const drivers = of.score.drivers;
  for (const name of ['hidden', 'depth', 'pressure', 'cycle', 'drowsy', 'aroused', 'position', 'unrest'] as const)
    sum.add(drivers[name].subarray(0, cut));
  const tables = [
    drivers.arousals,
    drivers.wakeBouts,
    drivers.moves,
    drivers.apneas,
    of.score.breaths,
    of.score.heartbeats,
    of.score.spindles
  ];
  for (const table of tables as EventTable[]) {
    let count = 0;
    while (count < table.count && table.columns.start![count]! < cut) count += 1;
    sum.add(new Uint32Array([count]));
    sum.add(table.columns.start!.subarray(0, count));
  }
  // A breath is settled when it begins: how hard it is, how much air it moves, what the chest does and how it sounds.
  let breaths = 0;
  while (breaths < of.score.breaths.count && of.score.breaths.columns.start[breaths]! < cut) breaths += 1;
  for (const name of of.score.breaths.names) sum.add(of.score.breaths.columns[name].subarray(0, breaths));
  sum.add(of.score.oxygenDips.subarray(0, cut));
  sum.add(of.score.labels.stages.subarray(0, Math.floor(cut / 30) - 1));
  const fit = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };
  for (const group of of.signals({ device: 'psg', fit, room: of.config.night.room }, { from: cut - 60, to: cut }).streams)
    for (const channel of group.data) sum.add(channel);
  return sum.digest();
}

describe('a healthy sleeper’s breathing', () => {
  it('never stops: no event, every breath moves its air, the oxygen stays up and nobody snores', () => {
    expect(run.apneas.count).toBe(0);
    expect(night.score.breathing.count).toBe(0);
    const breaths = night.score.breaths;
    for (const name of ['air', 'chest'] as const)
      expect([name, breaths.columns[name].subarray(0, breaths.count).every((x) => x === 1)]).toEqual([name, true]);
    for (const name of ['short', 'snore'] as const)
      expect([name, breaths.columns[name].subarray(0, breaths.count).every((x) => x === 0)]).toEqual([name, true]);
    expect(night.score.oxygenDips.every((dip) => dip === 0)).toBe(true);
    expect(snoreBlock(night.score, 900)).toBeNull();
    expect(summarize(night.score).breathingEventsPerHour).toBe(0);
    expect(night.events({ from: 0, to: run.seconds }, ['apnea', 'hypopnea'])).toEqual([]);
  });
});

describe('the air a body moves', () => {
  it('goes in and comes out with each breath, and is nothing between two breaths of a night that has ended', () => {
    const breaths = night.score.breaths;
    let [most, least] = [0, 0];
    for (let i = 2000; i < 2010; i += 1) {
      const [start, length, inShare] = [breaths.columns.start[i]!, breaths.columns.duration[i]!, breaths.columns.inShare[i]!];
      const [goingIn, comingOut] = [
        night.body(start + 0.5 * inShare * length).airflow,
        night.body(start + (inShare + 0.2 * (1 - inShare)) * length).airflow
      ];
      expect(goingIn).toBeGreaterThan(0.3);
      expect(comingOut).toBeLessThan(-0.1);
      most = Math.max(most, goingIn);
      least = Math.min(least, comingOut);
    }
    // About a usual breath's flow, in usual breaths a second: under one going in, and less coming out.
    expect(most).toBeLessThan(2);
    expect(least).toBeGreaterThan(-1.5);
  });

  it('is more at the gasp that follows a closed throat than in the breaths before it', () => {
    const at = light[3]!;
    const branch = night.branch(stop(at));
    const shown = rowOf(branch.score.breathing, 0);
    const peak = (from: number, to: number): number => {
      let most = 0;
      for (let time = from; time < to; time += 0.05) most = Math.max(most, branch.body(time).airflow);
      return most;
    };
    const before = peak(shown.start - 12, shown.start - 0.1);
    const after = peak(shown.start + shown.duration, shown.start + shown.duration + 4);
    expect(peak(shown.start + 0.2, shown.start + shown.duration - 0.2)).toBe(0);
    expect(after).toBeGreaterThan(before * 1.2);
  });
});

describe('a throat that closes on a sleeper', () => {
  const branches = light.slice(0, 16).map((at) => ({ at, branch: night.branch(stop(at)) }));
  /** Those that ran their time: nothing else aroused the sleeper before it was up. */
  const whole = branches.filter(({ branch }) => branch.score.drivers.apneas.columns.aroused[0] !== 2);

  it('closes at the asking, for ten seconds or more, and not on one who lies awake', () => {
    for (const { at, branch } of branches) {
      const made = branch.score.drivers.apneas;
      expect(made.count).toBe(1);
      const event = rowOf(made, 0);
      expect(event.kind).toBe(APNEA.obstructive);
      expect(event.start).toBeCloseTo(at, 6);
      expect(event.planned).toBeGreaterThanOrEqual(apnea.shortest);
      expect(event.planned).toBeLessThanOrEqual(apnea.longest);
      expect(event.duration).toBeLessThanOrEqual(event.planned + 1e-9);
      expect(event.flow).toBe(0);
    }
    expect(whole.length).toBeGreaterThan(10);
    let awake = 0;
    while (run.hidden[awake + 5] !== WAKE || run.hidden[awake] !== WAKE) awake += 1;
    expect(night.branch(stop(awake + 2.5)).score.drivers.apneas.count).toBe(0);
  });

  it('moves no air, while the belly works harder breath by breath and the chest is drawn in against it', () => {
    for (const { branch } of whole) {
      const event = rowOf(branch.score.drivers.apneas, 0);
      const breaths = breathsIn(branch, event.start, event.start + event.duration);
      expect(breaths.length).toBeGreaterThan(1);
      for (const breath of breaths) {
        expect(breath.air).toBe(0);
        expect(breath.short).toBe(1);
        expect(breath.chest).toBeCloseTo(-apnea.against, 9);
        expect(breath.snore).toBe(0);
      }
      // Each breath has a size of its own, so the growth is judged between the first and the last.
      if (breaths.length >= 4) expect(breaths[breaths.length - 1]!.depth / breaths[0]!.depth).toBeGreaterThan(1.15);

      const shown = rowOf(branch.score.breathing, 0);
      const { flow, belly, chest } = breathing(branch, shown.start + 0.1, shown.start + shown.duration - 0.1);
      expect(most(flow)).toBe(0);
      expect(most(belly)).toBeGreaterThan(0.5);
      // Out of step: where the belly is out, the chest is in.
      expect(belly.every((out, n) => out * chest[n]! <= 0)).toBe(true);
      const body = branch.body(shown.start + 1);
      expect(body.abdomen.full).toBeGreaterThan(0);
      expect(body.chest.full).toBeLessThan(0);
      // The body works and no air moves: there is nothing to hear.
      expect(body.airflow).toBe(0);
    }
  });

  it('opens with a deep breath and a snort, and is counted when it lasted ten seconds', () => {
    let snorts = 0;
    for (const { branch } of whole) {
      const event = rowOf(branch.score.drivers.apneas, 0);
      const shown = rowOf(branch.score.breathing, 0);
      const [first, second] = breathsIn(branch, shown.start + shown.duration - 1e-6, shown.start + shown.duration + 12);
      expect(first!.start).toBeCloseTo(shown.start + shown.duration, 6);
      expect(first!.air).toBe(1);
      expect(first!.depth).toBeGreaterThan(event.aroused ? 1.5 : 1.05);
      expect(second!.depth).toBeLessThan(first!.depth * 1.3);
      if (first!.snore > 0.7) snorts += 1;
      // On the trace it runs from the first breath that moved no air to the first that did.
      expect(shown.start).toBeGreaterThanOrEqual(event.start);
      expect(shown.start - event.start).toBeLessThan(9);
      expect(shown.counts).toBe(shown.duration >= apnea.shortest ? 1 : 0);
      const listed = branch.events({ from: event.start, to: event.start + 120 }, ['apnea', 'hypopnea']);
      expect(listed.map((one) => one.kind)).toEqual(shown.counts ? ['apnea'] : []);
    }
    expect(snorts).toBe(whole.length);
  });

  it('takes the oxygen down late: lowest a circulation after the breath comes back, and soon up again', () => {
    for (const { branch } of whole) {
      const shown = rowOf(branch.score.breathing, 0);
      if (shown.duration < 16) continue;
      const back = shown.start + shown.duration;
      const dips = branch.score.oxygenDips;
      let lowest = 0;
      for (let t = 0; t < dips.length; t += 1) if (dips[t]! > dips[lowest]!) lowest = t;
      expect(Math.abs(lowest - (back + apnea.circulation))).toBeLessThan(2.5);
      expect(dips[lowest]!).toBeGreaterThan(1);
      expect(shown.fall).toBeCloseTo(dips[lowest]!, 0);
      // Nothing shows at the fingertip until the lungs' store is used and the blood has made its way there.
      expect(dips[Math.floor(shown.start + apnea.oxygenAfter + apnea.circulation - 2)]).toBe(0);
      expect(dips[lowest + 25]!).toBeLessThan(0.15 * dips[lowest]!);
      expect(oxygenAt(branch.score, lowest)).toBeLessThan(oxygenAt(night.score, lowest) - 1);
    }
  });

  it('slows the heart, which then races', () => {
    let [slowed, raced, counted] = [0, 0, 0];
    for (const { branch } of whole) {
      const event = rowOf(branch.score.drivers.apneas, 0);
      if (event.duration < 18) continue;
      const end = event.start + event.duration;
      // Against the same stretch of the night without the event, so that nothing else the heart does is in the way.
      slowed += heartRate(branch, end - 6, end) - heartRate(night, end - 6, end);
      raced += heartRate(branch, end + 1, end + 7) / heartRate(night, end + 1, end + 7);
      counted += 1;
    }
    expect(counted).toBeGreaterThan(4);
    expect(slowed / counted).toBeLessThan(-2.5);
    expect(raced / counted).toBeGreaterThan(1.05);
  });

  it('ends with an arousal of its own about half the time, and at once when something else arouses the sleeper', () => {
    const own = whole.filter(({ branch }) => branch.score.drivers.apneas.columns.aroused[0] === 1);
    expect(own.length).toBeGreaterThan(whole.length * 0.2);
    expect(own.length).toBeLessThan(whole.length * 0.85);
    for (const { branch } of own) {
      const event = rowOf(branch.score.drivers.apneas, 0);
      const arousals = branch.score.drivers.arousals;
      let found = -1;
      for (let i = 0; i < arousals.count; i += 1)
        if (Math.abs(arousals.columns.start[i]! - (event.start + event.duration)) < 1e-6) found = i;
      expect(found).toBeGreaterThanOrEqual(0);
      expect(arousals.columns.cause[found]).toBe(CAUSE.breathing);
    }

    // A sound that is sure to wake, eight seconds in.
    const { at, branch } = whole.find(({ branch }) => branch.score.drivers.apneas.columns.planned[0]! > 14)!;
    const woken = branch.branch({ kind: 'sound', at: at + 8, loudnessDb: 140 });
    const cut = rowOf(woken.score.drivers.apneas, 0);
    expect(cut.aroused).toBe(2);
    expect(cut.duration).toBeGreaterThan(8);
    expect(cut.duration).toBeLessThan(9.6);
    expect(cut.planned).toBe(branch.score.drivers.apneas.columns.planned[0]);
    // And the eight seconds of it that had passed are as they were.
    const second = Math.floor(at + 8);
    expect(before(woken, second)).toBe(before(branch, second));
  });

  it.each([
    ['light sleep', light[5]!],
    ['deep sleep', moments(NREM, [0.75, 1], 3)[1]!],
    ['REM', moments(REM, [0, 1], 3)[1]!]
  ])('leaves the night before it as it was: %s', (_, at) => {
    const branch = night.branch(stop(at));
    const cut = Math.floor(at);
    expect(before(branch, cut)).toBe(before(night, cut));
    expect(before(branch, cut + 60)).not.toBe(before(night, cut + 60));
  });
});

/** A night of a sleeper with a condition of breathing. */
const withCondition = (id: 'obstructive-apnea' | 'central-apnea', severity: number, seed = 31): NightConfig => ({
  ...ordinaryNight(seed, 50, 'male'),
  conditions: [{ id, severity }]
});

describe('obstructive sleep apnea', () => {
  const severe = createNight(withCondition('obstructive-apnea', 1));
  const figures = summarizeBreathing(severe.score);

  it('is mild, moderate or severe as it is set, by the index a scorer counts', () => {
    expect(figures.index).toBeGreaterThan(30);
    expect(summarize(severe.score).breathingEventsPerHour).toBeCloseTo(figures.index, 9);
    const moderate = summarizeBreathing(buildScore(withCondition('obstructive-apnea', 2 / 3))).index;
    expect(moderate).toBeGreaterThan(15);
    expect(moderate).toBeLessThan(30);
    const mild = summarizeBreathing(buildScore(withCondition('obstructive-apnea', 1 / 3))).index;
    expect(mild).toBeGreaterThan(5);
    expect(mild).toBeLessThan(15);
    expect(summarizeBreathing(buildScore(withCondition('obstructive-apnea', 0))).index).toBe(0);
  });

  it('has apneas and hypopneas of a closed or narrowed throat, a few of them mixed, and none that is only central', () => {
    expect(figures.apneas).toBeGreaterThan(40);
    expect(figures.hypopneas).toBeGreaterThan(40);
    expect(figures.central).toBe(0);
    expect(figures.mixed).toBeGreaterThan(0);
    expect(figures.mixed).toBeLessThan(figures.obstructive * 0.3);
    const made = severe.score.drivers.apneas;
    const [least, mostFlow] = apnea.hypopneaFlow;
    for (let i = 0; i < made.count; i += 1) {
      const event = rowOf(made, i);
      if (event.kind === APNEA.hypopnea) {
        expect(event.flow).toBeGreaterThanOrEqual(least);
        expect(event.flow).toBeLessThanOrEqual(mostFlow);
      } else expect(event.flow).toBe(0);
      if (i > 0) expect(event.start - (made.columns.start[i - 1]! + made.columns.duration[i - 1]!)).toBeGreaterThanOrEqual(apnea.gap - 1);
    }
  });

  it('lets through a part of the air in a hypopnea, loudly, with the chest lagging', () => {
    const shown = severe.score.breathing;
    let seen = 0;
    for (let i = 0; i < shown.count && seen < 25; i += 1) {
      const event = rowOf(shown, i);
      if (event.kind !== APNEA.hypopnea || event.duration < 12) continue;
      seen += 1;
      const breaths = breathsIn(severe, event.start, event.start + event.duration - 0.01);
      for (const breath of breaths) {
        expect(breath.air).toBeGreaterThan(0);
        expect(breath.air).toBeLessThan(0.8);
        expect(breath.chest).toBeLessThan(breath.air);
        expect(breath.short).toBeCloseTo(1 - event.flow, 9);
        expect(breath.snore).toBeGreaterThan(0.5);
      }
      // The air that moves is the share the event leaves of what the breath would have moved.
      const usual = breaths.map((breath) => (breath.depth * breath.air) / event.flow);
      expect(Math.min(...usual)).toBeGreaterThan(0.28);
      expect(Math.max(...usual)).toBeLessThan(3.6);
    }
    expect(seen).toBe(25);
  });

  it('counts a hypopnea that ends with an arousal or takes three points off the oxygen, and no other', () => {
    const shown = severe.score.breathing;
    let [counted, passed] = [0, 0];
    for (let i = 0; i < shown.count; i += 1) {
      const event = rowOf(shown, i);
      if (event.kind !== APNEA.hypopnea) continue;
      const should = event.duration >= apnea.shortest && (event.aroused > 0 || event.fall >= apnea.countedFall);
      expect(event.counts).toBe(should ? 1 : 0);
      if (event.counts) counted += 1;
      else passed += 1;
    }
    expect(counted).toBeGreaterThan(30);
    expect(passed).toBeGreaterThan(5);
  });

  it('is worse on the back and in REM, breaks the night up and takes the oxygen down', () => {
    expect(figures.indexBack).toBeGreaterThan(figures.indexOffBack * 1.15);
    expect(figures.arousedShare).toBeGreaterThan(0.6);
    expect(figures.arousedShare).toBeLessThan(0.9);
    expect(figures.lowestOxygen).toBeLessThan(90);
    expect(figures.lowestOxygen).toBeGreaterThan(60);
    const [ill, well] = [summarize(severe.score), summarize(buildScore(withCondition('obstructive-apnea', 0)))];
    expect(ill.arousalIndex).toBeGreaterThan(well.arousalIndex + 10);
    expect(ill.stagePercent[0]).toBeGreaterThan(well.stagePercent[0] + 4);
    expect(ill.stagePercent[2]).toBeLessThan(well.stagePercent[2] - 3);
  });

  it('snores between the events, more on the back, and is heard by the microphone', () => {
    const breaths = severe.score.breaths;
    const positions = severe.score.drivers.position;
    const loud = { back: [0, 0], side: [0, 0] };
    for (let i = 0; i < breaths.count; i += 1) {
      const second = Math.floor(breaths.columns.start[i]!);
      if (breaths.columns.short[i]! > 0 || severe.score.drivers.hidden[second] !== NREM) continue;
      const list = positions[second] === 0 ? loud.back : loud.side;
      list[0]! += breaths.columns.snore[i]!;
      list[1]! += 1;
    }
    expect(loud.back[1]).toBeGreaterThan(200);
    expect(loud.side[1]).toBeGreaterThan(200);
    expect(loud.back[0]! / loud.back[1]!).toBeGreaterThan((loud.side[0]! / loud.side[1]!) * 1.5);
    let [heard, loudest] = [0, 0];
    for (let block = 900; block < 960; block += 1) {
      const made = snoreBlock(severe.score, block);
      if (!made) continue;
      heard += 1;
      expect(made.length).toBe(BLOCK);
      expect(most(Array.from(made))).toBeLessThanOrEqual(1);
      loudest = Math.max(loudest, most(Array.from(made)));
    }
    expect(heard).toBeGreaterThan(20);
    expect(loudest).toBeGreaterThan(0.4);
    expect(FS).toBe(256);
    let snoring = 0;
    for (let time = 3600; time < 3900; time += 0.25) snoring = Math.max(snoring, severe.body(time).snoring);
    expect(snoring).toBeGreaterThan(0.3);
  });

  it('can be taken up at any second and is the same night', () => {
    const made = severe.score.drivers.apneas;
    // The middle of an event, and the stretch of breathing after one.
    const inside = Math.floor(made.columns.start[20]! + made.columns.duration[20]! / 2);
    const between = Math.ceil(made.columns.start[40]! + made.columns.duration[40]!) + 3;
    for (const from of [inside, between]) {
      const again = buildScore(severe.config, { resume: { from, score: severe.score } });
      for (const [name, table, other] of [
        ['apneas', made, again.drivers.apneas],
        ['breaths', severe.score.breaths, again.breaths],
        ['breathing', severe.score.breathing, again.breathing],
        ['arousals', severe.score.drivers.arousals, again.drivers.arousals]
      ] as [string, EventTable, EventTable][]) {
        expect([name, other.count]).toEqual([name, table.count]);
        for (const column of table.names)
          expect([name, column, Array.from(other.columns[column]!.subarray(0, other.count))]).toEqual([
            name,
            column,
            Array.from(table.columns[column]!.subarray(0, table.count))
          ]);
      }
      expect(Array.from(again.oxygenDips)).toEqual(Array.from(severe.score.oxygenDips));
      expect(Array.from(again.labels.stages)).toEqual(Array.from(severe.score.labels.stages));
    }
  });
});

describe('central sleep apnea', () => {
  const severe = createNight(withCondition('central-apnea', 1));
  const figures = summarizeBreathing(severe.score);

  it('stops the effort with the air: the belts lie still, in step, and nothing snores', () => {
    expect(figures.index).toBeGreaterThan(30);
    expect(figures.obstructive + figures.mixed).toBe(0);
    expect(figures.central).toBeGreaterThan(40);
    const shown = severe.score.breathing;
    let seen = 0;
    for (let i = 0; i < shown.count && seen < 25; i += 1) {
      const event = rowOf(shown, i);
      if (event.kind !== APNEA.central || event.duration < 12) continue;
      seen += 1;
      const breaths = breathsIn(severe, event.start, event.start + event.duration - 0.01);
      for (const breath of breaths) {
        expect(breath.depth).toBeLessThan(0.12);
        expect(breath.chest).toBe(1);
        expect(breath.short).toBe(1);
        expect(breath.snore).toBe(0);
      }
      const { flow, belly, chest } = breathing(severe, event.start + 0.1, event.start + event.duration - 0.1);
      expect(most(flow)).toBeLessThan(0.08);
      expect(most(belly)).toBeLessThan(0.12);
      expect(chest).toEqual(belly);
    }
    expect(seen).toBe(25);
  });

  it('is rarer in REM, where the throat’s closing is commoner', () => {
    expect(figures.indexRem).toBeLessThan(figures.indexNrem * 0.8);
    const closing = summarizeBreathing(buildScore(withCondition('obstructive-apnea', 2 / 3)));
    expect(closing.indexRem).toBeGreaterThan(closing.indexNrem);
  });
});

describe('a struggle for breath, in the body', () => {
  const ill = createNight(withCondition('obstructive-apnea', 1));
  const made = ill.score.drivers.apneas;
  // A throat that closed for twenty seconds or more, and opened with an arousal.
  let chosen = 20;
  while (made.columns.kind[chosen] !== APNEA.obstructive || made.columns.duration[chosen]! < 20 || made.columns.aroused[chosen] !== 1)
    chosen += 1;
  const [from, to] = [made.columns.start[chosen]!, made.columns.start[chosen]! + made.columns.duration[chosen]!];
  const through = (start: number, end: number): ReturnType<typeof ill.body>[] => {
    const all = [];
    for (let at = start; at < end; at += 0.1) all.push(ill.body(at));
    return all;
  };

  it('draws the chest in as the belly goes out, and the brow as the efforts grow', () => {
    const during = through(from + 6, to - 0.5);
    // The two are out of step: where the belly is fullest the chest is drawn in.
    const fullest = during.reduce((best, one) => (one.abdomen.full > best.abdomen.full ? one : best));
    expect(fullest.abdomen.full).toBeGreaterThan(0.3);
    expect(fullest.chest.full).toBeLessThan(-0.15);
    // And through all of it no air moves.
    expect(during.filter((one) => one.airflow === 0).length).toBeGreaterThan(during.length * 0.95);
    // The first effort is no harder than a breath; the last ones are, and the brow shows it.
    const [early, late] = [through(from + 0.5, from + 4), through(to - 6, to - 0.5)];
    expect(Math.max(...late.map((one) => one.browTension))).toBeGreaterThan(Math.max(...early.map((one) => one.browTension)) + 0.2);
    expect(Math.max(...late.map((one) => one.browTension))).toBeLessThanOrEqual(0.7);
    for (const one of during) expect(one.head).toEqual([0, 0, 0]);
  });

  it('ends in the deepest breath there is: the mouth opens and the head comes up with it', () => {
    const after = through(to, to + 8);
    const deepest = after.reduce((best, one) => (one.chest.full > best.chest.full ? one : best));
    expect(deepest.chest.full).toBeGreaterThan(0.8);
    expect(deepest.head[1]).toBeLessThan(-2.5);
    expect(deepest.head[1]).toBeGreaterThanOrEqual(-5);
    expect(deepest.mouthOpen).toBeGreaterThan(0.25);
    // More air is moved in drawing it than a usual breath moves.
    expect(Math.max(...after.map((one) => one.airflow))).toBeGreaterThan(1);
    // And lies back as the breath is let out.
    expect(Math.min(...through(to + 20, to + 24).map((one) => Math.abs(one.head[1])))).toBe(0);
  });

  it('shows nothing of the kind in one who breathes as they should', () => {
    const well = createNight({ ...ill.config, conditions: [] });
    for (let at = 1800; at < well.duration; at += 97.3) {
      const body = well.body(at);
      expect(body.chest.full).toBeGreaterThanOrEqual(0);
      expect(body.browTension).toBeLessThanOrEqual(0.3);
    }
  });
});

describe('a mask with air under pressure', () => {
  const ill = createNight(withCondition('obstructive-apnea', 1));
  const made = ill.score.drivers.apneas;

  it('worn all night, leaves the sleeper of an ordinary night', () => {
    const treated = createNight({ ...ill.config, events: [{ kind: 'cpap-on', at: 0 }] });
    expect(treated.score.drivers.apneas.count).toBe(0);
    expect(treated.score.oxygenDips.every((dip) => dip === 0)).toBe(true);
    const well = createNight({ ...ill.config, conditions: [] });
    expect(treated.timeline().stages).toEqual(well.timeline().stages);
    expect(treated.score.breaths.columns.snore.every((loud) => loud === 0)).toBe(true);
  });

  it('put on in the night, opens the throat at once and keeps it open, and changes nothing before', () => {
    // In the middle of an event that had some way to go.
    let chosen = 30;
    while (made.columns.kind[chosen] === APNEA.hypopnea || made.columns.duration[chosen]! < 20) chosen += 1;
    const at = made.columns.start[chosen]! + 9.4;
    const treated = ill.branch({ kind: 'cpap-on', at });
    const after = treated.score.drivers.apneas;
    expect(after.count).toBe(chosen + 1);
    const cut = rowOf(after, chosen);
    expect(cut.start).toBe(made.columns.start[chosen]);
    expect(cut.duration).toBeGreaterThan(9.4);
    expect(cut.duration).toBeLessThan(10.7);
    expect(cut.aroused).toBe(0);
    expect(before(treated, Math.floor(at))).toBe(before(ill, Math.floor(at)));

    // Taken off again, the events come back.
    const off = treated.branch({ kind: 'cpap-off', at: at + 3600 });
    const again = off.score.drivers.apneas;
    expect(again.count).toBeGreaterThan(chosen + 5);
    for (let i = chosen + 1; i < again.count; i += 1) expect(again.columns.start[i]!).toBeGreaterThan(at + 3600);
    expect(before(off, Math.floor(at + 3600))).toBe(before(treated, Math.floor(at + 3600)));
  });

  it('is in the body’s record for as long as it is worn', () => {
    const [on, off] = [made.columns.start[30]!, made.columns.start[30]! + 1800];
    const worn = ill.branch({ kind: 'cpap-on', at: on }).branch({ kind: 'cpap-off', at: off });
    expect([on - 1, on, on + 900, off - 0.01, off, off + 60].map((at) => worn.body(at).mask)).toEqual([
      false,
      true,
      true,
      true,
      false,
      false
    ]);
    expect([0, on, ill.duration - 1].map((at) => ill.body(at).mask)).toEqual([false, false, false]);
  });

  it('put on and taken off at one instant is on, however the log was written down', () => {
    const [on, off] = [
      { kind: 'cpap-on' as const, at: 7200 },
      { kind: 'cpap-off' as const, at: 7200 }
    ];
    const worn = createNight({ ...ill.config, events: [on] });
    for (const events of [
      [on, off],
      [off, on]
    ]) {
      expect(before(createNight({ ...ill.config, events }), ill.duration)).toBe(before(worn, ill.duration));
    }
    // A night reached one event at a time is the night made whole.
    expect(before(ill.branch(on).branch(off), ill.duration)).toBe(before(worn, ill.duration));
    expect(before(ill.branch(off).branch(on), ill.duration)).toBe(before(worn, ill.duration));
    expect(before(worn, ill.duration)).not.toBe(before(ill, ill.duration));
  });

  it('halves the events of an effort that stops, and does not end them', () => {
    const central = withCondition('central-apnea', 1);
    const [without, under] = [
      summarizeBreathing(buildScore(central)),
      summarizeBreathing(buildScore({ ...central, events: [{ kind: 'cpap-on', at: 0 }] }))
    ];
    expect(under.index).toBeGreaterThan(without.index * 0.3);
    expect(under.index).toBeLessThan(without.index * 0.65);
  });
});
