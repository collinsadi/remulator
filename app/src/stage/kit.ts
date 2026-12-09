// What a sleep laboratory glues to a head: a small cup at each place it listens at, under a
// square of gauze where there is hair and under a strip of tape where there is none, and a lead
// from every cup over the head to where the leads are gathered, behind the top of it. From there
// they go on together to a box. It is worked out here as plain numbers, from a map of the head
// and from where the engine has the cups: what draws it is elsewhere.
//
// A cup is glued where a technologist puts it, and nothing about how a band is worn applies.
import type { Electrode, Seat, Shape } from './band';
import type { HeadMap, Vec3 } from './headmap';

/** The kit's measures, in metres but where said. */
export const KIT = {
  /** A cup: how far across and how high it stands, paste and all. */
  cup: { radius: 0.005, high: 0.0032 },
  /**
   * A square of gauze: how far across, and the deepest hair it lies on. The cup is glued to the
   * scalp, the hair parted for it; what is drawn is the gauze over it, on the hair as it lies.
   */
  gauze: { wide: 0.022, most: 0.012 },
  /** A strip of tape: how long and how wide. It is narrower than the cup it holds, which shows to either side. */
  tape: { long: 0.026, wide: 0.0085 },
  /** How far off the skin, or the hair, what covers a cup lies. */
  lift: 0.0005,
  /** How many places a square of gauze, and a strip of tape, is worked out at: along the way its lead leaves, and across that. */
  draped: { gauze: [9, 9] as const, tape: [5, 11] as const },
  /** How far to either side of a cup the skin is looked at, to tell which way it faces there: in radians, from the middle of the head. */
  faces: 0.045,
  /** A lead: its radius, how many points it is drawn through, and the deepest hair it lies on. */
  lead: { radius: 0.0006, points: 18, most: 0.006 },
  /**
   * Where the leads are gathered, as the engine tells a place: a direction from the middle of the
   * head. Behind the top of it: clear of a pillow for one who lies on their back or on a side.
   */
  gathered: [0, 0.92, -0.39] as Vec3,
  /** A place this far or further below the level of the head's middle is on the face or behind an ear, where there is no hair to speak of: tape. */
  bare: -0.1
};

/**
 * One cup on a head. Its seat is the top of what covers it: `out` is the way the skin faces
 * there, which on a face is not the way out from the middle of the head, and `along` the way its
 * lead leaves.
 */
export interface Cup extends Seat {
  place: string;
  /** How far the top of what covers it is off the skin under it. */
  off: number;
  /** What holds it on: gauze over hair, or tape over bare skin. */
  under: 'gauze' | 'tape';
  /** Where the cup stands: on the skin, or on the hair as it lies. */
  foot: Vec3;
  /** What covers it, laid over it and over the skin or the hair about it. */
  cover: Shape;
}

/** A cannula on a face: the lines its tubes are drawn round, each as points. */
export interface Cannula {
  /** The piece that lies under the nose, from one side to the other. */
  bar: Vec3[];
  /** The two prongs, each from the bar up into a nostril. */
  prongs: Vec3[][];
  /** The tube from each end of the bar: across the cheek, over the ear and down behind it, to the back of the neck. */
  tubes: Vec3[][];
  /** Where the two tubes meet and are drawn together, and the one tube that goes on down from there. */
  slide: Vec3;
  tail: Vec3[];
}

export interface LaidKit {
  cups: Cup[];
  /** The lead from each cup, in the cups' order: its points, from the cup to where the leads are gathered. */
  leads: Vec3[][];
  /** Where the leads are gathered: the place, and the way out of the head there. */
  gathered: { at: Vec3; out: Vec3 };
  /** The cannula under the nose, for a kit that listens to the breath there. */
  cannula: Cannula | null;
  /** The same as a band has: where each electrode is, for a mark and a label, and the least distance between the kit and the skin. */
  electrodes: (Seat & { place: string; off: number })[];
  clearance: number;
}

export interface KitOn {
  head: HeadMap;
  /** From a direction on the engine's ball to the way from the middle of the head: see `placer` in band.ts. */
  place(direction: Vec3): Vec3;
  /** The cups: where the engine has each. */
  electrodes: readonly Electrode[];
  /** How deep the hair is, in metres, at a place on the skin's square of texture. */
  hair(uv: readonly [number, number]): number;
  /** True for a kit that listens to the breath at the nose: it has a cannula. */
  breath?: boolean;
}

