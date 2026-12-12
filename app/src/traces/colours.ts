// The colours a page of traces is drawn in, read from the theme where it is drawn.
import type { TraceColours } from './draw';

/** The colours of the plot, read from the theme. */
export function coloursOf(element: Element): TraceColours {
  const style = getComputedStyle(element);
  const token = (name: string): string => style.getPropertyValue(name).trim();
  return {
    ground: token('--color-night'),
    trace: token('--color-trace'),
    reference: token('--color-trace-ref'),
    // Amber is kept for wake. A contact that is no longer good is told by the shape of its mark, drawn as bright as a trace.
    warn: token('--color-trace'),
    grid: token('--color-grid'),
    gridStrong: token('--color-grid-strong'),
    label: token('--color-fg-2')
  };
}
