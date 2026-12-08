import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  ROOM,
  STILL,
  TURNED,
  UNTURNED,
  VIEWS,
  apart,
  bedside,
  between,
  eyesOn,
  faceOn,
  held,
  longer,
  overShoulder,
  portrait,
  roomOf,
  sameFree,
  seenAt,
  sideOn,
  topFor,
  turned
} from '../src/stage/framing.ts';
import type { Framing } from '../src/stage/framing.ts';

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
    expect(VIEWS.bedroom).toEqual(['bed', 'face', 'shoulder']);
    for (const view of VIEWS.bedroom) expect(roomOf(view)).toBe('bedroom');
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

/** Where a camera stands from what it looks at: metres off, degrees round from +Z toward +X, degrees above the level. */
function stands(framing: Framing): { away: number; round: number; high: number } {
  const [x, y, z] = framing.from.map((value, place) => value - framing.aim[place]!) as [number, number, number];
  const away = Math.hypot(x, y, z);
  return { away, round: (Math.atan2(x, z) * 180) / Math.PI, high: (Math.asin(y / away) * 180) / Math.PI };
}

describe('the closer places in the fitting room', () => {
  const BETWEEN_EYES = [0.0, 1.27, 0.09] as const;
  /** How tall a part of the scene a place has in its picture, at what it looks at. Metres. */
  const shown = (framing: Framing): number => 2 * far(framing) * Math.tan((longer(FOV, framing.lens ?? 1) * Math.PI) / 360);

  it('has three places, and begins at the head and shoulders', () => {
    expect(VIEWS.studio).toEqual(['seated', 'eyes', 'side']);
    for (const view of VIEWS.studio) expect(roomOf(view)).toBe('studio');
  });

  it('looks at the eyes from nearly straight ahead and level with them, through a long lens', () => {
    const framing = eyesOn(BETWEEN_EYES, HALF, FOV);
    expect(framing.aim).toEqual([...BETWEEN_EYES]);
    const { away, round, high } = stands(framing);
    expect(round).toBeGreaterThan(0);
    expect(round).toBeLessThan(12);
    expect(high).toBeGreaterThan(0);
    expect(high).toBeLessThan(6);
    // Both eyes and the bridge between them, 0.15 m of the face, take four fifths of the free part,
    // through a lens three times as long as the room's own.
    expect(framing.lens).toBe(3);
    expect(0.15 / (2 * away * Math.tan((longer(FOV, 3) * Math.PI) / 360)) / 0.5).toBeCloseTo(0.8, 2);
    // And so from a portrait's distance, where a face keeps its shape, and not from an arm's length.
    expect(away).toBeGreaterThan(1.5);
    expect(shown(framing)).toBeLessThan(shown(portrait(HEAD, HALF, FOV)) / 3);
    expect(framing.shift).toBe(-0.25);
    // Never so near that the face loses its shape.
    expect(far(eyesOn(BETWEEN_EYES, ALL, 70))).toBeCloseTo(0.9);
  });

  it("looks at the side of the head from the sleeper's right, where the lamp is: at the ear and the hair above it", () => {
    const framing = sideOn(HEAD, HALF, FOV);
    const { away, round, high } = stands(framing);
    expect(round).toBeLessThan(-60);
    expect(round).toBeGreaterThan(-90);
    expect(high).toBeGreaterThan(0);
    expect(high).toBeLessThan(10);
    // What it looks at is on the right of the head and above its joint: the ear, not the neck.
    expect(framing.aim[0]).toBeLessThan(HEAD[0] - 0.02);
    expect(framing.aim[1]).toBeGreaterThan(HEAD[1] + 0.04);
    expect(away).toBeLessThan(far(portrait(HEAD, HALF, FOV)));
    // More of the head is in the picture than at the eyes.
    expect(shown(framing)).toBeGreaterThan(shown(eyesOn(BETWEEN_EYES, HALF, FOV)));
  });
});

describe('a longer lens', () => {
  it('shows what it shows that many times larger', () => {
    const tall = (fov: number): number => 2 * Math.tan((fov * Math.PI) / 360);
    expect(longer(FOV, 1)).toBeCloseTo(FOV);
    expect(tall(longer(FOV, 3))).toBeCloseTo(tall(FOV) / 3);
  });

  it("is come to by degrees, on the way from a place that has the room's own", () => {
    const [seated, eyes] = [portrait(HEAD, ALL, FOV), eyesOn([0, 1.27, 0.09], ALL, FOV)];
    expect(between(seated, eyes, 0).lens).toBeCloseTo(1);
    expect(between(seated, eyes, 0.5).lens).toBeCloseTo(2);
    expect(between(seated, eyes, 1).lens).toBeCloseTo(3);
    // Between two places that have the room's own lens nothing is said of one.
    expect('lens' in between(seated, sideOn(HEAD, ALL, FOV), 0.5)).toBe(false);
  });
});

