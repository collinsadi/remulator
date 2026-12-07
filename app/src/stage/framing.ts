// Where the camera stands. In the fitting room it looks at the sleeper's head and shoulders, and
// puts them in the part of the window that nothing covers: the traces take the lower part of it,
// and a face behind them is no face at all.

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
