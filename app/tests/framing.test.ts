import { describe, expect, it } from 'vitest';
import { ROOM, STILL, TURNED, VIEWS, apart, bedside, between, faceOn, overShoulder, portrait } from '../src/stage/framing.ts';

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

/** A bed as a sleeper's file has it: the mattress's top at Y = 0, the head's joint over the origin, the feet toward +Z. */
const MATTRESS = { min: [-0.7, -0.24, -0.44], max: [0.7, 0, 1.86] } as const;
const LYING = [0, 0.15, 0] as const;
const HALF = { top: 0, bottom: 0.5 };
const far = (framing: ReturnType<typeof portrait>): number =>
  Math.hypot(...framing.from.map((value, place) => value - framing.aim[place]!));

describe('the camera in the bedroom', () => {
  it('has three places', () => {
    expect(VIEWS).toEqual(['bed', 'face', 'shoulder']);
  });

  it("sees the whole bed from the sleeper's left, a little from the foot, and low", () => {
    const framing = bedside(MATTRESS, HALF, FOV, 1.6);
    // The window and the lamp are at -X: the bed is seen from the other side, with the light beyond it.
    expect(framing.from[0]).toBeGreaterThan(MATTRESS.max[0] + 2);
    expect(framing.from[2]).toBeGreaterThan(framing.aim[2] + 1);
    expect(framing.from[1]).toBeGreaterThan(framing.aim[1] + 0.4);
    expect(framing.from[1]).toBeLessThan(framing.aim[1] + 1);
    // It looks at the middle of the bed, a little above the mattress.
    expect(framing.aim[0]).toBeCloseTo(0);
    expect(framing.aim[2]).toBeCloseTo((MATTRESS.min[2] + MATTRESS.max[2]) / 2);
    expect(framing.aim[1]).toBeGreaterThan(0.05);
    expect(framing.aim[1]).toBeLessThan(0.35);
    expect(framing.shift).toBe(-0.25);
    // The bed, as long as it looks from there, fits the window from side to side with a little to spare.
    const wide = 2 * far(framing) * Math.tan((FOV * Math.PI) / 360) * 1.6;
    const across = 2.3 * Math.cos((28 * Math.PI) / 180) + 1.4 * Math.sin((28 * Math.PI) / 180);
    expect(wide / across).toBeGreaterThan(1.02);
    expect(wide / across).toBeLessThan(1.2);
  });

  it('stands back for a narrower window, up to a point, and then keeps the head of the bed', () => {
    const wide = bedside(MATTRESS, HALF, FOV, 2.2);
    const usual = bedside(MATTRESS, HALF, FOV, 1.6);
    const phone = bedside(MATTRESS, HALF, FOV, 0.46);
    expect(far(wide)).toBeLessThan(far(usual));
    expect(far(wide)).toBeGreaterThanOrEqual(3.2 - 1e-9);
    expect(far(phone)).toBeCloseTo(5.4);
    // In a window too narrow for the bed the camera looks nearer the pillow, and the feet are what is lost.
    expect(phone.aim[2]).toBeLessThan(usual.aim[2] - 0.4);
    expect(phone.aim[2]).toBeGreaterThan(MATTRESS.min[2]);
  });

  it('looks at the face from the side it is turned to', () => {
    expect(TURNED).toEqual({ back: 0, left: 1, right: -1, front: 1 });
    const up = faceOn(LYING, 0, HALF, FOV);
    const left = faceOn(LYING, 1, HALF, FOV);
    const right = faceOn(LYING, -1, HALF, FOV);
    // A face turned up is seen from the sleeper's left, as one turned that way is.
    expect(up).toEqual(left);
    expect(left.from[0]).toBeGreaterThan(0.6);
    expect(right.from[0]).toBeLessThan(-0.6);
    for (const framing of [left, right]) {
      // From well above the bed, and from the feet's end of the head: a face is not looked at from over its brow.
      expect(framing.from[1]).toBeGreaterThan(framing.aim[1] + 0.4);
      expect(framing.from[2]).toBeGreaterThan(framing.aim[2] + 0.2);
      expect(framing.aim[1]).toBeGreaterThan(LYING[1]);
      expect(framing.shift).toBe(-0.25);
    }
  });

  it("fills the free part of the window with the head, and stays in the room on the window's side", () => {
    const most = faceOn(LYING, 1, { top: 0, bottom: 0.7 }, FOV);
    // A head on its pillow, 0.46 m of it, takes four fifths of the free part.
    expect(0.46 / (2 * far(most) * Math.tan((FOV * Math.PI) / 360)) / 0.7).toBeCloseTo(0.8, 2);
    expect(far(faceOn(LYING, 1, { top: 0, bottom: 1 }, FOV))).toBeLessThan(far(most));
    expect(far(faceOn(LYING, 1, { top: 0, bottom: 1 }, 70))).toBeCloseTo(0.9);
    expect(far(faceOn(LYING, 1, { top: 0, bottom: 0.1 }, FOV))).toBeCloseTo(2.2);
    // The window's wall is a metre and a half from the head: the camera does not go through it.
    const pressed = faceOn(LYING, -1, { top: 0, bottom: 0.1 }, FOV);
    expect(far(pressed)).toBeCloseTo(1.6);
    expect(pressed.from[0]).toBeGreaterThan(-1.45);
  });

  it('looks down the bed from behind the head, over the shoulder', () => {
    const framing = overShoulder(LYING, HALF);
    // Behind the head, which is toward -Z, above it, and a little to the sleeper's left.
    expect(framing.from[2]).toBeLessThan(LYING[2] - 1);
    expect(framing.from[1]).toBeGreaterThan(LYING[1] + 0.5);
    expect(framing.from[0]).toBeGreaterThan(LYING[0] + 0.3);
    // It looks at a point just past the head, toward the feet and the window.
    expect(framing.aim[2]).toBeGreaterThan(LYING[2] + 0.1);
    expect(framing.aim[2]).toBeLessThan(LYING[2] + 0.6);
    expect(framing.aim[0]).toBeLessThan(LYING[0]);
    expect(framing.shift).toBe(-0.25);
    // It goes with the head.
    const moved = overShoulder([LYING[0] + 0.1, LYING[1], LYING[2] - 0.05], HALF);
    expect(moved.from[0] - framing.from[0]).toBeCloseTo(0.1);
    expect(moved.aim[2] - framing.aim[2]).toBeCloseTo(-0.05);
  });
});
