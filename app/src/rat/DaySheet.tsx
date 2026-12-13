// The Day sheet on a rat's bench: which day it is, and when its lights come on.
import { Dice5 } from 'lucide-react';
import { Icon } from '@/components/Icon';
import type { RatDaySetup } from '@/engine/rat-protocol';
import { Row } from '@/ui/controls';
import { Sheet } from '@/ui/Sheet';

interface DaySheetProps {
  open: boolean;
  onClose(): void;
  setup: RatDaySetup;
  onChange(setup: RatDaySetup): void;
}

const TIME = 'h-11 rounded-full border border-line bg-track px-4 text-body text-fg tabular-nums [color-scheme:dark]';
const BUTTON = 'flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised';
/** The day numbers there are: a whole number that fits in 32 bits. */
const LAST_DAY = 0xffffffff;

export function DaySheet({ open, onClose, setup, onChange }: DaySheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Day" about="Which day it is, and when the lights come on.">
      <Row label="Another day" does="The same rat, recorded the same way, on a different day. No two days are alike.">
        <button
          type="button"
          onClick={() => onChange({ ...setup, seed: (setup.seed + 1) % (LAST_DAY + 1) })}
          className={BUTTON}
          data-action="another-day"
        >
          <Icon as={Dice5} />
          Make another
        </button>
      </Row>
      <Row label="Day number" does="The number that makes this day. The same number and implant always give the same day.">
        <input
          type="number"
          aria-label="Day number"
          min={0}
          max={LAST_DAY}
          className={`${TIME} w-[140px]`}
          value={setup.seed}
          onChange={(event) => {
            const seed = Number(event.target.value);
            if (event.target.value !== '' && Number.isInteger(seed) && seed >= 0 && seed <= LAST_DAY) onChange({ ...setup, seed });
          }}
        />
      </Row>
      <Row label="Lights on" does="When the lights come on, by the clock. The day is counted from then: it moves the clock, not the rat.">
        <input
          type="time"
          aria-label="Lights on"
          className={TIME}
          value={setup.lightsOn}
          onChange={(event) => /^\d\d:\d\d$/.test(event.target.value) && onChange({ ...setup, lightsOn: event.target.value })}
        />
      </Row>
    </Sheet>
  );
}
