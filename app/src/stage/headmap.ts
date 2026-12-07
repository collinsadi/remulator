// A head, as something worn on it has to know it: how far the skin is from the middle of the
// head in every direction above the neck. It is worked out once from the skin's own triangles,
// as they are at rest, and asked as often as a band is moved.
//
// The directions are sorted into cells of a couple of degrees, round the head and up it. Each
// triangle of the skin is looked at from the middle of the head through the cells it could lie
// in, and each cell keeps the nearest skin and the furthest it was seen through: over most of the
// head they are the same, and where an ear stands off the head the nearest is the head and the
// furthest the ear.

export type Vec3 = readonly [x: number, y: number, z: number];

export interface HeadMap {
  /** The middle of the head, from which every direction is told. */
  readonly centre: Vec3;
  /** How far the skin is from the middle along a direction, in the skin's own measure: the furthest of it, an ear included. */
  outer(direction: Vec3): number;
  /** The nearest skin the same way: the head itself, where an ear stands off it. */
  inner(direction: Vec3): number;
  /** Where on the skin's square of texture the furthest skin that way is. The middle of the square, for a skin that has none. */
  uvAt(direction: Vec3): [u: number, v: number];
}

/** Cells round the head, each so many degrees wide and tall. */
const ROUND = 180;
const TALL = 1.875;
const DEGREES = 180 / Math.PI;
const EDGE = 1e-7;

/** Round from the way the face looks toward the left ear, and up from the level, in degrees. */
const angles = (x: number, y: number, z: number): [round: number, up: number] => {
  const long = Math.hypot(x, y, z) || 1;
  return [Math.atan2(x, z) * DEGREES, Math.asin(Math.min(1, Math.max(-1, y / long))) * DEGREES];
};

/**
 * The map of a head. `positions` are the skin's points, three numbers each, and `index` its
 * triangles, three points each; `uvs` are the points' places on the skin's square of texture,
 * two numbers each. `centre` is the middle of the head, in the same measure as the points.
 * `between` is the part of the head that is mapped: from so many degrees below the level of its
 * middle to so many above. A way that is asked beyond that is told as the nearest that is mapped.
 */
