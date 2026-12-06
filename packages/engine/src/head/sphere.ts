// The head as a volume conductor: the potential a current dipole raises on the scalp.
//
// The head is a set of concentric spherical shells, each of one conductivity: brain, cerebrospinal
// fluid, skull and scalp. Two solutions are given.
//
//   shellPotential        a dipole inside the innermost shell, by the exact series for the shells.
//   homogeneousPotential  a dipole anywhere inside a sphere of one conductivity, in closed form. It
//                         stands for sources outside the skull (the eyes, the scalp muscles), with
//                         the conductivity of the scalp.
//
// Units: metres, siemens per metre, ampere-metres, volts. Frame: origin at the centre of the
// sphere, +X toward the subject's left ear, +Y up, +Z forward. The formulas, where each comes from
// and how each was checked are in docs/science/head-model.md.

import { PI, TAU } from '../core/maths.ts';
import { head as hp } from '../params/head.ts';
import { dot, length, unit } from './vector.ts';
import type { Vec3 } from './vector.ts';

export type { Vec3 } from './vector.ts';

export interface Shell {
  /** Outer radius as a fraction of the scalp radius. The outermost shell has 1. */
  readonly relativeRadius: number;
  /** Conductivity in siemens per metre. */
  readonly conductivity: number;
}

/** Brain, cerebrospinal fluid, skull and scalp: the default shells of MNE-Python's sphere model. */
export const DEFAULT_SHELLS: readonly Shell[] = [
  { relativeRadius: hp.brainRadius, conductivity: hp.brainConductivity },
  { relativeRadius: hp.fluidRadius, conductivity: hp.fluidConductivity },
  { relativeRadius: hp.skullRadius, conductivity: hp.skullConductivity },
  { relativeRadius: 1.0, conductivity: hp.scalpConductivity }
];

/**
 * The series stops once everything left out is surely below this fraction of the bound of its
 * first term. See `seriesOrders`.
 */
export const SERIES_TOLERANCE = 1e-12;

/** A head whose series would need more orders than this, for a dipole in its innermost shell, is refused. */
export const SERIES_ORDER_LIMIT = 5000;

/**
 * A lead-field entry, in volts per ampere-metre, times a dipole moment in nanoampere-metres is a
 * potential in nanovolts. Times this as well, it is in microvolts.
 */
export const MICROVOLTS_PER_NANOVOLT = 1e-3;

export interface HeadOptions {
  /** Innermost first. Default: `DEFAULT_SHELLS`. */
  readonly shells?: readonly Shell[];
  /** Default: `SERIES_TOLERANCE`. */
  readonly tolerance?: number;
}

export interface Head {
  /** Radius of the scalp, the outer surface, in metres. */
  readonly scalpRadius: number;
  /** Outer radius of the innermost shell in metres. A dipole of the shell series lies inside it. */
  readonly brainRadius: number;
  /** Conductivity of the outermost shell, in siemens per metre. */
  readonly scalpConductivity: number;
  /** Innermost first. */
  readonly shells: readonly Shell[];
  readonly tolerance: number;
  /**
   * The coefficient of each order of the series, at index 1 to `orders`: the factor by which the
   * shells change that order's term of a sphere made of scalp alone. Index 0 is unused.
   */
  readonly coefficients: Float64Array;
  /**
   * The cap on the terms of the series: the number a dipole on the boundary of the innermost shell
   * would need. No dipole inside it needs more.
   */
  readonly orders: number;
  /** The largest coefficient in size, over every order up to `SERIES_ORDER_LIMIT`. */
  readonly largestCoefficient: number;
}

export interface Dipole {
  /** In metres. */
  readonly position: Vec3;
  /** A unit vector, for a lead field in volts per ampere-metre. */
  readonly orientation: Vec3;
}

/** Which solution a lead field uses: the shell series, or the one-conductivity sphere of scalp. */
export type Conductor = 'shells' | 'homogeneous';

export interface LeadField {
  readonly electrodes: number;
  readonly dipoles: number;
  /**
   * Volts per ampere-metre. The potential at electrode e from dipole d is at `e * dipoles + d`.
   * No reference is taken: the values are potentials whose mean over the whole scalp is zero.
   */
  readonly values: Float64Array;
}

/** The scalp radius of a head, from its circumference: the radius of a circle that long. */
export function scalpRadiusOf(circumference: number): number {
  return circumference / TAU;
}

/**
 * The coefficient of each order, 1 to `orders`, for a dipole in the innermost shell.
 *
 * Within a shell, the part of the potential of order n is A r^n + B r^-(n+1). Take the pair
 * (u, v) = (A r^(2n+1), B) at the radius r: the two parts, each times r^(n+1). No current leaves the
 * scalp, so there u : v = n + 1 : n. Going inward, u shrinks by (inner radius / outer radius)^(2n+1)
 * across a shell, and at a boundary the continuity of the potential and of the radial current
 * turns the pair by a 2 by 2 matrix that depends on the ratio of the two conductivities. In the
 * innermost shell v must be the strength of the source, which fixes the scale: the coefficient
 * is n / v. Every factor is at most 1 in size or a small polynomial in n, so nothing overflows.
 */
