import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SITE_NAMES, siteDirection } from '../src/head/sites.ts';
import {
  createHead,
  DEFAULT_SHELLS,
  homogeneousPotential,
  leadField,
  MICROVOLTS_PER_NANOVOLT,
  scalpRadiusOf,
  SERIES_TOLERANCE,
  seriesOrders,
  seriesSum,
  shellCoefficients,
  shellPotential
} from '../src/head/sphere.ts';
import type { Dipole, Vec3 } from '../src/head/sphere.ts';
import { add, cross, dot, scale, unit } from '../src/head/vector.ts';

const CIRCUMFERENCE = 0.57;
const head = createHead(CIRCUMFERENCE);

/** Points spread evenly over the sphere: a Fibonacci lattice. */
function lattice(count: number): Vec3[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const points: Vec3[] = [];
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    points.push([ring * Math.cos(golden * i), y, ring * Math.sin(golden * i)]);
  }
  return points;
}

const mirror = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];

/** Two unit vectors at right angles to a direction and to each other. */
function tangents(outward: Vec3): [Vec3, Vec3] {
  const first = unit(cross(Math.abs(outward[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], outward));
  return [first, cross(outward, first)];
}

const OUTWARD: Vec3[] = [[0, 1, 0], unit([0.4, 0.5, 0.75]), unit([0.9, 0.1, 0.2]), unit([-0.35, 0.3, -0.9]), unit([0.3, -0.4, 0.6])];
const DEPTHS = [0.05, 0.3, 0.6, 0.85, 0.95, 0.999];

describe('the head', () => {
  it('takes its scalp radius from its circumference', () => {
    expect(scalpRadiusOf(CIRCUMFERENCE)).toBeCloseTo(CIRCUMFERENCE / (2 * Math.PI), 15);
    expect(head.scalpRadius).toBe(scalpRadiusOf(CIRCUMFERENCE));
    expect(head.brainRadius).toBe(head.scalpRadius * 0.9);
    expect(head.scalpConductivity).toBe(0.33);
  });

  it('has the default shells of brain, cerebrospinal fluid, skull and scalp', () => {
    expect(head.shells).toEqual([
      { relativeRadius: 0.9, conductivity: 0.33 },
      { relativeRadius: 0.92, conductivity: 1.0 },
      { relativeRadius: 0.97, conductivity: 0.004 },
      { relativeRadius: 1.0, conductivity: 0.33 }
    ]);
  });

  it('holds the coefficients that the exact solution and MNE give', () => {
    // check_sphere.py compares all of them with an exact rational solution and with MNE's own.
    expect(head.coefficients[1]).toBeCloseTo(0.8103696026682154, 14);
    expect(head.coefficients[2]).toBeCloseTo(0.5894829532262711, 14);
    expect(head.coefficients[11]).toBeCloseTo(0.08940640284996648, 14);
    expect(head.coefficients[336]).toBeCloseTo(0.02366020281978919, 14);
    expect(head.orders).toBe(336);
    expect(head.coefficients.length).toBe(head.orders + 1);
    expect(head.largestCoefficient).toBe(head.coefficients[1]);
  });

  it('has coefficients that tend to the product over the boundaries of 2 sigma outside / (sigma inside + sigma outside)', () => {
    let limit = 1;
    for (let j = 0; j < DEFAULT_SHELLS.length - 1; j += 1) {
      const inside = DEFAULT_SHELLS[j]!.conductivity;
      const outside = DEFAULT_SHELLS[j + 1]!.conductivity;
      limit *= (2 * outside) / (inside + outside);
    }
    const far = shellCoefficients(DEFAULT_SHELLS, 20000);
    expect(Math.abs(far[20000]! / limit - 1)).toBeLessThan(1e-4);
    expect(far.every((value) => Number.isFinite(value))).toBe(true);
  });

  it('has the coefficients of the three-shell formula in Hallez et al. 2007 when brain and scalp conduct alike', () => {
    // Their equation 21, after Ary, Klein and Fender 1981: the term of order n carries X (2n + 1)^3 / (g_n (n + 1) n),
    // X being the conductivity of the skull over that of brain and scalp, f1 and f2 the relative radii.
    const published = (n: number, x: number, f1: number, f2: number): number => {
      const odd = 2 * n + 1;
      const g =
        ((n + 1) * x + n) * ((n * x) / (n + 1) + 1) +
        (1 - x) * ((n + 1) * x + n) * (Math.pow(f1, odd) - Math.pow(f2, odd)) -
        n * (1 - x) * (1 - x) * Math.pow(f1 / f2, odd);
      return (x * odd * odd * odd) / (g * (n + 1) * n);
    };
    for (const [f1, f2, x] of [
      [0.87, 0.92, 1 / 80],
      [0.8, 0.9, 0.05],
      [0.6, 0.95, 0.3]
    ] as const) {
      const computed = shellCoefficients(
        [
          { relativeRadius: f1, conductivity: 0.33 },
          { relativeRadius: f2, conductivity: 0.33 * x },
          { relativeRadius: 1, conductivity: 0.33 }
        ],
        200
      );
      for (let n = 1; n <= 200; n += 1) {
        expect(Math.abs((((2 * n + 1) / n) * computed[n]!) / published(n, x, f1, f2) - 1)).toBeLessThan(1e-13);
      }
    }
  });

  it('has coefficients of 1 when every shell has one conductivity', () => {
    const plain = shellCoefficients(
      [
        { relativeRadius: 0.5, conductivity: 0.33 },
        { relativeRadius: 0.9, conductivity: 0.33 },
        { relativeRadius: 1, conductivity: 0.33 }
      ],
      300
    );
    for (let n = 1; n <= 300; n += 1) expect(Math.abs(plain[n]! - 1)).toBeLessThan(1e-14);
  });

  it('refuses what is not a head', () => {
    expect(() => createHead(0)).toThrow(RangeError);
    expect(() => createHead(Number.NaN)).toThrow(RangeError);
    expect(() => createHead(0.57, { shells: [] })).toThrow(RangeError);
    expect(() => createHead(0.57, { shells: [{ relativeRadius: 0.9, conductivity: 0.33 }] })).toThrow(RangeError);
    expect(() =>
      createHead(0.57, {
        shells: [
          { relativeRadius: 0.95, conductivity: 0.33 },
          { relativeRadius: 0.9, conductivity: 1 },
          { relativeRadius: 1, conductivity: 0.33 }
        ]
      })
    ).toThrow(RangeError);
    expect(() =>
      createHead(0.57, {
        shells: [
          { relativeRadius: 0.9, conductivity: -1 },
          { relativeRadius: 1, conductivity: 0.33 }
        ]
      })
    ).toThrow(RangeError);
    // One conductivity all the way out: the series has no shell to stay inside, and the closed form serves.
    expect(() => createHead(0.57, { shells: [{ relativeRadius: 1, conductivity: 0.33 }] })).toThrow(RangeError);
    expect(() => createHead(0.57, { tolerance: 0 })).toThrow(RangeError);
  });
});

describe('the potential of a dipole inside the shells', () => {
  it('is symmetric about the axis of a radial dipole on that axis', () => {
    const position: Vec3 = [0, 0, 0.7 * head.brainRadius];
    const moment: Vec3 = [0, 0, 1];
    for (const fromAxis of [0.2, 0.9, 1.6, 2.5]) {
      const first = shellPotential(head, position, moment, [Math.sin(fromAxis), 0, Math.cos(fromAxis)]);
      for (let k = 1; k < 12; k += 1) {
        const round = (k * Math.PI) / 6;
        const direction: Vec3 = [Math.sin(fromAxis) * Math.cos(round), Math.sin(fromAxis) * Math.sin(round), Math.cos(fromAxis)];
        expect(Math.abs(shellPotential(head, position, moment, direction) / first - 1)).toBeLessThan(1e-12);
      }
    }
    // A dipole on the Z axis lies in the midline plane: left and right sites see the same.
    for (const name of SITE_NAMES) {
      const direction = siteDirection(name);
      expect(shellPotential(head, position, moment, mirror(direction))).toBeCloseTo(shellPotential(head, position, moment, direction), 9);
    }
  });

  it('gives mirrored patterns for mirrored dipoles', () => {
    const position = scale(unit([0.4, 0.5, 0.75]), 0.8 * head.brainRadius);
    const moment: Vec3 = [0.3, -0.5, 0.8];
    for (const name of SITE_NAMES) {
      const direction = siteDirection(name);
      const here = shellPotential(head, position, moment, direction);
      const there = shellPotential(head, mirror(position), mirror(moment), mirror(direction));
      expect(Math.abs(there - here)).toBeLessThanOrEqual(1e-12 * Math.abs(here));
    }
  });

  it('does not depend on how the frame is turned', () => {
    // Turn x to y, y to z and z to x.
    const turn = (v: Vec3): Vec3 => [v[2], v[0], v[1]];
    const position = scale(unit([0.4, 0.5, 0.75]), 0.9 * head.brainRadius);
    const moment: Vec3 = [0.3, -0.5, 0.8];
    for (const direction of lattice(50)) {
      const here = shellPotential(head, position, moment, direction);
      expect(Math.abs(shellPotential(head, turn(position), turn(moment), turn(direction)) - here)).toBeLessThan(1e-9);
    }
  });

  it('is largest right above a radial dipole', () => {
    const others = lattice(3000);
    for (const outward of OUTWARD) {
      for (const depth of [0.1, 0.5, 0.9]) {
        const position = scale(outward, depth * head.brainRadius);
        const above = shellPotential(head, position, outward, outward);
        expect(above).toBeGreaterThan(0);
        for (const direction of others) {
          if (dot(direction, outward) < 1 - 1e-9) expect(shellPotential(head, position, outward, direction)).toBeLessThan(above);
        }
      }
    }
  });

  it('is zero above a tangential dipole and odd across it', () => {
    const outward = unit([0.4, 0.5, 0.75]);
    const [along, across] = tangents(outward);
    const position = scale(outward, 0.8 * head.brainRadius);
    const peak = shellPotential(head, position, outward, outward);
    expect(Math.abs(shellPotential(head, position, along, outward))).toBeLessThan(1e-12 * peak);
    const ahead = unit(add(outward, scale(along, 0.3)));
    const behind = unit(add(outward, scale(along, -0.3)));
    const beside = unit(add(outward, scale(across, 0.3)));
    expect(shellPotential(head, position, along, ahead)).toBeGreaterThan(0);
    expect(shellPotential(head, position, along, behind)).toBeCloseTo(-shellPotential(head, position, along, ahead), 9);
    expect(Math.abs(shellPotential(head, position, along, beside))).toBeLessThan(1e-12 * peak);
  });

  it('is linear in the moment', () => {
    const position = scale(unit([-0.35, 0.3, -0.9]), 0.85 * head.brainRadius);
    const first: Vec3 = [0.2, 0.9, -0.4];
    const second: Vec3 = [-0.7, 0.1, 0.5];
    for (const direction of lattice(40)) {
      const one = shellPotential(head, position, first, direction);
      const two = shellPotential(head, position, second, direction);
      const both = shellPotential(head, position, add(scale(first, 3), scale(second, -2.5)), direction);
      expect(Math.abs(both - (3 * one - 2.5 * two))).toBeLessThan(1e-9);
      expect(shellPotential(head, position, scale(first, 1e-8), direction)).toBeCloseTo(one * 1e-8, 15);
    }
  });

  it('has a mean of zero over the scalp', () => {
    const points = lattice(20000);
    const position = scale(unit([0.4, 0.5, 0.75]), 0.5 * head.brainRadius);
    for (const moment of [unit([0.4, 0.5, 0.75]), [0, 1, 0] as Vec3]) {
      let sum = 0;
      let largest = 0;
      for (const direction of points) {
        const value = shellPotential(head, position, moment, direction);
        sum += value;
        largest = Math.max(largest, Math.abs(value));
      }
      expect(Math.abs(sum / points.length)).toBeLessThan(1e-4 * largest);
    }
  });

  it('is the first term alone for a dipole at the centre', () => {
    const moment: Vec3 = [0.3, -0.5, 0.8];
    const factor = (3 * head.coefficients[1]!) / (4 * Math.PI * head.scalpConductivity * head.scalpRadius * head.scalpRadius);
    for (const direction of lattice(20)) {
      expect(shellPotential(head, [0, 0, 0], moment, direction)).toBeCloseTo(factor * dot(moment, direction), 9);
    }
    expect(seriesOrders(head, 0)).toBe(1);
  });

  it('takes a direction of any length', () => {
    const position: Vec3 = [0.01, 0.05, 0.02];
    const moment: Vec3 = [0.3, 0.5, -0.2];
    expect(shellPotential(head, position, moment, [0.2, 1.6, 0.6])).toBeCloseTo(
      shellPotential(head, position, moment, unit([0.1, 0.8, 0.3])),
      9
    );
    expect(() => shellPotential(head, position, moment, [0, 0, 0])).toThrow(RangeError);
  });

  it('refuses a dipole outside the innermost shell', () => {
    expect(() => shellPotential(head, [0, head.brainRadius, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
    expect(() => shellPotential(head, [0, 0.95 * head.scalpRadius, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
    expect(() => shellPotential(head, [Number.NaN, 0, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
    expect(Number.isFinite(shellPotential(head, [0, 0.999999 * head.brainRadius, 0], [0, 1, 0], [0, 1, 0]))).toBe(true);
  });
});

describe('the truncation of the series', () => {
  // The stated tolerance: what is left out is below SERIES_TOLERANCE times the bound of the first term, 3 c_1.
  const allowed = SERIES_TOLERANCE * 3 * head.coefficients[1]!;
  const long = shellCoefficients(head.shells, 4 * head.orders);

  it('takes more terms for shallower dipoles and never more than the cap', () => {
    let last = 0;
    for (const depth of [0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.95, 0.999, 0.999999]) {
      const orders = seriesOrders(head, depth * 0.9);
      expect(orders).toBeGreaterThanOrEqual(last);
      expect(orders).toBeLessThanOrEqual(head.orders);
      last = orders;
    }
    expect(seriesOrders(head, 0.3 * 0.9)).toBe(24);
    expect(seriesOrders(head, 0.95 * 0.9)).toBe(221);
    expect(seriesOrders(head, 0.9)).toBe(head.orders);
  });

  it('has converged: doubling the number of terms changes nothing at the stated tolerance', () => {
    const directions = lattice(60);
    for (const outward of OUTWARD) {
      const [along] = tangents(outward);
      for (const depth of DEPTHS) {
        const eccentricity = depth * 0.9;
        const orders = seriesOrders(head, eccentricity);
        for (const direction of [outward, ...directions]) {
          const x = dot(outward, direction);
          for (const [radial, tangential] of [
            [1, 0],
            [0, dot(along, direction)]
          ] as const) {
            const short = seriesSum(long, orders, eccentricity, x, radial, tangential);
            const doubled = seriesSum(long, 2 * orders, eccentricity, x, radial, tangential);
            const most = seriesSum(long, 4 * head.orders, eccentricity, x, radial, tangential);
            expect(Math.abs(doubled - short)).toBeLessThanOrEqual(allowed);
            expect(Math.abs(most - short)).toBeLessThanOrEqual(allowed);
          }
        }
      }
    }
  });

  it('has converged at the cap: doubling the cap changes nothing at the stated tolerance', () => {
    // The worst case the cap is made for: a dipole on the boundary of the innermost shell.
    for (const direction of [[0, 1, 0] as Vec3, ...lattice(60)]) {
      const x = direction[1];
      const capped = seriesSum(long, head.orders, 0.9, x, 1, 0);
      const doubled = seriesSum(long, 2 * head.orders, 0.9, x, 1, 0);
      expect(Math.abs(doubled - capped)).toBeLessThanOrEqual(allowed);
    }
  });

  it('sums what the potential uses', () => {
    const outward = unit([0.4, 0.5, 0.75]);
    const position = scale(outward, 0.7 * head.brainRadius);
    const direction = unit([0.1, 0.8, 0.3]);
    const sum = seriesSum(head.coefficients, seriesOrders(head, 0.7 * 0.9), 0.7 * 0.9, dot(outward, direction), 1, 0);
    const factor = 1 / (4 * Math.PI * head.scalpConductivity * head.scalpRadius * head.scalpRadius);
    expect(shellPotential(head, position, outward, direction)).toBeCloseTo(sum * factor, 9);
  });

  it('follows a looser tolerance with fewer terms', () => {
    const loose = createHead(CIRCUMFERENCE, { tolerance: 1e-6 });
    expect(loose.orders).toBeLessThan(head.orders);
    const position = scale(unit([0.4, 0.5, 0.75]), 0.9 * head.brainRadius);
    const outward = unit([0.4, 0.5, 0.75]);
    const exact = shellPotential(head, position, outward, outward);
    expect(Math.abs(shellPotential(loose, position, outward, outward) / exact - 1)).toBeLessThan(1e-6);
  });
});

describe('the potential of a dipole in a sphere of one conductivity', () => {
  it('equals the series of a head whose shells all have that conductivity', () => {
    const plain = createHead(CIRCUMFERENCE, {
      shells: [
        { relativeRadius: 0.9, conductivity: 0.33 },
        { relativeRadius: 1, conductivity: 0.33 }
      ]
    });
    const directions = lattice(80);
    for (const outward of OUTWARD) {
      const [along, across] = tangents(outward);
      for (const depth of DEPTHS) {
        const position = scale(outward, depth * plain.brainRadius);
        for (const moment of [outward, along, across]) {
          let largest = 0;
          let gap = 0;
          for (const direction of directions) {
            const closed = homogeneousPotential(plain.scalpRadius, 0.33, position, moment, direction);
            largest = Math.max(largest, Math.abs(closed));
            gap = Math.max(gap, Math.abs(closed - shellPotential(plain, position, moment, direction)));
          }
          expect(gap).toBeLessThan(1e-11 * largest);
        }
      }
    }
  });

  it('equals the closed form as Mosher, Leahy and Lewis write it', () => {
    // Equations 11 and 25 to 27 of their report: v = ((c1 - c2 (r . rq)) rq + c2 rq^2 r) . q.
    const asPrinted = (radius: number, sigma: number, rq: Vec3, q: Vec3, towards: Vec3): number => {
      const r = scale(towards, radius);
      const d: Vec3 = [r[0] - rq[0], r[1] - rq[1], r[2] - rq[2]];
      const gap = Math.hypot(d[0], d[1], d[2]);
      const rq2 = dot(rq, rq);
      const f = gap * (radius * gap + radius * radius - dot(rq, r));
      const c1 = ((2 * dot(d, rq)) / gap ** 3 + 1 / gap - 1 / radius) / (4 * Math.PI * sigma * rq2);
      const c2 = (2 / gap ** 3 + (gap + radius) / (radius * f)) / (4 * Math.PI * sigma * rq2);
      return (c1 - c2 * dot(r, rq)) * dot(rq, q) + c2 * rq2 * dot(r, q);
    };
    const radius = head.scalpRadius;
    const directions = lattice(80);
    for (const outward of OUTWARD) {
      const [along, across] = tangents(outward);
      for (const depth of [0.05, 0.4, 0.8, 0.95, 0.99]) {
        const position = scale(outward, depth * radius);
        for (const moment of [outward, along, across]) {
          let largest = 0;
          let gap = 0;
          for (const direction of directions) {
            const expected = asPrinted(radius, 0.33, position, moment, direction);
            largest = Math.max(largest, Math.abs(expected));
            gap = Math.max(gap, Math.abs(expected - homogeneousPotential(radius, 0.33, position, moment, direction)));
          }
          expect(gap).toBeLessThan(1e-11 * largest);
        }
      }
    }
  });

  it('is symmetric, linear and largest above a radial dipole', () => {
    const radius = head.scalpRadius;
    const outward = unit([0.3, -0.4, 0.6]);
    const position = scale(outward, 0.95 * radius);
    const above = homogeneousPotential(radius, 0.33, position, outward, outward);
    for (const direction of lattice(2000)) {
      if (dot(direction, outward) < 1 - 1e-9) expect(homogeneousPotential(radius, 0.33, position, outward, direction)).toBeLessThan(above);
      const moment: Vec3 = [0.3, -0.5, 0.8];
      const here = homogeneousPotential(radius, 0.33, position, moment, direction);
      const there = homogeneousPotential(radius, 0.33, mirror(position), mirror(moment), mirror(direction));
      expect(Math.abs(there - here)).toBeLessThanOrEqual(1e-12 * Math.abs(here));
      expect(homogeneousPotential(radius, 0.33, position, scale(moment, -2), direction)).toBeCloseTo(-2 * here, 6);
    }
  });

  it('halves when the conductivity doubles', () => {
    const position: Vec3 = [0.01, 0.05, 0.02];
    const moment: Vec3 = [0.3, 0.5, -0.2];
    const direction = unit([0.1, 0.8, 0.3]);
    const one = homogeneousPotential(0.09, 0.33, position, moment, direction);
    expect(homogeneousPotential(0.09, 0.66, position, moment, direction)).toBeCloseTo(one / 2, 9);
  });

  it('is 3 q / (4 pi sigma R^2) along the moment for a dipole at the centre', () => {
    const moment: Vec3 = [0.3, -0.5, 0.8];
    for (const direction of lattice(20)) {
      const expected = (3 * dot(moment, direction)) / (4 * Math.PI * 0.33 * 0.09 * 0.09);
      expect(homogeneousPotential(0.09, 0.33, [0, 0, 0], moment, direction)).toBeCloseTo(expected, 9);
    }
  });

  it('refuses a dipole on or outside the surface', () => {
    expect(() => homogeneousPotential(0.09, 0.33, [0, 0.09, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
    expect(() => homogeneousPotential(0.09, 0.33, [0, 0.1, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
    expect(Number.isFinite(homogeneousPotential(0.09, 0.33, [0, 0.0899, 0], [0, 1, 0], [0, 1, 0]))).toBe(true);
    expect(() => homogeneousPotential(0, 0.33, [0, 0, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
    expect(() => homogeneousPotential(0.09, 0, [0, 0, 0], [0, 1, 0], [0, 1, 0])).toThrow(RangeError);
  });
});

describe('the lead field', () => {
  const dipoles: Dipole[] = OUTWARD.flatMap((outward) => [
    { position: scale(outward, 0.6 * head.brainRadius), orientation: outward },
    { position: scale(outward, 0.9 * head.brainRadius), orientation: tangents(outward)[0] }
  ]);
  const directions = SITE_NAMES.map((name) => siteDirection(name));

  it('holds the potential of each dipole at each electrode, in volts per ampere-metre', () => {
    const field = leadField(head, dipoles, directions);
    expect(field.electrodes).toBe(directions.length);
    expect(field.dipoles).toBe(dipoles.length);
    expect(field.values.length).toBe(directions.length * dipoles.length);
    for (let e = 0; e < directions.length; e += 7) {
      for (let d = 0; d < dipoles.length; d += 1) {
        const dipole = dipoles[d]!;
        expect(field.values[e * dipoles.length + d]).toBe(shellPotential(head, dipole.position, dipole.orientation, directions[e]!));
      }
    }
    expect(field.values.every((value) => Number.isFinite(value))).toBe(true);
  });

  it('uses the sphere of scalp alone when asked', () => {
    const field = leadField(head, dipoles, directions, 'homogeneous');
    const dipole = dipoles[3]!;
    const expected = homogeneousPotential(head.scalpRadius, head.scalpConductivity, dipole.position, dipole.orientation, directions[5]!);
    expect(field.values[5 * dipoles.length + 3]).toBe(expected);
  });

  it('gives microvolts of the size seen on the scalp for a moment in nanoampere-metres', () => {
    // A radial dipole of 10 nA m under Cz, a little below the surface of the brain.
    const field = leadField(head, [{ position: [0, 0.9 * head.brainRadius, 0], orientation: [0, 1, 0] }], [siteDirection('Cz')]);
    const microvolts = field.values[0]! * 10 * MICROVOLTS_PER_NANOVOLT;
    expect(microvolts).toBeGreaterThan(1);
    expect(microvolts).toBeLessThan(10);
  });

  it('never hands back a value that is not a number', () => {
    const broken: Dipole = { position: [0, 0.05, 0], orientation: [Number.NaN, 0, 1] };
    expect(() => leadField(head, [broken], directions)).toThrow(RangeError);
    expect(() => leadField(head, [broken], directions, 'homogeneous')).toThrow(RangeError);
    expect(leadField(head, [], directions).values.length).toBe(0);
  });
});

describe('the values that check_sphere.py verified', () => {
  interface Case {
    conductor: 'shells' | 'homogeneous';
    site: string;
    position: Vec3;
    moment: Vec3;
    direction: Vec3;
    potential: number;
  }
  // head-golden.json holds each case whole, and check_sphere.py recomputes every one of them by brute force.
  const golden = JSON.parse(readFileSync(new URL('./head-golden.json', import.meta.url), 'utf8')) as {
    circumference: number;
    cases: Case[];
  };
  const pinnedHead = createHead(golden.circumference);

  // The site and the potential of each case, in volts per ampere-metre. The first thirteen are dipoles in the
  // brain seen through the shells; three of them are radial dipoles under Cz at 0.3, 0.7 and 0.95 of the brain
  // radius, seen at Cz. The last four are dipoles at the centres of the eyes in a sphere of scalp.
  const PINNED: [string, number][] = [
    ['Cz', 103.13048648647634],
    ['C3', 71.36131066293973],
    ['F3', 0.6341355189967761],
    ['Cz', 212.14422936871642],
    ['Fp1', -37.352924252277845],
    ['T7', -35.23554826471534],
    ['O2', -17.55748607900561],
    ['Cz', 503.2830514776892],
    ['F3', 350.29927627823645],
    ['M1', 59.55363580605206],
    ['O2', -194.1509707351476],
    ['P4', -93.37342098291123],
    ['Fpz', -95.33015818230028],
    ['E1', -66.40778002784684],
    ['E2', -748.9745003070212],
    ['Fp1', 264.3158481342581],
    ['M2', -65.87586076715071]
  ];

  it('are the ones pinned here', () => {
    expect(golden.cases.map((pinned) => [pinned.site, pinned.potential])).toEqual(PINNED);
  });

  it('are reproduced', () => {
    for (const pinned of golden.cases) {
      const value =
        pinned.conductor === 'shells'
          ? shellPotential(pinnedHead, pinned.position, pinned.moment, pinned.direction)
          : homogeneousPotential(pinnedHead.scalpRadius, pinnedHead.scalpConductivity, pinned.position, pinned.moment, pinned.direction);
      expect(Math.abs(value - pinned.potential)).toBeLessThanOrEqual(1e-12 * Math.abs(pinned.potential));
    }
  });
});

describe('the engine files', () => {
  it('use only operations that give the same bits on every machine', () => {
    for (const name of ['sphere.ts', 'sites.ts', 'vector.ts']) {
      const source = readFileSync(new URL(`../src/head/${name}`, import.meta.url), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(source).not.toMatch(/Math\.(?!sqrt\b|abs\b|floor\b|round\b|min\b|max\b)\w+/);
      expect(source).not.toMatch(/\*\*/);
      expect(source).not.toMatch(/\b(Date|performance|process|require|window|document|setTimeout)\b/);
      expect(source).not.toMatch(/from 'node:|toLocale/);
    }
  });
});
