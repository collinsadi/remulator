import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { siteDirection } from '../src/head/sites.ts';
import { createHead } from '../src/head/sphere.ts';
import { buildScore } from '../src/score/score.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import { MUSCLES, SLOW_BLOCK } from '../src/synth/body-sources.ts';
import { eventWeights, PATCHES, patchGains } from '../src/synth/patches.ts';
import { createSources, type SourceBlock } from '../src/synth/sources.ts';
import { ordinaryNight } from './fixtures.ts';

describe('the patches of cortex on the head', () => {
  const head = createHead(0.57);
  const count = PATCHES.length;
  const patch = (name: string): number => PATCHES.findIndex((p) => p.name === name);

  it('are fifteen, each under its own site, left and right alike', () => {
    expect(count).toBe(15);
    expect(PATCHES.map((p) => p.name)).toEqual([
      'Fp1',
      'Fp2',
      'F3',
      'F4',
      'Fz',
      'C3',
      'C4',
      'Cz',
      'P3',
      'P4',
      'Pz',
      'O1',
      'O2',
      'T7',
      'T8'
    ]);
    for (const p of PATCHES) expect(Math.hypot(...p.direction)).toBeCloseTo(1, 12);
    const left = PATCHES[patch('C3')]!.direction;
    const right = PATCHES[patch('C4')]!.direction;
    expect(left[0]).toBeGreaterThan(0);
    expect([-right[0], right[1], right[2]]).toEqual([left[0], left[1], left[2]]);
  });

  it('are heard in full straight above, and less and less with distance', () => {
    const sites = ['Cz', 'C2', 'C4', 'T8', 'M2', 'M1'] as const;
    const gains = patchGains(head, sites.map(siteDirection));
    const cz = patch('Cz');
    const heard = sites.map((_, e) => gains[e * count + cz]!);
    expect(heard[0]).toBeCloseTo(1, 12);
    for (let e = 1; e < 5; e += 1) expect(heard[e]).toBeLessThan(heard[e - 1]!);
    // Far round the head a patch is heard faintly, and the other way up.
    expect(heard[4]).toBeLessThan(0.1);
    expect(heard[4]).toBeCloseTo(heard[5]!, 10);
  });

  it('spread over the scalp as the skull spreads them: half as strong a few centimetres away', () => {
    const sites = ['Cz', 'C1', 'C3'] as const;
    const gains = patchGains(head, sites.map(siteDirection));
    const cz = patch('Cz');
    // C1 is 22.5 degrees from Cz (3.6 cm on this head), C3 45 degrees.
    expect(gains[1 * count + cz]).toBeGreaterThan(0.55);
    expect(gains[1 * count + cz]).toBeLessThan(0.9);
    expect(gains[2 * count + cz]).toBeGreaterThan(0.1);
    expect(gains[2 * count + cz]).toBeLessThan(0.5);
  });

  it('size each kind of event so that a lab reads the size the score gives it', () => {
    const weights = eventWeights(head);
    const gains = patchGains(head, (['F4', 'C4', 'Cz', 'M1'] as const).map(siteDirection));
    const read = (shape: Float64Array, site: number): number => {
      let sum = 0;
      for (let p = 0; p < count; p += 1) sum += shape[p]! * (gains[site * count + p]! - gains[3 * count + p]!);
      return sum;
    };
    expect(read(weights.slowWave, 0)).toBeCloseTo(1, 12);
    expect(read(weights.fastSpindle, 1)).toBeCloseTo(1, 12);
    expect(read(weights.slowSpindle, 0)).toBeCloseTo(1, 12);
    expect(read(weights.vertex, 2)).toBeCloseTo(1, 12);
    expect(read(weights.sawtooth, 2)).toBeCloseTo(1, 12);
    // A slow wave is largest at the front, a fast spindle over the centre.
    expect(weights.slowWave[patch('Fz')]).toBeGreaterThan(weights.slowWave[patch('O1')]!);
    expect(weights.fastSpindle[patch('Cz')]).toBeGreaterThan(weights.fastSpindle[patch('Fz')]!);
    expect(read(weights.fastSpindle, 1)).toBeGreaterThan(read(weights.fastSpindle, 0));
  });

  it('reads a slow wave a little larger at the frontal pole than over the rest of the front', () => {
    const weights = eventWeights(head);
    const gains = patchGains(head, (['AF7', 'AF8', 'F3', 'F4', 'O1', 'M1'] as const).map(siteDirection));
    // What a channel reads of a slow wave: the weights of the patches through the head, against the mastoid.
    const read = (site: number): number => {
      let sum = 0;
      for (let p = 0; p < PATCHES.length; p += 1)
        sum += weights.slowWave[p]! * (gains[site * PATCHES.length + p]! - gains[5 * PATCHES.length + p]!);
      return sum;
    };
    for (const [pole, front] of [
      [0, 2],
      [1, 3]
    ] as const) {
      // On real nights a band on the forehead reads slow waves 3 to 27 percent larger than F3 and F4 do.
      expect(read(pole) / read(front)).toBeGreaterThan(1.03);
      expect(read(pole) / read(front)).toBeLessThan(1.35);
    }
    expect(Math.abs(read(4))).toBeLessThan(0.5 * read(2));
  });
});

