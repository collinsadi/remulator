import { describe, expect, it } from 'vitest';
import { ROOM, STILL, apart, between, portrait } from '../src/stage/framing.ts';

const ALL = { top: 0, bottom: 1 };

const HEAD = [0.01, 1.18, 0.02] as const;
const FOV = 26;
/** How tall the picture is at the sleeper, and where in it, from the top, the sleeper's head is drawn. */
function drawn(framing: ReturnType<typeof portrait>): { tall: number; away: number } {
  const away = Math.hypot(...framing.from.map((value, place) => value - framing.aim[place]!));
  return { tall: 2 * away * Math.tan((FOV * Math.PI) / 360), away };
}

describe('the camera in the fitting room', () => {
  it('looks at the head and shoulders, from a little to the left of the sleeper and a little above', () => {
    const framing = portrait(HEAD, ALL, FOV);
    expect(framing.aim[0]).toBe(HEAD[0]);
    expect(framing.aim[1]).toBeGreaterThan(HEAD[1]);
    expect(framing.aim[1]).toBeLessThan(HEAD[1] + 0.12);
    expect(framing.from[0]).toBeGreaterThan(framing.aim[0]);
    expect(framing.from[1]).toBeGreaterThan(framing.aim[1]);
    // In front of the sleeper, who faces +Z.
    expect(framing.from[2]).toBeGreaterThan(framing.aim[2] + 1);
    expect(framing.shift).toBe(0);
  });

  it('stands back as the free part of the window gets smaller, so that the head and shoulders stay inside it', () => {
    const whole = drawn(portrait(HEAD, ALL, FOV));
    const half = drawn(portrait(HEAD, { top: 0, bottom: 0.5 }, FOV));
    const third = drawn(portrait(HEAD, { top: 0.1, bottom: 0.43 }, FOV));
    expect(half.away).toBeGreaterThan(1.8 * whole.away);
    expect(third.away).toBeGreaterThan(half.away);
    // Head and shoulders are 0.58 m: they take four fifths of the free part, whatever its size.
    for (const [framing, room] of [
      [half, 0.5],
      [third, 0.33]
    ] as const) {
      expect(0.58 / framing.tall / room).toBeCloseTo(0.8, 2);
    }
  });

  it('frames the still for the upper half of the window', () => {
    expect(STILL).toEqual({ top: 0, bottom: 0.5 });
    expect(portrait(HEAD, STILL, FOV).shift).toBe(-0.25);
  });

  it('puts the middle of the picture at the middle of the free part', () => {
    expect(portrait(HEAD, { top: 0, bottom: 0.4 }, FOV).shift).toBeCloseTo(-0.3);
    expect(portrait(HEAD, { top: 0.2, bottom: 1 }, FOV).shift).toBeCloseTo(0.1);
  });

  it('comes no nearer than a portrait is taken from, and goes no further than across the room', () => {
    expect(drawn(portrait(HEAD, ALL, 60)).away).toBeCloseTo(1.2);
    expect(drawn(portrait(HEAD, { top: 0, bottom: 0.01 }, FOV)).away).toBeCloseTo(5.5);
  });

  it('moves from one place to another by even steps, and knows when it has arrived', () => {
    const near = portrait(HEAD, ALL, FOV);
    expect(between(ROOM, near, 0)).toEqual(ROOM);
    expect(apart(between(ROOM, near, 1), near)).toBeLessThan(1e-12);
    const half = between(ROOM, near, 0.5);
    expect(half.from[2]).toBeCloseTo((ROOM.from[2] + near.from[2]) / 2);
    expect(apart(ROOM, ROOM)).toBe(0);
    expect(apart(ROOM, near)).toBeGreaterThan(1);
    expect(apart(half, near)).toBeCloseTo(apart(ROOM, near) / 2);
  });
});
