// The dock: the few things a night is made of. Each opens a sheet. It is one body of glass at the
// foot of the page, and what it holds are flat fills.
import type { LucideIcon } from 'lucide-react';
import { Icon } from '@/components/Icon';
import { SceneGlass } from '@/glass/SceneGlass';
import { GLASS_TINT } from '@/lib/surfaces';

export interface DockItem<Id extends string> {
  id: Id;
  label: string;
  icon: LucideIcon;
  /** True for one that stands in the dock only where there is room: in a window as narrow as a phone it is a search away, and in the Night sheet. */
  wide?: boolean;
}

interface DockProps<Id extends string> {
  items: readonly DockItem<Id>[];
  /** The item whose sheet is open, if any. */
  open: Id | null;
  onOpen(id: Id): void;
  /** The items that are not to be opened for now, and why, as each of them says it. */
  held?: readonly Id[];
  why?: string;
  /** What the dock sets up, for a screen reader. */
  label?: string;
  /** What each item says it is for, where the bench says it otherwise than by what it does. */
  asks?(id: Id): string;
}

export function Dock<Id extends string>({ items, open, onOpen, held = [], why, label = "The night's setup", asks }: DockProps<Id>) {
  return (
    <SceneGlass
      tint={GLASS_TINT.words}
      className="flex items-center gap-1 rounded-full p-1.5 sm:max-md:gap-0.5"
      role="group"
      aria-label={label}
      data-dock=""
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open === item.id}
          data-action={item.id}
          data-ask={asks?.(item.id)}
          // One that is held says why, and is still there to be found: it is not taken out of the row.
          disabled={held.includes(item.id)}
          title={held.includes(item.id) ? why : undefined}
          onClick={() => onOpen(item.id)}
          // In a window narrower than a tablet held upright they have room only with less about each, and in one as narrow as a phone only four do.
          className={`flex h-12 items-center gap-2 rounded-full px-4 text-small font-medium text-fg hover:bg-track disabled:opacity-40 disabled:hover:bg-transparent aria-expanded:bg-track-raised max-md:gap-1.5 max-md:px-2.5 ${item.wide ? 'max-sm:hidden' : ''}`}
        >
          <Icon as={item.icon} />
          {item.label}
        </button>
      ))}
    </SceneGlass>
  );
}
