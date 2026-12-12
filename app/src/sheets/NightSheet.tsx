// The Night sheet: when the sleeper goes to bed and gets up, in what state, with what, and in what
// room. Presets come first; each is only a set of the same settings that can be changed below it.
import { ArrowRight, Check, CloudMoon, Columns2, Dice5, Download, ListChecks, Waypoints } from 'lucide-react';
import { Icon } from '@/components/Icon';
import {
  hoursInBed,
  ORDINARY_NIGHT,
  withCondition,
  withGiven,
  withMask,
  withNight,
  withOnly,
  withSeed,
  withSubstance,
  type Setup
} from '@/session/setup';
import { ChoiceRow, PickRow, Row, SliderRow, SwitchRow } from '@/ui/controls';
import { useFirst } from '@/session/levels';
import { POSITIONS, RANGES } from '@/session/settings';
import { Fold, More } from '@/ui/More';
import {
  CONDITION_WORDS,
  doseWords,
  isPreset,
  NOT_A_DIAGNOSIS,
  NOTHING,
  owedWords,
  PRESETS,
  SEVERITIES,
  severityWord,
  SUBSTANCE_WORDS
} from './given';
import { radioKeys, radioStop } from '@/ui/radio-keys';
import { Sheet } from '@/ui/Sheet';

interface NightSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
  /** A whole number no night has been given yet, for another night of the same sleeper. */
  freshSeed(): number;
  /** The night that follows the one on show, once that one is made: the same sleeper, with the sleep it leaves owing. */
  after?: Setup | undefined;
  /** Opens the sheet that puts this night beside another. */
  onBeside(): void;
  /** Opens the sheet of the groups of neurons. */
  onNeurons(): void;
  /** Opens the sheet of what the sleeper lives through in sleep. */
  onDreams(): void;
  /** Opens the sheet that scores the night by hand. */
  onScore(): void;
  /** Opens the sheet of the night as files. Left out while something in the night is kept out of sight. */
  onFiles?: (() => void) | undefined;
}

const TIME = 'h-11 rounded-full border border-line bg-track px-4 text-body text-fg tabular-nums [color-scheme:dark]';
const BUTTON = 'flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised';
/** The three words for a condition that is there. */
const SEVERE = SEVERITIES.filter((one) => one.severity > 0);

