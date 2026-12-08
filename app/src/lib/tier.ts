// The tier the scene is drawn at, as this page keeps it: which one, and who chose it. A machine
// is measured once, when the page first opens on it, and given a tier. A visitor who chooses
// another in Settings keeps theirs: the page does not measure again over a choice.
import { useSyncExternalStore } from 'react';
import { TIERS, isTierName, type TierName } from '../stage/tiers';

const STORAGE_KEY = 'remulator:tier';

export interface KeptTier {
  tier: TierName;
  /** Who chose it: the measurement of this machine, or the visitor. */
  by: 'measured' | 'chosen';
}

// Where nothing can be kept, a choice still holds until the page is closed.
let held: KeptTier | null = null;
const hearers = new Set<() => void>();

/** The tier this page keeps, if it keeps one. */
export function keptTier(): KeptTier | null {
  if (held) return held;
  try {
    const kept = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { tier?: unknown; by?: unknown } | null;
    if (kept && isTierName(kept.tier)) held = { tier: kept.tier, by: kept.by === 'chosen' ? 'chosen' : 'measured' };
  } catch {
    // Storage can be blocked, or hold something else under the name: nothing is kept.
  }
  return held;
}

/** Keeps a tier, and tells whoever draws by it. */
export function keepTier(kept: KeptTier): void {
  held = kept;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Nothing to keep it in.
  }
  for (const hearer of hearers) hearer();
}

/** Hears of a tier that is kept or changed. Gives back how to stop hearing. */
export function onTier(hearer: () => void): () => void {
  hearers.add(hearer);
  return () => hearers.delete(hearer);
}

/** The tier that is kept, for a component: it is told again when another is kept. */
export function useKeptTier(): KeptTier | null {
  return useSyncExternalStore(onTier, keptTier);
}

/** True where the glass over the scene lies over it as a tint and does not bend it: the tier that is kept cannot afford to. */
export function useTintedGlass(): boolean {
  const kept = useKeptTier();
  return kept !== null && TIERS[kept.tier].glass === 'tinted';
}
