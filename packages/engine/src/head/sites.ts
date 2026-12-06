// The standard electrode sites, generated on a sphere.
//
// A site is a direction from the centre of the head: a unit vector. Frame: +X toward the subject's
// left ear, +Y up (toward the vertex), +Z forward (toward the nose).
//
// The sites are built the way the 10-20 system and its 10-10 extension are defined, by fractions
// of arcs over the head (Oostenveld and Praamstra 2001 describe the construction), on a sphere:
//
//   The midline arc runs from the nasion over the vertex to the inion. In tenths of its length:
//   Nz, Fpz, AFz, Fz, FCz, Cz, CPz, Pz, POz, Oz, Iz.
//
//   The coronal arc runs from the left preauricular point over the vertex to the right one. In
//   tenths: LPA, T7, C5, C3, C1, Cz, C2, C4, C6, T8, RPA.
//
//   The ring through Fpz, T7, Oz and T8. From Fpz round the left side to Oz, in tenths of that
//   half: Fpz, Fp1, AF7, F7, FT7, T7, TP7, P7, PO7, O1, Oz. The right side mirrors it.
//
//   The rows between. Each is the circle through a ring site, the midline site of the same row
//   and the ring site on the other side (F7, Fz, F8), and its sites divide each half of that
//   circle equally: F7, F5, F3, F1, Fz. The rows are AF, F, FC, C, CP, P and PO.
//
//   The lower ring, a tenth of the midline arc below the first: it passes through the nasion,
//   the preauricular points and the inion, and carries F9, FT9, T9, TP9 and P9 below F7, FT7, T7,
//   TP7 and P7. On this sphere T9 and T10 are the preauricular points themselves.
//
// The sphere is the usual idealisation in which Fpz, T7, Oz and T8 lie on the equator, 90 degrees
// from Cz. A tenth of the midline arc is then 22.5 degrees, and the nasion, the inion and the
// preauricular points are 112.5 degrees from Cz, below the equator.
//
// TP9 and TP10 are on the lower ring, 18 degrees behind the preauricular points and straight below
// TP7 and TP8: below the equator and behind the ears, on the upper part of the mastoid bone.
//
// M1 and M2, the mastoid electrodes of a sleep recording, are not part of the 10-10 system. They
// are placed on the meridian of TP9 and TP10, a further 12.5 degrees from the vertex (125 degrees
// from Cz), which is 20 mm below TP9 on a head 57.6 cm round: on the mastoid process, behind the
// lobe of the ear. The template of realistic positions that MNE-Python ships as colin27_1005 puts
// its M1 25 mm behind and 20 mm below its left preauricular point, 22 mm under its TP9; this
// placement follows it.

import { acos, cos, PI, sin } from '../core/maths.ts';
import { head as hp } from '../params/head.ts';
import { add, cross, dot, scale, subtract, unit } from './vector.ts';
import type { Vec3 } from './vector.ts';

export type { Vec3 } from './vector.ts';

const RADIANS_PER_DEGREE = PI / 180;

/** The angle from the vertex to the nasion, in degrees, when Fpz, T7, Oz and T8 lie on the equator. */
export const NASION_ANGLE = hp.nasionAngle;

/** How far the mastoid electrodes lie below TP9 and TP10, in degrees of arc from the vertex. */
export const MASTOID_DROP = hp.mastoidDrop;

export const SITE_NAMES = [
  'Nz',
  'Fpz',
  'AFz',
  'Fz',
  'FCz',
  'Cz',
  'CPz',
  'Pz',
  'POz',
  'Oz',
  'Iz',
  'Fp1',
  'Fp2',
  'AF7',
  'AF3',
  'AF4',
  'AF8',
  'F7',
  'F5',
  'F3',
  'F1',
  'F2',
  'F4',
  'F6',
  'F8',
  'FT7',
  'FC5',
  'FC3',
  'FC1',
  'FC2',
  'FC4',
  'FC6',
  'FT8',
  'T7',
  'C5',
  'C3',
  'C1',
  'C2',
  'C4',
  'C6',
  'T8',
  'TP7',
  'CP5',
  'CP3',
  'CP1',
  'CP2',
  'CP4',
  'CP6',
  'TP8',
  'P7',
  'P5',
  'P3',
  'P1',
  'P2',
  'P4',
  'P6',
  'P8',
  'PO7',
  'PO3',
  'PO4',
  'PO8',
  'O1',
  'O2',
  'F9',
  'F10',
  'FT9',
  'FT10',
  'T9',
  'T10',
  'TP9',
  'TP10',
  'P9',
  'P10',
  'LPA',
  'RPA',
  'M1',
  'M2'
] as const;

