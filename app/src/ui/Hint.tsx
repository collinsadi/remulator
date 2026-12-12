// Words kept out of the way. A question mark stands where they would be, and they are shown
// beside it while the pointer rests on it or the keyboard has brought the focus to it. Pressed, they
// stay until it is pressed again, Escape is pressed, or a press lands anywhere else. A screen reader
// hears them as the question mark's description, without opening anything.
//
// Words under a name stand on one line where they fit there. Where they do not, the line goes and
// a question mark beside the name holds them: on a phone more of them are behind one than on a
// laptop, and a sheet is never a wall of grey.
import { CircleHelp } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react';
import { Icon } from '@/components/Icon';
import { placeBeside } from '@/learn/place';

/** How long the words stay once the pointer has left the question mark, for it to reach them: in milliseconds. */
const LINGER = 250;

interface HintProps {
  /** What the words are about, in a few words: the question mark's name. */
  about: string;
  children: ReactNode;
  /**
   * Only to be seen: for a question mark inside a label, where a button would take the label's
   * words for its name. The row it stands in says the words to a screen reader itself.
   */
  mark?: boolean;
  /** Shown while this holds as well: a row's control that has the keyboard's focus. */
  shown?: boolean;
  /** A name for the words, by which a check finds them: on the question mark, and on the words. */
  name?: string;
}

/** A question mark that holds words, and the words, beside it while they are shown. */
export function Hint({ about, children, mark = false, shown: held = false, name = '' }: HintProps) {
  const id = useId();
  const anchor = useRef<HTMLElement | null>(null);
  const note = useRef<HTMLSpanElement>(null);
  // Pointed at, or focused from the keyboard; kept by a press, by a pointer or by a key, which a move of the focus puts away.
  const [pointed, setPointed] = useState(false);
  const [kept, setKept] = useState<'pointer' | 'key' | null>(null);
  // Escape puts the words away even while the row's control keeps the focus, until the focus comes or goes again.
  const [quiet, setQuiet] = useState(false);
  const [wasHeld, setWasHeld] = useState(held);
  if (held !== wasHeld) {
    setWasHeld(held);
    setQuiet(false);
  }
  const shown = pointed || kept !== null || (held && !quiet);
  const leaving = useRef(0);

  const stay = useCallback(() => {
    window.clearTimeout(leaving.current);
    setPointed(true);
  }, []);
  const leave = useCallback(() => {
    window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => setPointed(false), LINGER);
  }, []);
  const shut = useCallback(() => {
    window.clearTimeout(leaving.current);
    setPointed(false);
    setKept(null);
    setQuiet(true);
  }, []);
  useEffect(() => () => window.clearTimeout(leaving.current), []);

  // Beside the question mark, clear of it and inside the window; and kept there while anything scrolls.
  const place = useCallback(() => {
    const [from, to] = [anchor.current, note.current];
    if (!from || !to || !to.matches(':popover-open')) return;
    const { left, top } = placeBeside(from.getBoundingClientRect(), to.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight
    });
    to.style.left = `${left}px`;
    to.style.top = `${top}px`;
  }, []);

  // The words stand in the page's top layer, over the sheet they belong to and clear of its edges. Put
  // away, they are not drawn: nothing here may give them a display of their own.
  useLayoutEffect(() => {
    const words = note.current;
    if (!words) return;
    const open = words.matches(':popover-open');
    if (shown && !open) words.showPopover();
    if (!shown && open) words.hidePopover();
    place();
  }, [shown, place]);

  useEffect(() => {
    if (!shown) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The words go, and the sheet they stand in stays.
      event.preventDefault();
      event.stopPropagation();
      shut();
    };
    const press = (event: PointerEvent) => {
      const at = event.target instanceof Node ? event.target : null;
      if (at && (anchor.current?.contains(at) || note.current?.contains(at))) return;
      shut();
    };
    window.addEventListener('keydown', keys, true);
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [shown, shut, place]);

  const hover = {
    onPointerEnter: (event: ReactPointerEvent) => {
      if (event.pointerType === 'mouse') stay();
    },
    onPointerLeave: (event: ReactPointerEvent) => {
      if (event.pointerType === 'mouse') leave();
    }
  };
  const look = `-my-3 grid size-11 shrink-0 place-items-center rounded-full hover:text-fg ${shown ? 'text-fg' : 'text-fg-2'}`;
  const words = (
    <span
      ref={note}
      id={id}
      popover="manual"
      role={mark ? undefined : 'tooltip'}
      aria-hidden={mark || undefined}
      data-hint-words={name}
      {...hover}
      // Inside a label, a press on the words is not a press on the row's own control.
      onClick={mark ? (event) => event.preventDefault() : undefined}
      className="m-0 w-max max-w-[min(340px,calc(100vw-24px))] rounded-[18px] border border-line-strong bg-tile-raised px-3.5 py-3 text-left text-small font-normal text-fg-soft shadow-[0_18px_44px_rgb(0_0_0/0.45)] inset-auto"
    >
      {children}
    </span>
  );

  if (mark)
    return (
      <>
        <span
          ref={(element) => {
            anchor.current = element;
          }}
          aria-hidden
          data-hint={name}
          {...hover}
          onClick={(event) => {
            // A press on the mark is not a press on the row's own control.
            event.preventDefault();
            if (kept) shut();
            else setKept('pointer');
          }}
          className={`${look} cursor-help`}
        >
          <Icon as={CircleHelp} size={16} />
        </span>
        {words}
      </>
    );
  return (
    <>
      <button
        ref={(element) => {
          anchor.current = element;
        }}
        type="button"
        aria-label={about}
        aria-describedby={id}
        data-hint={name}
        {...hover}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) stay();
        }}
        onBlur={() => {
          leave();
          if (kept === 'key') shut();
        }}
        onClick={(event) => {
          if (kept) shut();
          // A key presses a button with no count of clicks.
          else setKept(event.detail === 0 ? 'key' : 'pointer');
        }}
        className={look}
      >
        <Icon as={CircleHelp} size={16} />
      </button>
      {words}
    </>
  );
}

