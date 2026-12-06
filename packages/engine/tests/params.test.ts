import { describe, expect, it } from 'vitest';
import { parameters } from '../src/index.ts';

describe('every parameter', () => {
  it('has a unique id', () => {
    const ids = parameters.map((parameter) => parameter.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('says what it does, in what unit, and where it came from', () => {
    const incomplete = parameters.filter(
      (parameter) =>
        !parameter.does.trim() ||
        parameter.unit === undefined ||
        !parameter.source.citation.trim() ||
        typeof parameter.source.read !== 'boolean'
    );
    expect(incomplete.map((parameter) => parameter.id)).toEqual([]);
  });
});
