import { readFileSync } from 'node:fs';
import { castMember, createNight, deviceById } from '@remulator/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetEverything } from '../src/lib/visited';
import {
  atLeastByChance,
  dealt,
  excerptsOf,
  forgetTold,
  keepTold,
  keptTold,
  MADE_DEVICE,
  MADE_SLEEPER,
  madeConfig,
  madeLens,
  pairOf,
  STAGES,
  tallyOf,
  tallyWords,
  type Draw
} from '../src/real/pairs';

const described = JSON.parse(readFileSync('app/public/real/epochs.json', 'utf8')) as Record<string, unknown>;
const bytes = readFileSync(`app/public/real/${described.file as string}`);
const samples = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const excerpts = excerptsOf(described, samples);

/** The same numbers every time: a generator of its own, from a seed. */
function drawFrom(seed: number): Draw {
  let state = seed >>> 0;
  return (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    // From the high bits: the low bits of such a generator take turns, and two draws in a row would be tied.
    return Math.floor((state / 4294967296) * n);
  };
}

describe('the real pages', () => {
  it('come from a dataset whose licence lets them be shown, and say so', () => {
    expect(excerpts.source).toMatchObject({ accession: 'ds005555', version: '1.1.3', licence: 'CC0' });
    expect(excerpts.source.url).toBe('https://openneuro.org/datasets/ds005555/versions/1.1.3');
  });

  it('hold four epochs of each stage, through the channels of the engine’s copy of their laboratory, in its order', () => {
    expect(STAGES.map((stage) => excerpts.epochs.filter((one) => one.stage === stage).length)).toEqual([4, 4, 4, 4, 4]);
    expect(new Set(excerpts.epochs.map((one) => one.epoch)).size).toBe(excerpts.epochs.length);
    const device = deviceById(MADE_DEVICE);
    const labels = device.channels.map((channel) => channel.label);
    const places = excerpts.channels.map((label) => labels.indexOf(label));
    expect(places.every((place) => place >= 0)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
    for (const label of excerpts.channels) expect(device.channels.find((channel) => channel.label === label)!.rate).toBe(excerpts.rate);
  });

  it('swing about zero, as the engine’s laboratory draws a channel, and are never flat', () => {
    for (const epoch of excerpts.samples)
      epoch.forEach((channel, at) => {
        expect(channel.length).toBe(excerpts.rate * excerpts.seconds);
        let sum = 0;
        let squares = 0;
        for (const value of channel) {
          sum += value;
          squares += value * value;
        }
        const mean = sum / channel.length;
        expect(Math.abs(mean)).toBeLessThan(10);
        // The chin of REM sleep is all but still, as a real chin is: a few steps of a tenth of a microvolt, never none.
        const least = excerpts.channels[at] === 'Chin' ? 0.2 : 5;
        expect(Math.sqrt(squares / channel.length - mean * mean)).toBeGreaterThan(least);
      });
  });

  it('are refused when the files do not agree', () => {
    expect(() => excerptsOf(described, samples.slice(2))).toThrow(/number of samples/);
    expect(() => excerptsOf({ ...described, epochs: [{ stage: 'N4', epoch: 1 }] }, samples)).toThrow(/stage/);
    expect(() => excerptsOf({ ...described, source: undefined }, samples)).toThrow(/where they come from/);
    expect(() => excerptsOf({ ...described, night: { ...(described.night as object), age: '25' } }, samples)).toThrow(/how old/);
  });
});

describe('the pairs', () => {
  const stages = createNight(madeConfig()).timeline().stages;

  it('are made by the engine for a sleeper of the real one’s age and sex, through the same laboratory', () => {
    const { profile } = castMember(MADE_SLEEPER);
    expect(Math.abs(profile.age - excerpts.night.age)).toBeLessThanOrEqual(5);
    expect(profile.sex).toBe(excerpts.night.sex);
    expect(madeLens(madeConfig()).device).toBe(MADE_DEVICE);
    // Every stage of the real pages is in the engine's night, away from its first page and its last.
    for (const stage of STAGES) expect(stages.slice(1, -1)).toContain(stage);
  });

  it('are each of one stage, with the engine’s pages none twice while others are left', () => {
    const random = drawFrom(11);
    const shown = new Set<number>();
    for (const stage of STAGES) {
      const pages = stages.flatMap((one, page) => (one === stage && page > 0 && page < stages.length - 1 ? [page] : []));
      for (let pair = 0; pair < Math.min(pages.length, 30); pair += 1) {
        const made = pairOf(stage, 0, stages, shown, random)!;
        expect(stages[made.made]).toBe(stage);
        expect(shown.has(made.made)).toBe(false);
        shown.add(made.made);
      }
    }
    // With every page of a stage shown, any of them may come again.
    const few = ['W', 'N2', 'N2', 'W'] as const;
    expect(pairOf('N2', 0, few, new Set([1, 2]), random)!.made).toBeGreaterThanOrEqual(1);
    expect(pairOf('N3', 0, few, new Set(), random)).toBeNull();
  });

  it('show the real page first about half the time, and deal every real page once before any again', () => {
    const random = drawFrom(5);
    const first = Array.from({ length: 400 }, () => pairOf('N2', 0, stages, new Set(), random)!.realFirst).filter(Boolean).length;
    expect(first).toBeGreaterThan(160);
    expect(first).toBeLessThan(240);
    const order = dealt(20, random);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(dealt(20, drawFrom(6))).not.toEqual(order);
  });
});

/** What a browser keeps for a page, as the page sees it: each thing kept is a property of it. */
class Kept {
  getItem(key: string): string | null {
    return Object.hasOwn(this, key) ? (this as unknown as Record<string, string>)[key]! : null;
  }
  setItem(key: string, value: string): void {
    (this as unknown as Record<string, string>)[key] = value;
  }
  removeItem(key: string): void {
    delete (this as unknown as Record<string, string>)[key];
  }
}

describe('the count', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps each pair chosen in the browser, by stage, and starts again when asked or when everything is forgotten', () => {
    expect(keptTold()).toEqual([]);
    keepTold({ at: 1, stage: 'N2', right: true });
    keepTold({ at: 2, stage: 'N2', right: false });
    keepTold({ at: 3, stage: 'R', right: true });
    const tally = tallyOf(keptTold());
    expect(tally).toMatchObject({ pairs: 3, right: 2 });
    expect(tally.byStage.N2).toEqual({ pairs: 2, right: 1 });
    expect(tally.byStage.R).toEqual({ pairs: 1, right: 1 });
    forgetTold();
    expect(keptTold()).toEqual([]);
    keepTold({ at: 4, stage: 'W', right: true });
    forgetEverything();
    expect(keptTold()).toEqual([]);
    // Anything kept that is not a pair chosen is no pair.
    localStorage.setItem('remulator:real', JSON.stringify([{ at: 5, stage: 'N4', right: true }, 'no']));
    expect(keptTold()).toEqual([]);
  });

  it('is weighed against a coin once there are ten pairs', () => {
    expect(atLeastByChance(0, 12)).toBe(1);
    expect(atLeastByChance(10, 10)).toBeCloseTo(1 / 1024, 12);
    expect(atLeastByChance(9, 10)).toBeCloseTo(11 / 1024, 12);
    const words = (right: number, pairs: number) =>
      tallyWords(tallyOf(Array.from({ length: pairs }, (_, i) => ({ at: i, stage: 'N2' as const, right: i < right }))));
    expect(words(0, 0)).toBe('No pairs yet.');
    expect(words(3, 4)).toBe('The real page chosen in 3 of 4 pairs. A coin would choose it about half the time.');
    expect(words(1, 1)).toBe('The real page chosen in 1 of 1 pair. A coin would choose it about half the time.');
    expect(words(15, 18)).toMatch(/More often than a coin would: something gives the engine away\.$/);
    expect(words(3, 18)).toMatch(/Less often than a coin would: the engine’s page looked the more real\.$/);
    expect(words(10, 18)).toMatch(/About as often as a coin would\.$/);
  });
});
