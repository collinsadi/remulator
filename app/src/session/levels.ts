// How much a visitor is shown at first. A beginner gets plain words and few things on the screen;
// an expert gets a sleep laboratory's conventions and everything in reach. It is one setting. It
// changes what is shown first and never what the engine does, and nothing is locked at either:
// whatever one level shows first, the other has a press away.
//
// Whoever draws a thing asks the table here what to show first. Nothing else knows the level, so
// no screen is written twice.
import { useSyncExternalStore } from 'react';

export type Level = 'beginner' | 'expert';
export const LEVELS: readonly Level[] = ['beginner', 'expert'];

/** What is shown first, thing by thing, at each level. */
export const FIRST = {
  /** A first visit goes through its three steps (who sleeps, the band, the fitting room), or opens on the night at once. */
  steps: { beginner: true, expert: false },
  /** The first night is guided, and a guide is offered when a night of a new kind is made. */
  guide: { beginner: true, expert: false },
  /** A stage is named in plain words with its letter after, or by its letter alone. */
  stages: { beginner: 'words', expert: 'letters' },
  /** The line over the traces says what is happening in plain words, or gives the scoring rule. */
  line: { beginner: 'plain', expert: 'rule' },
  /** The tools in the row over the traces. The rest are under "More". */
  tools: { beginner: ['gain', 'marks'], expert: ['page', 'gain', 'marks', 'polarity'] },
  /** The laboratory's rows are shown beside the band's in the fitting room. */
  beside: { beginner: false, expert: true },
  /** The buttons in the row at the top of the page. The rest are a search away. */
  bar: {
    beginner: ['look', 'inside', 'palette', 'settings'],
    expert: ['compare', 'look', 'sites', 'inside', 'link', 'palette', 'settings']
  },
  /** A sheet's "More" is open. */
  more: { beginner: false, expert: true },
  /** The band's fit is set by three choices in words, or by its four sliders. */
  fit: { beginner: 'words', expert: 'sliders' },
  /** A single key does things until the visitor says otherwise. */
  keys: { beginner: false, expert: true },
  /** A hint says that a thing on the page can be asked about. */
  hints: { beginner: true, expert: false },
  /** The night's number and its fingerprint are among the Night sheet's first rows. */
  number: { beginner: false, expert: true }
} as const;

export type Shown = keyof typeof FIRST;

/** What a level shows first of one thing. */
export function first<What extends Shown>(level: Level, what: What): (typeof FIRST)[What][Level] {
  return FIRST[what][level] as (typeof FIRST)[What][Level];
}

const KEY = 'remulator:level';
const hearers = new Set<() => void>();

const read = (): Level | null => {
  try {
    const kept = localStorage.getItem(KEY);
    return kept === 'beginner' || kept === 'expert' ? kept : null;
  } catch {
    // Nothing can be kept: every visit is a beginner's until it says otherwise.
    return null;
  }
};
let level: Level | null | undefined;

/** The level the visitor has chosen, or nothing if they have not been asked yet. */
export function keptLevel(): Level | null {
  if (level === undefined) level = read();
  return level;
}

/** Sets the level, and keeps it for the next visit where anything can be kept. */
export function setLevel(next: Level): void {
  level = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // It holds for this visit.
  }
  for (const hear of hearers) hear();
}

/** Forgets the level, as when the page forgets everything it has kept: the next visit is asked again. */
export function forgetLevel(): void {
  level = null;
  for (const hear of hearers) hear();
}

const watch = (hear: () => void): (() => void) => {
  hearers.add(hear);
  return () => hearers.delete(hear);
};

/** The level in use: the one chosen, or a beginner's until one is. For the setting itself; everything else asks `useFirst`. */
export function useLevel(): Level {
  return useSyncExternalStore(
    watch,
    () => keptLevel() ?? 'beginner',
    () => 'beginner'
  );
}

/** What is shown first of one thing, at the level in use. */
export function useFirst<What extends Shown>(what: What): (typeof FIRST)[What][Level] {
  return first(useLevel(), what);
}
