import { describe, expect, it } from 'vitest';
import { hang, hangAll, locksOf, numbers, rootsOn } from '../src/stage/hanging';
import type { Among, Fall, Lock, Skin } from '../src/stage/hanging';
import { headMap } from '../src/stage/headmap';

/** A head that is a ball, nine centimetres from its middle to its skin, with its skin's square laid round it. */
const RADIUS = 0.09;
function ball(): Skin {
  const [round, up] = [48, 32];
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= up; row += 1)
    for (let column = 0; column <= round; column += 1) {
      const [high, about] = [(row / up - 0.5) * Math.PI, (column / round) * 2 * Math.PI];
      positions.push(RADIUS * Math.sin(about) * Math.cos(high), RADIUS * Math.sin(high), RADIUS * Math.cos(about) * Math.cos(high));
      uvs.push(column / round, row / up);
    }
  const at = (row: number, column: number): number => row * (round + 1) + column;
  for (let row = 0; row < up; row += 1)
    for (let column = 0; column < round; column += 1)
      index.push(
        at(row, column),
        at(row, column + 1),
        at(row + 1, column),
        at(row, column + 1),
        at(row + 1, column + 1),
        at(row + 1, column)
      );
  return { positions, index, uvs };
}
const skin = ball();
const head = headMap(skin.positions, skin.index, skin.uvs, [0, 0, 0], [-60, 90]);
/** Hair grows over the top and the back of the ball: above its middle, and not on its face. */
const grows = (u: number, v: number): number => {
  const [high, about] = [(v - 0.5) * Math.PI, u * 2 * Math.PI];
  const [y, z] = [Math.sin(high), Math.cos(about) * Math.cos(high)];
  return y > 0.1 && !(z > 0.55 && y < 0.6) ? 1 : 0;
};
const FALL: Fall = { steps: 24, stiff: 0.6, thick: 0.004, deep: 0.01, stands: 0.2, parted: [-0.02, 0.05], combed: 0.09, wanders: 0 };
const upright: Among = { head, down: [0, -1, 0], solids: [], over: null, held: null };
const pointsOf = (lock: Lock, among: Among, fall = FALL): { points: Float32Array; ways: Float32Array } => {
  const points = new Float32Array(4 * (fall.steps + 1));
  const ways = new Float32Array(4 * (fall.steps + 1));
  hang(lock, among, fall, points, ways, 0);
  return { points, ways };
};
const far = (points: Float32Array, place: number): number => Math.hypot(points[4 * place]!, points[4 * place + 1]!, points[4 * place + 2]!);

describe('numbers from a seed', () => {
  it('are the same for the same seed, differ for another, and lie from 0 to 1', () => {
    const [one, same, other] = [numbers(5), numbers(5), numbers(6)];
    const first = Array.from({ length: 50 }, () => one());
    expect(Array.from({ length: 50 }, () => same())).toEqual(first);
    expect(Array.from({ length: 50 }, () => other())).not.toEqual(first);
    for (const value of first) expect(value >= 0 && value < 1).toBe(true);
  });
});

describe('where hair is rooted', () => {
  const roots = rootsOn(skin, grows, [0, 0, 0], 0.02, 3);

  it('is on the skin, where hair grows, facing off the head', () => {
    expect(roots.length).toBeGreaterThan(40);
    for (const root of roots) {
      expect(Math.hypot(...root.at)).toBeGreaterThan(RADIUS * 0.985);
      expect(Math.hypot(...root.at)).toBeLessThan(RADIUS * 1.001);
      expect(grows(...root.uv)).toBe(1);
      expect(Math.hypot(...root.out)).toBeCloseTo(1, 5);
      expect((root.out[0] * root.at[0] + root.out[1] * root.at[1] + root.out[2] * root.at[2]) / RADIUS).toBeGreaterThan(0.98);
    }
  });

  it('is no nearer than asked, and as close as will fit', () => {
    let nearest = Infinity;
    for (const [place, one] of roots.entries())
      for (const other of roots.slice(place + 1))
        nearest = Math.min(nearest, Math.hypot(one.at[0] - other.at[0], one.at[1] - other.at[1], one.at[2] - other.at[2]));
    expect(nearest).toBeGreaterThanOrEqual(0.02);
    // Every root has another within twice the distance: none stands alone in a clearing.
    for (const one of roots) {
      const neighbour = Math.min(
        ...roots
          .filter((other) => other !== one)
          .map((other) => Math.hypot(one.at[0] - other.at[0], one.at[1] - other.at[1], one.at[2] - other.at[2]))
      );
      expect(neighbour).toBeLessThan(0.04);
    }
  });

  it('is the same for the same seed, and not for another', () => {
    expect(rootsOn(skin, grows, [0, 0, 0], 0.02, 3)).toEqual(roots);
    expect(rootsOn(skin, grows, [0, 0, 0], 0.02, 4)).not.toEqual(roots);
  });

  it('is scattered, so many, where no distance is asked', () => {
    const scattered = rootsOn(skin, grows, [0, 0, 0], 0, 3, 500);
    expect(scattered).toHaveLength(500);
    for (const root of scattered) expect(grows(...root.uv)).toBe(1);
  });

  it('is nowhere on a skin with no hair', () => {
    expect(rootsOn(skin, () => 0, [0, 0, 0], 0.02)).toEqual([]);
  });
});