/** A cannula's measures, in metres but where said. */
export const CANNULA = {
  /** Its tube's radius, and the radius of the piece under the nose. */
  tube: 0.0013,
  bar: 0.0021,
  /** The piece under the nose: half as long as this, to either side, and so many degrees below the tip of the nose, from the middle of the head. */
  half: 0.012,
  under: 7,
  /** A prong: how far to the side of the middle, and how far up into the nostril it goes. */
  prong: { aside: 0.0065, up: 0.007 },
  /** The deepest hair a tube lies on. */
  most: 0.003,
  /** Where an ear is looked for: so many degrees round from the front, and from so far below the level of the head's middle to so far above. */
  ear: { round: [55, 135] as const, up: [-48, 18] as const, stands: 0.004 },
  /** An ear that cannot be found is taken to be here: from so far round to so far, and from so low to so high. */
  taken: { round: [78, 104] as const, up: [-34, -2] as const },
  /** The back of the neck, where the tubes meet: so many degrees below the level of the head's middle, and how much lower the tail ends. */
  nape: -50,
  tail: -56
};

const DEGREES = Math.PI / 180;
/** The way out of a head that is so many degrees round from the front toward the left ear, and so many up. */
export const toward = (round: number, up: number): Vec3 => [
  Math.sin(round * DEGREES) * Math.cos(up * DEGREES),
  Math.sin(up * DEGREES),
  Math.cos(round * DEGREES) * Math.cos(up * DEGREES)
];
/** A smooth line through points that are each a pair of numbers: so many points of it between each two. */
export function through(points: readonly (readonly [number, number])[], each: number): [number, number][] {
  const line: [number, number][] = [];
  const at = (index: number) => points[Math.min(points.length - 1, Math.max(0, index))]!;
  for (let span = 0; span + 1 < points.length; span += 1) {
    const [a, b, c, d] = [at(span - 1), at(span), at(span + 1), at(span + 2)];
    for (let step = 0; step < each; step += 1) {
      const t = step / each;
      const blend = (p0: number, p1: number, p2: number, p3: number): number =>
        0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      line.push([blend(a[0], b[0], c[0], d[0]), blend(a[1], b[1], c[1], d[1])]);
    }
  }
  line.push([...points[points.length - 1]!] as [number, number]);
  return line;
}

/**
 * The tip of the nose: the foremost skin down the middle of the face. How many degrees above the
 * level of the head's middle it is (below it, a number under nothing), and how far in front.
 */
export function noseOn(head: HeadMap): { up: number; front: number } {
  let tip = { up: 0, front: -Infinity };
  for (let up = 0; up >= -56; up -= 1) {
    const front = head.outer(toward(0, up)) * Math.cos(up * DEGREES);
    if (front > tip.front) tip = { up, front };
  }
  return tip;
}

/**
 * The ear on a side of a head (1 for the sleeper's left, -1 for their right): how far round from
 * the front it reaches, and from how low to how high, in degrees, where it stands off the head.
 * One that cannot be found is taken to be where ears are.
 */
export function earOn(head: HeadMap, side: number): { front: number; back: number; low: number; high: number } {
  let [front, back, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let about = CANNULA.ear.round[0]; about <= CANNULA.ear.round[1]; about += 2)
    for (let up = CANNULA.ear.up[0]; up <= CANNULA.ear.up[1]; up += 2) {
      const way = toward(side * about, up);
      if (head.outer(way) - head.inner(way) < CANNULA.ear.stands) continue;
      [front, back, low, high] = [Math.min(front, about), Math.max(back, about), Math.min(low, up), Math.max(high, up)];
    }
  if (!Number.isFinite(front)) [front, back, low, high] = [...CANNULA.taken.round, ...CANNULA.taken.up];
  return { front, back, low, high };
}

