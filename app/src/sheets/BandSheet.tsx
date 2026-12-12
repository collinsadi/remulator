// The Band sheet: what the night is recorded with, and how it is worn. Every device hears the same
// night; they differ in where they listen, in what their electronics let through, and in how well
// they touch the head.
import { castMember, CATALOGUE, deviceById, SIZES, sizeFor, type ElectrodeContact } from '@remulator/engine';
import { Armchair, Check } from 'lucide-react';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { GlassTabs } from '@/components/liquid-glass';
import { ELECTRODES } from '@/explain/electrodes';
import { answerTo, resistance } from '@/learn/askable';
import { useFirst } from '@/session/levels';
import { FIT_LIMITS, WORN_AS, withDevice, withFit, wornAs, type Setup, type WornAs } from '@/session/setup';
import { FIT_STEPS } from '@/session/settings';
import { PickRow, Row, SliderRow } from '@/ui/controls';
import { useSaid } from '@/ui/Hint';
import { More } from '@/ui/More';
import { radioKeys, radioStop } from '@/ui/radio-keys';
import { Sheet } from '@/ui/Sheet';

interface BandSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
  /** How each electrode of the band touches the head, and the time of night that is. Null while there is no night. */
  contact: { at: string; electrodes: readonly ElectrodeContact[] } | null;
  /** Goes to the fitting room, where the band is seen on a sleeper who sits awake. Left out where there is no going there. */
  onFittingRoom?: () => void;
}

type Part = 'which' | 'worn';
const PARTS: readonly { value: Part; label: string }[] = [
  { value: 'which', label: 'Which band' },
  { value: 'worn', label: 'How it is worn' }
];

/** The three ways a band is worn, as a beginner is offered them. */
const WAYS: readonly { value: WornAs; label: string }[] = [
  { value: 'well', label: 'Worn well' },
  { value: 'loose', label: 'A little loose' },
  { value: 'badly', label: 'Worn badly' }
];

const STATE_WORDS: Readonly<Record<ElectrodeContact['state'], string>> = { good: 'Good', fair: 'Fair', poor: 'Poor', off: 'Off' };
const STATES: readonly ElectrodeContact['state'][] = ['good', 'fair', 'poor', 'off'];

/** How tight a band is worn, in a word. */
const tightness = (tension: number): string => (tension < 0.35 ? 'Loose' : tension > 0.65 ? 'Tight' : 'As designed');
/** An angle away from where the band was designed to sit, with the way it goes. */
const angle = (degrees: number, positive: string, negative: string): string =>
  degrees === 0 ? 'As designed' : `${Math.abs(degrees)}° ${degrees > 0 ? positive : negative}`;