export function headMap(
  positions: ArrayLike<number>,
  index: ArrayLike<number>,
  uvs: ArrayLike<number> | null,
  centre: Vec3,
  between: readonly [lowest: number, highest: number] = [-60, 90]
): HeadMap {
  const [LOWEST, HIGHEST] = between;
  const UP = Math.max(2, Math.ceil((HIGHEST - LOWEST) / TALL));
  const cells = ROUND * UP;
  const far = new Float32Array(cells).fill(-1);
  const near = new Float32Array(cells).fill(Infinity);
  // The triangle the furthest skin of each cell is on, and where on it.
  const on = new Int32Array(cells).fill(-1);
  const within = new Float32Array(2 * cells);
  const wide = 360 / ROUND;
  const tall = (HIGHEST - LOWEST) / UP;

  for (let triangle = 0; triangle + 2 < index.length; triangle += 3) {
    const [a, b, c] = [3 * index[triangle]!, 3 * index[triangle + 1]!, 3 * index[triangle + 2]!];
    const [ax, ay, az] = [positions[a]! - centre[0], positions[a + 1]! - centre[1], positions[a + 2]! - centre[2]];
    const [bx, by, bz] = [positions[b]! - centre[0], positions[b + 1]! - centre[1], positions[b + 2]! - centre[2]];
    const [cx, cy, cz] = [positions[c]! - centre[0], positions[c + 1]! - centre[1], positions[c + 2]! - centre[2]];
    const seen = [angles(ax, ay, az), angles(bx, by, bz), angles(cx, cy, cz)];
    const highest = Math.max(seen[0]![1], seen[1]![1], seen[2]![1]);
    const lowest = Math.min(seen[0]![1], seen[1]![1], seen[2]![1]);
    if (highest < LOWEST || lowest > HIGHEST) continue;
    // The cells it could lie in. Near the top every way round is near, and a triangle that
    // lies across the back of the head is on both sides of where round begins again.
    let [from, to] = [Math.min(seen[0]![0], seen[1]![0], seen[2]![0]), Math.max(seen[0]![0], seen[1]![0], seen[2]![0])];
    if (highest > 82 || lowest < -82) [from, to] = [-180, 180];
    else if (to - from > 180) {
      const turned = seen.map(([round]) => (round < 0 ? round + 360 : round));
      [from, to] = [Math.min(...turned), Math.max(...turned)];
    }
    const [left, right] = [Math.floor((from + 180) / wide) - 1, Math.floor((to + 180) / wide) + 1];
    const [low, high] = [
      Math.max(0, Math.floor((lowest - LOWEST) / tall) - 1),
      Math.min(UP - 1, Math.floor((highest - LOWEST) / tall) + 1)
    ];
    // The two edges from the first corner, for the test of whether a line from the middle passes through.
    const [ux, uy, uz, vx, vy, vz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az];
    for (let row = low; row <= high; row += 1) {
      const up = (LOWEST + (row + 0.5) * tall) / DEGREES;
      const [level, dy] = [Math.cos(up), Math.sin(up)];
      for (let step = left; step <= right; step += 1) {
        const column = ((step % ROUND) + ROUND) % ROUND;
        const round = (-180 + (column + 0.5) * wide) / DEGREES;
        const [dx, dz] = [Math.sin(round) * level, Math.cos(round) * level];
        const [px, py, pz] = [dy * vz - dz * vy, dz * vx - dx * vz, dx * vy - dy * vx];
        const facing = ux * px + uy * py + uz * pz;
        if (Math.abs(facing) < 1e-14) continue;
        const first = -(ax * px + ay * py + az * pz) / facing;
        if (first < -EDGE || first > 1 + EDGE) continue;
        const [qx, qy, qz] = [-(ay * uz - az * uy), -(az * ux - ax * uz), -(ax * uy - ay * ux)];
        const second = (dx * qx + dy * qy + dz * qz) / facing;
        if (second < -EDGE || first + second > 1 + EDGE) continue;
        const away = (vx * qx + vy * qy + vz * qz) / facing;
        if (!(away > 0)) continue;
        const cell = row * ROUND + column;
        if (away < near[cell]!) near[cell] = away;
        if (away > far[cell]!) {
          far[cell] = away;
          on[cell] = triangle;
          within[2 * cell] = first;
          within[2 * cell + 1] = second;
        }
      }
    }
  }

  // A cell nothing was seen through (below the neck's opening, or between two triangles to the
  // last place of a number) is as its neighbours are.
  for (let pass = 0; pass < UP + ROUND; pass += 1) {
    let empty = 0;
    for (let cell = 0; cell < cells; cell += 1) {
      if (far[cell]! >= 0) continue;
      const [row, column] = [Math.floor(cell / ROUND), cell % ROUND];
      let [sumFar, sumNear, count] = [0, 0, 0];
      for (const [rows, columns] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0]
      ] as const) {
        const other = row + rows;
        if (other < 0 || other >= UP) continue;
        const beside = other * ROUND + ((column + columns + ROUND) % ROUND);
        if (far[beside]! < 0) continue;
        sumFar += far[beside]!;
        sumNear += near[beside]!;
        count += 1;
      }
      if (count === 0) {
        empty += 1;
        continue;
      }
      far[cell] = sumFar / count;
      near[cell] = sumNear / count;
    }
    if (empty === 0) break;
  }

  /** The cells about a direction and the share of each: four, between whose middles it lies. */
  const about = (direction: Vec3): [cell: number, share: number][] => {
    const [round, up] = angles(direction[0], direction[1], direction[2]);
    const across = (round + 180) / wide - 0.5;
    const along = Math.min(UP - 1, Math.max(0, (up - LOWEST) / tall - 0.5));
    const [column, row] = [Math.floor(across), Math.min(UP - 2, Math.floor(along))];
    const [right, above] = [across - column, along - row];
    const at = (rows: number, columns: number): number => (row + rows) * ROUND + ((((column + columns) % ROUND) + ROUND) % ROUND);
    return [
      [at(0, 0), (1 - right) * (1 - above)],
      [at(0, 1), right * (1 - above)],
      [at(1, 0), (1 - right) * above],
      [at(1, 1), right * above]
    ];
  };
  const read = (values: Float32Array, direction: Vec3): number => {
    let [sum, shares] = [0, 0];
    for (const [cell, share] of about(direction)) {
      const value = values[cell]!;
      if (!(value >= 0) || value === Infinity) continue;
      sum += value * share;
      shares += share;
    }
    return shares > 0 ? sum / shares : 0;
  };

  return {
    centre,
    outer: (direction) => read(far, direction),
    inner: (direction) => read(near, direction),
    uvAt(direction) {
      if (!uvs) return [0.5, 0.5];
      const [cell] = about(direction).reduce((most, one) => (one[1] > most[1] ? one : most));
      const triangle = on[cell]!;
      if (triangle < 0) return [0.5, 0.5];
      const [first, second] = [within[2 * cell]!, within[2 * cell + 1]!];
      const [a, b, c] = [2 * index[triangle]!, 2 * index[triangle + 1]!, 2 * index[triangle + 2]!];
      const rest = 1 - first - second;
      return [uvs[a]! * rest + uvs[b]! * first + uvs[c]! * second, uvs[a + 1]! * rest + uvs[b + 1]! * first + uvs[c + 1]! * second];
    }
  };
}
