import { createHash } from 'node:crypto';
import { createNight, readScenario, truthOf } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { scenarioOf } from '../src/session/scenario.ts';
import { configOf, firstSetup, lensOf, withEvent } from '../src/session/setup.ts';

const hashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

describe('a scenario saved from the Studio', () => {
  it('is read back for the night on show, which it makes again: the same truth, by hash', () => {
    const setup = withEvent(firstSetup(), { kind: 'sound', at: 3600, loudnessDb: 65 });
    const read = readScenario(scenarioOf(setup, 'https://example.org/studio/'));
    expect(read.lens).toEqual(lensOf(setup));
    expect(hashOf(truthOf(createNight(read.config)))).toBe(hashOf(truthOf(createNight(configOf(setup)))));
  });
});
