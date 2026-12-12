import { describe, expect, it } from 'vitest';
import { REASONS } from '@remulator/engine';
import { CONDITION_NAMES, givenAway } from '../src/copilot/tutor.ts';
import { hintFor } from '../src/score/hints.ts';
import { CONDITION_WORDS } from '../src/sheets/given.ts';

const page = (marks: Parameters<typeof givenAway>[1]['page'] = { marks: [] }) => ({ page: marks, mystery: false });

describe('what an answer would give away', () => {
  it('finds a stage named, in any of its forms, while the page in view is still to be scored', () => {
    for (const said of [
      'This page is N2.',
      'It looks like REM to me.',
      'The sleeper is awake here.',
      'That is deep sleep.',
      'Stage 2, I think.'
    ])
      expect(givenAway(said, page()), said).not.toEqual([]);
    expect(givenAway('This page is N2.', { page: null, mystery: false })).toEqual([]);
    expect(givenAway('The Remulator shows remarkable waves.', page())).toEqual([]);
  });

  it('finds a mark that is on the page, and lets the name of one that is not go by', () => {
    expect(givenAway('There is an arousal at its end.', page({ marks: ['arousal'] }))).toEqual(['arousal']);
    expect(givenAway('There is an arousal at its end.', page({ marks: ['apnea'] }))).toEqual([]);
    expect(givenAway('Two apneas and a leg kick.', page({ marks: ['apnea', 'limb-movement'] }))).toEqual(['apneas', 'leg kick']);
  });

  it('lets every one of the built-in hints through: none names a stage', () => {
    for (const reason of REASONS) for (const step of hintFor(reason)) expect(givenAway(step, page()), step).toEqual([]);
  });

  it('finds the name of any condition while a mystery sleeper is unnamed', () => {
    expect(givenAway('It could be narcolepsy, or RBD.', { page: null, mystery: true })).toEqual(['narcolepsy', 'RBD']);
    expect(givenAway('It could be narcolepsy.', { page: null, mystery: false })).toEqual([]);
    for (const words of CONDITION_WORDS) {
      expect(CONDITION_NAMES[words.id].length, words.id).toBeGreaterThan(0);
      expect(givenAway(`Perhaps ${words.name.toLowerCase()}.`, { page: null, mystery: true }), words.name).not.toEqual([]);
    }
  });
});
