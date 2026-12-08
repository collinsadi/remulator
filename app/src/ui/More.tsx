// The settings used less often, folded away until asked for.
import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { useFirst } from '@/session/levels';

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
