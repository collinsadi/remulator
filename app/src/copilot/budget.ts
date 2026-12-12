// What a call to a model costs, and the cap a visitor sets on a visit.
//
// The cost is worked out from the tokens the provider counted and the prices in models.ts, unless
// the provider says what it charged, in which case that is the figure. Either way it is an estimate:
// the provider's own bill is the truth. Before each call the most it could cost is worked out, and a
// call that could carry the visit past the cap is not sent.

import { CACHE_WRITE, type Model, type PriceCard } from './models.ts';

/** What one call used, as the provider counted it. */
export interface Usage {
  /** Tokens of the prompt read at the full price. */
  input: number;
  /** Tokens of the prompt written to the cache, to be kept for five minutes. */
  cacheWrite5m: number;
  /** Tokens of the prompt written to the cache, to be kept for an hour. */
  cacheWrite1h: number;
  /** Tokens of the prompt read back from the cache. */
  cacheRead: number;
  /** Tokens the model wrote, its thinking included. */
  output: number;
  /** What the provider says the call cost, in US dollars, where it says so. */
  reportedUsd?: number;
}

export const NO_USAGE: Usage = { input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0 };

const MILLION = 1_000_000;

/** Every token of a call's prompt, however it was charged. */
export const promptOf = (usage: Usage): number => usage.input + usage.cacheWrite5m + usage.cacheWrite1h + usage.cacheRead;

/** The card a call is charged on. A long prompt moves some models to a dearer card, for the whole call. */
export function cardFor(model: Model, promptTokens: number): PriceCard {
  return model.long && promptTokens > model.long.over ? model.long.prices : model.prices;
}

/**
 * What a call cost, in US dollars: what the provider says it charged, or else the tokens at the
 * model's prices. Null for a model with no prices, as one running on the visitor's own computer.
 */
export function costOf(model: Model | undefined, usage: Usage): number | null {
  if (usage.reportedUsd !== undefined) return usage.reportedUsd;
  if (!model) return null;
  const card = cardFor(model, promptOf(usage));
  const prompt =
    usage.input * card.input +
    usage.cacheWrite5m * card.input * CACHE_WRITE.fiveMinutes +
    usage.cacheWrite1h * card.input * CACHE_WRITE.oneHour +
    usage.cacheRead * card.cacheRead;
  return (prompt + usage.output * card.output) / MILLION;
}

/**
 * The most a call can cost: every token of its prompt written to the cache for an hour, the dearest
 * way a prompt is charged, and every token of output it is allowed written.
 */
export function mostOf(model: Model, promptTokens: number, outputTokens: number): number {
  const card = cardFor(model, promptTokens);
  return (promptTokens * card.input * CACHE_WRITE.oneHour + outputTokens * card.output) / MILLION;
}

/**
 * Tokens in a text, before it is sent. A first guess of three and a half characters to a token, put
 * right by each call's real count, and a fifth more besides, so the guess errs on the side of the cap.
 */
export function createTokenGuess(): { tokens(characters: number): number; learn(characters: number, tokens: number): void } {
  let perToken = 3.5;
  return {
    // The small amount taken off keeps a whole number that floating point has nudged up from becoming the next one.
    tokens: (characters) => Math.ceil((characters / perToken) * 1.2 - 1e-9),
    learn(characters, tokens) {
      if (characters > 0 && tokens > 0) perToken = Math.min(6, Math.max(2, characters / tokens));
    }
  };
}

/** The caps a visitor may choose for a visit, in US dollars, and the one set at first. */
export const CAPS = [0.25, 0.5, 1, 2, 5] as const;
export const DEFAULT_CAP = 1;

export interface Spent {
  calls: number;
  /** US dollars, for the calls whose cost is known. */
  usd: number;
  tokensIn: number;
  tokensOut: number;
}

export interface Budget {
  cap(): number;
  setCap(usd: number): void;
  spent(): Spent;
  /** Whether a call may be sent: the most it can cost would not carry the visit past the cap. */
  allows(model: Model | undefined, promptTokens: number, outputTokens: number): boolean;
  /** Counts a call, and returns what it cost, if that is known. */
  add(model: Model | undefined, usage: Usage): number | null;
  /** True once the visit has spent its cap. */
  reached(): boolean;
}

export function createBudget(cap: number = DEFAULT_CAP): Budget {
  let limit = cap;
  const spent: Spent = { calls: 0, usd: 0, tokensIn: 0, tokensOut: 0 };
  return {
    cap: () => limit,
    setCap(usd) {
      limit = usd;
    },
    spent: () => ({ ...spent }),
    allows(model, promptTokens, outputTokens) {
      // A model with no prices costs nothing here: nothing is spent but the visitor's own electricity.
      if (!model) return true;
      return spent.usd + mostOf(model, promptTokens, outputTokens) <= limit;
    },
    add(model, usage) {
      const usd = costOf(model, usage);
      spent.calls += 1;
      spent.usd += usd ?? 0;
      spent.tokensIn += promptOf(usage);
      spent.tokensOut += usage.output;
      return usd;
    },
    reached: () => spent.usd >= limit
  };
}

/** Dollars as the interface writes them: a tenth of a cent below a dollar, cents above. */
export function dollars(usd: number): string {
  if (usd > 0 && usd < 0.001) return 'under $0.001';
  return usd < 1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`;
}
