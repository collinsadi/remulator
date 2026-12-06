// The night a first visit opens on: an ordinary sleeper, an ordinary night, the lab's montage.

import { averageSleeper, type Lens, type NightConfig } from '@remulator/engine';

export const FIRST_NIGHT: NightConfig = {
  seed: 7,
  sleeper: averageSleeper(31, 'female', 7),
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

export const LAB_LENS: Lens = {
  device: 'psg',
  fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 },
  room: FIRST_NIGHT.night.room
};
