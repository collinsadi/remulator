import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetEverything, keepNoteClosed, noteClosed } from '../src/lib/visited';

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

describe('a standing note that the visitor has closed', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is open until it is closed, and then stays closed', () => {
    expect(noteClosed('inside')).toBe(false);
    keepNoteClosed('inside', true);
    expect(noteClosed('inside')).toBe(true);
    // Each note is remembered by its own name.
    expect(noteClosed('another')).toBe(false);
  });

  it('is open again once it has been asked for', () => {
    keepNoteClosed('inside', true);
    keepNoteClosed('inside', false);
    expect(noteClosed('inside')).toBe(false);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('is open again when the page forgets what it has kept', () => {
    keepNoteClosed('inside', true);
    forgetEverything();
    expect(noteClosed('inside')).toBe(false);
  });

  it('is open on every visit where nothing can be kept, and closing it does no harm', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      }
    });
    expect(() => keepNoteClosed('inside', true)).not.toThrow();
    expect(noteClosed('inside')).toBe(false);
  });
});
