import { useEffect, type RefObject } from 'react';
import { leaveFree } from '@/stage/asked';

/**
 * Tells the stage that the window is covered from the top of an element down, for as long as the
 * element is there: the sleeper is kept in what is left above it. The top is measured again
 * whenever the element or the window changes its size.
 */
export function useCovered(element: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const covering = element.current;
    if (!covering) return;
    const tell = (): void =>
      leaveFree({ top: 0, bottom: Math.min(1, Math.max(0, covering.getBoundingClientRect().top / window.innerHeight)) });
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(covering);
    window.addEventListener('resize', tell);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', tell);
      leaveFree(null);
    };
  }, [element]);
}
