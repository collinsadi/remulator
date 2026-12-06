// The Band sheet: what the night is recorded with, and how it is worn. Every device hears the same
// night; they differ in where they listen, in what their electronics let through, and in how well
// they touch the head.
import { CATALOGUE, deviceById, SIZES, sizeFor, type Device, type ElectrodeContact } from '@remulator/engine';
import { useState } from 'react';
import { GlassTabs } from '@/components/liquid-glass';
import { FIT_LIMITS, withDevice, withFit, type Setup } from '@/session/setup';
import { ChoiceRow, SliderRow } from '@/ui/controls';
import { More } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';

interface BandSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
  /** How each electrode of the band touches the head, and the time of night that is. Null while there is no night. */
  contact: { at: string; electrodes: readonly ElectrodeContact[] } | null;
}

type Part = 'which' | 'worn';
const PARTS: readonly { value: Part; label: string }[] = [
  { value: 'which', label: 'Which band' },
  { value: 'worn', label: 'How it is worn' }
];

/** What each device is, in a line. What it says a device shows or misses is checked by the engine's own tests. */
const ABOUT: Readonly<Record<string, string>> = {
  psg: 'The full recording of a sleep laboratory: the brain at six places, the eyes, the chin, the heart, breathing, oxygen and the legs.',
  'forehead-4':
    'Two dry electrodes on the forehead and one behind each ear. Slow waves and eye movements show well; spindles barely reach the forehead.',
  'frontal-2': 'Two channels from the sides of the forehead, on a patch of gel. Good for slow waves and for the eye movements of REM.',
  'dry-headband': 'Dry electrodes at the front and at the back, read from one to the other: a long reach across the head.',
  'saline-14': 'Fourteen channels over the whole head, on felts wet with salt water, sampled half as often as the others.'
};

/** What a device's electrodes are, and what that means for a night. Each line is a property the engine's tests hold it to. */
const ELECTRODES: Readonly<Record<Device['electrode'], string>> = {
  'gel-cup':
    'Cups of gel, glued on by a technologist. They touch the skin well and stay as they were placed all night, so nothing about how a band is worn applies.',
  hydrogel: 'Sticky patches of gel on bare skin. They touch well from the first minute and hold through the night.',
  'saline-felt':
    'Felts wet with salt water. They touch well while they are wet, and they dry: within the hour less well, and by morning not at all.',
  'dry-fabric':
    'Dry fabric, with no gel. It needs some minutes for the skin to warm under it, settles again each time the sleeper turns over, and touches poorly through hair.',
  'dry-pins':
    'Dry, soft pins that reach between the hairs. They need some minutes to settle, and again each time the sleeper turns over; hair troubles them less than it does fabric.'
};

const STATE_WORDS: Readonly<Record<ElectrodeContact['state'], string>> = { good: 'Good', fair: 'Fair', poor: 'Poor', off: 'Off' };

/** How tight a band is worn, in a word. */
const tightness = (tension: number): string => (tension < 0.35 ? 'Loose' : tension > 0.65 ? 'Tight' : 'As designed');
/** An angle away from where the band was designed to sit, with the way it goes. */
const angle = (degrees: number, positive: string, negative: string): string =>
  degrees === 0 ? 'As designed' : `${Math.abs(degrees)}° ${degrees > 0 ? positive : negative}`;

