import { describe, expect, it } from 'vitest';
import {
  CANTHUS_FROM_EYE_CENTRE,
  EYE_RADIUS,
  EYE_SEPARATION,
  eyes,
  MASTOID_DROP,
  NASION_ANGLE,
  offsetAlongScalp,
  SITE_NAMES,
  siteDirection,
  siteDirections,
  siteWithOffset
} from '../src/head/sites.ts';
import type { SiteName, Vec3 } from '../src/head/sites.ts';
import { cross, dot, length, scale, subtract } from '../src/head/vector.ts';

const DEGREES = 180 / Math.PI;
const RADIUS = 0.57 / (2 * Math.PI);

/** The angle between two directions in degrees. */
function between(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b)) * DEGREES;
}

/** Degrees round the vertical axis from the front, positive toward the left ear. */
function azimuth(v: Vec3): number {
  return Math.atan2(v[0], v[2]) * DEGREES;
}

const VERTEX: Vec3 = [0, 1, 0];

// The sites the simulator needs.
const NEEDED: SiteName[] = [
  'Fp1',
  'Fp2',
  'Fpz',
  'AF7',
  'AF3',
  'AFz',
  'AF4',
  'AF8',
  'F7',
  'F3',
  'Fz',
  'F4',
  'F8',
  'FC5',
  'FC1',
  'FC2',
  'FC6',
  'T7',
  'C3',
  'Cz',
  'C4',
  'T8',
  'TP9',
  'TP10',
  'CP5',
  'CP1',
  'CP2',
  'CP6',
  'P7',
  'P3',
  'Pz',
  'P4',
  'P8',
  'PO3',
  'PO4',
  'O1',
  'Oz',
  'O2',
  'Nz',
  'Iz',
  'LPA',
  'RPA',
  'M1',
  'M2'
];

const PAIRS: [SiteName, SiteName][] = SITE_NAMES.filter((name) => /[13579]$/.test(name) || name === 'LPA').map((left) => {
  const right = left === 'LPA' ? 'RPA' : left.replace(/[0-9]+$/, (digits) => String(Number(digits) + 1));
  return [left, right as SiteName];
});

