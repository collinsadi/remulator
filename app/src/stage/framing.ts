// Where the camera stands. In the fitting room it looks at the sleeper's head and shoulders, and
// puts them in the part of the window that nothing covers: the traces take the lower part of it,
// and a face behind them is no face at all. It has two places closer in: one for the eyes, and
// one for the side of the head, where a band's arm passes the ear. In the bedroom it has three
// places: one for the whole bed, one for the face, and one over the sleeper's shoulder, down the
// bed to the window.
//
// From any of its places the camera can be turned by hand about what it looks at, and brought
// nearer: so far and no further, so that it stays where the room was built to be seen from.
//
// The bedroom's axes are those a lying sleeper is set down in: the top of the mattress at Y = 0,
// the head's joint over the origin, the feet toward +Z, the sleeper's left toward +X. The window
// and the lamp are at -X, so the bed is looked at from +X, with the light beyond it.

/**
 * What stands along the top of the window, over the scene, without covering it from side to
 * side: the page's name at the left, and a row of buttons at the right.
 */
export interface Bar {
  /** How far down it reaches, as a share of the window's height. */
  bottom: number;
  /** How far in from the left the name reaches, and where the buttons begin, as shares of the window's width. */
  left: number;
  right: number;
}

/** The part of the window that nothing covers, as shares of its height: where it begins and where it ends, from the top. */
export interface Free {
  top: number;
  bottom: number;
  /** What stands along the top of that part, if anything does: what is looked at is kept from under it. */
  bar?: Bar | null;
}

/** True of two free parts that are the same part, with the same things along its top. */
export const sameFree = (one: Free, other: Free): boolean =>
  one.top === other.top &&
  one.bottom === other.bottom &&
  one.bar?.bottom === other.bar?.bottom &&
  one.bar?.left === other.bar?.left &&
  one.bar?.right === other.bar?.right;

/**
 * Where the free part begins for something that lies from `from` to `to` of the window's width:
 * below what stands along the top of the window, where that is over it.
 */
export function topFor(free: Free, from: number, to: number): number {
  const bar = free.bar;
  return bar && (from < bar.left || to > bar.right) ? Math.max(free.top, Math.min(bar.bottom, free.bottom)) : free.top;
}

/**
 * Where a point is seen by a camera that stands at `from` and looks at `aim`, before its picture
 * is moved: across the window from its left, and down it from its top, as shares of each. `fov`
 * is the angle of view from top to bottom, in degrees; `aspect` the window's width for its height.
 */
export function seenAt(
  point: readonly [number, number, number],
  from: readonly [number, number, number],
  aim: readonly [number, number, number],
  fov: number,
  aspect: number
): [across: number, down: number] {
  const toward = [aim[0] - from[0], aim[1] - from[1], aim[2] - from[2]];
  const far = Math.hypot(toward[0]!, toward[1]!, toward[2]!) || 1;
  const [fx, fy, fz] = [toward[0]! / far, toward[1]! / far, toward[2]! / far];
  // The camera's right is level, and its up is square to both.
  const level = Math.hypot(fz, fx) || 1;
  const [rx, rz] = [-fz / level, fx / level];
  const [ux, uy, uz] = [-rz * fy, rz * fx - rx * fz, rx * fy];
  const [dx, dy, dz] = [point[0] - from[0], point[1] - from[1], point[2] - from[2]];
  const deep = dx * fx + dy * fy + dz * fz;
  const half = Math.tan((fov * RADIANS) / 2) * deep;
  return [0.5 + (dx * rx + dz * rz) / (2 * half * aspect), 0.5 - (dx * ux + dy * uy + dz * uz) / (2 * half)];
}

/** A place for the camera: where it stands, what it looks at, and how far down the window the middle of its picture is put. */
export interface Framing {
  from: [x: number, y: number, z: number];
  aim: [x: number, y: number, z: number];
  /** As a share of the window's height: nothing puts the middle of the picture at the middle of the window, less than nothing above it. */
  shift: number;
  /** How many times longer the lens is than the room's own: what it shows is that many times larger. The room's own, where nothing is said. */
  lens?: number;
}

