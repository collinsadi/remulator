import { describe, expect, it } from 'vitest';
import { readScenario, SCENARIO_SCHEMA } from '../src/export/scenario.ts';
import { MODEL_VERSION } from '../src/version.ts';

const lens = { device: 'frontal-2', fit: { size: 'M', tension: 0.5, heightMm: 0, tiltDeg: 0, turnDeg: 0 }, room: { noiseDb: 30 } };
const config = { seed: 7, night: { bedtime: '23:00', alarm: '07:00' } };
const written = (changes: Record<string, unknown> = {}): string =>
  JSON.stringify({
    schema: SCENARIO_SCHEMA,
    model: MODEL_VERSION,
    link: 'https://example.org/studio/#n=7',
    setup: {},
    config,
    lens,
    ...changes
  });

describe('a scenario is read back', () => {
  it('for the configuration of its night and the lens it was recorded through', () => {
    expect(readScenario(written())).toEqual({ config, lens });
  });

  it('and refused where it would not make the same night, with a sentence that says why', () => {
    expect(() => readScenario(written({ schema: 2 }))).toThrow(/a scenario of form 2, and only form 1 is read/);
    expect(() => readScenario(written({ model: MODEL_VERSION + 1 }))).toThrow(/made by model \d+, and this engine is model \d+/);
    expect(() => readScenario(written({ lens: undefined }))).toThrow(/holds no night/);
    expect(() => readScenario(written({ config: [] }))).toThrow(/holds no night/);
    expect(() => readScenario('{ "schema": 1,')).toThrow(/It is not JSON/);
    expect(() => readScenario('[]')).toThrow(/holds no scenario/);
  });
});
