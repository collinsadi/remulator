// A stretch scored by hand, graded against the stages the engine's own rules gave it: how much
// agrees, Cohen's kappa in numbers and in words, a table of what was said for what, and each page
// that differs, with the rule that scored it and the way back to it; and the events marked, against
// those the engine counts. For a mystery sleeper it first asks what they have, then says, with the
// moments of their night that show it.
import type { ConditionId, Stage } from '@remulator/engine';
import { useState } from 'react';
import { PLAIN_STAGES } from '@/explain/plain';
import { STAGES, kappaWords, ruleWords, type Grade } from '@/score/grade';
import { MARK_NAMES, type MarksGraded } from '@/score/marks';
import type { Severity } from '@/score/mystery';
import { CONDITION_WORDS, NOT_A_DIAGNOSIS } from '@/sheets/given';
import { Sheet } from '@/ui/Sheet';

/** What a mystery's grading is told: who they are, and once it is named, what they have and where it shows. */
export interface MysteryGrading {
  /** Who they are: "Leo, 52". */
  who: string;
  /** Names what they have. Once named, it is told. */
  onName(id: ConditionId): void;
  /** What is told once it is named: null until then. */
  told: Told | null;
}

export interface Told {
  /** What it was said to be. */
  said: ConditionId;
  /** What it is, and how severe. */
  truth: ConditionId;
  severity: Severity;
  /** The conditions that what was said of their nights fits, the true one among them. */
  fits: readonly ConditionId[];
  /** The moments of the night that show it. */
  signs: readonly { id: string; title: string; text: string; detail?: string | undefined; time: number }[];
}

interface GradedSheetProps {
  open: boolean;
  onClose(): void;
  graded: Grade | null;
  /** The events marked, against those the engine counts on the pages scored: null where none was marked. */
  marks?: MarksGraded | null | undefined;
  /** The time of day at the start of a page of the night. */
  clockOf(page: number): string;
  /** Goes to a page of the night, which then says what it was scored as and why. */
  onGoTo(page: number): void;
  /** A mystery sleeper's night: what they have is asked before anything is graded. */
  mystery?: MysteryGrading | undefined;
}

/** A share as it is read: "87 %". */
const percent = (share: number): string => (Number.isNaN(share) ? '–' : `${Math.round(share * 100)} %`);
const words = (id: ConditionId) => CONDITION_WORDS.find((one) => one.id === id)!;
/** A condition's name inside a sentence: "narcolepsy", but "REM sleep behaviour disorder". */
const inSentence = (name: string): string => (/^[A-Z]{2}/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));
/** Names in a list: "a, b and c". */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

export function GradedSheet({ open, onClose, graded, marks, clockOf, onGoTo, mystery }: GradedSheetProps) {
  const asking = mystery !== undefined && mystery.told === null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Graded"
      about={
        asking
          ? `First, what does ${mystery.who.split(',')[0]} have? Once it is said, you are told, with the moments of the night that show it, and your stages are graded.`
          : 'What you scored, against the stages the engine’s own rules gave the same pages.'
      }
    >
      {asking ? (
        <Naming key={mystery.who} onName={mystery.onName} />
      ) : (
        <>
          {mystery?.told && <Debrief who={mystery.who} told={mystery.told} clockOf={clockOf} onGoTo={onGoTo} />}
          {graded && graded.scored > 0 ? (
            <Grades graded={graded} clockOf={clockOf} onGoTo={onGoTo} />
          ) : (
            mystery && <p className="text-small text-fg-2">No page was scored, so no stage was graded.</p>
          )}
          {marks && <Marks marks={marks} clockOf={clockOf} onGoTo={onGoTo} />}
        </>
      )}
    </Sheet>
  );
}

/** What they have, chosen from the conditions the engine knows, then said. */
function Naming({ onName }: { onName(id: ConditionId): void }) {
  const [chosen, setChosen] = useState<ConditionId | null>(null);
  return (
    <form
      data-naming=""
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen) onName(chosen);
      }}
    >
      <div role="group" aria-label="What they have" className="flex flex-wrap gap-1.5">
        {CONDITION_WORDS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={chosen === id}
            data-condition={id}
            onClick={() => setChosen(id)}
            className="min-h-11 rounded-[22px] bg-track px-3.5 py-2 text-left text-small font-medium text-fg hover:bg-track-raised aria-pressed:bg-tab-active"
          >
            {name}
          </button>
        ))}
      </div>
      <button
        type="submit"
        disabled={!chosen}
        data-name=""
        className="mt-3 h-12 w-full rounded-full bg-accent text-body font-medium text-on-accent hover:bg-accent-hover disabled:opacity-40"
      >
        {chosen ? `Say it: ${inSentence(words(chosen).name)}` : 'Choose what they have'}
      </button>
      <p className="mt-3 text-label text-fg-2">{NOT_A_DIAGNOSIS}</p>
    </form>
  );
}