/** The angle of view of a lens so many times longer than one whose angle is `fov`. Degrees. */
export const longer = (fov: number, times: number): number => (2 * Math.atan(Math.tan((fov * RADIANS) / 2) / times)) / RADIANS;

/**
 * The part of the window the still is framed for, and the stage until it is told otherwise: its
 * upper half. A first visit's card and a night's traces both leave about that much.
 */
export const STILL: Free = { top: 0, bottom: 0.5 };
/** The room with no one in it: seen whole, from across it. */
export const ROOM: Framing = { from: [0, 1.3, 5.2], aim: [0, 0.85, 0], shift: 0 };

/** From the crown of a head to the shoulders under it, in metres, and how far above the head's joint the middle of that is. */
const SUBJECT = 0.58;
const ABOVE = 0.065;
/** How wide the head and shoulders are, for how tall. */
const ACROSS = 0.95;
/** The share of the free part's height the head and shoulders are given. */
const FILL = 0.8;
/** Where the camera stands from the sleeper: so many degrees round to the sleeper's left, and above. */
const ROUND = 9;
const HIGH = 3;
/** No nearer than a portrait is taken from, and no further than the far side of the room. Metres. */
const NEAREST = 1.2;
const FARTHEST = 5.5;
const RADIANS = Math.PI / 180;

/**
 * The camera's place for a seated sleeper whose head's joint is at `head`: looking at the head
 * and shoulders, so far off that they take most of the free part of the window, with the middle
 * of the picture moved to the middle of that part. `fov` is the camera's angle of view from top
 * to bottom, in degrees; `aspect` is the window's width for its height. In a window so narrow
 * that the head and shoulders would reach under what stands along its top, they are put below it.
 */
export function portrait(head: readonly [number, number, number], free: Free, fov: number, aspect = 1.6): Framing {
  const most = Math.min(1, Math.max(0.05, free.bottom - free.top));
  const half = (ACROSS * FILL * most) / (2 * aspect);
  const top = topFor(free, 0.5 - half, 0.5 + half);
  const room = Math.min(1, Math.max(0.05, free.bottom - top));
  // How tall the picture is where the sleeper sits, for the head and shoulders to fill their share of the free part.
  const tall = SUBJECT / (FILL * room);
  const away = Math.min(FARTHEST, Math.max(NEAREST, tall / (2 * Math.tan((fov * RADIANS) / 2))));
  const aim: [number, number, number] = [head[0], head[1] + ABOVE, head[2]];
  return {
    from: [
      aim[0] + away * Math.sin(ROUND * RADIANS) * Math.cos(HIGH * RADIANS),
      aim[1] + away * Math.sin(HIGH * RADIANS),
      aim[2] + away * Math.cos(ROUND * RADIANS) * Math.cos(HIGH * RADIANS)
    ],
    aim,
    shift: (top + free.bottom) / 2 - 0.5
  };
}

/**
 * The eyes: both of them and the bridge of the nose between, from nearly straight ahead and level
 * with them, through a lens three times as long as the room's own. A face looked at from an
 * arm's length is all nose; from across the room, through a long lens, it is as a portrait has it.
 */
const EYES = { subject: 0.15, round: 6, high: 2, nearest: 0.9, farthest: 4.5, lens: 3 };
/**
 * The side of the head: the ear, the temple and the hairline above them, from the sleeper's
 * right, which is the side the room's lamp is on, and a little from in front. What is looked at
 * is so far to the right of the head's joint, above it and in front of it.
 */
const SIDE = { subject: 0.31, round: -74, high: 5, nearest: 0.7, farthest: 2.6, aim: [-0.05, 0.085, 0.01] } as const;

