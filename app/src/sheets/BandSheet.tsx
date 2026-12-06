// The Band sheet: what the night is recorded with. Every device hears the same night; they differ
// in where they listen and in what their electronics let through.
import { CATALOGUE } from '@remulator/engine';
import { withDevice, type Setup } from '@/session/setup';
import { Sheet } from '@/ui/Sheet';

interface BandSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
}

/** What each device is, in a line. What it says a device shows or misses is checked by the engine's own tests. */
const ABOUT: Readonly<Record<string, string>> = {
  psg: 'The full recording of a sleep laboratory: the brain at six places, the eyes, the chin, the heart, breathing, oxygen and the legs.',
  'forehead-4':
    'Two dry electrodes on the forehead and one behind each ear. Slow waves and eye movements show well; spindles barely reach the forehead.',
  'frontal-2': 'Two channels from the sides of the forehead, on a patch of gel. Good for slow waves and for the eye movements of REM.',
  'dry-headband': 'Dry electrodes at the front and at the back, read from one to the other: a long reach across the head.',
  'saline-14': 'Fourteen channels over the whole head, on felts wet with salt water, sampled half as often as the others.'
};

export function BandSheet({ open, onClose, setup, onChange }: BandSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Band"
      about="What the night is recorded with. The night stays the same; only what is heard of it changes."
    >
      <div role="radiogroup" aria-label="The devices" className="grid grid-cols-1 gap-2">
        {CATALOGUE.map((device) => {
          const chosen = device.id === setup.deviceId;
          const rate = device.channels[0]!.rate;
          return (
            <button
              key={device.id}
              type="button"
              role="radio"
              aria-checked={chosen}
              data-device={device.id}
              onClick={() => onChange(withDevice(setup, device.id))}
              className={`flex flex-col rounded-tile border p-3 text-left ${chosen ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-body font-medium text-fg">{device.name}</span>
                <span className="shrink-0 text-small text-fg-2 tabular-nums">
                  {device.channels.length} channels · {rate} Hz
                </span>
              </span>
              <span className="mt-1 text-label text-fg-2">{ABOUT[device.id]}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
