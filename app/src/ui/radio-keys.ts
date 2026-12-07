// The keys of a group of radio buttons made by hand.
import type { KeyboardEvent } from 'react';

/**
 * As in a native group, the arrow keys go to the next button and round again, and choose it.
 * Where a choice does more than change a setting (it moves the visitor on), pass `choose: false`:
 * the arrows then only move the focus, and Space or Enter chooses.
 */
export function radioKeys(event: KeyboardEvent<HTMLElement>, { choose = true }: { choose?: boolean } = {}): void {
  const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
  const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
  if (!forward && !back) return;
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const next = all[(at + (forward ? 1 : all.length - 1)) % all.length]!;
  event.preventDefault();
  next.focus();
  if (choose) next.click();
}

/**
 * Where the Tab key stops in such a group: at the chosen button, or at the first when none is
 * chosen. The arrows reach the rest.
 */
export function radioStop(chosen: boolean, first: boolean, anyChosen: boolean): 0 | -1 {
  return chosen || (first && !anyChosen) ? 0 : -1;
}
