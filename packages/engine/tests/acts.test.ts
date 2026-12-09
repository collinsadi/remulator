import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { createNight, type EngineNight } from '../src/night.ts';
import { acts, grinding, limb, talking } from '../src/params/acts.ts';
import { ACT, CAUSE, NREM, REM, WAKE } from '../src/score/drivers.ts';
import type { EventTable } from '../src/score/table.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import { MUSCLE, muscleBlock } from '../src/synth/body-sources.ts';
import type { UserEvent, UserEventKind } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';
import { variance } from './measure.ts';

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
const light = moments(NREM, [0.3, 0.55], 40);
const asked = (kind: UserEventKind, at: number): UserEvent => ({ kind, at });
const lastAct = (branch: EngineNight) => {
  const table = branch.score.drivers.acts;
  const row = table.count - 1;
  return Object.fromEntries(table.names.map((name) => [name, table.columns[name][row]!])) as Record<(typeof table.names)[number], number>;
};
/** How strongly a muscle works over a stretch: the spread of its signal, in microvolts. */
function spread(branch: EngineNight, which: number, from: number, to: number): number {
  const samples: number[] = [];
  for (let block = Math.floor(from / 4); block <= Math.floor(to / 4); block += 1) {
    const made = muscleBlock(branch.score, which, block);
    for (let n = 0; n < BLOCK; n += 1) {
      const time = block * 4 + n / FS;
      if (time >= from && time < to) samples.push(made[n]!);
    }
  }
  return Math.sqrt(variance(Float32Array.from(samples)));
}

describe('a limb that moves in sleep', () => {
  it('is seen a moment after it is asked for, lasts as long as a scorer counts one, and is one side’s', () => {
    expect(night.score.drivers.acts.count).toBe(0);
    const sides = new Set<number>();
    for (const at of light.slice(0, 12)) {
      const branch = night.branch(asked('leg-kick', at));
      expect(branch.score.drivers.acts.count).toBe(1);
      const kick = lastAct(branch);
      expect(kick.kind).toBe(ACT.kick);
      expect(kick.start).toBeCloseTo(at + acts.lead, 2);
      expect(kick.duration).toBeGreaterThanOrEqual(limb.shortest);
      expect(kick.duration).toBeLessThanOrEqual(limb.longest);
      expect(Math.abs(kick.side)).toBe(1);
      sides.add(kick.side);
      const [event] = branch.events({ from: at, to: at + 8 }, ['limb-movement']);
      expect(event).toMatchObject({ kind: 'limb-movement', start: kick.start, duration: kick.duration });
    }
    expect(sides.size).toBe(2);
  });

  it('shows in the leg that moved, a little in the other, and in the body that is drawn', () => {
    const at = light[3]!;
    const branch = night.branch(asked('leg-kick', at));
    const kick = lastAct(branch);
    const [moved, other] = kick.side < 0 ? [MUSCLE.leftLeg, MUSCLE.rightLeg] : [MUSCLE.rightLeg, MUSCLE.leftLeg];
    const [from, to] = [kick.start + 0.15, kick.start + Math.max(0.3, kick.duration * 0.6)];
    const before = spread(night, moved, from, to);
    expect(spread(branch, moved, from, to)).toBeGreaterThan(before + 0.5 * kick.strength);
    expect(spread(branch, other, from, to)).toBeLessThan(0.4 * spread(branch, moved, from, to));
    // The strength it has is the leg's own, about the height the parameters give.
    expect(kick.strength).toBeGreaterThan(0.4 * limb.microvolts);
    expect(kick.strength).toBeLessThan(2.5 * limb.microvolts);
    expect(branch.body(kick.start + kick.duration / 3).limbMovement).toBeGreaterThan(0.9);
    expect(night.body(kick.start + kick.duration / 3).limbMovement).toBe(0);
    expect(branch.body(kick.start - 0.2).limbMovement).toBe(0);
  });

  it('breaks sleep now and then, and quickens the heart each time', () => {
    let aroused = 0;
    let quickened = 0;
    for (const at of light) {
      const branch = night.branch(asked('leg-kick', at));
      const kick = lastAct(branch);
      const arousals = branch.score.drivers.arousals;
      let with_ = false;
      for (let i = 0; i < arousals.count; i += 1)
        if (arousals.columns.cause[i] === CAUSE.movement && Math.abs(arousals.columns.start[i]! - kick.start) < 1) with_ = true;
      expect(kick.aroused === 1).toBe(with_);
      if (with_) aroused += 1;
      // Beats in the six seconds from the asking, against the same six seconds of the night as it was.
      const beats = (of: EngineNight): number => of.events({ from: at, to: at + acts.lead + acts.heartSlows }, ['heartbeat']).length;
      if (beats(branch) > beats(night)) quickened += 1;
      // Nothing of the heart is changed before the asking.
      const earlier = (of: EngineNight) => of.events({ from: at - 30, to: at - 0.001 }, ['heartbeat']).map((beat) => beat.start);
      expect(earlier(branch)).toEqual(earlier(night));
    }
    expect(aroused / light.length).toBeGreaterThan(limb.arouses - 0.2);
    expect(aroused / light.length).toBeLessThan(limb.arouses + 0.2);
    expect(quickened).toBeGreaterThan(light.length / 3);
  });

  it('happens to one who lies awake too, and breaks no sleep there', () => {
    const branch = night.branch(asked('leg-kick', 20));
    expect(run.hidden[21]).toBe(WAKE);
    expect(branch.score.drivers.acts.count).toBe(1);
    expect(lastAct(branch).aroused).toBe(0);
    expect(branch.score.drivers.arousals.count).toBe(night.score.drivers.arousals.count);
  });
});