/** A place level with what it looks at, or nearly: so far off that the subject takes its share of the free part of the window. */
function closeOn(
  aim: [number, number, number],
  subject: number,
  round: number,
  high: number,
  [nearest, farthest]: readonly [number, number],
  free: Free,
  fov: number
): Framing {
  const room = Math.min(1, Math.max(0.05, free.bottom - free.top));
  const tall = subject / (FILL * room);
  const away = Math.min(farthest, Math.max(nearest, tall / (2 * Math.tan((fov * RADIANS) / 2))));
  return {
    from: [
      aim[0] + away * Math.sin(round * RADIANS) * Math.cos(high * RADIANS),
      aim[1] + away * Math.sin(high * RADIANS),
      aim[2] + away * Math.cos(round * RADIANS) * Math.cos(high * RADIANS)
    ],
    aim,
    shift: (free.top + free.bottom) / 2 - 0.5
  };
}

/** The camera's place for the eyes of a seated sleeper: `between` is the point midway between the two of them. */
export function eyesOn(between: readonly [number, number, number], free: Free, fov: number): Framing {
  const through = longer(fov, EYES.lens);
  return {
    ...closeOn([between[0], between[1], between[2]], EYES.subject, EYES.round, EYES.high, [EYES.nearest, EYES.farthest], free, through),
    lens: EYES.lens
  };
}

/** The camera's place for the side of the head of a seated sleeper whose head's joint is at `head`. */
export function sideOn(head: readonly [number, number, number], free: Free, fov: number): Framing {
  const aim: [number, number, number] = [head[0] + SIDE.aim[0], head[1] + SIDE.aim[1], head[2] + SIDE.aim[2]];
  return closeOn(aim, SIDE.subject, SIDE.round, SIDE.high, [SIDE.nearest, SIDE.farthest], free, fov);
}

/** The camera's places: in the fitting room, and in the bedroom. The first of each is where it stands until it is asked to move. */
export const VIEWS = { studio: ['seated', 'eyes', 'side'], bedroom: ['bed', 'face', 'shoulder'] } as const;
export type Room = keyof typeof VIEWS;
export type View = (typeof VIEWS)[Room][number];
/** The room a place is in. */
export const roomOf = (view: View): Room => ((VIEWS.studio as readonly View[]).includes(view) ? 'studio' : 'bedroom');

/** A box by two of its corners: the least and the most of X, Y and Z. */
export interface Box {
  min: readonly [x: number, y: number, z: number];
  max: readonly [x: number, y: number, z: number];
}

/** Which way the face is turned in each way of lying: to the sleeper's own left as they lay on their back (+X), up, or to the right (-X). */
export const TURNED: Readonly<Record<string, -1 | 0 | 1>> = { back: 0, left: 1, right: -1, front: 1 };

/** The bed: seen from so many degrees round from the sleeper's left toward the feet, and above; how much room is left about it; how near and how far. */
const BED = { round: 28, high: 9, about: 1.08, nearest: 3.2, farthest: 5.4, above: 0.2 };
/** A head that lies on a pillow: how far its highest part is above its joint and toward the head of the bed, and how far the head and shoulders reach to each side of that, in metres. */
const LAID = { above: 0.17, back: 0.04, about: 0.3 };
/** The face: seen from the side it is turned to, a little from the feet's end and well above the bed. */
const FACE = { round: 22, high: 30, subject: 0.46, nearest: 0.9, farthest: 2.2, above: 0.04, down: 0.03 };
/** On the window's side the camera stays in the room, between the bed and the wall. */
const INSIDE = 1.6;
/** Over the shoulder: from behind the head and above it, a little to the sleeper's left, looking down the bed at a point just past the head. */
const SHOULDER = { round: -65, high: 30, away: 2.1, aim: [-0.08, 0.06, 0.16] } as const;

const off = (aim: readonly [number, number, number], away: number, round: number, high: number): [number, number, number] => [
  aim[0] + away * Math.cos(round * RADIANS) * Math.cos(high * RADIANS),
  aim[1] + away * Math.sin(high * RADIANS),
  aim[2] + away * Math.sin(round * RADIANS) * Math.cos(high * RADIANS)
];

