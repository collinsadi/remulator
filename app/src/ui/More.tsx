// The settings used less often, folded away until asked for.
import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { useFirst } from '@/session/levels';

/**
 * A group of settings under a name, folded away until asked for. `set` says how many of them are
 * not as they come, and `opens` that it is open from the first, for whoever has everything in reach.
 */
export function Fold({ title, set, opens = false, children }: { title: string; set: number; opens?: boolean; children: ReactNode }) {
  // It opens by itself where something in it is set: what a night has is not hidden.
  const [open, setOpen] = useState(set > 0 || opens);
  const id = useId();
  return (
    <div className="border-t border-line-subtle" data-fold={title}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex h-11 w-full items-center justify-between rounded-xl px-1 text-body font-medium text-fg hover:bg-track"
      >
        <span>
          {title}
          {set > 0 && <span className="ml-2 text-label font-normal text-fg-2 tabular-nums">{set} set</span>}
        </span>
        <Icon as={ChevronDown} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </div>
  );
}

export function More({ children }: { children: ReactNode }) {
  // An expert finds it open: everything is in reach. A beginner finds it folded, and a press opens it.
  const [open, setOpen] = useState(useFirst('more'));
  const id = useId();
  return (
    <div className="border-t border-line-subtle pt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex h-11 w-full items-center justify-between rounded-xl px-1 text-body font-medium text-fg hover:bg-track"
      >
        More
        <Icon as={ChevronDown} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