export function shellCoefficients(shells: readonly Shell[], orders: number): Float64Array {
  const boundaries = shells.length - 1;
  const conductivityRatio = new Float64Array(boundaries);
  const radiusRatioSquared = new Float64Array(boundaries);
  const radiusPower = new Float64Array(boundaries);
  for (let j = 0; j < boundaries; j += 1) {
    const inner = shells[j]!;
    const outer = shells[j + 1]!;
    const ratio = inner.relativeRadius / outer.relativeRadius;
    conductivityRatio[j] = inner.conductivity / outer.conductivity;
    radiusRatioSquared[j] = ratio * ratio;
    // (inner radius / outer radius)^(2n+1), here for n = 0. Each order multiplies it by the square.
    radiusPower[j] = ratio;
  }
  const coefficients = new Float64Array(orders + 1);
  for (let n = 1; n <= orders; n += 1) {
    const odd = 2 * n + 1;
    let u = n + 1;
    let v = n;
    for (let j = boundaries - 1; j >= 0; j -= 1) {
      const power = radiusPower[j]! * radiusRatioSquared[j]!;
      radiusPower[j] = power;
      const s = conductivityRatio[j]!;
      const uAtBoundary = u * power;
      u = ((n + (n + 1) * s) * uAtBoundary + (n + 1) * (s - 1) * v) / odd;
      v = (n * (s - 1) * uAtBoundary + (n + 1 + n * s) * v) / odd;
    }
    coefficients[n] = n / v;
  }
  return coefficients;
}

// The number of terms after which the rest of the series is surely small enough.
//
// With a unit moment, the term of order n is at most (2n + 1) |c_n| f^(n-1) in size, f being the
// dipole's distance from the centre as a fraction of the scalp radius. So everything after order
// N is at most
//
//   largest |c| * f^N * (2N + 3 - (2N + 1) f) / (1 - f)^2.
//
// The answer is the first N for which that is no more than the tolerance times 3 |c_1|, the bound
// of the first term.
function ordersNeeded(eccentricity: number, largest: number, first: number, tolerance: number, limit: number): number {
  const f = eccentricity;
  const allowed = (tolerance * 3 * first * (1 - f) * (1 - f)) / largest;
  let power = f;
  for (let n = 1; n < limit; n += 1) {
    if (power * (2 * n + 3 - (2 * n + 1) * f) <= allowed) return n;
    power *= f;
  }
  return limit;
}

function checkShells(shells: readonly Shell[]): void {
  if (shells.length === 0) throw new RangeError('A head needs at least one shell.');
  let below = 0;
  for (const shell of shells) {
    if (!(shell.relativeRadius > below)) throw new RangeError('Shell radii must be positive and increase outward.');
    if (!(shell.conductivity > 0) || shell.conductivity === Infinity) throw new RangeError('A conductivity must be positive.');
    below = shell.relativeRadius;
  }
  if (below !== 1) throw new RangeError('The outermost shell must have a relative radius of 1.');
}

/** A head of the given circumference in metres, with the coefficients of its series worked out once. */
export function createHead(circumference: number, options: HeadOptions = {}): Head {
  if (!(circumference > 0) || circumference === Infinity) throw new RangeError('A head circumference must be positive.');
  const shells = (options.shells ?? DEFAULT_SHELLS).map((shell) => ({ ...shell }));
  checkShells(shells);
  const tolerance = options.tolerance ?? SERIES_TOLERANCE;
  if (!(tolerance > 0 && tolerance < 1)) throw new RangeError('A series tolerance must lie between 0 and 1.');

  const all = shellCoefficients(shells, SERIES_ORDER_LIMIT);
  let largest = 0;
  for (let n = 1; n <= SERIES_ORDER_LIMIT; n += 1) largest = Math.max(largest, Math.abs(all[n]!));
  const innermost = shells[0]!.relativeRadius;
  const orders = ordersNeeded(innermost, largest, Math.abs(all[1]!), tolerance, SERIES_ORDER_LIMIT);
  if (orders >= SERIES_ORDER_LIMIT) {
    throw new RangeError(
      'The innermost shell reaches too close to the scalp for the series. A sphere of one conductivity has a closed form.'
    );
  }

  const scalpRadius = scalpRadiusOf(circumference);
  return {
    scalpRadius,
    brainRadius: scalpRadius * innermost,
    scalpConductivity: shells[shells.length - 1]!.conductivity,
    shells,
    tolerance,
    coefficients: all.slice(0, orders + 1),
    orders,
    largestCoefficient: largest
  };
}

/**
 * The number of terms the series takes for a dipole at this distance from the centre, given as
 * a fraction of the scalp radius: the rule above, capped at `head.orders`.
 */
export function seriesOrders(head: Head, eccentricity: number): number {
  const needed = ordersNeeded(eccentricity, head.largestCoefficient, Math.abs(head.coefficients[1]!), head.tolerance, head.orders);
  return Math.min(needed, head.orders);
}

