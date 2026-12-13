import { describe, expect, it } from 'vitest';
import { SLEEP_EPOCH_SECONDS, SLEEP_STAGE_TEXT } from '../src/edf/edf.ts';
import { heart } from '../src/params/events.ts';
import { heart as ratHeart } from '../src/params/rat.ts';
import { RAT_EPOCH, RAT_STAGE_NAMES } from '../src/rat/hypnogram.ts';
import { NREM, REM, WAKE } from '../src/score/drivers.ts';
import { EPOCH, STAGE, STAGE_NAMES } from '../src/score/labels.ts';
import { PEOPLE, RAT, SPECIES, stageNumbers } from '../src/species.ts';

describe('a species', () => {
  it('gives people an epoch of 30 seconds and five stages, in the order of their numbers', () => {
    expect(EPOCH).toBe(30);
    expect(SLEEP_EPOCH_SECONDS).toBe(EPOCH);
    expect(STAGE_NAMES).toEqual(['W', 'N1', 'N2', 'N3', 'R']);
    expect(STAGE).toEqual({ W: 0, N1: 1, N2: 2, N3: 3, R: 4 });
    expect(Object.keys(SLEEP_STAGE_TEXT)).toEqual([...STAGE_NAMES]);
  });

  it('gives a rat an epoch of 4 seconds and three stages, numbered as the states of its day', () => {
    expect(RAT_EPOCH).toBe(4);
    expect(RAT_STAGE_NAMES).toEqual(['W', 'NREM', 'REM']);
    expect(stageNumbers(RAT.stages)).toEqual({ W: WAKE, NREM, REM });
  });

  it('gives each stage of a species a name and a key of its own, and a row of the hypnogram', () => {
    for (const species of SPECIES) {
      const names = species.stages.map((stage) => stage.name);
      expect(new Set(names).size, species.id).toBe(names.length);
      expect(new Set(species.stages.map((stage) => stage.key)).size, species.id).toBe(names.length);
      expect([...species.rows].sort(), species.id).toEqual([...names].sort());
      for (const stage of species.stages) expect(stage.key, species.id).toMatch(/^[a-z0-9]$/);
    }
  });

  it('frames a recording: people from lights-out for the time in bed, a rat from lights-on for a day', () => {
    expect(PEOPLE.frame).toEqual({ from: 'lights-out', hours: null });
    expect(RAT.frame).toEqual({ from: 'lights-on', hours: 24 });
    expect(PEOPLE.can).toEqual({ dream: true, band: true });
    expect(RAT.can).toEqual({ dream: false, band: false });
  });

  it('reads no heartbeat as shorter than a guard far above the rates each species’ heart is set at', () => {
    // People's quickest resting rate, in a woman, with an arousal's rise; a rat's quickest, awake in the dark.
    const person = heart.wake + heart.female + heart.arousalRise;
    const rat = Math.max(ratHeart.nrem, ratHeart.rem, ratHeart.wakeLight, ratHeart.wakeDark);
    expect(60 / PEOPLE.shortestBeat).toBeGreaterThan(2 * person);
    expect(60 / RAT.shortestBeat).toBeGreaterThan(1.5 * rat);
  });
});
