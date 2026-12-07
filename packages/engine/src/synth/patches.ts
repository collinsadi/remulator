// The patches of cortex the engine models, where each lies in the head, and how much of each an
// electrode anywhere on the scalp picks up.
//
// A patch is a cap of cortex a little under the surface of the brain, centred under one of the
// usual sites, with all its sources pointing outward. What it does is given in microvolts as an
// electrode straight above it would read it (against a far reference). The gain of any other
// electrode for that patch is then a plain number, 1 straight above and falling away from there,
// worked out through the shells of the head.

import { cos, sin, TAU } from '../core/maths.ts';
import { siteDirection, type SiteName } from '../head/sites.ts';
import { leadField, type Dipole, type Head } from '../head/sphere.ts';
import { cross, unit, type Vec3 } from '../head/vector.ts';
import { where } from '../params/events.ts';
import { head as hp } from '../params/head.ts';
import type { EventWeights } from './cortex-events.ts';
import type { Patch } from './cortex.ts';

/** The site each patch lies under, its region (frontal, central, parietal, occipital, temporal) and its side. */
const LAYOUT: readonly (readonly [SiteName, number, number])[] = [
  ['Fp1', 0, -1],
  ['Fp2', 0, 1],
  ['F3', 0, -1],
  ['F4', 0, 1],
  ['Fz', 0, 0],
  ['C3', 1, -1],
  ['C4', 1, 1],
  ['Cz', 1, 0],
  ['P3', 2, -1],
  ['P4', 2, 1],
  ['Pz', 2, 0],
  ['O1', 3, -1],
  ['O2', 3, 1],
  ['T7', 4, -1],
  ['T8', 4, 1]
];

export const PATCHES: readonly Patch[] = LAYOUT.map(([name, region, side]) => ({
  name,
  region,
  side,
  polar: name === 'Fp1' || name === 'Fp2',
  direction: siteDirection(name)
}));

/** The sources of one patch: one at its centre, and two rings round it, all pointing outward. */
function dipolesOf(patch: Patch, head: Head): Dipole[] {
  const centre = patch.direction;
  // Two directions at right angles to the patch's own, to turn round it.
  const aside = unit(cross(centre, centre[1] > 0.9 || centre[1] < -0.9 ? [1, 0, 0] : [0, 1, 0]));
  const across = cross(centre, aside);
  const radius = hp.patchDepth * head.scalpRadius;
  const dipoles: Dipole[] = [];
  const add = (away: number, round: number): void => {
    const s = sin(away);
    const c = cos(away);
    const sideways = s * cos(round);
    const upward = s * sin(round);
    const direction: Vec3 = [
      c * centre[0] + sideways * aside[0] + upward * across[0],
      c * centre[1] + sideways * aside[1] + upward * across[1],
      c * centre[2] + sideways * aside[2] + upward * across[2]
    ];
    dipoles.push({ position: [radius * direction[0], radius * direction[1], radius * direction[2]], orientation: direction });
  };
  add(0, 0);
  for (let k = 0; k < 6; k += 1) add(hp.patchSpread / 2, (TAU * k) / 6);
  for (let k = 0; k < 12; k += 1) add(hp.patchSpread, (TAU * (k + 0.5)) / 12);
  return dipoles;
}

/**
 * How much of each patch each electrode picks up. `directions` are the electrodes, as directions
 * from the centre of the head. The gain of electrode e for patch p is at `e * PATCHES.length + p`:
 * 1 for an electrode straight above the patch. No reference is taken.
 */
export function patchGains(head: Head, directions: readonly Vec3[]): Float64Array {
  const count = PATCHES.length;
  const gains = new Float64Array(directions.length * count);
  PATCHES.forEach((patch, p) => {
    const dipoles = dipolesOf(patch, head);
    // The last electrode is the point straight above the patch, which sets the scale.
    const field = leadField(head, dipoles, [...directions, patch.direction]);
    const total = (electrode: number): number => {
      let sum = 0;
      for (let d = 0; d < dipoles.length; d += 1) sum += field.values[electrode * dipoles.length + d]!;
      return sum;
    };
    const above = total(directions.length);
    for (let e = 0; e < directions.length; e += 1) gains[e * count + p] = total(e) / above;
  });
  return gains;
}

/**
 * How strongly each kind of event shows over each patch. The size of an event is given as a lab
 * reads it (a slow wave at F4 against M1, a spindle at C4 against M1, a vertex sharp wave or a
 * sawtooth wave at Cz against M1), so the weights are scaled through the head to make it so.
 */
export function eventWeights(head: Head): EventWeights {
  const count = PATCHES.length;
  const sites: SiteName[] = ['F4', 'C4', 'Cz', 'M1'];
  const gains = patchGains(head, sites.map(siteDirection));
  const scaled = (shape: (patch: Patch) => number, site: number): Float64Array => {
    const weights = new Float64Array(count);
    let read = 0;
    PATCHES.forEach((patch, p) => {
      weights[p] = shape(patch);
      read += weights[p]! * (gains[site * count + p]! - gains[3 * count + p]!);
    });
    for (let p = 0; p < count; p += 1) weights[p] = weights[p]! / read;
    return weights;
  };
  return {
    slowWave: scaled((patch) => where.slowWave[patch.region]! * (patch.polar ? where.polarSlowWave : 1), 0),
    fastSpindle: scaled((patch) => where.fastSpindle[patch.region]!, 1),
    slowSpindle: scaled((patch) => where.slowSpindle[patch.region]!, 0),
    vertex: scaled((patch) => where.vertex[patch.region]! * (patch.side === 0 ? 1 : where.vertexAside), 2),
    sawtooth: scaled((patch) => where.sawtooth[patch.region]! * (patch.side === 0 ? 1 : where.sawtoothAside), 2)
  };
}