export function BandSheet({ open, onClose, setup, onChange, contact, onFittingRoom }: BandSheetProps) {
  const [part, setPart] = useState<Part>('which');
  const device = deviceById(setup.deviceId);
  const electrodes = useSaid({ words: ELECTRODES[device.electrode], about: `About ${device.name}`, look: 'mt-1 text-label text-fg-2' });
  // A laboratory's cups are glued on: there is nothing about how they are worn to change.
  const worn = device.electrode !== 'gel-cup';
  const { fit } = setup;
  const fits = sizeFor(setup.profile.headCircumferenceCm);

  const fitAs = useFirst('fit');
  // Each electrode's contact, and the four numbers of how the band is worn.
  const details = (
    <>
      {contact && (
        <div className="mt-3 mb-1 rounded-tile border border-line bg-tile p-3">
          <h3 className="text-body font-medium text-fg">
            Electrode contact at <span className="tabular-nums">{contact.at}</span>
          </h3>
          <ul className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1 text-small sm:grid-cols-3" data-contacts="">
            {contact.electrodes.map((one) => (
              <li key={one.place} className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-fg">{one.place}</span>
                <span className={one.state === 'good' ? 'text-fg-2' : 'font-medium text-fg'}>
                  {STATE_WORDS[one.state]} · {resistance(one.kohm)}
                </span>
              </li>
            ))}
          </ul>
          {/* What each word on show means, and what the number is: said here, where they stand. */}
          <dl className="mt-3 space-y-1.5 border-t border-line pt-2.5 text-label text-fg-2" data-contact-words="">
            {STATES.filter((state) => contact.electrodes.some((one) => one.state === state)).map((state) => (
              <div key={state}>
                <dt className="inline font-medium text-fg-soft">{STATE_WORDS[state]}. </dt>
                <dd className="inline">{answerTo({ about: 'contact', state }).what}</dd>
              </div>
            ))}
            <div>
              <dt className="inline font-medium text-fg-soft">kΩ, MΩ. </dt>
              <dd className="inline">{answerTo({ about: 'unit', unit: 'kohm' }).what}</dd>
            </div>
          </dl>
        </div>
      )}

      {worn && (
        <div>
          <PickRow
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
            step={FIT_STEPS.tension}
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
          <SliderRow
            label="Tilted"
            does="Tilted back, the front of the band rises toward the hair as its back slides down the head."
            value={fit.tiltDeg}
            shown={angle(fit.tiltDeg, 'back', 'forward')}
            min={FIT_LIMITS.tiltDeg[0]}
            max={FIT_LIMITS.tiltDeg[1]}
            onChange={(tiltDeg) => onChange(withFit(setup, { tiltDeg }))}
          />
        </div>
      )}
    </>
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Band"
      about="What the night is recorded with. The night stays the same; only what the band picks up of it changes."
    >
      <div className="mb-3 flex">
        <GlassTabs aria-label="What the sheet shows" options={PARTS} value={part} onValueChange={setPart} size="lg" />
      </div>

      {part === 'which' ? (
        <div role="radiogroup" aria-label="The devices" className="grid grid-cols-1 gap-2" onKeyDown={radioKeys}>
          {CATALOGUE.map((one, index) => {
            const chosen = one.id === setup.deviceId;
            const rate = one.channels[0]!.rate;
            return (
              <button
                key={one.id}
                type="button"
                role="radio"
                aria-checked={chosen}
                tabIndex={radioStop(
                  chosen,
                  index === 0,
                  CATALOGUE.some((device) => device.id === setup.deviceId)
                )}
                data-device={one.id}
                onClick={() => onChange(withDevice(setup, one.id))}
                className={`flex flex-col rounded-tile border p-3 text-left ${chosen ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-body font-medium text-fg">
                    {one.name}
                    {chosen && <Check aria-hidden className="size-4 text-accent" strokeWidth={2.5} />}
                  </span>
                  {/* A name that already says how many channels is not told again. */}
                  <span className="shrink-0 text-small text-fg-2 tabular-nums">
                    {/channels/.test(one.name) ? '' : `${one.channels.length} channels · `}
                    {rate} Hz
                  </span>
                </span>
                {/* What a device is comes from its own file. What it says a device shows or misses, the engine's tests hold it to. */}
                <span className="mt-1 text-label text-fg-2">{one.about}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div data-fit="">
          <div className="mb-2">
            <div className="flex items-center gap-1">
              <h3 className="text-body font-medium text-fg">{device.name}</h3>
              {electrodes.hint}
            </div>
            {electrodes.line}
          </div>

          {/* A beginner is given three ways a band is worn, in words, and has its numbers and each electrode's contact under "More". An expert has them at once. */}
          {fitAs === 'words' ? (
            <>
              {worn && (
                <PickRow<WornAs>
                  label="The fit"
                  does="A band that is loose, or that sits high and tilted, touches the skin less well: the traces get noisier, and an electrode that lifts off goes flat."
                  value={wornAs(fit, fits) ?? ('' as WornAs)}
                  options={WAYS}
                  onChange={(way) => onChange(withFit(setup, { size: fits, ...WORN_AS[way] }))}
                />
              )}
              <More>{details}</More>
            </>
          ) : (
            details
          )}
          {/* The fitting room is where a band is seen on the head it is worn on, by one who sits awake and does what is asked. */}
          {onFittingRoom && (
            <Row
              label="The fitting room"
              does={`${castMember(setup.sleeperId).name} sits up, awake, with this on, and does what a laboratory asks before a study: closes their eyes, looks left and right, blinks, clenches their jaw. The night waits where it is.`}
            >
              <button
                type="button"
                data-action="fitting-room"
                onClick={onFittingRoom}
                className="flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium whitespace-nowrap text-fg hover:bg-track-raised"
              >
                <Icon as={Armchair} />
                Go there
              </button>
            </Row>
          )}
        </div>
      )}
    </Sheet>
  );
}
