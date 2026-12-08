import { describe, expect, it } from 'vitest';
import { arrivalWords, megabytes } from '../src/workbench/arrival';

describe('what is said of files that are coming', () => {
  it('is in megabytes to one place, in figures and in words', () => {
    expect(megabytes(9_208_082)).toBe('9.2');
    expect(arrivalWords(4_100_000, 9_208_082)).toEqual({ seen: '4.1 of 9.2 MB', said: '4.1 of 9.2 megabytes', share: 45 });
  });

  it('is never more than all of it, and nothing of nothing', () => {
    expect(arrivalWords(12, 10).share).toBe(100);
    expect(arrivalWords(0, 0).share).toBe(0);
  });
});
