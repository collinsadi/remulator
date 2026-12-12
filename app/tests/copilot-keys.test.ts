import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keepKeysIn, keys, shapeOf } from '../src/copilot/key/keys.ts';
import { ITERATIONS, WrongPassphrase, isSealedSecret, seal, unseal } from '../src/copilot/key/vault.ts';

const ANTHROPIC = 'sk-ant-api03-' + 'Test0Key1'.repeat(10);
const OPENROUTER = 'sk-or-v1-' + '0123456789abcdef'.repeat(4);

/** A browser's storage, as far as the keys use it. */
function storage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => void items.set(name, value),
    removeItem: (name: string) => void items.delete(name)
  };
}

describe('the vault', () => {
  it('opens what it sealed with the same passphrase, and nothing sealed shows the secret', async () => {
    const sealed = await seal(ANTHROPIC, 'correct horse');
    expect(isSealedSecret(sealed)).toBe(true);
    expect(sealed.iterations).toBe(ITERATIONS);
    expect(JSON.stringify(sealed)).not.toContain('Test0Key1');
    expect(await unseal(sealed, 'correct horse')).toBe(ANTHROPIC);
    // Each seal is salted afresh.
    expect((await seal(ANTHROPIC, 'correct horse')).data).not.toBe(sealed.data);
  });

  it('refuses a wrong passphrase, and a record changed since it was sealed', async () => {
    const sealed = await seal(ANTHROPIC, 'correct horse');
    await expect(unseal(sealed, 'battery staple')).rejects.toBeInstanceOf(WrongPassphrase);
    const bytes = Uint8Array.from(atob(sealed.data), (char) => char.charCodeAt(0));
    bytes[3] = bytes[3]! ^ 1;
    const changed = { ...sealed, data: btoa(String.fromCharCode(...bytes)) };
    await expect(unseal(changed, 'correct horse')).rejects.toBeInstanceOf(WrongPassphrase);
  });

  it('knows a record it could have written from anything else', () => {
    for (const other of [
      null,
      'text',
      {},
      { version: 2 },
      { version: 1, kdf: 'PBKDF2-SHA-256', iterations: 1000, salt: 'a', iv: 'b', data: 'c' }
    ])
      expect(isSealedSecret(other)).toBe(false);
  });
});

describe('the keys', () => {
  let kept: ReturnType<typeof storage>;
  beforeEach(() => {
    kept = storage();
    keepKeysIn(kept);
  });
  afterEach(() => keepKeysIn(null));

  it('are held for the visit only, unless the visitor asks to keep one', async () => {
    expect(keys.status('anthropic')).toBe('none');
    await keys.use('anthropic', `  ${ANTHROPIC}\n`);
    expect(keys.get('anthropic')).toBe(ANTHROPIC);
    expect(keys.status('anthropic')).toBe('ready');
    expect(kept.items.size).toBe(0);
    await expect(keys.use('anthropic', '   ')).rejects.toThrow(/empty/);
  });

  it('are kept locked, and only locked: what is written holds no part of the key', async () => {
    await keys.use('openrouter', OPENROUTER, 'a long passphrase');
    expect([...kept.items.keys()]).toEqual(['remulator:copilot-key:openrouter']);
    const written = [...kept.items.values()].join('');
    expect(written).not.toContain(OPENROUTER);
    expect(written).not.toContain('0123456789abcdef');
    expect(keys.kept('openrouter')).toBe(true);
  });

  it('come back locked on the next visit, and open only to the passphrase', async () => {
    await keys.use('anthropic', ANTHROPIC, 'a long passphrase');
    keys.lock('anthropic');
    expect(keys.status('anthropic')).toBe('locked');
    expect(keys.get('anthropic')).toBeNull();
    await expect(keys.unlock('anthropic', 'not the passphrase')).rejects.toBeInstanceOf(WrongPassphrase);
    expect(keys.status('anthropic')).toBe('locked');
    await keys.unlock('anthropic', 'a long passphrase');
    expect(keys.get('anthropic')).toBe(ANTHROPIC);
  });

  it('open together where one passphrase locked them all', async () => {
    await keys.use('anthropic', ANTHROPIC, 'a long passphrase');
    await keys.use('openrouter', OPENROUTER, 'another passphrase');
    keys.lock('anthropic');
    keys.lock('openrouter');
    await expect(keys.unlockAll('nothing at all')).rejects.toBeInstanceOf(WrongPassphrase);
    expect(await keys.unlockAll('a long passphrase')).toEqual(['anthropic']);
    expect(keys.status('openrouter')).toBe('locked');
    expect(await keys.unlockAll('another passphrase')).toEqual(['openrouter']);
    // Nothing left locked: nothing to open, and nothing wrong.
    expect(await keys.unlockAll('anything')).toEqual([]);
  });

  it('are each their own: a key used for the visit only takes the place of one kept before', async () => {
    await keys.use('anthropic', ANTHROPIC, 'a long passphrase');
    await keys.use('openrouter', OPENROUTER);
    expect(keys.kept('anthropic')).toBe(true);
    expect(keys.kept('openrouter')).toBe(false);
    await keys.use('anthropic', ANTHROPIC.replace('Test', 'Next'));
    expect(keys.kept('anthropic')).toBe(false);
  });

  it('are forgotten, one or all, from memory and from the browser, and say so to whoever listens', async () => {
    let told = 0;
    const stop = keys.subscribe(() => (told += 1));
    await keys.use('anthropic', ANTHROPIC, 'a long passphrase');
    await keys.use('local', 'a bearer key for a server here');
    keys.forget('anthropic');
    expect(keys.status('anthropic')).toBe('none');
    expect(kept.items.size).toBe(0);
    expect(keys.get('local')).not.toBeNull();
    keys.forgetAll();
    expect(keys.get('local')).toBeNull();
    stop();
    expect(told).toBe(4);
  });
});

describe('the shape of a pasted key', () => {
  it('names the provider it looks as if it belongs to, and nothing for anything else', () => {
    expect(shapeOf(ANTHROPIC)).toBe('anthropic');
    expect(shapeOf(` ${OPENROUTER} `)).toBe('openrouter');
    expect(shapeOf(OPENROUTER.slice(0, -1))).toBeNull();
    expect(shapeOf('sk-proj-abcdef')).toBeNull();
    expect(shapeOf('')).toBeNull();
  });
});
