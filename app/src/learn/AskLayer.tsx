// Asking about a thing where it stands. A mark, a channel's label, a stage's name or a number
// says what it is when it is pressed. A control does its own work when it is pressed, and says
// what it is for when it is pressed and held, when the question mark is typed while it has the
// focus, or when it is pressed while the question mark is held down.
//
// The answer stands beside the thing: what it is, in fixed words, and what is true of this one at
// this moment, in the engine's own numbers. It is put away by Escape, by its own button, or by
// a press anywhere else, and the focus goes back to the thing.
import { X } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { hasAsked, markAsked } from '@/lib/visited';
import { useFirst } from '@/session/levels';
import { answerTo, askText, type Asked, type AskedAt } from './askable';
import { ASKABLE, ASKERS, CROWDED, ask, asking, stopAsking, textOf, useAsking } from './asking';
import { placeBeside } from './place';

interface AskLayerProps {
  /** What is known of the thing at this moment of the night: the event itself, an electrode's contact. */
  at(asked: Asked): AskedAt;
  /** Goes to another of the same kind in the night, and says which. Nothing, where there is no other. */
  another?(asked: Asked): Asked | null;
}

/** How long a press is held before it asks, in milliseconds; and how far a finger may move in that time, in pixels. */
const HELD = { after: 550, within: 8 };

/** The thing on the page that carries a text, if it is there. */
function thingOf(text: string): Element | null {
  const said = document.querySelector(`[data-ask="${CSS.escape(text)}"]`);
  if (said) return said;
  return text.startsWith('control:') ? document.querySelector(`[data-action="${CSS.escape(text.slice(8))}"]:not([data-palette] *)`) : null;
}

/**
 * The thing nearest a press, among things that lie over one another. Each is as far away as what
 * is seen of it (the part it marks with `data-asks-at`, or itself); of two that the press is
 * inside, the one whose middle is nearer.
 */
function nearestIn(among: Element, x: number, y: number): Element | null {
  let [best, least] = [null as Element | null, [Infinity, Infinity] as [number, number]];
  for (const asker of among.querySelectorAll(ASKERS)) {
    const box = (asker.closest('[data-asks-at]') ?? asker).getBoundingClientRect();
    const away = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
    const middle = Math.hypot(box.left + box.width / 2 - x, box.top + box.height / 2 - y);
    if (away < least[0] || (away === least[0] && middle < least[1])) [best, least] = [asker, [away, middle]];
  }
  return best;
}

/** True for a place where what is typed is text: a question mark there is a question mark. */
const typedInto = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('input, textarea, select, [contenteditable]') !== null;
/** True inside a sheet or the search: they are their own surfaces, and the answer does not reach into them. */
const inDialog = (target: Element): boolean => target.closest('[role="dialog"]:not([data-answer-to])') !== null;

