// The light of a night, by the clock. A bedroom's window lets in whatever is in the sky: the moon
// while the sun is down, the grey that comes before the sun, and then the sun. Where each stands
// and how bright the sky is are worked out from the hour and from nothing else, so that the same
// moment of a night is always lit the same.
//
// The room is somewhere a long way from the equator, on a night when day and night are equally
// long and the moon is full: the moon is then where the sun was twelve hours before. The window
// looks toward the equator, which is where both pass at their highest, and the head of the bed is
// to the east. So the moon comes up beyond the head of the bed, its light falls across the foot
// of the bed first, and it reaches the pillow in the small hours.
//
// Axes are the bedroom's: X to the sleeper's left as they lie on their back, Y up, Z toward the
// feet. The window is in the wall on the sleeper's right, at -X.

const RADIANS = Math.PI / 180;

/** How far the room is from the equator, in degrees, and the hour at which the sun is highest. */
export const LATITUDE = 50;
export const NOON = 12.5;

/** Linear red, green and blue. */
export type Colour = [red: number, green: number, blue: number];

export interface Daylight {
  /** How high the sun is above the horizon, in degrees: below it by night. */
  sun: number;
  /** The way to the sun while it is up and to the moon while it is not: a unit vector. */
  toward: [x: number, y: number, z: number];
  /** What comes straight from it through the window. */
  beam: { colour: Colour; strength: number };
  /** What the rest of the sky sends through the window, and what the window is seen to be filled with. */
  sky: { colour: Colour; strength: number };
  /** How long the lens stays open: longer by night, as an eye opens to the dark. */
  exposure: number;
}

/** The moon's light, the sun's as it comes up and as it is by day, and how strong each beam is at its fullest. */
const MOON: Colour = [0.56, 0.7, 1];
const SUN_LOW: Colour = [1, 0.5, 0.26];
const SUN_HIGH: Colour = [1, 0.93, 0.84];
const MOON_STRENGTH = 1.5;
const SUN_STRENGTH = 9;

/** The sky by how high the sun is, in degrees: its colour, how strong its light is, and how long the lens stays open for it. */
const SKY: readonly (readonly [sun: number, colour: Colour, strength: number, exposure: number])[] = [
  [-18, [0.2, 0.3, 0.62], 0.05, 1.7],
  [-12, [0.22, 0.32, 0.62], 0.07, 1.7],
  [-6, [0.36, 0.44, 0.6], 0.6, 1.45],
  [-2, [0.56, 0.6, 0.7], 1, 1.2],
  [2, [0.8, 0.8, 0.82], 1.3, 1.05],
  [8, [0.84, 0.9, 1], 1.9, 0.95]
];

const within = (value: number): number => Math.min(1, Math.max(0, value));
/** From 0 below `from` to 1 above `to`, with no corner at either. */
const eased = (from: number, to: number, value: number): number => {
  const share = within((value - from) / (to - from));
  return share * share * (3 - 2 * share);
};
const mixed = (one: Colour, other: Colour, by: number): Colour => [
  one[0] + (other[0] - one[0]) * by,
  one[1] + (other[1] - one[1]) * by,
  one[2] + (other[2] - one[2]) * by
];

/** The light through the window at an hour of the day, counted from midnight: 23.5 is half past eleven at night. */
export function daylightAt(hour: number): Daylight {
  const angle = (hour - NOON) * 15 * RADIANS;
  const high = Math.cos(LATITUDE * RADIANS) * Math.cos(angle);
  const sun = Math.asin(high) / RADIANS;
  // The way to the sun: toward the window's side while it is up, east before noon and west after.
  const toSun: [number, number, number] = [-Math.sin(LATITUDE * RADIANS) * Math.cos(angle), high, Math.sin(angle)];
  const up = sun > 0;

  // The two skies the sun's height lies between, and how far it is from the one to the other.
  let key = 0;
  while (key + 2 < SKY.length && sun >= SKY[key + 1]![0]) key += 1;
  const from = SKY[key]!;
  const to = SKY[key + 1]!;
  const by = eased(from[0], to[0], sun);

  // The full moon is as high as the sun is low. It pales as the sky lightens, and is gone before the sun is up.
  const moon = MOON_STRENGTH * eased(2, 14, -sun) * (1 - eased(-12, -5, sun));
  return {
    sun,
    toward: up ? toSun : [-toSun[0], -toSun[1], -toSun[2]],
    beam: up
      ? { colour: mixed(SUN_LOW, SUN_HIGH, eased(0, 20, sun)), strength: SUN_STRENGTH * eased(0, 10, sun) }
      : { colour: MOON, strength: moon },
    sky: { colour: mixed(from[1], to[1], by), strength: from[2] + (to[2] - from[2]) * by },
    exposure: from[3] + (to[3] - from[3]) * by
  };
}

/**
 * A face looked at from close is what the lens is set for. In a dark room a face is all but lost
 * at the opening that suits the room: the lens opens up to so much further, in full where the
 * room's own opening is at its widest, by night, and not at all by day. And a dark face on a
 * white pillow is lost at the opening that suits the pillow, at any hour: the lens opens up to
 * so much further again for the darkest skin, and not at all for the palest.
 */
const FACE_OPENS = { night: 0.45, dark: 0.55 };
const NIGHT_LENS = 1.7;
const DAY_LENS = 1;
/** What the palest skin and the darkest give back of the light that falls on them, as a share: between these a face is so dark. */
const SKIN = { pale: 0.35, dark: 0.06 };

/**
 * How many times longer the lens stays open for a face looked at from close, in a room that is
 * itself given `exposure`. `skin` is how light the face is: the share of the light it gives back.
 * A face of which that is not known is taken for a pale one.
 */
export function openedFor(exposure: number, skin: number | null = null): number {
  const night = within((exposure - DAY_LENS) / (NIGHT_LENS - DAY_LENS));
  const dark = skin === null ? 0 : within((SKIN.pale - skin) / (SKIN.pale - SKIN.dark));
  return 1 + FACE_OPENS.night * night + FACE_OPENS.dark * dark;
}

/** For how many seconds after lights-out the bedside lamp is still fully on, and how many more it takes to go out. */
export const LAMP = { on: 3, fades: 5 };

/**
 * How far on the bedside lamp is, from 0 to 1, so many seconds after lights-out. A night begins
 * with the lamp on, as an evening ends, and the lamp goes out as the night gets under way.
 */
export function lampAt(since: number): number {
  return 1 - eased(LAMP.on, LAMP.on + LAMP.fades, since);
}
