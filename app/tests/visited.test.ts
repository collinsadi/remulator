import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetEverything,
  hasAsked,
  keepDay,
  keepOnShow,
  lastDay,
  learned,
  markLearned,
  keepNoteClosed,
  ratWasOnShow,
  keepSingleKeysAsTheyWere,
  markAsked,
  noteClosed,
  setSingleKeys,
  singleKeysOn
} from '../src/lib/visited';
import { forgetLevel, keptLevel, setLevel } from '../src/session/levels';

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

describe('a rat’s day, kept for the next visit', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is kept as the link that reopens it, beside the night', () => {
    expect(lastDay()).toBeNull();
    keepDay('#day=1.abc');
    expect(lastDay()).toBe('#day=1.abc');
    expect(localStorage.getItem('remulator:night')).toBeNull();
  });

  it('opens the next visit only while it was the last on show', () => {
    expect(ratWasOnShow()).toBe(false);
    keepOnShow(true);
    expect(ratWasOnShow()).toBe(true);
    // A person's night put back on show leaves nothing kept of which was on show.
    keepOnShow(false);
    expect(ratWasOnShow()).toBe(false);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('is forgotten with everything else', () => {
    keepDay('#day=1.abc');
    keepOnShow(true);
    forgetEverything();
    expect(lastDay()).toBeNull();
    expect(ratWasOnShow()).toBe(false);
  });
});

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

describe('single keys, which go with the level until they are set by hand', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
    forgetLevel();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('are off for a beginner and on for an expert, and off before the question is answered', () => {
    expect(singleKeysOn()).toBe(false);
    setLevel('expert');
    expect(singleKeysOn()).toBe(true);
    setLevel('beginner');
    expect(singleKeysOn()).toBe(false);
  });

  it('stay as they were set by hand, whatever the level', () => {
    setLevel('beginner');
    setSingleKeys(true);
    expect(singleKeysOn()).toBe(true);
    setLevel('expert');
    setSingleKeys(false);
    expect(singleKeysOn()).toBe(false);
    setLevel('beginner');
    expect(singleKeysOn()).toBe(false);
  });

  it('stay on for a visitor who had them before there were levels, and off for one who had turned them off', () => {
    // Before there were levels, nothing kept meant on.
    keepSingleKeysAsTheyWere();
    setLevel('beginner');
    expect(singleKeysOn()).toBe(true);
    // And "off" was kept as that.
    localStorage.setItem('remulator:single-keys', 'off');
    keepSingleKeysAsTheyWere();
    expect(singleKeysOn()).toBe(false);
  });

  it('are asked of the level again once the page has forgotten what it kept', () => {
    setLevel('expert');
    setSingleKeys(false);
    forgetEverything();
    expect(keptLevel()).toBeNull();
    expect(singleKeysOn()).toBe(false);
    setLevel('expert');
    expect(singleKeysOn()).toBe(true);
  });
});

describe('that the visitor has asked what something is', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is kept once they have, and forgotten with everything else', () => {
    expect(hasAsked()).toBe(false);
    markAsked();
    expect(hasAsked()).toBe(true);
    expect(localStorage.getItem('remulator:asked')).toBe('yes');
    forgetEverything();
    expect(hasAsked()).toBe(false);
  });

  it('is not kept where nothing can be: the hint is shown again on the next visit', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    });
    expect(() => markAsked()).not.toThrow();
    expect(hasAsked()).toBe(false);
  });
});

describe('the lessons a visitor has taken', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('are kept by name, each once, in the order they were taken, and forgotten with everything else', () => {
    expect(learned()).toEqual([]);
    markLearned('rem-sleep');
    markLearned('awake');
    markLearned('rem-sleep');
    expect(learned()).toEqual(['rem-sleep', 'awake']);
    forgetEverything();
    expect(learned()).toEqual([]);
  });

  it('are none where what was kept cannot be read', () => {
    localStorage.setItem('remulator:learned', 'not a list');
    expect(learned()).toEqual([]);
    localStorage.setItem('remulator:learned', '{"a":1}');
    expect(learned()).toEqual([]);
    localStorage.setItem('remulator:learned', '["awake", 3]');
    expect(learned()).toEqual(['awake']);
  });
});
