import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REFERENCE_MS, TIERS, TIER_NAMES, TIER_WORDS, isTierName, middle, tierFor } from '../src/stage/tiers';

describe('the tiers the stage draws at', () => {
  it('are four, finest first, and each has a word a visitor reads', () => {
    expect(TIER_NAMES).toEqual(['finest', 'fine', 'light', 'lightest']);
    expect(Object.keys(TIERS).sort()).toEqual([...TIER_NAMES].sort());
    expect(TIER_NAMES.map((name) => TIER_WORDS[name])).toEqual(['Finest', 'Fine', 'Light', 'Lightest']);
    expect(isTierName('fine')).toBe(true);
    expect(isTierName('finer')).toBe(false);
    expect(isTierName(2)).toBe(false);
  });

  it('each leave out what the one above has, and never draw more', () => {
    for (let place = 1; place < TIER_NAMES.length; place += 1) {
      const [above, below] = [TIERS[TIER_NAMES[place - 1]!], TIERS[TIER_NAMES[place]!]];
      for (const room of ['studio', 'bedroom'] as const) {
        expect(below.pixels[room]).toBeLessThanOrEqual(above.pixels[room]);
        expect(below.fewest[room]).toBeLessThanOrEqual(above.fewest[room]);
      }
      expect(below.shadows).toBeLessThanOrEqual(above.shadows);
      expect(below.hair).toBeLessThanOrEqual(above.hair);
      expect(Number(below.through)).toBeLessThanOrEqual(Number(above.through));
      expect(Number(below.relief)).toBeLessThanOrEqual(Number(above.relief));
      // And each differs from the one above in something.
      expect(below).not.toEqual(above);
    }
  });

  it('have a floor under their pixels: never more than the most, and never under three quarters of a pixel', () => {
    for (const name of TIER_NAMES) {
      for (const room of ['studio', 'bedroom'] as const) {
        expect(TIERS[name].fewest[room]).toBeLessThanOrEqual(TIERS[name].pixels[room]);
        expect(TIERS[name].fewest[room]).toBeGreaterThanOrEqual(0.75);
      }
      expect(TIERS[name].hair).toBeGreaterThanOrEqual(8);
    }
    // Only the last tier gives up the scene behind the glass.
    expect(TIER_NAMES.filter((name) => TIERS[name].glass === 'tinted')).toEqual(['lightest']);
  });
});

describe('the tier a machine is given', () => {
  it('is the middle one for the machine it is named for, cold and warm alike', () => {
    expect(tierFor(REFERENCE_MS)).toBe('fine');
    // A laptop with no fan takes more than half as long again once it is warm, and less when it has just woken.
    expect(tierFor(REFERENCE_MS * 1.7)).toBe('fine');
    expect(tierFor(REFERENCE_MS * 0.6)).toBe('fine');
  });

  it('is finer for a machine that is much faster, and lighter for one that is much slower', () => {
    expect(tierFor(REFERENCE_MS * 0.3)).toBe('finest');
    expect(tierFor(REFERENCE_MS * 4)).toBe('light');
    expect(tierFor(REFERENCE_MS * 10)).toBe('lightest');
    // Longer never gives a finer tier.
    let last = 0;
    for (let times = 0.05; times < 20; times *= 1.2) {
      const now = TIER_NAMES.indexOf(tierFor(REFERENCE_MS * times));
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });

  it('is the middle one where the measurement says nothing', () => {
    expect(tierFor(NaN)).toBe('fine');
    expect(tierFor(0)).toBe('fine');
    expect(tierFor(-3)).toBe('fine');
  });

  it('is taken from the middle of several goes, which one that was disturbed does not move', () => {
    expect(middle([12, 11, 90, 12.5, 11.5])).toBe(12);
    expect(middle([])).toBeNaN();
  });
});

describe('the tier a page keeps', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key)
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is none until one is kept, and then that one and who chose it', async () => {
    const { keepTier, keptTier, onTier } = await import('../src/lib/tier');
    expect(keptTier()).toBeNull();
    let told = 0;
    const stop = onTier(() => (told += 1));
    keepTier({ tier: 'light', by: 'measured' });
    expect(keptTier()).toEqual({ tier: 'light', by: 'measured' });
    expect(JSON.parse(kept.get('remulator:tier')!)).toEqual({ tier: 'light', by: 'measured' });
    keepTier({ tier: 'finest', by: 'chosen' });
    expect(keptTier()).toEqual({ tier: 'finest', by: 'chosen' });
    expect(told).toBe(2);
    stop();
    keepTier({ tier: 'fine', by: 'chosen' });
    expect(told).toBe(2);
  });

  it('is read from what an earlier visit kept, and nothing is read from what is not a tier', async () => {
    kept.set('remulator:tier', JSON.stringify({ tier: 'lightest', by: 'chosen' }));
    expect((await import('../src/lib/tier')).keptTier()).toEqual({ tier: 'lightest', by: 'chosen' });
    vi.resetModules();
    kept.set('remulator:tier', JSON.stringify({ tier: 'ultra' }));
    expect((await import('../src/lib/tier')).keptTier()).toBeNull();
    vi.resetModules();
    kept.set('remulator:tier', 'not json');
    expect((await import('../src/lib/tier')).keptTier()).toBeNull();
  });
});
