// What the visitor has set up: a sleeper, a night for them, and a seed. The sleeper starts as one
// of the six and can then be changed, trait by trait. From the three the engine's configuration
// follows, and the same three always give the same night.

import {
  castMember,
  fitFor,
  GROUP_IDS,
  SIZES,
  sizeFor,
  type Condition,
  type ConditionId,
  type FitState,
  type GroupId,
  type Lens,
  type Levels,
  type NightConfig,
  type NightSetup,
  type SleeperProfile,
  type Substance,
  type SubstanceId,
  type UserEvent
} from '@remulator/engine';

export interface Setup {
  /** The sleeper of the cast the profile started from. */
  sleeperId: string;
  profile: SleeperProfile;
  night: NightSetup;
  seed: number;
  /** The device the night is recorded with, and how it is worn. */
  deviceId: string;
  fit: FitState;
  /** What the sleeper has, each with how severe it is: nothing, for a healthy sleeper. */
  conditions: readonly Condition[];
  /** What the sleeper took before the night, each with how much and when. */
  substances: readonly Substance[];
  /** True where the sleeper wears a mask with air under pressure all night. */
  mask: boolean;
  /**
   * The groups of neurons that are not as a healthy sleeper has them, each with its level: none
   * of it (0), through a healthy sleeper's (1), to twice as much (2). None, for a brain as it is.
   */
  groups: Levels;
  /** What the visitor has done to this night so far: sounds dropped into it, and the like. */
  events: readonly UserEvent[];
  /** True where the sleeper was asked before sleep to signal a lucid dream with the eyes. Left out, they were not. */
  signal?: boolean;
  /** Clicks aimed at each slow oscillation of deep sleep: at its up state, or at its trough. Left out, none. */
  loop?: 'up' | 'down';
  /** Every so many minutes, from half an hour after lights-out, the sleeper is woken and asked. Left out, never. */
  wakeEvery?: number;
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
  return {
    sleeperId: 'sam',
    profile: castMember('sam').profile,
    night: ORDINARY_NIGHT,
    seed: 7,
    deviceId: 'forehead-4',
    fit: fitFor(castMember('sam').profile.headCircumferenceCm),
    conditions: [],
    substances: [],
    mask: false,
    groups: {},
    events: []
  };
}

// Any change to the sleeper, the night or the seed makes another night, so what was done to the
// old one does not carry over.

/** Another sleeper of the cast, as they come. The band goes on them in the size that fits, as it was designed to sit. */
export function withSleeper(setup: Setup, id: string): Setup {
  const { profile } = castMember(id);
  return { ...setup, sleeperId: id, profile, fit: fitFor(profile.headCircumferenceCm), events: [] };
}

/** The same sleeper with some traits changed. A head of another size is given the band that fits it. */
export function withProfile(setup: Setup, change: Partial<SleeperProfile>): Setup {
  const profile = { ...setup.profile, ...change };
  const resized = profile.headCircumferenceCm !== setup.profile.headCircumferenceCm;
  return { ...setup, profile, fit: resized ? { ...setup.fit, size: sizeFor(profile.headCircumferenceCm) } : setup.fit, events: [] };
}

/** How long hair worn each way usually is, in centimetres, and the shortest and longest that still is hair worn that way. */
const WORN: Record<SleeperProfile['hair']['style'], { usual: number; from: number; to: number }> = {
  shaved: { usual: 0.2, from: 0, to: 0.3 },
  'short-crop': { usual: 3, from: 0.3, to: 4.5 },
  loose: { usual: 35, from: 8, to: 100 },
  braids: { usual: 35, from: 12, to: 100 },
  cornrows: { usual: 12, from: 5, to: 100 },
  locs: { usual: 30, from: 10, to: 100 }
};

/**
 * The same sleeper with their hair worn another way. Worn as they came, it is their own hair
 * again. Worn any other way it keeps its kind and its thickness, and its length where hair of
 * that length can be worn so: a crop is not worn as locs to the shoulder, so hair too short or
 * too long for the way it is worn is given the usual length of hair worn that way.
 */
export function withHairWorn(setup: Setup, style: SleeperProfile['hair']['style']): Setup {
  const own = castMember(setup.sleeperId).profile.hair;
  if (style === own.style) return withProfile(setup, { hair: { ...own } });
  const { hair } = setup.profile;
  const { usual, from, to } = WORN[style];
  const lengthCm = own.lengthCm >= from && own.lengthCm <= to ? own.lengthCm : usual;
  return withProfile(setup, { hair: { ...hair, style, lengthCm } });
}

export function withNight(setup: Setup, change: Partial<NightSetup>): Setup {
  return { ...setup, night: { ...setup.night, ...change }, events: [] };
}

/**
 * The same sleeper with a condition, as severe as is said from 0 to 1, or without it where that
 * is nothing. Those the sleeper has keep the order they were given in.
 */
