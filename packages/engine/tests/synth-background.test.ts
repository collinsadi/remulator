import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { stream, STREAM } from '../src/core/rng.ts';
import { STAGE } from '../src/score/labels.ts';
import { buildScore } from '../src/score/score.ts';
import { BIN_HZ, binGain, BINS, BLOCK, compact, FADE, FS, noiseSpectrum, toSignal } from '../src/synth/background.ts';
import { createCortex } from '../src/synth/cortex.ts';
import { ordinaryNight } from './fixtures.ts';
import { bandPower, correlation, ROUGH_PATCHES, variance } from './measure.ts';

/** Shapes one stream's noise over a block with one gain for each bin. */
function shaped(gain: Float32Array, block: number, seed = 7): Float32Array {
  const noise = noiseSpectrum(stream(seed, STREAM.test, 0), block);
  const re = new Float64Array(BINS);
  const im = new Float64Array(BINS);
  for (let m = 0; m < BINS; m += 1) {
    re[m] = gain[m]! * noise.re[m]!;
    im[m] = gain[m]! * noise.im[m]!;
  }
  return toSignal(re, im);
}

/** A background like that of light sleep: flat below a knee, falling above it, nothing above 58 Hz. */
function sleepLike(): Float32Array {
  const gain = new Float32Array(BINS);
  for (let m = 0; m < BINS; m += 1) {
    const hz = m * BIN_HZ;
    const top = hz < 52 ? 1 : Math.max(0, 1 - (hz - 52) / 6);
    gain[m] = binGain((40 / Math.pow((hz * hz + 0.49) / 1.49, 1.1)) * top);
  }
  return gain;
}

describe('shaping noise into a background', () => {
  it('gives the power asked for', () => {
    // Two microvolts squared per hertz from 0 to 64 Hz is 128 microvolts squared in all.
    const gain = new Float32Array(BINS).fill(binGain(2));
    let total = 0;
    for (let block = 0; block < 200; block += 1) total += variance(shaped(gain, block).subarray(0, BLOCK));
    expect(total / 200).toBeGreaterThan(128 * 0.96);
    expect(total / 200).toBeLessThan(128 * 1.04);
  });

  it('puts the power where it was asked for', () => {
    const gain = new Float32Array(BINS);
    for (let m = 0; m < BINS; m += 1) gain[m] = m * BIN_HZ >= 8 && m * BIN_HZ < 12 ? binGain(5) : 0;
    let inside = 0;
    let outside = 0;
    for (let block = 0; block < 100; block += 1) {
      const signal = shaped(gain, block).subarray(0, BLOCK);
      inside += bandPower(signal, FS, 7.5, 12.5);
      outside += bandPower(signal, FS, 14, 60) + bandPower(signal, FS, 0, 6);
    }
    expect(inside / 100).toBeGreaterThan(20 * 0.93);
    expect(inside / 100).toBeLessThan(20 * 1.07);
    expect(outside / inside).toBeLessThan(0.01);
  });

  it('makes neighbouring blocks agree where they overlap, once a shaping is compact', () => {
    const gain = sleepLike();
    compact(gain);
    let difference = 0;
    let power = 0;
    for (let block = 50; block < 90; block += 1) {
      const tail = shaped(gain, block).subarray(BLOCK);
      const head = shaped(gain, block + 1).subarray(0, FADE);
      for (let i = 0; i < FADE; i += 1) {
        difference += (tail[i]! - head[i]!) ** 2;
        power += head[i]! ** 2;
      }
    }
    expect(Math.sqrt(difference / power)).toBeLessThan(1e-5);
  });

  it('keeps the shape of a spectrum when it makes the shaping compact', () => {
    const gain = sleepLike();
    const before = Float32Array.from(gain);
    compact(gain);
    // From 1 Hz up, where the spectrum has no feature narrower than the blur, nothing moves by more than 3%.
    for (let m = Math.round(1 / BIN_HZ); m < Math.round(50 / BIN_HZ); m += 1) {
      expect(Math.abs(gain[m]! / before[m]! - 1)).toBeLessThan(0.03);
    }
  });
});

