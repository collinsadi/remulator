// The list behind the transport's plus: what can be made to happen in the night, at the moment
// the playhead is at. A small sheet of frost over the bar, each line a thing and what it is. It is
// a menu: the arrows move through it, Escape or a press elsewhere closes it, and the focus goes
// back to the plus.
import { useEffect, useId, useRef } from 'react';
import type { Happening } from './happenings';

interface HappenProps {
  /** The time of day at the playhead: what is chosen happens then. */
  clock: string;
  items: readonly Happening[];
  onChoose(item: Happening): void;
  onClose(): void;
}

export function Happen({ clock, items, onChoose, onClose }: HappenProps) {
  const panel = useRef<HTMLDivElement>(null);
  const title = useId();
  const rows = (): HTMLButtonElement[] => [...(panel.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
  // It opens with the focus on its first line.
  useEffect(() => {
    rows()[0]?.focus();
  }, []);
  // A press anywhere else closes it.
  useEffect(() => {
    const away = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!panel.current?.contains(target) && !target?.closest('[data-opens="happen"]')) onClose();
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [onClose]);
  return (
    <div
      ref={panel}
      role="menu"
      aria-labelledby={title}
      data-happen=""
      data-sheet=""
      data-glass-skip=""
      className="absolute right-0 bottom-full z-20 mb-2 w-[min(520px,calc(100vw-24px))] rounded-sheet border border-line bg-frost p-2 text-fg shadow-[0_24px_60px_rgb(0_0_0/0.5)] backdrop-blur-frost"
      onKeyDown={(event) => {
        const all = rows();
        const at = all.indexOf(document.activeElement as HTMLButtonElement);
        const to =
          event.key === 'ArrowDown' || event.key === 'ArrowRight'
            ? (at + 1) % all.length
            : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
              ? (at - 1 + all.length) % all.length
              : event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? all.length - 1
                  : -1;
        if (to >= 0) {
          all[to]?.focus();
          event.preventDefault();
        } else if (event.key === 'Escape' || event.key === 'Tab') {
          // Tab leaves a menu as Escape does: there is nothing in it to go on to.
          onClose();
          event.preventDefault();
        }
      }}
    >
      <p id={title} className="px-3 pt-2 pb-1 text-label text-fg-2">
        Make something happen at <span className="font-medium text-fg tabular-nums">{clock}</span>. The night from there on is made again;
        nothing before it changes.
      </p>
      <div className="grid grid-cols-2 gap-1">
        {items.map((item) => (
          <button
            key={item.kind}
            type="button"
            role="menuitem"
            data-happening={item.kind}
            onClick={() => onChoose(item)}
            className="flex min-h-14 flex-col justify-center rounded-tile px-3 py-2 text-left hover:bg-track focus-visible:bg-track"
          >
            <span className="text-body font-medium text-fg">{item.name}</span>
            <span className="text-label text-fg-2">{item.does}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
