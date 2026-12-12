import { describe, expect, it } from 'vitest';
import {
  CAPS,
  DEFAULT_CAP,
  NO_USAGE,
  cardFor,
  costOf,
  createBudget,
  createTokenGuess,
  dollars,
  mostOf,
  promptOf,
  type Usage
} from '../src/copilot/budget.ts';
import {
  CHECKED,
  DEFAULT_MAIN,
  MAIN_MODELS,
  MODELS,
  NEVER_SENT,
  QUICK,
  modelById,
  modelOnOpenRouter,
  type Model
} from '../src/copilot/models.ts';

const model = (id: string): Model => {
  const found = modelById(id);
  if (!found) throw new Error(`No model ${id}`);
  return found;
};
const usage = (change: Partial<Usage>): Usage => ({ ...NO_USAGE, ...change });

describe('the models', () => {
  it('are the four the Copilot offers, each once, with the date they were checked', () => {
    expect(MODELS.map((one) => one.id)).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'claude-fable-5-2']);
    expect(CHECKED).toMatch(/^\d{1,2} [A-Z][a-z]+ 20\d\d$/);
    expect(DEFAULT_MAIN).toBe('claude-sonnet-5-5');
    expect(QUICK).toBe('claude-haiku-5-5');
    expect(MAIN_MODELS).not.toContain(QUICK);
    for (const one of MODELS) {
      expect(modelOnOpenRouter(one.openRouter)).toBe(one);
      expect(one.openRouter).toMatch(/^anthropic\/claude-[a-z]+-\d\.\d$/);
      expect(one.contextTokens).toBe(1_000_000);
      expect(one.outputTokens).toBe(128_000);
    }
    expect(modelById('gpt-4')).toBeUndefined();
  });

  it('say beside the dearer choices what they cost, and that Fable needs conversations kept for 30 days', () => {
    expect(model('claude-sonnet-5-5').notes).toEqual([]);
    expect(model('claude-opus-5-5').notes.join(' ')).toMatch(/twice/);
    const fable = model('claude-fable-5-2').notes.join(' ');
    expect(fable).toMatch(/four times/);
    expect(fable).toMatch(/30 days/);
  });

  it('name every field no request may carry', () => {
    expect([...NEVER_SENT].sort()).toEqual(['temperature', 'thinking', 'tool_choice', 'top_k', 'top_p']);
  });
});

describe('what a call costs', () => {
  it('is each model’s price for a million tokens in and a million out, a prompt short enough for the first card', () => {
    const table: [string, number, number][] = [
      ['claude-sonnet-5-5', 2, 10],
      ['claude-haiku-5-5', 0.1, 0.5],
      ['claude-opus-5-5', 4, 20],
      ['claude-fable-5-2', 8, 40]
    ];
    for (const [id, input, output] of table) {
      expect(costOf(model(id), usage({ input: 100_000 }))! * 10).toBeCloseTo(input, 10);
      expect(costOf(model(id), usage({ output: 1_000_000 }))).toBeCloseTo(output, 10);
    }
  });

  it('moves Haiku to its dearer card for the whole call once the prompt passes 100,000 tokens, the cache counted in', () => {
    const haiku = model('claude-haiku-5-5');
    expect(cardFor(haiku, 100_000).input).toBe(0.1);
    expect(cardFor(haiku, 100_001).input).toBe(0.5);
    // At 100,000 the cheaper card; one token more of the cache and the whole call is on the dearer.
    expect(costOf(haiku, usage({ input: 60_000, cacheRead: 40_000, output: 1000 }))).toBeCloseTo(
      (60_000 * 0.1 + 40_000 * 0.01 + 1000 * 0.5) / 1e6,
      12
    );
    expect(costOf(haiku, usage({ input: 60_000, cacheRead: 40_001, output: 1000 }))).toBeCloseTo(
      (60_000 * 0.5 + 40_001 * 0.05 + 1000 * 2.5) / 1e6,
      12
    );
    // The other models have one card.
    expect(cardFor(model('claude-sonnet-5-5'), 900_000)).toBe(model('claude-sonnet-5-5').prices);
  });

  it('charges a cache write at a quarter more for five minutes and twice for an hour, and a read at the read price', () => {
    const sonnet = model('claude-sonnet-5-5');
    expect(costOf(sonnet, usage({ cacheWrite5m: 1_000_000 }))).toBeCloseTo(2.5, 10);
    expect(costOf(sonnet, usage({ cacheWrite1h: 1_000_000 }))).toBeCloseTo(4, 10);
    expect(costOf(sonnet, usage({ cacheRead: 1_000_000 }))).toBeCloseTo(0.1, 10);
    expect(costOf(model('claude-fable-5-2'), usage({ cacheRead: 1_000_000 }))).toBeCloseTo(0.2, 10);
    // A call of every kind at once is the sum of its parts.
    const all = usage({ input: 2000, cacheWrite5m: 300, cacheWrite1h: 14_000, cacheRead: 9000, output: 900 });
    expect(promptOf(all)).toBe(25_300);
    expect(costOf(sonnet, all)).toBeCloseTo((2000 * 2 + 300 * 2.5 + 14_000 * 4 + 9000 * 0.1 + 900 * 10) / 1e6, 12);
  });

  it('is what the provider says it charged, where it says, and unknown for a model with no prices', () => {
    expect(costOf(model('claude-sonnet-5-5'), usage({ input: 1_000_000, reportedUsd: 0.0123 }))).toBe(0.0123);
    expect(costOf(undefined, usage({ input: 5000, output: 400, reportedUsd: 0 }))).toBe(0);
    expect(costOf(undefined, usage({ input: 5000, output: 400 }))).toBeNull();
  });

  it('is at most the whole prompt written for an hour and the whole allowance of output written', () => {
    const sonnet = model('claude-sonnet-5-5');
    expect(mostOf(sonnet, 10_000, 2000)).toBeCloseTo((10_000 * 4 + 2000 * 10) / 1e6, 12);
    for (const one of MODELS) {
      const worst = mostOf(one, 20_000, 3000);
      const real = costOf(one, usage({ input: 1000, cacheWrite1h: 4000, cacheRead: 15_000, output: 3000 }));
      expect(real).not.toBeNull();
      expect(real!).toBeLessThanOrEqual(worst);
    }
  });
});