describe('the sites', () => {
  it('are all there, each once', () => {
    expect(new Set(SITE_NAMES).size).toBe(SITE_NAMES.length);
    expect(SITE_NAMES.length).toBe(77);
    for (const name of NEEDED) expect(SITE_NAMES).toContain(name);
    expect(Object.keys(siteDirections()).sort()).toEqual([...SITE_NAMES].sort());
  });

  it('are unit vectors', () => {
    for (const name of SITE_NAMES) {
      const direction = siteDirection(name);
      expect(direction.every((part) => Number.isFinite(part))).toBe(true);
      expect(Math.abs(length(direction) - 1)).toBeLessThan(1e-15);
    }
  });

  it('mirror in X between left and right', () => {
    expect(PAIRS.length).toBe(33);
    for (const [left, right] of PAIRS) {
      const a = siteDirection(left);
      const b = siteDirection(right);
      expect(a[0]).toBeGreaterThan(0);
      expect(b).toEqual([-a[0], a[1], a[2]]);
    }
    for (const name of ['Nz', 'Fpz', 'AFz', 'Fz', 'FCz', 'Cz', 'CPz', 'Pz', 'POz', 'Oz', 'Iz'] as const) {
      expect(siteDirection(name)[0]).toBe(0);
    }
  });

  it('put Cz at +Y, Fpz on the equator at +Z, T7 at +X and Oz at -Z', () => {
    expect(siteDirection('Cz')).toEqual([0, 1, 0]);
    expect(siteDirection('Fpz')).toEqual([0, 0, 1]);
    expect(siteDirection('T7')).toEqual([1, 0, 0]);
    expect(siteDirection('T8')).toEqual([-1, 0, 0]);
    expect(siteDirection('Oz')).toEqual([0, 0, -1]);
  });

  it('divide the midline arc from nasion to inion in tenths of 22.5 degrees', () => {
    const midline = ['Nz', 'Fpz', 'AFz', 'Fz', 'FCz', 'Cz', 'CPz', 'Pz', 'POz', 'Oz', 'Iz'] as const;
    for (let i = 0; i < midline.length; i += 1) {
      const direction = siteDirection(midline[i]!);
      expect(between(direction, VERTEX)).toBeCloseTo(Math.abs(5 - i) * 22.5, 12);
      if (i < 5) expect(direction[2]).toBeGreaterThan(0);
      if (i > 5) expect(direction[2]).toBeLessThan(0);
    }
    expect(NASION_ANGLE).toBe(112.5);
    expect(between(siteDirection('Nz'), siteDirection('Iz'))).toBeCloseTo(360 - 225, 12);
  });

  it('divide the coronal arc between the preauricular points likewise', () => {
    const coronal = ['LPA', 'T7', 'C5', 'C3', 'C1', 'Cz', 'C2', 'C4', 'C6', 'T8', 'RPA'] as const;
    for (let i = 0; i < coronal.length; i += 1) {
      const direction = siteDirection(coronal[i]!);
      expect(between(direction, VERTEX)).toBeCloseTo(Math.abs(5 - i) * 22.5, 12);
      expect(Math.abs(direction[2])).toBeLessThan(1e-15);
    }
    expect(siteDirection('T9')).toEqual(siteDirection('LPA'));
    expect(siteDirection('T10')).toEqual(siteDirection('RPA'));
  });

  it('divide the ring through Fpz, T7, Oz and T8 in tenths of each half', () => {
    const ring = ['Fpz', 'Fp1', 'AF7', 'F7', 'FT7', 'T7', 'TP7', 'P7', 'PO7', 'O1', 'Oz'] as const;
    for (let i = 0; i < ring.length; i += 1) {
      const direction = siteDirection(ring[i]!);
      expect(direction[1]).toBe(0);
      expect(azimuth(direction)).toBeCloseTo(18 * i, 12);
    }
  });

  it('space the sites of each row equally on the circle through its ends and its midline site', () => {
    const rows: SiteName[][] = [
      ['AF7', 'AF3', 'AFz', 'AF4', 'AF8'],
      ['F7', 'F5', 'F3', 'F1', 'Fz', 'F2', 'F4', 'F6', 'F8'],
      ['FT7', 'FC5', 'FC3', 'FC1', 'FCz', 'FC2', 'FC4', 'FC6', 'FT8'],
      ['T7', 'C5', 'C3', 'C1', 'Cz', 'C2', 'C4', 'C6', 'T8'],
      ['TP7', 'CP5', 'CP3', 'CP1', 'CPz', 'CP2', 'CP4', 'CP6', 'TP8'],
      ['P7', 'P5', 'P3', 'P1', 'Pz', 'P2', 'P4', 'P6', 'P8'],
      ['PO7', 'PO3', 'POz', 'PO4', 'PO8']
    ];
    for (const row of rows) {
      const points = row.map((name) => siteDirection(name));
      const first = points[0]!;
      const normal = cross(subtract(points[points.length - 1]!, first), subtract(points[(points.length - 1) / 2]!, first));
      const chord = length(subtract(points[1]!, first));
      for (let i = 0; i < points.length; i += 1) {
        // In the plane of the three anchors, and the same chord from each site to the next.
        expect(Math.abs(dot(subtract(points[i]!, first), normal)) / length(normal)).toBeLessThan(1e-15);
        if (i > 0) expect(length(subtract(points[i]!, points[i - 1]!))).toBeCloseTo(chord, 14);
      }
    }
  });

  it('are at the figures pinned here', () => {
    // check_sites.py compares the construction of every site with MNE's spherical montage. These pin its outcome.
    const pinned: [SiteName, Vec3][] = [
      ['F3', [0.5405428115434274, 0.5048841695501061, 0.6729824991977329]],
      ['AF3', [0.3553630238525017, 0.2779546235331784, 0.8924451515555091]],
      ['FC5', [0.8717399285716418, 0.3553369974574375, 0.33735013735263525]],
      ['CP1', [0.3583937096495093, 0.8540140546335331, -0.37711264016478707]],
      ['PO3', [0.3553630238525017, 0.2779546235331784, -0.8924451515555091]],
      ['Fp1', [0.3090169943749474, 0, 0.9510565162951536]],
      ['TP9', [0.8786616496665796, -0.3826834323650898, -0.2854944763011693]],
      ['M1', [0.7790598895575419, -0.573576436351046, -0.25313190266227803]]
    ];
    for (const [name, expected] of pinned) {
      const direction = siteDirection(name);
      for (let k = 0; k < 3; k += 1) expect(direction[k]).toBeCloseTo(expected[k]!, 14);
    }
  });

  it('put TP9, TP10 and the mastoids below the equator and behind the ears', () => {
    for (const name of ['TP9', 'TP10', 'M1', 'M2'] as const) {
      const direction = siteDirection(name);
      expect(direction[1]).toBeLessThan(0);
      expect(direction[2]).toBeLessThan(0);
    }
    expect(between(siteDirection('TP9'), VERTEX)).toBeCloseTo(112.5, 12);
    expect(azimuth(siteDirection('TP9'))).toBeCloseTo(108, 12);
    expect(azimuth(siteDirection('TP9'))).toBeCloseTo(azimuth(siteDirection('TP7')), 12);
    expect(between(siteDirection('M1'), VERTEX)).toBeCloseTo(112.5 + MASTOID_DROP, 12);
    expect(azimuth(siteDirection('M1'))).toBeCloseTo(108, 12);
    expect(between(siteDirection('M1'), siteDirection('TP9'))).toBeCloseTo(12.5, 12);
    expect(siteDirection('M1')[1]).toBeLessThan(siteDirection('TP9')[1]);
    expect(siteDirection('M1')[0]).toBeGreaterThan(0);
    expect(siteDirection('M2')[0]).toBeLessThan(0);
  });

  it('follow another convention when asked', () => {
    const equator = siteDirections(90);
    expect(equator.Nz).toEqual([0, 0, 1]);
    expect(equator.LPA).toEqual([1, 0, 0]);
    expect(between(equator.Fpz, VERTEX)).toBeCloseTo(72, 12);
    expect(between(equator.Fz, VERTEX)).toBeCloseTo(36, 12);
    expect(siteDirections(NASION_ANGLE)).toEqual(siteDirections());
    expect(() => siteDirections(10)).toThrow(RangeError);
    expect(() => siteDirections(Number.NaN)).toThrow(RangeError);
  });
});

