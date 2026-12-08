// Whether the glass over the scene is to look at it right now. Glass repaints its backdrop only
// while this is true, so a still scene costs nothing.
//
// A scene that moves quickly (the camera goes somewhere, the light changes, the sleeper turns
// over) is looked at on every frame. One that only breathes is looked at once a second:
// through frosted glass a chest that rises a hair's breadth a frame is not seen to move from
// one frame to the next, and every look is a picture of the scene for each piece of glass over
// it. A night that plays is such a scene for hours on end.
import { useSyncExternalStore } from 'react';

/** How long after the last quick frame the glass goes on looking. */
const REST_AFTER_MS = 250;
/** How often the glass looks at a scene that moves gently, and for how long at a time: long enough for one fresh picture. */
export const LOOKS = { every: 1000, for: 34 };
const listeners = new Set<() => void>();
let moving = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let looked = -Infinity;

function set(next: boolean) {
  if (moving === next) return;
  moving = next;
  for (const listener of listeners) listener();
}

function look(ms: number) {
  set(true);
  clearTimeout(timer);
  timer = setTimeout(() => set(false), ms);
}

/**
 * Called by the stage after each frame. `quick` says that what moved in the frame is seen to
 * move from one frame to the next; a frame in which the sleeper only breathed is not. It gives
 * back whether the glass looks at this frame: whoever keeps a picture of the scene for the glass
 * keeps this one.
 */
export function sceneDrew(quick = true, now = performance.now()): boolean {
  if (quick) {
    look(REST_AFTER_MS);
    return true;
  }
  // A look that is under way, or the last of something quick, takes this frame in.
  if (moving) return true;
  if (now - looked < LOOKS.every) return false;
  looked = now;
  look(LOOKS.for);
  return true;
}

/** Whether the glass is looking at the scene at this moment. */
export const sceneMoving = (): boolean => moving;

export function useSceneMoving(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => moving
  );
}
