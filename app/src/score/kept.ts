// What a scorer has done, kept in the browser: the pages of a night scored so far, so that a stretch
// left half done is there to go on with, and the grades of the stretches finished. Nothing of it
// leaves the browser, and clearing the saved data in Settings clears it.

import type { Stage } from '@remulator/engine';

const PAGES_KEY = 'remulator:score:';
const GRADES_KEY = 'remulator:grades';
/** How many past grades are kept: the most recent. */
const KEPT_GRADES = 20;
const STAGES: readonly Stage[] = ['W', 'N1', 'N2', 'N3', 'R'];

/** A stretch of a night being scored: the pages it runs over, and the stage said of each page scored so far. */
export interface Stretch {
  /** The first page, counted from 0. */
  from: number;
  /** The page after the last. */
  to: number;
  /** The stage said of each page scored, by its number. */
  said: Record<number, Stage>;
}

/** A stretch that was graded, as the list of past grades keeps it. */
export interface PastGrade {
  /** When it was graded, as the browser's clock read it: milliseconds since 1970. */
  at: number;
  /** What the night was, in a few words: who slept, and anything given. */
  night: string;
  pages: number;
  agreement: number;
  kappa: number;
}

/**
 * A short name for a night, from what makes it: two setups that make the same night have the
 * same name. The pages of a night are kept under it.
 */
export function nightName(made: string): string {
  // FNV-1a, 32 bits: enough to tell a visitor's nights apart, and short.
  let hash = 0x811c9dc5;
  for (let at = 0; at < made.length; at += 1) hash = Math.imul(hash ^ made.charCodeAt(at), 0x01000193) >>> 0;
  return hash.toString(36);
}

/** A stretch as it was kept: anything that is not one is no stretch. */
function stretchOf(kept: unknown): Stretch | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const { from, to, said } = kept as Record<string, unknown>;
  if (!Number.isInteger(from) || !Number.isInteger(to) || (from as number) < 0 || (to as number) <= (from as number)) return null;
  if (typeof said !== 'object' || said === null) return null;
  const pages: Record<number, Stage> = {};
  for (const [page, stage] of Object.entries(said)) {
    const at = Number(page);
    if (Number.isInteger(at) && at >= (from as number) && at < (to as number) && STAGES.includes(stage as Stage))
      pages[at] = stage as Stage;
  }
  return { from: from as number, to: to as number, said: pages };
}

/** The stretch of a night being scored, where one was left: null where none was, or storage is blocked. */
export function keptStretch(night: string): Stretch | null {
  try {
    return stretchOf(JSON.parse(localStorage.getItem(PAGES_KEY + night) ?? 'null'));
  } catch {
    return null;
  }
}

/** Keeps the stretch of a night being scored, or forgets it. */
export function keepStretch(night: string, stretch: Stretch | null): void {
  try {
    if (stretch) localStorage.setItem(PAGES_KEY + night, JSON.stringify(stretch));
    else localStorage.removeItem(PAGES_KEY + night);
  } catch {
    // Nothing to keep it in: the stretch lasts as long as the page.
  }
}

/** The grades of the stretches finished, the most recent first. */
export function pastGrades(): PastGrade[] {
  try {
    const kept = JSON.parse(localStorage.getItem(GRADES_KEY) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.filter(
      (one): one is PastGrade =>
        typeof one === 'object' &&
        one !== null &&
        typeof (one as PastGrade).at === 'number' &&
        typeof (one as PastGrade).night === 'string' &&
        Number.isInteger((one as PastGrade).pages) &&
        typeof (one as PastGrade).agreement === 'number' &&
        typeof (one as PastGrade).kappa === 'number'
    );
  } catch {
    return [];
  }
}

/** Adds a grade to the list, which keeps the most recent. */
export function keepGrade(grade: PastGrade): void {
  try {
    localStorage.setItem(GRADES_KEY, JSON.stringify([grade, ...pastGrades()].slice(0, KEPT_GRADES)));
  } catch {
    // Nothing to keep it in.
  }
}