/**
 * The camera's place for the whole bed: from the sleeper's left and a little from the foot, low,
 * so far off that the bed fills the window from side to side. `aspect` is the window's width for
 * its height. In a narrow window the camera stops short of that, and keeps the head of the bed.
 * Told where the sleeper's head's joint is, it keeps the head from under what stands along the
 * top of the window: the picture is moved down until the head is clear of it.
 */
export function bedside(mattress: Box, free: Free, fov: number, aspect: number, head?: readonly [number, number, number]): Framing {
  const long = mattress.max[2] - mattress.min[2];
  const wide = mattress.max[0] - mattress.min[0];
  // How wide the bed is as the camera sees it, and how wide the picture is a metre away.
  const across = (long * Math.cos(BED.round * RADIANS) + wide * Math.sin(BED.round * RADIANS)) * BED.about;
  const reach = 2 * Math.tan((fov * RADIANS) / 2) * aspect;
  const away = Math.min(BED.farthest, Math.max(BED.nearest, across / reach));
  // Where the bed does not fit, the picture begins at the head of it.
  const seen = (away * reach) / Math.cos(BED.round * RADIANS);
  const middle = (mattress.min[2] + mattress.max[2]) / 2;
  const aim: [number, number, number] = [
    (mattress.min[0] + mattress.max[0]) / 2,
    mattress.max[1] + BED.above,
    Math.min(middle, mattress.min[2] + 0.45 * seen)
  ];
  const from = off(aim, away, BED.round, BED.high);
  let shift = (free.top + free.bottom) / 2 - 0.5;
  const bar = free.bar;
  if (head && bar) {
    // The head lies at the far end of the bed, high in the picture and to one side of it: under the buttons, in a window that is not tall.
    const crown: [number, number, number] = [head[0], head[1] + LAID.above, head[2] - LAID.back];
    const [across, down] = seenAt(crown, from, aim, fov, aspect);
    const reach =
      LAID.about / (2 * Math.tan((fov * RADIANS) / 2) * Math.hypot(crown[0] - from[0], crown[1] - from[1], crown[2] - from[2]) * aspect);
    if (across - reach < bar.left || across + reach > bar.right) shift = Math.max(shift, Math.min(bar.bottom, free.bottom) - down);
  }
  return { from, aim, shift };
}

/**
 * The camera's place for the face of a sleeper whose head's joint is at `head`: on the side the
 * face is turned to (`turned`: 1 for +X, -1 for -X, 0 for a face turned up, which is seen from
 * +X), so far off that the head fills most of the free part of the window.
 */
export function faceOn(head: readonly [number, number, number], turned: -1 | 0 | 1, free: Free, fov: number, aspect = 1.6): Framing {
  const most = Math.min(1, Math.max(0.05, free.bottom - free.top));
  const half = (ACROSS * FILL * most) / (2 * aspect);
  const top = topFor(free, 0.5 - half, 0.5 + half);
  const room = Math.min(1, Math.max(0.05, free.bottom - top));
  const tall = FACE.subject / (FILL * room);
  const side = turned < 0 ? -1 : 1;
  const away = Math.min(side < 0 ? INSIDE : FACE.farthest, Math.max(FACE.nearest, tall / (2 * Math.tan((fov * RADIANS) / 2))));
  const aim: [number, number, number] = [head[0], head[1] + FACE.above, head[2] - FACE.down];
  return { from: off(aim, away, side < 0 ? 180 - FACE.round : FACE.round, FACE.high), aim, shift: (top + free.bottom) / 2 - 0.5 };
}

/**
 * The camera's place over the shoulder of a sleeper whose head's joint is at `head`: behind the
 * head and above it, looking down the bed toward the window, with the head at the near edge of
 * the picture.
 */
