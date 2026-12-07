// Whether the controls are drawn as glass or keep their plain look.
//
// The glass kit draws in WebGL and takes no notice of a visitor who has asked their system for
// less transparency, more contrast or forced colours. So the choice is made here, once, before
// anything is drawn: for those visitors, for anyone who picks plain controls in Settings, and
// where the browser cannot draw the glass at all, the kit is kept from getting a drawing context.
// Its buttons, tabs and panels then keep the plain CSS look they were written to fall back to,
// the app's own opaque, high-contrast styles apply, and the controls the kit can only draw in
// WebGL (its slider and its switch) give way to plain ones of the app's own.

export const PLAIN_QUERIES = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'] as const;

const STORAGE_KEY = 'remulator:plain-controls';

/** True when the system asks for it, or the visitor chose it. */
export function wantsPlainLook(matches: (query: string) => boolean, chosen: string | null): boolean {
  return chosen === 'on' || (chosen !== 'off' && PLAIN_QUERIES.some(matches));
}

function chosen(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked. The system's own settings still count.
    return null;
  }
}

/** Remembers the visitor's own choice: plain controls, glass, or whatever the system asks for. */
export function choosePlainControls(choice: 'on' | 'off' | 'system'): void {
  try {
    if (choice === 'system') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Nothing to remember it in. It holds until the page is closed.
  }
}

/**
 * Decides the look and, for the plain one, keeps the glass kit off. Call once, before the first
 * render. Returns true when the plain look is on.
 */
export function applyLook(): boolean {
  const able = canDrawGlass();
  const plain = !able || wantsPlainLook((query) => matchMedia(query).matches, chosen());
  if (plain) document.documentElement.setAttribute('data-plain', able ? '' : NO_GLASS);
  else document.documentElement.removeAttribute('data-plain');
  if (plain) keepGlassOff();
  return plain;
}

const NO_GLASS = 'no-glass';

/** True when the plain look is on. It is decided as the page loads and holds until it is loaded again. */
export function isPlainLook(): boolean {
  return document.documentElement.hasAttribute('data-plain');
}

/** True when the look is plain because this browser cannot draw the glass: then it is not a choice. */
export function glassCannotBeDrawn(): boolean {
  return document.documentElement.getAttribute('data-plain') === NO_GLASS;
}

/** Whether this browser gives the kind of drawing context the glass needs. */
function canDrawGlass(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    // It was only asked for to see whether there is one.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/**
 * Canvases of the app's own (the stage) say so with `data-own-context`. Any other canvas that asks
 * for WebGL 2 is the kit's, and is told there is none.
 */
function keepGlassOff(): void {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
    if (args[0] === 'webgl2' && !this.hasAttribute('data-own-context')) return null;
    return original.apply(this, args);
  } as typeof original;
}
