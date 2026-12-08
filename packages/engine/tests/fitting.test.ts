import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { createNight, type EngineNight } from '../src/night.ts';
import { WAKE } from '../src/score/drivers.ts';
import type { Lens, NightConfig, UserEvent } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';
import { bandPower, variance } from './measure.ts';

/**
 * Five minutes in the fitting room: the sleeper sits awake and does as asked. The sleeper of seed 3
 * has a strong alpha rhythm; the one of seed 8 is among the one in ten who show almost none.
 */
function fitting(events: UserEvent[] = [], seed = 3): NightConfig {
  const base = ordinaryNight(seed);
  return { ...base, night: { ...base.night, bedtime: '14:00', alarm: '14:05', awake: true }, events };
}
const LAB: Lens = { device: 'psg', fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: fitting().night.room };
const channel = (night: EngineNight, label: string, from: number, to: number): Float32Array => {
  for (const stream of night.signals(LAB, { from, to }).streams) {
    const at = stream.channels.indexOf(label);
    if (at >= 0) return stream.data[at]!;
  }
  throw new Error(`no channel ${label}`);
};

describe('the awake sleeper of the fitting room', () => {
  it('stays awake for the whole session, eyes open', () => {
    const night = createNight(fitting());
    expect(night.duration).toBe(300);
    expect(Array.from(night.score.drivers.hidden).every((state) => state === WAKE)).toBe(true);
    expect(new Set(night.timeline().stages)).toEqual(new Set(['W']));
    expect(night.body(100).eyesOpen).toBeGreaterThan(0);
    expect(night.score.tracks.eyesOpen[150]).toBe(1);
  });

  it('sits upright throughout, whatever position the night is to begin in', () => {
    const base = fitting();
    for (const startingPosition of ['back', 'left', 'front'] as const) {
      const night = createNight({ ...base, night: { ...base.night, startingPosition } });
      expect(new Set([0, 100, 299].map((second) => night.body(second).position))).toEqual(new Set(['upright']));
    }
    // The same night, slept, begins as it was set to.
    expect(createNight({ ...base, night: { ...base.night, awake: false, startingPosition: 'left' } }).body(0).position).toBe('left');
  });

  it('shows the alpha rhythm when the eyes close, and loses it when they open again', () => {
    const night = createNight(
      fitting([
        { kind: 'eyes-closed', at: 60 },
        { kind: 'eyes-open', at: 180 }
      ])
    );
    const alpha = (from: number, to: number): number => bandPower(channel(night, 'O2-M1', from, to), 256, 8, 12);
    const open = alpha(20, 52);
    const closed = alpha(80, 112);
    const openAgain = alpha(200, 232);
    expect(closed).toBeGreaterThan(2.5 * open);
    expect(closed).toBeGreaterThan(2.5 * openAgain);
    expect(night.body(100).eyesOpen).toBe(0);
    expect(night.body(250).eyesOpen).toBeGreaterThan(0);
    // A sleeper with next to no alpha rhythm shows next to none, eyes closed or not.
    const without = createNight(fitting([{ kind: 'eyes-closed', at: 60 }], 8));
    const faint = (from: number, to: number): number => bandPower(channel(without, 'O2-M1', from, to), 256, 8, 12);
    expect(faint(80, 112)).toBeLessThan(1.5 * faint(20, 52));
    // The patches at the back carry it, as the brain view will show.
    const patch = night.patches.findIndex((p) => p.name === 'O1');
    expect(night.brain(100).alpha[patch]).toBeGreaterThan(3 * night.brain(30).alpha[patch]!);
    // It is a rhythm of the back of the head: the patches at the front make half of what those at the back do, or less.
    const made = night.brain(100).alpha;
    const of = (name: string): number => made[night.patches.findIndex((p) => p.name === name)]!;
    for (const front of ['Fp1', 'Fp2', 'F3', 'F4', 'Fz']) expect(of(front)).toBeLessThanOrEqual(0.5 * of('O1') + 1e-9);
    expect(of('C3')).toBeLessThan(of('P3'));
    expect(of('P3')).toBeLessThan(of('O1'));
    // A trace from the front of the head shows it all the same, against a mastoid: through the bone, and through the mastoid.
    const front = (from: number, to: number): number => bandPower(channel(night, 'F4-M1', from, to), 256, 8, 12);
    expect(front(80, 112)).toBeGreaterThan(1.5 * front(20, 52));
    expect(closed).toBeGreaterThan(front(80, 112));
  });

  it('turns the eyes when asked: the two eye channels swing in opposite directions', () => {
    // With the eyes closed, so that nothing else moves them.
    const asked: UserEvent[] = [
      { kind: 'eyes-closed', at: 10 },
      { kind: 'look-left', at: 60 },
      { kind: 'look-right', at: 120 }
    ];
    const night = createNight(fitting(asked));
    const swing = (label: string, at: number): number => {
      const cut = channel(night, label, at + 0.15, at + 0.45);
      return cut[cut.length - 1]! - cut[0]!;
    };
    // To the left, the front of each eye turns toward E1; to the right, toward E2.
    expect(swing('E1-M2', 60)).toBeGreaterThan(40);
    expect(swing('E2-M2', 60)).toBeLessThan(-40);
    expect(swing('E1-M2', 120)).toBeLessThan(-40);
    expect(swing('E2-M2', 120)).toBeGreaterThan(40);
    expect(night.body(60.5).gaze.left[0]).toBeLessThan(-12);
    expect(night.body(120.5).gaze.left[0]).toBeGreaterThan(12);
    // A little over a second later the eyes are back in the middle.
    expect(Math.abs(night.body(62.2).gaze.left[0])).toBeLessThan(2);
  });

  it('blinks when asked, and the blink shows on the eye channels', () => {
    const night = createNight(
      fitting([
        { kind: 'eyes-closed', at: 10 },
        { kind: 'blink', at: 90 }
      ])
    );
    const span = (from: number): number => {
      const cut = channel(night, 'E2-M2', from, from + 0.4);
      return Math.max(...cut) - Math.min(...cut);
    };
    // Against the same stretch of time at ten other moments with the eyes closed and still.
    const quiet = [70, 72, 74, 76, 78, 80, 82, 84, 86, 88].map(span).sort((a, b) => a - b)[5]!;
    expect(span(90.2)).toBeGreaterThan(2 * quiet);
    expect(span(90.2)).toBeGreaterThan(30);
    expect(night.events({ from: 90, to: 91 }, ['blink']).length).toBe(1);
  });

  it('clenches the jaw when asked: the chin and the channels near the temples fill with muscle', () => {
    const night = createNight(fitting([{ kind: 'clench', at: 100 }]));
    const rms = (label: string, from: number, to: number): number => Math.sqrt(variance(channel(night, label, from, to)));
    expect(rms('Chin', 100.5, 101.5)).toBeGreaterThan(5 * rms('Chin', 80, 81));
    const fast = (from: number, to: number): number => bandPower(channel(night, 'F4-M1', from, to), 256, 25, 35);
    expect(fast(100.5, 101.5)).toBeGreaterThan(3 * fast(80, 81));
    expect(night.body(101).jawClench).toBe(1);
    expect(night.body(103).jawClench).toBe(0);
  });

  it('leaves what came before a request as it was', () => {
    const night = createNight(fitting([{ kind: 'eyes-closed', at: 30 }]));
    const digest = (which: EngineNight, from: number, to: number): string => {
      const sum = checksum();
      for (const stream of which.signals(LAB, { from, to }).streams) for (const data of stream.data) sum.add(data);
      return sum.digest();
    };
    for (const event of [
      { kind: 'look-left', at: 150.4 },
      { kind: 'clench', at: 150.4 },
      { kind: 'eyes-open', at: 150.4 }
    ] as UserEvent[]) {
      const branch = night.branch(event);
      expect(digest(branch, 0, 150)).toBe(digest(night, 0, 150));
      expect(digest(branch, 150, 160)).not.toBe(digest(night, 150, 160));
    }
  });

  it('is not obeyed by a sleeper who is asleep', () => {
    const asked: UserEvent[] = [
      { kind: 'look-left', at: 7200.5 },
      { kind: 'eyes-open', at: 7300 }
    ];
    const asleep = createNight({ ...ordinaryNight(8), events: asked });
    const plain = createNight(ordinaryNight(8));
    expect(asleep.score.eyes.count).toBe(plain.score.eyes.count);
    expect(Array.from(asleep.score.tracks.eyesOpen)).toEqual(Array.from(plain.score.tracks.eyesOpen));
  });
});
