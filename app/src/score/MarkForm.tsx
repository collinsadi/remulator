// The way to mark an event on a page being scored: what kind of event it is, and where on the page
// it begins and ends. A drag across the traces opens it with what was dragged over; the bar's
// button and the E key open it for the page on show, to be marked from the keyboard. The marks
// already on the page are listed, each to be taken off.
import { PEOPLE } from '@remulator/engine';
import { useState } from 'react';
import { MARKABLE, MARK_LOOK_FOR, MARK_NAMES, type Mark, type Markable } from '@/score/marks';
import { PickRow, Row } from '@/ui/controls';
import { Sheet } from '@/ui/Sheet';

/** The seconds of a page. */
const PAGE = PEOPLE.epoch;

interface MarkFormProps {
  open: boolean;
  onClose(): void;
  /** The second of the night the page on show begins at. */
  page: number;
  /** Where the mark is first offered to begin and end, in seconds of the night. */
  span: { start: number; end: number };
  /** The marks already on the page. */
  marks: readonly Mark[];
  onMark(mark: Mark): void;
  onUnmark(mark: Mark): void;
}

/** What the button marks: "Mark an apnea". */
const ONE: Readonly<Record<Markable, string>> = {
  arousal: 'an arousal',
  apnea: 'an apnea',
  hypopnea: 'a hypopnea',
  'limb-movement': 'a leg movement'
};

/** Seconds into the page, to a tenth: "4.5". */
const into = (second: number, page: number): string => String(Math.round((second - page) * 10) / 10);

export function MarkForm({ open, onClose, page, span, marks, onMark, onUnmark }: MarkFormProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Mark an event"
      about="What kind of event, and where on this page it begins and ends, in seconds."
    >
      {/* What was dragged over, or offered, is new each time: the form begins again from it. */}
      <Fields key={`${span.start} ${span.end}`} page={page} span={span} onMark={onMark} />
      {marks.length > 0 && (
        <section className="mt-4" data-page-marks="">
          <h3 className="mb-1.5 text-label font-medium text-fg-2">Marked on this page</h3>
          <ul className="grid gap-1.5">
            {marks.map((mark) => (
              <li
                key={`${mark.kind} ${mark.start} ${mark.end}`}
                className="flex items-center gap-3 rounded-tile border border-line bg-tile px-3.5 py-2"
                data-page-mark={mark.kind}
              >
                <p className="min-w-0 flex-1 text-label text-fg tabular-nums">
                  {MARK_NAMES[mark.kind]}, {into(mark.start, page)} to {into(mark.end, page)} s
                </p>
                <button
                  type="button"
                  onClick={() => onUnmark(mark)}
                  aria-label={`Take it off: ${MARK_NAMES[mark.kind]}, ${into(mark.start, page)} to ${into(mark.end, page)} seconds`}
                  className="h-11 shrink-0 rounded-full bg-track px-3.5 text-label font-medium text-fg hover:bg-track-raised sm:h-10"
                >
                  Take it off
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}

function Fields({ page, span, onMark }: { page: number; span: { start: number; end: number }; onMark(mark: Mark): void }) {
  const [kind, setKind] = useState<Markable>('arousal');
  const [from, setFrom] = useState(into(span.start, page));
  const [to, setTo] = useState(into(span.end, page));
  const start = Number(from);
  const end = Number(to);
  const fits = from !== '' && to !== '' && Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end <= PAGE && end > start;
  const field = 'h-11 w-[96px] rounded-full border border-line bg-track px-4 text-body text-fg tabular-nums [color-scheme:dark]';
  return (
    <form
      data-mark-form=""
      onSubmit={(event) => {
        event.preventDefault();
        if (fits) onMark({ kind, start: page + start, end: page + end });
      }}
    >
      <PickRow
        label="Event"
        does={MARK_LOOK_FOR[kind]}
        value={kind}
        options={MARKABLE.map((one) => ({ value: one, label: MARK_NAMES[one] }))}
        onChange={(next) => setKind(next)}
      />
      <Row label="Where on the page" does={`From the left edge of the page, which is 0, to its right edge, which is ${PAGE}.`}>
        <div className="flex items-center gap-2 text-label text-fg-2">
          <input
            type="number"
            inputMode="decimal"
            aria-label="Begins, in seconds into the page"
            min={0}
            max={PAGE}
            step={0.1}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={field}
            data-mark-from=""
          />
          to
          <input
            type="number"
            inputMode="decimal"
            aria-label="Ends, in seconds into the page"
            min={0}
            max={PAGE}
            step={0.1}
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className={field}
            data-mark-to=""
          />
          s
        </div>
      </Row>
      <button
        type="submit"
        disabled={!fits}
        data-mark-it=""
        className="mt-3 h-12 w-full rounded-full bg-accent text-body font-medium text-on-accent hover:bg-accent-hover disabled:opacity-40"
      >
        {fits ? `Mark ${ONE[kind]}` : 'Say where it begins and ends, inside the page'}
      </button>
    </form>
  );
}
