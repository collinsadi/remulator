import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_CHOICES, choices, choicesFrom } from '../src/copilot/choices.ts';
import { keepKeysIn, keys } from '../src/copilot/key/keys.ts';
import { forgetEverything } from '../src/lib/visited.ts';

/** What a browser keeps for a page, as the page sees it: each thing kept is a property of it. */
class Kept {
  getItem(key: string): string | null {
    return Object.hasOwn(this, key) ? (this as unknown as Record<string, string>)[key]! : null;
  }
  setItem(key: string, value: string): void {
    (this as unknown as Record<string, string>)[key] = value;
  }
  removeItem(key: string): void {
    delete (this as unknown as Record<string, string>)[key];
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new Kept());
  keepKeysIn(null);
  choices.reset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the Copilot’s choices', () => {
  it('start as the first choices, and keep only what is still offered', () => {
    expect(choicesFrom(null)).toEqual(FIRST_CHOICES);
    expect(choicesFrom('not json')).toEqual(FIRST_CHOICES);
    expect(choicesFrom('[1, 2]')).toEqual(FIRST_CHOICES);
    const kept = {
      provider: 'local',
      main: 'claude-opus-5-5',
      cap: 2,
      endpoint: 'http://localhost:1234/v1',
      localModel: 'qwen3',
      localTools: false
    };
    expect(choicesFrom(JSON.stringify(kept))).toEqual(kept);
    // A model, a provider or a cap that is no longer offered falls back to the first choice, and the rest stays.
    const stale = { ...kept, provider: 'elsewhere', main: 'claude-haiku-5-5', cap: 1000 };
    expect(choicesFrom(JSON.stringify(stale))).toEqual({ ...kept, provider: 'anthropic', main: 'claude-sonnet-5-5', cap: 1 });
    expect(choicesFrom(JSON.stringify({ endpoint: 'x'.repeat(500) })).endpoint).toHaveLength(200);
  });

  it('are kept in this browser, said to whoever listens, and read again on the next visit', () => {
    let heard = 0;
    const stop = choices.subscribe(() => (heard += 1));
    choices.set({ provider: 'openrouter', cap: 0.5 });
    expect(heard).toBe(1);
    expect(choices.get()).toMatchObject({ provider: 'openrouter', cap: 0.5 });
    stop();
    choices.reset();
    expect(choices.get()).toMatchObject({ provider: 'openrouter', cap: 0.5 });
  });

  it('are forgotten with everything else, and so is a key held for the visit', async () => {
    choices.set({ provider: 'local', endpoint: 'http://localhost:11434/v1' });
    await keys.use('anthropic', 'sk-ant-' + 'a'.repeat(40));
    expect(keys.status('anthropic')).toBe('ready');
    forgetEverything();
    expect(choices.get()).toEqual(FIRST_CHOICES);
    expect(keys.status('anthropic')).toBe('none');
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
