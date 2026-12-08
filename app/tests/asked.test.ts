import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAST } from '@remulator/engine';
import { BUILT, askFor, fileOf, onAsked, type AskedSleeper } from '../src/stage/asked.ts';

const sam: AskedSleeper = { id: 'sam', hair: { type: 'coily', style: 'short-crop', density: 0.8, lengthCm: 2 } };

describe('what the stage is asked to show', () => {
  it('is heard by whoever listens, beginning with what was asked last', () => {
    const heard: (AskedSleeper | null)[] = [];
    askFor(sam);
    const stop = onAsked((sleeper) => heard.push(sleeper));
    expect(heard).toEqual([sam]);
    askFor(null);
    askFor({ ...sam, id: 'kai' });
    expect(heard.map((sleeper) => sleeper?.id)).toEqual(['sam', undefined, 'kai']);
    stop();
    askFor(sam);
    expect(heard).toHaveLength(3);
  });

  it("finds a built sleeper's file beside the page, and asks for no file that is not there", () => {
    // The Studio's page stands a folder down from the site's root, where the sleepers' files are kept.
    expect(fileOf('sam')).toBe('../pack/sleepers/sam/sleeper.gltf');
    for (const name of ['', 'Sam', '../sam', 'sam/head', 'sam.gltf', 'a b', 'nobody']) expect(fileOf(name)).toBeNull();
    // Every sleeper said to be built is one of the cast and has a recipe to be built from, and the rest of the cast get an empty room.
    for (const id of BUILT) {
      expect(CAST.map((one) => one.id)).toContain(id);
      expect(existsSync(join(import.meta.dirname, `../../tools/assets/recipes/sleepers/${id}.json`))).toBe(true);
    }
    for (const one of CAST) expect(fileOf(one.id) === null).toBe(!BUILT.includes(one.id));
  });
});
