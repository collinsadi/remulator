// A sheet: a panel of frost that holds settings. It is a dialog: the page behind it is inert,
// Escape or a press outside closes it, and focus goes back to what opened it. Under its title, one
// line says what it is for; where that is longer than the line, and where the sheet has more to say
// of itself, it is behind a question mark beside the title.
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@ui-sdk/react/dialog';
import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { Hint, UNSEEN, useFits } from '@/ui/Hint';

interface SheetProps {
  open: boolean;
  onClose(): void;
  title: string;
  /** One line under the title: what the sheet is for. */
  about: string;
  /** More about the sheet, behind the question mark beside its title. */
  note?: ReactNode;
  /** The line under the title is shown on as many lines as it takes: what the sheet is, where that must always be said. */
  stays?: boolean;
  /** Where the focus goes as the sheet closes, where that is not back to what opened it. */
  finalFocus?: (() => HTMLElement | null) | undefined;
  children: ReactNode;
}

export function Sheet({ open, onClose, title, about, note, stays = false, finalFocus, children }: SheetProps) {
  const [fits, measured] = useFits(about);
  const shown = stays || fits;
  // Whether the sheet holds more below than it shows: asked whenever it scrolls or changes size.
  const body = useRef<HTMLDivElement>(null);
  // The focus comes first to the close button, as it did before a question mark stood by the title: on that, the
  // sheet's note would be shown as the sheet opened from the keyboard, and a first Escape would only put it away.
  const close = useRef<HTMLButtonElement>(null);
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const element = body.current;
    if (element) setMore(element.scrollHeight - element.scrollTop - element.clientHeight > 8);
  }, []);
  useEffect(() => {
    const element = body.current;
    if (!open || !element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [open, measure, children]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogBackdrop
        data-glass-skip=""
        className="fixed inset-0 z-40 bg-night/40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0"
      />
      <DialogContent
        initialFocus={() => close.current}
        finalFocus={finalFocus ?? 'trigger'}
        data-sheet=""
        data-glass-skip=""
        className="fixed inset-x-0 bottom-3 z-50 mx-auto flex max-h-[min(700px,calc(100dvh-24px))] w-[min(620px,calc(100vw-24px))] flex-col overflow-hidden rounded-sheet border border-line bg-frost text-fg shadow-[0_24px_60px_rgb(0_0_0/0.5)] outline-none backdrop-blur-frost transition-[opacity,translate] duration-300 ease-out-soft data-[ending-style]:translate-y-4 data-[ending-style]:opacity-0 data-[ending-style]:duration-150 data-[starting-style]:translate-y-4 data-[starting-style]:opacity-0"
      >
        <header className="flex shrink-0 items-start gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <DialogTitle className="text-title font-medium">{title}</DialogTitle>
              {(!shown || note) && (
                <Hint about={`About ${title}`} name="sheet">
                  {!shown && <span className="block">{about}</span>}
                  {note && <span className={`block ${shown ? '' : 'mt-2'}`}>{note}</span>}
                </Hint>
              )}
            </div>
            {/* Shown or not, the line is what a screen reader is told of the sheet. */}
            <DialogDescription
              ref={measured}
              className={stays ? 'mt-0.5 text-small text-fg-2' : fits ? 'mt-0.5 truncate text-small text-fg-2' : `${UNSEEN} text-small`}
            >
              {about}
            </DialogDescription>
          </div>
          <DialogClose
            ref={close}
            aria-label={`Close ${title}`}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-track text-fg hover:bg-track-raised"
          >
            <Icon as={X} />
          </DialogClose>
        </header>
        {/* Where there is more below than shows, the lower edge fades out, so that it is plain the sheet scrolls. What
            is kept for a screen reader alone is placed by this part, and scrolls with it: placed by the sheet, it would
            lie under the sheet's own edge, and the sheet could be scrolled to it with its head pushed out of sight. */}
        <div
          ref={body}
          onScroll={measure}
          data-more={more ? '' : undefined}
          className="relative min-h-0 flex-1 overflow-y-auto px-5 pb-5 data-[more]:[mask-image:linear-gradient(to_bottom,black_calc(100%-36px),transparent)]"
        >
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
