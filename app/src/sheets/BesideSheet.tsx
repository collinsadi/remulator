// Side by side: the night on show beside another that differs from it in one thing. Two ribbons
// on one clock, and the figures of a sleep report for each. The other night is a whole night,
// made by an engine of its own; it can be gone to.
import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import type { Score, Stage } from '@remulator/engine';
import { Icon } from '@/components/Icon';
import { useBeside } from '@/engine/useBeside';
import { figuresOf, minutesInWords, type Figure } from '@/explain/figures';
import { type Beside, type BesideId } from '@/session/beside';
import { configOf, hoursInBed, type Setup } from '@/session/setup';
import { radioKeys, radioStop } from '@/ui/radio-keys';
import { Sheet } from '@/ui/Sheet';
import { NOT_A_DIAGNOSIS } from './given';
import { NightRibbon } from './NightRibbon';

interface BesideSheetProps {
  open: boolean;
  onClose(): void;
  /** The night on show: its setup, and what the engine made of it. Nothing, until it is made. */
  setup: Setup;
  own: { stages: readonly Stage[]; score: Score } | null;
  /** The nights it can be put beside. */
  others: readonly Beside[];
  /** The one that is chosen, where it is among them: the first of them, where it is not. */
  picked: BesideId | null;
  onPick(id: BesideId): void;
  /** Makes one of them the night on show. */
  onGo(setup: Setup): void;
}

/** What a ribbon shows, in a sentence. */
function inWords(figures: readonly Figure[] | null, seconds: number): string {
  if (!figures) return 'being made';
  const of = (id: Figure['id']): Figure => figures.find((one) => one.id === id)!;
  return `asleep ${of('asleep').shown} of ${minutesInWords(seconds / 60)} in bed, awake ${of('awake').shown} of the night, ${of('awakenings').shown} awakenings`;
}

export function BesideSheet({ open, onClose, setup, own, others, picked, onPick, onGo }: BesideSheetProps) {
  const other = others.find((one) => one.id === picked) ?? others[0];
  // The other night is made only while the sheet is open. Its configuration stays the same object until the night differs.
  const wanted = open && other ? JSON.stringify(configOf(other.setup)) : null;
  const config = useMemo(() => (wanted === null ? null : (JSON.parse(wanted) as ReturnType<typeof configOf>)), [wanted]);
  const beside = useBeside(config);
  const made = beside.status === 'ready' ? beside.night : null;
  const ownFigures = useMemo(() => (own ? figuresOf(own.score) : null), [own]);
  const otherFigures = useMemo(() => (made ? figuresOf(made.score) : null), [made]);
  const otherStages = useMemo(() => (made ? made.view.timeline().stages : null), [made]);
  const seconds = hoursInBed(setup.night) * 3600;
  const otherSeconds = other ? hoursInBed(other.setup.night) * 3600 : seconds;
  return (
    <Sheet open={open} onClose={onClose} title="Side by side" about="This night beside another that differs from it in one thing.">
      {!other ? (
        // Nothing to put it beside: the night is not made yet, and nothing was given to it or done to it.
        <p className="py-6 text-body text-fg-2" data-beside-none="">
          Once this night is made it can be put beside the night after it. Give the sleeper a condition in the Night sheet, or make
          something happen from the plus on the bar, and the night can be put beside the one without it.
        </p>
      ) : (
        <>
          <div role="radiogroup" aria-label="Beside it" className="flex flex-wrap gap-1.5" onKeyDown={radioKeys}>
            {others.map((one, index) => (
              <button
                key={one.id}
                type="button"
                role="radio"
                aria-checked={one.id === other.id}
                tabIndex={radioStop(one.id === other.id, index === 0, true)}
                data-beside={one.id}
                onClick={() => onPick(one.id)}
                className={`h-11 rounded-full px-4 text-small font-medium ${one.id === other.id ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
              >
                {one.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-label text-fg-2" data-beside-about="">
            {other.about}
          </p>

          <div className="mt-3" data-beside-ribbons="">
            <NightRibbon
              name="This night"
              stages={own?.stages ?? null}
              marks={setup.events.map((event) => event.at)}
              seconds={seconds}
              said={inWords(ownFigures, seconds)}
            />
            <NightRibbon
              name={other.name}
              stages={otherStages}
              marks={other.setup.events.map((event) => event.at)}
              seconds={otherSeconds}
              said={inWords(otherFigures, otherSeconds)}
            />
          </div>

          {beside.status === 'failed' ? (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center gap-3 rounded-tile bg-tile p-3 text-small text-fg"
              data-beside-failed=""
            >
              <span className="min-w-[200px] flex-1">The other night could not be made: {beside.message}</span>
              <button type="button" onClick={beside.again} className="h-11 rounded-full bg-track px-4 font-medium hover:bg-track-raised">
                Try again
              </button>
            </div>
          ) : (
            <table className="mt-3 w-full text-small tabular-nums" aria-busy={!otherFigures} data-beside-figures="">
              <thead>
                <tr className="text-label text-fg-2">
                  <td />
                  <th scope="col" className="w-[84px] py-[3px] text-right font-medium sm:w-[112px]">
                    This night
                  </th>
                  <th scope="col" className="w-[104px] py-[3px] pl-3 text-right font-medium sm:w-[150px]">
                    {other.name}
                  </th>
                </tr>
              </thead>
              <tbody>
                {(ownFigures ?? []).map((figure, index) => {
                  const there = otherFigures?.[index];
                  return (
                    <tr
                      key={figure.id}
                      className="border-t border-line-subtle"
                      data-figure={figure.id}
                      data-this={figure.value}
                      data-other={there?.value}
                    >
                      <th scope="row" className="py-[3px] text-left font-normal text-fg-2">
                        {figure.name}
                      </th>
                      <td className="py-[3px] text-right text-fg">{figure.shown}</td>
                      {/* While the other night is being made its column holds its place. */}
                      <td
                        className={`py-[3px] pl-3 text-right ${there && there.shown !== figure.shown ? 'font-medium text-fg' : 'text-fg-2'}`}
                      >
                        {there ? there.shown : '…'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-beside-go=""
              onClick={() => {
                onGo(other.setup);
                onClose();
              }}
              className="flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
            >
              <Icon as={ArrowRight} />
              Go to that night
            </button>
            <span className="min-w-[200px] flex-1 text-label text-fg-2">It becomes the night on show, at the moment this one is at.</span>
          </div>
          {/* Wherever a condition is named, the page says what it is. */}
          {(setup.conditions.length > 0 || setup.mask) && (
            <p className="mt-3 border-t border-line-subtle pt-2.5 text-label text-fg-2" data-not-a-diagnosis="">
              {NOT_A_DIAGNOSIS}
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}
