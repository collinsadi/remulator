import { describe, expect, it } from 'vitest';
import { PLAIN_QUERIES, wantsPlainLook } from '../src/lib/plain-look.ts';

const none = () => false;

describe('the plain look', () => {
  it('is off when nothing asks for it', () => {
    expect(wantsPlainLook(none, null)).toBe(false);
  });

  it.each(PLAIN_QUERIES)('is on when the system asks: %s', (query) => {
    expect(wantsPlainLook((asked) => asked === query, null)).toBe(true);
  });

  it('is on when the visitor chose it, whatever the system says', () => {
    expect(wantsPlainLook(none, 'on')).toBe(true);
  });

  it('stays off when the visitor chose glass, whatever the system says', () => {
    expect(wantsPlainLook(() => true, 'off')).toBe(false);
  });
});