export type SiteName = (typeof SITE_NAMES)[number];

// The cosine of an angle in degrees. The angle is first brought to within 45 degrees of a
// quarter turn, so the cosine of 90 degrees is exactly zero and that of 180 exactly -1.
function cosDegrees(angle: number): number {
  const quarters = Math.round(angle / 90);
  const rest = (angle - 90 * quarters) * RADIANS_PER_DEGREE;
  const quadrant = quarters - 4 * Math.floor(quarters / 4);
  const value = quadrant === 0 ? cos(rest) : quadrant === 1 ? -sin(rest) : quadrant === 2 ? -cos(rest) : sin(rest);
  return value + 0;
}

function sinDegrees(angle: number): number {
  return cosDegrees(angle - 90);
}

// A direction from two angles in degrees: `polar` from the vertex, and `azimuth` round the
// vertical axis, from the front toward the left ear.
function fromAngles(polar: number, azimuth: number): Vec3 {
  const ring = sinDegrees(polar);
  return [ring * sinDegrees(azimuth) + 0, cosDegrees(polar), ring * cosDegrees(azimuth) + 0];
}

// The point a fraction of the way from `side` to `middle` along the circle through `side`,
// `middle` and the mirror image of `side` in the midline plane.
function alongRow(side: Vec3, middle: Vec3, fraction: number): Vec3 {
  const mirror: Vec3 = [-side[0], side[1], side[2]];
  const normal = unit(cross(subtract(mirror, side), subtract(middle, side)));
  const centre = scale(normal, dot(normal, side));
  const fromSide = subtract(side, centre);
  const fromMiddle = subtract(middle, centre);
  const angle = acos(dot(fromSide, fromMiddle) / dot(fromSide, fromSide));
  const weightSide = sin((1 - fraction) * angle) / sin(angle);
  const weightMiddle = sin(fraction * angle) / sin(angle);
  return unit(add(centre, add(scale(fromSide, weightSide), scale(fromMiddle, weightMiddle))));
}

// Each row between the Fp row and the O row: where it meets the ring (degrees round from the
// front), where it meets the midline (tenths of the midline arc in front of the vertex), and its
// sites on the left with their fractions of the way from the ring to the midline.
const ROWS: readonly { ring: number; midline: number; sites: readonly (readonly [string, number])[] }[] = [
  { ring: 36, midline: 3, sites: [['AF3', 0.5]] },
  {
    ring: 54,
    midline: 2,
    sites: [
      ['F5', 0.25],
      ['F3', 0.5],
      ['F1', 0.75]
    ]
  },
  {
    ring: 72,
    midline: 1,
    sites: [
      ['FC5', 0.25],
      ['FC3', 0.5],
      ['FC1', 0.75]
    ]
  },
  {
    ring: 90,
    midline: 0,
    sites: [
      ['C5', 0.25],
      ['C3', 0.5],
      ['C1', 0.75]
    ]
  },
  {
    ring: 108,
    midline: -1,
    sites: [
      ['CP5', 0.25],
      ['CP3', 0.5],
      ['CP1', 0.75]
    ]
  },
  {
    ring: 126,
    midline: -2,
    sites: [
      ['P5', 0.25],
      ['P3', 0.5],
      ['P1', 0.75]
    ]
  },
  { ring: 144, midline: -3, sites: [['PO3', 0.5]] }
];

const MIDLINE: readonly (readonly [string, number])[] = [
  ['Nz', 5],
  ['Fpz', 4],
  ['AFz', 3],
  ['Fz', 2],
  ['FCz', 1],
  ['Cz', 0],
  ['CPz', -1],
  ['Pz', -2],
  ['POz', -3],
  ['Oz', -4],
  ['Iz', -5]
];

