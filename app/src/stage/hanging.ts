// Hair worn long hangs. It is worked out as locks: each is rooted somewhere on the scalp, sets
// out along it the way it is combed, and from there goes the way things fall, a step at a time,
// except where something is in its way: the head, the shoulders, what the sleeper lies on. It
// slides along whatever that is. Where a band is worn the hair is held to the head under it.
//
// Nothing here remembers anything: the same head, held the same way, has the same hair. A lock
// is its middle line, as points, and at each point the way that faces off what it lies on, so
// that whatever is drawn round the line knows which way is out.
//
// No three.js and no page: numbers in, numbers out.
import type { HeadMap, Vec3 } from './headmap';

/** A place hair is rooted. */
export interface Root {
  /** Where on the skin, in the skin's own measure, and the way the skin faces there. */
  at: Vec3;
  out: Vec3;
  /** Where that is on the skin's square of texture. */
  uv: readonly [u: number, v: number];
}

/** A lock of hair before it is hung. */
export interface Lock {
  root: Root;
  /** How long it is, in metres. */
  long: number;
  /** How high on the head it is rooted, from the lowest hair (0) to the highest (1): a lock rooted higher lies over those rooted lower. */
  layer: number;
  /** A number of its own, from 0 to 1. */
  seed: number;
}

/** A piece of the body, as a rod with round ends: hair lies on it and does not pass through. */
export interface Solid {
  from: Vec3;
  to: Vec3;
  radius: number;
}

/**
 * What is worn round the head and holds the hair under it: hair no further than `half` from the
 * flat through the head whose way up is `normal`, at `height` along that from `centre`, is kept
 * no further than `within` off the skin.
 */
export interface Held {
  centre: Vec3;
  normal: Vec3;
  height: number;
  half: number;
  within: number;
}

/** What a lock hangs among. All of it in one measure: the head's skin at rest. */
export interface Among {
  head: HeadMap;
  /** The way things fall, as a direction of length one. */
  down: Vec3;
  solids: readonly Solid[];
  /** How far a point is above what the sleeper lies on, counted against the way things fall. Nothing, for one who lies on nothing. */
  over: ((x: number, y: number, z: number) => number) | null;
  held: Held | null;
}

/** How hair falls. Lengths are in metres. */
export interface Fall {
  /** How many points a lock has after its root. */
  steps: number;
  /** How much of the way it is going a lock keeps over a centimetre of its length, with nothing in its way: from none of it (0) to all (1). */
  stiff: number;
  /** How far the middle of a lock is kept off what it lies on: half its thickness. */
  thick: number;
  /** How much further out a lock rooted at the top of the head lies than one rooted at the bottom: the depth of the hair where it is fullest. */
  deep: number;
  /** How far a lock stands off the scalp where it sets out: from along it (0) to straight out of it (1). */
  stands: number;
  /**
   * Hair over the front of the head is combed aside and back, away from the face: none of it for a
   * root so far behind the head's middle, all of it for one so far in front. The rest falls as it will.
   */
  parted: readonly [from: number, to: number];
  /** How far along itself combed hair keeps to the way it is combed, lying on the scalp, before it falls as it will. */
  combed: number;
  /** How far a lock wanders from the way it would go, at each step: none (0), or a share of the step. No lock is a ruled line. */
  wanders: number;
}

/** How far past the edge of what holds it hair comes back to lying as it would, in metres. */
const SPRINGS_BACK = 0.012;
/** Hair no further off the skin than this is under what is worn there, and is held by it. Metres. */
const HOLDS = 0.03;
/** Hair that grows less thickly than this, as the head's picture says it, is not rooted: the picture is 1 where it is full. */
const GROWS = 0.5;
/**
 * A lock lies over the locks rooted below it: how far below its own root it has come, in the
 * head's own up and down, when it lies as deep among them as it ever will. Metres.
 */
const COMES_OUT = 0.07;
/** Over how much more of its length combed hair gives way to falling, in metres. */
const LETS_GO = 0.02;

