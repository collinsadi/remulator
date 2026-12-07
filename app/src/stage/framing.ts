// Where the camera stands. In the fitting room it looks at the sleeper's head and shoulders, and
// puts them in the part of the window that nothing covers: the traces take the lower part of it,
// and a face behind them is no face at all. In the bedroom it has three places: one for the
// whole bed, one for the face, and one over the sleeper's shoulder, down the bed to the window.
//
// The bedroom's axes are those a lying sleeper is set down in: the top of the mattress at Y = 0,
// the head's joint over the origin, the feet toward +Z, the sleeper's left toward +X. The window
// and the lamp are at -X, so the bed is looked at from +X, with the light beyond it.

/** The part of the window that nothing covers, as shares of its height: where it begins and where it ends, from the top. */
export interface Free {
  top: number;
  bottom: number;
}

/** A place for the camera: where it stands, what it looks at, and how far down the window the middle of its picture is put. */
export interface Framing {
  from: [x: number, y: number, z: number];
  aim: [x: number, y: number, z: number];
  /** As a share of the window's height: nothing puts the middle of the picture at the middle of the window, less than nothing above it. */
  shift: number;
}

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
 * to bottom, in degrees.
 */
export function portrait(head: readonly [number, number, number], free: Free, fov: number): Framing {
  const room = Math.min(1, Math.max(0.05, free.bottom - free.top));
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
    shift: (free.top + free.bottom) / 2 - 0.5
  };
}

/** The camera's places in the bedroom. */
export const VIEWS = ['bed', 'face', 'shoulder'] as const;
export type View = (typeof VIEWS)[number];

/** A box by two of its corners: the least and the most of X, Y and Z. */
export interface Box {
  min: readonly [x: number, y: number, z: number];
  max: readonly [x: number, y: number, z: number];
}

/** Which way the face is turned in each way of lying: to the sleeper's own left as they lay on their back (+X), up, or to the right (-X). */
export const TURNED: Readonly<Record<string, -1 | 0 | 1>> = { back: 0, left: 1, right: -1, front: 1 };

/** The bed: seen from so many degrees round from the sleeper's left toward the feet, and above; how much room is left about it; how near and how far. */
const BED = { round: 28, high: 9, about: 1.08, nearest: 3.2, farthest: 5.4, above: 0.2 };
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
 */
export function bedside(mattress: Box, free: Free, fov: number, aspect: number): Framing {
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
  return { from: off(aim, away, BED.round, BED.high), aim, shift: (free.top + free.bottom) / 2 - 0.5 };
}

/**
 * The camera's place for the face of a sleeper whose head's joint is at `head`: on the side the
 * face is turned to (`turned`: 1 for +X, -1 for -X, 0 for a face turned up, which is seen from
 * +X), so far off that the head fills most of the free part of the window.
 */
export function faceOn(head: readonly [number, number, number], turned: -1 | 0 | 1, free: Free, fov: number): Framing {
  const room = Math.min(1, Math.max(0.05, free.bottom - free.top));
  const tall = FACE.subject / (FILL * room);
  const side = turned < 0 ? -1 : 1;
  const away = Math.min(side < 0 ? INSIDE : FACE.farthest, Math.max(FACE.nearest, tall / (2 * Math.tan((fov * RADIANS) / 2))));
  const aim: [number, number, number] = [head[0], head[1] + FACE.above, head[2] - FACE.down];
  return { from: off(aim, away, side < 0 ? 180 - FACE.round : FACE.round, FACE.high), aim, shift: (free.top + free.bottom) / 2 - 0.5 };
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

/** A framing part of the way from one to another: `by` from 0 (the first) to 1 (the second). */
export function between(one: Framing, other: Framing, by: number): Framing {
  const mix = (a: number, b: number): number => a + (b - a) * by;
  return {
    from: [mix(one.from[0], other.from[0]), mix(one.from[1], other.from[1]), mix(one.from[2], other.from[2])],
    aim: [mix(one.aim[0], other.aim[0]), mix(one.aim[1], other.aim[1]), mix(one.aim[2], other.aim[2])],
    shift: mix(one.shift, other.shift)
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
