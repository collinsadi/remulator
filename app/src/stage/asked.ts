// What the stage is asked to show. The workbench says it, and the stage hears it when it is
// there: the two load apart from the page and from each other, so neither can hand it to the other.
import type { BodyState } from '@remulator/engine';
import type { Free } from './framing';
import type { Hair } from './hair';

/** A sleeper as the stage is asked for one: who, by the name the cast knows them by, and their hair as it now is. */
export interface AskedSleeper {
  id: string;
  hair: Hair | null;
}

let asked: AskedSleeper | null = null;
const hearers = new Set<(sleeper: AskedSleeper | null) => void>();

/** Asks the stage for a sleeper, or for an empty room. */
export function askFor(sleeper: AskedSleeper | null): void {
  asked = sleeper;
  for (const hearer of hearers) hearer(sleeper);
}

/** Hears what is asked for, beginning with what was asked last. Gives back how to stop hearing. */
export function onAsked(hearer: (sleeper: AskedSleeper | null) => void): () => void {
  hearers.add(hearer);
  hearer(asked);
  return () => hearers.delete(hearer);
}

/**
 * The sleepers of the cast who have been built, and so can be seated. One is built to the full
 * standard before the others are made: until each of them is, the room is empty for them.
 */
export const BUILT: readonly string[] = ['sam'];

/** Where a sleeper's file is, beside the page. Nothing for a sleeper who has not been built: no file is asked for that is not there. */
export function fileOf(id: string): string | null {
  return BUILT.includes(id) ? `./pack/sleepers/${id}/sleeper.gltf` : null;
}

let body: BodyState | null = null;
const watchers = new Set<(body: BodyState | null) => void>();

/** Tells the stage what the sleeper's body is doing at the moment the traces show, or that no night is open. */
export function showBody(next: BodyState | null): void {
  body = next;
  for (const watcher of watchers) watcher(next);
}

/** Hears what the body is doing, beginning with what was said last. Gives back how to stop hearing. */
export function onBody(watcher: (body: BodyState | null) => void): () => void {
  watchers.add(watcher);
  watcher(body);
  return () => watchers.delete(watcher);
}

let free: Free | null = null;
const framers = new Set<(free: Free | null) => void>();

/** Tells the stage which part of the window nothing covers, or that all of it is free. */
export function leaveFree(next: Free | null): void {
  free = next;
  for (const framer of framers) framer(next);
}

/** Hears which part of the window is free, beginning with what was said last. Gives back how to stop hearing. */
export function onFree(framer: (free: Free | null) => void): () => void {
  framers.add(framer);
  framer(free);
  return () => framers.delete(framer);
}
