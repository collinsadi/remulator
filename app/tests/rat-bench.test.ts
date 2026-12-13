import { describe, expect, it } from 'vitest';
import { dayShares } from '../src/rat/shares';
import { isDayLink } from '../src/rat/is-day';
import { isDayLink as isDayLinkOfReader } from '../src/rat/link';

const [W, NREM, REM] = [0, 1, 2];

describe('the shares of a rat’s day', () => {
  it('counts sleep over the hours of light and of dark apart, and REM over the sleep', () => {
    const stages = [NREM, NREM, REM, W, W, NREM, W, W];
    const light = [1, 1, 1, 1, 0, 0, 0, 0];
    expect(dayShares(stages, light, NREM, REM)).toEqual({ light: 0.75, dark: 0.25, rem: 0.25 });
  });

  it('says nothing is a share of nothing', () => {
    expect(dayShares([W, W], [1, 1], NREM, REM)).toEqual({ light: 0, dark: 0, rem: 0 });
  });
});

describe('which bench an address opens', () => {
  it('knows a day’s link by its form alone, as the reader of a link does', () => {
    for (const fragment of ['#day=1.abc', '#day=9.anything', '#night=1.abc', '#lesson=spindles', ''])
      expect(isDayLink(fragment)).toBe(isDayLinkOfReader(fragment));
    expect(isDayLink('#day=1.abc')).toBe(true);
    expect(isDayLink('#night=1.abc')).toBe(false);
  });
});
