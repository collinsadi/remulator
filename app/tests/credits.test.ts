import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CREDITS } from '../src/lib/credits.ts';

/** The rows of the ledger's tables of what ships: each as its cells, by the name at the head of its column. */
function ledger(): Record<string, string>[] {
  const text = readFileSync(join(import.meta.dirname, '../../docs/assets-ledger.md'), 'utf8');
  const rows: Record<string, string>[] = [];
  let [section, head]: [string, string[]] = ['', []];
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) section = line.slice(3).trim();
    if (!line.startsWith('|') || !['Code and type', 'Pictures, models and data'].includes(section)) continue;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim());
    if (cells.every((cell) => /^-+$/.test(cell))) continue;
    if (cells[0] === 'What') head = cells;
    else rows.push(Object.fromEntries(head.map((name, at) => [name, cells[at] ?? ''])));
  }
  return rows;
}

describe('the credits', () => {
  const rows = ledger();
  // What is the project's own is owed no credit, and has no line among the credits.
  const owed = rows.filter((row) => row.Credit !== '');
  const plain = (text: string): string => text.replace(/`/g, '');

  it('are read from a ledger that has lines to read', () => {
    expect(rows.length).toBeGreaterThanOrEqual(14);
    expect(owed.length).toBeLessThan(rows.length);
    for (const row of rows) expect(row.Licence).not.toBe('');
  });

  it("have a line for everything in the ledger that came from somewhere else, in the ledger's order", () => {
    expect(CREDITS).toHaveLength(owed.length);
    owed.forEach((row, at) => {
      const credit = CREDITS[at]!;
      // The credit is the ledger's own words: where the ledger says that none is owed, the makers are named all the same.
      expect(row.Credit!.replace(/^None is owed\. /, '')).toBe(credit.credit);
      // The licence is the one the ledger names first, before it says where it was read.
      expect(plain(row.Licence!).startsWith(credit.licence)).toBe(true);
      // And it is the same thing: the ledger's line begins with what the credit calls it, or names it.
      const [called] = credit.what.split(',');
      expect(plain(row.What!).toLowerCase()).toContain(called!.toLowerCase());
    });
  });

  it('name only licences that allow a public commercial site', () => {
    const allowed = [
      'MIT',
      'ISC',
      'Apache-2.0',
      'SIL Open Font License 1.1',
      'CC0',
      'CC0 1.0',
      'BSD-3-Clause',
      'BSD-2-Clause',
      'CC BY 4.0'
    ];
    for (const credit of CREDITS) expect(allowed).toContain(credit.licence);
  });
});
