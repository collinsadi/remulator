// The Sleeper sheet on a rat's bench: whose day it is. The six people stand above the rat, as they do on a person's
// bench, and choosing one puts a night of theirs on show in place of the day. Below, what this rat is, and how its day
// went, in the day's own numbers.
import { SleeperCards } from '@/sheets/SleeperCards';
import { SOURCE } from '@/lib/site';
import { Aside } from '@/ui/Hint';
import { Sheet } from '@/ui/Sheet';
import type { DayShares } from './shares';

interface RatSleeperSheetProps {
  open: boolean;
  onClose(): void;
  /** Puts a person's night on show in place of the day, with this sleeper. */
  onPerson(id: string): void;
  /** Of the day on show. Null while it is being made. */
  shares: DayShares | null;
}

const LINK = 'inline-flex min-h-11 items-center text-small text-fg-soft underline underline-offset-2 hover:text-fg';
export const RAT_PAGE = `${SOURCE}/blob/main/docs/science/rat.md`;

const percent = (share: number): string => `${Math.round(100 * share)} %`;

export function RatSleeperSheet({ open, onClose, onPerson, shares }: RatSleeperSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Sleeper"
      about="Whose day it is: a laboratory rat's. Or choose a person, for a night of theirs."
    >
      {/* Choosing a person leaves the rat's bench: the arrows only move between them, and Space or Enter chooses. */}
      <SleeperCards chosen="" arrows="move" onChoose={onPerson} rat={{ chosen: true, onChoose: onClose }} />
      <div className="mt-3 border-t border-line-subtle pt-3" data-this-rat="">
        <p className="text-body font-medium text-fg">This rat</p>
        <Aside
          look="mt-1 text-label text-fg-2"
          more="A rat sleeps about half of the day, in hundreds of short bouts, most of them while the lights are on. It has no one long sleep to call a night, so its day is counted from lights-on."
          about="About this rat"
          name="rat-about"
        >
          An adult male Sprague-Dawley, on 12 hours of light and 12 of dark.
        </Aside>
        {shares && (
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-small" data-rat-shares="">
            <dt className="text-fg-2">Asleep, of the hours of light</dt>
            <dd className="text-right text-fg tabular-nums">{percent(shares.light)}</dd>
            <dt className="text-fg-2">Asleep, of the hours of dark</dt>
            <dd className="text-right text-fg tabular-nums">{percent(shares.dark)}</dd>
            <dt className="text-fg-2">REM, of the sleep</dt>
            <dd className="text-right text-fg tabular-nums">{percent(shares.rem)}</dd>
          </dl>
        )}
        <a href={RAT_PAGE} target="_blank" rel="noreferrer" className={LINK}>
          How a rat’s day is made
        </a>
      </div>
    </Sheet>
  );
}
