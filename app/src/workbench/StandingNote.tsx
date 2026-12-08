// A note that stands over the scene for as long as a view is on show, and says what the view is
// and what it is not. It can be closed, and stays closed from one visit to the next; a small
// button stands in its place, and brings it back.
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Info, X } from 'lucide-react';
import { Icon } from '@/components/Icon';
import { keepNoteClosed, noteClosed } from '@/lib/visited';

interface StandingNoteProps extends HTMLAttributes<HTMLElement> {
  /** The note's name, by which it is remembered closed. */
  note: string;
  /** What the button that brings it back says. */
  about?: string;
  children: ReactNode;
}

export function StandingNote({ note, about = 'About this view', children, className = '', ...rest }: StandingNoteProps) {
  const [closed, setClosed] = useState(() => noteClosed(note));
  const [close, open] = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)];
  // After a press the focus goes to the button that undoes it: whoever closed the note with a key can bring it back with one.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    (closed ? open : close).current?.focus();
  }, [closed, close, open]);
  const set = (next: boolean): void => {
    pressed.current = true;
    keepNoteClosed(note, next);
    setClosed(next);
  };
  return closed ? (
    <button
      ref={open}
      type="button"
      data-note-about={note}
      onClick={() => set(false)}
      className={`flex h-11 shrink-0 items-center gap-2 rounded-full bg-night px-3.5 text-label text-fg-soft hover:text-fg ${className}`}
    >
      <Icon as={Info} size={14} />
      {about}
    </button>
  ) : (
    <p
      role="note"
      data-note={note}
      className={`flex max-w-[430px] items-start gap-1 rounded-tile bg-night py-0.5 pr-0.5 pl-3.5 text-label text-fg-soft ${className}`}
      {...rest}
    >
      <span className="py-2">{children}</span>
      <button
        ref={close}
        type="button"
        aria-label="Close this note"
        title="Close this note"
        onClick={() => set(true)}
        className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
      >
        <Icon as={X} size={14} />
      </button>
    </p>
  );
}
