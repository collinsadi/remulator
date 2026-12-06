// Whether this visitor has started a night here before. A first visit is walked through three
// steps; after that the workbench opens as it was left.

const STORAGE_KEY = 'remulator:visited';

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
