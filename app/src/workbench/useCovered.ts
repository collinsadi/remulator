import { useEffect, type RefObject } from 'react';
import { leaveFree } from '@/stage/asked';
import type { Bar } from '@/stage/framing';

/** How far below what stands along the top of the window the sleeper is kept, in CSS pixels. */
const CLEAR = 8;

/**
 * What stands along the top of the window: the page's name at the left and the row of buttons at
 * the right. Notes that stand among the buttons for a while are not counted: the camera does not
 * move for a note.
 */
function barNow(): Bar | null {
  const boxes = (selector: string): DOMRect[] =>
    [...document.querySelectorAll(selector)].map((part) => part.getBoundingClientRect()).filter((box) => box.width > 1 && box.height > 1);
  const [name, buttons] = [boxes('[data-page-name] > *'), boxes('[data-bar] [data-scene-glass]')];
  if (!name.length && !buttons.length) return null;
  const [wide, tall] = [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
  return {
    bottom: Math.min(1, (Math.max(...name.map((box) => box.bottom), ...buttons.map((box) => box.bottom)) + CLEAR) / tall),
    left: Math.max(0, ...name.map((box) => box.right)) / wide,
    right: Math.min(wide, ...buttons.map((box) => box.left)) / wide
  };
}

/**
 * Tells the stage how much of the window the element leaves uncovered above it, for as long as
 * it is on the page: the sleeper is put in that part, and kept from under what stands along the
 * top of it.
 */
export function useCovered(element: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const covering = element.current;
    if (!covering) return;
    const tell = (): void =>
      leaveFree({ top: 0, bottom: Math.min(1, Math.max(0, covering.getBoundingClientRect().top / window.innerHeight)), bar: barNow() });
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(covering);
    // The row of buttons is longer in one room than in another.
    const bar = document.querySelector('[data-bar]');
    if (bar) watch.observe(bar);
    window.addEventListener('resize', tell);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', tell);
      leaveFree(null);
    };
  }, [element]);
}
