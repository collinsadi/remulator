// The line that says what the page is waiting for. It stands over the scene, just above whatever
// covers the lower part of the window, or in the middle of the window until the workbench is on
// the page. See `waiting.ts` for who says what.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Icon } from '@/components/Icon';
import { onWaiting, onWaitingPlace, waiting, waitingPlace, type Shown } from './waiting';

export function Waiting() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [place, setPlace] = useState<HTMLElement | null>(null);
  useEffect(() => onWaiting(setShown), []);
  useEffect(() => onWaitingPlace(setPlace), []);
  if (!shown) return null;
  const known = shown.share !== undefined;
  const line = (
    <div
      data-waiting={shown.id}
      className="pointer-events-auto flex min-h-11 max-w-full items-center gap-2.5 rounded-tile bg-night py-0.5 pr-0.5 pl-3.5 text-label text-fg-soft"
    >
      {known ? (
        <span
          role="progressbar"
          aria-label={shown.named ?? shown.what}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(100 * Math.min(1, Math.max(0, shown.share ?? 0)))}
          aria-valuetext={shown.said ?? shown.seen}
          className="flex items-center gap-2.5"
        >
          <span aria-hidden="true">{shown.what}</span>
          {shown.seen && (
            <span aria-hidden="true" className="text-fg tabular-nums">
              {shown.seen}
            </span>
          )}
          <span aria-hidden="true" className="h-1 w-20 shrink-0 overflow-hidden rounded-full bg-track">
            <span className="block h-full rounded-full bg-fg" style={{ width: `${100 * Math.min(1, Math.max(0, shown.share ?? 0))}%` }} />
          </span>
        </span>
      ) : (
        <span {...(shown.quiet ? { 'aria-hidden': true } : { role: 'status' })} className="flex items-center gap-2.5">
          {shown.what}
          {/* How far along it is cannot be known: three dots that come and go say only that it is going on. They stand still where movement is not wanted. */}
          <span aria-hidden="true" className="flex gap-1">
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className="size-1 rounded-full bg-fg-2 motion-safe:animate-pulse"
                style={{ animationDelay: `${dot * 200}ms` }}
              />
            ))}
          </span>
        </span>
      )}
      {shown.stop ? (
        <button
          type="button"
          aria-label={shown.stop.name}
          title={shown.stop.name}
          data-action="stop-waiting"
          onClick={shown.stop.run}
          className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
        >
          <Icon as={X} size={14} />
        </button>
      ) : (
        <span className="w-3" />
      )}
    </div>
  );
  return place ? (
    createPortal(line, place)
  ) : (
    <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-full justify-center px-4 pb-4">{line}</div>
  );
}

/** Where the line goes once the workbench is on the page: the first thing in its lower column, over the scene. */
export function WaitingPlace() {
  return <div ref={waitingPlace} className="flex justify-center empty:hidden" data-waiting-place="" />;
}

interface WaitingForProps {
  /** The name the wait is begun under. */
  id: string;
  what: string;
  quiet?: boolean;
}

/** Says that something is waited for, for as long as this is on the page. */
export function WaitingFor({ id, what, quiet }: WaitingForProps) {
  useEffect(() => {
    waiting(id, { what, quiet });
    return () => waiting(id, null);
  }, [id, what, quiet]);
  return null;
}