describe('a site moved along the scalp', () => {
  it('stays put with no offset, and stays on the sphere with one', () => {
    for (const name of SITE_NAMES) {
      expect(between(siteWithOffset(name, 0, 0, RADIUS), siteDirection(name))).toBeLessThan(1e-13);
      expect(Math.abs(length(siteWithOffset(name, 7, -12, RADIUS)) - 1)).toBeLessThan(1e-15);
    }
    expect(siteWithOffset('Fpz', 0, 0, RADIUS)).toEqual([0, 0, 1]);
  });

  it('moves as far over the scalp as the offset is long', () => {
    for (const name of SITE_NAMES) {
      for (const [right, up] of [
        [10, 0],
        [0, 10],
        [-6, 8],
        [30, -40]
      ] as const) {
        const moved = siteWithOffset(name, right, up, RADIUS);
        const millimetres = (between(moved, siteDirection(name)) / DEGREES) * RADIUS * 1000;
        expect(millimetres).toBeCloseTo(Math.sqrt(right * right + up * up), 9);
      }
    }
  });

  it('moves up toward the vertex', () => {
    for (const name of SITE_NAMES) {
      if (name === 'Cz') continue;
      const from = siteDirection(name);
      const moved = siteWithOffset(name, 0, 5, RADIUS);
      expect(between(moved, VERTEX)).toBeCloseTo(between(from, VERTEX) - (0.005 / RADIUS) * DEGREES, 9);
      // Along the meridian: no turn about the vertical axis.
      expect(Math.abs(dot(cross(from, moved), VERTEX))).toBeLessThan(1e-15);
    }
    // A quarter of the way round, up from Fpz, is the vertex.
    const quarter = (Math.PI / 2) * RADIUS * 1000;
    expect(between(siteWithOffset('Fpz', 0, quarter, RADIUS), VERTEX)).toBeLessThan(1e-12);
  });

  it('moves right clockwise seen from above: to the right in front, to the left behind, forward on the left', () => {
    expect(siteWithOffset('Fpz', 10, 0, RADIUS)[0]).toBeLessThan(0);
    expect(siteWithOffset('Fpz', -10, 0, RADIUS)[0]).toBeGreaterThan(0);
    expect(siteWithOffset('Oz', 10, 0, RADIUS)[0]).toBeGreaterThan(0);
    expect(siteWithOffset('T7', 10, 0, RADIUS)[2]).toBeGreaterThan(0);
    expect(siteWithOffset('T8', 10, 0, RADIUS)[2]).toBeLessThan(0);
    // On the equator the level circle is a great circle: the height does not change.
    expect(siteWithOffset('Fpz', 10, 0, RADIUS)[1]).toBe(0);
    for (const name of SITE_NAMES) {
      if (name === 'Cz') continue;
      const from = siteDirection(name);
      const moved = siteWithOffset(name, 5, 0, RADIUS);
      // Clockwise from above, and at right angles to the meridian: the two ways leave the site square to each other.
      expect(dot(cross(from, moved), VERTEX)).toBeLessThan(0);
      const leaving = (to: Vec3): Vec3 => subtract(to, scale(from, dot(to, from)));
      const rightward = leaving(moved);
      const upward = leaving(siteWithOffset(name, 0, 5, RADIUS));
      expect(Math.abs(dot(rightward, upward))).toBeLessThan(1e-12 * length(rightward) * length(upward));
    }
  });

  it('has a convention at the vertex: right is the right, up is backward', () => {
    expect(siteWithOffset('Cz', 10, 0, RADIUS)[0]).toBeLessThan(0);
    expect(siteWithOffset('Cz', 10, 0, RADIUS)[2]).toBe(0);
    expect(siteWithOffset('Cz', 0, 10, RADIUS)[2]).toBeLessThan(0);
    expect(siteWithOffset('Cz', 0, 10, RADIUS)[0]).toBe(0);
    // What a site just in front of the vertex does.
    const nearly: Vec3 = [0, Math.cos(1e-6), Math.sin(1e-6)];
    const here = offsetAlongScalp(nearly, 10, 5, RADIUS);
    const there = siteWithOffset('Cz', 10, 5, RADIUS);
    for (let k = 0; k < 3; k += 1) expect(here[k]).toBeCloseTo(there[k]!, 5);
  });

  it('takes a direction of any length and refuses a head of no size', () => {
    expect(offsetAlongScalp([0, 0, 3], 10, 0, RADIUS)).toEqual(siteWithOffset('Fpz', 10, 0, RADIUS));
    expect(() => offsetAlongScalp([0, 0, 1], 10, 0, 0)).toThrow(RangeError);
    expect(() => offsetAlongScalp([0, 0, 0], 10, 0, RADIUS)).toThrow(RangeError);
  });
});

