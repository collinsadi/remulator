// The Score sheet: the night scored by hand, a page of 30 seconds at a time, and graded against the
// stages the engine's own rules gave it. It begins a stretch, goes on with one left half done, and
// lists the grades of the stretches finished. It also introduces a mystery sleeper: someone whose
// night in the laboratory is scored without knowing what the matter is, and who is then named; and
// leads to Real or Remulator, a page of its own.
import { PEOPLE } from '@remulator/engine';
import { useState } from 'react';
import { setSingleKeys, singleKeysOn } from '@/lib/visited';
import { kappaWords } from '@/score/grade';
import { namedMysteries, pastGrades } from '@/score/kept';
import { caseById, whoOf } from '@/score/mystery';
import { CONDITION_WORDS, NOT_A_DIAGNOSIS } from '@/sheets/given';
import { SwitchRow } from '@/ui/controls';
import { Hint } from '@/ui/Hint';
import { More } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';

/** How many pages a stretch begun from the sheet holds: an hour. */
export const AN_HOUR = 3600 / PEOPLE.epoch;

/** A mystery sleeper, as the sheet introduces them. */
export interface MysteryCard {
  /** Who they are: "Leo, 52". */
  who: string;
  /** What they, or whoever shares the room, say of their nights. */
  says: readonly string[];
  /** True once what they have has been named: their night is then the visitor's. */
  named: boolean;
}

interface ScoreSheetProps {
  open: boolean;
  onClose(): void;
  /** The stretch of this night being scored or left half done, if there is one: how many of its pages are scored. */
  going: { scored: number; pages: number; on: boolean } | null;
  /** Begins a stretch of an hour from the page on show; a stretch of this night left half done is forgotten. Left out while the night is being made. */
  onStart?: (() => void) | undefined;
  /** Goes on with the stretch of this night left half done. */
  onGoOn(): void;
  /** Stops scoring: what is scored is kept. A mystery not yet named is left, to go on with, and the visitor's own night is back. */
  onStop(): void;
  /** The mystery sleeper being met, where there is one. */
  mystery: MysteryCard | null;
  /** Their night is made, and can be gone to. */
  ready: boolean;
  /** Meets the next mystery sleeper, or the one left unnamed. */
  onMeet(): void;
  /** Who the mystery left unnamed is, where one was: "Leo, 52". */
  left: string | null;
}

/** A moment, as a visitor reads it back: "11 Dec, 15:20". */
const when = (at: number): string =>
  new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Once scoring has begun the focus is on the bar, at the stages, where the keys that say them are its own. */
const toTheBar = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-score-bar] [role="radio"][tabindex="0"]') ??
  document.querySelector<HTMLElement>('[data-dock] [data-action="score"]');

const nameOf = (id: string): string => CONDITION_WORDS.find((one) => one.id === id)?.name ?? id;

export function ScoreSheet({ open, onClose, going, onStart, onGoOn, onStop, mystery, ready, onMeet, left }: ScoreSheetProps) {
  // Read as the sheet is drawn: a stretch may have been graded since it was last open, and the keys set in Settings.
  const grades = open ? pastGrades() : [];
  const named = open ? namedMysteries() : [];
  const [, drawAgain] = useState(0);
  const keys = singleKeysOn();
  const main = 'h-12 w-full rounded-full bg-accent text-body font-medium text-on-accent hover:bg-accent-hover disabled:opacity-40';
  const other = 'h-12 w-full rounded-full bg-track text-body font-medium text-fg hover:bg-track-raised disabled:opacity-40';
  const solving = mystery !== null && !mystery.named;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      finalFocus={toTheBar}
      title="Score"
      about="Score the night yourself, a page of 30 seconds at a time, then see how your stages agree with those the engine’s own rules gave it."
    >
      {solving ? (
        // Who they are and what they say, and the way to their night: what they have is out of sight until it is named.
        <section className="grid gap-2" data-score-sheet="" data-case="">
          <div className="rounded-tile border border-line bg-tile px-3.5 py-3">
            <p className="flex items-center gap-1 text-label font-medium text-fg-2">
              A mystery sleeper
              <Hint about="About their night">
                Their night in the laboratory, from lights out to the alarm, with its stages, its marks and what they have out of sight.
                Score as much of it as you like. Grading it asks first what they have.
              </Hint>
            </p>
            <h3 className="mt-0.5 text-body font-medium text-fg">{mystery.who}</h3>
            <ul className="mt-1.5 grid gap-1 text-small text-fg-soft" data-says="">
              {mystery.says.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <button type="button" className={main} onClick={onClose} disabled={!ready} data-score="their-night">
            {ready ? 'Go to their night' : 'Their night is being made'}
          </button>
          <button type="button" className={other} onClick={onStop} data-score="leave">
            Back to your own night
          </button>
        </section>
      ) : (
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
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={`${going ? other : main} min-w-0 flex-1`}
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
            <Hint about="About scoring an hour">
              The laboratory’s rows are on show, and nothing on the page says what the engine scored until the stretch is graded.
            </Hint>
          </div>
          <section className="mt-2 rounded-tile border border-line bg-tile px-3.5 py-3" data-mystery="">
            <div className="flex items-center gap-1">
              <h3 className="text-small font-medium text-fg">A mystery sleeper</h3>
              <Hint about="About the mystery sleeper">
                Someone spends a night in the sleep laboratory with something the matter with their sleep. Read their night, score what you
                like of it, and say what the matter is.
              </Hint>
            </div>
            <button
              type="button"
              className="mt-2.5 h-11 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
              onClick={onMeet}
              data-score="meet"
            >
              {left ? `Go on with ${left}` : 'Meet them'}
            </button>
          </section>
          <section className="rounded-tile border border-line bg-tile px-3.5 py-3" data-real-or-remulator="">
            <div className="flex items-center gap-1">
              <h3 className="text-small font-medium text-fg">Real or Remulator</h3>
              <Hint about="About Real or Remulator">
                Two pages of 30 seconds of one stage: one recorded from a sleeper in a sleep laboratory, the other made by the engine. Say
                which is real.
              </Hint>
            </div>
            <a
              href="../real/"
              className="mt-2.5 inline-flex h-11 items-center rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
              data-score="real"
            >
              Try it
            </a>
          </section>
        </div>
      )}
      <More>
        <SwitchRow
          label="Single keys"
          does="W, 1, 2, 3 and R say a page’s stage and go on to the next, H gives a hint, E marks an event, Z takes back the last and G grades, from anywhere on the page. Off, they work while the bar has the focus."
          checked={keys}
          onChange={(next) => {
            setSingleKeys(next);
            drawAgain((times) => times + 1);
          }}
        />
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
        {named.length > 0 && (
          <section className="pb-2" data-past-mysteries="">
            <h3 className="mb-1.5 px-1 text-label font-medium text-fg-2">Mysteries named</h3>
            <ul className="grid gap-1.5">
              {named.map((one) => {
                const met = caseById(one.id);
                if (!met) return null;
                const right = met.condition === one.said;
                return (
                  <li key={one.at} className="rounded-tile border border-line bg-tile px-3.5 py-2.5 text-label text-fg-2">
                    <span className="font-medium text-fg tabular-nums">{when(one.at)}</span> · {whoOf(met.sleeper)} · You said{' '}
                    {nameOf(one.said)}
                    {right ? ', as it was.' : `. It was ${nameOf(met.condition)}.`}
                  </li>
                );
              })}
            </ul>
            <p className="mt-1.5 px-1 text-label text-fg-2">{NOT_A_DIAGNOSIS}</p>
          </section>
        )}
      </More>
    </Sheet>
  );
}
