import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  keepGrade,
  keepMystery,
  keepNamed,
  keepStretch,
  keptMystery,
  keptStretch,
  namedMysteries,
  nightName,
  pastGrades
} from '../src/score/kept';
import { forgetEverything } from '../src/lib/visited';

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

describe('what a scorer has done, kept in the browser', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new Kept());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the pages of a night scored so far, under the night’s name, and forgets them when asked', () => {
    const night = nightName('{"seed":7}');
    expect(nightName('{"seed":7}')).toBe(night);
    expect(nightName('{"seed":8}')).not.toBe(night);
    expect(keptStretch(night)).toBeNull();
    keepStretch(night, { from: 10, to: 130, said: { 10: 'W', 11: 'N1' } });
    expect(keptStretch(night)).toEqual({ from: 10, to: 130, said: { 10: 'W', 11: 'N1' } });
    expect(keptStretch(nightName('{"seed":8}'))).toBeNull();
    keepStretch(night, null);
    expect(keptStretch(night)).toBeNull();
  });

  it('reads back only what a stretch can hold: pages inside it, scored as one of the five stages', () => {
    const night = nightName('a night');
    localStorage.setItem(`remulator:score:${night}`, JSON.stringify({ from: 10, to: 20, said: { 9: 'W', 12: 'N2', 13: 'X', 25: 'R' } }));
    expect(keptStretch(night)).toEqual({ from: 10, to: 20, said: { 12: 'N2' } });
    localStorage.setItem(`remulator:score:${night}`, JSON.stringify({ from: 20, to: 10, said: {} }));
    expect(keptStretch(night)).toBeNull();
    localStorage.setItem(`remulator:score:${night}`, 'not a stretch');
    expect(keptStretch(night)).toBeNull();
  });

  it('keeps the events marked on a stretch: only marks, and only those that lie on its pages', () => {
    const night = nightName('a night marked');
    const marks = [
      { kind: 'apnea', start: 3010, end: 3026 },
      { kind: 'spindle', start: 3040, end: 3041 },
      { kind: 'arousal', start: 2990, end: 2994 },
      { kind: 'limb-movement', start: 3100.5, end: 3102 }
    ];
    localStorage.setItem(`remulator:score:${night}`, JSON.stringify({ from: 100, to: 120, said: { 100: 'N2' }, marks }));
    expect(keptStretch(night)).toEqual({ from: 100, to: 120, said: { 100: 'N2' }, marks: [marks[0], marks[3]] });
    keepStretch(night, { from: 100, to: 120, said: {}, marks: [{ kind: 'hypopnea', start: 3300, end: 3318 }] });
    expect(keptStretch(night)?.marks).toEqual([{ kind: 'hypopnea', start: 3300, end: 3318 }]);
    keepStretch(night, { from: 100, to: 120, said: {} });
    expect(keptStretch(night)).toEqual({ from: 100, to: 120, said: {} });
  });

  it('keeps the most recent grades, the newest first, and clearing the saved data clears them', () => {
    for (let at = 1; at <= 25; at += 1) keepGrade({ at, night: 'Sam', pages: 120, agreement: 0.8, kappa: 0.7 });
    const grades = pastGrades();
    expect(grades).toHaveLength(20);
    expect(grades[0]!.at).toBe(25);
    keepStretch(nightName('a night'), { from: 0, to: 2, said: {} });
    forgetEverything();
    expect(pastGrades()).toEqual([]);
    expect(keptStretch(nightName('a night'))).toBeNull();
  });

  it('carries on without keeping anything where the browser keeps nothing', () => {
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
    expect(() => keepStretch('x', { from: 0, to: 1, said: {} })).not.toThrow();
    expect(keptStretch('x')).toBeNull();
    expect(() => keepGrade({ at: 1, night: 'Sam', pages: 1, agreement: 1, kappa: 1 })).not.toThrow();
    expect(pastGrades()).toEqual([]);
  });

  it('keeps the mystery being met until it is named, and each named once, the latest first', () => {
    expect(keptMystery()).toBeNull();
    keepMystery('narcolepsy.leo.50');
    expect(keptMystery()).toBe('narcolepsy.leo.50');
    keepMystery(null);
    expect(keptMystery()).toBeNull();
    expect(namedMysteries()).toEqual([]);
    keepNamed({ at: 1, id: 'narcolepsy.leo.50', said: 'depression' });
    keepNamed({ at: 2, id: 'bruxism.sam.91', said: 'bruxism' });
    keepNamed({ at: 3, id: 'narcolepsy.leo.50', said: 'narcolepsy' });
    expect(namedMysteries()).toEqual([
      { at: 3, id: 'narcolepsy.leo.50', said: 'narcolepsy' },
      { at: 2, id: 'bruxism.sam.91', said: 'bruxism' }
    ]);
    // What is not a mystery named is not read as one.
    localStorage.setItem('remulator:mysteries', JSON.stringify([{ at: 'x' }, 7, { at: 4, id: 'jet-lag.ada.140', said: 'jet-lag' }]));
    expect(namedMysteries()).toEqual([{ at: 4, id: 'jet-lag.ada.140', said: 'jet-lag' }]);
    localStorage.setItem('remulator:mysteries', '{');
    expect(namedMysteries()).toEqual([]);
  });
});