/** What they have, whether it was said, what else their account fits, and where the night shows it. */
function Debrief({ who, told, clockOf, onGoTo }: { who: string; told: Told; clockOf(page: number): string; onGoTo(page: number): void }) {
  const name = who.split(',')[0]!;
  const right = told.said === told.truth;
  const others = told.fits.filter((id) => id !== told.truth).map((id) => inSentence(words(id).name));
  return (
    <section className="mb-4 grid gap-3" data-debrief="" data-truth={told.truth} data-said={told.said} data-right={right}>
      <p className="text-body text-fg" aria-live="polite">
        <span className="font-medium">{right ? 'Yes.' : 'Not this time.'}</span> {name} has {inSentence(words(told.truth).name)}, set to{' '}
        {told.severity}. {words(told.truth).does}
      </p>
      <p className="text-small text-fg-soft">
        {right
          ? `What was said of the nights fits ${listed(others)} as well: the night is what tells them apart.`
          : `${words(told.said).name} would show otherwise. ${words(told.said).does}`}
      </p>
      <section data-signs="">
        <h3 className="mb-1.5 text-label font-medium text-fg-2">Where the night shows it</h3>
        <ul className="grid gap-1.5">
          {told.signs.map((sign) => {
            const page = Math.floor(sign.time / 30);
            return (
              <li
                key={sign.id}
                className="flex items-start gap-3 rounded-tile border border-line bg-tile px-3.5 py-2.5"
                data-sign={sign.id}
                data-page={page}
              >
                <p className="min-w-0 flex-1 text-label text-fg-2">
                  <span className="font-medium text-fg tabular-nums">
                    {sign.title} · {clockOf(page)}
                  </span>{' '}
                  · {sign.text}
                  {sign.detail && <span className="tabular-nums"> {sign.detail}</span>}
                </p>
                <button
                  type="button"
                  onClick={() => onGoTo(page)}
                  className="h-11 shrink-0 rounded-full bg-track px-3.5 text-label font-medium text-fg hover:bg-track-raised sm:h-10"
                >
                  Go to it
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="text-label text-fg-2">{NOT_A_DIAGNOSIS}</p>
    </section>
  );
}

/** "1 apnea", "3 apneas"; "1 leg movement". */
const counted = (count: number, name: string): string => `${count} ${name.toLowerCase()}${count === 1 ? '' : 's'}`;

/** The events marked: for each kind, how many of the engine's were found, and how many marks lie over none; then each missed. */
function Marks({ marks, clockOf, onGoTo }: { marks: MarksGraded; clockOf(page: number): string; onGoTo(page: number): void }) {
  return (
    <section className="mt-4 grid gap-3" data-marks-graded="" data-missed-events={marks.missed.length} data-extra={marks.extra.length}>
      <table className="w-full border-collapse text-label tabular-nums" data-marks-table="">
        <caption className="mb-1.5 text-left text-label font-medium text-fg-2">
          The events marked, against those the engine counts on the pages scored
        </caption>
        <thead>
          <tr>
            <th scope="col" className="p-1.5 text-left font-medium text-fg-2">
              <span className="sr-only">Event</span>
            </th>
            <th scope="col" className="p-1.5 text-right font-medium text-fg-2">
              The engine’s
            </th>
            <th scope="col" className="p-1.5 text-right font-medium text-fg-2">
              Found
            </th>
            <th scope="col" className="p-1.5 text-right font-medium text-fg-2">
              Marked where none is
            </th>
          </tr>
        </thead>
        <tbody>
          {marks.byKind.map((one) => (
            <tr key={one.kind} className="border-t border-line-subtle" data-mark-kind={one.kind}>
              <th scope="row" className="p-1.5 text-left font-medium text-fg-2">
                {MARK_NAMES[one.kind]}
              </th>
              <td className="p-1.5 text-right text-fg">{one.counted}</td>
              <td className={`p-1.5 text-right ${one.found > 0 ? 'font-medium text-fg' : 'text-fg-2'}`}>{one.found}</td>
              <td className={`p-1.5 text-right ${one.extra > 0 ? 'text-fg' : 'text-fg-2'}`}>{one.extra}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {marks.missed.length > 0 && (
        <section data-missed-marks="">
          <h3 className="mb-1.5 text-label font-medium text-fg-2">The engine’s events no mark lies over</h3>
          <ul className="grid gap-1.5">
            {marks.missed.map((event) => {
              const page = Math.floor(event.start / 30);
              return (
                <li
                  key={`${event.kind} ${event.start}`}
                  className="flex items-start gap-3 rounded-tile border border-line bg-tile px-3.5 py-2.5"
                  data-missed-event={event.kind}
                  data-start={event.start.toFixed(1)}
                  data-end={(event.start + event.duration).toFixed(1)}
                >
                  <p className="min-w-0 flex-1 text-label text-fg-2">
                    <span className="font-medium text-fg tabular-nums">
                      {MARK_NAMES[event.kind]} · {clockOf(page)}
                    </span>{' '}
                    · {(event.start - page * 30).toFixed(1)} s into epoch {page + 1}, {event.duration.toFixed(1)} s long.
                  </p>
                  <button
                    type="button"
                    onClick={() => onGoTo(page)}
                    className="h-11 shrink-0 rounded-full bg-track px-3.5 text-label font-medium text-fg hover:bg-track-raised sm:h-10"
                  >
                    Go to it
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {marks.missed.length === 0 && marks.extra.length === 0 && (
        <p className="text-small text-fg">Every event the engine counts on these pages has a mark, and every mark has an event.</p>
      )}
      {marks.extra.length > 0 && (
        <p className="text-small text-fg-soft">
          {marks.extra.length === 1 ? 'One mark lies' : `${marks.extra.length} marks lie`} where the engine counts no event of the kind:{' '}
          {extraWords(marks)}.
        </p>
      )}
    </section>
  );
}

/** The marks over no event, by kind: "2 arousals and 1 leg movement". */
function extraWords(marks: MarksGraded): string {
  const parts = marks.byKind.filter((one) => one.extra > 0).map((one) => counted(one.extra, MARK_NAMES[one.kind]));
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)!}`;
}

/** The stages graded: the sum, the table, and the pages scored otherwise. */
function Grades({ graded, clockOf, onGoTo }: { graded: Grade; clockOf(page: number): string; onGoTo(page: number): void }) {
  return (
    <div className="grid gap-4" data-graded="" data-kappa={graded.kappa.toFixed(2)} data-pages={graded.scored}>
      <p className="text-body text-fg" data-graded-sum="">
        {graded.scored} {graded.scored === 1 ? 'page' : 'pages'} scored. {percent(graded.agreement)} agree with the engine: Cohen’s kappa{' '}
        <span className="tabular-nums">{graded.kappa.toFixed(2)}</span>,{' '}
        {graded.kappa < 0 ? 'less agreement than chance alone gives' : `${kappaWords(graded.kappa)} agreement beyond what chance gives`}.
      </p>
      <table className="w-full border-collapse text-label tabular-nums" data-confusion="">
        <caption className="mb-1.5 text-left text-label font-medium text-fg-2">
          How many pages of each of the engine’s stages (rows) you gave each stage (columns)
        </caption>
        <thead>
          <tr>
            <th scope="col" className="p-1.5 text-left font-medium text-fg-2">
              <span className="sr-only">The engine’s stage</span>
            </th>
            {STAGES.map((stage) => (
              <th key={stage} scope="col" className="p-1.5 text-right font-medium text-fg-2">
                <abbr title={PLAIN_STAGES[stage]}>{stage}</abbr>
              </th>
            ))}
            <th scope="col" className="p-1.5 text-right font-medium text-fg-2">
              Agree
            </th>
          </tr>
        </thead>
        <tbody>
          {STAGES.map((stage: Stage, row) => (
            <tr key={stage} className="border-t border-line-subtle">
              <th scope="row" className="p-1.5 text-left font-medium text-fg-2">
                <abbr title={PLAIN_STAGES[stage]}>{stage}</abbr>
              </th>
              {graded.confusion[row]!.map((count, column) => (
                <td
                  key={column}
                  className={`p-1.5 text-right ${row === column ? 'font-medium text-fg' : count > 0 ? 'text-fg' : 'text-fg-2'}`}
                >
                  {count}
                </td>
              ))}
              <td className="p-1.5 text-right text-fg">{percent(graded.byStage[stage])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {graded.missed.length > 0 && (
        <section data-missed="">
          <h3 className="mb-1.5 text-label font-medium text-fg-2">The pages scored otherwise, each with the rule that scored it</h3>
          <ul className="grid gap-1.5">
            {graded.missed.map((miss) => (
              <li
                key={miss.epoch}
                className="flex items-start gap-3 rounded-tile border border-line bg-tile px-3.5 py-2.5"
                data-miss={miss.epoch}
                data-truth={miss.truth}
              >
                <p className="min-w-0 flex-1 text-label text-fg-2">
                  <span className="font-medium text-fg tabular-nums">
                    Epoch {miss.epoch + 1} · {clockOf(miss.epoch)}
                  </span>{' '}
                  · You said {miss.said}. The engine scored it {miss.truth}: {ruleWords(miss.rule)}.
                </p>
                <button
                  type="button"
                  onClick={() => onGoTo(miss.epoch)}
                  className="h-11 shrink-0 rounded-full bg-track px-3.5 text-label font-medium text-fg hover:bg-track-raised sm:h-10"
                >
                  Go to it
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