export function withCondition(setup: Setup, id: ConditionId, severity: number): Setup {
  const others = setup.conditions.filter((one) => one.id !== id);
  const held = Math.min(1, Math.max(0, severity));
  const conditions =
    held > 0
      ? setup.conditions.some((one) => one.id === id)
        ? setup.conditions.map((one) => (one.id === id ? { id, severity: held } : one))
        : [...others, { id, severity: held }]
      : others;
  return { ...setup, conditions, events: [] };
}

/** The same night after something was taken, so much of it and at that time of day, or without it where the dose is nothing. */
export function withSubstance(setup: Setup, id: SubstanceId, dose: number, takenAt: string): Setup {
  const others = setup.substances.filter((one) => one.id !== id);
  const held = Math.min(6, Math.max(0, dose));
  const taken = { id, dose: held, takenAt };
  const substances =
    held > 0
      ? setup.substances.some((one) => one.id === id)
        ? setup.substances.map((one) => (one.id === id ? taken : one))
        : [...others, taken]
      : others;
  return { ...setup, substances, events: [] };
}

/** The same sleeper with one condition and no other, as severe as is said, or with none at all. */
export function withOnly(setup: Setup, id: ConditionId | null, severity: number): Setup {
  return { ...setup, conditions: id ? [{ id, severity: Math.min(1, Math.max(0, severity)) }] : [], events: [] };
}

/** A night with these conditions and substances and no others, no mask, and every group of neurons as it is. */
export function withGiven(setup: Setup, conditions: readonly Condition[], substances: readonly Substance[]): Setup {
  return { ...setup, conditions: [...conditions], substances: [...substances], mask: false, groups: {}, events: [] };
}

/**
 * The same night with one group of neurons at another level: none of it (0), as a healthy
 * sleeper has it (1), twice as much (2), or anywhere between. The groups that are set keep the
 * order the engine lists them in, so that two setups with the same groups are the same setup.
 */
export function withGroup(setup: Setup, id: GroupId, level: number): Setup {
  const held = Math.min(2, Math.max(0, level));
  const groups: Levels = {};
  for (const group of GROUP_IDS) {
    const value = group === id ? held : setup.groups[group];
    if (value !== undefined && value !== 1) groups[group] = value;
  }
  return { ...setup, groups, events: [] };
}

/** The seconds at which a sleeper woken every so many minutes is called: from half an hour after lights-out, until a quarter of an hour before the alarm. */
export function scheduled(night: NightSetup, minutes: number): number[] {
  const out: number[] = [];
  const end = hoursInBed(night) * 3600 - 900;
  for (let at = 1800; at <= end; at += minutes * 60) out.push(at);
  return out;
}

/** The same night, with the sleeper woken and asked every so many minutes, or never. */
export function withWakeEvery(setup: Setup, minutes: number | null): Setup {
  if (minutes) return { ...setup, wakeEvery: minutes };
  // Never is said by leaving it out, so a setup is as it was before any were scheduled.
  const rest = { ...setup };
  delete rest.wakeEvery;
  return rest;
}

/** The same night, with clicks aimed at each slow oscillation of deep sleep, in phase or out of it, or none. */
export function withLoop(setup: Setup, loop: 'up' | 'down' | null): Setup {
  if (loop) return { ...setup, loop };
  // None is said by leaving it out, so a setup is as it was before any were aimed.
  const rest = { ...setup };
  delete rest.loop;
  return rest;
}

/** The same night, with the sleeper asked before sleep to signal a lucid dream with the eyes, or not. */
export function withSignal(setup: Setup, signal: boolean): Setup {
  if (signal) return { ...setup, signal: true };
  // Not asked is said by leaving it out, so a setup is as it was before anyone asked.
  const rest = { ...setup };
  delete rest.signal;
  return rest;
}

/** The same night with a mask worn from lights-out, or without one. */
export function withMask(setup: Setup, mask: boolean): Setup {
  return { ...setup, mask, events: [] };
}

/** Another night of the same sleeper: the seed is all that tells two of them apart. */
export function withSeed(setup: Setup, seed: number): Setup {
  return { ...setup, seed: Math.max(0, Math.min(0xffffffff, Math.round(seed))), events: [] };
}

/** The seed of "another night": counted on from the one in use, so that asking twice gives two nights. */
export const nextSeed = (seed: number): number => (seed + 1) % 0x100000000;

/** The same night through another device. The night itself is not made again: a device only listens. */
export function withDevice(setup: Setup, deviceId: string): Setup {
  // Another device goes on as it was designed to sit.
  return { ...setup, deviceId, fit: fitFor(setup.profile.headCircumferenceCm) };
}

/** How far a band can be moved from where it was designed to sit: the least and the most of each part of its fit. */
export const FIT_LIMITS = { heightMm: [0, 25], tiltDeg: [-12, 12], turnDeg: [-20, 20], tension: [0, 1] } as const;

/**
 * How a band is worn, in three words, for whoever does not want its four numbers: as it was
 * designed to be; a little loose; and badly, which is loose, high on the head and tilted back.
 * Each is the band in the size made for the head.
 */
