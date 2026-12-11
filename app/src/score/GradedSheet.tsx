// A stretch scored by hand, graded against the stages the engine's own rules gave it: how much
// agrees, Cohen's kappa in numbers and in words, a table of what was said for what, and each page
// that differs, with the rule that scored it and the way back to it.
import type { Stage } from '@remulator/engine';
import { PLAIN_STAGES } from '@/explain/plain';
import { STAGES, kappaWords, ruleWords, type Grade } from '@/score/grade';
import { Sheet } from '@/ui/Sheet';

interface GradedSheetProps {
  open: boolean;
  onClose(): void;
  graded: Grade | null;
  /** The time of day at the start of a page of the night. */
  clockOf(page: number): string;
  /** Goes to a page of the night, which then says what it was scored as and why. */
  onGoTo(page: number): void;
}

/** A share as it is read: "87 %". */
const percent = (share: number): string => (Number.isNaN(share) ? '–' : `${Math.round(share * 100)} %`);

export function GradedSheet({ open, onClose, graded, clockOf, onGoTo }: GradedSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Graded"
      about="What you scored, against the stages the engine’s own rules gave the same pages."
    >
      {graded && graded.scored > 0 && (
        <div className="grid gap-4" data-graded="" data-kappa={graded.kappa.toFixed(2)} data-pages={graded.scored}>
          <p className="text-body text-fg" data-graded-sum="">
            {graded.scored} {graded.scored === 1 ? 'page' : 'pages'} scored. {percent(graded.agreement)} agree with the engine: Cohen’s
            kappa <span className="tabular-nums">{graded.kappa.toFixed(2)}</span>,{' '}
            {graded.kappa < 0 ? 'less agreement than chance alone gives' : `${kappaWords(graded.kappa)} agreement beyond what chance gives`}
            .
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
      )}
    </Sheet>
  );
}
