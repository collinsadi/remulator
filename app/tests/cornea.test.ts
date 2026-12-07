import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BROW, LID, SOFT, overCornea, proud, share, soft } from '../src/stage/cornea.ts';
import type { EyeShape, Vec3 } from '../src/stage/cornea.ts';

// An eye as the head model has it: 29 mm across, its cornea a ball of 7.7 mm that stands 1.6 mm out.
const SHAPE: EyeShape = { radius: 0.01455, corneaAhead: 0.00849, corneaRadius: 0.00766 };
const CENTRE: Vec3 = [0.031, 0.303, 0.099];
const STRAIGHT: Vec3 = [0, 0, 1];
const RADIANS = Math.PI / 180;

/** The way an eye points when it is turned so many degrees to the sleeper's left and up. */
function looking(left: number, up: number): Vec3 {
  const [a, b] = [left * RADIANS, up * RADIANS];
  return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
}

const from = (direction: Vec3, far: number): Vec3 => [
  CENTRE[0] + direction[0] * far,
  CENTRE[1] + direction[1] * far,
  CENTRE[2] + direction[2] * far
];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const between = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / RADIANS;
/** How far outside the eye's ball a point lies. */
const out = (point: Vec3): number => apart(point, CENTRE) - SHAPE.radius;
/** A closed lid: skin lying three and a half millimetres outside the eye's ball, as the head model's does. */
const LID_OUT = 0.0035;

