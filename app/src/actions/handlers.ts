// What does each action, at this moment. The parts of the page that can do something say so
// here while they are on the page; the palette and the keyboard ask here. An action nobody has
// offered cannot be done now: there is no night yet, or no REM period ahead.

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ActionId } from './actions';

type Handler = () => void;

const handlers = new Map<ActionId, Handler>();
const listeners = new Set<() => void>();
let offered: readonly ActionId[] = [];

function changed(): void {
  offered = [...handlers.keys()].sort();
  for (const listener of listeners) listener();
}

/** Offers some actions. What it returns takes them away again. */
export function offer(some: Partial<Record<ActionId, Handler>>): () => void {
  const ids = Object.keys(some) as ActionId[];
  for (const id of ids) handlers.set(id, some[id]!);
  changed();
  return () => {
    for (const id of ids) if (handlers.get(id) === some[id]) handlers.delete(id);
    changed();
  };
}

/** Does an action, if it can be done now. Says whether it was. */
export function act(id: ActionId): boolean {
  const handler = handlers.get(id);
  if (!handler) return false;
  handler();
  return true;
}

/** Whether an action can be done now. */
export function offers(id: ActionId): boolean {
  return handlers.has(id);
}

/** The actions that can be done now. */
export function useOffered(): readonly ActionId[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offered
  );
}

/**
 * Offers actions for as long as the component is on the page. An action given as undefined is
 * not offered. The functions may change from one render to the next: the newest is the one called.
 */
export function useActions(some: Partial<Record<ActionId, Handler | undefined>>): void {
  const latest = useRef(some);
  useEffect(() => {
    latest.current = some;
  });
  const ids = (Object.keys(some) as ActionId[]).filter((id) => some[id] !== undefined).sort();
  const key = ids.join(' ');
  useEffect(() => {
    const steady: Partial<Record<ActionId, Handler>> = {};
    for (const id of key.split(' ').filter(Boolean) as ActionId[]) steady[id] = () => latest.current[id]?.();
    return offer(steady);
  }, [key]);
}
