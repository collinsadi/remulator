// Nights for tests to work on.
import { averageSleeper } from '../src/model/sleeper.ts';
import type { NightConfig } from '../src/types.ts';

/** A healthy sleeper's ordinary night, 23:00 to 07:00. */
export function ordinaryNight(seed: number, age = 25, sex: 'female' | 'male' = 'female'): NightConfig {
  return {
    seed,
    sleeper: averageSleeper(age, sex, seed),
    night: {
      bedtime: '23:00',
      alarm: '07:00',
      sleepDebtHours: 0,
      startingPosition: 'back',
      room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
    },
    conditions: [],
    substances: [],
    events: []
  };
}
