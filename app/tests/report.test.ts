import type { DreamReport } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { INVENTED, reportShape, reportWords } from '../src/explain/report.ts';

const told = (change: Partial<DreamReport>): DreamReport => ({
  at: 3600,
  stage: 'R',
  experience: 'recalled',
  length: 'long',
  vivid: 0.8,
  story: true,
  lucid: false,
  cue: false,
  ...change
});

// What a woken sleeper says, in words: the engine's facts said plainly, and words made up to fit them said to be invented.
describe('what a woken sleeper says', () => {
  it('says the shape of a dream in the engine’s own terms, and nothing invented', () => {
    expect(reportShape(told({}))).toBe('Asked, they told a dream: long, vivid, lived through, seen and heard.');
    expect(reportShape(told({ length: 'medium', vivid: 0.4, story: false }))).toBe(
      'Asked, they told a dream: not long, clear enough, more thought than seen.'
    );
    expect(reportShape(told({ experience: 'none', length: null, vivid: null, story: null }))).toBe(
      'Asked, they said there had been no dream.'
    );
    expect(reportShape(told({ experience: 'awake', stage: 'W' }))).toBe('They had been awake.');
    expect(reportShape(told({})).includes('“')).toBe(false);
    expect(reportShape(told({ lucid: true }))).toBe(
      'Asked, they told a dream: long, vivid, lived through, seen and heard, and they knew it was a dream.'
    );
    expect(reportShape(told({ cue: true }))).toBe(
      'Asked, they told a dream: long, vivid, lived through, seen and heard, with the cue in it.'
    );
  });

  it('gives a dream words only beside the label that says they are invented, the same words for the same awakening', () => {
    for (const length of ['short', 'medium', 'long'] as const) {
      for (const story of [true, false]) {
        const words = reportWords(told({ length, story }));
        expect(words).toContain('“');
        expect(words.endsWith(INVENTED)).toBe(true);
        expect(reportWords(told({ length, story }))).toBe(words);
      }
    }
    expect(reportWords(told({ experience: 'unrecalled', length: null, vivid: null, story: null }))).not.toContain('“');
  });
});