export function BandSheet({ open, onClose, setup, onChange, contact }: BandSheetProps) {
  const [part, setPart] = useState<Part>('which');
  const device = deviceById(setup.deviceId);
  // A laboratory's cups are glued on: there is nothing about how they are worn to change.
  const worn = device.electrode !== 'gel-cup';
  const { fit } = setup;
  const fits = sizeFor(setup.profile.headCircumferenceCm);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Band"
      about="What the night is recorded with. The night stays the same; only what is heard of it changes."
    >
      <div className="mb-3 flex">
        <GlassTabs aria-label="What the sheet shows" options={PARTS} value={part} onValueChange={setPart} size="lg" />
      </div>

      {part === 'which' ? (
        <div role="radiogroup" aria-label="The devices" className="grid grid-cols-1 gap-2">
          {CATALOGUE.map((one) => {
            const chosen = one.id === setup.deviceId;
            const rate = one.channels[0]!.rate;
            return (
              <button
                key={one.id}
                type="button"
                role="radio"
                aria-checked={chosen}
                data-device={one.id}
                onClick={() => onChange(withDevice(setup, one.id))}
                className={`flex flex-col rounded-tile border p-3 text-left ${chosen ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-body font-medium text-fg">{one.name}</span>
                  <span className="shrink-0 text-small text-fg-2 tabular-nums">
                    {one.channels.length} channels · {rate} Hz
                  </span>
                </span>
                <span className="mt-1 text-label text-fg-2">{ABOUT[one.id]}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div data-fit="">
          <h3 className="text-body font-medium text-fg">{device.name}</h3>
          <p className="mt-1 mb-2 text-label text-fg-2">{ELECTRODES[device.electrode]}</p>

          {contact && (
            <div className="mt-3 mb-1 rounded-tile border border-line bg-tile p-3">
              <h3 className="text-body font-medium text-fg">
                How it touches the head at <span className="tabular-nums">{contact.at}</span>
              </h3>
              <ul className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1 text-small sm:grid-cols-3" data-contacts="">
                {contact.electrodes.map((one) => (
                  <li key={one.place} className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-fg">{one.place}</span>
                    <span className={one.state === 'good' ? 'text-fg-2' : one.state === 'off' ? 'text-fg' : 'text-amber-text'}>
                      {STATE_WORDS[one.state]} · {one.kohm >= 1000 ? `${(one.kohm / 1000).toFixed(1)} MΩ` : `${Math.round(one.kohm)} kΩ`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {worn && (
            <div>
              <ChoiceRow
                label="Size"
                does={`A band made for a smaller head sits tighter. This head measures ${setup.profile.headCircumferenceCm} cm around: size ${fits} is made for it.`}
                value={fit.size}
                options={SIZES.map((size) => ({ value: size, label: size }))}
                onChange={(size) => onChange(withFit(setup, { size }))}
              />
              <SliderRow
                label="How tight"
                does="A loose band touches the skin less well: more noise, more mains hum, and a line that wanders."
                value={fit.tension}
                shown={tightness(fit.tension)}
                min={FIT_LIMITS.tension[0]}
                max={FIT_LIMITS.tension[1]}
                step={0.05}
                onChange={(tension) => onChange(withFit(setup, { tension }))}
              />
              <SliderRow
                label="Higher on the head"
                does="Above its designed place, the electrodes of the forehead ride up into the hair."
                value={fit.heightMm}
                shown={fit.heightMm === 0 ? 'As designed' : `${fit.heightMm} mm`}
                min={FIT_LIMITS.heightMm[0]}
                max={FIT_LIMITS.heightMm[1]}
                onChange={(heightMm) => onChange(withFit(setup, { heightMm }))}
              />
              <More>
                <SliderRow
                  label="Tilted"
                  does="Tilted back, the front of the band rises toward the hair as its back slides down the head."
                  value={fit.tiltDeg}
                  shown={angle(fit.tiltDeg, 'back', 'forward')}
                  min={FIT_LIMITS.tiltDeg[0]}
                  max={FIT_LIMITS.tiltDeg[1]}
                  onChange={(tiltDeg) => onChange(withFit(setup, { tiltDeg }))}
                />
                <SliderRow
                  label="Turned"
                  does="Turned about the head, every electrode listens from a little to one side of its place."
                  value={fit.turnDeg}
                  shown={angle(fit.turnDeg, 'to the left', 'to the right')}
                  min={FIT_LIMITS.turnDeg[0]}
                  max={FIT_LIMITS.turnDeg[1]}
                  onChange={(turnDeg) => onChange(withFit(setup, { turnDeg }))}
                />
              </More>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
