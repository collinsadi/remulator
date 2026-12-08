// The Night sheet: when the sleeper goes to bed and gets up, and in what state. Presets come
// first; each is only a set of the same settings that can be changed below it.
import { Check, Dice5 } from 'lucide-react';
import type { NightSetup } from '@remulator/engine';
import { Icon } from '@/components/Icon';
import { hoursInBed, ORDINARY_NIGHT, withNight, withSeed, type Setup } from '@/session/setup';
import { ChoiceRow, Row, SliderRow } from '@/ui/controls';
import { useFirst } from '@/session/levels';
import { More } from '@/ui/More';
import { radioKeys, radioStop } from '@/ui/radio-keys';
import { Sheet } from '@/ui/Sheet';

interface NightSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
  /** A whole number no night has been given yet, for another night of the same sleeper. */
  freshSeed(): number;
}

interface Preset {
  id: string;
  name: string;
  about: string;
  night: Partial<NightSetup>;
}

const PRESETS: readonly Preset[] = [
  { id: 'ordinary', name: 'An ordinary night', about: 'Eleven to seven, after a normal day.', night: ORDINARY_NIGHT },
  {
    id: 'short',
    name: 'A short night',
    about: 'To bed late, up early: five and a half hours.',
    night: { ...ORDINARY_NIGHT, bedtime: '00:30', alarm: '06:00' }
  },
  {
    id: 'recovery',
    name: 'After a night without sleep',
    about: 'A whole night of sleep owed: sleep comes fast and goes deep.',
    night: { ...ORDINARY_NIGHT, bedtime: '22:00', alarm: '08:00', sleepDebtHours: 24 }
  }
];

const POSITIONS = [
  { value: 'back', label: 'Back' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'front', label: 'Front' }
] as const;

const TIME = 'h-11 rounded-full border border-line bg-track px-4 text-body text-fg tabular-nums [color-scheme:dark]';

const isPreset = (night: NightSetup, preset: Preset): boolean =>
  (Object.keys(preset.night) as (keyof NightSetup)[]).every((key) => JSON.stringify(night[key]) === JSON.stringify(preset.night[key]));

export function NightSheet({ open, onClose, setup, onChange, freshSeed }: NightSheetProps) {
  const { night } = setup;
  const hours = hoursInBed(night);
  // The number that makes the night: among the first rows for an expert, and under "More" for a beginner.
  const numberFirst = useFirst('number');
  const number = (
    <Row label="Night number" does="The number that makes this night. The same number, sleeper and settings always give the same night.">
      <input
        type="number"
        aria-label="Night number"
        min={0}
        max={4294967295}
        className={`${TIME} w-[140px]`}
        value={setup.seed}
        onChange={(event) => event.target.value !== '' && onChange(withSeed(setup, Number(event.target.value)))}
      />
    </Row>
  );
  return (
    <Sheet open={open} onClose={onClose} title="Night" about="When the sleeper goes to bed and gets up, and what came before.">
      <div role="radiogroup" aria-label="Nights to start from" className="grid grid-cols-1 gap-2 sm:grid-cols-3" onKeyDown={radioKeys}>
        {PRESETS.map((preset, index) => {
          const chosen = isPreset(night, preset);
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={chosen}
              tabIndex={radioStop(
                chosen,
                index === 0,
                PRESETS.some((one) => isPreset(night, one))
              )}
              data-night={preset.id}
              onClick={() => onChange(withNight(setup, preset.night))}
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
        <Row label="Lights out" does="When the sleeper goes to bed. Sleep comes sooner at the hour the body clock expects it.">
          <input
            type="time"
            aria-label="Lights out"
            className={TIME}
            value={night.bedtime}
            onChange={(event) => event.target.value && onChange(withNight(setup, { bedtime: event.target.value }))}
          />
        </Row>
        <Row label="Alarm" does={`When the recording ends: ${hours} hours in bed. The long REM periods come toward morning.`}>
          <input
            type="time"
            aria-label="Alarm"
            className={TIME}
            value={night.alarm}
            onChange={(event) => event.target.value && onChange(withNight(setup, { alarm: event.target.value }))}
          />
        </Row>
        <Row label="Another night" does="The same sleeper and the same settings, on a different night. No two nights are alike.">
          <button
            type="button"
            onClick={() => onChange(withSeed(setup, freshSeed()))}
            className="flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
          >
            <Icon as={Dice5} />
            Make another
          </button>
        </Row>
        {numberFirst && number}
        <More>
          <SliderRow
            label="Sleep owed"
            does="Hours awake beyond a normal day. More of them bring sleep on faster and make the first hours deeper."
            value={night.sleepDebtHours}
            shown={night.sleepDebtHours === 0 ? 'None' : `${night.sleepDebtHours} hours`}
            min={0}
            max={36}
            onChange={(sleepDebtHours) => onChange(withNight(setup, { sleepDebtHours }))}
          />
          <ChoiceRow
            label="Falls asleep on"
            does="How the sleeper lies at lights-out. They turn a few times in the night."
            value={night.startingPosition === 'upright' ? 'back' : night.startingPosition}
            options={POSITIONS}
            onChange={(startingPosition) => onChange(withNight(setup, { startingPosition }))}
          />
          {!numberFirst && number}
        </More>
      </div>
    </Sheet>
  );
}
