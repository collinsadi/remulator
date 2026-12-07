// The palette: every action of the page, reached by typing. It opens with Cmd-K or Ctrl-K, lists
// what can be done now, narrows as words are typed, and does the chosen action at Enter.
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { useEffect, useId, useState } from 'react';
import { ACTIONS, keyName, matching, type ActionId } from '@/actions/actions';
import { act, useOffered } from '@/actions/handlers';

interface PaletteProps {
  open: boolean;
  onClose(): void;
}

export function Palette({ open, onClose }: PaletteProps) {
  const offered = useOffered();
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState(0);
  const list = useId();
  const found = matching(
    typed,
    ACTIONS.filter((action) => offered.includes(action.id))
  );
  const chosen = found[Math.min(at, found.length - 1)];
  // The row the arrows have reached is kept in sight.
  const reached = chosen?.id;
  useEffect(() => {
    if (reached) document.getElementById(`${list}-${reached}`)?.scrollIntoView({ block: 'nearest' });
  }, [reached, list]);
  const close = (): void => {
    setTyped('');
    setAt(0);
    onClose();
  };
  const run = (id: ActionId): void => {
    close();
    // Once the palette has gone, so that what the action opens is not closed with it.
    requestAnimationFrame(() => act(id));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogBackdrop data-glass-skip="" className="fixed inset-0 z-40 bg-night/40" />
      <DialogContent
        data-sheet=""
        data-glass-skip=""
        data-palette=""
        className="fixed inset-x-0 top-[12dvh] z-50 mx-auto flex max-h-[min(520px,76dvh)] w-[min(560px,calc(100vw-24px))] flex-col overflow-hidden rounded-sheet border border-line bg-frost text-fg shadow-[0_24px_60px_rgb(0_0_0/0.5)] backdrop-blur-frost"
      >
        <DialogTitle className="sr-only">Find an action</DialogTitle>
        <input
          type="text"
          role="combobox"
          aria-label="What to do"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={chosen ? `${list}-${chosen.id}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="What would you like to do?"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') setAt(Math.min(found.length - 1, at + 1));
            else if (event.key === 'ArrowUp') setAt(Math.max(0, at - 1));
            else if (event.key === 'Enter' && chosen) run(chosen.id as ActionId);
            else return;
            event.preventDefault();
          }}
          className="h-14 shrink-0 border-b border-line-subtle bg-transparent px-5 text-body text-fg placeholder:text-fg-2 focus:outline-none"
        />
        <ul id={list} role="listbox" aria-label="What can be done now" className="min-h-0 flex-1 overflow-y-auto p-2">
          {found.map((action) => (
            <li
              key={action.id}
              id={`${list}-${action.id}`}
              role="option"
              aria-selected={action === chosen}
              data-action={action.id}
              onClick={() => run(action.id as ActionId)}
              onPointerMove={() => setAt(found.indexOf(action))}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 text-small text-fg aria-selected:bg-track-raised"
            >
              <span>{action.title}</span>
              {'key' in action && action.key && (
                <kbd className="rounded-md border border-line px-1.5 py-0.5 font-sans text-caption text-fg-2">{keyName(action.key)}</kbd>
              )}
            </li>
          ))}
          {found.length === 0 && (
            <li role="presentation" className="px-3 py-3 text-small text-fg-2">
              No action matches.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