const smooth = (from: number, to: number, value: number): number => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/** Numbers from 0 to 1 that are the same every time for the same seed. */
export function numbers(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A skin: its points, three numbers each; its triangles, three points each; and its points' places on its square of texture. */
export interface Skin {
  positions: ArrayLike<number>;
  index: ArrayLike<number>;
  uvs: ArrayLike<number>;
}

/**
 * Places for hair to be rooted on a skin, where `grows` says hair grows (from 0 to 1 at a place
 * on the skin's square). With `apart` they are no nearer one another than that, and as many as
 * will fit; with `apart` of nothing they are scattered, `most` of them. `middle` is the middle
 * of the head: the skin faces away from it. The same seed gives the same places.
 */
export function rootsOn(skin: Skin, grows: (u: number, v: number) => number, middle: Vec3, apart: number, seed = 1, most = 20000): Root[] {
  const { positions, index, uvs } = skin;
  const grown: number[] = [];
  const upTo: number[] = [];
  let total = 0;
  for (let triangle = 0; triangle + 2 < index.length; triangle += 3) {
    const [a, b, c] = [index[triangle]!, index[triangle + 1]!, index[triangle + 2]!];
    const much = (grows(uvs[2 * a]!, uvs[2 * a + 1]!) + grows(uvs[2 * b]!, uvs[2 * b + 1]!) + grows(uvs[2 * c]!, uvs[2 * c + 1]!)) / 3;
    if (much < 0.2) continue;
    const [ux, uy, uz] = [
      positions[3 * b]! - positions[3 * a]!,
      positions[3 * b + 1]! - positions[3 * a + 1]!,
      positions[3 * b + 2]! - positions[3 * a + 2]!
    ];
    const [vx, vy, vz] = [
      positions[3 * c]! - positions[3 * a]!,
      positions[3 * c + 1]! - positions[3 * a + 1]!,
      positions[3 * c + 2]! - positions[3 * a + 2]!
    ];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!(area > 0)) continue;
    total += area;
    grown.push(triangle);
    upTo.push(total);
  }
  if (!grown.length) return [];

  const next = numbers(seed);
  const spaced = apart > 0;
  // Tried until no more will fit: many times as often as places of that size go into the skin hair grows on.
  const tries = spaced ? Math.min(120000, Math.ceil((40 * total) / (apart * apart))) : most * 4;
  const cells = new Map<string, number[]>();
  const cellOf = (value: number): number => Math.floor(value / (apart || 1));
  const roots: Root[] = [];
  for (let tried = 0; tried < tries && roots.length < most; tried += 1) {
    const pick = next() * total;
    let [low, high] = [0, upTo.length - 1];
    while (low < high) {
      const mid = (low + high) >> 1;
      if (upTo[mid]! < pick) low = mid + 1;
      else high = mid;
    }
    const triangle = grown[low]!;
    const [a, b, c] = [index[triangle]!, index[triangle + 1]!, index[triangle + 2]!];
    let [second, third] = [next(), next()];
    if (second + third > 1) [second, third] = [1 - second, 1 - third];
    const first = 1 - second - third;
    const mixed = (from: ArrayLike<number>, wide: number, part: number): number =>
      first * from[wide * a + part]! + second * from[wide * b + part]! + third * from[wide * c + part]!;
    const [u, v] = [mixed(uvs, 2, 0), mixed(uvs, 2, 1)];
    if (grows(u, v) < GROWS) continue;
    const [x, y, z] = [mixed(positions, 3, 0), mixed(positions, 3, 1), mixed(positions, 3, 2)];
    if (spaced) {
      const [cx, cy, cz] = [cellOf(x), cellOf(y), cellOf(z)];
      let near = false;
      for (let dx = -1; dx <= 1 && !near; dx += 1)
        for (let dy = -1; dy <= 1 && !near; dy += 1)
          for (let dz = -1; dz <= 1 && !near; dz += 1)
            for (const other of cells.get(`${cx + dx} ${cy + dy} ${cz + dz}`) ?? []) {
              const at = roots[other]!.at;
              if (Math.hypot(at[0] - x, at[1] - y, at[2] - z) < apart) {
                near = true;
                break;
              }
            }
      if (near) continue;
      const cell = `${cx} ${cy} ${cz}`;
      const there = cells.get(cell);
      if (there) there.push(roots.length);
      else cells.set(cell, [roots.length]);
    }
    const [ux, uy, uz] = [
      positions[3 * b]! - positions[3 * a]!,
      positions[3 * b + 1]! - positions[3 * a + 1]!,
      positions[3 * b + 2]! - positions[3 * a + 2]!
    ];
    const [vx, vy, vz] = [
      positions[3 * c]! - positions[3 * a]!,
      positions[3 * c + 1]! - positions[3 * a + 1]!,
      positions[3 * c + 2]! - positions[3 * a + 2]!
    ];
    let [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const long = Math.hypot(nx, ny, nz) || 1;
    const away = Math.sign(nx * (x - middle[0]) + ny * (y - middle[1]) + nz * (z - middle[2])) || 1;
    [nx, ny, nz] = [(away * nx) / long, (away * ny) / long, (away * nz) / long];
    roots.push({ at: [x, y, z], out: [nx, ny, nz], uv: [u, v] });
  }
  return roots;
}

/**
 * Locks for some roots: each as long as `long`, give or take `uneven` of it, and each told how
 * high on the head it is rooted among the others.
 */
export function locksOf(roots: readonly Root[], long: number, uneven = 0.12, seed = 7): Lock[] {
  const next = numbers(seed);
  let [lowest, highest] = [Infinity, -Infinity];
  for (const root of roots) {
    lowest = Math.min(lowest, root.at[1]);
    highest = Math.max(highest, root.at[1]);
  }
  const tall = highest - lowest || 1;
  return roots.map((root) => {
    const own = next();
    return { root, long: long * (1 - uneven * next()), layer: (root.at[1] - lowest) / tall, seed: own };
  });
}

/**
 * Hangs a lock. Its points are written into `points` and the way that faces off what each lies
 * on into `ways`, four numbers each (the fourth is how far along the lock the point is, from 0
 * to 1, and nothing), beginning at the number `at`: the root first, then `fall.steps` more.
 */
export function hang(lock: Lock, among: Among, fall: Fall, points: Float32Array, ways: Float32Array, at: number): void {
  const { head, down, solids, over, held } = among;
  const [mx, my, mz] = head.centre;
  const [gx, gy, gz] = down;
  const { root } = lock;
  const step = lock.long / fall.steps;
  const keep = Math.pow(Math.min(0.9999, Math.max(0, fall.stiff)), step / 0.01);

  // Where a point is put, and the way it was last pushed off something: none, until it is.
  let [px, py, pz] = [0, 0, 0];
  let [ox, oy, oz] = [0, 0, 0];
  let pushed: boolean;
  /**
   * Moves the point off whatever it is in, to `off` from it: the head, the body's pieces, and last
   * what the sleeper lies on. Combed hair lies on the scalp: `onto` is how much of the way to it a
   * point that stands off the head is brought, from none (0) to all (1).
   */
  const clear = (off: number, onto: number): void => {
    const [hx, hy, hz] = [px - mx, py - my, pz - mz];
    const far = Math.hypot(hx, hy, hz);
    if (far > 1e-6 && far < 0.4) {
      const way: Vec3 = [hx / far, hy / far, hz / far];
      const skin = head.outer(way);
      const out = far - skin;
      let [least, most] = [off, Infinity];
      if (held) {
        const from = Math.abs(
          (px - held.centre[0]) * held.normal[0] +
            (py - held.centre[1]) * held.normal[1] +
            (pz - held.centre[2]) * held.normal[2] -
            held.height
        );
        if (from < held.half + SPRINGS_BACK) {
          const free = smooth(held.half, held.half + SPRINGS_BACK, from);
          least = held.within + (off - held.within) * free;
          // Hair that lies on the head there is under what holds it, and is drawn in to it: wholly
          // under its middle, and less toward its edges. Hair out in the air beside the head is not.
          if (out < HOLDS) most = Math.max(least, held.within + (out - held.within) * free);
        }
      }
      let to = out < least ? least : out > most ? most : out;
      if (onto > 0 && to > least) to += (least - to) * onto;
      if (to !== out) {
        [px, py, pz] = [mx + way[0] * (skin + to), my + way[1] * (skin + to), mz + way[2] * (skin + to)];
        [ox, oy, oz] = way;
        pushed = true;
      }
    }
    for (const solid of solids) {
      const [ax, ay, az] = solid.from;
      const [bx, by, bz] = [solid.to[0] - ax, solid.to[1] - ay, solid.to[2] - az];
      const along = bx * bx + by * by + bz * bz;
      const share = along > 0 ? Math.min(1, Math.max(0, ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / along)) : 0;
      const [nx, ny, nz] = [px - ax - bx * share, py - ay - by * share, pz - az - bz * share];
      const from = Math.hypot(nx, ny, nz);
      const least = solid.radius + off;
      if (from < least && from > 1e-6) {
        [px, py, pz] = [px + (nx / from) * (least - from), py + (ny / from) * (least - from), pz + (nz / from) * (least - from)];
        [ox, oy, oz] = [nx / from, ny / from, nz / from];
        pushed = true;
      }
    }
    if (over) {
      const above = over(px, py, pz);
      if (above < off) {
        [px, py, pz] = [px - gx * (off - above), py - gy * (off - above), pz - gz * (off - above)];
        [ox, oy, oz] = [-gx, -gy, -gz];
        pushed = true;
      }
    }
  };

  // The way it sets out: along the scalp, the way the head's own hair falls when it is held up,
  // and aside and back from the face where it is rooted over the front of the head; and a little off the scalp.
  const [nx, ny, nz] = root.out;
  const front = smooth(fall.parted[0], fall.parted[1], root.at[2] - mz);
  const side = root.at[0] >= mx ? 1 : -1;
  let [cx, cy, cz] = [front * 0.9 * side, -(1 - front) - 0.2 * front, -0.45 * front];
  const into = cx * nx + cy * ny + cz * nz;
  [cx, cy, cz] = [cx - into * nx, cy - into * ny, cz - into * nz];
  const along = Math.hypot(cx, cy, cz);
  // On the very top of the head the way down is no way along the scalp: such a lock sets out backward.
  if (along < 1e-3) {
    const back = -nz;
    [cx, cy, cz] = [-back * nx, -back * ny, -1 - back * nz];
  }
  const combed = Math.hypot(cx, cy, cz) || 1;
  let [dx, dy, dz] = [
    (cx / combed) * (1 - fall.stands) + nx * fall.stands,
    (cy / combed) * (1 - fall.stands) + ny * fall.stands,
    (cz / combed) * (1 - fall.stands) + nz * fall.stands
  ];
  let long = Math.hypot(dx, dy, dz) || 1;
  [dx, dy, dz] = [dx / long, dy / long, dz / long];

  [px, py, pz] = [root.at[0] + nx * fall.thick, root.at[1] + ny * fall.thick, root.at[2] + nz * fall.thick];
  // The way off the scalp, made square to the way the lock goes.
  let [ux, uy, uz] = [nx, ny, nz];
  const square = (): void => {
    const lean = ux * dx + uy * dy + uz * dz;
    let [sx, sy, sz] = [ux - lean * dx, uy - lean * dy, uz - lean * dz];
    let size = Math.hypot(sx, sy, sz);
    if (size < 1e-4) {
      // The lock goes straight off what it lay on: any way square to it will do, and the nearest to level is taken.
      [sx, sy, sz] = Math.abs(dy) < 0.9 ? [-dx * dy, 1 - dy * dy, -dz * dy] : [1 - dx * dx, -dy * dx, -dz * dx];
      size = Math.hypot(sx, sy, sz) || 1;
    }
    [ux, uy, uz] = [sx / size, sy / size, sz / size];
  };
  square();
  const write = (place: number): void => {
    const to = at + 4 * place;
    points[to] = px;
    points[to + 1] = py;
    points[to + 2] = pz;
    points[to + 3] = place / fall.steps;
    ways[to] = ux;
    ways[to + 1] = uy;
    ways[to + 2] = uz;
    ways[to + 3] = 0;
  };
  write(0);

  let run = 0;
  for (let place = 1; place <= fall.steps; place += 1) {
    run += step;
    // Further off what it lies on the more locks lie under it: none at its own root, and more the
    // further below its root it has come, if it is rooted high enough to have any under it.
    const off = fall.thick + fall.deep * Math.min(1, 1.5 * lock.layer) * smooth(0, COMES_OUT, root.at[1] - py);
    // Combed hair goes the way it is combed, whatever way things fall, for as far as it is combed.
    const led = front * smooth(fall.combed + LETS_GO, fall.combed, run);
    const kept = keep + (1 - keep) * led;
    [dx, dy, dz] = [dx * kept + gx * (1 - kept), dy * kept + gy * (1 - kept), dz * kept + gz * (1 - kept)];
    if (fall.wanders > 0) {
      const [turn, by] = [lock.seed * 61 + run * 23, fall.wanders];
      [dx, dy, dz] = [dx + by * Math.sin(turn), dy + by * Math.sin(1.7 * turn + 1.3), dz + by * Math.sin(2.3 * turn + 2.1)];
    }
    long = Math.hypot(dx, dy, dz) || 1;
    const [fx, fy, fz] = [px, py, pz];
    [px, py, pz] = [fx + (dx / long) * step, fy + (dy / long) * step, fz + (dz / long) * step];
    pushed = false;
    clear(off, led);
    // It is as long as it is: a step that was pushed aside is brought back to its length, and cleared once more.
    let [ex, ey, ez] = [px - fx, py - fy, pz - fz];
    let went = Math.hypot(ex, ey, ez);
    if (pushed && went > 1e-9) {
      [px, py, pz] = [fx + (ex / went) * step, fy + (ey / went) * step, fz + (ez / went) * step];
      clear(off, led);
      [ex, ey, ez] = [px - fx, py - fy, pz - fz];
      went = Math.hypot(ex, ey, ez);
    }
    if (went > 1e-9) [dx, dy, dz] = [ex / went, ey / went, ez / went];
    else [dx, dy, dz] = [dx / long, dy / long, dz / long];
    if (pushed) [ux, uy, uz] = [ox, oy, oz];
    square();
    write(place);
  }
}

/** Hangs every lock: the points of all of them, one lock after another, and the ways off what they lie on. */
export function hangAll(
  locks: readonly Lock[],
  among: Among,
  fall: Fall,
  into?: { points: Float32Array; ways: Float32Array }
): { points: Float32Array; ways: Float32Array } {
  const each = 4 * (fall.steps + 1);
  const points = into?.points.length === each * locks.length ? into.points : new Float32Array(each * locks.length);
  const ways = into?.ways.length === each * locks.length ? into.ways : new Float32Array(each * locks.length);
  locks.forEach((lock, place) => hang(lock, among, fall, points, ways, each * place));
  return { points, ways };
}
