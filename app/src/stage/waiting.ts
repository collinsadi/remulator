// What the page is waiting for, said on the stage itself. Whoever begins something that can take
// longer than half a second says so here, says how far along it is where that can be known, and
// says when it is over. One line is shown: the last thing begun that is not over.
//
// Most waits are said only once they have lasted a quarter of a second: what is over sooner is
// not said at all, so nothing flickers on a quick machine. A wait that is known to be long (the
// scene starting, files arriving) is said at once: the work that follows may hold the page's own
// thread, and a line that is not on the screen by then cannot be put there.

/** Something the page is waiting for. */
export interface Wait {
  /** What is happening, in a few words: "Making the night". */
  what: string;
  /** How far along it is, from 0 to 1, where that can be known. */
  share?: number;
  /** How far along, in figures for the eye and in words for a reader that speaks: "3.1 of 6.8 MB", "3.1 of 6.8 megabytes". */
  seen?: string;
  said?: string;
  /** What the measure of how far along it is, is called, where that is not what is happening: "Loading the 3D scene". */
  named?: string;
  /** A way to give it up, where there is one: what the button is called, and what it does. */
  stop?: { name: string; run: () => void };
  /** True where something else on the page already says this to a reader that speaks: the line is then for the eye alone. */
  quiet?: boolean;
}

/** A wait as it is shown: with the name it was begun under. */
export type Shown = Wait & { id: string };

/** How long a wait has lasted before it is said, in milliseconds, unless it is said at once. */
export const SAID_AFTER = 250;

const waits = new Map<string, { wait: Wait; from: number }>();
const hearers = new Set<(now: Shown | null) => void>();
let shown: Shown | null = null;
let due: ReturnType<typeof setTimeout> | undefined;

function tell(now: number): void {
  // The last begun of those that have lasted long enough to be said.
  let next: Shown | null = null;
  let soonest = Infinity;
  for (const [id, { wait, from }] of waits) {
    if (now >= from) next = { id, ...wait };
    else soonest = Math.min(soonest, from - now);
  }
  clearTimeout(due);
  due = soonest < Infinity ? setTimeout(() => tell(performance.now()), soonest) : undefined;
  shown = next;
  for (const hear of hearers) hear(shown);
}

/**
 * Says that something is waited for under a name of its own, says it again as it gets further
 * along, or (with nothing) that it is over. `atOnce` has it said from this moment; otherwise it is
 * said once it has lasted a quarter of a second. A wait that is said again keeps its place and
 * the moment it began.
 */
export function waiting(id: string, wait: Wait | null, atOnce = false, now = performance.now()): void {
  if (!wait) {
    if (!waits.delete(id)) return;
  } else {
    const had = waits.get(id);
    waits.set(id, { wait, from: had ? Math.min(had.from, atOnce ? now : had.from) : atOnce ? now : now + SAID_AFTER });
  }
  tell(now);
}

/** Hears what is to be said of what is waited for, beginning with what is said now. Gives back how to stop hearing. */
export function onWaiting(hear: (now: Shown | null) => void): () => void {
  hearers.add(hear);
  hear(shown);
  return () => hearers.delete(hear);
}

// Where the line is put: over the scene, just above whatever covers the lower part of the window.
// The workbench keeps a place for it there; until the workbench is on the page, it has none.
let place: HTMLElement | null = null;
const placers = new Set<(place: HTMLElement | null) => void>();

/** Says where on the page the line goes, or that the place is gone. */
export function waitingPlace(next: HTMLElement | null): void {
  place = next;
  for (const hear of placers) hear(place);
}

/** Hears where on the page the line goes, beginning with where it goes now. Gives back how to stop hearing. */
export function onWaitingPlace(hear: (place: HTMLElement | null) => void): () => void {
  placers.add(hear);
  hear(place);
  return () => placers.delete(hear);
}
