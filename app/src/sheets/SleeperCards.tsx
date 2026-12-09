// The six sleepers, as cards to choose one from.
import { CAST } from '@remulator/engine';
import { Check } from 'lucide-react';
import { radioKeys, radioStop } from '@/ui/radio-keys';

interface SleeperCardsProps {
  /** The sleeper now chosen. */
  chosen: string;
  onChoose(id: string): void;
  /**
   * What the arrow keys do: choose the next sleeper, as in any group of choices, or only move to
   * them. Where choosing does more than change a setting (it fetches the sleeper, to be seen),
   * the arrows only move, and Space or Enter chooses.
   */
  arrows?: 'choose' | 'move';
  /**
   * True where the cards are to leave the sleeper room to be seen: in a window as narrow as a
   * phone each is then a name and an age, three to a row, and what is said of the one chosen is
   * for whoever shows the cards to say.
   */
  brief?: boolean;
}

export function SleeperCards({ chosen, onChoose, arrows = 'choose', brief = false }: SleeperCardsProps) {
  return (
    <div
      role="radiogroup"
      aria-label="The six sleepers"
      className={`grid gap-2 sm:grid-cols-3 ${brief ? 'grid-cols-3' : 'grid-cols-2'}`}
      onKeyDown={(event) => radioKeys(event, { choose: arrows === 'choose' })}
    >
      {CAST.map((one, index) => {
        const picked = one.id === chosen;
        return (
          <button
            key={one.id}
            type="button"
            role="radio"
            aria-checked={picked}
            tabIndex={radioStop(picked, index === 0, true)}
            data-sleeper={one.id}
            onClick={() => onChoose(one.id)}
            className={`flex flex-col rounded-tile border p-3 text-left ${brief ? 'min-h-14 max-sm:px-2.5 sm:min-h-[116px]' : 'min-h-[116px]'} ${picked ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="flex items-center gap-1.5 text-body font-medium text-fg">
                {one.name}
                {/* The chosen card says so by more than the colour of its edge. */}
                {picked && <Check aria-hidden className="size-4 text-accent" strokeWidth={2.5} />}
              </span>
              <span className="text-small text-fg-2 tabular-nums">{one.profile.age}</span>
            </span>
            <span className={`mt-1 text-label text-fg-2 ${brief ? 'max-sm:hidden' : ''}`}>{one.about}</span>
          </button>
        );
      })}
    </div>
  );
}
