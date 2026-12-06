// Slow, smooth randomness with a place in time: a value that wanders, and that can be read at any
// moment without having read the moments before it.

import { normal, type Stream } from './rng.ts';

/** A smooth S-curve from 0 to 1. */
const ease = (x: number) => x * x * (3 - 2 * x);

// The last pairs of knots that were read. A walk along time asks for the same pair many times
// over, and each is two draws from the generator: remembering them changes no value and saves
// most of the work.
const KEPT = 32;
const keptK0 = new Int32Array(KEPT);
const keptK1 = new Int32Array(KEPT);
const keptSub = new Int32Array(KEPT).fill(-1);
const keptKnot = new Float64Array(KEPT);
const keptFrom = new Float64Array(KEPT);
const keptTo = new Float64Array(KEPT);

function strand(s: Stream, time: number, period: number, sub: number): number {
  const at = time / period;
  const knot = Math.floor(at);
  const w = ease(at - knot);
  const slot = (sub ^ s.k0 ^ (s.k1 >>> 7)) & (KEPT - 1);
  if (keptSub[slot] !== sub || keptKnot[slot] !== knot || keptK0[slot] !== s.k0 || keptK1[slot] !== s.k1) {
    keptSub[slot] = sub;
    keptKnot[slot] = knot;
    keptK0[slot] = s.k0;
    keptK1[slot] = s.k1;
    keptFrom[slot] = normal(s, knot, sub);
    keptTo[slot] = normal(s, knot + 1, sub);
  }
  return (1 - w) * keptFrom[slot]! + w * keptTo[slot]!;
}

/**
 * A value that wanders smoothly around zero with a spread of about one, changing over roughly
 * `period` seconds. Two interleaved strands keep its spread nearly even from moment to moment.
 */
export function wander(s: Stream, time: number, period: number, sub = 0): number {
  return (strand(s, time, period, 2 * sub) + strand(s, time + period / 2, period, 2 * sub + 1)) * 0.8528028654224418;
}
