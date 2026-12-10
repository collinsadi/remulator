// The background of every patch of cortex over a block of the night.
//
// Four backgrounds share the same noise and differ only in how it is shaped: relaxed wake with the
// alpha rhythm in, wake without it (and the first drowsing), NREM sleep at the depth of the
// moment, and REM. The two of sleep have each a second shaping, for while the sleeper is living
// through something: less slow activity at the back of the head, and a little more that is fast.
// At each sample the sleeper's state says how much of each is heard. Because all are shapings of
// one noise, moving from one to another is a change of spectrum, never a cross-fade between
// unrelated signals.

import { clamp, exp, pow, smoothstep } from '../core/maths.ts';
import { stream, STREAM } from '../core/rng.ts';
import { where } from '../params/events.ts';
import { background as bg, topography, type Aperiodic } from '../params/spectra.ts';
import { curve } from '../score/curve.ts';
import { NREM, REM, WAKE } from '../score/drivers.ts';
import type { Score } from '../score/score.ts';
import { overlapping } from '../score/table.ts';
import { BIN_HZ, binGain, BINS, BLOCK, compact, FADE, FADE_IN, FS, noiseSpectrum, toSignal, type NoiseSpectrum } from './background.ts';
import { fastMore, nremLevel, slowLeft } from './levels.ts';
import { createSwell } from './swell.ts';

/** A patch of cortex: where it is, which region it belongs to, and which side of the head it is on. */
export interface Patch {
  name: string;
  /** 0 frontal, 1 central, 2 parietal, 3 occipital, 4 temporal. */
  region: number;
  /** -1 left, 0 midline, 1 right. */
  side: number;
  /** True for the patches at the frontal pole, where slow activity is largest. */
  polar?: boolean;
  /** The direction of its centre from the centre of the head: a unit vector. */
  direction: readonly [number, number, number];
}

/** The backgrounds, by number. The last two are those of sleep and of REM with an experience under way. */
const ALPHA = 0;
const DROWSY = 1;
const SLEEP = 2;
const DREAM = 3;
const SLEEP_LIVED = 4;
const DREAM_LIVED = 5;
const BASES = 6;

const DEPTH_STEPS = 50;
/** Samples between two readings of the swell of the background: a quarter of a second. */
const SWELL_STEP = 64;

/** A bump in the spectrum at a bin: a rhythm's power spread over its width. */
function bump(hz: number, centre: number, width: number, power: number): number {
  const x = (hz - centre) / width;
  return (power / (width * 2.5066282746310002)) * exp(-0.5 * x * x);
}

function aperiodic(hz: number, shape: Aperiodic, knee: number): number {
  const effective = Math.sqrt((hz * hz + knee * knee) / (1 + knee * knee));
  let density = shape.at1Hz / pow(effective, shape.slope);
  if (hz > shape.cornerHz) density /= pow(hz / shape.cornerHz, shape.extraSlope);
  return density;
}

/** What every background shares: nothing above the top. */
function edges(hz: number): number {
  return 1 - smoothstep(bg.topHz - 6, bg.topHz + 3, hz);
}

export interface Cortex {
  readonly patches: readonly Patch[];
  /** The background of every patch over block `index`: BLOCK samples for each patch, in microvolts over the patch. */
  block(index: number): Float32Array[];
}

