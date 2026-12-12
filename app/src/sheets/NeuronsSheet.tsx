// The Neurons sheet: five groups of neurons that hold a sleeper awake or asleep, each a strip from
// none of it to twice as much. A strip changes numbers of the same engine, and the night is made
// again: its ribbon stands over the ribbon of the same night with every group as it is. Each
// strip says what it does as it stands, how firm that is, and what the doubt is.
import { useMemo } from 'react';
import {
  GROUPS,
  groupsOf,
  MISSING,
  TEACHING_MODEL,
  type GroupId,
  type NightConfig,
  type Score,
  type Stage,
  type UserEvent
} from '@remulator/engine';
import { GlassTabs } from '@/components/liquid-glass';
import { useBeside } from '@/engine/useBeside';
import { figuresOf, minutesInWords, type Figure } from '@/explain/figures';
import { configOf, hoursInBed, withGroup, type Setup } from '@/session/setup';
import { useFirst } from '@/session/levels';
import { Said, useSaid } from '@/ui/Hint';
import { Fold } from '@/ui/More';
import { radioKeys, radioStop } from '@/ui/radio-keys';
import { Sheet } from '@/ui/Sheet';
import {
  boardCleared,
  BY_HAND,
  NEURON_PRESETS,
  FIRM_WORDS,
  isBoardPlain,
  isNeuronPreset,
  levelOf,
  stopOf,
  STOPS,
  stripWords,
  withNeuronPreset
} from './neurons';
import { NOT_A_DIAGNOSIS } from './given';
import { NightRibbon } from './NightRibbon';

interface NeuronsSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
  /** The night on show, as the engine made it. Nothing, until it is made. */
  own: { stages: readonly Stage[]; score: Score } | null;
}

/** A figure of a night, by name. */
const figure = (figures: readonly Figure[], id: Figure['id']): Figure => figures.find((one) => one.id === id)!;

/** What a ribbon shows, in a sentence. */
function inWords(figures: readonly Figure[] | null, seconds: number): string {
  if (!figures) return 'being made';
  return `asleep ${figure(figures, 'asleep').shown} of ${minutesInWords(seconds / 60)} in bed, ${figure(figures, 'awakenings').shown} awakenings, the first REM sleep ${figure(figures, 'first-rem').shown.toLowerCase()} after falling asleep`;
}

/** The figure under a ribbon's name. */
const noteOf = (figures: readonly Figure[] | null): string | undefined =>
  figures ? `asleep ${figure(figures, 'asleep').shown}` : undefined;

const at = (events: readonly UserEvent[]): number[] => events.map((event) => event.at);

