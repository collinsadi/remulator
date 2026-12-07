// What the page shows while something is on its way, and when something has gone wrong. A wait
// has the shape of what is waited for; a failure says what happened in plain words and offers a
// way on.
import type { ReactNode } from 'react';

interface DeckSkeletonProps {
  /** The height the trace deck will have, as CSS. */
  height: string;
  /** How many traces to stand in for. */
  rows?: number;
  /** What is on its way, for anyone who cannot see the shapes. */
  label: string;
}

/** A page of traces that is on its way: its rows, with nothing on them yet. */
export function DeckSkeleton({ height, rows = 5, label }: DeckSkeletonProps) {
  return (
    <div
      role="status"
      className="flex flex-col overflow-hidden rounded-[22px] border border-line bg-night"
      style={{ height }}
      data-skeleton=""
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden className="flex h-[58px] shrink-0 items-end gap-3 border-b border-line-subtle px-3 pb-3">
        <span className="h-3 w-24 rounded-full bg-track motion-safe:animate-pulse" />
        <span className="h-3 w-56 max-w-[40%] rounded-full bg-track motion-safe:animate-pulse" />
      </div>
      <div aria-hidden className="flex min-h-0 flex-1 flex-col justify-around px-3 py-2">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="flex items-center gap-4">
            <span className="h-3 w-14 shrink-0 rounded-full bg-track motion-safe:animate-pulse" />
            <span className="h-px flex-1 bg-line" />
          </div>
        ))}
      </div>
    </div>
  );
}

interface ErrorBoxProps {
  /** What happened, in a few plain words. */
  title: string;
  /** What it means, and what can be done. */
  children: ReactNode;
  /** What the program itself said, for whoever is asked to help. */
  detail?: string | undefined;
  /** The way on. */
  action?: { label: string; run(): void } | undefined;
  height?: string | undefined;
}

/** Something went wrong: what, in plain words, and a way on. */
export function ErrorBox({ title, children, detail, action, height }: ErrorBoxProps) {
  return (
    <div
      role="alert"
      className="grid place-items-center rounded-[22px] border border-line bg-night px-6 py-5 text-center"
      style={height ? { height } : undefined}
      data-error=""
    >
      <div className="max-w-[460px]">
        <p className="text-body font-medium text-fg">{title}</p>
        <p className="mt-1 text-small text-fg-2">{children}</p>
        {action && (
          <button
            type="button"
            onClick={action.run}
            className="mt-3 h-11 rounded-full bg-accent px-5 text-small font-medium text-on-accent"
          >
            {action.label}
          </button>
        )}
        {detail && <p className="mt-3 text-caption text-fg-2">What the engine said: {detail}</p>}
      </div>
    </div>
  );
}
