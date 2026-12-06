// The six sleepers, as cards to choose one from.
import { CAST } from '@remulator/engine';

interface SleeperCardsProps {
  /** The sleeper now chosen, if any. */
  chosen: string | null;
  onChoose(id: string): void;
}

export function SleeperCards({ chosen, onChoose }: SleeperCardsProps) {
  return (
    <div role="radiogroup" aria-label="The six sleepers" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {CAST.map((one) => {
        const picked = one.id === chosen;
        return (
          <button
            key={one.id}
            type="button"
            role="radio"
            aria-checked={picked}
            data-sleeper={one.id}
            onClick={() => onChoose(one.id)}
            className={`flex min-h-[116px] flex-col rounded-tile border p-3 text-left ${picked ? 'border-accent bg-tile-raised' : 'border-line bg-tile hover:bg-tile-raised'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-body font-medium text-fg">{one.name}</span>
              <span className="text-small text-fg-2 tabular-nums">{one.profile.age}</span>
            </span>
            <span className="mt-1 text-label text-fg-2">{one.about}</span>
          </button>
        );
      })}
    </div>
  );
}
