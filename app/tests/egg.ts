// A head to try things on, for the tests of what is worn on one.
import type { Vec3 } from '../src/stage/headmap.ts';

// A head to try a band on: an egg, longer from front to back than from side to side and taller
// still, with its middle off the origin, and a block standing off each side of it for an ear.
export const CENTRE: Vec3 = [0.01, 1.2, -0.02];
export const HALF: Vec3 = [0.078, 0.11, 0.095];
const ROWS = 72;
const ROUND = 144;

export function egg(): { positions: number[]; index: number[]; uvs: number[] } {
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= ROWS; row += 1) {
    const up = (row / ROWS - 0.5) * Math.PI;
    for (let step = 0; step <= ROUND; step += 1) {
      const round = (step / ROUND) * 2 * Math.PI;
      positions.push(
        CENTRE[0] + HALF[0] * Math.sin(round) * Math.cos(up),
        CENTRE[1] + HALF[1] * Math.sin(up),
        CENTRE[2] + HALF[2] * Math.cos(round) * Math.cos(up)
      );
      uvs.push(step / ROUND, row / ROWS);
    }
  }
  for (let row = 0; row < ROWS; row += 1)
    for (let step = 0; step < ROUND; step += 1) {
      const a = row * (ROUND + 1) + step;
      index.push(a, a + 1, a + ROUND + 1, a + 1, a + ROUND + 2, a + ROUND + 1);
    }
  // An ear on each side: a slab that stands off the head below the level of its middle, and reaches back over the place behind it.
  for (const side of [1, -1]) {
    const first = positions.length / 3;
    for (const [x, y, z] of [
      [0.079, -0.055, -0.04],
      [0.105, -0.055, -0.04],
      [0.105, -0.03, -0.04],
      [0.079, -0.03, -0.04],
      [0.079, -0.055, 0.012],
      [0.105, -0.055, 0.012],
      [0.105, -0.03, 0.012],
      [0.079, -0.03, 0.012]
    ] as const) {
      positions.push(CENTRE[0] + side * x, CENTRE[1] + y, CENTRE[2] + z);
      uvs.push(0.99, 0.01);
    }
    for (const [a, b, c, d] of [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [0, 3, 7, 4]
    ] as const)
      index.push(first + a, first + b, first + c, first + a, first + c, first + d);
  }
  return { positions, index, uvs };
}

/** How far the egg's own skin is from its middle along a way. */
export const skinAlong = (way: Vec3): number => 1 / Math.hypot(way[0] / HALF[0], way[1] / HALF[1], way[2] / HALF[2]);
export const long = (one: Vec3): number => Math.hypot(...one);
export const unit = (one: Vec3): Vec3 => [one[0] / long(one), one[1] / long(one), one[2] / long(one)];
