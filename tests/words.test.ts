import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A sleeper here has an age, a sex, a build, a tone of skin and a kind of hair. None is sorted into
// a group of people by descent. The head model's sampler can be steered toward such groups, and is
// never steered by hand: a head is drawn from a seed alone, and kept as its numbers. So nothing the
// site is made from, and nothing a sleeper is built from, names such a group or the idea of one.
// This file is the one place the words stand.

const root = join(import.meta.dirname, '..');

// What the site is made from, and what the sleepers are built from.
const WHERE = ['app', 'packages/engine/src', 'tools/assets/src', 'tools/assets/recipes'];
// A copy of someone else's code, kept as it came.
const NOT = ['app/src/components/liquid-glass/'];

const WORDS: readonly RegExp[] = [
  /ethnic/i,
  /\bracial/i,
  // The word alone, not a method of that name.
  /(?<![.\w])race(?![\w(])/i,
  /\bgender/i,
  /demograph/i,
  /caucasian/i,
  /middle[ -]eastern/i,
  /\basian\b/i,
  /\bafrican/i,
  /hispanic/i,
  /latino/i
];

function kept(): string[] {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...WHERE], {
    cwd: root,
    encoding: 'utf8'
  })
    .split('\0')
    .filter((file) => file && !NOT.some((folder) => file.startsWith(folder)));
}

describe('what the site and the sleepers are made from', () => {
  it('sorts no one into a group of people', () => {
    const files = kept();
    expect(files.length).toBeGreaterThan(100);
    const found: string[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = readFileSync(join(root, file), 'utf8');
      } catch {
        // Listed by git and gone from the folder: nothing to read.
        continue;
      }
      // A picture or a typeface is not words.
      if (text.includes('\0')) continue;
      text.split('\n').forEach((line, index) => {
        for (const word of WORDS) if (word.test(line)) found.push(`${file}:${index + 1}: ${word.source}`);
      });
    }
    expect(found).toEqual([]);
  });

  it('would notice such a word, and lets a method called race be', () => {
    const caught = (line: string): boolean => WORDS.some((word) => word.test(line));
    for (const line of ['ethnicity: 2', 'by race and age', "group: 'Asian'", 'a racial group', 'gender_weights = (0, 1)', 'Demographics']) {
      expect(caught(line), line).toBe(true);
    }
    for (const line of ['await Promise.race([a, b])', 'the trace is flat', 'embrace', 'a braced leg', 'caucus']) {
      expect(caught(line), line).toBe(false);
    }
  });
});
