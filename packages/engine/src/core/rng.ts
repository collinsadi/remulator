// Keyed randomness.
//
// Every random number in a night is a pure function of where it is used: the night's seed, a named
// stream, and a place in simulated time. It never depends on how many numbers were drawn before
// it. That one property gives three things at once: the same night on every machine, a jump into
// the middle of a night that equals playing through to it, and what-if branches that differ from
// the original only through the change that was made.
//
// The generator is Threefry 2x32 with 20 rounds (Salmon, Moraes, Dror and Shaw, "Parallel random
// numbers: as easy as 1, 2, 3", 2011). It turns a 64-bit key and a 64-bit counter into 64 random
// bits with nothing but 32-bit additions, rotations and exclusive-ors, all of which the language
// defines exactly.

import { log, normalQuantile } from './maths.ts';

// The two halves of the last block. Set by block().
let r0 = 0;
let r1 = 0;

/** One block of Threefry 2x32-20: key (k0, k1), counter (c0, c1). The result is left in r0 and r1. */
function block(k0: number, k1: number, c0: number, c1: number): void {
  const k2 = (0x1bd11bda ^ k0 ^ k1) | 0;
  let x0 = (c0 + k0) | 0;
  let x1 = (c1 + k1) | 0;

  x0 = (x0 + x1) | 0;
  x1 = (x1 << 13) | (x1 >>> 19);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 15) | (x1 >>> 17);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 26) | (x1 >>> 6);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 6) | (x1 >>> 26);
  x1 ^= x0;
  x0 = (x0 + k1) | 0;
  x1 = (x1 + k2 + 1) | 0;

  x0 = (x0 + x1) | 0;
  x1 = (x1 << 17) | (x1 >>> 15);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 29) | (x1 >>> 3);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 16) | (x1 >>> 16);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 24) | (x1 >>> 8);
  x1 ^= x0;
  x0 = (x0 + k2) | 0;
  x1 = (x1 + k0 + 2) | 0;

  x0 = (x0 + x1) | 0;
  x1 = (x1 << 13) | (x1 >>> 19);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 15) | (x1 >>> 17);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 26) | (x1 >>> 6);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 6) | (x1 >>> 26);
  x1 ^= x0;
  x0 = (x0 + k0) | 0;
  x1 = (x1 + k1 + 3) | 0;

  x0 = (x0 + x1) | 0;
  x1 = (x1 << 17) | (x1 >>> 15);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 29) | (x1 >>> 3);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 16) | (x1 >>> 16);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 24) | (x1 >>> 8);
  x1 ^= x0;
  x0 = (x0 + k1) | 0;
  x1 = (x1 + k2 + 4) | 0;

  x0 = (x0 + x1) | 0;
  x1 = (x1 << 13) | (x1 >>> 19);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 15) | (x1 >>> 17);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 26) | (x1 >>> 6);
  x1 ^= x0;
  x0 = (x0 + x1) | 0;
  x1 = (x1 << 6) | (x1 >>> 26);
  x1 ^= x0;
  x0 = (x0 + k2) | 0;
  x1 = (x1 + k0 + 5) | 0;

  r0 = x0 >>> 0;
  r1 = x1 >>> 0;
}

/** The raw generator, for its known-answer test: returns [r0, r1] as unsigned 32-bit numbers. */
export function threefry2x32(k0: number, k1: number, c0: number, c1: number): [number, number] {
  block(k0 | 0, k1 | 0, c0 | 0, c1 | 0);
  return [r0, r1];
}

/**
 * A stream of random numbers: one named use of randomness in one night. Numbers are read from it
 * by place, in any order.
 */
export interface Stream {
  readonly k0: number;
  readonly k1: number;
}

/**
 * The stream for one use of randomness. `id` names the use; `a` and `b` tell apart its copies (one
 * for each patch of cortex, say). A stream's numbers have nothing to do with any other stream's.
 */
export function stream(seed: number, id: number, a = 0, b = 0): Stream {
  block(seed | 0, id | 0, a | 0, b | 0);
  return { k0: r0 | 0, k1: r1 | 0 };
}

const TWO_32 = 4294967296;
const TWO_NEG_32 = 1 / TWO_32;
const TWO_NEG_53 = 1 / 9007199254740992;

/** 32 random bits at a place, as a whole number from 0 to 2^32 - 1. */
export function bits(s: Stream, index: number, sub = 0): number {
  block(s.k0, s.k1, index | 0, sub | 0);
  return r0;
}

/** A number from 0 up to, but never reaching, 1. */
export function uniform(s: Stream, index: number, sub = 0): number {
  block(s.k0, s.k1, index | 0, sub | 0);
  return ((r0 >>> 5) * 67108864 + (r1 >>> 6)) * TWO_NEG_53;
}

/** A number strictly between 0 and 1, safe to take the logarithm of. */
export function uniformOpen(s: Stream, index: number, sub = 0): number {
  block(s.k0, s.k1, index | 0, sub | 0);
  return ((r0 >>> 5) * 67108864 + (r1 >>> 6) + 0.5) * TWO_NEG_53;
}

/** A whole number from 0 to n - 1. */
export function below(s: Stream, n: number, index: number, sub = 0): number {
  return Math.floor(uniform(s, index, sub) * n);
}

/** True with probability p. */
export function chance(s: Stream, p: number, index: number, sub = 0): boolean {
  return uniform(s, index, sub) < p;
}

/** A standard normal number. */
export function normal(s: Stream, index: number, sub = 0): number {
  return normalQuantile(uniformOpen(s, index, sub));
}

