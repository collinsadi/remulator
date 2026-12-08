import { useSyncExternalStore } from 'react';

const watch = (changed: () => void): (() => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};

/** How tall the window is, in CSS pixels, as it is resized. */
export function useWindowHeight(): number {
  return useSyncExternalStore(
    watch,
    () => window.innerHeight,
    () => 900
  );
}
