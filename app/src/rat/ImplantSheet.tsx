// The Implant sheet on a rat's bench: what records the day. Screws in the skull and wires in the neck, read through a
// cable or by radio: what each channel is, and what a cable adds to them.
import { RAT_IMPLANTS } from '@remulator/engine/rat';
import { SOURCE } from '@/lib/site';
import { PickRow } from '@/ui/controls';
import { Aside } from '@/ui/Hint';
import { Sheet } from '@/ui/Sheet';

interface ImplantSheetProps {
  open: boolean;
  onClose(): void;
  /** The implant's id. */
  implant: string;
  onChange(implant: string): void;
}

const IMPLANTS = Object.values(RAT_IMPLANTS).map((one) => ({ value: one.id, label: one.name }));
const LINK = 'inline-flex min-h-11 items-center text-small text-fg-soft underline underline-offset-2 hover:text-fg';
const DEVICES_PAGE = `${SOURCE}/blob/main/docs/science/devices.md`;

const OVER: Readonly<Record<string, string>> = {
  frontal: 'the frontal cortex',
  parietal: 'the parietal cortex',
  neck: 'the muscles of the neck'
};

export function ImplantSheet({ open, onClose, implant, onChange }: ImplantSheetProps) {
  const chosen = RAT_IMPLANTS[implant]!;
  const cable = chosen.facts.find((fact) => fact.about === 'What the cable does');
  return (
    <Sheet open={open} onClose={onClose} title="Implant" about="What records the day: screws in the skull and wires in the neck.">
      <PickRow
        label="Recorded through"
        does="Every implant hears the same day. They differ in where the screws are, in what each is read against, and in how the signals leave the rat."
        value={implant}
        options={IMPLANTS}
        onChange={onChange}
      />
      <Aside look="pt-1 pb-2 text-label text-fg-2" more={chosen.about} about={`About ${chosen.name}`} name="implant-about">
        {chosen.link === 'tether' ? 'Wired to the amplifier by a cable.' : 'Sends by radio, with no cable.'}
      </Aside>
      <ul aria-label="Its channels" className="flex flex-col border-t border-line-subtle" data-implant-channels="">
        {chosen.channels.map((channel) => (
          <li
            key={channel.label}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-line-subtle py-2.5"
          >
            <span className="text-body font-medium text-fg">{channel.label}</span>
            <span className="text-small text-fg-2 tabular-nums">
              {channel.kind === 'eeg' ? 'EEG' : 'EMG'} of {OVER[channel.source] ?? channel.source}
              {channel.minus ? `, against ${OVER[channel.minus]}` : ''}; {channel.highPassHz} to {channel.lowPassHz} Hz; ±{channel.range} µV
            </span>
          </li>
        ))}
      </ul>
      {cable ? (
        <Aside look="pt-2.5 text-label text-fg-2" more={cable.says} about="About the cable" name="implant-cable">
          A rat up and about tugs on its cable now and then.
        </Aside>
      ) : (
        <p className="pt-2.5 text-label text-fg-2">No cable, so nothing tugs on it.</p>
      )}
      <a href={DEVICES_PAGE} target="_blank" rel="noreferrer" className={LINK}>
        Where each figure comes from
      </a>
    </Sheet>
  );
}
