// What the visitor has set up: a sleeper, a night for them, and a seed. The sleeper starts as one
// of the six and can then be changed, trait by trait. From the three the engine's configuration
// follows, and the same three always give the same night.

import { castMember, type Lens, type NightConfig, type NightSetup, type SleeperProfile, type UserEvent } from '@remulator/engine';

export interface Setup {
  /** The sleeper of the cast the profile started from. */
  sleeperId: string;
  profile: SleeperProfile;
  night: NightSetup;
  seed: number;
  /** The device the night is recorded with. */
  deviceId: string;
  /** What the visitor has done to this night so far: sounds dropped into it, and the like. */
  events: readonly UserEvent[];
}

/** An ordinary night: lights out at eleven, an alarm at seven, a quiet, dark, cool room. */
export const ORDINARY_NIGHT: NightSetup = {
  bedtime: '23:00',
  alarm: '07:00',
  sleepDebtHours: 0,
  startingPosition: 'back',
  room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
};

/** What a first visit opens on. */
export function firstSetup(): Setup {
  return { sleeperId: 'sam', profile: castMember('sam').profile, night: ORDINARY_NIGHT, seed: 7, deviceId: 'forehead-4', events: [] };
}

// Any change to the sleeper, the night or the seed makes another night, so what was done to the
// old one does not carry over.

/** Another sleeper of the cast, as they come. */
export function withSleeper(setup: Setup, id: string): Setup {
  return { ...setup, sleeperId: id, profile: castMember(id).profile, events: [] };
}

/** The same sleeper with some traits changed. */
export function withProfile(setup: Setup, change: Partial<SleeperProfile>): Setup {
  return { ...setup, profile: { ...setup.profile, ...change }, events: [] };
}

export function withNight(setup: Setup, change: Partial<NightSetup>): Setup {
  return { ...setup, night: { ...setup.night, ...change }, events: [] };
}

/** Another night of the same sleeper: the seed is all that tells two of them apart. */
export function withSeed(setup: Setup, seed: number): Setup {
  return { ...setup, seed: Math.max(0, Math.min(0xffffffff, Math.round(seed))), events: [] };
}

/** The same night through another device. The night itself is not made again: a device only listens. */
export function withDevice(setup: Setup, deviceId: string): Setup {
  return { ...setup, deviceId };
}

/** How a device is worn and where: as it was designed to sit, in the sleeper's room. */
export function lensOf(setup: Setup, deviceId: string = setup.deviceId): Lens {
  return { device: deviceId, fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: setup.night.room };
}

/** The same night with one more thing done to it. */
export function withEvent(setup: Setup, event: UserEvent): Setup {
  return { ...setup, events: [...setup.events, event] };
}

/** True when the sleeper is no longer as the cast has them. */
export function isChanged(setup: Setup): boolean {
  const original = castMember(setup.sleeperId).profile;
  return JSON.stringify(original) !== JSON.stringify(setup.profile);
}

export function configOf(setup: Setup): NightConfig {
  return { seed: setup.seed, sleeper: setup.profile, night: setup.night, conditions: [], substances: [], events: [...setup.events] };
}

/** The hours in bed, from lights-out to the alarm, which may be past midnight. */
export function hoursInBed(night: NightSetup): number {
  const minutes = (clock: string): number => {
    const [hours, rest] = clock.split(':').map(Number);
    return hours! * 60 + rest!;
  };
  const length = (minutes(night.alarm) - minutes(night.bedtime) + 24 * 60) % (24 * 60);
  return (length === 0 ? 24 * 60 : length) / 60;
}