describe('the sources of a night', () => {
  const score = buildScore(ordinaryNight(3));

  const digest = (block: SourceBlock): string => {
    const sum = checksum();
    for (const signal of block.cortex) sum.add(signal);
    for (const signal of block.muscles) sum.add(signal);
    if (block.gaze) sum.add(block.gaze.left).add(block.gaze.up).add(block.gaze.forward);
    return sum.add(block.heart).add(block.flow).add(block.volume).digest();
  };

  it('cover the night in blocks of four seconds, each with every source', () => {
    const sources = createSources(score);
    expect(sources.blocks).toBe(Math.ceil(score.seconds / 4));
    const block = sources.block(100);
    expect(block.cortex.length).toBe(PATCHES.length);
    expect(block.muscles.length).toBe(MUSCLES);
    for (const signal of [...block.cortex, ...block.muscles, block.heart]) expect(signal.length).toBe(BLOCK);
    expect(block.flow.length).toBe(SLOW_BLOCK);
    expect(BLOCK / FS).toBe(4);
  });

  it('give the same block by a jump as by playing through, and the same again from memory', () => {
    const wanted = [0, 1, 2, 700, 701, 702, 5000, 5001, score.seconds / 4 - 1];
    const jumped = wanted.map((index) => digest(createSources(score).block(index)));
    const played = createSources(score);
    const seen: string[] = [];
    for (let index = 0; index <= 702; index += 1) {
      const sum = digest(played.block(index));
      if (wanted.includes(index)) seen.push(sum);
    }
    expect(seen).toEqual(jumped.slice(0, 6));
    // Block 0 has long left the memory by now, and comes back the same; block 702 is still in it.
    expect(digest(played.block(0))).toBe(jumped[0]);
    expect(digest(played.block(702))).toBe(jumped[5]);
    const backward = createSources(score);
    expect([...wanted].reverse().map((index) => digest(backward.block(index)))).toEqual([...jumped].reverse());
  });

  it('never hold a value that is not a number', () => {
    const sources = createSources(score);
    for (const index of [0, 333, 2500, 6000, sources.blocks - 1]) {
      const block = sources.block(index);
      const all = [...block.cortex, ...block.muscles, block.heart, block.flow, block.volume];
      if (block.gaze) all.push(block.gaze.left, block.gaze.up, block.gaze.forward);
      for (const signal of all) for (const value of signal) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('turn the eyes as a direction: to the right is toward -X, and a blink is a turn upward', () => {
    const sources = createSources(score);
    const { start, dx, kind } = score.eyes.columns;
    let found = -1;
    for (let i = 1; i < score.eyes.count && found < 0; i += 1) {
      if (kind[i] === 0 && dx[i]! > 6 && start[i]! - start[i - 1]! > 12 && start[i]! % 4 < 3) found = i;
    }
    expect(found).toBeGreaterThan(0);
    const block = sources.block(Math.floor(start[found]! / 4));
    const at = Math.floor(((start[found]! % 4) + 0.3) * FS);
    expect(block.gaze).not.toBeNull();
    expect(block.gaze!.left[at]).toBeLessThan(-0.05);
    expect(block.gaze!.forward[at]).toBeLessThanOrEqual(0);
  });
});
