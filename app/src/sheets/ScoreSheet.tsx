// The Score sheet: the night scored by hand, a page of 30 seconds at a time, and graded against the
// stages the engine's own rules gave it. It begins a stretch, goes on with one left half done, and
// lists the grades of the stretches finished.
import { useState } from 'react';
import { setSingleKeys, singleKeysOn } from '@/lib/visited';
import { kappaWords } from '@/score/grade';
import { pastGrades } from '@/score/kept';
import { SwitchRow } from '@/ui/controls';
import { More } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';

/** How many pages a stretch begun from the sheet holds: an hour. */
export const AN_HOUR = 120;

interface ScoreSheetProps {
  open: boolean;
  onClose(): void;
  /** The stretch of this night being scored or left half done, if there is one: how many of its pages are scored. */
  going: { scored: number; pages: number; on: boolean } | null;
  /** Begins a stretch of an hour from the page on show; a stretch of this night left half done is forgotten. Left out while the night is being made. */
  onStart?: (() => void) | undefined;
  /** Goes on with the stretch of this night left half done. */
  onGoOn(): void;
  /** Stops scoring: what is scored is kept. */
  onStop(): void;
}

/** A moment, as a visitor reads it back: "11 Dec, 15:20". */
const when = (at: number): string =>
  new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Once scoring has begun the focus is on the bar, at the stages, where the keys that say them are its own. */
const toTheBar = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-score-bar] [role="radio"][tabindex="0"]') ??
  document.querySelector<HTMLElement>('[data-dock] [data-action="score"]');

export function ScoreSheet({ open, onClose, going, onStart, onGoOn, onStop }: ScoreSheetProps) {
  // Read as the sheet is drawn: a stretch may have been graded since it was last open, and the keys set in Settings.
  const grades = open ? pastGrades() : [];
  const [, drawAgain] = useState(0);
  const keys = singleKeysOn();
  const main = 'h-12 w-full rounded-full bg-accent text-body font-medium text-on-accent hover:bg-accent-hover';
  const other = 'h-12 w-full rounded-full bg-track text-body font-medium text-fg hover:bg-track-raised';
  return (
    <Sheet
      open={open}
      onClose={onClose}
      finalFocus={toTheBar}
      title="Score"
      about="Score the night yourself, a page of 30 seconds at a time, then see how your stages agree with those the engine’s own rules gave it."
    >
      <div className="grid gap-2" data-score-sheet="">
        {going?.on ? (
          <button type="button" className={main} onClick={onStop} data-score="stop">
            Stop scoring: {going.scored} of {going.pages} pages are kept
          </button>
        ) : going ? (
          <button type="button" className={main} onClick={onGoOn} data-score="go-on">
            Go on scoring: {going.scored} of {going.pages} pages scored
          </button>
        ) : null}
        <button
          type="button"
          className={`${going ? other : main} disabled:opacity-40`}
          onClick={onStart}
          disabled={!onStart}
          data-score="start"
        >
          {!onStart
            ? 'The night is being made'
            : going
              ? 'Start again: an hour from the page on show'
              : 'Score an hour, from the page on show'}
        </button>
        <p className="px-1 text-label text-fg-2">
          The laboratory’s rows are on show, and nothing on the page says what the engine scored until the stretch is graded.
        </p>
      </div>
      <SwitchRow
        label="Single keys"
        does="W, 1, 2, 3 and R say a page’s stage and go on to the next, H gives a hint, Z takes back the last and G grades, from anywhere on the page. Off, they work while the bar has the focus."
        checked={keys}
        onChange={(next) => {
          setSingleKeys(next);
          drawAgain((times) => times + 1);
        }}
      />
      <More>
        <section className="pb-2" data-past-grades="">
          <h3 className="mb-1.5 px-1 text-label font-medium text-fg-2">Past grades</h3>
          {grades.length === 0 ? (
            <p className="px-1 text-label text-fg-2">None yet. A stretch that is graded is listed here, in this browser only.</p>
          ) : (
            <ul className="grid gap-1.5">
              {grades.map((grade) => (
                <li key={grade.at} className="rounded-tile border border-line bg-tile px-3.5 py-2.5 text-label text-fg-2 tabular-nums">
                  <span className="font-medium text-fg">{when(grade.at)}</span> · {grade.night} · {grade.pages} pages ·{' '}
                  {Math.round(grade.agreement * 100)} % agree · kappa {grade.kappa.toFixed(2)}, {kappaWords(grade.kappa)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </More>
    </Sheet>
  );
}
