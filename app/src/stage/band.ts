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
  /** What reaches each electrode that is off the strip: a tab below it, behind an ear, or an arm up from it. */
  tabs: Shape[];
  /** The strap over the top of the head, for a band that has one. */
  straps: Shape[];
  /** The patch of gel under the front of the band, for a band that listens through one. */
  patch: Shape | null;
  /**
   * Where each electrode is, on the outside of the band over it, by the place it listens at, and
   * how far that is off the skin under it, in metres.
   */
  electrodes: (Seat & { place: string; off: number })[];
  /** Where the box of the band's workings sits: on the band's middle, where its make has it. */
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
  /** How wide the strip is at the middle of the forehead, over each ear, and at the back of the head. */
  wide: [0.026, 0.026, 0.026] as const,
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

/** How a band is made. What holds its electrodes to the head says most of it. Lengths in metres. */
export interface Make {
  /** How wide the strip is at the middle of the forehead, over each ear, and at the back of the head. */
  wide: readonly [front: number, side: number, back: number];
  thick: number;
  /** How far above the line of its electrodes the middle of the strip is. */
  above: number;
  /** What reaches an electrode that is off the strip, a tab or an arm: how wide and how thick. */
  reach: { wide: number; thick: number };
  /** How much of the strip there is to every side of an electrode that lies on it: the strip is let out to that, where the electrode is not well inside it. */
  covers: number;
  /** Where the box of its workings is: over the middle of the forehead, at the back of the head, or on top of it. */
  box: 'front' | 'back' | 'top';
  /** A strap over the top of the head, from over one ear to over the other: how wide and how thick. None, for most. */
  over: { wide: number; thick: number } | null;
  /** A patch of gel under the front of the band: how far it shows beyond the band's edges, and how thick it is. */
  patch: { shows: number; thick: number } | null;
}

/** The kinds of electrode a band holds to a head. A laboratory's cups are glued on, and are no band. */
export type Holding = 'dry-fabric' | 'hydrogel' | 'dry-pins' | 'saline-felt';

/**
 * A band for each kind of electrode. Each is an original design, of no maker's.
 *
 * Fabric electrodes are sewn into a soft knitted strip. A patch of gel sticks by itself, and needs
 * only a slim strap to keep its wires still: the band is broad over the patch and narrow round the
 * rest of the head. Dry pins have to be pushed through hair, front and back: the band is padded,
 * broad where its pins are, and held down by a strap over the top, where the box of its workings
 * sits clear of a pillow. Wet felts are held each in its own holder, on a stiff hoop with an arm to
 * every place off it; the box is at the back.
 */