describe('the rule that moves the swell of the cornea under a lid', () => {
  it('keeps the three numbers the asset build raised the swell with', () => {
    // The build puts the swell on a closed lid where the eye looks straight ahead, and this moves it.
    const build = readFileSync(join(import.meta.dirname, '../../tools/assets/src/remulator_assets/expressions.py'), 'utf8');
    for (const [name, value] of Object.entries({ SOFT, LID, BROW })) {
      const written = new RegExp(`^${name} = ([\\d.]+)$`, 'm').exec(build);
      expect(written, name).not.toBeNull();
      expect(Number(written![1]), name).toBe(value);
    }
  });

  it('has a smooth "no less than nothing"', () => {
    expect(soft(-0.01)).toBeLessThan(1e-12);
    expect(soft(0.01)).toBeCloseTo(0.01, 9);
    expect(soft(0)).toBeCloseTo(SOFT * Math.LN2, 12);
    for (let x = -0.002; x < 0.002; x += 0.0001) {
      expect(soft(x + 0.0001)).toBeGreaterThan(soft(x));
      expect(soft(x)).toBeGreaterThanOrEqual(Math.max(x, 0));
      expect(soft(x)).toBeLessThan(Math.max(x, 0) + SOFT);
    }
    expect(soft(1)).toBe(1);
  });

  it('knows how far the cornea stands out of the eye, and where', () => {
    // Most where the eye points: a millimetre and a half.
    const ahead = looking(20, 10);
    const top = proud(ahead, ahead, SHAPE);
    expect(top).toBeCloseTo(SHAPE.corneaAhead + SHAPE.corneaRadius - SHAPE.radius, 12);
    expect(top).toBeGreaterThan(0.0014);
    expect(top).toBeLessThan(0.0018);
    // Less and less to its rim, some 24 degrees off, and below nothing beyond it, without a step.
    let last = top;
    let rim = 0;
    for (let off = 0.5; off <= 90; off += 0.5) {
      const here = proud(looking(0, off), STRAIGHT, SHAPE);
      expect(here).toBeLessThan(last);
      // Gently, wherever it is near nothing or above: it is steep only where a line from the eye's
      // middle grazes the cornea's ball, which is far below nothing.
      if (here > -0.002) expect(last - here).toBeLessThan(0.0003);
      if (here > 0) rim = off;
      last = here;
    }
    expect(rim).toBeGreaterThan(21);
    expect(rim).toBeLessThan(26);
    expect(last).toBeLessThan(-0.01);
    // Behind the eye it is far below nothing too.
    for (let off = 90; off <= 180; off += 5) expect(proud(looking(0, off), STRAIGHT, SHAPE)).toBeLessThan(-0.01);
  });

  it('takes a lid for skin that lies on the eye, and the brow for skin that does not', () => {
    expect(share(-0.001)).toBe(1);
    expect(share(LID)).toBe(1);
    expect(share(BROW)).toBe(0);
    expect(share(0.05)).toBe(0);
    expect(share((LID + BROW) / 2)).toBeCloseTo(0.5, 12);
    for (let far = LID; far < BROW; far += 0.0002) expect(share(far + 0.0002)).toBeLessThan(share(far));
  });

  it('moves nothing while the eye looks straight ahead, whatever the face', () => {
    for (const far of [0.0143, 0.01455, 0.016, 0.018, 0.022, 0.03, 0.2]) {
      for (const direction of [looking(0, 0), looking(15, 20), looking(-40, -30), looking(170, 5)]) {
        const vertex = from(direction, far);
        expect(overCornea(vertex, CENTRE, STRAIGHT, STRAIGHT, SHAPE)).toEqual(vertex);
      }
    }
  });

  it('moves nothing that is not on the eye', () => {
    const cheek: Vec3 = [0.05, 0.25, 0.1];
    expect(overCornea(cheek, CENTRE, looking(30, -20), STRAIGHT, SHAPE)).toEqual(cheek);
    const brow = from(looking(0, 35), SHAPE.radius + BROW + 0.001);
    expect(overCornea(brow, CENTRE, looking(0, 30), STRAIGHT, SHAPE)).toEqual(brow);
  });

  it('raises the lid where the cornea has come and lets it down where the cornea was, by as much as the cornea stands out', () => {
    const ahead = looking(30, 0);
    const high = SHAPE.corneaAhead + SHAPE.corneaRadius - SHAPE.radius;
    // Over the cornea's new place the lid rises by nearly all of it. The eye having looked straight
    // ahead, 30 degrees off, the swell built there was only its foot.
    const over = from(ahead, SHAPE.radius + LID_OUT);
    const risen = out(overCornea(over, CENTRE, ahead, STRAIGHT, SHAPE)) - LID_OUT;
    expect(risen).toBeGreaterThan(high - 0.0001);
    expect(risen).toBeLessThan(high + 0.00002);
    // Over its old place the lid, built with the swell, sinks by as much.
    const old = from(STRAIGHT, SHAPE.radius + LID_OUT + high);
    const sunk = LID_OUT + high - out(overCornea(old, CENTRE, ahead, STRAIGHT, SHAPE));
    expect(sunk).toBeGreaterThan(high - 0.0001);
    expect(sunk).toBeLessThan(high + 0.00002);
    // Each straight out from the eye's middle, or straight back toward it.
    for (const [before, after] of [
      [over, overCornea(over, CENTRE, ahead, STRAIGHT, SHAPE)],
      [old, overCornea(old, CENTRE, ahead, STRAIGHT, SHAPE)]
    ] as const) {
      const one: Vec3 = [
        (before[0] - CENTRE[0]) / apart(before, CENTRE),
        (before[1] - CENTRE[1]) / apart(before, CENTRE),
        (before[2] - CENTRE[2]) / apart(before, CENTRE)
      ];
      const other: Vec3 = [
        (after[0] - CENTRE[0]) / apart(after, CENTRE),
        (after[1] - CENTRE[1]) / apart(after, CENTRE),
        (after[2] - CENTRE[2]) / apart(after, CENTRE)
      ];
      expect(between(one, other)).toBeLessThan(1e-4);
    }
  });

  it('puts the middle of the swell where the eye points, to within two degrees', () => {
    // A closed lid, built with the swell where the cornea is when the eye looks straight ahead.
    const sheet: [Vec3, number][] = [];
    for (let left = -50; left <= 50; left += 0.5) {
      for (let up = -40; up <= 40; up += 0.5) {
        const direction = looking(left, up);
        sheet.push([direction, SHAPE.radius + LID_OUT + soft(proud(direction, STRAIGHT, SHAPE))]);
      }
    }
    for (const [left, up] of [
      [0, 0],
      [30, 0],
      [-30, 0],
      [0, 30],
      [0, -30],
      [22, -17],
      [-12, 26]
    ] as const) {
      const ahead = looking(left, up);
      let highest = 0;
      let where: Vec3 = [0, 0, 1];
      let widest = 0;
      for (const [direction, far] of sheet) {
        const height = out(overCornea(from(direction, far), CENTRE, ahead, STRAIGHT, SHAPE)) - LID_OUT;
        if (height > highest) [highest, where] = [height, direction];
        if (height > 0.0005) widest = Math.max(widest, between(direction, ahead));
      }
      expect(between(where, ahead), `looking ${left}, ${up}`).toBeLessThan(2);
      // One swell, as high as the cornea stands out, and as wide as the cornea, whose rim is 22 degrees from its middle.
      expect(highest).toBeGreaterThan(0.0014);
      expect(highest).toBeLessThan(0.0019);
      expect(widest, `looking ${left}, ${up}`).toBeGreaterThan(14);
      expect(widest, `looking ${left}, ${up}`).toBeLessThan(24);
    }
  });

  it('lets the swell die away smoothly at its foot, and with distance from the eye', () => {
    const ahead = looking(10, 5);
    let last = Infinity;
    let steepest = 0;
    for (let off = 0; off <= 60; off += 0.25) {
      const direction = looking(10 + off, 5);
      const lid = from(direction, SHAPE.radius + LID_OUT + soft(proud(direction, STRAIGHT, SHAPE)));
      const height = out(overCornea(lid, CENTRE, ahead, STRAIGHT, SHAPE)) - LID_OUT;
      expect(height).toBeLessThanOrEqual(last + 1e-9);
      if (last !== Infinity) steepest = Math.max(steepest, last - height);
      last = height;
    }
    // A quarter of a degree along the lid is 0.08 mm: the swell never falls by more than that over it.
    expect(steepest).toBeLessThan(0.00008);
    expect(last).toBeLessThan(1e-6);
    // Skin further from the eye takes less of it, and the brow none.
    let before = Infinity;
    for (let far = LID; far <= BROW + 0.001; far += 0.0005) {
      const skin = from(ahead, SHAPE.radius + far);
      const rise = out(overCornea(skin, CENTRE, ahead, STRAIGHT, SHAPE)) - far;
      expect(rise).toBeLessThanOrEqual(before + 1e-12);
      before = rise;
    }
    expect(Math.abs(before)).toBeLessThan(1e-12);
  });
});
