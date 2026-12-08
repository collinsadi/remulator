import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST, LEVELS, first, forgetLevel, keptLevel, setLevel } from '../src/session/levels';

describe('what each level is shown first', () => {
  it('is said for both levels, of every thing in the table', () => {
    for (const [what, shown] of Object.entries(FIRST)) expect(Object.keys(shown).sort(), what).toEqual([...LEVELS].sort());
    expect(first('beginner', 'steps')).toBe(true);
    expect(first('expert', 'steps')).toBe(false);
  });

  it('locks nothing: whatever a beginner is shown first, an expert is shown too', () => {
    for (const list of ['tools', 'bar'] as const) for (const thing of FIRST[list].beginner) expect(FIRST[list].expert).toContain(thing);
  });

  it('is asked of the table and of nothing else: only the setting itself knows the level', () => {
    // Every file of the app that names the level outright, and is not one of the few that set it.
    const knows = /\b(useLevel|keptLevel|setLevel|forgetLevel)\b/;
    const may = ['session/levels.ts', 'sheets/SettingsSheet.tsx', 'workbench/FirstNight.tsx', 'workbench/Workbench.tsx', 'lib/visited.ts'];
    const found: string[] = [];
    const walk = (folder: string): void => {
      for (const name of readdirSync(folder)) {
        const path = join(folder, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && knows.test(readFileSync(path, 'utf8'))) found.push(path.split('/src/')[1]!);
      }
    };
    walk(join(import.meta.dirname, '../src'));
    for (const file of found) expect(may, file).toContain(file);
  });
});

describe('the level a visitor has chosen', () => {
  let kept: Map<string, string>;
  beforeEach(() => {
    kept = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key)
    });
    forgetLevel();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is nothing until they are asked, and is kept once they have answered', () => {
    expect(keptLevel()).toBeNull();
    setLevel('expert');
    expect(keptLevel()).toBe('expert');
    expect(kept.get('remulator:level')).toBe('expert');
    setLevel('beginner');
    expect(kept.get('remulator:level')).toBe('beginner');
  });

  it('holds for the visit where nothing can be kept', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    });
    expect(() => setLevel('expert')).not.toThrow();
    expect(keptLevel()).toBe('expert');
  });
});
