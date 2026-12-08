// A band on a head: a soft strip that lies round the head where the band's electrodes are, over
// whatever hair is there, with a tab behind each ear that it listens behind. It is worked out
// here as plain numbers, from a map of the head and from where the engine says the electrodes
// lie: what draws it is elsewhere.
//
// The engine knows a head as a ball, and a place on it as a direction from its middle. A head's
// file says where each of the standard sites is on the head itself. Between the two there is one
// way from a direction to a point of the skin: toward where the sites about that direction are,
// and out to the skin. An electrode the engine has at a site is drawn at that site.
import type { HeadMap, Vec3 } from './headmap';

/** A surface: its points, three numbers each; its triangles, three points each; and each point's place along and across. */
export interface Shape {
  positions: Float32Array;
  index: Uint32Array;
  uvs: Float32Array;
}

/** A place on the band's outer face: where it is, which way is out from the head there, and which way the band runs. */
export interface Seat {
  at: Vec3;
  out: Vec3;
  along: Vec3;
}

export interface WornBand {
  /** The strip round the head. */
  strip: Shape;
  /** A tab for each electrode that lies below the strip: behind an ear. */
  tabs: Shape[];
  /** Where each electrode is, on the outside of the band over it, by the place it listens at. */
  electrodes: (Seat & { place: string })[];
  /** Where the box of the band's workings sits: on the middle of the strip, over the middle of the forehead. */
  box: Seat;
  /** The least distance between the inside of the band and the skin under it, in metres. Never less than nothing. */
  clearance: number;
  /**
   * Where the strip lies, for whatever is under it: the strip is flat, and a point of the head
   * is under it that is no further than `half` from the flat through the head whose way up is
   * `normal`, at `height` along that from the middle of the head. `keeps` is how much of its depth
   * the hair under it keeps.
   */
  under: { normal: Vec3; height: number; half: number; keeps: number };
}

/** The band's measures, in metres but where said. */
export const BAND = {
  /** How wide the strip is at the middle of the forehead, and at the back of the head. */
  wide: [0.026, 0.026] as const,
  /** How far above the line of its electrodes the middle of the strip is: they are in its lower part, and its lower edge is clear of the brows. */
  above: 0.0075,
  thick: 0.0032,
  /** How far off the skin, or the hair, its inside lies. */
  lift: 0.0007,
  /** How much of its depth hair keeps under a band, and the most hair a band lies on: deeper hair than that is pressed down to it. */
  pressed: 0.6,
  most: 0.008,
  /** How many places round the head it is worked out at, and how many across its width. */
  round: 120,
  across: 7,
  /**
   * A tab: how wide and how thick, how many places along and across, how far it goes on past its
   * electrode, as a share of its length, and how many degrees further round toward the back of
   * the head it leaves the strip than its electrode lies: it comes down behind the ear, and not
   * through it. And the most hair it lies on: it does not press hair as the strip does, and
   * deeper hair than this closes over it.
   */
  tab: { wide: 0.018, thick: 0.0024, along: 16, across: 5, beyond: 0.32, behind: 10, most: 0.016 }
};

const unit = ([x, y, z]: Vec3): Vec3 => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: Vec3, b: Vec3, times = 1): Vec3 => [a[0] + b[0] * times, a[1] + b[1] * times, a[2] + b[2] * times];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const angle = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
const long = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);

/** How widely the sites about a direction are listened to, in radians: a little under the distance from one site to the next. */
const NEAR = (14 * Math.PI) / 180;

/**
 * The way from a direction on the engine's ball to a direction on a head. `sites` is where the
 * head's file has each site, `directions` where the engine has it, and `centre` the middle of
 * the head. What it gives back is the way from the middle of the head toward where that
 * direction is on it: a site's own direction gives the way to that site.
 */
export function placer(
  sites: Readonly<Record<string, Vec3>>,
  directions: Readonly<Record<string, Vec3>>,
  centre: Vec3
): (direction: Vec3) => Vec3 {
  const names = Object.keys(sites).filter((name) => directions[name]);
  const from = names.map((name) => unit(directions[name]!));
  const to = names.map((name) => minus(sites[name]!, centre));
  // The lie of the land: the sites about a direction, each counted by how near it is.
  const land = (direction: Vec3): Vec3 => {
    let [sum, shares]: [Vec3, number] = [[0, 0, 0], 0];
    from.forEach((one, at) => {
      const share = Math.exp(-((angle(one, direction) / NEAR) ** 2));
      sum = plus(sum, to[at]!, share);
      shares += share;
    });
    return shares > 0 ? [sum[0] / shares, sum[1] / shares, sum[2] / shares] : direction;
  };
  // What that misses each site by is put back, most at the site and less with distance from it.
  const missed = from.map((one, at) => minus(to[at]!, land(one)));
  return (direction) => {
    const aimed = unit(direction);
    let [sum, shares]: [Vec3, number] = [[0, 0, 0], 0];
    for (let at = 0; at < from.length; at += 1) {
      const off = angle(from[at]!, aimed);
      if (off < 1e-9) return to[at]!;
      const share = 1 / off ** 3;
      sum = plus(sum, missed[at]!, share);
      shares += share;
    }
    return shares > 0 ? plus(land(aimed), sum, 1 / shares) : land(aimed);
  };
}

