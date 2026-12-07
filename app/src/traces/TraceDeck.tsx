import type { Lens, SignalBlock } from '@remulator/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EngineClient } from '@/engine/client';
import { drawTraces, type TraceColours } from './draw';
import { layoutTraces, type TraceChannel } from './layout';

interface TraceDeckProps {
  client: EngineClient;
  lens: Lens;
  /** The channels to show, in order. */
  channels: readonly TraceChannel[];
  /** Another device's channels of the same stretch, shown under the first for comparison. */
  reference?: { lens: Lens; channels: readonly TraceChannel[] } | null;
  /** Seconds from lights-out at the left edge of the page, and the length of the page. */
  from: number;
  seconds: number;
  /** The moment being played, shown as a line on the page. */
  time: number;
  /** What the page shows, in words, for anyone who cannot see it. */
  summary: string;
  /** The night the page is of. When it changes (a what-if), the page is asked for again. */
  night: object;
  /** What happened on the page, to mark above the traces. Left out, nothing is marked. */
  marks?: readonly TraceMark[];
  /** True when the page is being lived, not looked back on: what lies after the moment being played is not shown. */
  live?: boolean;
  /** How many times taller than usual the channels on the head are drawn. */
  gain?: number;
  /** True to draw the head's channels with positive up. On a sleep record negative is up. */
  positiveUp?: boolean;
  /** How a second of the night is written as a time of day. With it, the time runs along the bottom of the page. */
  clock?: (second: number) => string;
}

/** Something that happened, by the engine's own account. */
export interface TraceMark {
  id: number;
  kind: 'spindle' | 'k-complex' | 'arousal' | 'cue';
  start: number;
  duration: number;
}

const MARK_WORDS: Readonly<Record<TraceMark['kind'], string>> = {
  spindle: 'Spindle',
  'k-complex': 'K-complex',
  arousal: 'Arousal',
  cue: 'Sound'
};
// A cue has the cue colour and a shape of its own; the rest are told apart by their row and their word.
const MARK_LOOK: Readonly<Record<TraceMark['kind'], string>> = {
  spindle: 'top-0 h-[5px] rounded-full bg-fg-2',
  'k-complex': 'top-[6px] h-[5px] rounded-full bg-fg',
  arousal: 'top-[12px] h-[5px] rounded-full bg-amber',
  cue: 'top-0 h-[17px] w-[3px] rounded-none bg-cue'
};

/** The colours of the plot, read from the theme. */
function coloursOf(element: Element): TraceColours {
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

/** The samples of each channel over a page, in the order of `channels`. */
function inOrder(block: SignalBlock, channels: readonly TraceChannel[]): (Float32Array | null)[] {
  const found = new Map<string, Float32Array>();
  for (const stream of block.streams) stream.channels.forEach((label, index) => found.set(label, stream.data[index]!));
  return channels.map((channel) => found.get(channel.label) ?? null);
}

/** A page of traces on an opaque ground, drawn on a canvas of its own. */
export function TraceDeck({
  client,
  lens,
  channels,
  reference = null,
  from,
  seconds,
  time,
  summary,
  night,
  marks,
  live = false,
  gain = 1,
  positiveUp = false,
  clock
}: TraceDeckProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState<{ from: number; seconds: number; data: (Float32Array | null)[] } | null>(null);

  // The canvas follows the size of its frame.
  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    setSize({ width: element.clientWidth, height: element.clientHeight });
    return () => observer.disconnect();
  }, []);

  // The page's signals, asked of the engine whenever the page changes. An answer that comes after
  // the page has moved on is dropped.
  // Every row of the page: the device's own channels, then the reference's.
  const rows = useMemo(() => (reference ? [...channels, ...reference.channels] : channels), [channels, reference]);

  useEffect(() => {
    let stale = false;
    const range = { from, to: from + seconds };
    Promise.all([client.signals(lens, range), reference ? client.signals(reference.lens, range) : null]).then(
      ([own, other]) => {
        if (stale) return;
        setPage({ from, seconds, data: [...inOrder(own, channels), ...(other && reference ? inOrder(other, reference.channels) : [])] });
      },
      () => {
        if (!stale) setPage({ from, seconds, data: rows.map(() => null) });
      }
    );
    return () => {
      stale = true;
    };
  }, [client, lens, channels, reference, rows, from, seconds, night]);

  const layout = useMemo(() => {
    const gains = Object.fromEntries(rows.filter((row) => row.kind === 'head').map((row) => [row.label, gain]));
    return layoutTraces(rows, size.width, size.height, seconds, gains, positiveUp);
  }, [rows, size, seconds, gain, positiveUp]);

  useEffect(() => {
    const element = canvas.current!;
    if (size.width === 0 || size.height === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(size.width * ratio);
    element.height = Math.round(size.height * ratio);
    const context = element.getContext('2d', { alpha: false })!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    // While the next page is on its way the last one stays, so the view never blinks.
    // A page still on its way has another number of rows when the channels have just changed.
    const data = page && page.data.length === rows.length ? page.data : rows.map(() => null);
    drawTraces(context, layout, { seconds, data, from, ...(clock ? { clock } : {}) }, coloursOf(element), ratio);
  }, [layout, page, size, seconds, rows, from, clock]);

  const playhead = time >= from && time <= from + seconds ? layout.left + (time - from) * layout.perSecond : null;

  return (
    <div ref={frame} className="relative h-full w-full overflow-hidden bg-night" data-trace-deck="" data-ready={page ? '' : undefined}>
      <canvas ref={canvas} role="img" aria-label={summary} className="block h-full w-full" data-glass-skip="" />
      {marks && marks.length > 0 && (
        <ul
          aria-label="What happened on this page"
          className="absolute top-1 right-0 h-[18px]"
          style={{ left: layout.left }}
          data-trace-marks=""
        >
          {marks.map((mark) => (
            <li
              key={mark.id}
              title={MARK_WORDS[mark.kind]}
              className={`absolute ${MARK_LOOK[mark.kind]}`}
              style={{
                left: Math.max(0, (mark.start - from) * layout.perSecond),
                width: mark.kind === 'cue' ? undefined : Math.max(3, mark.duration * layout.perSecond)
              }}
            >
              <span className="sr-only">
                {MARK_WORDS[mark.kind]} at {(mark.start - from).toFixed(1)} seconds
              </span>
            </li>
          ))}
        </ul>
      )}
      {live && playhead !== null && (
        <div aria-hidden className="pointer-events-none absolute top-0 right-0 bottom-0 bg-night" style={{ left: playhead + 1 }} />
      )}
      {playhead !== null && (
        <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 w-px bg-accent" style={{ left: playhead }} />
      )}
    </div>
  );
}
