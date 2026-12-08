import { describe, expect, it } from 'vitest';
import { DECK, deckOpensAt } from '../src/workbench/deck-size';

describe('how tall the traces open', () => {
  it('is what it always was in a window no taller than a laptop’s', () => {
    for (const tall of [720, 844, 900]) for (const rows of [2, 4, 8, 10, 14]) expect(deckOpensAt(tall, rows)).toBe(DECK.first);
  });

  it('is no taller for a taller window: the room goes to the sleeper', () => {
    const band = [900, 1080, 1440, 1800].map((tall) => deckOpensAt(tall, 4) * tall);
    // Four rows are as tall on a desk's monitor as on a laptop, to a pixel.
    for (const pixels of band) expect(pixels).toBeCloseTo(band[0]!, 6);
    // And the share of the window they take falls as the window grows.
    expect(deckOpensAt(1440, 4)).toBeLessThan(0.3);
    expect(deckOpensAt(1080, 4)).toBeLessThan(deckOpensAt(900, 4));
  });

  it('is taller for more rows, each row a little closer, and never more than the most it opens at', () => {
    // A window in which nothing is held to the most or to the least: what the rows themselves ask for.
    const tall = 1600;
    const counts = [4, 6, 8, 10, 14, 20];
    const pixels = counts.map((rows) => deckOpensAt(tall, rows) * tall);
    const each = counts.map((rows, place) => (pixels[place]! - 92) / rows);
    for (let place = 1; place < counts.length; place += 1) {
      expect(pixels[place]!).toBeGreaterThan(pixels[place - 1]!);
      expect(each[place]!).toBeLessThan(each[place - 1]!);
    }
    // None is closer than a laptop gives the ten rows of a fitting.
    expect(each.at(-1)).toBeGreaterThanOrEqual(28);
    for (const rows of [1, 4, 10, 20, 40]) expect(deckOpensAt(1440, rows)).toBeLessThanOrEqual(DECK.first);
  });

  it('is never less than the least a hand can give it, in a window of any height', () => {
    // In a window twice as tall as a desk's monitor the rows are taller after all: the traces are not a sliver.
    expect(deckOpensAt(2160, 4)).toBe(DECK.least);
    for (const tall of [1, 400, 5000, 20000]) expect(deckOpensAt(tall, 1)).toBeGreaterThanOrEqual(DECK.least);
    expect(deckOpensAt(0, 4)).toBe(DECK.first);
  });
});