describe('the eyes', () => {
  const eye = eyes(RADIUS);

  it('are 63 mm apart, level with the nasion, and touch the surface from inside', () => {
    expect(eye.leftCentre[0] - eye.rightCentre[0]).toBeCloseTo(EYE_SEPARATION, 15);
    expect(eye.rightCentre).toEqual([-eye.leftCentre[0], eye.leftCentre[1], eye.leftCentre[2]]);
    expect(eye.leftCentre[1]).toBeCloseTo(RADIUS * siteDirection('Nz')[1], 15);
    expect(length(eye.leftCentre) + EYE_RADIUS).toBeCloseTo(RADIUS, 15);
    expect(eye.leftCentre[2]).toBeGreaterThan(0);
    expect(2 * EYE_RADIUS).toBe(0.024);
    expect(EYE_SEPARATION).toBe(0.063);
  });

  it('have their outer corners on the scalp, level with them and 14 mm further out', () => {
    expect(Math.abs(length(eye.leftCanthus) - 1)).toBeLessThan(1e-15);
    expect(eye.rightCanthus).toEqual([-eye.leftCanthus[0], eye.leftCanthus[1], eye.leftCanthus[2]]);
    expect(RADIUS * eye.leftCanthus[1]).toBeCloseTo(eye.leftCentre[1], 15);
    expect(RADIUS * eye.leftCanthus[0] - eye.leftCentre[0]).toBeCloseTo(CANTHUS_FROM_EYE_CENTRE, 15);
    expect(eye.leftCanthus[2]).toBeGreaterThan(0);
  });

  it('put E1 a centimetre below and outside the left corner, E2 a centimetre above and outside the right', () => {
    const corner = (direction: Vec3, canthus: Vec3): number => (between(direction, canthus) / DEGREES) * RADIUS * 1000;
    expect(corner(eye.e1, eye.leftCanthus)).toBeCloseTo(10 * Math.SQRT2, 9);
    expect(corner(eye.e2, eye.rightCanthus)).toBeCloseTo(10 * Math.SQRT2, 9);
    // E1: lower, and further to the left.
    expect(between(eye.e1, VERTEX)).toBeGreaterThan(between(eye.leftCanthus, VERTEX));
    expect(azimuth(eye.e1)).toBeGreaterThan(azimuth(eye.leftCanthus));
    expect(eye.e1[0]).toBeGreaterThan(0);
    // E2: higher, and further to the right.
    expect(between(eye.e2, VERTEX)).toBeLessThan(between(eye.rightCanthus, VERTEX));
    expect(azimuth(eye.e2)).toBeLessThan(azimuth(eye.rightCanthus));
    expect(eye.e2[0]).toBeLessThan(0);
    expect(eye.e1).toEqual(offsetAlongScalp(eye.leftCanthus, -10, -10, RADIUS));
    expect(eye.e2).toEqual(offsetAlongScalp(eye.rightCanthus, 10, 10, RADIUS));
    for (const direction of [eye.e1, eye.e2]) expect(Math.abs(length(direction) - 1)).toBeLessThan(1e-15);
  });

  it('keep their size on a larger head and do not fit a head too small', () => {
    const large = eyes(0.1);
    expect(large.leftCentre[0]).toBe(eye.leftCentre[0]);
    expect(length(large.leftCentre) + EYE_RADIUS).toBeCloseTo(0.1, 15);
    expect(length(scale(large.leftCanthus, 0.1))).toBeCloseTo(0.1, 15);
    expect(() => eyes(0.04)).toThrow(RangeError);
  });
});