export function AskLayer({ at, another }: AskLayerProps) {
  const current = useAsking();
  const hints = useFirst('hints');
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [title, what] = [useId(), useId()];
  // The thing the answer stands beside, and what is seen of it, which is marked while the answer is open.
  const from = useRef<Element | null>(null);
  const marked = useRef<Element | null>(null);
  // Where "What is this?" is shown, to a beginner who has not yet asked about anything.
  const [hint, setHint] = useState<{ left: number; top: number } | null>(null);

  const open = useCallback((thing: Element): boolean => {
    const text = textOf(thing);
    if (!text || !ask(text)) return false;
    from.current = thing;
    markAsked();
    setHint(null);
    return true;
  }, []);
  const close = useCallback((): void => {
    const thing = from.current;
    stopAsking();
    if (thing instanceof HTMLElement && thing.isConnected) thing.focus({ preventScroll: true });
  }, []);

  // The page is listened to as a whole: nothing that can be asked about has to know that it can.
  useEffect(() => {
    let held = false;
    let pressed: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
    let swallow = false;
    const letGo = (): void => {
      if (pressed) clearTimeout(pressed.timer);
      pressed = null;
    };
    const onClick = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      // The press that was held has already asked: it does nothing more.
      if (swallow) {
        swallow = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (inDialog(target)) return;
      // Things that stand closer together than a finger is wide each take a finger's room, and so lie over one
      // another: a press among them is taken for the nearest. (A key has no place: it asks about what has the focus.)
      const among = event.detail > 0 ? target.closest(CROWDED) : null;
      const asker = (among && nearestIn(among, event.clientX, event.clientY)) ?? target.closest(ASKERS);
      if (asker) {
        // A second press on the thing whose answer is open puts the answer away.
        if (asking()?.text === textOf(asker)) close();
        else open(asker);
        return;
      }
      const thing = held ? target.closest(ASKABLE) : null;
      if (thing && open(thing)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey || typedInto(event.target)) return;
      held = true;
      const thing = document.activeElement?.closest(ASKABLE);
      if (thing && !inDialog(thing) && open(thing)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key === '?' || event.key === '/' || event.key === 'Shift') held = false;
    };
    const onPointerDown = (event: PointerEvent): void => {
      letGo();
      swallow = false;
      const target = event.target instanceof Element ? event.target : null;
      const thing = target?.closest(ASKABLE);
      // A thing that says what it is at a press needs no holding; a slider that is held is being moved.
      if (!thing || thing.matches(ASKERS) || inDialog(thing) || thing.matches('[role="slider"], input')) return;
      pressed = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          pressed = null;
          swallow = open(thing);
        }, HELD.after)
      };
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > HELD.within) letGo();
    };
    const onBlur = (): void => {
      held = false;
      letGo();
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', letGo, true);
    document.addEventListener('pointercancel', letGo, true);
    window.addEventListener('blur', onBlur);
    return () => {
      letGo();
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', letGo, true);
      document.removeEventListener('pointercancel', letGo, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [open, close]);

  // A beginner who has not yet asked about anything is shown that they can, where the pointer is.
  useEffect(() => {
    if (!hints || hasAsked()) return;
    const onOver = (event: PointerEvent): void => {
      const asker = event.pointerType === 'mouse' && event.target instanceof Element ? event.target.closest(ASKERS) : null;
      if (!asker || hasAsked() || inDialog(asker)) return setHint(null);
      const box = asker.getBoundingClientRect();
      setHint(placeBeside(box, { width: 116, height: 28 }, { width: window.innerWidth, height: window.innerHeight }));
    };
    document.addEventListener('pointerover', onOver);
    return () => document.removeEventListener('pointerover', onOver);
  }, [hints]);

  // While an answer is open: Escape and a press elsewhere put it away, and it keeps its place beside the thing.
  const text = current?.text ?? null;
  useLayoutEffect(() => {
    const element = panel.current;
    if (!text || !element) return;
    const stand = (): void => {
      // The thing may have been drawn again since it was pressed, or be another of its kind on another page.
      const thing = from.current?.isConnected && textOf(from.current) === text ? from.current : thingOf(text);
      from.current = thing;
      // What is seen of it: a mark a few pixels tall has a finger's room about it, and the answer stands beside the mark.
      const seen = thing?.closest('[data-asks-at]') ?? thing;
      // It is marked for as long as its answer is open, so that it is plain what the answer is about.
      if (marked.current !== seen) marked.current?.removeAttribute('data-asking');
      seen?.setAttribute('data-asking', '');
      marked.current = seen;
      const win = { width: window.innerWidth, height: window.innerHeight };
      // A thing that is no longer on the page leaves its answer in the middle of the window, above the traces.
      const box = seen?.getBoundingClientRect() ?? { left: win.width / 2, top: win.height * 0.42, width: 0, height: 0 };
      const { left, top } = placeBeside(box, element.getBoundingClientRect(), win);
      // Written straight onto the answer: it is measured and placed before it is first seen.
      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
    };
    stand();
    // What the answer is about may take a moment to be drawn where a page has just been turned for it.
    const again = [setTimeout(stand, 120), setTimeout(stand, 500)];
    window.addEventListener('resize', stand);
    return () => {
      for (const one of again) clearTimeout(one);
      window.removeEventListener('resize', stand);
      marked.current?.removeAttribute('data-asking');
      marked.current = null;
    };
  }, [text]);
  useEffect(() => {
    if (!text) return;
    heading.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    const onPress = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || panel.current?.contains(target)) return;
      // A press on something else that can be asked about asks about that; anywhere else, the answer is put away.
      if (!target.closest(ASKERS)) stopAsking();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [text, close]);

  if (!current) {
    return hints && hint ? (
      <p
        aria-hidden
        data-ask-hint=""
        className="pointer-events-none fixed z-30 rounded-full border border-line bg-tile-raised px-3 py-1 text-label font-medium whitespace-nowrap text-fg-soft"
        style={hint}
      >
        What is this?
      </p>
    ) : null;
  }
  const answer = answerTo(current.asked, at(current.asked));
  const next = another ? () => another(current.asked) : null;
  return (
    <section
      ref={panel}
      role="dialog"
      aria-labelledby={title}
      aria-describedby={what}
      data-sheet=""
      data-answer-to={current.text}
      className="fixed top-0 left-0 z-30 w-[min(340px,calc(100vw-24px))] rounded-[22px] border border-line bg-frost p-4 pt-3 text-fg shadow-[0_18px_44px_rgb(0_0_0/0.45)] backdrop-blur-frost"
    >
      <div className="flex items-start gap-2">
        <h2 ref={heading} id={title} tabIndex={-1} className="min-w-0 flex-1 pt-2 text-body font-medium text-fg outline-none">
          {answer.title}
          {answer.term && answer.term !== answer.title && <span className="font-normal text-fg-2"> ({answer.term})</span>}
        </h2>
        <button
          type="button"
          aria-label="Close this answer"
          title="Close this answer"
          onClick={close}
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
        >
          <Icon as={X} size={14} />
        </button>
      </div>
      <p id={what} className="text-small text-fg-soft">
        {answer.what}
      </p>
      {answer.here && (
        <p className="mt-2 text-label text-fg-2 tabular-nums" data-answer-here="">
          <span className="font-medium text-fg">This one.</span> {answer.here}
        </p>
      )}
      {next && current.asked.about === 'event' && current.asked.id !== undefined && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            data-answer-another=""
            onClick={() => {
              const found = next();
              if (found) ask(askText(found));
            }}
            className="h-11 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
          >
            See another
          </button>
        </div>
      )}
    </section>
  );
}
