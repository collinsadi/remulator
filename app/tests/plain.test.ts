import { describe, expect, it } from 'vitest';
import { REASONS, type Stage } from '@remulator/engine';
import { PLAIN_REASONS, PLAIN_STAGES, plainReason, stageInWords } from '../src/explain/plain';

describe('the night in plain words', () => {
  it('has a plain word for every stage, written with its letter', () => {
    const stages: Stage[] = ['W', 'N1', 'N2', 'N3', 'R'];
    expect(Object.keys(PLAIN_STAGES).sort()).toEqual([...stages].sort());
    expect(stageInWords('N3')).toBe('Deep sleep (N3)');
  });

  it('has plain words for every reason the engine gives for a stage, and each begins with its stage', () => {
    expect(PLAIN_REASONS).toBe(REASONS.length);
    for (const reason of REASONS) {
      const said = plainReason(reason, 30);
      expect(said).not.toBe(reason);
      const stage = reason.split(':')[0] as Stage;
      // "Drifting off" is light sleep, said as it is felt.
      expect(said.startsWith(PLAIN_STAGES[stage]) || (stage === 'N1' && said.startsWith('Drifting off')), `${reason} -> ${said}`).toBe(
        true
      );
      expect(said).not.toMatch(/\{epoch\}|K-complex|spindle|µV|EEG|epoch/);
    }
    expect(plainReason(REASONS[0]!, 30)).toContain('these 30 seconds');
    // An epoch of another length is said as that: nothing here takes thirty seconds for granted.
    expect(plainReason(REASONS[6]!, 4)).toContain('these 4 seconds');
    expect(plainReason('a reason the engine has not got', 30)).toBe('a reason the engine has not got');
  });
});
