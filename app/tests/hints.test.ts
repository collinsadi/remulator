import { describe, expect, it } from 'vitest';
import { REASONS } from '@remulator/engine';
import { PLAIN_STAGES } from '../src/explain/plain.ts';
import { HINTED_RULES, hintFor } from '../src/score/hints.ts';

/** A stage, named by its letters or in words, as a hint must never name it. */
const LETTERS = /\b(W|N1|N2|N3|R|NREM|REM)\b/;
const WORDS = new RegExp(`\\b(${[...Object.values(PLAIN_STAGES), 'wake', 'awake', 'waking'].join('|')})\\b`, 'i');
/** The laboratory's rows, which a page is scored on. */
const SCORED_ON = ['F4-M1', 'C4-M1', 'O2-M1', 'E1-M2', 'E2-M2'];

describe('the hints for a page', () => {
  it('give every rule the engine scores by three steps: a question, where to look, and part of the reason', () => {
    expect(HINTED_RULES).toBe(REASONS.length);
    for (const rule of REASONS) {
      const steps = hintFor(rule);
      expect(steps, rule).toHaveLength(3);
      expect(steps[0], rule).toMatch(/\?$/);
      expect(steps[1], rule).toMatch(/^Look .*\.$/);
      expect(steps[2], rule).toMatch(/\.$/);
    }
    expect(hintFor('a rule the engine does not have')).toEqual([]);
  });

  it('never name a stage, on any step of any path, so that the answer is never given first', () => {
    for (const rule of REASONS)
      hintFor(rule).forEach((step, at) => {
        expect(step, `${rule}, step ${at + 1}`).not.toMatch(LETTERS);
        expect(step, `${rule}, step ${at + 1}`).not.toMatch(WORDS);
      });
  });

  it('send the scorer only to the channels a page is scored on', () => {
    for (const rule of REASONS)
      for (const step of hintFor(rule))
        for (const [label] of step.matchAll(/\b[A-Z]\d-M\d\b/g)) expect(SCORED_ON, `${rule}: ${label}`).toContain(label);
  });
});
