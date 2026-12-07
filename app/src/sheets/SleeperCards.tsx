// The six sleepers, as cards to choose one from.
import { CAST } from '@remulator/engine';
import { Check } from 'lucide-react';
import { radioKeys, radioStop } from '@/ui/radio-keys';

interface SleeperCardsProps {
  /** The sleeper now chosen, if any. */
  chosen: string | null;
  onChoose(id: string): void;
}

export function SleeperCards({ chosen, onChoose }: SleeperCardsProps) {
  return (
    // Before anyone is chosen a choice moves the visitor on, so the arrows only move the focus.
    <div
      role="radiogroup"
      aria-label="The six sleepers"
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      onKeyDown={(event) => radioKeys(event, { choose: chosen !== null })}
    >
      {CAST.map((one, index) => {
        const picked = one.id === chosen;
        return (
          <button
            key={one.id}
            type="button"
            role="radio"
            aria-checked={picked}
            tabIndex={radioStop(picked, index === 0, chosen !== null)}
            data-sleeper={one.id}
            onClick={() => onChoose(one.id)}
            className={`flex min-h-[116px] flex-col rounded-tile border p-3 text-left ${picked ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="flex items-center gap-1.5 text-body font-medium text-fg">
                {one.name}
                {/* The chosen card says so by more than the colour of its edge. */}
                {picked && <Check aria-hidden className="size-4 text-accent" strokeWidth={2.5} />}
              </span>
              <span className="text-small text-fg-2 tabular-nums">{one.profile.age}</span>
            </span>
            <span className="mt-1 text-label text-fg-2">{one.about}</span>
          </button>
        );
      })}
    </div>
  );
}