/**
 * Whether words fit on one line where they stand, and the ref of the element to measure them by:
 * drawn on one line, they fit if nothing is cut off. Measured as it is put on the page, before it is
 * seen; again whenever its width changes, once the fonts have come, and when the words change.
 */
export function useFits(words: string): [fits: boolean, measured: (element: HTMLElement | null) => (() => void) | undefined] {
  const [fits, setFits] = useState(true);
  const measured = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      const measure = () => setFits(words === '' || element.scrollWidth <= element.clientWidth);
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      let gone = false;
      void document.fonts.ready.then(() => {
        if (!gone) measure();
      });
      return () => {
        gone = true;
        observer.disconnect();
      };
    },
    [words]
  );
  return [fits, measured];
}

/** How a line of words is drawn while it is measured and not shown: no height, on one line, in its own type. */
export const UNSEEN = 'h-0 overflow-hidden whitespace-nowrap';

interface SaidProps {
  /** The words. */
  words: string;
  /** The question mark's name, where they are behind one. */
  about: string;
  /** How the line is drawn where it is shown, on one line. Its type is the one it is measured in. */
  look?: string;
  /** Its type alone. */
  type?: string;
  /** A name for the line, by which a check finds it. */
  name?: string;
  /** Kept in view whatever their length, over as many lines as they take: words a visitor must not miss. */
  stays?: boolean;
}

/**
 * Words under a name: the line where they fit on it, and the question mark that holds them where
 * they do not, to be put beside the name.
 */
export function useSaid({ words, about, look = 'text-label text-fg-2', type = 'text-label', name, stays = false }: SaidProps): {
  hint: ReactNode;
  line: ReactNode;
} {
  const [fits, measured] = useFits(words);
  const marks = name ? { [`data-${name}`]: '' } : {};
  if (stays)
    return {
      hint: null,
      line: (
        <p className={look} {...marks}>
          {words}
        </p>
      )
    };
  return {
    hint: fits ? null : <Hint about={about}>{words}</Hint>,
    line: (
      <p ref={measured} aria-hidden={fits ? undefined : true} className={fits ? `truncate ${look}` : `${UNSEEN} ${type}`} {...marks}>
        {words}
      </p>
    )
  };
}

/** The same, where it cannot be asked for as a hook: in a list, each item gives its question mark and its line to `children`. */
export function Said({ children, ...said }: SaidProps & { children(hint: ReactNode, line: ReactNode): ReactNode }) {
  const { hint, line } = useSaid(said);
  return children(hint, line);
}

interface AsideProps {
  /** The line: short enough to stand on one line, as it is always in view. */
  children: ReactNode;
  /** What more there is to say, behind a question mark at the line's end. Left out, the line stands alone. */
  more?: string;
  /** The question mark's name. */
  about?: string;
  /** How the line is drawn: its room, its type and its colour. */
  look?: string;
  /** A name for the line, by which a check finds it. */
  name?: string;
}

/**
 * A note in a line of its own: the part a visitor must not miss stays in view, and the rest is
 * behind a question mark at its end. The mark is in the line's own flow, so that a line too long
 * for a narrow window keeps it at its end. It takes less room in the line than its round, which
 * reaches past the line's end, and never over a link before it.
 */
export function Aside({ children, more, about = '', look = 'py-1 text-label text-fg-2', name }: AsideProps) {
  const marks = name ? { [`data-${name}`]: '' } : {};
  return (
    <p className={look} {...marks}>
      {children}
      {more && (
        <>
          {' '}
          <span className="-mr-3 inline-block align-middle">
            <Hint about={about}>{more}</Hint>
          </span>
        </>
      )}
    </p>
  );
}