export const WORN_AS = {
  well: { heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 },
  loose: { heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.25 },
  badly: { heightMm: 12, tiltDeg: 8, turnDeg: 0, tension: 0.12 }
} as const satisfies Record<string, Omit<FitState, 'size'>>;
export type WornAs = keyof typeof WORN_AS;

/** Which of the three ways a band is worn, if it is worn as one of them in the size `made` for the head. Nothing, if its numbers were set by hand to something else. */
export function wornAs(fit: FitState, made: FitState['size']): WornAs | null {
  const ways = Object.keys(WORN_AS) as WornAs[];
  return (
    ways.find(
      (way) =>
        fit.size === made && (['heightMm', 'tiltDeg', 'turnDeg', 'tension'] as const).every((part) => fit[part] === WORN_AS[way][part])
    ) ?? null
  );
}

/** A fit with every part of it inside what a band can do. */
export function fitWithin(fit: FitState): FitState {
  const held = (value: number, [least, most]: readonly [number, number]): number => Math.min(most, Math.max(least, value));
  return {
    size: (SIZES as readonly string[]).includes(fit.size) ? fit.size : 'M',
    heightMm: held(fit.heightMm, FIT_LIMITS.heightMm),
    tiltDeg: held(fit.tiltDeg, FIT_LIMITS.tiltDeg),
    turnDeg: held(fit.turnDeg, FIT_LIMITS.turnDeg),
    tension: held(fit.tension, FIT_LIMITS.tension)
  };
}

/** The same device worn another way. The night is not made again. */
export function withFit(setup: Setup, change: Partial<FitState>): Setup {
  return { ...setup, fit: fitWithin({ ...setup.fit, ...change }) };
}

/** True when the band is worn as it was designed to sit, in the size that fits the sleeper. */
export function isAsDesigned(setup: Setup): boolean {
  return JSON.stringify(setup.fit) === JSON.stringify(fitFor(setup.profile.headCircumferenceCm));
}

/**
 * A device as the lens sees it: which one, how it is worn, and the room it is in. Another device
 * than the setup's own is taken as it was designed to sit.
 */
export function lensOf(setup: Setup, deviceId: string = setup.deviceId): Lens {
  const fit = deviceId === setup.deviceId ? setup.fit : fitFor(setup.profile.headCircumferenceCm);
  return { device: deviceId, fit, room: setup.night.room };
}

const ofMask = (event: UserEvent): boolean => event.kind === 'cpap-on' || event.kind === 'cpap-off';

/**
 * The same night with one more thing done to it. A mask taken off at the instant it was put on,
 * or put back at the instant it was taken off, undoes that: the two are no event at all. At
 * lights-out, taking off a mask that is worn all night is not wearing one.
 */
export function withEvent(setup: Setup, event: UserEvent): Setup {
  if (ofMask(event)) {
    const same = setup.events.findLastIndex((one) => ofMask(one) && one.at === event.at && one.kind !== event.kind);
    if (same >= 0) return { ...setup, events: setup.events.filter((_, index) => index !== same) };
    if (setup.mask && event.kind === 'cpap-off' && event.at <= 0) return { ...setup, mask: false };
  }
  return { ...setup, events: [...setup.events, event] };
}

/** True when the sleeper is no longer as the cast has them. */
export function isChanged(setup: Setup): boolean {
  const original = castMember(setup.sleeperId).profile;
  return JSON.stringify(original) !== JSON.stringify(setup.profile);
}

/** The night of a setup, as the engine is asked for it. The device and its fit are no part of it: they only listen. */
export function configOf(
  setup: Pick<Setup, 'profile' | 'night' | 'seed' | 'events'> &
    Partial<Pick<Setup, 'conditions' | 'substances' | 'mask' | 'groups' | 'signal' | 'loop' | 'wakeEvery'>>
): NightConfig {
  return {
    seed: setup.seed,
    sleeper: setup.profile,
    night: setup.night,
    conditions: [...(setup.conditions ?? [])],
    substances: [...(setup.substances ?? [])],
    // A night whose groups are all as they are is asked for as it always was: nothing is said of them.
    ...(setup.groups && Object.keys(setup.groups).length > 0 ? { levels: { ...setup.groups } } : {}),
    // What the night's protocol holds: a sleeper asked to signal a lucid dream, and clicks aimed at the slow oscillation.
    ...(setup.signal || setup.loop || setup.wakeEvery
      ? {
          protocol: {
            cues: [],
            awakenings: setup.wakeEvery ? scheduled(setup.night, setup.wakeEvery) : [],
            ...(setup.signal ? { signal: true } : {}),
            ...(setup.loop ? { closedLoop: setup.loop } : {})
          }
        }
      : {}),
    // A mask worn all night is put on as the lights go out: it is the first thing that happens to the night.
    events: setup.mask ? [{ kind: 'cpap-on', at: 0 }, ...setup.events] : [...setup.events]
  };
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
