// Whether this visitor has started a night here before, and has been guided through one. A first
// visit is walked through three steps and its first night is guided; after that the workbench
// opens as it was left.

const STORAGE_KEY = 'remulator:visited';
const GUIDED_KEY = 'remulator:guided';
const NIGHT_KEY = 'remulator:night';
const KEYS_KEY = 'remulator:single-keys';
const NOTE_KEY = 'remulator:note:';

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

/**
 * Whether a single letter or sign pressed anywhere on the page does something (S for the speed, R
 * for the next REM period and the rest). They do unless the visitor has turned them off: a key
 * pressed by mistake, or said to a speech tool, should not change the night.
 */
export function singleKeysOn(): boolean {
  try {
    return localStorage.getItem(KEYS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSingleKeys(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEYS_KEY);
    else localStorage.setItem(KEYS_KEY, 'off');
  } catch {
    // Nothing to keep it in: it holds for this visit, where the switch that set it is.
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

/** Forgets everything the page has kept: that a night was started here, that the guide was seen, the night as it was left, the look chosen for the controls, the notes that were closed. */
export function forgetEverything(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('remulator:')) localStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
}
