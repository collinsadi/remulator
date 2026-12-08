import { useSyncExternalStore } from 'react';

/** A window as narrow as a phone: where the layout is the viewer's. The same width the styles call narrow. */
const NARROW = '(width < 40rem)';

const watch = (changed: () => void): (() => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** True while the window is as narrow as a phone. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    watch,
    () => matchMedia(NARROW).matches,
    () => false
  );
}