describe('locks for some roots', () => {
  const roots = rootsOn(skin, grows, [0, 0, 0], 0.02, 3);
  const locks = locksOf(roots, 0.3);

  it('are as long as asked, or a little shorter, and know how high they are rooted', () => {
    for (const lock of locks) {
      expect(lock.long).toBeLessThanOrEqual(0.3);
      expect(lock.long).toBeGreaterThan(0.3 * 0.87);
      expect(lock.layer >= 0 && lock.layer <= 1).toBe(true);
    }
    const [highest, lowest] = [
      locks.reduce((a, b) => (a.root.at[1] > b.root.at[1] ? a : b)),
      locks.reduce((a, b) => (a.root.at[1] < b.root.at[1] ? a : b))
    ];
    expect(highest.layer).toBe(1);
    expect(lowest.layer).toBe(0);
  });
});

describe('a lock that hangs', () => {
  const roots = rootsOn(skin, grows, [0, 0, 0], 0.02, 3);
  const locks = locksOf(roots, 0.3);

  it('begins at its root, is as long as it is, and ends below where it began', () => {
    for (const lock of locks) {
      const { points } = pointsOf(lock, upright);
      expect(Math.hypot(points[0]! - lock.root.at[0], points[1]! - lock.root.at[1], points[2]! - lock.root.at[2])).toBeCloseTo(
        FALL.thick,
        5
      );
      let long = 0;
      for (let place = 1; place <= FALL.steps; place += 1) {
        const step = Math.hypot(
          points[4 * place]! - points[4 * place - 4]!,
          points[4 * place + 1]! - points[4 * place - 3]!,
          points[4 * place + 2]! - points[4 * place - 2]!
        );
        expect(step).toBeGreaterThan((0.8 * lock.long) / FALL.steps);
        expect(step).toBeLessThan((1.2 * lock.long) / FALL.steps);
        long += step;
      }
      expect(long).toBeGreaterThan(0.95 * lock.long);
      expect(long).toBeLessThan(1.05 * lock.long);
      expect(points[4 * FALL.steps + 1]!).toBeLessThan(lock.root.at[1] - 0.1);
      expect(points[4 * FALL.steps + 3]!).toBe(1);
    }
  });

  it('is nowhere inside the head', () => {
    for (const lock of locks) {
      const { points } = pointsOf(lock, upright);
      for (let place = 1; place <= FALL.steps; place += 1) expect(far(points, place)).toBeGreaterThan(RADIUS + FALL.thick - 0.0015);
    }
  });

  it('lies further out the higher it is rooted', () => {
    const [top, low] = [locks.reduce((a, b) => (a.layer > b.layer ? a : b)), locks.reduce((a, b) => (a.layer < b.layer ? a : b))];
    // Where each passes the level of the head's middle, the lock from the top is the further from the head's upright.
    const passing = (lock: Lock): number => {
      const { points } = pointsOf(lock, upright);
      for (let place = 1; place <= FALL.steps; place += 1)
        if (points[4 * place + 1]! < 0) return Math.hypot(points[4 * place]!, points[4 * place + 2]!);
      return NaN;
    };
    expect(passing(top)).toBeGreaterThan(passing(low) + 0.5 * FALL.deep);
  });

  it('keeps its way longer the stiffer it is', () => {
    const lock = locks.reduce((a, b) => (Math.abs(a.root.at[0]) > Math.abs(b.root.at[0]) ? a : b));
    const end = (stiff: number): number => pointsOf(lock, upright, { ...FALL, stiff, stands: 1 }).points[4 * FALL.steps + 1]!;
    expect(end(0.97)).toBeGreaterThan(end(0.3) + 0.03);
  });

  it('goes aside and back from the face when it is rooted over the front of the head', () => {
    const front = locks.filter((lock) => lock.root.at[2] > 0.05);
    expect(front.length).toBeGreaterThan(3);
    for (const lock of front) {
      const { points } = pointsOf(lock, upright);
      // No point of it hangs before the face: in front of the head and below its brow.
      for (let place = 1; place <= FALL.steps; place += 1) {
        const before = points[4 * place + 2]! > 0.06 && points[4 * place + 1]! < 0.03 && Math.abs(points[4 * place]!) < 0.05;
        expect(before).toBe(false);
      }
    }
  });

  it('faces off what it lies on, square to the way it goes', () => {
    for (const lock of locks.slice(0, 20)) {
      const { points, ways } = pointsOf(lock, upright);
      for (let place = 0; place <= FALL.steps; place += 1) {
        const way = [ways[4 * place]!, ways[4 * place + 1]!, ways[4 * place + 2]!];
        expect(Math.hypot(...way)).toBeCloseTo(1, 4);
        const [from, to] = [Math.max(0, place - 1), Math.min(FALL.steps, Math.max(1, place))];
        const goes = [0, 1, 2].map((axis) => points[4 * to + axis]! - points[4 * from + axis]!);
        const long = Math.hypot(...goes);
        if (place > 0) expect(Math.abs(way[0]! * goes[0]! + way[1]! * goes[1]! + way[2]! * goes[2]!) / long).toBeLessThan(1e-3);
      }
      // Where it lies on the head, off it is away from the head's middle.
      const place = 2;
      const out = [points[4 * place]!, points[4 * place + 1]!, points[4 * place + 2]!];
      if (Math.hypot(...out) < RADIUS + FALL.thick + FALL.deep + 0.002)
        expect(ways[4 * place]! * out[0]! + ways[4 * place + 1]! * out[1]! + ways[4 * place + 2]! * out[2]!).toBeGreaterThan(0);
    }
  });

  it('lies on the shoulders and does not pass through them', () => {
    const shoulders = { from: [-0.18, -0.2, -0.01], to: [0.18, -0.2, -0.01], radius: 0.06 } as const;
    const among: Among = { ...upright, solids: [shoulders] };
    let rested = 0;
    for (const lock of locks) {
      const { points } = pointsOf(lock, among);
      for (let place = 1; place <= FALL.steps; place += 1) {
        const [x, y, z] = [points[4 * place]!, points[4 * place + 1]!, points[4 * place + 2]!];
        const along = Math.min(0.18, Math.max(-0.18, x));
        const from = Math.hypot(x - along, y + 0.2, z + 0.01);
        expect(from).toBeGreaterThan(0.06 + FALL.thick - 0.0015);
        if (from < 0.06 + FALL.thick + FALL.deep + 0.002) rested += 1;
      }
    }
    expect(rested).toBeGreaterThan(20);
  });

  it('lies on what the sleeper lies on, and comes out from under the head', () => {
    // On the back: things fall toward the back of the head, and a pillow is three centimetres in from the back of the skull.
    const pillow = -RADIUS + 0.03;
    const among: Among = { head, down: [0, 0, -1], solids: [], over: (_x, _y, z) => z - pillow, held: null };
    let out = 0;
    for (const lock of locks) {
      const { points } = pointsOf(lock, among);
      for (let place = 1; place <= FALL.steps; place += 1) expect(points[4 * place + 2]!).toBeGreaterThan(pillow + FALL.thick - 0.0015);
      const [x, y] = [points[4 * FALL.steps]!, points[4 * FALL.steps + 1]!];
      if (Math.hypot(x, y) > RADIUS) out += 1;
    }
    // Most of the hair ends on the pillow, beyond the head's outline as seen from above.
    expect(out).toBeGreaterThan(0.7 * locks.length);
  });

  it('is held to the head under what is worn round it', () => {
    const held = { centre: [0, 0, 0], normal: [0, 1, 0], height: 0.02, half: 0.012, within: 0.003 } as const;
    const among: Among = { ...upright, held };
    let under = 0;
    for (const lock of locks) {
      const { points } = pointsOf(lock, among);
      for (let place = 1; place <= FALL.steps; place += 1) {
        const y = points[4 * place + 1]!;
        if (Math.abs(y - held.height) < held.half && far(points, place) < RADIUS + 0.03) {
          expect(far(points, place)).toBeLessThan(RADIUS + held.within + 0.0015);
          under += 1;
        }
      }
    }
    expect(under).toBeGreaterThan(20);
  });

  it('is the same every time, and all the locks are hung as each is', () => {
    const all = hangAll(locks, upright, FALL);
    const again = hangAll(locks, upright, FALL, all);
    expect(again.points).toBe(all.points);
    const each = 4 * (FALL.steps + 1);
    expect(all.points).toHaveLength(each * locks.length);
    const { points, ways } = pointsOf(locks[5]!, upright);
    expect(Array.from(all.points.slice(5 * each, 6 * each))).toEqual(Array.from(points));
    expect(Array.from(all.ways.slice(5 * each, 6 * each))).toEqual(Array.from(ways));
    for (const value of all.points) expect(Number.isFinite(value)).toBe(true);
  });
});
