// What is being asked about, if anything: one thing at a time, for the whole page.
import { useSyncExternalStore } from 'react';
import { askedOf, type Asked } from './askable';

export interface Asking {
  asked: Asked;
  /** The text the thing carries, by which it is found on the page. */
  text: string;
}

let now: Asking | null = null;
const hearers = new Set<() => void>();
const tell = (): void => {
  for (const hearer of hearers) hearer();
};

/** Asks about a thing by the text it carries. False if it is not something that can be asked about. */
export function ask(text: string): boolean {
  const asked = askedOf(text);
  if (!asked) return false;
  now = { asked, text };
  tell();
  return true;
}

/** Puts the answer away. */
export function stopAsking(): void {
  if (!now) return;
  now = null;
  tell();
}

export const asking = (): Asking | null => now;

function hear(hearer: () => void): () => void {
  hearers.add(hearer);
  return () => hearers.delete(hearer);
}

/** What is being asked about, for a part of the page to draw. */
export function useAsking(): Asking | null {
  return useSyncExternalStore(hear, asking, asking);
}

/** The text by which a thing on the page says what it is: its own, or that of what it does. */
export function textOf(thing: Element): string | null {
  const said = thing.getAttribute('data-ask');
  if (said) return said;
  const does = thing.getAttribute('data-action');
  return does ? `control:${does}` : null;
}

/** Every thing on the page that can be asked about. */
export const ASKABLE = '[data-ask], [data-action]';
/** Those whose only work, when pressed, is to say what they are. */
export const ASKERS = '[data-asks]';
/** A place where such things stand closer together than a finger is wide. */
export const CROWDED = '[data-asks-crowded]';
