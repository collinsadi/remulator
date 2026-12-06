// Slow, smooth randomness with a place in time: a value that wanders, and that can be read at any
// moment without having read the moments before it.

import { normal, type Stream } from './rng.ts';

/** A smooth S-curve from 0 to 1. */
const ease = (x: number) => x * x * (3 - 2 * x);

function strand(s: Stream, time: number, period: number, sub: number): number {
  const at = time / period;
  const knot = Math.floor(at);
  const w = ease(at - knot);
  return (1 - w) * normal(s, knot, sub) + w * normal(s, knot + 1, sub);
}

/**
 * A value that wanders smoothly around zero with a spread of about one, changing over roughly
 * `period` seconds. Two interleaved strands keep its spread nearly even from moment to moment.
 */
export function wander(s: Stream, time: number, period: number, sub = 0): number {
  return (strand(s, time, period, 2 * sub) + strand(s, time + period / 2, period, 2 * sub + 1)) * 0.8528028654224418;
}
