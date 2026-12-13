import type { Lens, SignalBlock, TimeRange } from '@remulator/engine';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { EngineClient } from '@/engine/client';
import { coloursOf } from './colours';
import { drawTraces } from './draw';
import { layoutTraces, type TraceChannel } from './layout';

/** Where a page's signals come from when it is not a person's night: a rat's implant, say. */
export interface TraceSource {
  /** The device, as a channel's question names it. */
  device: string;
  signals(range: TimeRange): Promise<SignalBlock>;
  /**
   * What a channel's label and a mark say they are when pressed, as the texts the page's questions are asked by. Left
   * out, they are not pressed: the labels are drawn, and the marks are listed for a screen reader.
   */
  asks?: { channel(label: string): string; mark(mark: TraceMark): string };
}

/** A person's night is asked of the engine through a lens; anything else, of a source of its own. */
type From = { client: EngineClient; lens: Lens; source?: undefined } | { source: TraceSource; client?: undefined; lens?: undefined };

type TraceDeckProps = From & {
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
  /** How many times taller than usual the EEG is drawn: the channels on a person's head, or from a rat's skull. */
  gain?: number;
  /** True to draw the head's channels with positive up. On a sleep record negative is up. */
  positiveUp?: boolean;
  /** How a second of the night is written as a time of day. With it, the time runs along the bottom of the page. */
  clock?: (second: number) => string;
  /**
   * While a night is scored by hand: the events marked on the page, each with its name, and what a
   * drag across the traces asks to mark, in seconds of the night.
   */
  marking?: { marks: readonly { name: string; start: number; end: number }[]; onDrag(start: number, end: number): void } | undefined;
};

/** The shortest drag that asks for a mark, in seconds: a press that hardly moves is no drag. */
const SHORTEST_DRAG = 0.3;

/** Something that happened, by the engine's own account. */
/** The kinds of thing that are marked over the traces: what the cortex made, what the breath did, what the body did, and a sound. */
export const MARKED = [
  'spindle',
  'k-complex',
  'arousal',
  'cue',
  'apnea',
  'hypopnea',
  'limb-movement',
  'teeth-grinding',
  'sleep-talking',
  'partial-arousal'
] as const;
/** What is marked on a rat's traces besides its spindles: a twitch of the neck, and a tug on the cable. */
export const RAT_MARKED = ['twitch', 'tug'] as const;

export interface TraceMark {
  id: number;
  kind: (typeof MARKED)[number] | (typeof RAT_MARKED)[number];
  start: number;
  duration: number;
}

const MARK_WORDS: Readonly<Record<TraceMark['kind'], string>> = {
  spindle: 'Spindle',
  'k-complex': 'K-complex',
  arousal: 'Arousal',
  cue: 'Sound',
  apnea: 'Apnea',
  hypopnea: 'Hypopnea',
  'limb-movement': 'Leg movement',
  'teeth-grinding': 'Teeth grinding',
  'sleep-talking': 'Sleep talking',
  'partial-arousal': 'Rousing out of deep sleep',
  twitch: 'Twitch',
  tug: 'Tug on the cable'
};
// A cue has the cue colour and a shape of its own; the rest are told apart by their row and their word. The breath has
// a row under the cortex's three, and what the body does a row under that.
const BREATH = 'top-[18px] h-[5px] rounded-full bg-fg-soft';
const BODY = 'top-[24px] h-[5px] rounded-full bg-fg-2';
const MARK_LOOK: Readonly<Record<TraceMark['kind'], string>> = {
  spindle: 'top-0 h-[5px] rounded-full bg-fg-2',
  'k-complex': 'top-[6px] h-[5px] rounded-full bg-fg',
  arousal: 'top-[12px] h-[5px] rounded-full bg-amber',
  cue: 'top-0 h-[17px] w-[3px] rounded-none bg-cue',
  apnea: BREATH,
  hypopnea: BREATH,
  'limb-movement': BODY,
  'teeth-grinding': BODY,
  'sleep-talking': BODY,
  'partial-arousal': BODY,
  twitch: BODY,
  tug: 'top-[6px] h-[5px] rounded-full bg-amber'
};

/** The room a finger needs to press a thing, in pixels. */
const FINGER = 44;

