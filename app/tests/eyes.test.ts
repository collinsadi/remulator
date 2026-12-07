import { describe, expect, it } from 'vitest';
import { OPEN, lidEdges } from '../src/stage/eyes.ts';

describe('where the lids lie on an eye', () => {
  it('shows more of an open eye below its middle than above', () => {
    expect(lidEdges(0, 0, 0)).toEqual(OPEN);
    expect(OPEN.upper).toBeGreaterThan(0);
    expect(OPEN.lower).toBeLessThan(-OPEN.upper);
  });

  it('brings the upper lid down to the lower as the eye closes, and the two meet', () => {
    const shut = lidEdges(1, 0, 0);
    expect(shut.upper).toBeCloseTo(shut.lower);
    // The lower lid comes up a little to meet it: most of the way is the upper lid's.
    expect(shut.lower).toBeGreaterThan(OPEN.lower);
    expect(shut.lower - OPEN.lower).toBeLessThan((OPEN.upper - shut.upper) / 5);
    const half = lidEdges(0.5, 0, 0);
    expect(half.upper).toBeCloseTo((OPEN.upper + shut.upper) / 2);
    const closing = [0, 0.25, 0.5, 0.75, 1].map((closed) => lidEdges(closed, 0, 0));
    for (let later = 1; later < closing.length; later += 1) {
      expect(closing[later]!.upper).toBeLessThan(closing[later - 1]!.upper);
      expect(closing[later]!.upper).toBeGreaterThanOrEqual(closing[later]!.lower - 1e-12);
    }
  });

  it('takes the lids up and down with an eye that looks up or down, the upper lid further than the lower', () => {
    const up = lidEdges(0, 1, 0);
    const down = lidEdges(0, 0, 1);
    expect(up.upper).toBeGreaterThan(OPEN.upper);
    expect(up.lower).toBeGreaterThan(OPEN.lower);
    expect(up.upper - OPEN.upper).toBeGreaterThan(up.lower - OPEN.lower);
    expect(down.upper).toBeLessThan(OPEN.upper);
    expect(down.lower).toBeLessThan(OPEN.lower);
    // A closed eye has no lids to follow it: they stay shut wherever it looks.
    expect(lidEdges(1, 1, 0)).toEqual(lidEdges(1, 0, 0));
    expect(lidEdges(1, 0, 1)).toEqual(lidEdges(1, 0, 0));
  });
});
