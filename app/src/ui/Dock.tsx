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
}

interface DockProps<Id extends string> {
  items: readonly DockItem<Id>[];
  /** The item whose sheet is open, if any. */
  open: Id | null;
  onOpen(id: Id): void;
}

export function Dock<Id extends string>({ items, open, onOpen }: DockProps<Id>) {
  return (
    <SceneGlass
      tint={GLASS_TINT.words}
      className="flex items-center gap-1 rounded-full p-1.5"
      role="group"
      aria-label="The night's setup"
      data-dock=""
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open === item.id}
          data-action={item.id}
          onClick={() => onOpen(item.id)}
          className="flex h-12 items-center gap-2 rounded-full px-4 text-small font-medium text-fg hover:bg-track aria-expanded:bg-track-raised"
        >
          <Icon as={item.icon} />
          {item.label}
        </button>
      ))}
    </SceneGlass>
  );
}