// Left sites of the ring and of the lower ring, with their angle round from the front.
const RING: readonly (readonly [string, number])[] = [
  ['Fp1', 18],
  ['AF7', 36],
  ['F7', 54],
  ['FT7', 72],
  ['T7', 90],
  ['TP7', 108],
  ['P7', 126],
  ['PO7', 144],
  ['O1', 162]
];

const LOWER_RING: readonly (readonly [string, number])[] = [
  ['F9', 54],
  ['FT9', 72],
  ['T9', 90],
  ['TP9', 108],
  ['P9', 126],
  ['LPA', 90]
];

// The name of the site that mirrors a left one: the next number up, and R for L.
function mirrorName(left: string): string {
  if (left === 'LPA') return 'RPA';
  const digits = left.search(/[0-9]+$/);
  return left.slice(0, digits) + String(Number(left.slice(digits)) + 1);
}

/**
 * The direction of every named site.
 *
 * `nasionAngle` is the angle from the vertex to the nasion in degrees, a tenth of the midline arc
 * being a fifth of it. The default puts Fpz, T7, Oz and T8 on the equator. Other values give the
 * other spherical conventions in use, for comparison with them: 90 puts the nasion, the inion and
 * the preauricular points on the equator, and 115 gives the steps of 23 degrees of some cap makers.
 */
export function siteDirections(nasionAngle: number = NASION_ANGLE): Readonly<Record<SiteName, Vec3>> {
  if (!(nasionAngle >= 45 && nasionAngle <= 135)) throw new RangeError('The nasion lies between 45 and 135 degrees from the vertex.');
  const tenth = nasionAngle / 5;
  const ringPolar = 4 * tenth;
  const found = new Map<string, Vec3>();
  const addPair = (name: string, left: Vec3): void => {
    found.set(name, left);
    found.set(mirrorName(name), [-left[0] + 0, left[1], left[2]]);
  };
  const onMidline = (tenths: number): Vec3 => fromAngles(Math.abs(tenths) * tenth, tenths >= 0 ? 0 : 180);

  for (const [name, tenths] of MIDLINE) found.set(name, onMidline(tenths));
  for (const [name, azimuth] of RING) addPair(name, fromAngles(ringPolar, azimuth));
  for (const [name, azimuth] of LOWER_RING) addPair(name, fromAngles(nasionAngle, azimuth));
  for (const row of ROWS) {
    const side = fromAngles(ringPolar, row.ring);
    const middle = onMidline(row.midline);
    for (const [name, fraction] of row.sites) addPair(name, alongRow(side, middle, fraction));
  }
  addPair('M1', fromAngles(nasionAngle + MASTOID_DROP, 108));

  const directions = {} as Record<SiteName, Vec3>;
  for (const name of SITE_NAMES) {
    const direction = found.get(name);
    if (direction === undefined) throw new Error(`The site ${name} was not built.`);
    directions[name] = direction;
  }
  return directions;
}

const DIRECTIONS = siteDirections();

/** The direction of one named site, as a unit vector. */
export function siteDirection(name: SiteName): Vec3 {
  return DIRECTIONS[name];
}

/**
 * A scalp point moved along the scalp, as a direction.
 *
 * `upMm` moves it toward the vertex along its meridian. `rightMm` moves it at right angles to
 * that, along the level circle through it, clockwise seen from above: toward the subject's right
 * on the front of the head, toward the left on the back, forward on the left side, backward on the
 * right side. A band that has slipped round the head moves all its sites by one `rightMm`; a band
 * that rides up moves them by one `upMm`.
 *
 * Both are distances over the scalp in millimetres, on a head of `scalpRadius` metres. The point
 * moves along the great circle that leaves it in the direction of the two combined, by their
 * combined length. At the vertex itself, where every way is down, right is the subject's right and
 * up is backward: what both become as a site on the forehead climbs to the vertex.
 */