/**
 * A cannula on a head. It is found from the head itself, in the head's own frame (the face
 * toward +Z, up +Y): the tip of the nose is the foremost skin down the middle of the face, and an
 * ear is where the furthest skin stands off the nearest. The piece under the nose lies on the
 * upper lip; a tube from each end of it crosses the cheek, goes over the top of the ear where the
 * ear meets the head, down behind it, and round to the back of the neck, where the two are drawn
 * together.
 */
export function cannulaOn(head: HeadMap, hair: (uv: readonly [number, number]) => number): Cannula {
  const tip = noseOn(head);
  const under = tip.up - CANNULA.under;
  const lip = head.outer(toward(0, under));
  // How far round the head a length across the upper lip is, in degrees.
  const round = (aside: number): number => Math.atan2(aside, lip * Math.cos(under * DEGREES)) / DEGREES;
  const on = (way: Vec3, radius: number, deepest = 0): Vec3 =>
    plus(head.centre, way, head.inner(way) + Math.min(hair(head.uvAt(way)), deepest) + radius + KIT.lift);

  const bar: Vec3[] = [];
  for (let step = -6; step <= 6; step += 1) bar.push(on(toward(round((step / 6) * CANNULA.half), under), CANNULA.bar));
  const prongs = [-1, 1].map((side) => {
    const foot = on(toward(round(side * CANNULA.prong.aside), under), CANNULA.bar);
    // Up into the nostril, and a little back toward the face.
    return [0, 0.5, 1].map((share) => plus(foot, [0, 1, -0.35], share * CANNULA.prong.up));
  });

  const slide = on(toward(180, CANNULA.nape), CANNULA.tube, CANNULA.most);
  const tubes = [1, -1].map((side) => {
    const { front, back, low, high } = earOn(head, side);
    const end = round(CANNULA.half);
    // Out from under the nose below the wing of the nostril, up across the cheek, over the top of the ear where it
    // meets the head, down close behind it, then back and round, well behind where a cup may be glued behind the ear.
    const course = through(
      [
        [end, under],
        [end + 12, under - 2],
        [(end + front) / 2, (under + high) / 2 - 3],
        [front - 7, high - 5],
        [(front + back) / 2 - 3, high + 5],
        [back + 4, high - 2],
        [back + 5, (low + high) / 2 + 4],
        [back + 17, low + 4],
        [(back + 195) / 2, (low + CANNULA.nape) / 2 - 2],
        [180, CANNULA.nape]
      ],
      8
    );
    // Both end at the one place, where they are drawn together.
    return [...course.slice(0, -1).map(([about, up]) => on(toward(side * about, up), CANNULA.tube, CANNULA.most)), slide];
  });
  const tail = [0, 0.5, 1].map((share) =>
    on(toward(180, CANNULA.nape + (CANNULA.tail - CANNULA.nape) * share), CANNULA.tube, CANNULA.most)
  );
  return { bar, prongs, tubes, slide, tail };
}

const unit = ([x, y, z]: Vec3): Vec3 => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: Vec3, b: Vec3, times = 1): Vec3 => [a[0] + b[0] * times, a[1] + b[1] * times, a[2] + b[2] * times];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The way that is a share of the way round from one way out of the head to another. */
export function between(from: Vec3, to: Vec3, share: number): Vec3 {
  const turned = Math.acos(Math.min(1, Math.max(-1, dot(from, to))));
  if (turned < 1e-6) return from;
  const [a, b] = [Math.sin((1 - share) * turned) / Math.sin(turned), Math.sin(share * turned) / Math.sin(turned)];
  return unit([a * from[0] + b * to[0], a * from[1] + b * to[1], a * from[2] + b * to[2]]);
}

/** How high a cup stands at a distance from its middle: a low dome. */
export const domed = (far: number): number => KIT.cup.high * Math.sqrt(Math.max(0, 1 - (far / (KIT.cup.radius * 1.3)) ** 2));

/**
 * The laboratory's kit on a head. Every cup is where the engine has it, on the skin: the head
 * itself, where an ear stands off it. A lead goes the short way over the head from its cup to
 * where the leads are gathered, lying on whatever hair is there.
 */