/** A number from an exponential distribution with the given mean. */
export function exponential(s: Stream, mean: number, index: number, sub = 0): number {
  return -mean * log(uniformOpen(s, index, sub));
}

/**
 * White noise on a grid of samples: `out[i]` is the standard normal number for sample `first + i`
 * of the stream. A sample's value depends only on its own number, so any stretch can be made on
 * its own and always agrees with any other stretch that overlaps it.
 */
export function fillNormal(s: Stream, first: number, out: Float32Array | Float64Array, offset = 0, count = out.length - offset): void {
  const k0 = s.k0;
  const k1 = s.k1;
  let n = first;
  let i = offset;
  const end = offset + count;
  // Each block serves two samples: an even sample and the odd one after it.
  if (i < end && (n & 1) === 1) {
    block(k0, k1, (n - 1) / 2, 0x6e6f726d);
    out[i] = normalQuantile((r1 + 0.5) * TWO_NEG_32);
    i += 1;
    n += 1;
  }
  for (; i + 1 < end; i += 2, n += 2) {
    block(k0, k1, n / 2, 0x6e6f726d);
    out[i] = normalQuantile((r0 + 0.5) * TWO_NEG_32);
    out[i + 1] = normalQuantile((r1 + 0.5) * TWO_NEG_32);
  }
  if (i < end) {
    block(k0, k1, n / 2, 0x6e6f726d);
    out[i] = normalQuantile((r0 + 0.5) * TWO_NEG_32);
  }
}

// One sixteen-bit number, from 0 to 65535, moved to the middle and scaled to a spread of 1.
const HALF_SPAN = 32767.5;
const PER_SPREAD = 5.285799584260603e-5;

/**
 * White noise on a grid of samples, for where many samples are then summed: by a filter, or by a
 * transform. `out[i]` is the value for sample `first + i` of the stream, with a mean of 0 and a
 * spread of 1. Each value is even over its range instead of bell-shaped, which costs a quarter of
 * the work; a sum of many of them is bell-shaped all the same. As with `fillNormal`, a sample's
 * value depends only on its own number.
 */
export function fillNoise(s: Stream, first: number, out: Float32Array | Float64Array, offset = 0, count = out.length - offset): void {
  const k0 = s.k0;
  const k1 = s.k1;
  const end = offset + count;
  let i = offset;
  let n = first;
  // Each block serves four samples: those whose numbers share everything but their last two bits.
  while (i < end) {
    const quarter = n & 3;
    block(k0, k1, (n - quarter) / 4, 0x6e6f6973);
    if (quarter === 0 && i + 3 < end) {
      out[i] = ((r0 & 0xffff) - HALF_SPAN) * PER_SPREAD;
      out[i + 1] = ((r0 >>> 16) - HALF_SPAN) * PER_SPREAD;
      out[i + 2] = ((r1 & 0xffff) - HALF_SPAN) * PER_SPREAD;
      out[i + 3] = ((r1 >>> 16) - HALF_SPAN) * PER_SPREAD;
      i += 4;
      n += 4;
      continue;
    }
    // The ragged start or end of a stretch: one sample at a time.
    const word = quarter < 2 ? r0 : r1;
    out[i] = (((quarter & 1) === 0 ? word & 0xffff : word >>> 16) - HALF_SPAN) * PER_SPREAD;
    i += 1;
    n += 1;
  }
}

/**
 * The names of every stream the engine uses. A stream's number never changes once it has been
 * used, and a new use takes a new number, so adding one never changes another.
 */
export const STREAM = {
  /** Used only by tests. */
  test: 1,
  /** The slow drivers of the night: one set of draws for each second. */
  drivers: 2,
  /** A sleeper's own quirks. Keyed by the sleeper's signature, not by the night's seed. */
  sleeper: 3,
  /** The slow tracks that follow from the drivers: how strong the alpha rhythm is, muscle tone. */
  tracks: 4,
  slowWaves: 5,
  spindles: 6,
  spindleClusters: 7,
  sharpWaves: 8,
  eyes: 9,
  muscle: 10,
  breaths: 11,
  heart: 12,
  /** The white noise behind each patch of cortex. One copy for each patch. */
  cortex: 13,
  /** How the level of the background swells and ebbs. One copy for the whole head and one for each patch. */
  swell: 14,
  /** The white noise behind each muscle. One copy for each muscle. */
  muscleNoise: 15,
  /** The noise of a device's own amplifier. One copy for each channel. */
  amplifier: 16,
  /** What differs from channel to channel in a device: how much mains hum each picks up, and the like. */
  channels: 17,
  /** The slow wander of the oxygen in the blood. */
  blood: 18,
  /** What differs from one electrode to the next: how well each sits, and how it is knocked when the sleeper moves. */
  contact: 19,
  /** What the way to the recorder does to a device's samples: the packets lost in the air, and how far its clock is off. */
  link: 20,
  /** What the sleeper is living through, which no recording shows outright: one set of draws for each slot of ten seconds. */
  dreams: 21,
  /** What a band's other sensors read: how the head settles and is shaken, and the light at the forehead. Keyed by the device where it is the band's own. */
  sensors: 22,
  /** A rat's day: one set of draws for each bout of wake or sleep. */
  ratDay: 23,
  /** A rat's events: its spindles, its twitches and its heartbeats, each with draws of its own. */
  ratEvents: 24,
  /** The background of a rat's cortex: one stream of noise for each screw's patch. */
  ratCortex: 25,
  /** The noise of a rat's neck muscle. */
  ratMuscle: 26,
  /** A rat's tether: one set of draws for each second of a long wake, for a tug that may start in it. */
  ratTether: 27
} as const;