export function offsetAlongScalp(direction: Vec3, rightMm: number, upMm: number, scalpRadius: number): Vec3 {
  if (!(scalpRadius > 0)) throw new RangeError('A scalp radius must be positive.');
  const from = unit(direction);
  const distance = Math.sqrt(rightMm * rightMm + upMm * upMm);
  if (distance === 0) return from;
  const level = Math.sqrt(from[0] * from[0] + from[2] * from[2]);
  const right: Vec3 = level > 0 ? [-from[2] / level, 0, from[0] / level] : [-1, 0, 0];
  const up: Vec3 = level > 0 ? [(-from[0] * from[1]) / level, level, (-from[2] * from[1]) / level] : [0, 0, -from[1]];
  const along = add(scale(right, rightMm / distance), scale(up, upMm / distance));
  const arc = (distance * 0.001) / scalpRadius;
  return unit(add(scale(from, cos(arc)), scale(along, sin(arc))));
}

/** A named site moved along the scalp. See `offsetAlongScalp`. */
export function siteWithOffset(name: SiteName, rightMm: number, upMm: number, scalpRadius: number): Vec3 {
  return offsetAlongScalp(siteDirection(name), rightMm, upMm, scalpRadius);
}

// ---------------------------------------------------------------- the eyes

/** Radius of an eyeball in metres: an adult eye is about 24 mm across. */
export const EYE_RADIUS = hp.eyeRadius;

/** Distance between the centres of the two eyeballs in metres. */
export const EYE_SEPARATION = hp.eyeSeparation;

/** How far to the side of the centre of its eye an outer canthus lies, in metres. */
export const CANTHUS_FROM_EYE_CENTRE = hp.canthusFromEyeCentre;

/** How far from an outer canthus an eye electrode sits, in millimetres, each way. */
export const EYE_ELECTRODE_OFFSET_MM = hp.eyeElectrodeOffsetMm;

export interface Eyes {
  /** Centres of the eyeballs: positions in metres. */
  readonly leftCentre: Vec3;
  readonly rightCentre: Vec3;
  /** The outer corners of the eyes: directions. */
  readonly leftCanthus: Vec3;
  readonly rightCanthus: Vec3;
  /** E1: 1 cm below and 1 cm to the side of the left outer canthus. A direction. */
  readonly e1: Vec3;
  /** E2: 1 cm above and 1 cm to the side of the right outer canthus. A direction. */
  readonly e2: Vec3;
}

/**
 * Where the eyes, their outer corners and the two eye electrodes of a sleep recording are, on a
 * head of the given scalp radius in metres.
 *
 * Assumed, as a sphere has no face:
 *   Both eyes are at the height of the nasion.
 *   The centre of each eyeball is `EYE_SEPARATION` / 2 to its side of the midline, and so deep
 *   that the eyeball just touches the surface of the sphere from inside: `EYE_RADIUS` in from
 *   the scalp.
 *   Each outer canthus is on the surface, at the same height, `CANTHUS_FROM_EYE_CENTRE` further
 *   to the side than the centre of its eye.
 *   The electrodes are moved from the canthi along the scalp: see `offsetAlongScalp`.
 * The sizes are those of an adult and do not change with the size of the head.
 */
export function eyes(scalpRadius: number): Eyes {
  const height = scalpRadius * cosDegrees(NASION_ANGLE);
  const side = EYE_SEPARATION / 2;
  const depth = scalpRadius - EYE_RADIUS;
  const forwardSquared = depth * depth - side * side - height * height;
  const canthusSide = side + CANTHUS_FROM_EYE_CENTRE;
  const canthusForwardSquared = scalpRadius * scalpRadius - canthusSide * canthusSide - height * height;
  if (!(forwardSquared > 0 && canthusForwardSquared > 0)) throw new RangeError('The head is too small to hold the eyes.');
  const forward = Math.sqrt(forwardSquared);
  const canthusForward = Math.sqrt(canthusForwardSquared);
  const leftCanthus = unit([canthusSide, height, canthusForward]);
  const rightCanthus = unit([-canthusSide, height, canthusForward]);
  return {
    leftCentre: [side, height, forward],
    rightCentre: [-side, height, forward],
    leftCanthus,
    rightCanthus,
    e1: offsetAlongScalp(leftCanthus, -EYE_ELECTRODE_OFFSET_MM, -EYE_ELECTRODE_OFFSET_MM, scalpRadius),
    e2: offsetAlongScalp(rightCanthus, EYE_ELECTRODE_OFFSET_MM, EYE_ELECTRODE_OFFSET_MM, scalpRadius)
  };
}
