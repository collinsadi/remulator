// The background of every patch of cortex over a block of the night.
//
// Four backgrounds share the same noise and differ only in how it is shaped: relaxed wake with the
// alpha rhythm in, wake without it (and the first drowsing), NREM sleep at the depth of the
// moment, and REM. At each sample the sleeper's state says how much of each is heard. Because all
// four are shapings of one noise, moving from one to another is a change of spectrum, never a
// cross-fade between unrelated signals.

import { clamp, exp, log, pow, smoothstep } from '../core/maths.ts';
import { stream, STREAM } from '../core/rng.ts';
import { where } from '../params/events.ts';
import { background as bg, topography, type Aperiodic } from '../params/spectra.ts';
import { curve } from '../score/curve.ts';
import { NREM, REM, WAKE } from '../score/drivers.ts';
import type { Score } from '../score/score.ts';
import { overlapping } from '../score/table.ts';
import { BIN_HZ, binGain, BINS, BLOCK, compact, FADE, FADE_IN, FS, noiseSpectrum, toSignal, type NoiseSpectrum } from './background.ts';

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

/** The four backgrounds, by number. */
const ALPHA = 0;
const DROWSY = 1;
const SLEEP = 2;
const DREAM = 3;
const BASES = 4;

/** The rhythms that patches share, by number: each has a stream of noise of its own. */
const KIND = { alpha: 0, theta: 1, sigma: 2, beta: 3 } as const;
const KINDS = 4;
/** The zones of the head a shared rhythm can be common to: the front, the middle and the back. */
const ZONES = 3;
/** The zone of each region: frontal; central and temporal; parietal and occipital. */
const ZONE_OF_REGION = [0, 1, 2, 2, 1];
/** Each rhythm has a stream of noise for the whole head and one for each zone. */
const PER_KIND = 1 + ZONES;
const RHYTHMS = KINDS * PER_KIND;

const DEPTH_STEPS = 50;

/** The logarithm of the NREM background's level at 1 Hz, by depth. */
const LOG_LEVEL = bg.nrem.at1HzByDepth.map(([depth, level]) => [depth, log(level)] as const);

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

/** The gains that shape one background: for each patch, per bin, on the patch's own noise and on each shared rhythm. */
interface Shaping {
  own: Float32Array[];
  /** For each patch, the gains on each shared stream, or null for a stream the patch has no part in. */
  shared: (Float32Array | null)[][];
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
  const rhythmStreams = Array.from({ length: RHYTHMS }, (_, i) => stream(seed, STREAM.rhythms, i));

  // ---------------------------------------------------------------- how alike patches are

