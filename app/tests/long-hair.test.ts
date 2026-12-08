import { describe, expect, it } from 'vitest';
import { LONGEST, cropOf, type Hair } from '../src/stage/hair.ts';
import { longOf } from '../src/stage/long-hair.ts';

const coily: Hair = { type: 'coily', style: 'locs', density: 0.8, lengthCm: 30 };

describe('how hair worn long is drawn', () => {
  it('is nothing for no hair, for a crop, and for hair worn in a way that is not drawn long', () => {
    expect(longOf({ ...coily, density: 0 })).toBeNull();
    expect(longOf({ ...coily, lengthCm: 0 })).toBeNull();
    for (const style of ['short-crop', 'shaved', 'cornrows'] as const) expect(longOf({ ...coily, style })).toBeNull();
    // Coily hair worn loose stands out from the head at any length: it is drawn as a crop is.
    expect(longOf({ ...coily, style: 'loose' })).toBeNull();
    expect(cropOf({ ...coily, style: 'loose' })).not.toBeNull();
  });

  it('is hair that hangs loose once it is too long to stand, and a crop until then', () => {
    const short: Hair = { type: 'straight', style: 'loose', density: 0.5, lengthCm: 100 * LONGEST };
    expect(longOf(short)).toBeNull();
    expect(cropOf(short)).not.toBeNull();
    const long: Hair = { ...short, lengthCm: 40 };
    expect(cropOf(long)).toBeNull();
    expect(longOf(long)).toMatchObject({ kind: 'loose', length: 0.4 });
    // Every head of hair is drawn one way or the other, or not at all: never both.
    for (const style of ['loose', 'braids', 'locs', 'short-crop', 'shaved'] as const)
      for (const lengthCm of [0.2, 2, 4, 5, 30]) {
        const hair: Hair = { ...coily, style, lengthCm };
        expect(Boolean(cropOf(hair)) && Boolean(longOf(hair))).toBe(false);
      }
  });

  it('is ropes for locs and for braids: braids thinner, closer together and plaited', () => {
    const [locs, braids] = [longOf(coily)!, longOf({ ...coily, style: 'braids' })!];
    expect(locs.kind).toBe('matted');
    expect(braids.kind).toBe('plaited');
    expect(braids.fall.thick).toBeLessThan(locs.fall.thick);
    expect(braids.apart).toBeLessThan(locs.apart);
    // A loc is about as thick as a finger: its whole thickness lies between six and twelve millimetres.
    expect(2 * locs.fall.thick).toBeGreaterThan(0.006);
    expect(2 * locs.fall.thick).toBeLessThan(0.012);
    // What is worn over it is told that depth: the rope's whole thickness.
    expect(locs.lies).toBeCloseTo(2 * locs.fall.thick);
    // No hair is drawn hair by hair, and a rope has sides enough to be round.
    expect(locs.strands).toBe(0);
    expect(locs.sides).toBeGreaterThanOrEqual(5);
  });

  it('hangs shorter than it is long the more the hair winds, and stands off the head the more', () => {
    const lengths = (['straight', 'wavy', 'curly'] as const).map((type) => longOf({ type, style: 'loose', density: 0.6, lengthCm: 40 })!);
    for (let place = 1; place < lengths.length; place += 1) {
      expect(lengths[place]!.length).toBeLessThan(lengths[place - 1]!.length + 1e-9);
      expect(lengths[place]!.fall.stiff).toBeGreaterThan(lengths[place - 1]!.fall.stiff);
      expect(lengths[place]!.gloss).toBeLessThan(lengths[place - 1]!.gloss);
    }
    expect(lengths[0]!.length).toBeCloseTo(0.4);
  });

  it('has a point for about every centimetre of a lock, and neither too few nor too many', () => {
    expect(longOf({ ...coily, lengthCm: 2 })!.fall.steps).toBeGreaterThanOrEqual(6);
    expect(longOf({ ...coily, lengthCm: 90 })!.fall.steps).toBeLessThanOrEqual(34);
    const some = longOf(coily)!.fall.steps;
    expect(0.3 / some).toBeGreaterThan(0.008);
    expect(0.3 / some).toBeLessThan(0.014);
  });

  it('is drawn in fewer ribbons and fewer sides where less is drawn, and is the same hair', () => {
    const loose: Hair = { type: 'wavy', style: 'loose', density: 0.7, lengthCm: 40 };
    const [fine, light] = [longOf(loose, 28)!, longOf(loose, 10)!];
    expect(light.strands).toBeLessThan(fine.strands);
    expect(light.strands).toBeGreaterThanOrEqual(4);
    expect({ ...light, strands: 0 }).toEqual({ ...fine, strands: 0 });
    expect(longOf(coily, 10)!.sides).toBeLessThan(longOf(coily, 28)!.sides);
  });

  it('shades the scalp under it, the more the fuller the hair, and never to black', () => {
    for (const style of ['loose', 'braids', 'locs'] as const) {
      const [thin, full] = [
        longOf({ ...coily, type: 'wavy', style, density: 0.2 })!,
        longOf({ ...coily, type: 'wavy', style, density: 1 })!
      ];
      expect(full.shade).toBeLessThan(thin.shade);
      expect(full.shade).toBeGreaterThan(0.1);
      expect(thin.shade).toBeLessThan(1);
    }
  });
});
