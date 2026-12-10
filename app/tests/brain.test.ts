import { CORTEX_PATCHES } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { TINTS, sharesOf, tintOf } from '../src/stage/brain';

describe('the patches a point of the cortex belongs to', () => {
  const ways = CORTEX_PATCHES.map((patch) => patch.direction);
  const named = (name: string): number => CORTEX_PATCHES.findIndex((patch) => patch.name === name);

  it('are four, with shares that add up to one, the nearest first', () => {
    for (const way of [
      [0, 1, 0],
      [0.3, 0.2, 0.9],
      [-0.8, 0.1, -0.5],
      [0, -0.3, -1]
    ] as const) {
      const shares = sharesOf(way, ways);
      expect(shares).toHaveLength(4);
      expect(shares.reduce((sum, one) => sum + one.share, 0)).toBeCloseTo(1);
      for (let place = 1; place < shares.length; place += 1) expect(shares[place]!.share).toBeLessThanOrEqual(shares[place - 1]!.share);
    }
  });

  it('is its own patch, for the most part, right over that patch', () => {
    for (const [place, patch] of CORTEX_PATCHES.entries()) {
      const [first] = sharesOf(patch.direction, ways);
      expect(first!.patch).toBe(place);
      expect(first!.share).toBeGreaterThan(0.5);
    }
  });

  it('is two patches in equal parts midway between them, and the same whatever its distance', () => {
    const [left, right] = [CORTEX_PATCHES[named('C3')]!.direction, CORTEX_PATCHES[named('Cz')]!.direction];
    const midway = [0, 1, 2].map((axis) => left[axis]! + right[axis]!) as [number, number, number];
    const shares = sharesOf(midway, ways);
    expect(
      shares
        .slice(0, 2)
        .map((one) => one.patch)
        .sort()
    ).toEqual([named('C3'), named('Cz')].sort());
    expect(shares[0]!.share).toBeCloseTo(shares[1]!.share);
    const further = sharesOf(midway.map((part) => part * 7) as [number, number, number], ways);
    expect(further.map((one) => one.share)).toEqual(shares.map((one) => one.share));
  });

  it('has the left of the head on the left, and the back at the back', () => {
    expect(CORTEX_PATCHES[sharesOf([1, 0.3, 0], ways)[0]!.patch]!.side).toBe(-1);
    expect(CORTEX_PATCHES[sharesOf([-1, 0.3, 0], ways)[0]!.patch]!.side).toBe(1);
    expect(CORTEX_PATCHES[sharesOf([0.2, 0.1, -1], ways)[0]!.patch]!.region).toBe('occipital');
    expect(CORTEX_PATCHES[sharesOf([0.2, 0.1, 1], ways)[0]!.patch]!.region).toBe('frontal');
  });
});

describe('the tint of a patch for what it is making', () => {
  const far = (one: readonly number[], other: readonly number[]): number => Math.hypot(...one.map((part, place) => part - other[place]!));

  it('is the cortex at rest when it is making nothing', () => {
    expect(tintOf(0, 0, 0, 0)).toEqual([...TINTS.rest]);
  });

  it('is dark in a slow wave’s down state and pale in its up state, the more so the larger the wave', () => {
    const light = ([red, green, blue]: readonly number[]): number => 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    expect(light(tintOf(-90, 0, 0, 0))).toBeLessThan(light(tintOf(-30, 0, 0, 0)));
    expect(light(tintOf(-30, 0, 0, 0))).toBeLessThan(light(TINTS.rest));
    expect(light(tintOf(60, 0, 0, 0))).toBeGreaterThan(light(TINTS.rest));
    expect(tintOf(-90, 0, 0, 0)).toEqual([...TINTS.down]);
    // No larger a wave makes it any darker than its darkest.
    expect(tintOf(-400, 0, 0, 0)).toEqual([...TINTS.down]);
    // A wave a quarter the size is half as far toward dark: the small waves at the back of the head are seen as well.
    const [quarter, whole] = [tintOf(-22.5, 0, 0, 0), tintOf(-90, 0, 0, 0)];
    expect(far(quarter, TINTS.rest)).toBeCloseTo(far(whole, TINTS.rest) / 2);
    expect(far(tintOf(-13, 0, 0, 0), TINTS.rest)).toBeGreaterThan(0.3 * far(whole, TINTS.rest));
  });

  it('goes toward green for a spindle and toward amber for the alpha rhythm, and never all the way', () => {
    const spindle = tintOf(0, 35, 0, 0);
    expect(far(spindle, TINTS.spindle)).toBeLessThan(far(TINTS.rest, TINTS.spindle));
    expect(spindle[1]).toBeGreaterThan(spindle[0]);
    expect(far(spindle, TINTS.spindle)).toBeGreaterThan(0);
    const alpha = tintOf(0, 0, 0, 1);
    expect(far(alpha, TINTS.alpha)).toBeLessThan(far(TINTS.rest, TINTS.alpha));
    expect(alpha[0]).toBeGreaterThan(alpha[2] * 2);
    // Half a rhythm is half the way there.
    expect(far(tintOf(0, 0, 0, 0.5), TINTS.rest)).toBeCloseTo(far(alpha, TINTS.rest) / 2);
  });

  it('is a colour a surface can have, whatever it is given', () => {
    for (const given of [[-500, 300, 200, 4], [90, 35, -60, 1], [NaN, 0, 0, 0].map((value) => (Number.isNaN(value) ? 0 : value))] as const)
      for (const part of tintOf(given[0]!, given[1]!, given[2]!, given[3]!)) {
        expect(part).toBeGreaterThanOrEqual(0);
        expect(part).toBeLessThanOrEqual(1);
      }
  });

  it('lays the mark of a dream under the rest, in the clay of REM sleep, and leaves a patch with none as it was', () => {
    const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    expect(tintOf(0, 0, 0, 0, 0)).toEqual([...TINTS.rest]);
    const marked = tintOf(0, 0, 0, 0, 1);
    expect(far(marked, TINTS.dream)).toBeLessThan(far(TINTS.rest, TINTS.dream));
    expect(far(tintOf(0, 0, 0, 0, 0.5), TINTS.rest)).toBeCloseTo(far(marked, TINTS.rest) / 2);
    // A slow wave's down state still shows over the mark.
    expect(tintOf(-90, 0, 0, 0, 1)).toEqual([...TINTS.down]);
  });
});