export function createCortex(score: Score, patches: readonly Patch[]): Cortex {
  const count = patches.length;
  const seed = score.config.seed;
  const sleeper = score.sleeper;
  const run = score.drivers;
  const patchStreams = patches.map((_, i) => stream(seed, STREAM.cortex, i));
  const swell = createSwell(score, count);

  // ---------------------------------------------------------------- how alike patches are

  // The mixing that makes patches alike in proportion to their nearness: the triangular root of
  // exp(-distance / reach). It is the same at every frequency, as it is in recordings, where two
  // channels are about as alike in one band as in another.
  const mix = new Float64Array(count * count);
  {
    const alike = new Float64Array(count * count);
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j < count; j += 1) {
        const a = patches[i]!.direction;
        const b = patches[j]!.direction;
        // The straight distance between the two, with the way across the midline counted short:
        // the two sides of the head are more alike than its front and its back.
        const across = (a[0] - b[0]) * bg.sidesAlike;
        const distance = Math.sqrt(across * across + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
        alike[i * count + j] = exp(-distance / bg.reach);
      }
    }
    // Cholesky: alike = mix × its transpose.
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j <= i; j += 1) {
        let sum = alike[i * count + j]!;
        for (let k = 0; k < j; k += 1) sum -= mix[i * count + k]! * mix[j * count + k]!;
        mix[i * count + j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / mix[j * count + j]!;
      }
    }
  }

  // ---------------------------------------------------------------- the shaping of each background

  /** The gains that shape one background: for each patch, the height wanted at each bin. */
  const shapings = new Map<number, Float32Array[]>();

  function shapingFor(basis: number, depthStep: number): Float32Array[] {
    const key = basis === SLEEP ? BASES + depthStep : basis === SLEEP_LIVED ? BASES + DEPTH_STEPS + 1 + depthStep : basis;
    const known = shapings.get(key);
    if (known) return known;
    const depth = depthStep / DEPTH_STEPS;
    const gains: Float32Array[] = [];
    // With an experience under way the background is that of the same sleep, changed where the experience leaves its trace.
    const lived = basis === SLEEP_LIVED || basis === DREAM_LIVED;
    const kind = basis === SLEEP_LIVED ? SLEEP : basis === DREAM_LIVED ? DREAM : basis;

    for (let p = 0; p < count; p += 1) {
      const { region, polar } = patches[p]!;
      const slowHere = topography.slow[region]! * (polar ? where.polarSlow : 1);
      const alphaHere = topography.alpha[region]! * topography.alpha[region]!;
      const thetaHere = topography.theta[region]! * topography.theta[region]!;
      const sigmaHere = topography.sigma[region]! * topography.sigma[region]!;
      const betaHere = topography.beta[region]! * topography.beta[region]!;
      const gain = new Float32Array(BINS);
      for (let m = 0; m < BINS; m += 1) {
        const hz = m * BIN_HZ;
        // How much of the background is slow activity, which is largest at the front, at this frequency.
        const slowShare = 1 / (1 + (hz / 4) * (hz / 4));
        const place = slowHere * slowShare + topography.fast[region]! * (polar ? where.polarFast : 1) * (1 - slowShare);

        let flat: number; // power with no rhythm in it
        let rhythms: number; // power of the rhythms that stand on it
        if (kind === ALPHA) {
          flat = aperiodic(hz, bg.alpha.aperiodic, bg.kneeAwakeHz);
          const power = bg.alpha.rhythm * sleeper.alphaStrength * sleeper.alphaStrength * alphaHere;
          rhythms = bump(hz, sleeper.alphaHz, bg.alpha.rhythmWidth, power) + bump(hz, 17, 5, bg.alpha.beta * betaHere);
        } else if (kind === DROWSY) {
          flat = aperiodic(hz, bg.drowsy.aperiodic, bg.kneeAwakeHz);
          rhythms = bump(hz, 5.5, 1.3, bg.drowsy.theta * thetaHere) + bump(hz, 17, 5, bg.drowsy.beta * betaHere);
        } else if (kind === SLEEP) {
          flat = aperiodic(
            hz,
            {
              at1Hz: nremLevel(depth, sleeper.slowWaveAmplitude),
              slope: curve(bg.nrem.slopeByDepth, depth),
              cornerHz: bg.nrem.cornerHz,
              extraSlope: bg.nrem.extraSlope
            },
            bg.kneeHz
          );
          const light = (1 - depth) * (1 - depth);
          // Spindle-band activity is at its most in settled N2.
          const settled = smoothstep(0.24, 0.4, depth) * (1 - 0.85 * smoothstep(0.6, 0.9, depth));
          // Theta in the lightest sleep, a broad shoulder between theta and alpha throughout, and the spindle band.
          rhythms =
            bump(hz, 5.5, 1.3, bg.nrem.theta * light * thetaHere) +
            bump(hz, bg.nrem.shoulderHz, bg.nrem.shoulderWidth, bg.nrem.shoulder * (1 - bg.nrem.shoulderFade * depth)) +
            bump(hz, sleeper.fastSpindleHz - 0.4, 1.3, bg.nrem.sigma * settled * sigmaHere);
        } else {
          flat = aperiodic(hz, bg.rem.aperiodic, bg.kneeAwakeHz);
          rhythms =
            bump(hz, 6.2, 1.4, bg.rem.theta * thetaHere) +
            bump(hz, sleeper.alphaHz - 1.3, 0.9, bg.rem.alpha * alphaHere) +
            bump(hz, 14, 3, bg.rem.beta * betaHere);
        }
        gain[m] = binGain((flat * place * place + rhythms) * edges(hz));
        if (lived) {
          // Under 4 Hz less is left, at the back of the head above all; from about 20 Hz up there is a little more.
          const slow = 1 - smoothstep(4, 6, hz);
          const fast = smoothstep(16, 22, hz);
          gain[m] = gain[m]! * (1 + (slowLeft(region, 1) - 1) * slow + (fastMore(region, 1) - 1) * fast);
        }
      }
      compact(gain);
      gains.push(gain);
    }
    shapings.set(key, gains);
    return gains;
  }

  // ---------------------------------------------------------------- one block, unblended

  /** The backgrounds a block needs, each for every patch, running FADE samples on into the next block. */
  interface Raw {
    bases: (Float32Array[] | null)[];
  }
  const raws = new Map<number, Raw>();
  const RAW_KEPT = 6;

  /**
   * How much of each background is heard at each sample of a stretch. Returns which backgrounds are
   * heard at all.
   *
   * The state of a second is reached over that second, from the state of the second before: a
   * sample never depends on a second that has not begun. So what happens later in the night cannot
   * change it.
   */
  function weights(firstSample: number, length: number, out: Float32Array[]): boolean[] {
    const used = [false, false, false, false, false, false];
    const last = run.seconds - 1;
    const arousals = run.arousals;
    const hidden = run.hidden;
    const alpha = score.tracks.alpha;
    const trace = score.dreams.trace;
    const [first, end] = overlapping(arousals, firstSample / FS - 1, (firstSample + length) / FS + 1);
    for (let i = 0; i < length; i += 1) {
      const time = (firstSample + i) / FS;
      const whole = Math.floor(time);
      const t = Math.min(last, Math.max(0, whole));
      const before = Math.max(0, t - 1);
      const now = time - whole;
      const then = 1 - now;
      const wake = (hidden[before] === WAKE ? then : 0) + (hidden[t] === WAKE ? now : 0);
      const dream = (hidden[before] === REM ? then : 0) + (hidden[t] === REM ? now : 0);
      const sleep = 1 - wake - dream;
      const wakeAlpha = (hidden[before] === WAKE ? alpha[before]! * then : 0) + (hidden[t] === WAKE ? alpha[t]! * now : 0);
      // In an arousal the alpha rhythm breaks in at once and leaves a little more slowly.
      let aroused = 0;
      for (let a = first; a < end; a += 1) {
        const from = arousals.columns.start[a]!;
        const to = from + arousals.columns.duration[a]!;
        const envelope = smoothstep(from, from + 0.25, time) * (1 - smoothstep(to - 0.1, to + 0.4, time));
        if (envelope > 0) aroused = Math.max(aroused, envelope * score.tracks.arousalAlpha[a]!);
      }
      if (aroused > 1) aroused = 1;
      const a = wakeAlpha + (1 - wake) * aroused;
      const d = wake - wakeAlpha;
      // How far the trace of an experience has come: reached over the second, as the state is.
      const living = trace[before]! * then + trace[t]! * now;
      const s = sleep * (1 - aroused) * (1 - living);
      const r = dream * (1 - aroused) * (1 - living);
      const sLived = sleep * (1 - aroused) * living;
      const rLived = dream * (1 - aroused) * living;
      out[ALPHA]![i] = a;
      out[DROWSY]![i] = d > 0 ? d : 0;
      out[SLEEP]![i] = s;
      out[DREAM]![i] = r;
      out[SLEEP_LIVED]![i] = sLived;
      out[DREAM_LIVED]![i] = rLived;
      if (a > 1e-4) used[ALPHA] = true;
      if (d > 1e-4) used[DROWSY] = true;
      if (s > 1e-4) used[SLEEP] = true;
      if (r > 1e-4) used[DREAM] = true;
      if (sLived > 1e-4) used[SLEEP_LIVED] = true;
      if (rLived > 1e-4) used[DREAM_LIVED] = true;
    }
    return used;
  }

  const weightScratch = Array.from({ length: BASES }, () => new Float32Array(BLOCK + FADE));
  const mixedRe = Array.from({ length: count }, () => new Float64Array(BINS));
  const mixedIm = Array.from({ length: count }, () => new Float64Array(BINS));
  const shapedRe = new Float64Array(BINS);
  const shapedIm = new Float64Array(BINS);

  /** The depth of NREM sleep a block is shaped for: that of the first second of NREM in it. */
  function depthStepOf(index: number): number {
    const from = Math.floor((index * BLOCK) / FS);
    for (let t = from; t < Math.min(run.seconds, from + 5); t += 1) {
      if (run.hidden[t] === NREM) return Math.round(clamp(run.depth[t]!, 0, 1) * DEPTH_STEPS);
    }
    return Math.round(0.1 * DEPTH_STEPS);
  }

  function raw(index: number): Raw {
    const known = raws.get(index);
    if (known) return known;

    const used = weights(index * BLOCK, BLOCK + FADE, weightScratch);
    const patchNoise: NoiseSpectrum[] = patchStreams.map((s) => noiseSpectrum(s, index));

    // Each patch's own noise, mixed with its neighbours' so that near patches are alike.
    for (let p = 0; p < count; p += 1) {
      const re = mixedRe[p]!;
      const im = mixedIm[p]!;
      re.fill(0);
      im.fill(0);
      for (let q = 0; q <= p; q += 1) {
        const weight = mix[p * count + q]!;
        const noise = patchNoise[q]!;
        for (let m = 0; m < BINS; m += 1) {
          re[m] = re[m]! + weight * noise.re[m]!;
          im[m] = im[m]! + weight * noise.im[m]!;
        }
      }
    }

    const depthStep = depthStepOf(index);
    const bases: (Float32Array[] | null)[] = [null, null, null, null, null, null];
    for (let basis = 0; basis < BASES; basis += 1) {
      if (!used[basis]) continue;
      const gains = shapingFor(basis, depthStep);
      const signals: Float32Array[] = [];
      for (let p = 0; p < count; p += 1) {
        const gain = gains[p]!;
        const re = mixedRe[p]!;
        const im = mixedIm[p]!;
        for (let m = 0; m < BINS; m += 1) {
          shapedRe[m] = gain[m]! * re[m]!;
          shapedIm[m] = gain[m]! * im[m]!;
        }
        signals.push(toSignal(shapedRe, shapedIm));
      }
      bases[basis] = signals;
    }

    const made = { bases };
    raws.set(index, made);
    if (raws.size > RAW_KEPT) raws.delete(raws.keys().next().value!);
    return made;
  }

  // ---------------------------------------------------------------- one block, as heard

  const blockWeights = Array.from({ length: BASES }, () => new Float32Array(BLOCK + FADE));

  function block(index: number): Float32Array[] {
    const here = raw(index);
    const before = index > 0 ? raw(index - 1) : null;
    weights(index * BLOCK, BLOCK, blockWeights);
    const out = Array.from({ length: count }, () => new Float32Array(BLOCK));
    for (let basis = 0; basis < BASES; basis += 1) {
      const now = here.bases[basis];
      if (!now) continue;
      const weight = blockWeights[basis]!;
      const earlier = before?.bases[basis] ?? null;
      for (let p = 0; p < count; p += 1) {
        const signal = now[p]!;
        const target = out[p]!;
        // The first half second is a hand-over from the block before, where it made this background too.
        if (earlier) {
          const tail = earlier[p]!;
          for (let i = 0; i < FADE; i += 1) {
            const w = FADE_IN[i]!;
            target[i] = target[i]! + weight[i]! * ((1 - w) * tail[BLOCK + i]! + w * signal[i]!);
          }
        } else {
          for (let i = 0; i < FADE; i += 1) target[i] = target[i]! + weight[i]! * signal[i]!;
        }
        for (let i = FADE; i < BLOCK; i += 1) target[i] = target[i]! + weight[i]! * signal[i]!;
      }
    }
    // The level of each patch swells and ebbs: read four times a second, and joined by straight lines.
    const from = index * BLOCK;
    for (let p = 0; p < count; p += 1) {
      const target = out[p]!;
      let last = swell.at(p, from / FS);
      for (let k = 0; k < BLOCK / SWELL_STEP; k += 1) {
        const next = swell.at(p, (from + (k + 1) * SWELL_STEP) / FS);
        const rise = (next - last) / SWELL_STEP;
        const first = k * SWELL_STEP;
        for (let n = 0; n < SWELL_STEP; n += 1) target[first + n] = target[first + n]! * (last + rise * n);
        last = next;
      }
    }
    return out;
  }

  return { patches, block };
}