export function NightSheet({
  open,
  onClose,
  setup,
  onChange,
  freshSeed,
  after,
  onBeside,
  onNeurons,
  onDreams,
  onScore,
  onFiles
}: NightSheetProps) {
  const { night } = setup;
  const hours = hoursInBed(night);
  // The number that makes the night: among the first rows for an expert, and under "More" for a beginner.
  const numberFirst = useFirst('number');
  const number = (
    <Row label="Night number" does="The number that makes this night. The same number, sleeper and settings always give the same night.">
      <input
        type="number"
        aria-label="Night number"
        min={RANGES.nightNumber.from}
        max={RANGES.nightNumber.to}
        className={`${TIME} w-[140px]`}
        value={setup.seed}
        onChange={(event) => event.target.value !== '' && onChange(withSeed(setup, Number(event.target.value)))}
      />
    </Row>
  );
  // The first view sets one condition. Where several are set, under "More", it says so and leaves them be.
  const only = setup.conditions.length === 1 ? setup.conditions[0]! : null;
  const several = setup.conditions.length > 1;
  return (
    <Sheet open={open} onClose={onClose} title="Night" about="When the sleeper sleeps, what came before, and what the night is given.">
      <div role="radiogroup" aria-label="Nights to start from" className="grid grid-cols-1 gap-2 sm:grid-cols-3" onKeyDown={radioKeys}>
        {PRESETS.map((preset, index) => {
          const chosen = isPreset(setup, preset);
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={chosen}
              tabIndex={radioStop(
                chosen,
                index === 0,
                PRESETS.some((one) => isPreset(setup, one))
              )}
              data-night={preset.id}
              onClick={() => {
                const given = preset.given ?? NOTHING;
                onChange(withGiven(withNight(setup, preset.night), given.conditions, given.substances));
              }}
              className={`flex flex-col rounded-tile border p-3 text-left ${chosen ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
            >
              <span className="flex items-center gap-1.5 text-body font-medium text-fg">
                {preset.name}
                {chosen && <Check aria-hidden className="size-4 text-accent" strokeWidth={2.5} />}
              </span>
              <span className="mt-1 text-label text-fg-2">{preset.about}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-2">
        <Row label="Lights out" does="Bedtime. Sleep comes sooner at the hour the body clock expects it.">
          <input
            type="time"
            aria-label="Lights out"
            className={TIME}
            value={night.bedtime}
            onChange={(event) => event.target.value && onChange(withNight(setup, { bedtime: event.target.value }))}
          />
        </Row>
        <Row label="Alarm" does={`The recording ends: ${hours} hours in bed. REM sleep is longest near morning.`}>
          <input
            type="time"
            aria-label="Alarm"
            className={TIME}
            value={night.alarm}
            onChange={(event) => event.target.value && onChange(withNight(setup, { alarm: event.target.value }))}
          />
        </Row>
        <Row
          label="A condition"
          does={
            only
              ? CONDITION_WORDS.find((words) => words.id === only.id)!.does
              : several
                ? 'Several are set: each is under More.'
                : 'What the sleeper has. All of them are under More.'
          }
        >
          <select
            aria-label="A condition"
            data-condition=""
            className={`${TIME} max-w-full`}
            value={only ? only.id : several ? 'several' : 'none'}
            onChange={(event) => {
              const id = CONDITION_WORDS.find((words) => words.id === event.target.value)?.id;
              // One that is newly chosen is moderate; the one already set keeps how severe it is.
              onChange(withOnly(setup, id ?? null, id && id === only?.id ? only.severity : 2 / 3));
            }}
          >
            <option value="none">None</option>
            {several && (
              <option value="several" disabled>
                Several
              </option>
            )}
            {CONDITION_WORDS.map((words) => (
              <option key={words.id} value={words.id}>
                {words.name}
              </option>
            ))}
          </select>
        </Row>
        {only && (
          <ChoiceRow
            label="How severe"
            does="Mild, moderate or severe: how often it shows in the night, and how strongly."
            value={severityWord(only.severity) === 'none' ? 'mild' : severityWord(only.severity)}
            options={SEVERE}
            onChange={(word) => onChange(withCondition(setup, only.id, SEVERE.find((one) => one.value === word)!.severity))}
          />
        )}
        {/* Wherever a condition is named, the page says what it is. */}
        <p className="border-t border-line-subtle py-2.5 text-label text-fg-2" data-not-a-diagnosis="">
          {NOT_A_DIAGNOSIS}
        </p>
        {numberFirst && number}
        <More>
          <Row label="Another night" does="The same sleeper and the same settings, on a different night. No two nights are alike.">
            <button type="button" onClick={() => onChange(withSeed(setup, freshSeed()))} className={BUTTON}>
              <Icon as={Dice5} />
              Make another
            </button>
          </Row>
          {!numberFirst && number}
          <SliderRow
            label="Sleep owed"
            does="Hours awake beyond a normal day. More of them bring sleep on faster and make the first hours deeper."
            value={night.sleepDebtHours}
            shown={owedWords(night.sleepDebtHours)}
            min={RANGES.sleepOwedH.from}
            max={RANGES.sleepOwedH.to}
            onChange={(sleepDebtHours) => onChange(withNight(setup, { sleepDebtHours }))}
          />
          <Row
            label="The night after"
            does={
              after
                ? `The same sleeper, the night after this one, with the sleep this night leaves owing: ${owedWords(after.night.sleepDebtHours).toLowerCase()}.`
                : 'The same sleeper, the night after this one, with the sleep this night leaves owing. It can be gone to once this night is made.'
            }
          >
            <button
              type="button"
              disabled={!after}
              data-night-after=""
              onClick={() => after && onChange(after)}
              className={`${BUTTON} disabled:opacity-40`}
            >
              <Icon as={ArrowRight} />
              Go to it
            </button>
          </Row>
          <Row
            label="Side by side"
            does="This night beside another that differs in one thing: the mask, what it was given, the last thing done, a day."
          >
            <button type="button" data-open-beside="" onClick={onBeside} className={BUTTON}>
              <Icon as={Columns2} />
              Open
            </button>
          </Row>
          <Row label="Neurons" does="Five groups of neurons that hold a sleeper awake or asleep, each turned down or up: a teaching model.">
            <button type="button" data-open-neurons="" onClick={onNeurons} className={BUTTON}>
              <Icon as={Waypoints} />
              Open
            </button>
          </Row>
          <Row label="Dreams" does="What the sleeper lives through in sleep: wake them and ask, or put a question to a lucid dreamer.">
            <button type="button" data-open-dreams="" onClick={onDreams} className={BUTTON}>
              <Icon as={CloudMoon} />
              Open
            </button>
          </Row>
          <Row
            label="Score"
            does="This night scored by hand, a page of thirty seconds at a time, then graded against the stages the engine gave it."
          >
            <button type="button" data-open-score="" onClick={onScore} className={BUTTON}>
              <Icon as={ListChecks} />
              Open
            </button>
          </Row>
          {onFiles && (
            <Row
              label="Files"
              does="This night as files for another program: a recording as EDF+ or BDF+, the hypnogram and the events as tables, the scenario."
            >
              <button type="button" data-open-files="" onClick={onFiles} className={BUTTON}>
                <Icon as={Download} />
                Open
              </button>
            </Row>
          )}
          <ChoiceRow
            label="Falls asleep on"
            does="How the sleeper lies at lights-out. They turn a few times in the night."
            value={night.startingPosition === 'upright' ? 'back' : night.startingPosition}
            options={POSITIONS}
            onChange={(startingPosition) => onChange(withNight(setup, { startingPosition }))}
          />
          <Fold title="What the sleeper has" set={setup.conditions.length + (setup.mask ? 1 : 0)}>
            {CONDITION_WORDS.map((words) => (
              <PickRow
                key={words.id}
                label={words.name}
                does={words.does}
                value={severityWord(setup.conditions.find((one) => one.id === words.id)?.severity ?? 0)}
                options={SEVERITIES}
                onChange={(word) => onChange(withCondition(setup, words.id, SEVERITIES.find((one) => one.value === word)!.severity))}
              />
            ))}
            <SwitchRow
              label="A mask at night"
              does="Air under gentle pressure, worn from lights-out. It holds the throat open: a breath that would have stopped does not."
              checked={setup.mask}
              onChange={(mask) => onChange(withMask(setup, mask))}
            />
          </Fold>
          <Fold title="What was taken" set={setup.substances.length}>
            {SUBSTANCE_WORDS.map((words) => {
              const taken = setup.substances.find((one) => one.id === words.id);
              const dose = taken?.dose ?? 0;
              const at = taken?.takenAt ?? words.at;
              return (
                <div key={words.id} data-substance={words.id} className="border-t border-line-subtle first:border-t-0">
                  <SliderRow
                    label={words.name}
                    does={words.does}
                    value={dose}
                    shown={doseWords(words, dose)}
                    min={RANGES.dose.from}
                    max={words.daily ? RANGES.dailyDose.to : RANGES.dose.to}
                    onChange={(amount) => onChange(withSubstance(setup, words.id, amount, at))}
                  />
                  {dose > 0 && !words.daily && (
                    <Row
                      label={`${words.name}: taken at`}
                      does="The time of day. How much of it is left by the night depends on how long before."
                    >
                      <input
                        type="time"
                        aria-label={`${words.name}: taken at`}
                        className={TIME}
                        value={at}
                        onChange={(event) => event.target.value && onChange(withSubstance(setup, words.id, dose, event.target.value))}
                      />
                    </Row>
                  )}
                </div>
              );
            })}
          </Fold>
          <Fold
            title="The room"
            set={
              (night.room.noiseDb > ORDINARY_NIGHT.room.noiseDb ? 1 : 0) +
              (night.room.lightLux > 0 ? 1 : 0) +
              (night.room.temperatureC !== ORDINARY_NIGHT.room.temperatureC ? 1 : 0)
            }
          >
            <SliderRow
              label="Noise"
              does="A steady noise in the room. Over 35 dB it breaks sleep: more arousals, and more of them become awakenings."
              value={night.room.noiseDb}
              shown={night.room.noiseDb <= 35 ? `Quiet, ${night.room.noiseDb} dB` : `${night.room.noiseDb} dB`}
              min={RANGES.noiseDb.from}
              max={RANGES.noiseDb.to}
              step={RANGES.noiseDb.step}
              onChange={(noiseDb) => onChange(withNight(setup, { room: { ...night.room, noiseDb } }))}
            />
            <SliderRow
              label="Light"
              does="A light left on. Even a dim one lightens sleep: more arousals, and less deep sleep."
              value={night.room.lightLux}
              shown={night.room.lightLux === 0 ? 'Dark' : `${night.room.lightLux} lux`}
              min={RANGES.lightLux.from}
              max={RANGES.lightLux.to}
              step={RANGES.lightLux.step}
              onChange={(lightLux) => onChange(withNight(setup, { room: { ...night.room, lightLux } }))}
            />
            <SliderRow
              label="Warmth"
              does="How warm the room is. Over 24 degrees sleep is broken, with less deep sleep and less REM. A cool room, under bedding, changes nothing."
              value={night.room.temperatureC}
              shown={`${night.room.temperatureC} °C`}
              min={RANGES.warmthC.from}
              max={RANGES.warmthC.to}
              onChange={(temperatureC) => onChange(withNight(setup, { room: { ...night.room, temperatureC } }))}
            />
          </Fold>
        </More>
      </div>
    </Sheet>
  );
}
