// The visitor's keys: one for each way of reaching a model.
//
// While the page is open a key is held here, in this module, and nowhere else: not in a component's
// state, not in a store that a browser's tools for developers show. It is written to this browser
// only if the visitor asks, and then only locked under their passphrase (vault.ts), one record for
// each provider. Each key is sent to its own provider and nowhere else.

import { alsoForget } from '../../lib/visited.ts';
import { isSealedSecret, seal, unseal, WrongPassphrase } from './vault.ts';

export type ProviderId = 'anthropic' | 'openrouter' | 'local';
export const PROVIDERS: readonly ProviderId[] = ['anthropic', 'openrouter', 'local'];

/** None: no key. Locked: one is kept in this browser, and the passphrase has not opened it yet. Ready: one is held. */
export type KeyStatus = 'none' | 'locked' | 'ready';

type Keeping = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const held = new Map<ProviderId, string>();
const listeners = new Set<() => void>();
let keeping: Keeping | null = null;

const where = (provider: ProviderId): string => `remulator:copilot-key:${provider}`;
const storage = (): Keeping => keeping ?? globalThis.localStorage;
const emit = (): void => {
  for (const listener of [...listeners]) listener();
};

function sealedFor(provider: ProviderId) {
  try {
    const value: unknown = JSON.parse(storage().getItem(where(provider)) ?? 'null');
    return isSealedSecret(value) ? value : null;
  } catch {
    return null;
  }
}

export const keys = {
  get: (provider: ProviderId): string | null => held.get(provider) ?? null,

  status: (provider: ProviderId): KeyStatus => (held.has(provider) ? 'ready' : sealedFor(provider) ? 'locked' : 'none'),

  /** True when a locked copy of this provider's key is kept in this browser. */
  kept: (provider: ProviderId): boolean => sealedFor(provider) !== null,

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /**
   * Holds a key for this visit. With a passphrase it is also kept, locked; without one, any copy
   * kept before is removed, so an old key never comes back in its place.
   */
  async use(provider: ProviderId, value: string, passphrase?: string): Promise<void> {
    const key = value.trim();
    if (!key) throw new TypeError('A key cannot be empty.');
    if (passphrase) storage().setItem(where(provider), JSON.stringify(await seal(key, passphrase)));
    else storage().removeItem(where(provider));
    held.set(provider, key);
    emit();
  },

  /** Opens the kept key. A passphrase that does not open it throws WrongPassphrase. */
  async unlock(provider: ProviderId, passphrase: string): Promise<void> {
    const sealed = sealedFor(provider);
    if (!sealed) return;
    held.set(provider, await unseal(sealed, passphrase));
    emit();
  },

  /** Opens every kept key the passphrase opens, and says which. If it opens none, it throws WrongPassphrase. */
  async unlockAll(passphrase: string): Promise<ProviderId[]> {
    const opened: ProviderId[] = [];
    for (const provider of PROVIDERS) {
      const sealed = sealedFor(provider);
      if (!sealed || held.has(provider)) continue;
      try {
        held.set(provider, await unseal(sealed, passphrase));
        opened.push(provider);
      } catch (error) {
        if (!(error instanceof WrongPassphrase)) throw error;
      }
    }
    if (opened.length === 0 && PROVIDERS.some((provider) => !held.has(provider) && sealedFor(provider))) throw new WrongPassphrase();
    if (opened.length) emit();
    return opened;
  },

  /** Lets go of the key for now. A kept copy stays kept, locked. */
  lock(provider: ProviderId): void {
    if (held.delete(provider)) emit();
  },

  /** Drops the key from memory and from this browser. */
  forget(provider: ProviderId): void {
    held.delete(provider);
    storage().removeItem(where(provider));
    emit();
  },

  forgetAll(): void {
    for (const provider of PROVIDERS) {
      held.delete(provider);
      storage().removeItem(where(provider));
    }
    emit();
  }
};

// "Forget everything" in Settings drops a key held for the visit, as well as one kept.
alsoForget(() => keys.forgetAll());

/** For tests: keep keys in this storage instead of the page's. */
export function keepKeysIn(storage: Keeping | null): void {
  keeping = storage;
  held.clear();
}

/**
 * Which provider a pasted key looks as if it belongs to, by its shape alone. A hint, so that a key
 * pasted into the wrong field is caught before it is sent anywhere; never a sign that it works.
 */
export function shapeOf(value: string): Exclude<ProviderId, 'local'> | null {
  const key = value.trim();
  if (/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return 'anthropic';
  if (/^sk-or-v1-[0-9a-f]{64}$/.test(key)) return 'openrouter';
  return null;
}
