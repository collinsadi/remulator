import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packFaults } from '../app/pack.ts';

const root = join(import.meta.dirname, '..');
const packed = join(root, 'tools/assets/out/packed');
const lock = join(root, 'tools/assets/pack.lock.json');

// The site is built from the sleepers' files as they are kept in the repository, and only if each
// is the file the lock names.
describe('the sleepers as the site is sent them', () => {
  it('are in the repository, each the file the lock names', () => {
    expect(packFaults(packed, lock)).toEqual([]);
  });

  it('are those the stage can ask for, and no others', () => {
    const { sleepers } = JSON.parse(readFileSync(lock, 'utf8')) as { sleepers: Record<string, unknown> };
    const built = /export const BUILT: readonly string\[\] = \[([^\]]+)\]/.exec(readFileSync(join(root, 'app/src/stage/asked.ts'), 'utf8'));
    const asked = built![1]!.split(',').map((name) => name.trim().replace(/'/g, ''));
    expect([...asked].sort()).toEqual(Object.keys(sleepers).sort());
  });

  it('are refused with one changed byte, and with a file gone', () => {
    const copy = mkdtempSync(join(tmpdir(), 'pack-'));
    try {
      cpSync(packed, copy, { recursive: true });
      const picture = join(copy, 'sam', 'eye.png');
      const bytes = readFileSync(picture);
      bytes[bytes.length - 9] = bytes[bytes.length - 9]! ^ 1;
      writeFileSync(picture, bytes);
      rmSync(join(copy, 'maya', 'poses.json'));
      expect(packFaults(copy, lock)).toEqual(['sam/eye.png is not the file the lock names', 'maya/poses.json is not there']);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});