/** One electrode of a band: the place it listens at, where the engine has that place, and where it has the electrode. */
export interface Electrode {
  place: string;
  designed: Vec3;
  at: Vec3;
}

export interface BandOn {
  head: HeadMap;
  /** From a direction on the engine's ball to the way from the middle of the head: see `placer`. */
  place(direction: Vec3): Vec3;
  /** Where the fit carries a direction of the band as designed. */
  landed(direction: Vec3): Vec3;
  electrodes: readonly Electrode[];
  /** How deep the hair is, in metres, at a place on the skin's square of texture. */
  hair(uv: readonly [number, number]): number;
}

/** A strip from rings of points: each ring goes round the strip's section, and the rings follow one another along it. */
function skinned(rings: Vec3[][], closed: boolean, centre: Vec3): Shape {
  const [count, around] = [rings.length, rings[0]!.length];
  const positions = new Float32Array(3 * count * around);
  const uvs = new Float32Array(2 * count * around);
  rings.forEach((ring, at) =>
    ring.forEach((point, round) => {
      const place = at * around + round;
      positions.set([point[0] + centre[0], point[1] + centre[1], point[2] + centre[2]], 3 * place);
      uvs.set([at / (closed ? count : count - 1), round / around], 2 * place);
    })
  );
  const index: number[] = [];
  for (let at = 0; at < (closed ? count : count - 1); at += 1) {
    const next = (at + 1) % count;
    for (let round = 0; round < around; round += 1) {
      const [a, b, c, d] = [
        at * around + round,
        at * around + ((round + 1) % around),
        next * around + ((round + 1) % around),
        next * around + round
      ];
      index.push(a, d, b, b, d, c);
    }
  }
  // A strip with two ends is closed at each by a fan about the middle of its last ring.
  if (!closed) {
    for (const [at, flip] of [
      [0, false],
      [count - 1, true]
    ] as const) {
      for (let round = 1; round + 1 < around; round += 1) {
        const [a, b, c] = [at * around, at * around + round, at * around + round + 1];
        index.push(...(flip ? [a, c, b] : [a, b, c]));
      }
    }
  }
  return { positions, index: Uint32Array.from(index), uvs };
}

/**
 * A strip drawn tight over what is under it. `floor` is how far out each of its points has to
 * lie at the least, in rows along it and places across it. No point of the strip lies lower
 * than the straight line between its neighbours, along the strip or across it: where what is
 * under it is hollow, it goes straight across. `chord` is how much nearer the middle of the head
 * the line between two neighbours along the strip passes than they are themselves, as a share,
 * and `closed` says that the strip's last row is followed by its first.
 */
function drawnTight(floor: number[][], closed: boolean, chord: number): number[][] {
  const [rows, across] = [floor.length, floor[0]!.length];
  const lies = floor.map((row) => [...row]);
  for (let pass = 0; pass < 60; pass += 1) {
    for (let row = 0; row < rows; row += 1) {
      const [before, after] = closed
        ? [lies[(row + rows - 1) % rows]!, lies[(row + 1) % rows]!]
        : [lies[Math.max(0, row - 1)]!, lies[Math.min(rows - 1, row + 1)]!];
      const ends = !closed && (row === 0 || row === rows - 1);
      for (let at = 0; at < across; at += 1) {
        const alongIt = ends ? 0 : 0.5 * (before[at]! + after[at]!) * chord;
        const acrossIt = at > 0 && at < across - 1 ? 0.5 * (lies[row]![at - 1]! + lies[row]![at + 1]!) : 0;
        lies[row]![at] = Math.max(floor[row]![at]!, alongIt, acrossIt);
      }
    }
  }
  return lies;
}

/** The share of its full thickness a strip has at a place across it, from one edge (0) to the other (1): rounded at the edges. */
const full = (across: number): number => 0.5 + 0.5 * Math.sin(Math.PI * across) ** 0.6;

/**
 * The band on a head, worn as the engine has it. The strip follows the ring of sites round the
 * head (the forehead's middle, over each ear, the back), carried as the fit carries it: but a
 * band that is drawn tight lies flat, and the sites of a head do not, so it lies in the flat
 * that is nearest to them all. And where the head is hollow under it, it goes straight across.
 */