describe('a jaw that grinds in sleep', () => {
  const at = light[5]!;
  const branch = night.branch(asked('teeth-grinding', at));
  const grind = lastAct(branch);

  it('comes with an arousal, and closes again and again once the arousal has begun', () => {
    expect(grind.kind).toBe(ACT.grind);
    expect(grind.start).toBeCloseTo(at + acts.lead, 2);
    expect(grind.aroused).toBe(1);
    const arousals = branch.score.drivers.arousals;
    const brought = Array.from({ length: arousals.count }, (_, i) => i).filter((i) => arousals.columns.cause[i] === CAUSE.grinding);
    expect(brought).toHaveLength(1);
    expect(arousals.columns.start[brought[0]!]).toBeCloseTo(grind.start, 6);
    // As many closings as it is long, and at least the fewest that make an episode.
    const closings = (grind.duration - grinding.jawAfter) * grinding.hz;
    expect(closings).toBeGreaterThanOrEqual(grinding.fewest - 1e-9);
    expect(closings).toBeLessThan(30);
    const [event] = branch.events({ from: at, to: at + 30 }, ['teeth-grinding']);
    expect(event).toMatchObject({ kind: 'teeth-grinding', start: grind.start });
  });

  it('is seen in the jaw that is drawn: closed and at rest in turn, once a second', () => {
    const closed: number[] = [];
    for (let time = grind.start; time < grind.start + grind.duration; time += 0.05) closed.push(branch.body(time).jawClench);
    // Not before the jaw begins, then closed for about the share of each second the parameters give.
    const waits = Math.round(grinding.jawAfter / 0.05);
    expect(Math.max(...closed.slice(0, waits - 1))).toBe(0);
    const working = closed.slice(waits).filter((value) => value > 0.5).length / (closed.length - waits);
    expect(working).toBeGreaterThan(grinding.burstShare - 0.2);
    expect(working).toBeLessThan(grinding.burstShare + 0.1);
    let closings = 0;
    for (let i = 1; i < closed.length; i += 1) if (closed[i - 1]! <= 0.5 && closed[i]! > 0.5) closings += 1;
    expect(Math.abs(closings - (grind.duration - grinding.jawAfter) * grinding.hz)).toBeLessThanOrEqual(1);
    expect(night.body(grind.start + grinding.jawAfter + 0.2).jawClench).toBe(0);
  });

  it('shows in the muscles that close the jaw: the temples most, the chin with them, the legs not at all', () => {
    const [from, to] = [grind.start + grinding.jawAfter, grind.start + grind.duration];
    const more = (which: number): number => spread(branch, which, from, to) - spread(night, which, from, to);
    expect(more(MUSCLE.leftTemple)).toBeGreaterThan(0.2 * grind.strength);
    expect(more(MUSCLE.chin)).toBeGreaterThan(0.1 * grind.strength);
    expect(more(MUSCLE.leftTemple)).toBeGreaterThan(more(MUSCLE.chin));
    expect(Math.abs(more(MUSCLE.leftLeg))).toBeLessThan(0.05 * grind.strength);
  });

  it('does not come to one who lies awake', () => {
    const awake = night.branch(asked('teeth-grinding', 20));
    expect(awake.score.drivers.acts.count).toBe(0);
    expect(awake.events({ from: 0, to: 60 }, ['teeth-grinding'])).toEqual([]);
  });
});