describe('a camera turned by hand', () => {
  const seated = portrait(HEAD, HALF, FOV);
  const bed = bedside(MATTRESS, HALF, FOV, 1.6);

  it('is where its place puts it until it is turned', () => {
    expect(turned(seated, UNTURNED)).toBe(seated);
    expect(held(UNTURNED, seated, LIMITS.seated)).toEqual(UNTURNED);
    for (const view of [...VIEWS.studio, ...VIEWS.bedroom]) expect(LIMITS[view].near[0]).toBeLessThan(1);
  });

  it('goes round what it looks at, up over it and nearer, and keeps looking at it', () => {
    const was = stands(seated);
    const now = turned(seated, { round: 40, high: 10, near: 1.25 });
    expect(now.aim).toEqual(seated.aim);
    expect(now.shift).toBe(seated.shift);
    const is = stands(now);
    expect(is.round).toBeCloseTo(was.round + 40);
    expect(is.high).toBeCloseTo(was.high + 10);
    expect(is.away).toBeCloseTo(was.away / 1.25);
    // Round to the camera's own right: in front of a sitter who faces +Z, that is toward +X.
    expect(now.from[0]).toBeGreaterThan(seated.from[0]);
  });

  it('goes all the way round a sitter, but not under the floor, over the top or into the face', () => {
    const limits = LIMITS.seated;
    expect(limits.round).toBeNull();
    // Half way round and a little more is the same place as a little less than half way the other way.
    expect(held({ round: 200, high: 0, near: 1 }, seated, limits).round).toBeCloseTo(-160);
    const behind = turned(seated, held({ round: 180, high: 0, near: 1 }, seated, limits));
    expect(behind.from[2]).toBeLessThan(seated.aim[2] - 1);
    const low = stands(turned(seated, held({ round: 0, high: -90, near: 1 }, seated, limits)));
    const top = stands(turned(seated, held({ round: 0, high: 90, near: 1 }, seated, limits)));
    expect(low.high).toBeCloseTo(-10);
    expect(top.high).toBeCloseTo(55);
    const near = stands(turned(seated, held({ round: 0, high: 0, near: 100 }, seated, limits)));
    const off = stands(turned(seated, held({ round: 0, high: 0, near: 0.001 }, seated, limits)));
    expect(near.away).toBeCloseTo(stands(seated).away / 1.7);
    expect(near.away).toBeGreaterThan(0.45);
    // The room's wall is all round it: the camera stays this side of it.
    expect(off.away).toBeLessThanOrEqual(5.6 + 1e-9);
    expect(off.away).toBeGreaterThan(stands(seated).away);
    // The eyes are looked at from close: from there the camera comes no nearer than the lens allows.
    const eyes = eyesOn([0, 1.27, 0.09], ALL, FOV);
    expect(stands(turned(eyes, held({ round: 0, high: 0, near: 100 }, eyes, LIMITS.eyes))).away).toBeCloseTo(0.75);
  });

  it('comes down as it is drawn back from a sitter, to take in the sitter and not the air over them', () => {
    const limits = LIMITS.seated;
    const back = held({ round: 0, high: 0, near: 0.001 }, seated, limits);
    const drawn = turned(seated, back, limits);
    // As far back as it goes of all it could: it has come down by that share of six tenths of a metre, and still looks along the same line.
    const share = (1 / back.near - 1) / (1 / limits.near[0] - 1);
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThanOrEqual(1);
    expect(seated.aim[1] - drawn.aim[1]).toBeCloseTo(0.6 * share);
    expect(stands(drawn).high).toBeCloseTo(stands(seated).high);
    expect(stands(drawn).round).toBeCloseTo(stands(seated).round);
    // Brought nearer it stays on the head, and so does a camera that looks at the eyes or the ear, wherever it is drawn to.
    expect(turned(seated, { round: 0, high: 0, near: 1.5 }, limits).aim).toEqual(seated.aim);
    const side = sideOn(HEAD, HALF, FOV);
    expect(turned(side, held({ round: 0, high: 0, near: 0.001 }, side, LIMITS.side), LIMITS.side).aim).toEqual(side.aim);
  });

  it('stays on the side the bedroom is seen from', () => {
    const limits = LIMITS.bed;
    const was = stands(bed);
    const foot = stands(turned(bed, held({ round: -200, high: 0, near: 1 }, bed, limits)));
    const head = stands(turned(bed, held({ round: 200, high: 0, near: 1 }, bed, limits)));
    expect(foot.round).toBeCloseTo(22);
    expect(head.round).toBeCloseTo(96);
    expect(was.round).toBeGreaterThan(foot.round);
    expect(was.round).toBeLessThan(head.round);
    // Never from under the mattress, and never from straight above.
    expect(stands(turned(bed, held({ round: 0, high: -90, near: 1 }, bed, limits))).high).toBeCloseTo(3);
    expect(stands(turned(bed, held({ round: 0, high: 90, near: 1 }, bed, limits))).high).toBeCloseTo(45);
  });

  it("has the same limits on the sleeper's right as on the left, the other way round", () => {
    const left = faceOn(LYING, 1, HALF, FOV);
    const right = faceOn(LYING, -1, HALF, FOV);
    const limits = LIMITS.face;
    const [feetL, headL] = [-200, 200].map((round) => stands(turned(left, held({ round, high: 0, near: 1 }, left, limits))).round);
    const [headR, feetR] = [-200, 200].map(
      (round) => stands(turned(right, held({ round, high: 0, near: 1 }, right, limits), limits)).round
    );
    expect(feetL).toBeCloseTo(18);
    expect(headL).toBeCloseTo(86);
    expect(feetR).toBeCloseTo(-18);
    expect(headR).toBeCloseTo(-86);
  });

  it('is sent from one place to another the short way round what it looks at, and not through it', () => {
    const front = portrait(HEAD, HALF, FOV);
    const behind = turned(front, { round: 170, high: 0, near: 1 });
    const half = between(behind, front, 0.5);
    // Half way it is at the side, as far off as it was: a straight line would have put it inside the head.
    expect(stands(half).away).toBeCloseTo(stands(front).away);
    expect(stands(half).round).toBeCloseTo(stands(front).round + 85);
    // The short way: from a little past half way round, it goes on round and does not come back.
    const past = turned(front, { round: -170, high: 0, near: 1 });
    expect(Math.abs(stands(between(behind, past, 0.5)).round)).toBeCloseTo(180 - Math.abs(stands(front).round), 0);
    // At each end it is where it was sent from and where it was sent.
    expect(apart(between(behind, front, 0), behind)).toBeLessThan(1e-9);
    expect(apart(between(behind, front, 1), front)).toBeLessThan(1e-9);
  });

  it("stops short of the window's wall, on the line it looks along", () => {
    const right = faceOn(LYING, -1, HALF, FOV);
    const limits = LIMITS.face;
    // As its place puts it, the camera is already this side of the wall.
    expect(right.from[0]).toBeGreaterThanOrEqual(limits.inside!);
    const back = turned(right, held({ round: 0, high: -20, near: 0.7 }, right, limits), limits);
    expect(back.from[0]).toBeCloseTo(limits.inside!);
    // Still on the line from the face to where it would have stood.
    const free = turned(right, held({ round: 0, high: -20, near: 0.7 }, right, limits));
    expect(stands(back).round).toBeCloseTo(stands(free).round);
    expect(stands(back).high).toBeCloseTo(stands(free).high);
    expect(stands(back).away).toBeLessThan(stands(free).away);
    // On the other side of the bed there is no wall in the way.
    const left = faceOn(LYING, 1, HALF, FOV);
    expect(turned(left, { round: 0, high: -20, near: 0.7 }, limits).from[0]).toBeGreaterThan(1.5);
  });
});

