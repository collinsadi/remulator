// The background of the cortex: the ongoing activity that events ride on.
//
// Every patch of cortex has a stream of white noise of its own, keyed by the night's seed and by
// the sample's place in the night. The noise is shaped, block by block, into activity with the
// spectrum of the state the sleeper is in, and mixed so that neighbouring patches resemble each
// other more than distant ones, and more at low frequencies than at high ones.
//
// Because the noise underneath never changes, any stretch of the night can be made on its own and
// always agrees with any other stretch that overlaps it: a jump into the night gives exactly what
// playing through gives. Nothing is carried from one block to the next.
//
// A block is four seconds of output. It is made from eight seconds of noise (two seconds of
// margin before it and a second and a half after what is used) at half the output rate, shaped in
// the frequency domain and brought back at the full rate. A shaping reaches no further than a
// second and a half each way (`compact` sees to that), so within what is used, two blocks that
// shape the same noise the same way give the same samples. Where one block hands over to the
// next, the two shapings are cross-faded over the first half second of the new block: when the
// state has not changed between them the hand-over cannot be seen at all.

import { fft, fftPlan } from '../core/fft.ts';
import { fillNormal, type Stream } from '../core/rng.ts';

/** Samples a second of every fast source: cortex, eyes, muscle and heart. */
export const FS = 256;
/** Output samples in a block. */
export const BLOCK = 1024;
/** Output samples over which a block takes over from the one before. */
export const FADE = 128;

const NOISE_SPAN = 1024; // noise samples behind a block: eight seconds at half the output rate
const OUT_SPAN = 2048; // the same eight seconds at the output rate
const MARGIN = 512; // output samples of margin before the block
/** Frequency bins that carry anything: up to 64 Hz, an eighth of a hertz apart. */
export const BINS = NOISE_SPAN / 2;
/** The frequency of a bin, in hertz. */
export const BIN_HZ = FS / 2 / NOISE_SPAN;

/** The transform of one stream's noise over a block's eight seconds: bins 0 to BINS - 1. */
export interface NoiseSpectrum {
  re: Float64Array;
  im: Float64Array;
}

const forward = fftPlan(NOISE_SPAN);
const inverse = fftPlan(OUT_SPAN);
const scratchRe = new Float64Array(OUT_SPAN);
const scratchIm = new Float64Array(OUT_SPAN);

/** The noise of a stream over the eight seconds behind block `block`, as its transform. */
export function noiseSpectrum(stream: Stream, block: number): NoiseSpectrum {
  const re = new Float64Array(NOISE_SPAN);
  const im = new Float64Array(NOISE_SPAN);
  // Noise sample k sits at output sample 2k. The span starts two seconds before the block.
  fillNormal(stream, (block * BLOCK - MARGIN) / 2, re);
  fft(forward, re, im);
  return { re: re.subarray(0, BINS), im: im.subarray(0, BINS) };
}

/**
 * Brings a spectrum back to a signal. `re` and `im` hold bins 0 to BINS - 1 of the shaped noise.
 * Returns the block's own samples followed by the FADE samples that run on into the next block.
 */
export function toSignal(re: Float64Array, im: Float64Array, out: Float32Array = new Float32Array(BLOCK + FADE)): Float32Array {
  scratchRe.fill(0);
  scratchIm.fill(0);
  // A real signal: each bin with its mirror image.
  scratchRe[0] = re[0]!;
  for (let m = 1; m < BINS; m += 1) {
    scratchRe[m] = re[m]!;
    scratchIm[m] = im[m]!;
    scratchRe[OUT_SPAN - m] = re[m]!;
    scratchIm[OUT_SPAN - m] = -im[m]!;
  }
  fft(inverse, scratchRe, scratchIm, true);
  // The inverse divides by its own length, which is twice the noise's: put the factor of two back.
  for (let i = 0; i < BLOCK + FADE; i += 1) out[i] = 2 * scratchRe[MARGIN + i]!;
  return out;
}

/**
 * The height to give a bin so that the signal has a wanted power there.
 * `density` is the power wanted, in units squared per hertz (one-sided).
 */
export function binGain(density: number): number {
  // White noise of unit variance at half the output rate has a one-sided density of 1 / 64 per hertz.
  return 8 * Math.sqrt(density);
}

/** How far a shaping reaches each way, in samples of noise: a second and a half. */
const REACH = 192;
const kernelRe = new Float64Array(NOISE_SPAN);
const kernelIm = new Float64Array(NOISE_SPAN);

/**
 * Makes a shaping compact. `gain` holds the height wanted at each bin. As it stands, such a
 * shaping can reach across the whole eight seconds and wrap around their ends. Here its reach in
 * time is tapered to nothing at a second and a half, which blurs its shape in frequency by about
 * half a hertz and changes nothing else.
 */
export function compact(gain: Float32Array): void {
  kernelRe.fill(0);
  kernelIm.fill(0);
  kernelRe[0] = gain[0]!;
  for (let m = 1; m < BINS; m += 1) {
    kernelRe[m] = gain[m]!;
    kernelRe[NOISE_SPAN - m] = gain[m]!;
  }
  fft(forward, kernelRe, kernelIm, true);
  for (let k = 0; k < NOISE_SPAN; k += 1) {
    const away = k < NOISE_SPAN - k ? k : NOISE_SPAN - k;
    if (away >= REACH) kernelRe[k] = 0;
    else {
      const x = away / REACH;
      // A raised cosine, written without one: 1 at the middle, 0 at the reach, smooth at both.
      const taper = 1 - x * x * (3 - 2 * x);
      kernelRe[k] = kernelRe[k]! * taper;
    }
    kernelIm[k] = 0;
  }
  fft(forward, kernelRe, kernelIm);
  for (let m = 0; m < BINS; m += 1) gain[m] = kernelRe[m]!;
}

/** The weight of the new block at each sample of the hand-over: a smooth rise from 0 to 1. */
export const FADE_IN = (() => {
  const weights = new Float32Array(FADE);
  for (let i = 0; i < FADE; i += 1) {
    const x = (i + 0.5) / FADE;
    weights[i] = x * x * (3 - 2 * x);
  }
  return weights;
})();