describe('a sleeper who talks', () => {
  it('talks for a few seconds, the mouth opening and closing, with an arousal more often than not', () => {
    let aroused = 0;
    for (const at of light) {
      const branch = night.branch(asked('sleep-talking', at));
      const talk = lastAct(branch);
      expect(talk.kind).toBe(ACT.talk);
      expect(talk.duration).toBeGreaterThanOrEqual(talking.seconds[0]);
      expect(talk.duration).toBeLessThanOrEqual(talking.seconds[1]);
      aroused += talk.aroused;
      const open = [0.3, 0.5, 0.7].map((share) => branch.body(talk.start + share * talk.duration).mouthOpen);
      expect(Math.max(...open)).toBeGreaterThan(0.2);
      expect(Math.max(...open)).toBeLessThan(0.6);
      expect(night.body(talk.start + 0.5 * talk.duration).mouthOpen).toBe(0);
      expect(branch.events({ from: at, to: at + 6 }, ['sleep-talking'])).toHaveLength(1);
    }
    expect(aroused / light.length).toBeGreaterThan(talking.arouses - 0.22);
    expect(aroused / light.length).toBeLessThan(talking.arouses + 0.22);
  });

  it('is heard at the chin', () => {
    const at = light[7]!;
    const branch = night.branch(asked('sleep-talking', at));
    const talk = lastAct(branch);
    const [from, to] = [talk.start + 0.2, talk.start + talk.duration - 0.3];
    expect(spread(branch, MUSCLE.chin, from, to) - spread(night, MUSCLE.chin, from, to)).toBeGreaterThan(0.3 * talk.strength);
  });
});

describe('a sleeper asked to turn over', () => {
  it('turns to lie another way a moment later, and sleep is broken by it', () => {
    for (const at of light.slice(0, 10)) {
      const branch = night.branch(asked('roll-over', at));
      const turns = branch.events({ from: at, to: at + 3 }, ['position-change']);
      expect(turns).toHaveLength(1);
      expect(turns[0]!.start).toBeCloseTo(at + acts.lead, 2);
      expect(turns[0]!.values.to).not.toBe(turns[0]!.values.from);
      expect(branch.body(at + 12).position).not.toBe(night.body(at - 1).position);
      // No act of the body is written down for it: a turn is a turn.
      expect(branch.score.drivers.acts.count).toBe(0);
      const arousals = branch.score.drivers.arousals;
      const brought = Array.from({ length: arousals.count }, (_, i) => i).filter((i) => arousals.columns.cause[i] === CAUSE.movement);
      expect(brought).toHaveLength(1);
    }
  });

  it('turns over awake as well, with no sleep to break', () => {
    const branch = night.branch(asked('roll-over', 20));
    expect(branch.events({ from: 20, to: 24 }, ['position-change'])).toHaveLength(1);
    expect(branch.score.drivers.arousals.count).toBe(night.score.drivers.arousals.count);
  });
});

describe('what is asked of the body, as a branch of the night', () => {
  /** One checksum for what a night holds before a second. */
  function before(of: EngineNight, cut: number): string {
    const sum = checksum();
    const drivers = of.score.drivers;
    for (const name of ['hidden', 'depth', 'pressure', 'cycle', 'drowsy', 'aroused', 'position', 'unrest'] as const)
      sum.add(drivers[name].subarray(0, cut));
    const tables = [drivers.arousals, drivers.wakeBouts, drivers.moves, drivers.acts, of.score.slowWaves, of.score.spindles, of.score.eyes];
    for (const table of tables as EventTable[]) {
      let count = 0;
      while (count < table.count && table.columns.start![count]! < cut) count += 1;
      sum.add(new Uint32Array([count]));
      sum.add(table.columns.start!.subarray(0, count));
    }
    for (const beat of of.events({ from: 0, to: cut - 0.001 }, ['heartbeat'])) sum.add(new Float64Array([beat.start]));
    sum.add(of.score.labels.stages.subarray(0, Math.floor(cut / 30) - 1));
    const fit = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };
    for (const group of of.signals({ device: 'psg', fit, room: of.config.night.room }, { from: cut - 60, to: cut }).streams)
      for (const channel of group.data) sum.add(channel);
    return sum.digest();
  }
  const kinds: UserEventKind[] = ['leg-kick', 'teeth-grinding', 'sleep-talking', 'roll-over'];
  const places: [string, number][] = [
    ['light sleep', light[9]!],
    ['deep sleep', moments(NREM, [0.75, 1], 3)[1]!],
    ['REM', moments(REM, [0, 1], 3)[1]!]
  ];

  it.each(places)('leaves the night before the asking as it was: %s', (_, at) => {
    for (const kind of kinds) {
      const branch = night.branch(asked(kind, at));
      const cut = Math.floor(at);
      expect([kind, before(branch, cut)]).toEqual([kind, before(night, cut)]);
      // And it is another night from there on.
      expect([kind, before(branch, cut + 60)]).not.toEqual([kind, before(night, cut + 60)]);
    }
  });

  it('is the night that has the same things asked of it from the start', () => {
    const events = kinds.map((kind, which) => asked(kind, light[12 + 3 * which]!));
    let branched: EngineNight = night;
    // Asked in another order than they fall in.
    for (const event of [events[2]!, events[0]!, events[3]!, events[1]!]) branched = branched.branch(event);
    const whole = createNight({ ...config, events });
    const last = night.score.seconds;
    expect(before(branched, last)).toBe(before(whole, last));
    expect(branched.score.drivers.checkpoints).toEqual(whole.score.drivers.checkpoints);
    expect(branched.score.drivers.acts.count).toBe(3);
  });
});