describe('the guess at a prompt’s tokens', () => {
  it('errs high at first, and learns from what the provider counts', () => {
    const guess = createTokenGuess();
    expect(guess.tokens(3500)).toBe(1200);
    guess.learn(4000, 1000);
    expect(guess.tokens(4000)).toBe(1200);
    // A count far from any text is not believed beyond reason.
    guess.learn(100, 1000);
    expect(guess.tokens(1000)).toBe(600);
  });
});

describe('the cap on a visit', () => {
  it('starts at a dollar, among the steps offered', () => {
    expect(DEFAULT_CAP).toBe(1);
    expect(CAPS).toContain(DEFAULT_CAP);
    expect(createBudget().cap()).toBe(1);
  });

  it('keeps back a call that could carry the visit past it, and counts each call that is made', () => {
    const sonnet = model('claude-sonnet-5-5');
    const budget = createBudget(0.1);
    // At most 10,000 tokens written for an hour and 1500 written out: $0.055.
    expect(budget.allows(sonnet, 10_000, 1500)).toBe(true);
    expect(budget.add(sonnet, usage({ input: 2000, cacheWrite1h: 8000, output: 1200 }))).toBeCloseTo(0.048, 10);
    expect(budget.spent()).toEqual({ calls: 1, usd: expect.closeTo(0.048, 10), tokensIn: 10_000, tokensOut: 1200 });
    expect(budget.reached()).toBe(false);
    // The next call could cost more than what is left: it is not sent.
    expect(budget.allows(sonnet, 10_000, 1500)).toBe(false);
    expect(budget.allows(sonnet, 4000, 1500)).toBe(true);
    // A model on this computer costs nothing, so the cap does not stop it.
    expect(budget.allows(undefined, 10_000, 1500)).toBe(true);
    budget.add(sonnet, usage({ output: 6000 }));
    expect(budget.reached()).toBe(true);
    budget.setCap(1);
    expect(budget.reached()).toBe(false);
    expect(budget.allows(sonnet, 10_000, 1500)).toBe(true);
  });
});

describe('dollars as the interface writes them', () => {
  it('give a tenth of a cent below a dollar and cents above', () => {
    expect(dollars(0)).toBe('$0.000');
    expect(dollars(0.0004)).toBe('under $0.001');
    expect(dollars(0.0312)).toBe('$0.031');
    expect(dollars(1.236)).toBe('$1.24');
  });
});