describe('the background of the cortex', () => {
  const score = buildScore(ordinaryNight(7));
  const blocks = Math.floor((score.seconds * FS) / BLOCK);
  const patch = (name: string): number => ROUGH_PATCHES.findIndex((p) => p.name === name);

  /** The blocks that lie wholly inside epochs of one stage. */
  function blocksOf(stage: number, most: number): number[] {
    const found: number[] = [];
    for (let epoch = 1; epoch < score.labels.stages.length - 1 && found.length < most; epoch += 1) {
      if (score.labels.stages[epoch] !== stage || score.labels.stages[epoch - 1] !== stage) continue;
      found.push(Math.floor((epoch * 30 + 8) / 4));
    }
    return found;
  }

  const digest = (block: Float32Array[]): string => {
    const sum = checksum();
    for (const signal of block) sum.add(signal);
    return sum.digest();
  };

  it('gives the same block whatever was made before it', () => {
    const wanted = [0, 1, 2, 3, 900, 901, 902, blocks - 2, blocks - 1];
    const cold = wanted.map((index) => digest(createCortex(score, ROUGH_PATCHES).block(index)));
    const forward = createCortex(score, ROUGH_PATCHES);
    const backward = createCortex(score, ROUGH_PATCHES);
    for (let index = 895; index < 900; index += 1) forward.block(index);
    expect(wanted.map((index) => digest(forward.block(index)))).toEqual(cold);
    expect([...wanted].reverse().map((index) => digest(backward.block(index)))).toEqual([...cold].reverse());
    // Asked for twice, a block comes back the same.
    expect(digest(forward.block(901))).toBe(cold[5]);
  });

  it('never gives a value that is not a number', () => {
    const cortex = createCortex(score, ROUGH_PATCHES);
    for (const index of [0, 1, 450, 2000, blocks - 1]) {
      for (const signal of cortex.block(index)) {
        expect(signal.length).toBe(BLOCK);
        for (const value of signal) expect(Number.isFinite(value)).toBe(true);
      }
    }
  });

  it('has no step where one block hands over to the next', () => {
    const cortex = createCortex(score, ROUGH_PATCHES);
    const cz = patch('Cz');
    let atEdge = 0;
    let inside = 0;
    let previous = cortex.block(599)[cz]!;
    for (let index = 600; index < 900; index += 1) {
      const signal = cortex.block(index)[cz]!;
      atEdge += Math.abs(signal[0]! - previous[BLOCK - 1]!);
      for (let i = 500; i < 520; i += 1) inside += Math.abs(signal[i + 1]! - signal[i]!) / 20;
      previous = signal;
    }
    expect(atEdge / inside).toBeLessThan(1.15);
    expect(atEdge / inside).toBeGreaterThan(0.85);
  });

  it('shows no trace of its blocks: the level of fast activity has no rhythm at the block rate', () => {
    const cortex = createCortex(score, ROUGH_PATCHES);
    const cz = patch('Cz');
    // The size of the sample-to-sample change, sixteen times a block, over 512 blocks in a row.
    const per = BLOCK / 16;
    const level = new Float64Array(512 * 16);
    for (let index = 0; index < 512; index += 1) {
      const signal = cortex.block(600 + index)[cz]!;
      for (let part = 0; part < 16; part += 1) {
        let sum = 0;
        for (let i = part * per + 1; i < (part + 1) * per; i += 1) sum += (signal[i]! - signal[i - 1]!) ** 2;
        level[index * 16 + part] = Math.log(sum);
      }
    }
    // Its spectrum. A seam at each block would stand out at once every block, twice, and so on.
    const power = (cycles: number): number => {
      let re = 0;
      let im = 0;
      for (let k = 0; k < level.length; k += 1) {
        const turn = (2 * Math.PI * cycles * k) / level.length;
        re += level[k]! * Math.cos(turn);
        im += level[k]! * Math.sin(turn);
      }
      return re * re + im * im;
    };
    for (const harmonic of [1, 2, 3, 4]) {
      const at = 512 * harmonic;
      const around: number[] = [];
      for (let offset = -30; offset <= 30; offset += 1) if (Math.abs(offset) > 2) around.push(power(at + offset));
      around.sort((a, b) => a - b);
      const usual = around[Math.floor(around.length / 2)]!;
      // A single frequency of plain noise is seldom more than a few times the usual one.
      expect(power(at) / usual).toBeLessThan(8);
    }
  });

  it('carries the alpha rhythm in relaxed wake, standing clearer at the back than at the front, and not in sleep', () => {
    const cortex = createCortex(score, ROUGH_PATCHES);
    const bandAt = (stage: number, name: string, from: number, to: number): number => {
      const found = blocksOf(stage, 30);
      let power = 0;
      for (const index of found) power += bandPower(cortex.block(index)[patch(name)]!, FS, from, to);
      return power / found.length;
    };
    // How far the rhythm stands above the activity either side of it.
    const peak = (stage: number, name: string): number =>
      bandAt(stage, name, 9, 11.5) / (bandAt(stage, name, 6, 8) + bandAt(stage, name, 13, 15));
    // Measured against a mastoid, real nights show about as much power from 8 to 12 Hz at the front
    // as at the back, so the patches differ less than a textbook map of the rhythm would suggest.
    // The rhythm itself still stands clearer at the back.
    expect(peak(STAGE.W, 'O1')).toBeGreaterThan(1.2 * peak(STAGE.W, 'Fz'));
    expect(peak(STAGE.W, 'O1')).toBeGreaterThan(2 * peak(STAGE.N2, 'O1'));
  });

  it('has more slow activity the deeper the sleep, and least of it at the temples', () => {
    const cortex = createCortex(score, ROUGH_PATCHES);
    // The level of the background wanders, so the comparison is made over several minutes of each stage.
    const slowAt = (stage: number, name: string): number => {
      const found = blocksOf(stage, 120);
      let power = 0;
      for (const index of found) power += bandPower(cortex.block(index)[patch(name)]!, FS, 0.5, 4);
      return power / found.length;
    };
    // The background alone, before the slow waves themselves are added to it.
    expect(slowAt(STAGE.N3, 'Fz')).toBeGreaterThan(2 * slowAt(STAGE.N2, 'Fz'));
    expect(slowAt(STAGE.N2, 'Fz')).toBeGreaterThan(2.5 * slowAt(STAGE.W, 'Fz'));
    // The slow waves themselves are what is largest at the front. The background under them is spread more evenly.
    expect(slowAt(STAGE.N3, 'Fz')).toBeGreaterThan(1.2 * slowAt(STAGE.N3, 'T7'));
  });

  it('makes near patches more alike than far ones', () => {
    const cortex = createCortex(score, ROUGH_PATCHES);
    const found = blocksOf(STAGE.N2, 60);
    const alike = (a: string, b: string): number => {
      let sum = 0;
      for (const index of found) {
        const block = cortex.block(index);
        sum += correlation(block[patch(a)]!, block[patch(b)]!);
      }
      return sum / found.length;
    };
    expect(alike('Cz', 'C3')).toBeGreaterThan(alike('Cz', 'O1') + 0.15);
    expect(alike('F3', 'Fz')).toBeGreaterThan(alike('F3', 'O2') + 0.15);
    expect(alike('Cz', 'C3')).toBeLessThan(0.9);
  });
});
