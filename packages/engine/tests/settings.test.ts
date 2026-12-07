import { describe, expect, it } from 'vitest';
import { fitFor } from '../src/lens/fit.ts';
import { castMember } from '../src/model/cast.ts';
import { createNight } from '../src/night.ts';
import type { NightConfig, NightSetup, SleeperProfile } from '../src/types.ts';

// A setting that changes nothing is a promise the engine does not keep. Each one a night can be
// given is changed here in turn, and the night, or what a device hears of it, has to differ.

const sleeper = castMember('maya').profile;
const base: NightConfig = {
  seed: 11,
  sleeper,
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

/** What a night is, as far as anyone can tell: its stages, its events, and what two devices record and touch. */
function told(config: NightConfig): { night: string; heard: string } {
  const night = createNight(config);
  const room = config.night.room;
  const fit = fitFor(config.sleeper.headCircumferenceCm);
  const range = { from: 3600, to: 3608 };
  const samples = (device: string): string =>
    Array.from(night.signals({ device, fit, room }, range).streams[0]!.data[0]!.subarray(0, 512), (value) => value.toFixed(3)).join(',');
  return {
    night: JSON.stringify([night.duration, night.timeline().stages, night.events({ from: 0, to: 7200 }).length]),
    heard: [samples('psg'), samples('forehead-4'), JSON.stringify(night.contact({ device: 'forehead-4', fit, room }, 3600))].join('|')
  };
}

const first = told(base);
const withSleeper = (change: Partial<SleeperProfile>): NightConfig => ({ ...base, sleeper: { ...sleeper, ...change } });
const withNight = (change: Partial<NightSetup>): NightConfig => ({ ...base, night: { ...base.night, ...change } });
const withRoom = (change: Partial<NightSetup['room']>): NightConfig => withNight({ room: { ...base.night.room, ...change } });

describe('every setting of a sleeper and a night', () => {
  it.each([
    ['age', withSleeper({ age: 62 })],
    ['sex', withSleeper({ sex: 'male' })],
    ['the size of the head', withSleeper({ headCircumferenceCm: 60 })],
    ['the kind of hair', withSleeper({ hair: { ...sleeper.hair, type: 'coily' } })],
    ['how the hair is worn', withSleeper({ hair: { ...sleeper.hair, style: 'shaved' } })],
    ['how dense the hair is', withSleeper({ hair: { ...sleeper.hair, density: 1 } })],
    ['how long the hair is', withSleeper({ hair: { ...sleeper.hair, lengthCm: 1 } })],
    ['the body clock', withSleeper({ chronotypeHours: 2 })],
    ['the signature', withSleeper({ signature: 99 })],
    ['lights out', withNight({ bedtime: '21:30' })],
    ['the alarm', withNight({ alarm: '05:30' })],
    ['sleep owed', withNight({ sleepDebtHours: 6 })],
    ['the position sleep starts in', withNight({ startingPosition: 'left' })],
    ['the mains frequency', withRoom({ mainsHz: 60 })]
  ])('changes the night, or what is heard of it: %s', (_, config) => {
    const now = told(config);
    expect(now.night !== first.night || now.heard !== first.heard).toBe(true);
  });

  // These are kept for what is still to come: how long a sleeper would sleep left alone, breathing
  // disorders, dreams, and the noise, the warmth and the light of the room. Until then they change
  // nothing, and no sheet may offer them. When one comes to life, this is where it is found out.
  it.each([
    ['the sleep needed', withSleeper({ sleepNeedHours: 9.5 })],
    ['the noise of the room', withRoom({ noiseDb: 55 })],
    ['the neck', withSleeper({ neckCm: 46 })],
    ['body mass', withSleeper({ bmi: 34 })],
    ['how often dreams are recalled', withSleeper({ dreamRecall: 1 })],
    ['how often a dream turns lucid', withSleeper({ lucidFrequency: 1 })],
    ['the light in the room', withRoom({ lightLux: 300 })],
    ['the warmth of the room', withRoom({ temperatureC: 29 })]
  ])('does not change it yet: %s', (_, config) => {
    const now = told(config);
    expect(now.night === first.night && now.heard === first.heard).toBe(true);
  });

  it('gives the same night for the same settings', () => {
    expect(told({ ...base, sleeper: { ...sleeper } })).toEqual(first);
  });
});
