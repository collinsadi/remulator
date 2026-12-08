import { describe, expect, it } from 'vitest';
import { CONTACT_WORDS, crowded, labelOf } from '../src/stage/labels.ts';

describe("the names of a band's electrodes, over the scene", () => {
  it('say the place, and how it touches the head where that is known', () => {
    expect(labelOf('AF7', { AF7: 'good', TP9: 'off' })).toBe('AF7 · Good');
    expect(labelOf('TP9', { AF7: 'good', TP9: 'off' })).toBe('TP9 · Off');
    // A place of which nothing is said, and a band of which nothing is said, are named and no more.
    expect(labelOf('Fpz', { AF7: 'good' })).toBe('Fpz');
    expect(labelOf('AF8', null)).toBe('AF8');
    expect(Object.values(CONTACT_WORDS)).toEqual(['Good', 'Fair', 'Poor', 'Off']);
  });

  it('are shown only while there is room for them', () => {
    const at = (x: number, y: number, seen = true) => ({ x, y, seen });
    // Close on a head the marks are far apart in the window.
    expect(crowded([at(400, 300), at(700, 300), at(550, 260)])).toBe(false);
    // From across the room they are a few pixels apart, and their names would lie on one another.
    expect(crowded([at(700, 180), at(735, 180), at(718, 176)])).toBe(true);
    // A mark that cannot be seen has no label to be in the way.
    expect(crowded([at(700, 180), at(735, 180, false)])).toBe(false);
    expect(crowded([])).toBe(false);
  });
});
