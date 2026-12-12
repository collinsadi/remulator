// A change the Copilot proposes, as the visitor sees it and decides on it. Everything shown is
// drawn from the setups before and after, checked by the same limits the sheets keep to, and
// nothing from the model's own words. Accepted, the change is made; where the visitor changed the
// night by hand while it waited, it is not, and the model is told so.

import type { UserEventKind } from '@remulator/engine';
import { configOf, type Setup } from '../session/setup.ts';
import type { Changed } from './changes.ts';

export interface Change {
  tool: 'propose_changes' | 'add_event' | 'branch_night';
  /** The setup it was made from. */
  from: Setup;
  /** The setup it makes. */
  to: Setup;
  /** Each setting changed, before and after. */
  changed: Changed[];
  /** Each event dropped on the night: what it is called, and when. */
  events: { kind: UserEventKind; name: string; at: string; at_s: number }[];
  /** For a what-if night, what it is called: it is put beside this night, which stays as it is. */
  branch: string | null;
}

/** The same night: two setups that make the same configuration, on the same device worn the same way. */
export function sameNight(a: Setup, b: Setup): boolean {
  return (
    JSON.stringify(configOf(a)) === JSON.stringify(configOf(b)) &&
    a.deviceId === b.deviceId &&
    JSON.stringify(a.fit) === JSON.stringify(b.fit)
  );
}

/**
 * What accepting a change does to the night on show: the setup to go to, the what-if night to put
 * beside it, or nothing, where the visitor changed the night by hand while the change waited.
 */
export function accepted(
  change: Change,
  now: Setup
): { kind: 'go'; setup: Setup } | { kind: 'beside'; name: string; setup: Setup } | { kind: 'stale' } {
  if (!sameNight(change.from, now)) return { kind: 'stale' };
  return change.branch === null ? { kind: 'go', setup: change.to } : { kind: 'beside', name: change.branch, setup: change.to };
}