export function kitOn({ head, place, electrodes, hair, breath = false }: KitOn): LaidKit {
  const gatherWay = unit(place(KIT.gathered));
  const lies = (way: Vec3, most: number): number => head.inner(way) + Math.min(hair(head.uvAt(way)), most);
  const gatheredAt = plus(head.centre, gatherWay, lies(gatherWay, KIT.lead.most) + KIT.lead.radius * 3);
  let clearance = Infinity;

  // A point of the skin, from the middle of the head: the head itself, where an ear stands off it.
  const skin = (way: Vec3): Vec3 => plus([0, 0, 0], way, head.inner(way));
  const cups: Cup[] = [];
  const leads: Vec3[][] = [];
  for (const electrode of electrodes) {
    const way = unit(place(electrode.at));
    const under = unit(electrode.designed)[1] < KIT.bare ? 'tape' : 'gauze';
    const deep = (to: Vec3): number => (under === 'gauze' ? Math.min(hair(head.uvAt(to)), KIT.gauze.most) : 0);
    // The lead leaves its cup toward where the leads are gathered: what covers the cup is laid square to that.
    const toward = between(way, gatherWay, 0.05);
    const heading = plus(toward, way, -dot(toward, way));
    const ahead = Math.hypot(...heading) > 1e-4 ? unit(heading) : unit(cross(way, [1, 0, 0]));
    const beside = unit(cross(way, ahead));
    // The way the skin faces at the cup: square to the skin a little way to every side of it.
    const [fore, aft, left, right] = [ahead, minus(ahead), beside, minus(beside)].map((to) => skin(unit(plus(way, to, KIT.faces))));
    const faced = unit(cross(sub(left!, right!), sub(fore!, aft!)));
    const out = dot(faced, way) < 0 ? minus(faced) : faced;
    const along = unit(plus(ahead, out, -dot(ahead, out)));
    const across = cross(out, along);
    const base = skin(way);
    const off = deep(way) + KIT.lift + KIT.cup.high + 0.0004;
    // What covers it: each of its points is over the skin, or the hair, that is under that point.
    const [columns, rows] = KIT.draped[under];
    const [long, wide] = under === 'gauze' ? [KIT.gauze.wide, KIT.gauze.wide] : [KIT.tape.wide, KIT.tape.long];
    const positions = new Float32Array(3 * columns * rows);
    const uvs = new Float32Array(2 * columns * rows);
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        const [x, y] = [(column / (columns - 1) - 0.5) * long, (row / (rows - 1) - 0.5) * wide];
        const to = unit(plus(plus(base, along, x), across, y));
        const high = deep(to) + KIT.lift + domed(Math.hypot(x, y));
        const point = plus(plus(skin(to), out, high), head.centre);
        positions.set(point, 3 * (row * columns + column));
        uvs.set([column / (columns - 1), row / (rows - 1)], 2 * (row * columns + column));
        clearance = Math.min(clearance, high);
      }
    const index: number[] = [];
    for (let row = 0; row + 1 < rows; row += 1)
      for (let column = 0; column + 1 < columns; column += 1) {
        const [a, b] = [row * columns + column, row * columns + column + 1];
        index.push(a, b, a + columns, b, b + columns, a + columns);
      }
    cups.push({
      place: electrode.place,
      at: plus(plus(base, out, off), head.centre),
      out,
      along,
      off,
      under,
      foot: plus(plus(base, out, deep(way) + KIT.lift), head.centre),
      cover: { positions, index: Uint32Array.from(index), uvs }
    });

    // Its lead: from under what covers the cup, the short way over the head, on the hair, to where they are gathered.
    const { points, radius, most } = KIT.lead;
    const lead: Vec3[] = [plus(plus(base, out, deep(way) + KIT.lift + radius), head.centre)];
    for (let at = 1; at <= points; at += 1) {
      const on = between(way, gatherWay, at / points);
      lead.push(plus(head.centre, on, head.inner(on) + Math.min(hair(head.uvAt(on)), most) + radius + KIT.lift));
    }
    lead[points] = gatheredAt;
    leads.push(lead);
  }
  return {
    cups,
    leads,
    gathered: { at: gatheredAt, out: gatherWay },
    cannula: breath ? cannulaOn(head, hair) : null,
    electrodes: cups.map(({ place: name, at, out, along, off }) => ({ place: name, at, out, along, off })),
    clearance: Number.isFinite(clearance) ? clearance : KIT.lift
  };
}