/**
 * The sum of the first `orders` terms of the series, without the factor 1 / (4 pi sigma R^2):
 *
 *   sum over n of (2n + 1) / n * c_n * f^(n-1) * (n * radial * P_n(x) + tangential * P_n'(x))
 *
 * `x` is the cosine of the angle between the dipole's place and the scalp point, seen from the
 * centre. `radial` is the part of the moment along the dipole's own radius. `tangential` is the
 * moment along the scalp point's direction, less x times `radial`: it carries the factor that
 * turns P_n' into the associated Legendre function of order 1.
 */
export function seriesSum(
  coefficients: Float64Array,
  orders: number,
  eccentricity: number,
  x: number,
  radial: number,
  tangential: number
): number {
  let previous = 1;
  let legendre = x;
  let previousSlope = 0;
  let slope = 1;
  let power = 1;
  let sum = 0;
  for (let n = 1; n <= orders; n += 1) {
    sum += ((2 * n + 1) / n) * coefficients[n]! * power * (n * radial * legendre + tangential * slope);
    const next = ((2 * n + 1) * x * legendre - n * previous) / (n + 1);
    const nextSlope = ((2 * n + 1) * x * slope - (n + 1) * previousSlope) / n;
    previous = legendre;
    legendre = next;
    previousSlope = slope;
    slope = nextSlope;
    power *= eccentricity;
  }
  return sum;
}

/**
 * The potential in volts at the scalp point in `direction`, from a dipole of `moment`
 * ampere-metres at `position`, which must lie inside the innermost shell. The mean of this
 * potential over the whole scalp is zero.
 */
export function shellPotential(head: Head, position: Vec3, moment: Vec3, direction: Vec3): number {
  const distance = length(position);
  if (!(distance < head.brainRadius)) throw new RangeError('The dipole is not inside the innermost shell.');
  const towards = unit(direction);
  // At the centre every radius is the dipole's own: any will do, and the answer does not depend on it.
  const outward: Vec3 = distance > 0 ? [position[0] / distance, position[1] / distance, position[2] / distance] : towards;
  const x = Math.max(-1, Math.min(1, dot(outward, towards)));
  const radial = dot(moment, outward);
  const tangential = dot(moment, towards) - x * radial;
  const eccentricity = distance / head.scalpRadius;
  const sum = seriesSum(head.coefficients, seriesOrders(head, eccentricity), eccentricity, x, radial, tangential);
  return sum / (4 * PI * head.scalpConductivity * head.scalpRadius * head.scalpRadius);
}

/**
 * The potential in volts at the surface point in `direction`, from a dipole of `moment`
 * ampere-metres at `position` inside a sphere of one conductivity. Closed form. The dipole must
 * lie inside the sphere, not on it.
 */
export function homogeneousPotential(radius: number, conductivity: number, position: Vec3, moment: Vec3, direction: Vec3): number {
  if (!(radius > 0) || !(conductivity > 0)) throw new RangeError('A sphere needs a positive radius and conductivity.');
  if (!(dot(position, position) < radius * radius)) throw new RangeError('The dipole is not inside the sphere.');
  const towards = unit(direction);
  // From the dipole to the surface point.
  const gapX = radius * towards[0] - position[0];
  const gapY = radius * towards[1] - position[1];
  const gapZ = radius * towards[2] - position[2];
  const gap = Math.sqrt(gapX * gapX + gapY * gapY + gapZ * gapZ);
  const alongGap = moment[0] * gapX + moment[1] * gapY + moment[2] * gapZ;
  const alongDirection = dot(moment, towards);
  const image = radius * (gap + radius - dot(towards, position));
  return ((2 * alongGap) / (gap * gap * gap) + (alongGap / gap + alongDirection) / image) / (4 * PI * conductivity);
}

/**
 * The lead field of a set of dipoles at a set of scalp points: the potential at each point from
 * each dipole with a moment of one ampere-metre along its orientation, in volts per
 * ampere-metre. Times a moment in nanoampere-metres and `MICROVOLTS_PER_NANOVOLT`, an entry is a
 * potential in microvolts.
 *
 * `shells` is for dipoles in the innermost shell. `homogeneous` treats the head as scalp
 * throughout, for sources outside the skull.
 */
export function leadField(head: Head, dipoles: readonly Dipole[], directions: readonly Vec3[], conductor: Conductor = 'shells'): LeadField {
  const values = new Float64Array(directions.length * dipoles.length);
  for (let d = 0; d < dipoles.length; d += 1) {
    const dipole = dipoles[d]!;
    for (let e = 0; e < directions.length; e += 1) {
      values[e * dipoles.length + d] =
        conductor === 'shells'
          ? shellPotential(head, dipole.position, dipole.orientation, directions[e]!)
          : homogeneousPotential(head.scalpRadius, head.scalpConductivity, dipole.position, dipole.orientation, directions[e]!);
    }
  }
  for (const value of values) {
    if (!(Math.abs(value) < Infinity)) throw new RangeError('A dipole or an electrode of the lead field is not a finite vector.');
  }
  return { electrodes: directions.length, dipoles: dipoles.length, values };
}