export function overShoulder(head: readonly [number, number, number], free: Free): Framing {
  const aim: [number, number, number] = [head[0] + SHOULDER.aim[0], head[1] + SHOULDER.aim[1], head[2] + SHOULDER.aim[2]];
  return { from: off(aim, SHOULDER.away, SHOULDER.round, SHOULDER.high), aim, shift: (free.top + free.bottom) / 2 - 0.5 };
}

/**
 * How far the visitor has turned the camera from the place it was put: degrees round what it
 * looks at, toward the camera's own right; degrees up over it; and how many times nearer.
 */
export interface Orbit {
  round: number;
  high: number;
  near: number;
}
/** The camera where it was put. */
export const UNTURNED: Orbit = { round: 0, high: 0, near: 1 };

/** How far the camera may be turned from one of its places. */
export interface Limits {
  /**
   * The directions it may look from, in degrees round from the foot of the bed toward the
   * sleeper's left: from which to which. A place on the sleeper's right has the same on that
   * side. Nothing: all the way round.
   */
  round: readonly [from: number, to: number] | null;
  /** Degrees above the level of what it looks at: the least and the most. */
  high: readonly [least: number, most: number];
  /** Times nearer than it was put: the least and the most. */
  near: readonly [least: number, most: number];
  /** Metres from what it looks at: never nearer than this, so that nothing is cut by the lens. */
  closest: number;
  /** Metres from what it looks at: never further than this, where the room has a wall all round. */
  farthest?: number;
  /** In the bedroom: no nearer the wall with the window than this, in the bed's X, so that no curtain hangs across the lens. */
  inside?: number;
  /**
   * Metres that what it looks at comes down by as the camera is taken as far off as it goes: a
   * camera drawn back from a sitter's head takes in the sitter, and not the air over them.
   */
  drops?: number;
  /**
   * Metres that what it looks at comes down by as the camera is brought as near as it goes: a camera brought close to a
   * cage looks at the rat lying in it, and not at the lid over it.
   */
  sinks?: number;
}

/** The fitting room's wall is a circle, a little under six metres across the floor from the stool at its nearest. */
const ALL_ROUND = { round: null, high: [-10, 55], near: [0.6, 1.7], closest: 0.45, farthest: 5.6 } as const;
/**
 * The limits of each place. In the fitting room the camera goes all the way round: the room is
 * the same on every side. In the bedroom it stays on the side the room was built to be seen from,
 * and clear of the lamp by the pillow.
 */
export const LIMITS: Readonly<Record<View, Limits>> = {
  seated: { ...ALL_ROUND, near: [0.45, 1.7], drops: 0.6 },
  eyes: { ...ALL_ROUND, closest: 0.75 },
  side: ALL_ROUND,
  bed: { round: [22, 96], high: [3, 45], near: [0.75, 1.5], closest: 1.5 },
  face: { round: [18, 86], high: [8, 75], near: [0.7, 2.2], closest: 0.42, inside: -1.3 },
  shoulder: { round: [124, 192], high: [12, 62], near: [0.75, 1.4], closest: 0.9 }
};

const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));
/** Where a camera stands from what it looks at: how far, how many degrees round from +Z toward +X, and how many degrees above the level. */
const standing = (framing: Framing): { away: number; round: number; high: number } => {
  const [x, y, z] = [framing.from[0] - framing.aim[0], framing.from[1] - framing.aim[1], framing.from[2] - framing.aim[2]];
  const away = Math.hypot(x, y, z) || 1;
  return { away, round: Math.atan2(x, z) / RADIANS, high: Math.asin(within(y / away, -1, 1)) / RADIANS };
};

/** An orbit kept within the limits of the place it turns from: it stops at each of them. */
export function held(orbit: Orbit, framing: Framing, limits: Limits): Orbit {
  const { away, round, high } = standing(framing);
  let turn = ((((orbit.round + 180) % 360) + 360) % 360) - 180;
  if (limits.round) {
    // On the sleeper's right the same limits are the other way round.
    const [from, to] = round < 0 ? [-limits.round[1], -limits.round[0]] : limits.round;
    turn = within(orbit.round, Math.min(0, from - round), Math.max(0, to - round));
  }
  return {
    round: turn,
    high: within(orbit.high, Math.min(0, limits.high[0] - high), Math.max(0, limits.high[1] - high)),
    near: within(
      orbit.near,
      Math.min(1, Math.max(limits.near[0], away / (limits.farthest ?? Infinity))),
      Math.max(1, Math.min(limits.near[1], away / limits.closest))
    )
  };
}