export function bandOn({ head, place, landed, electrodes, hair }: BandOn): WornBand {
  const { round: steps, across } = BAND;
  const turn = (2 * Math.PI) / steps;
  // The ring of sites round the head, as the fit carries it: the way to each place on it, and the point of the skin there.
  const ring: Vec3[] = [];
  for (let step = 0; step < steps; step += 1) {
    const way = unit(place(landed([Math.sin(step * turn), 0, Math.cos(step * turn)])));
    ring.push(plus([0, 0, 0], way, head.outer(way)));
  }
  // The flat nearest to them all: through their middle, and facing the way the ring is wound about.
  const among: Vec3 = [0, 1, 2].map((axis) => ring.reduce((sum, point) => sum + point[axis]!, 0) / steps) as unknown as Vec3;
  let wound: Vec3 = [0, 0, 0];
  ring.forEach((point, step) => (wound = plus(wound, cross(minus(point, among), minus(ring[(step + 1) % steps]!, among)))));
  const normal = unit(wound);
  // The strip's middle is a little above the ring its electrodes are on.
  const height = dot(among, normal) + BAND.above;
  // The middle of the strip: where the skin meets that flat, as far round the head as each place of the ring.
  const ways = ring.map((point) => {
    let way = unit(point);
    for (let pass = 0; pass < 5; pass += 1) {
      const on = plus([0, 0, 0], way, head.outer(way));
      way = unit(plus(on, normal, height - dot(on, normal)));
    }
    return way;
  });
  // The deepest hair the strip lies on: it is pressed the most.
  let deepest = 0;
  const covered = (way: Vec3, skin: number): number => {
    const deep = hair(head.uvAt(way));
    deepest = Math.max(deepest, deep);
    return skin + Math.min(deep * BAND.pressed, BAND.most) + BAND.lift;
  };
  const middles = ways.map((way) => plus([0, 0, 0], way, covered(way, head.outer(way))));

  // Across the strip at each place: the ways to its points, how far the skin is under each, and how far the band is.
  const frames = middles.map((middle, step) => {
    const along = unit(minus(middles[(step + 1) % steps]!, middles[(step + steps - 1) % steps]!));
    const out = unit(
      minus(ways[step]!, [along[0] * dot(ways[step]!, along), along[1] * dot(ways[step]!, along), along[2] * dot(ways[step]!, along)])
    );
    return { middle, along, out, up: cross(out, along) };
  });
  const wideAt = (step: number): number => {
    const front = 0.5 + 0.5 * Math.cos(step * turn);
    return BAND.wide[1] + (BAND.wide[0] - BAND.wide[1]) * front * front;
  };
  const toward: Vec3[][] = frames.map(({ middle, up }, step) =>
    Array.from({ length: across }, (_, at) => unit(plus(middle, up, (at / (across - 1) - 0.5) * wideAt(step))))
  );
  const skin = toward.map((row) => row.map((way) => head.outer(way)));
  const floor = toward.map((row, step) => row.map((way, at) => covered(way, skin[step]![at]!)));
  const lies = drawnTight(floor, true, Math.cos(turn));
  let clearance = Infinity;
  lies.forEach((row, step) => row.forEach((far, at) => (clearance = Math.min(clearance, far - skin[step]![at]!))));

  // The strip's section at each place: its outer face from one edge to the other, and its inner face back again.
  const rings = toward.map((row, step) => {
    const outer = row.map((way, at) => plus([0, 0, 0], way, lies[step]![at]! + BAND.thick * full(at / (across - 1))));
    const inner = row.map((way, at) => plus([0, 0, 0], way, lies[step]![at]!)).reverse();
    return [...outer, ...inner];
  });
  const strip = skinned(rings, true, head.centre);

  /**
   * A place on the strip's outer face: `way` is the way to it from the middle of the head, and
   * `share` how far round the head it is from the middle of the forehead toward the left ear, in
   * turns of the whole.
   */
  const onStrip = (way: Vec3, share: number): Seat => {
    const at = (((share % 1) + 1) % 1) * steps;
    const [step, by] = [Math.floor(at) % steps, at - Math.floor(at)];
    const next = (step + 1) % steps;
    // How far up the strip the place is, from its lower edge (0) to its upper (1): an electrode need not be on its middle.
    const off = dot(minus(plus([0, 0, 0], way, long(frames[step]!.middle)), frames[step]!.middle), frames[step]!.up);
    const up = Math.min(1, Math.max(0, off / wideAt(step) + 0.5)) * (across - 1);
    const [low, part] = [Math.min(across - 2, Math.floor(up)), up - Math.min(across - 2, Math.floor(up))];
    const lie = (which: number): number => lies[which]![low]! + (lies[which]![low + 1]! - lies[which]![low]!) * part;
    const far = lie(step) + (lie(next) - lie(step)) * by + BAND.thick * full(up / (across - 1));
    return {
      at: plus(head.centre, way, far),
      out: unit(plus(frames[step]!.out, minus(frames[next]!.out, frames[step]!.out), by)),
      along: unit(plus(frames[step]!.along, minus(frames[next]!.along, frames[step]!.along), by))
    };
  };

  const tabs: Shape[] = [];
  const seats: (Seat & { place: string })[] = [];
  for (const electrode of electrodes) {
    const designed = unit(electrode.designed);
    const round = Math.atan2(designed[0], designed[2]) / (2 * Math.PI);
    // An electrode on the ring is under the strip itself.
    if (Math.abs(designed[1]) < 0.05) {
      seats.push({ place: electrode.place, ...onStrip(unit(place(electrode.at)), round) });
      continue;
    }
    // One off the ring is at the end of a tab that lies on the head itself. Below the ring the tab
    // hangs from the strip, behind an ear and not on it. Above the ring it goes up from the strip,
    // straight toward its electrode: a device that listens over the top of the head has an arm to each place.
    const { along: count, across: places, beyond, wide, thick, behind } = BAND.tab;
    const from = Math.atan2(designed[0], designed[2]) + (designed[1] < 0 ? (Math.sign(designed[0]) * behind * Math.PI) / 180 : 0);
    const top: Vec3 = [Math.sin(from), 0, Math.cos(from)];
    const reach = angle(top, designed);
    const lean = dot(top, designed);
    const down = unit(minus(designed, [top[0] * lean, top[1] * lean, top[2] * lean]));
    // Its middle, from the strip to its electrode and a little beyond: the way to each place, and the point of the head there.
    const middle: Vec3[] = [];
    for (let at = 0; at <= count; at += 1) {
      const turned = (at / count) * (1 + beyond) * reach;
      const cosine = Math.cos(turned);
      middle.push(unit(place(landed(plus([top[0] * cosine, top[1] * cosine, top[2] * cosine], down, Math.sin(turned))))));
    }
    // Hair is not pressed under a tab: it lies over whatever hair is there, unless the hair is deeper than a tab can lie on.
    const rests = (way: Vec3): number => head.inner(way) + Math.min(hair(head.uvAt(way)), BAND.tab.most) + BAND.lift;
    const points = middle.map((way) => plus([0, 0, 0], way, rests(way)));
    const lines = points.map((_, at) => unit(minus(points[Math.min(count, at + 1)]!, points[Math.max(0, at - 1)]!)));
    const tabToward = points.map((point, at) => {
      const aside = unit(cross(middle[at]!, lines[at]!));
      // As wide as it is to its electrode, and rounded off beyond it.
      const past = Math.max(0, (at / count) * (1 + beyond) - 1) / beyond;
      const half = (wide / 2) * Math.sqrt(Math.max(0.02, 1 - past * past));
      return Array.from({ length: places }, (_, which) => unit(plus(point, aside, (which / (places - 1) - 0.5) * 2 * half)));
    });
    const tabLies = drawnTight(
      tabToward.map((row) => row.map(rests)),
      false,
      1
    );
    tabToward.forEach((row, at) => row.forEach((way, which) => (clearance = Math.min(clearance, tabLies[at]![which]! - head.inner(way)))));
    const tabRings = tabToward.map((row, at) => {
      const outer = row.map((way, which) => plus([0, 0, 0], way, tabLies[at]![which]! + thick * full(which / (places - 1))));
      const inner = row.map((way, which) => plus([0, 0, 0], way, tabLies[at]![which]!)).reverse();
      return [...outer, ...inner];
    });
    tabs.push(skinned(tabRings, false, head.centre));
    // Its electrode is where the engine has it: at the end of the tab's length, before the rounded part.
    const end = Math.round(count / (1 + beyond));
    const way = unit(place(electrode.at));
    seats.push({
      place: electrode.place,
      at: plus(head.centre, way, tabLies[end]![(places - 1) / 2]! + thick),
      out: way,
      along: lines[end]!
    });
  }

  const box = onStrip(ways[0]!, 0);
  // How much of its depth the hair under the strip keeps: what a band leaves any hair, or less where the hair is deeper than a band lies on.
  const keeps = deepest > 0 ? Math.min(BAND.pressed, BAND.most / deepest) : BAND.pressed;
  return { strip, tabs, electrodes: seats, box, clearance, under: { normal, height, half: BAND.wide[0] / 2, keeps } };
}
