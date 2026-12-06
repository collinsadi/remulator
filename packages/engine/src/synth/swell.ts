// The level of the background is never still. Over a few seconds it swells and ebbs, partly over
// the whole head at once and partly in each patch by itself. Recordings show it: within half a
// minute the size of the trace wanders enough to give its values heavier tails than steady noise
// has. Deep sleep is steadier. The swell is read from keyed, smooth randomness, so it can be read
// at any moment of the night without the moments before it.

import { exp, smoothstep } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { stream, STREAM, type Stream } from '../core/rng.ts';
import { background as bg } from '../params/spectra.ts';
import { NREM } from '../score/drivers.ts';
import type { Score } from '../score/score.ts';

export interface Swell {
  /** How many times its usual size the background of patch `patch` is at a moment of the night. */
  at(patch: number, time: number): number;
}

export function createSwell(score: Score, patches: number): Swell {
  const seed = score.config.seed;
  const run = score.drivers;
  const last = run.seconds - 1;
  const head = stream(seed, STREAM.swell, 0);
  const own = Array.from({ length: patches }, (_, patch) => stream(seed, STREAM.swell, 1 + patch));
  const { spread, shared, fastSeconds, slowSeconds, steadyDeep } = bg.swell;
  /** How far into deep sleep a second is, from 0 to 1. */
  const deep = (second: number): number => (run.hidden[second] === NREM ? smoothstep(0.3, 0.5, run.depth[second]!) : 0);
  const together = Math.sqrt(shared);
  const apart = Math.sqrt(1 - shared);
  // A quick wander and a slow one, in shares that keep the spread of the two together at one.
  const walk = (s: Stream, time: number): number =>
    0.75 * wander(s, time, fastSeconds, 0) + 0.6614378277661477 * wander(s, time, slowSeconds, 1);
  // Every patch asks for the head's share at the same moments: the last one is kept.
  let headAt = NaN;
  let headWalk = 0;
  return {
    at(patch, time) {
      if (time !== headAt) {
        headAt = time;
        headWalk = walk(head, time);
      }
      // The state of a second is reached over that second, from the second before.
      const whole = Math.floor(time);
      const second = Math.min(last, Math.max(0, whole));
      const before = Math.max(0, second - 1);
      const now = time - whole;
      const wide = spread * (1 - steadyDeep * (deep(before) * (1 - now) + deep(second) * now));
      // Less its own average, so that the swell leaves the power of the background where it was.
      return exp(wide * (together * headWalk + apart * walk(own[patch]!, time)) - wide * wide);
    }
  };
}