  // For each band of frequencies, the mixing that makes patches alike in proportion to their
  // nearness: the triangular root of exp(-distance / reach).
  const bandOf = new Uint8Array(BINS);
  const mixes: Float64Array[] = [];
  {
    let band = 0;
    for (let m = 0; m < BINS; m += 1) {
      while (m * BIN_HZ >= bg.reach[band]![0]) band += 1;
      bandOf[m] = band;
    }
    for (const [, reach] of bg.reach) {
      const alike = new Float64Array(count * count);
      for (let i = 0; i < count; i += 1) {
        for (let j = 0; j < count; j += 1) {
          const a = patches[i]!.direction;
          const b = patches[j]!.direction;
          // The straight distance between the two, with the way across the midline counted short:
          // the two sides of the head are more alike than its front and its back.
          const across = (a[0] - b[0]) * bg.sidesAlike;
          const distance = Math.sqrt(across * across + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
          alike[i * count + j] = exp(-distance / reach);
        }
      }
      // Cholesky: alike = root × its transpose.
      const root = new Float64Array(count * count);
      for (let i = 0; i < count; i += 1) {
        for (let j = 0; j <= i; j += 1) {
          let sum = alike[i * count + j]!;
          for (let k = 0; k < j; k += 1) sum -= root[i * count + k]! * root[j * count + k]!;
          root[i * count + j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / root[j * count + j]!;
        }
      }
      mixes.push(root);
    }
  }

  // ---------------------------------------------------------------- the shaping of each background

  const shapings = new Map<number, Shaping>();
  // A shared rhythm is common in part to the whole head and in part to one zone of it; the rest is
  // each patch's own. The two sides of the head lie in the same zones, and so share their rhythms.
  const sharedShare = [bg.shared.alpha, bg.shared.theta, bg.shared.sigma, bg.shared.beta];

  function shapingFor(basis: number, depthStep: number): Shaping {
    const key = basis === SLEEP ? BASES + depthStep : basis;
    const known = shapings.get(key);
    if (known) return known;
    const depth = depthStep / DEPTH_STEPS;
    const own: Float32Array[] = [];
    const shared: (Float32Array | null)[][] = [];

    for (let p = 0; p < count; p += 1) {
      const { region, polar } = patches[p]!;
      const slowHere = topography.slow[region]! * (polar ? where.polarSlow : 1);
      const ownGain = new Float32Array(BINS);
      const zone = ZONE_OF_REGION[region]!;
      const sharedGain: (Float32Array | null)[] = Array.from({ length: RHYTHMS }, () => null);
      for (let kind = 0; kind < KINDS; kind += 1) {
        sharedGain[kind * PER_KIND] = new Float32Array(BINS);
        sharedGain[kind * PER_KIND + 1 + zone] = new Float32Array(BINS);
      }
      for (let m = 0; m < BINS; m += 1) {
        const hz = m * BIN_HZ;
        // How much of the background is slow activity, which is largest at the front, at this frequency.
        const slowShare = 1 / (1 + (hz / 4) * (hz / 4));
        const place = slowHere * slowShare + topography.fast[region]! * (1 - slowShare);

        let flat: number; // power with no rhythm in it
        const rhythm = [0, 0, 0, 0]; // power of each kind of rhythm at this bin
        if (basis === ALPHA) {
          flat = aperiodic(hz, bg.alpha.aperiodic, bg.kneeAwakeHz);
          const power =
            bg.alpha.rhythm * sleeper.alphaStrength * sleeper.alphaStrength * topography.alpha[region]! * topography.alpha[region]!;
          const alpha = bump(hz, sleeper.alphaHz, bg.alpha.rhythmWidth, power);
          rhythm[KIND.alpha] = alpha;
          rhythm[KIND.beta] = bump(hz, 17, 5, bg.alpha.beta * topography.beta[region]! * topography.beta[region]!);
        } else if (basis === DROWSY) {
          flat = aperiodic(hz, bg.drowsy.aperiodic, bg.kneeAwakeHz);
          rhythm[KIND.theta] = bump(hz, 5.5, 1.3, bg.drowsy.theta * topography.theta[region]! * topography.theta[region]!);
          rhythm[KIND.beta] = bump(hz, 17, 5, bg.drowsy.beta * topography.beta[region]! * topography.beta[region]!);
        } else if (basis === SLEEP) {
          flat = aperiodic(
            hz,
            {
              at1Hz: exp(curve(LOG_LEVEL, depth)),
              slope: bg.nrem.slopeLight + (bg.nrem.slopeDeep - bg.nrem.slopeLight) * depth,
              cornerHz: bg.nrem.cornerHz,
              extraSlope: bg.nrem.extraSlope
            },
            bg.kneeHz
          );
          const light = (1 - depth) * (1 - depth);
          // Theta in the lightest sleep, and a broad shoulder between theta and alpha throughout.
          rhythm[KIND.theta] =
            bump(hz, 5.5, 1.3, bg.nrem.theta * light * topography.theta[region]! * topography.theta[region]!) +
            bump(hz, 8, 2, bg.nrem.shoulder * (1 - 0.85 * depth));
          // Spindle-band activity is at its most in settled N2.
          const settled = smoothstep(0.15, 0.35, depth) * (1 - 0.85 * smoothstep(0.6, 0.9, depth));
          rhythm[KIND.sigma] = bump(
            hz,
            sleeper.fastSpindleHz - 0.4,
            1.3,
            bg.nrem.sigma * settled * topography.sigma[region]! * topography.sigma[region]!
          );
        } else {
          flat = aperiodic(hz, bg.rem.aperiodic, bg.kneeAwakeHz);
          rhythm[KIND.theta] = bump(hz, 6.2, 1.4, bg.rem.theta * topography.theta[region]! * topography.theta[region]!);
          const slowAlpha = bump(hz, sleeper.alphaHz - 1.3, 0.9, bg.rem.alpha * topography.alpha[region]! * topography.alpha[region]!);
          rhythm[KIND.alpha] = slowAlpha;
          rhythm[KIND.beta] = bump(hz, 14, 3, bg.rem.beta * topography.beta[region]! * topography.beta[region]!);
        }

        // A rhythm is partly shared and partly the patch's own; its own part joins the flat background.
        let ownPower = flat * place * place;
        const edge = edges(hz);
        for (let kind = 0; kind < KINDS; kind += 1) {
          const common = rhythm[kind]! * sharedShare[kind]!;
          ownPower += rhythm[kind]! - common;
          sharedGain[kind * PER_KIND]![m] = binGain(common * bg.shared.wholeHead * edge);
          sharedGain[kind * PER_KIND + 1 + zone]![m] = binGain(common * (1 - bg.shared.wholeHead) * edge);
        }
        ownGain[m] = binGain(ownPower * edge);
      }
      compact(ownGain);
      for (const gain of sharedGain) if (gain) compact(gain);
      own.push(ownGain);
      shared.push(sharedGain);
    }
    const shaping = { own, shared };
    shapings.set(key, shaping);
    return shaping;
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
    const used = [false, false, false, false];
    const last = run.seconds - 1;
    const arousals = run.arousals;
    const hidden = run.hidden;
    const alpha = score.tracks.alpha;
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
      const s = sleep * (1 - aroused);
      const r = dream * (1 - aroused);
      out[ALPHA]![i] = a;
      out[DROWSY]![i] = d > 0 ? d : 0;
      out[SLEEP]![i] = s;
      out[DREAM]![i] = r;
      if (a > 1e-4) used[ALPHA] = true;
      if (d > 1e-4) used[DROWSY] = true;
      if (s > 1e-4) used[SLEEP] = true;
      if (r > 1e-4) used[DREAM] = true;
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
    const rhythmNoise: NoiseSpectrum[] = rhythmStreams.map((s) => noiseSpectrum(s, index));

    // Each patch's own noise, mixed with its neighbours' so that near patches are alike.
    for (let p = 0; p < count; p += 1) {
      const re = mixedRe[p]!;
      const im = mixedIm[p]!;
      re.fill(0);
      im.fill(0);
      for (let q = 0; q <= p; q += 1) {
        const noise = patchNoise[q]!;
        for (let m = 0; m < BINS; m += 1) {
          const w = mixes[bandOf[m]!]![p * count + q]!;
          re[m] = re[m]! + w * noise.re[m]!;
          im[m] = im[m]! + w * noise.im[m]!;
        }
      }
    }

    const depthStep = depthStepOf(index);
    const bases: (Float32Array[] | null)[] = [null, null, null, null];
    for (let basis = 0; basis < BASES; basis += 1) {
      if (!used[basis]) continue;
      const shaping = shapingFor(basis, depthStep);
      const signals: Float32Array[] = [];
      for (let p = 0; p < count; p += 1) {
        const own = shaping.own[p]!;
        const re = mixedRe[p]!;
        const im = mixedIm[p]!;
        for (let m = 0; m < BINS; m += 1) {
          shapedRe[m] = own[m]! * re[m]!;
          shapedIm[m] = own[m]! * im[m]!;
        }
        for (let r = 0; r < RHYTHMS; r += 1) {
          const gain = shaping.shared[p]![r];
          if (!gain) continue;
          const noise = rhythmNoise[r]!;
          for (let m = 0; m < BINS; m += 1) {
            const g = gain[m]!;
            if (g === 0) continue;
            shapedRe[m] = shapedRe[m]! + g * noise.re[m]!;
            shapedIm[m] = shapedIm[m]! + g * noise.im[m]!;
          }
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
    return out;
  }

  return { patches, block };
}