export const MAKES: Readonly<Record<Holding, Make>> = {
  'dry-fabric': {
    wide: BAND.wide,
    thick: BAND.thick,
    above: BAND.above,
    reach: { wide: BAND.tab.wide, thick: BAND.tab.thick },
    covers: 0.0056,
    box: 'front',
    over: null,
    patch: null
  },
  hydrogel: {
    wide: [0.028, 0.014, 0.014],
    thick: 0.003,
    above: 0.0095,
    reach: { wide: 0.014, thick: 0.0024 },
    covers: 0.0056,
    box: 'front',
    over: null,
    patch: { shows: 0.002, thick: 0.0009 }
  },
  'dry-pins': {
    wide: [0.03, 0.018, 0.03],
    thick: 0.005,
    above: 0.0095,
    reach: { wide: 0.016, thick: 0.003 },
    covers: 0.0066,
    box: 'top',
    over: { wide: 0.016, thick: 0.003 },
    patch: null
  },
  'saline-felt': {
    wide: [0.012, 0.012, 0.012],
    thick: 0.004,
    above: 0,
    reach: { wide: 0.007, thick: 0.003 },
    covers: 0.006,
    box: 'back',
    over: null,
    patch: null
  }
};
/** How sharply a strip that is broader at the front or the back comes to its width there: the higher, the shorter the broad part. */
const WIDENS = 1.5;
/** A strip is let out to an electrode over so many degrees round the head to either side of it. */
const COVERS = { round: 16 };
/** The strap over the top of the head leaves the strip so far round from over an ear, in radians: inside the strip's own width. */
const STRAP_FROM = 0.09;
/** A patch of gel reaches so many degrees round the head past the outermost electrode on it, and lies so far off the skin. */
const PATCH = { past: 9, least: 20, front: 75, lift: 0.0002 };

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
  /** How the band is made: as a knitted strip, where it is not said. */
  make?: Make;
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
export function bandOn({ head, place, landed, electrodes, hair, make = MAKES['dry-fabric'] }: BandOn): WornBand {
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
  const height = dot(among, normal) + make.above;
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
  // As wide as it is over the ears, and as wide as its make has it toward the front and toward the back.
  const wideAt = (step: number): number => {
    const front = Math.cos(step * turn);
    const [there, share] = front >= 0 ? [make.wide[0], front] : [make.wide[2], -front];
    return make.wide[1] + (there - make.wide[1]) * share ** WIDENS;
  };
  // How far a way out of the head is above the strip's middle, where the strip passes it: up the strip from its middle line.
  const aboveMiddle = (way: Vec3, step: number): number =>
    dot(minus(plus([0, 0, 0], way, long(frames[step]!.middle)), frames[step]!.middle), frames[step]!.up);
  // The strip from its lower edge to its upper, at each place round the head, measured up from its middle
  // line. Its lower edge is level all the way round: where it is narrower it is so from above. And it covers
  // every electrode that lies on it: the ring of a head's sites is not flat, and where a site is below the
  // strip, or above it, the strip is let out to it there.
  const lowest = -Math.max(...make.wide) / 2;
  const spans = frames.map((_, step): [low: number, high: number] => [lowest, lowest + wideAt(step)]);
  for (const electrode of electrodes) {
    const designed = unit(electrode.designed);
    if (Math.abs(designed[1]) >= 0.05) continue;
    const way = unit(place(electrode.at));
    const round = Math.atan2(designed[0], designed[2]) / turn;
    const wrapped = (step: number): number => ((step % steps) + steps) % steps;
    const off = aboveMiddle(way, wrapped(Math.round(round)));
    const reach = COVERS.round / (360 / steps);
    for (let by = -Math.ceil(reach); by <= Math.ceil(reach); by += 1) {
      const near = Math.max(0, 1 - Math.abs(Math.round(round) + by - round) / reach);
      const share = near * near * (3 - 2 * near);
      const span = spans[wrapped(Math.round(round) + by)]!;
      span[0] = Math.min(span[0], span[0] + (off - make.covers - span[0]) * share);
      span[1] = Math.max(span[1], span[1] + (off + make.covers - span[1]) * share);
    }
  }
  const toward: Vec3[][] = frames.map(({ middle, up }, step) =>
    Array.from({ length: across }, (_, at) => {
      const [low, high] = spans[step]!;
      return unit(plus(middle, up, low + (at / (across - 1)) * (high - low)));
    })
  );
  const skin = toward.map((row) => row.map((way) => head.outer(way)));
  const floor = toward.map((row, step) => row.map((way, at) => covered(way, skin[step]![at]!)));
  const lies = drawnTight(floor, true, Math.cos(turn));
  let clearance = Infinity;
  lies.forEach((row, step) => row.forEach((far, at) => (clearance = Math.min(clearance, far - skin[step]![at]!))));

  // The strip's section at each place: its outer face from one edge to the other, and its inner face back again.
  const rings = toward.map((row, step) => {
    const outer = row.map((way, at) => plus([0, 0, 0], way, lies[step]![at]! + make.thick * full(at / (across - 1))));
    const inner = row.map((way, at) => plus([0, 0, 0], way, lies[step]![at]!)).reverse();
    return [...outer, ...inner];
  });
  const strip = skinned(rings, true, head.centre);

  /**
   * A place on the strip's outer face: `way` is the way to it from the middle of the head, and
   * `share` how far round the head it is from the middle of the forehead toward the left ear, in
   * turns of the whole.
   */
  const onStrip = (way: Vec3, share: number): Seat & { off: number } => {
    const at = (((share % 1) + 1) % 1) * steps;
    const [step, by] = [Math.floor(at) % steps, at - Math.floor(at)];
    const next = (step + 1) % steps;
    // How far up the strip the place is, from its lower edge (0) to its upper (1): an electrode need not be on its middle.
    const [lower, upper] = spans[step]!;
    const up = Math.min(1, Math.max(0, (aboveMiddle(way, step) - lower) / (upper - lower))) * (across - 1);
    const [low, part] = [Math.min(across - 2, Math.floor(up)), up - Math.min(across - 2, Math.floor(up))];
    const lie = (which: number): number => lies[which]![low]! + (lies[which]![low + 1]! - lies[which]![low]!) * part;
    const far = lie(step) + (lie(next) - lie(step)) * by + make.thick * full(up / (across - 1));
    return {
      off: far - head.inner(way),
      at: plus(head.centre, way, far),
      out: unit(plus(frames[step]!.out, minus(frames[next]!.out, frames[step]!.out), by)),
      along: unit(plus(frames[step]!.along, minus(frames[next]!.along, frames[step]!.along), by))
    };
  };

  const tabs: Shape[] = [];
  const seats: (Seat & { place: string; off: number })[] = [];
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
    const { along: count, across: places, beyond, behind } = BAND.tab;
    const { wide, thick } = make.reach;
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
      off: tabLies[end]![(places - 1) / 2]! + thick - head.inner(way),
      at: plus(head.centre, way, tabLies[end]![(places - 1) / 2]! + thick),
      out: way,
      along: lines[end]!
    });
  }

  // A strip that lies on the head itself, over whatever hair is there, as a tab does: along the ways of its middle line.
  const lyingAlong = (middle: Vec3[], wide: (share: number) => number, thick: number, lift: number, deepest: number) => {
    const count = middle.length - 1;
    const { across: places } = BAND.tab;
    const rests = (way: Vec3): number => head.inner(way) + Math.min(hair(head.uvAt(way)), deepest) + lift;
    const points = middle.map((way) => plus([0, 0, 0], way, rests(way)));
    const lines = points.map((_, at) => unit(minus(points[Math.min(count, at + 1)]!, points[Math.max(0, at - 1)]!)));
    const toward = points.map((point, at) => {
      const aside = unit(cross(middle[at]!, lines[at]!));
      return Array.from({ length: places }, (_, which) => unit(plus(point, aside, (which / (places - 1) - 0.5) * wide(at / count))));
    });
    const lies = drawnTight(
      toward.map((row) => row.map(rests)),
      false,
      1
    );
    toward.forEach((row, at) => row.forEach((way, which) => (clearance = Math.min(clearance, lies[at]![which]! - head.inner(way)))));
    const rings = toward.map((row, at) => {
      const outer = row.map((way, which) => plus([0, 0, 0], way, lies[at]![which]! + thick * full(which / (places - 1))));
      const inner = row.map((way, which) => plus([0, 0, 0], way, lies[at]![which]!)).reverse();
      return [...outer, ...inner];
    });
    return { shape: skinned(rings, false, head.centre), lies, lines, places };
  };

  // The strap over the top of the head: from the strip over one ear, over the top, to the strip over the other.
  const straps: Shape[] = [];
  let top: Seat | null = null;
  if (make.over) {
    const count = 48;
    const middle: Vec3[] = [];
    for (let at = 0; at <= count; at += 1) {
      const turned = STRAP_FROM + (at / count) * (Math.PI - 2 * STRAP_FROM);
      middle.push(unit(place(landed([Math.cos(turned), Math.sin(turned), 0]))));
    }
    const { wide, thick } = make.over;
    const strap = lyingAlong(middle, () => wide, thick, BAND.lift, BAND.tab.most);
    straps.push(strap.shape);
    const way = middle[count / 2]!;
    top = { at: plus(head.centre, way, strap.lies[count / 2]![(strap.places - 1) / 2]! + thick), out: way, along: strap.lines[count / 2]! };
  }

  // The patch of gel: under the front of the strip, from the outermost electrode there on one side to that on the other.
  let patch: Shape | null = null;
  if (make.patch) {
    const front = electrodes
      .map(({ designed }) => unit(designed))
      .filter((way) => Math.abs(way[1]) < 0.05)
      .map((way) => Math.abs(Math.atan2(way[0], way[2]) * (180 / Math.PI)))
      .filter((round) => round < PATCH.front);
    const reach = Math.max(PATCH.least, ...front.map((round) => round + PATCH.past));
    const most = Math.floor(reach / (360 / steps));
    const { shows, thick } = make.patch;
    const rings: Vec3[][] = [];
    for (let at = -most; at <= most; at += 1) {
      const step = (at + steps) % steps;
      const { middle, up } = frames[step]!;
      // Rounded off at each end.
      const past = Math.abs(at) / most;
      const [low, high] = spans[step]!;
      const [mid, half] = [(low + high) / 2, ((high - low) / 2 + shows) * Math.sqrt(Math.max(0.05, 1 - past ** 6))];
      const row = Array.from({ length: across }, (_, which) => unit(plus(middle, up, mid + (which / (across - 1) - 0.5) * 2 * half)));
      const outer = row.map((way) => plus([0, 0, 0], way, head.outer(way) + PATCH.lift + thick));
      const inner = row.map((way) => plus([0, 0, 0], way, head.outer(way) + PATCH.lift)).reverse();
      clearance = Math.min(clearance, PATCH.lift);
      rings.push([...outer, ...inner]);
    }
    patch = skinned(rings, false, head.centre);
  }

  const box = make.box === 'top' && top ? top : make.box === 'back' ? onStrip(ways[steps / 2]!, 0.5) : onStrip(ways[0]!, 0);
  // How much of its depth the hair under the strip keeps: what a band leaves any hair, or less where the hair is deeper than a band lies on.
  const keeps = deepest > 0 ? Math.min(BAND.pressed, BAND.most / deepest) : BAND.pressed;
  // Hair is under the strip over the ears and at the back: it is pressed as far up and down as the strip is wide there,
  // from the strip's lower edge up.
  const half = Math.max(make.wide[1], make.wide[2]) / 2;
  return { strip, tabs, straps, patch, electrodes: seats, box, clearance, under: { normal, height: height + lowest + half, half, keeps } };
}
