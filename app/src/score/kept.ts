// What a scorer has done, kept in the browser: the pages of a night scored so far, so that a stretch
// left half done is there to go on with, the grades of the stretches finished, the mystery sleeper
// being met and those named. Nothing of it leaves the browser, and clearing the saved data in
// Settings clears it.

import { PEOPLE, stageNames, type Stage } from '@remulator/engine';
import { markOf, type Mark } from './marks';

const PAGES_KEY = 'remulator:score:';
const GRADES_KEY = 'remulator:grades';
const MYSTERY_KEY = 'remulator:mystery';
const NAMED_KEY = 'remulator:mysteries';
/** How many past grades are kept: the most recent. */
const KEPT_GRADES = 20;
const STAGES: readonly Stage[] = stageNames(PEOPLE.stages);

/** A stretch of a night being scored: the pages it runs over, and the stage said of each page scored so far. */
export interface Stretch {
  /** The first page, counted from 0. */
  from: number;
  /** The page after the last. */
  to: number;
  /** The stage said of each page scored, by its number. */
  said: Record<number, Stage>;
  /** The events marked on its pages, in the order they were marked. Left out where none was. */
  marks?: readonly Mark[];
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
  const { from, to, said, marks } = kept as Record<string, unknown>;
  if (!Number.isInteger(from) || !Number.isInteger(to) || (from as number) < 0 || (to as number) <= (from as number)) return null;
  if (typeof said !== 'object' || said === null) return null;
  const pages: Record<number, Stage> = {};
  for (const [page, stage] of Object.entries(said)) {
    const at = Number(page);
    if (Number.isInteger(at) && at >= (from as number) && at < (to as number) && STAGES.includes(stage as Stage))
      pages[at] = stage as Stage;
  }
  // A mark is kept where it lies on a page of the stretch.
  const marked = (Array.isArray(marks) ? marks : [])
    .map(markOf)
    .filter((mark): mark is Mark => mark !== null && mark.start >= (from as number) * 30 && mark.end <= (to as number) * 30);
  return { from: from as number, to: to as number, said: pages, ...(marked.length > 0 ? { marks: marked } : {}) };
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

/** A mystery sleeper who was named: which case, what they were said to have, and when. */
export interface Named {
  at: number;
  /** The case's own name. */
  id: string;
  /** The condition they were said to have. */
  said: string;
}

/** The case of the mystery sleeper being met and not yet named, where there is one: its name. */
export function keptMystery(): string | null {
  try {
    return localStorage.getItem(MYSTERY_KEY);
  } catch {
    return null;
  }
}

/** Keeps the case of the mystery sleeper being met, or forgets it once they are named. */
export function keepMystery(id: string | null): void {
  try {
    if (id) localStorage.setItem(MYSTERY_KEY, id);
    else localStorage.removeItem(MYSTERY_KEY);
  } catch {
    // Nothing to keep it in: the mystery lasts as long as the page.
  }
}

/** The mystery sleepers named, the most recent first. */
export function namedMysteries(): Named[] {
  try {
    const kept = JSON.parse(localStorage.getItem(NAMED_KEY) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.filter(
      (one): one is Named =>
        typeof one === 'object' &&
        one !== null &&
        typeof (one as Named).at === 'number' &&
        typeof (one as Named).id === 'string' &&
        typeof (one as Named).said === 'string'
    );
  } catch {
    return [];
  }
}

/** Adds a mystery named to the list. Each case is listed once, as it was named last. */
export function keepNamed(named: Named): void {
  try {
    const others = namedMysteries().filter((one) => one.id !== named.id);
    localStorage.setItem(NAMED_KEY, JSON.stringify([named, ...others]));
  } catch {
    // Nothing to keep it in.
  }
}
