import { describe, expect, it } from 'vitest';
import { CATALOGUE, REASONS } from '@remulator/engine';
import { PACK_NAME, referencePack } from '../src/copilot/pack.ts';
import { CONDITION_WORDS, NOT_A_DIAGNOSIS } from '../src/sheets/given.ts';

describe('the reference pack', () => {
  const pack = referencePack();

  it('is the same text, byte for byte, each time it is made', () => {
    expect(referencePack()).toBe(pack);
  });

  it('holds every scoring rule, every device, every condition, and says it is a simulator', () => {
    expect(pack.startsWith(`# ${PACK_NAME}\n\n${NOT_A_DIAGNOSIS}`)).toBe(true);
    for (const reason of REASONS) expect(pack).toContain(reason);
    for (const device of CATALOGUE) expect(pack).toContain(`### ${device.name} (${device.id})`);
    for (const words of CONDITION_WORDS) expect(pack).toContain(`- ${words.name}: ${words.does}`);
    // And that a rat's day is shown too, and where.
    expect(pack).toMatch(/## A laboratory rat\n\n- The Studio also shows a laboratory rat’s day, on a bench of its own/);
  });

  it('is long enough to be kept in a provider’s cache, and short enough to cost little', () => {
    // A cache keeps a prefix of 1,024 tokens or more; about 3.5 characters make a token.
    expect(pack.length).toBeGreaterThan(1024 * 4);
    expect(pack.length).toBeLessThan(60_000);
  });

  it('carries no address of any kind', () => {
    expect(pack).not.toMatch(/https?:|www\.|\.com\b|\.org\b/);
  });
});
