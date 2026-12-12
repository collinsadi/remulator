// What the visitor chose for the Copilot: where its answers come from, the main model, the most a
// visit may spend, and for a server on this computer its address and model. None of it is secret.
// It is kept in this browser as the app's other choices are, and forgotten with them.

import { CAPS, DEFAULT_CAP } from './budget.ts';
import { DEFAULT_MAIN, MAIN_MODELS, type ModelId } from './models.ts';
import { PROVIDERS, type ProviderId } from './key/keys.ts';
import { alsoForget } from '../lib/visited.ts';

export interface Choices {
  provider: ProviderId;
  main: ModelId;
  /** US dollars a visit may spend before the built-in explanations take over. */
  cap: number;
  /** For a server on this computer: where it answers, ending in /v1, and the model it serves. */
  endpoint: string;
  localModel: string;
  /** False for a model on this computer that cannot call tools. */
  localTools: boolean;
}

export const FIRST_CHOICES: Choices = {
  provider: 'anthropic',
  main: DEFAULT_MAIN,
  cap: DEFAULT_CAP,
  endpoint: '',
  localModel: '',
  localTools: true
};

const KEPT = 'remulator:copilot';
const listeners = new Set<() => void>();
let now: Choices | null = null;

/** Reads what was kept, taking only what is still one of the choices offered. */
export function choicesFrom(text: string | null): Choices {
  let kept: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) kept = value as Record<string, unknown>;
  } catch {
    // What was kept is not to be read: the first choices stand.
  }
  const one = <T>(value: unknown, among: readonly T[], otherwise: T): T => (among.includes(value as T) ? (value as T) : otherwise);
  const words = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 200) : '');
  return {
    provider: one(kept.provider, PROVIDERS, FIRST_CHOICES.provider),
    main: one(kept.main, MAIN_MODELS, FIRST_CHOICES.main),
    cap: one(kept.cap, CAPS, FIRST_CHOICES.cap),
    endpoint: words(kept.endpoint),
    localModel: words(kept.localModel),
    localTools: kept.localTools !== false
  };
}

function read(): Choices {
  try {
    return choicesFrom(globalThis.localStorage?.getItem(KEPT) ?? null);
  } catch {
    return FIRST_CHOICES;
  }
}

export const choices = {
  get(): Choices {
    now ??= read();
    return now;
  },
  set(change: Partial<Choices>): void {
    now = { ...choices.get(), ...change };
    try {
      globalThis.localStorage?.setItem(KEPT, JSON.stringify(now));
    } catch {
      // A browser that keeps nothing still has the choice for this visit.
    }
    for (const listener of [...listeners]) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** For tests, and for "forget everything": the first choices again. */
  reset(): void {
    now = null;
    for (const listener of [...listeners]) listener();
  }
};

// "Forget everything" in Settings takes the Copilot's choices back to the first ones.
alsoForget(() => choices.reset());
