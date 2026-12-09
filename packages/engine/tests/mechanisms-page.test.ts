import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mechanismsPage } from '../src/model/mechanisms-page.ts';
import { CLAIMS, GROUPS, MISSING, NOT_SHOWN, TEACHING_MODEL } from '../src/model/mechanisms.ts';

describe('the page of the groups of neurons', () => {
  // The page is written from the engine's own data by `npm run mechanisms`.
  const page = new URL('../../../docs/science/mechanisms.md', import.meta.url);
  // What a formatter may change is left out: the rule under a table's head, runs of spaces, and where a line is broken.
  const plain = (text: string): string =>
    text
      .split('\n')
      .filter((line) => !/^\|[\s|:-]+\|$/.test(line.trim()))
      .map((line) =>
        line
          .replace(/\s+/g, ' ')
          .replace(/ ?\| ?/g, '|')
          .trim()
      )
      .filter(Boolean)
      .join(' ');

  it('says what the engine says', () => {
    expect(existsSync(page)).toBe(true);
    // If this fails, run `npm run mechanisms`.
    expect(plain(readFileSync(page, 'utf8'))).toBe(plain(mechanismsPage()));
  });

  it('names every group, each number a group changes, every claim and every source', () => {
    const text = mechanismsPage();
    expect(text).toContain(TEACHING_MODEL);
    for (const group of GROUPS) {
      expect(text).toContain(`### ${group.name}`);
      for (const line of [group.does, group.less, group.more, group.doubt, group.transmitter, group.place]) expect(text).toContain(line);
      for (const change of [...group.tables.less, ...group.tables.more]) expect(text).toContain(`| \`${change.id}\` |`);
      for (const source of group.sources) expect(text).toContain(`(${source.url})`);
    }
    for (const { claim, rests } of CLAIMS) {
      expect(text).toContain(claim);
      expect(text).toContain(rests);
    }
    for (const { name } of MISSING) expect(text).toContain(`**${name}.**`);
    for (const { what } of NOT_SHOWN) expect(text).toContain(`**${what}.**`);
    // No number of the page is a parameter the register does not have.
    expect(text).not.toMatch(/\| `[^`]+` \|\s*\|/);
  });
});