export function NeuronsSheet({ open, onClose, setup, onChange, own }: NeuronsSheetProps) {
  const config = useMemo(() => configOf(setup), [setup]);
  const courses = useMemo(() => groupsOf(config), [config]);
  const seconds = hoursInBed(setup.night) * 3600;
  const plain = isBoardPlain(setup);
  // The same night with every group as it is: made only while the sheet is open and something on the board is set.
  // Its configuration stays the same object until that night differs.
  const wanted = open && !plain ? JSON.stringify(configOf(boardCleared(setup))) : null;
  const other = useMemo(() => (wanted === null ? null : (JSON.parse(wanted) as NightConfig)), [wanted]);
  const beside = useBeside(other);
  const made = beside.status === 'ready' ? beside.night : null;
  const ownFigures = useMemo(() => (own ? figuresOf(own.score) : null), [own]);
  const otherFigures = useMemo(() => (made ? figuresOf(made.score) : null), [made]);
  const otherStages = useMemo(() => (made ? made.view.timeline().stages : null), [made]);
  const preset = NEURON_PRESETS.find((one) => isNeuronPreset(setup, one));
  // The five strips are folded away for a beginner, who has the nights to start from; set or in reach, they are open.
  const inReach = useFirst('more');
  const chosen = useSaid({
    words: preset ? preset.about : BY_HAND,
    about: 'About this night to start from',
    look: 'mt-2 text-label text-fg-2',
    name: 'neurons-about'
  });
  return (
    // That it is a teaching model is said wherever the board is, and that it is no diagnosis; what it
    // leaves out, behind the question mark beside its name.
    <Sheet
      open={open}
      onClose={onClose}
      title="Neurons"
      about="A teaching model of five groups of neurons that hold sleep on and off."
      stays
      note={
        <>
          <span className="block">Turn one down or up, and the night is made again.</span>
          <span className="mt-2 block" data-teaching-model="">
            {TEACHING_MODEL} Not on this board: {MISSING.map((one) => one.name.replace(/^The /, 'the ')).join('; ')}.
          </span>
        </>
      }
    >
      <div className="flex items-start gap-1">
        <div role="radiogroup" aria-label="Nights to start from" className="flex flex-1 flex-wrap gap-1.5" onKeyDown={radioKeys}>
          {NEURON_PRESETS.map((preset, index) => {
            const chosen = isNeuronPreset(setup, preset);
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={chosen}
                tabIndex={radioStop(
                  chosen,
                  index === 0,
                  NEURON_PRESETS.some((one) => isNeuronPreset(setup, one))
                )}
                data-neurons-preset={preset.id}
                onClick={() => onChange(withNeuronPreset(setup, preset))}
                className={`h-11 rounded-full px-4 text-small font-medium ${chosen ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
        {chosen.hint && <span className="flex h-11 shrink-0 items-center">{chosen.hint}</span>}
      </div>
      {chosen.line}

      <div className="mt-2" data-neurons-ribbons="">
        <NightRibbon
          name="This night"
          note={noteOf(ownFigures)}
          stages={own?.stages ?? null}
          marks={at(setup.events)}
          seconds={seconds}
          said={inWords(ownFigures, seconds)}
        />
        {/* With nothing on the board set, the night on show is the night with every group as it is. */}
        {!plain && (
          <NightRibbon
            name="As it is"
            note={noteOf(otherFigures)}
            stages={otherStages}
            marks={at(setup.events)}
            seconds={seconds}
            said={`the same night with every group as a healthy sleeper has it, ${inWords(otherFigures, seconds)}`}
          />
        )}
      </div>
      {beside.status === 'failed' && (
        <div
          role="alert"
          className="mt-2 flex flex-wrap items-center gap-3 rounded-tile bg-tile p-3 text-small text-fg"
          data-neurons-failed=""
        >
          <span className="min-w-[200px] flex-1">The night to set it beside could not be made: {beside.message}</span>
          <button type="button" onClick={beside.again} className="h-11 rounded-full bg-track px-4 font-medium hover:bg-track-raised">
            Try again
          </button>
        </div>
      )}

      <Fold title="The five groups" set={Object.keys(setup.groups).length} opens={inReach}>
        {GROUPS.map((group) => {
          const course = courses[group.id];
          const set = course.set(0);
          return (
            <Said
              key={group.id}
              words={stripWords(group, course, seconds)}
              about={`About ${group.name}`}
              look="mt-1 text-label text-fg-2"
              name="strip-says"
            >
              {(hint, line) => (
                <div
                  className="border-t border-line-subtle py-2.5 first:border-t-0"
                  data-group={group.id}
                  data-level={course.level(0)}
                  data-level-end={course.level(Math.max(0, seconds - 1))}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <div className="flex min-w-[140px] flex-1 flex-wrap items-center gap-x-1">
                      <span className="text-body font-medium text-fg">{group.name}</span>
                      {hint}
                      <span className="ml-1 text-label text-fg-2" title="How firm what is said of this group is">
                        <span className="sr-only">How firm what is said of it is: </span>
                        {FIRM_WORDS[group.firm]}
                      </span>
                    </div>
                    <GlassTabs
                      aria-label={`${group.name}: how much of it`}
                      options={STOPS}
                      value={stopOf(set)}
                      onValueChange={(stop) => onChange(withGroup(setup, group.id satisfies GroupId, levelOf(stop)))}
                      size="lg"
                    />
                  </div>
                  {line}
                </div>
              )}
            </Said>
          );
        })}
        <Fold title="What each strip stands on" set={0}>
          <dl className="pb-1">
            {GROUPS.map((group) => (
              <div key={group.id} className="border-t border-line-subtle py-2.5 first:border-t-0" data-group-about={group.id}>
                <dt className="text-body font-medium text-fg">
                  {group.name}
                  <span className="ml-2 text-label font-normal text-fg-2">
                    {group.transmitter}; {group.place}
                  </span>
                </dt>
                <dd className="mt-1 text-label text-fg-2">
                  <p>
                    <span className="font-medium text-fg-soft">{FIRM_WORDS[group.firm]}.</span> {group.doubt}
                  </p>
                  {/* Each source is a row to press, as tall as a finger needs. */}
                  <ul className="mt-1">
                    {group.sources.map((source) => (
                      <li key={source.url}>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex min-h-11 items-center py-1 text-fg-soft underline underline-offset-2 hover:text-fg"
                        >
                          {source.citation}
                        </a>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </Fold>
      </Fold>

      <p className="border-t border-line-subtle pt-2.5 text-label text-fg-2" data-not-a-diagnosis="">
        {NOT_A_DIAGNOSIS}
      </p>
    </Sheet>
  );
}