describe('what stands along the top of the window', () => {
  // A name that reaches a seventh of the way in from the left, and buttons over the right-hand third, a tenth of the way down.
  const BAR = { bottom: 0.1, left: 0.14, right: 0.68 };

  it('is not in the way of something in the middle of a wide window, and is in the way of something at its side', () => {
    const free = { top: 0, bottom: 0.5, bar: BAR };
    expect(topFor(free, 0.4, 0.6)).toBe(0);
    expect(topFor(free, 0.6, 0.8)).toBe(0.1);
    expect(topFor(free, 0.1, 0.3)).toBe(0.1);
    // With nothing along the top, nothing is in the way.
    expect(topFor({ top: 0.05, bottom: 0.5 }, 0, 1)).toBe(0.05);
    // What reaches lower than the free part itself leaves none of it.
    expect(topFor({ top: 0, bottom: 0.08, bar: BAR }, 0, 1)).toBe(0.08);
  });

  it('knows one free part from another by what stands along its top as well', () => {
    const half = { top: 0, bottom: 0.5 };
    expect(sameFree(half, { ...half })).toBe(true);
    expect(sameFree({ ...half, bar: BAR }, { ...half, bar: { ...BAR } })).toBe(true);
    expect(sameFree({ ...half, bar: null }, half)).toBe(true);
    expect(sameFree({ ...half, bar: BAR }, half)).toBe(false);
    expect(sameFree({ ...half, bar: BAR }, { ...half, bar: { ...BAR, right: 0.7 } })).toBe(false);
    expect(sameFree(half, { top: 0, bottom: 0.4 })).toBe(false);
  });

  it('says where a point is seen: what is looked at in the middle, what is above it higher, what is to the right further across', () => {
    const [from, aim] = [[0, 1, 4] as const, [0, 1, 0] as const];
    expect(seenAt(aim, from, aim, FOV, 1.6)).toEqual([0.5, 0.5]);
    const [across, down] = seenAt([0.5, 1.3, 0], from, aim, FOV, 1.6);
    expect(across).toBeGreaterThan(0.5);
    expect(down).toBeLessThan(0.5);
    // The top edge of the picture is half its height above its middle, and its right edge half its width to the right.
    const half = 4 * Math.tan((FOV * Math.PI) / 360);
    expect(seenAt([0, 1 + half, 0], from, aim, FOV, 1.6)[1]).toBeCloseTo(0);
    expect(seenAt([half * 1.6, 1, 0], from, aim, FOV, 1.6)[0]).toBeCloseTo(1);
  });

  it('keeps one who sits below it in a window as narrow as a phone, and leaves a wide window as it was', () => {
    const phone = { top: 0, bottom: 0.37, bar: { bottom: 0.09, left: 0.13, right: 0.23 } };
    const [plain, under] = [portrait(HEAD, { top: 0, bottom: 0.37 }, FOV, 0.46), portrait(HEAD, phone, FOV, 0.46)];
    // The head and shoulders are smaller, and lower: in the middle of what is left under the buttons.
    expect(drawn(under).away).toBeGreaterThan(drawn(plain).away);
    expect(under.shift).toBeCloseTo((0.09 + 0.37) / 2 - 0.5);
    // In a wide window the buttons are well to one side of the sleeper, and the name to the other.
    const wide = { top: 0, bottom: 0.44, bar: { bottom: 0.08, left: 0.13, right: 0.79 } };
    expect(portrait(HEAD, wide, FOV, 1.6)).toEqual(portrait(HEAD, { top: 0, bottom: 0.44 }, FOV, 1.6));
    // A face that is looked at closely is kept under them in the same way.
    const [face, lower] = [faceOn(LYING, 1, { top: 0, bottom: 0.7 }, FOV, 0.46), faceOn(LYING, 1, { ...phone, bottom: 0.7 }, FOV, 0.46)];
    expect(far(lower)).toBeGreaterThan(far(face));
    expect(lower.shift).toBeCloseTo((0.09 + 0.7) / 2 - 0.5);
  });

  it('moves the picture of the bed down until the head is clear of the buttons, and no further than that', () => {
    const head = [0, 0.12, 0.02] as const;
    const short = { top: 0, bottom: 0.354 };
    const bar = { bottom: 0.106, left: 0.15, right: 0.675 };
    const [plain, kept] = [bedside(MATTRESS, short, FOV, 1.78, head), bedside(MATTRESS, { ...short, bar }, FOV, 1.78, head)];
    // The camera stands where it stood: only the picture is moved.
    expect(kept.from).toEqual(plain.from);
    expect(kept.aim).toEqual(plain.aim);
    expect(kept.shift).toBeGreaterThan(plain.shift);
    // The highest part of the head comes just under the buttons.
    const crown = [head[0], head[1] + 0.17, head[2] - 0.04] as const;
    expect(seenAt(crown, kept.from, kept.aim, FOV, 1.78)[1] + kept.shift).toBeCloseTo(0.106);
    // In a window tall enough that the head is under nothing, nothing is moved.
    const tall = { top: 0, bottom: 0.56 };
    expect(bedside(MATTRESS, { ...tall, bar: { bottom: 0.047, left: 0.07, right: 0.84 } }, FOV, 1.78, head)).toEqual(
      bedside(MATTRESS, tall, FOV, 1.78, head)
    );
    // Nor where the camera is not told where the head is.
    expect(bedside(MATTRESS, { ...short, bar }, FOV, 1.78)).toEqual(bedside(MATTRESS, short, FOV, 1.78));
  });
});
