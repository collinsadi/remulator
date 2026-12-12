import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parameters } from '../src/index.ts';
// A rat's numbers are named only where a rat is made; the page names them with the rest.
import '../src/params/rat.ts';

// The page of parameters is written from the register by `npm run parameters`.
const page = new URL('../../../docs/science/parameters.md', import.meta.url);

describe('the page of parameters', () => {
  it('names every parameter with the value the engine uses', () => {
    expect(existsSync(page)).toBe(true);
    const rows = new Map<string, string>();
    for (const line of readFileSync(page, 'utf8').split('\n')) {
      const cells = line.split('|').map((cell) => cell.trim());
      const id = /^`(.+)`$/.exec(cells[1] ?? '');
      if (id) rows.set(id[1]!, cells[2]!);
    }
    const stale = parameters.filter((parameter) => {
      const value = typeof parameter.value === 'number' ? String(parameter.value) : `${parameter.value[0]} to ${parameter.value[1]}`;
      return rows.get(parameter.id) !== value;
    });
    // If this fails, run `npm run parameters`.
    expect(stale.map((parameter) => parameter.id)).toEqual([]);
    expect(rows.size).toBe(parameters.length);
  });
});
