// Whether the scene is moving right now. Glass that sits over the scene repaints its backdrop
// only while this is true, so a still scene costs nothing.
import { useSyncExternalStore } from 'react';

const REST_AFTER_MS = 250;
const listeners = new Set<() => void>();
let moving = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function set(next: boolean) {
  if (moving === next) return;
  moving = next;
  for (const listener of listeners) listener();
}

/** Called by the stage after each frame. */
export function sceneDrew(): void {
  set(true);
  clearTimeout(timer);
  timer = setTimeout(() => set(false), REST_AFTER_MS);
}

export function useSceneMoving(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => moving
  );
}
