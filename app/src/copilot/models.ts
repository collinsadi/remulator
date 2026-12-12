// The models the Copilot may use: what each is called by each provider, what it costs, and what
// the visitor is told beside it. The only place a model's id or a price is written.
//
// Prices are in US dollars for a million tokens, as the provider lists them. They were read from the
// provider's own pages on the date below, and are an estimate of the bill, never the bill itself.

/** When the ids, prices and notes below were last read from the providers' pages. */
export const CHECKED = '11 December 2026';

export type ModelId = 'claude-sonnet-5-5' | 'claude-haiku-5-5' | 'claude-opus-5-5' | 'claude-fable-5-2';

/** What a model costs for a million tokens of each kind. */
export interface PriceCard {
  /** A token of the prompt, read at the full price. */
  input: number;
  /** A token the model writes, its thinking included. */
  output: number;
  /** A token of the prompt read back from the cache. */
  cacheRead: number;
}

/** How much a cache write costs against the full input price, by how long the cache keeps it. */
export const CACHE_WRITE = { fiveMinutes: 1.25, oneHour: 2 } as const;

/**
 * How hard a model works on an answer. The Copilot keeps one per model for a whole visit: changing it
 * between calls empties the cache, and the next call pays for the whole prompt again.
 */
export type Effort = 'low' | 'medium' | 'high';

export interface Model {
  id: ModelId;
  /** The name the interface shows. */
  name: string;
  /** The same model on OpenRouter, which writes the version with a dot. */
  openRouter: string;
  /** Tokens of prompt and answer together that a call may hold. */
  contextTokens: number;
  /** Tokens a call may write at most. */
  outputTokens: number;
  prices: PriceCard;
  /** A second card that applies to the whole call once its prompt passes a length. */
  long?: { over: number; prices: PriceCard };
  effort: Effort;
  /** What the visitor is told beside the choice, in the interface's words. */
  notes: readonly string[];
}

const SONNET: Model = {
  id: 'claude-sonnet-5-5',
  name: 'Claude Sonnet 5.5',
  openRouter: 'anthropic/claude-sonnet-5.5',
  contextTokens: 1_000_000,
  outputTokens: 128_000,
  prices: { input: 2, output: 10, cacheRead: 0.1 },
  effort: 'medium',
  notes: []
};

const HAIKU: Model = {
  id: 'claude-haiku-5-5',
  name: 'Claude Haiku 5.5',
  openRouter: 'anthropic/claude-haiku-5.5',
  contextTokens: 1_000_000,
  outputTokens: 128_000,
  prices: { input: 0.1, output: 0.5, cacheRead: 0.01 },
  // The prompt's length is counted with what is read from the cache and written to it.
  long: { over: 100_000, prices: { input: 0.5, output: 2.5, cacheRead: 0.05 } },
  effort: 'low',
  notes: []
};

const OPUS: Model = {
  id: 'claude-opus-5-5',
  name: 'Claude Opus 5.5',
  openRouter: 'anthropic/claude-opus-5.5',
  contextTokens: 1_000_000,
  outputTokens: 128_000,
  prices: { input: 4, output: 20, cacheRead: 0.2 },
  effort: 'medium',
  notes: ['Costs about twice as much as Claude Sonnet 5.5.']
};

const FABLE: Model = {
  id: 'claude-fable-5-2',
  name: 'Claude Fable 5.2',
  openRouter: 'anthropic/claude-fable-5.2',
  contextTokens: 1_000_000,
  outputTokens: 128_000,
  prices: { input: 8, output: 40, cacheRead: 0.2 },
  effort: 'medium',
  notes: [
    'Costs about four times as much as Claude Sonnet 5.5.',
    'Works only for an organization that keeps conversations for 30 days: Anthropic requires it for this model.'
  ]
};

/** Every model, the default first. */
export const MODELS: readonly Model[] = [SONNET, HAIKU, OPUS, FABLE];

/** The model for the Copilot's own work: setting the scene, protocols, code, a case history, a debrief. */
export const MAIN_MODELS: readonly ModelId[] = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'];
export const DEFAULT_MAIN: ModelId = 'claude-sonnet-5-5';
/** The model for small jobs: an explanation of what is on screen, a dream told, a question about it. */
export const QUICK: ModelId = 'claude-haiku-5-5';

export function modelById(id: string): Model | undefined {
  return MODELS.find((model) => model.id === id);
}

/** The model OpenRouter calls by this name, if it is one of these. */
export function modelOnOpenRouter(slug: string): Model | undefined {
  return MODELS.find((model) => model.openRouter === slug);
}

/**
 * Fields no request carries, to any of these models. Each is refused by some or all of them on the
 * provider's current version: sampling settings by all four; a forced tool by three; switching
 * thinking off, or giving it a budget, by the three larger ones. A prompt never ends with the model's
 * own words, either. Tests look for each of these in every request that leaves.
 */
export const NEVER_SENT = ['temperature', 'top_p', 'top_k', 'tool_choice', 'thinking'] as const;
