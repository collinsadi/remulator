// How much of the window the traces take. The sleeper is the page: the traces open as tall as
// their rows need to be read and no taller, so that in a larger window the room that is left
// over goes to the sleeper, and not to the traces.

/**
 * The share of the window's height the traces take: the least and the most a hand can give them,
 * the most they open at by themselves, and how far a key moves the edge between them and the scene.
 */
export const DECK = { least: 0.2, most: 0.7, first: 0.44, step: 0.04 } as const;

/**
 * How tall the traces open, in CSS pixels: what they have beside their rows (the edge a hand
 * takes, their head, their axis of time), what a few rows are given between them, how many are a
 * few, and what each row past those adds. A few rows open as tall as they do in a window of
 * 1440 by 900, where they take the most they open at; many rows are closer than a few.
 */
const OPENS = { beside: 92, rows: 304, few: 4, more: 16 } as const;

/**
 * The share of the window's height the traces open at, for a window so tall and so many rows of
 * traces: as tall as the rows need, never less than the least a hand can give them, and never
 * more than they have always opened at. In a taller window the rows are no taller for it.
 */
export function deckOpensAt(windowHeight: number, rows: number): number {
  const wanted = OPENS.beside + OPENS.rows + OPENS.more * Math.max(0, rows - OPENS.few);
  return Math.min(DECK.first, Math.max(DECK.least, wanted / Math.max(1, windowHeight)));
}