/**
 * A framing as the visitor has turned it: the camera goes round what it looks at and up over
 * it, and nearer to it, and what it looks at stays where it was in the picture.
 */
export function turned(framing: Framing, orbit: Orbit, limits?: Limits): Framing {
  if (orbit.round === 0 && orbit.high === 0 && orbit.near === 1) return framing;
  const { away, round, high } = standing(framing);
  const [far, about, over] = [away / orbit.near, (round + orbit.round) * RADIANS, (high + orbit.high) * RADIANS];
  const from: [number, number, number] = [
    framing.aim[0] + far * Math.sin(about) * Math.cos(over),
    framing.aim[1] + far * Math.sin(over),
    framing.aim[2] + far * Math.cos(about) * Math.cos(over)
  ];
  // A camera that would stand beyond the window's wall stops short of it, on the line it looks along.
  if (limits?.inside !== undefined && from[0] < limits.inside && framing.aim[0] > limits.inside) {
    const share = (framing.aim[0] - limits.inside) / (framing.aim[0] - from[0]);
    for (const axis of [0, 1, 2] as const) from[axis] = framing.aim[axis] + (from[axis] - framing.aim[axis]) * share;
  }
  // Drawn back, the camera comes down with what it looks at, by as much as it has been drawn back of all it can be;
  // where what it looks at sinks, brought nearer, by as much as it has been brought nearer of all it can be.
  const down =
    limits?.drops && orbit.near < 1
      ? (limits.drops * (1 / orbit.near - 1)) / (1 / limits.near[0] - 1)
      : limits?.sinks && orbit.near > 1
        ? limits.sinks * Math.min(1, (orbit.near - 1) / (limits.near[1] - 1))
        : 0;
  return { ...framing, from: [from[0], from[1] - down, from[2]], aim: [framing.aim[0], framing.aim[1] - down, framing.aim[2]] };
}

/**
 * A framing part of the way from one to another: `by` from 0 (the first) to 1 (the second). What
 * the camera looks at goes straight from the one to the other, and the camera goes round it the
 * short way, keeping its distance: a camera sent from behind a head to in front of it does not
 * pass through the head.
 */
export function between(one: Framing, other: Framing, by: number): Framing {
  const mix = (a: number, b: number): number => a + (b - a) * by;
  const [was, will] = [standing(one), standing(other)];
  const aim: [number, number, number] = [mix(one.aim[0], other.aim[0]), mix(one.aim[1], other.aim[1]), mix(one.aim[2], other.aim[2])];
  const round = (was.round + (((((will.round - was.round) % 360) + 540) % 360) - 180) * by) * RADIANS;
  const high = mix(was.high, will.high) * RADIANS;
  const away = mix(was.away, will.away);
  return {
    from: [
      aim[0] + away * Math.sin(round) * Math.cos(high),
      aim[1] + away * Math.sin(high),
      aim[2] + away * Math.cos(round) * Math.cos(high)
    ],
    aim,
    shift: mix(one.shift, other.shift),
    // On the way from one lens to another the picture grows or shrinks evenly.
    ...(one.lens || other.lens ? { lens: mix(one.lens ?? 1, other.lens ?? 1) } : {})
  };
}

/** How far apart two framings are, at most: in metres, or in shares of the window's height. */
export function apart(one: Framing, other: Framing): number {
  return Math.max(
    Math.abs(one.shift - other.shift),
    ...one.from.map((value, place) => Math.abs(value - other.from[place]!)),
    ...one.aim.map((value, place) => Math.abs(value - other.aim[place]!))
  );
}
