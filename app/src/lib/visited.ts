// Whether this visitor has started a night here before, and has been guided through one. A first
// visit is walked through three steps and its first night is guided; after that the workbench
// opens as it was left.

import { first, forgetLevel, keptLevel } from '../session/levels';

const STORAGE_KEY = 'remulator:visited';
const GUIDED_KEY = 'remulator:guided';
const NIGHT_KEY = 'remulator:night';
const DAY_KEY = 'remulator:day';
const SHOWING_KEY = 'remulator:showing';
const KEYS_KEY = 'remulator:single-keys';
const NOTE_KEY = 'remulator:note:';
const ASKED_KEY = 'remulator:asked';
const LEARNED_KEY = 'remulator:learned';

export function hasVisited(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'yes';
  } catch {
    // Storage can be blocked: every visit is then a first one.
    return false;
  }
}

export function markVisited(): void {
  try {
    localStorage.setItem(STORAGE_KEY, 'yes');
  } catch {
    // Nothing to remember it in.
  }
}

/** True once the guided night has been seen through, or left. */
export function hasBeenGuided(): boolean {
  try {
    return localStorage.getItem(GUIDED_KEY) === 'yes';
  } catch {
    return false;
  }
}

export function markGuided(): void {
  try {
    localStorage.setItem(GUIDED_KEY, 'yes');
  } catch {
    // Nothing to remember it in.
  }
}

/** The night as it was left on the last visit, as the link that reopens it. Null if none was kept. */
export function lastNight(): string | null {
  try {
    return localStorage.getItem(NIGHT_KEY);
  } catch {
    return null;
  }
}

/** Keeps the night on show, as the link that reopens it, for the next visit. */
export function keepNight(link: string): void {
  try {
    localStorage.setItem(NIGHT_KEY, link);
  } catch {
    // Nothing to keep it in.
  }
}

/** A rat's day as it was left on the last visit, as the link that reopens it. Null if none was kept. */
export function lastDay(): string | null {
  try {
    return localStorage.getItem(DAY_KEY);
  } catch {
    return null;
  }
}

/** Keeps the rat's day on show, as the link that reopens it, for the next visit. */
export function keepDay(link: string): void {
  try {
    localStorage.setItem(DAY_KEY, link);
  } catch {
    // Nothing to keep it in.
  }
}

/** True when the last visit left a rat's day on show, not a person's night: the next opens with the day. */
export function ratWasOnShow(): boolean {
  try {
    return localStorage.getItem(SHOWING_KEY) === 'rat';
  } catch {
    return false;
  }
}

/** Keeps which is on show, a rat's day or a person's night, for the next visit. */
export function keepOnShow(rat: boolean): void {
  try {
    if (rat) localStorage.setItem(SHOWING_KEY, 'rat');
    else localStorage.removeItem(SHOWING_KEY);
  } catch {
    // Nothing to keep it in: the next visit opens with a person's night.
  }
}

/**
 * Whether a single letter or sign pressed anywhere on the page does something (S for the speed, R
 * for the next REM period and the rest). They do unless the visitor has turned them off: a key
 * pressed by mistake, or said to a speech tool, should not change the night.
 */
export function singleKeysOn(): boolean {
  // Until the visitor has said, it is as their level has it: off for a beginner, on for an expert.
  const unsaid = first(keptLevel() ?? 'beginner', 'keys');
  try {
    const kept = localStorage.getItem(KEYS_KEY);
    return kept === 'on' ? true : kept === 'off' ? false : unsaid;
  } catch {
    return unsaid;
  }
}

export function setSingleKeys(on: boolean): void {
  try {
    localStorage.setItem(KEYS_KEY, on ? 'on' : 'off');
  } catch {
    // Nothing to keep it in: it holds for this visit, where the switch that set it is.
  }
}

/**
 * For a visitor who was here before there were levels: single keys stay as they had them, which
 * was on unless they had turned them off. To be called before their level is first set.
 */
export function keepSingleKeysAsTheyWere(): void {
  try {
    if (localStorage.getItem(KEYS_KEY) === null) localStorage.setItem(KEYS_KEY, 'on');
  } catch {
    // Nothing was kept, so there is nothing to keep as it was.
  }
}

/** True of a standing note the visitor has closed: it stays closed until it is asked for. `note` is the note's name. */
export function noteClosed(note: string): boolean {
  try {
    return localStorage.getItem(NOTE_KEY + note) === 'closed';
  } catch {
    return false;
  }
}

/** Keeps a standing note closed for the next visit, or open again. */
export function keepNoteClosed(note: string, closed: boolean): void {
  try {
    if (closed) localStorage.setItem(NOTE_KEY + note, 'closed');
    else localStorage.removeItem(NOTE_KEY + note);
  } catch {
    // Nothing to keep it in: it holds for this visit, where the note is.
  }
}

/** True when the browser lets the page keep anything from one visit to the next. */
export function canRemember(): boolean {
  try {
    localStorage.setItem('remulator:probe', '1');
    localStorage.removeItem('remulator:probe');
    return true;
  } catch {
    return false;
  }
}

/** Whether the visitor has asked what something is: until they have, a beginner is shown that they can. */
export function hasAsked(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) === 'yes';
  } catch {
    return false;
  }
}

export function markAsked(): void {
  try {
    localStorage.setItem(ASKED_KEY, 'yes');
  } catch {
    // Nothing to remember it in: the hint is shown again on the next visit.
  }
}

/** The lessons that have been taken to their end, by name, in the order they were. */
export function learned(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(LEARNED_KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === 'string') : [];
  } catch {
    return [];
  }
}

export function markLearned(lesson: string): void {
  try {
    const all = learned();
    if (!all.includes(lesson)) localStorage.setItem(LEARNED_KEY, JSON.stringify([...all, lesson]));
  } catch {
    // Nothing to remember it in: the lesson is as good as new on the next visit.
  }
}

/** What a module holds in memory that is forgotten with everything kept: it says so as it loads. */
const alsoForgotten = new Set<() => void>();
export function alsoForget(drop: () => void): void {
  alsoForgotten.add(drop);
}

/** Forgets everything the page has kept: that a night was started here, that the guide was seen, the night and the rat's day as they were left, the look chosen for the controls, the notes that were closed. */
export function forgetEverything(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('remulator:')) localStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
  // The level is among what was kept: the next visit is asked again.
  forgetLevel();
  for (const drop of alsoForgotten) drop();
}