/**
 * A row of things that are one stop for the Tab key: the arrows go from one to the next, and the
 * one that was reached is the stop from then on.
 */
function stepped(event: KeyboardEvent<HTMLElement>, back: string, on: string): void {
  if (event.key !== back && event.key !== on) return;
  const all = [...event.currentTarget.querySelectorAll('button')];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  const next = all[at + (event.key === on ? 1 : -1)];
  if (at < 0) return;
  // At either end the arrow does nothing: it is not let through to turn the page.
  event.preventDefault();
  event.stopPropagation();
  if (!next) return;
  for (const one of all) one.tabIndex = one === next ? 0 : -1;
  next.focus();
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
  source,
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
  clock,
  marking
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
  // the page has moved on is dropped. One page is asked for at a time: pages turned past while an
  // answer is on its way are never asked for, so that turning many at once leaves the engine one
  // page behind, not many.
  // Every row of the page: the device's own channels, then the reference's.
  const rows = useMemo(() => (reference ? [...channels, ...reference.channels] : channels), [channels, reference]);
  const asking = useRef<Promise<void>>(Promise.resolve());
  // Where the page's own channels come from: the source given, or the night through the lens.
  const own = useMemo<TraceSource>(
    () =>
      source ?? {
        device: lens!.device,
        signals: (range) => client!.signals(lens!, range),
        asks: { channel: (label) => `channel:${lens!.device}:${label}`, mark: (mark) => `event:${mark.kind}:${mark.id}` }
      },
    [source, client, lens]
  );
  const asks = own.asks;

  useEffect(() => {
    let stale = false;
    const range = { from, to: from + seconds };
    const ask = (): Promise<void> =>
      Promise.all([own.signals(range), reference && client ? client.signals(reference.lens, range) : null]).then(
        ([own, other]) => {
          if (stale) return;
          setPage({ from, seconds, data: [...inOrder(own, channels), ...(other && reference ? inOrder(other, reference.channels) : [])] });
        },
        () => {
          if (!stale) setPage({ from, seconds, data: rows.map(() => null) });
        }
      );
    asking.current = asking.current.then(() => (stale ? undefined : ask()));
    return () => {
      stale = true;
    };
  }, [own, client, channels, reference, rows, from, seconds, night]);

  const layout = useMemo(() => {
    const gains = Object.fromEntries(rows.filter((row) => row.kind === 'head' || row.kind === 'skull').map((row) => [row.label, gain]));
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
  // A drag across the traces, in seconds of the night, while it is under way.
  const [dragged, setDragged] = useState<{ start: number; end: number } | null>(null);
  const secondAt = (clientX: number): number => {
    const box = frame.current!.getBoundingClientRect();
    return Math.min(from + seconds, Math.max(from, from + (clientX - box.left - layout.left) / layout.perSecond));
  };
  /** Where a stretch of the page lies across it, in pixels: from the edge of the traces. */
  const across = (start: number, end: number) => {
    const left = Math.max(0, (start - from) * layout.perSecond);
    return { left: layout.left + left, width: Math.max(2, Math.min(seconds, end - from) * layout.perSecond - left) };
  };

  return (
    <div ref={frame} className="relative h-full w-full overflow-hidden bg-night" data-trace-deck="" data-ready={page ? '' : undefined}>
      <canvas ref={canvas} role="img" aria-label={summary} className="block h-full w-full" data-glass-skip="" />
      {/* Each row's label says what the channel is when it is pressed: where its two places are, and what that part of the head shows.
          So does the line that says which way is up. Each has a finger's room, and where rows are close a press is taken for the nearest. */}
      {asks && (
        <div
          role="group"
          aria-label="The channels on this page"
          className="absolute top-0 left-0"
          style={{ width: layout.left }}
          data-trace-labels=""
          data-asks-crowded=""
          onKeyDown={(event) => stepped(event, 'ArrowUp', 'ArrowDown')}
        >
          {layout.rows.map((row, index) => {
            const tall = Math.max(row.height, FINGER);
            return (
              <button
                key={`${row.channel.reference ? 'beside' : 'own'} ${row.channel.label}`}
                type="button"
                data-ask={
                  row.channel.reference && reference
                    ? `channel:${reference.lens.device}:${row.channel.label}`
                    : asks.channel(row.channel.label)
                }
                data-asks=""
                tabIndex={index === 0 ? 0 : -1}
                aria-label={`${row.channel.label}: say what this channel is`}
                className="absolute left-0 w-full rounded-md"
                style={{ top: Math.max(0, Math.min(row.centre - tall / 2, size.height - tall)), height: tall }}
              />
            );
          })}
          {/* The line is drawn where there are channels on the head, and only there. */}
          {layout.rows.some((row) => row.channel.kind === 'head') && (
            <button
              type="button"
              data-ask="control:polarity"
              data-asks=""
              tabIndex={-1}
              aria-label={`${positiveUp ? 'Positive' : 'Negative'} up: say why`}
              className="absolute left-0 w-full rounded-md"
              style={{ top: Math.max(0, size.height - FINGER), height: FINGER }}
            />
          )}
        </div>
      )}
      {marking && (
        // A drag across the traces asks to mark what it went over. The bar's own button does the same from the keyboard.
        <div
          aria-hidden
          className="absolute top-0 right-0 bottom-0 cursor-crosshair touch-none"
          style={{ left: layout.left }}
          data-mark-layer=""
          data-from={from}
          data-per-second={layout.perSecond}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            const at = secondAt(event.clientX);
            setDragged({ start: at, end: at });
          }}
          onPointerMove={(event) => {
            if (dragged) setDragged({ start: dragged.start, end: secondAt(event.clientX) });
          }}
          onPointerUp={(event) => {
            if (!dragged) return;
            const end = secondAt(event.clientX);
            setDragged(null);
            const [start, stop] = dragged.start <= end ? [dragged.start, end] : [end, dragged.start];
            if (stop - start >= SHORTEST_DRAG) marking.onDrag(Math.round(start * 10) / 10, Math.round(stop * 10) / 10);
          }}
          onPointerCancel={() => setDragged(null)}
        />
      )}
      {marking?.marks.map((mark) => (
        <div
          key={`${mark.name} ${mark.start} ${mark.end}`}
          aria-hidden
          className="pointer-events-none absolute top-0 bottom-0 border-x border-fg-2 bg-track"
          style={across(mark.start, mark.end)}
          data-marked-span={mark.name}
        >
          <span className="absolute top-1 left-1 rounded-md bg-tab-active px-1.5 text-label whitespace-nowrap text-fg">{mark.name}</span>
        </div>
      ))}
      {dragged && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 bottom-0 border-x border-fg bg-track-raised"
          style={across(Math.min(dragged.start, dragged.end), Math.max(dragged.start, dragged.end))}
        />
      )}
      {marks && marks.length > 0 && (
        <ul
          aria-label="What happened on this page"
          className="absolute top-1 right-0 h-[30px]"
          style={{ left: layout.left }}
          data-trace-marks=""
          data-asks-crowded=""
          onKeyDown={(event) => stepped(event, 'ArrowLeft', 'ArrowRight')}
        >
          {marks.map((mark, index) => (
            <li
              key={mark.id}
              title={MARK_WORDS[mark.kind]}
              className={`absolute ${MARK_LOOK[mark.kind]}`}
              style={{
                left: Math.max(0, (mark.start - from) * layout.perSecond),
                width: mark.kind === 'cue' ? undefined : Math.max(3, mark.duration * layout.perSecond)
              }}
              data-asks-at=""
            >
              {/* A mark says what it is when it is pressed: what kind of thing, and this one in its own numbers.
                  It is a few pixels tall, and has a finger's room about it. Where nothing answers, it is only listed. */}
              {asks ? (
                <button
                  type="button"
                  data-ask={asks.mark(mark)}
                  data-asks=""
                  tabIndex={index === 0 ? 0 : -1}
                  aria-label={`${MARK_WORDS[mark.kind]} at ${(mark.start - from).toFixed(1)} seconds: say what it is`}
                  className="absolute top-1/2 left-1/2 size-11 min-w-full -translate-x-1/2 -translate-y-1/2 rounded-md"
                />
              ) : (
                <span className="sr-only">{`${MARK_WORDS[mark.kind]} at ${(mark.start - from).toFixed(1)} seconds`}</span>
              )}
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
