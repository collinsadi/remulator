// The Sleeper sheet: whose night it is. One of six to start from, and then their traits, each
// with a line that says what it does to the night.
import { castMember, type SleeperProfile } from '@remulator/engine';
import { isChanged, withProfile, withSleeper, type Setup } from '@/session/setup';
import { ChoiceRow, PickRow, SliderRow } from '@/ui/controls';
import { More } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';
import { SleeperCards } from './SleeperCards';

interface SleeperSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
}

const SEXES = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' }
] as const;
const HAIR: readonly { value: SleeperProfile['hair']['style']; label: string }[] = [
  { value: 'shaved', label: 'Shaved' },
  { value: 'short-crop', label: 'Cropped' },
  { value: 'loose', label: 'Loose' },
  { value: 'braids', label: 'Braids' },
  { value: 'cornrows', label: 'Cornrows' },
  { value: 'locs', label: 'Locs' }
];

/** How a body clock that runs early or late is said. */
function clockWords(hours: number): string {
  if (hours === 0) return 'As most people';
  const size = Math.abs(hours);
  const amount = size === 1 ? '1 hour' : `${size} hours`;
  return `${amount} ${hours > 0 ? 'late' : 'early'}`;
}

export function SleeperSheet({ open, onClose, setup, onChange }: SleeperSheetProps) {
  const { profile } = setup;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Sleeper"
      about="Whose night it is. Start from one of the six, then change anything about them."
    >
      <SleeperCards chosen={setup.sleeperId} onChoose={(id) => onChange(withSleeper(setup, id))} />

      <div className="mt-2">
        <SliderRow
          label="Age"
          does="With age deep sleep thins, slow waves and spindles shrink, and the night breaks up more."
          value={profile.age}
          shown={`${profile.age} years`}
          min={18}
          max={85}
          onChange={(age) => onChange(withProfile(setup, { age }))}
        />
        <More>
          <ChoiceRow
            label="Sex"
            does="Women have slightly larger slow waves and a few more spindles."
            value={profile.sex}
            options={SEXES}
            onChange={(sex) => onChange(withProfile(setup, { sex }))}
          />
          <SliderRow
            label="Head size"
            does="The distance round the head. It sets how far apart the electrodes sit."
            value={profile.headCircumferenceCm}
            shown={`${profile.headCircumferenceCm} cm`}
            min={52}
            max={62}
            step={0.5}
            onChange={(headCircumferenceCm) => onChange(withProfile(setup, { headCircumferenceCm }))}
          />
          <SliderRow
            label="Body clock"
            does="How much later or earlier than most people's this sleeper's clock runs. With a late clock, sleep comes later at the same bedtime."
            value={profile.chronotypeHours}
            shown={clockWords(profile.chronotypeHours)}
            min={-2}
            max={2}
            step={0.25}
            onChange={(chronotypeHours) => onChange(withProfile(setup, { chronotypeHours }))}
          />
          <PickRow
            label="Hair"
            does="How the hair is worn. The night is the same whatever it is; what changes is how well a band's electrodes reach the scalp."
            value={profile.hair.style}
            options={HAIR}
            onChange={(style) => onChange(withProfile(setup, { hair: { ...profile.hair, style } }))}
          />
        </More>
        {isChanged(setup) && (
          <p className="mt-3 flex items-center justify-between gap-3 rounded-tile bg-tile px-3 py-2 text-small text-fg-2">
            <span>These are no longer {castMember(setup.sleeperId).name}'s own traits.</span>
            <button
              type="button"
              onClick={() => onChange(withSleeper(setup, setup.sleeperId))}
              className="h-11 shrink-0 rounded-full bg-track px-4 font-medium text-fg hover:bg-track-raised sm:h-10"
            >
              Put them back
            </button>
          </p>
        )}
      </div>
    </Sheet>
  );
}
