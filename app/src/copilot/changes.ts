// What the Copilot may propose to change, each setting with the name a proposal gives it, the
// label its sheet gives it, and the same limits its control keeps to. A value comes as text: it is
// read by the setting's kind, checked against its limits, and only then made into a setup. The
// visitor sees the change before and after, drawn from the setup, and decides.

import { CAST, CATALOGUE, SIZES, deviceById, type FitState, type SleeperProfile } from '@remulator/engine';
import { FIT_STEPS, HAIR, LOOPS, POSITIONS, RANGES, SCHEDULES, SEXES, onStep, type Range } from '../session/settings.ts';
import {
  FIT_LIMITS,
  withCondition,
  withDevice,
  withFit,
  withHairWorn,
  withLoop,
  withMask,
  withNight,
  withProfile,
  withSeed,
  withSignal,
  withSleeper,
  withSubstance,
  withWakeEvery,
  type Setup
} from '../session/setup.ts';
import { CONDITION_WORDS, SEVERITIES, SUBSTANCE_WORDS, severityWord } from '../sheets/given.ts';

export interface Setting {
  /** Its name in a proposal: "sleeper.age". */
  path: string;
  /** As its sheet labels it. */
  label: string;
  /** What it may be, in words, for the tool's description and for a refusal. */
  may: string;
  /** Its value now, as a proposal writes it. */
  read(setup: Setup): string;
  /** A value as the app writes it for the visitor, where that is not as a proposal writes it: a choice by its name. */
  show?(value: string): string;
  /** The setup with it set to a value as a proposal writes it, or why the value is refused. */
  write(setup: Setup, value: string): Setup | string;
}

type Choices = readonly { value: string; label: string }[];

function number(
  path: string,
  label: string,
  range: Range,
  unit: string,
  get: (setup: Setup) => number,
  set: (setup: Setup, value: number) => Setup
): Setting {
  const steps = range.step === 1 ? 'a whole number' : `in steps of ${range.step}`;
  const may = `from ${range.from} to ${range.to}${unit ? ` ${unit}` : ''}, ${steps}`;
  return {
    path,
    label,
    may,
    read: (setup) => String(get(setup)),
    write(setup, value) {
      const parsed = /^\s*-?\d+(\.\d+)?\s*$/.test(value) ? Number(value) : NaN;
      return onStep(parsed, range) ? set(setup, parsed) : `${path} must be a number ${may}.`;
    }
  };
}

function choice(
  path: string,
  label: string,
  choices: Choices,
  get: (setup: Setup) => string,
  set: (setup: Setup, value: string) => Setup | string
): Setting {
  const may = `one of ${choices.map((one) => one.value).join(', ')}`;
  return {
    path,
    label,
    may,
    read: get,
    show: (value) => choices.find((one) => one.value === value)?.label ?? value,
    write: (setup, value) => (choices.some((one) => one.value === value) ? set(setup, value) : `${path} must be ${may}.`)
  };
}

function time(path: string, label: string, get: (setup: Setup) => string, set: (setup: Setup, value: string) => Setup | string): Setting {
  const may = 'a time of day as HH:MM, from 00:00 to 23:59';
  return {
    path,
    label,
    may,
    read: get,
    write: (setup, value) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? set(setup, value) : `${path} must be ${may}.`)
  };
}

function yesNo(path: string, label: string, get: (setup: Setup) => boolean, set: (setup: Setup, value: boolean) => Setup): Setting {
  return {
    path,
    label,
    may: 'yes or no',
    read: (setup) => (get(setup) ? 'yes' : 'no'),
    write: (setup, value) => (value === 'yes' || value === 'no' ? set(setup, value === 'yes') : `${path} must be yes or no.`)
  };
}

/** A part of how a band is worn: nothing of it applies to a laboratory's cups, which are glued on. */
function worn<T>(set: (setup: Setup, value: T) => Setup | string): (setup: Setup, value: T) => Setup | string {
  return (setup, value) =>
    deviceById(setup.deviceId).electrode === 'gel-cup'
      ? 'The sleep laboratory’s cups are glued on: nothing about how a band is worn applies to them. Change band.device first.'
      : set(setup, value);
}

const fitRange = (part: keyof typeof FIT_STEPS): Range => ({ from: FIT_LIMITS[part][0], to: FIT_LIMITS[part][1], step: FIT_STEPS[part] });
const fitNumber = (path: string, label: string, part: keyof typeof FIT_STEPS, unit: string): Setting => {
  const setting = number(
    path,
    label,
    fitRange(part),
    unit,
    (setup) => setup.fit[part],
    (setup, value) => withFit(setup, { [part]: value })
  );
  return { ...setting, write: worn(setting.write) };
};

const taken = (setup: Setup, id: string) => setup.substances.find((one) => one.id === id);

export const SETTINGS: readonly Setting[] = [
  choice(
    'sleeper',
    'Sleeper',
    CAST.map((member) => ({ value: member.id, label: member.name })),
    (setup) => setup.sleeperId,
    withSleeper
  ),
  number(
    'sleeper.age',
    'Age',
    RANGES.age,
    'years',
    (setup) => setup.profile.age,
    (setup, age) => withProfile(setup, { age })
  ),
  choice(
    'sleeper.sex',
    'Sex',
    SEXES,
    (setup) => setup.profile.sex,
    (setup, sex) => withProfile(setup, { sex: sex as SleeperProfile['sex'] })
  ),
  number(
    'sleeper.head_cm',
    'Head size',
    RANGES.headCm,
    'cm around',
    (setup) => setup.profile.headCircumferenceCm,
    (setup, cm) => withProfile(setup, { headCircumferenceCm: cm })
  ),
  number(
    'sleeper.body_clock_h',
    'Body clock',
    RANGES.bodyClockH,
    'hours later than most, or earlier where less than 0',
    (setup) => setup.profile.chronotypeHours,
    (setup, hours) => withProfile(setup, { chronotypeHours: hours })
  ),
  choice(
    'sleeper.hair',
    'Hair',
    HAIR,
    (setup) => setup.profile.hair.style,
    (setup, style) => withHairWorn(setup, style as SleeperProfile['hair']['style'])
  ),

  time(
    'night.lights_out',
    'Lights out',
    (setup) => setup.night.bedtime,
    (setup, bedtime) => withNight(setup, { bedtime })
  ),
  time(
    'night.alarm',
    'Alarm',
    (setup) => setup.night.alarm,
    (setup, alarm) => withNight(setup, { alarm })
  ),
  number(
    'night.sleep_owed_h',
    'Sleep owed',
    RANGES.sleepOwedH,
    'hours',
    (setup) => setup.night.sleepDebtHours,
    (setup, hours) => withNight(setup, { sleepDebtHours: hours })
  ),
  choice(
    'night.falls_asleep_on',
    'Falls asleep on',
    POSITIONS,
    (setup) => setup.night.startingPosition,
    (setup, position) => withNight(setup, { startingPosition: position as Setup['night']['startingPosition'] })
  ),
  number(
    'night.noise_db',
    'Noise',
    RANGES.noiseDb,
    'dB',
    (setup) => setup.night.room.noiseDb,
    (setup, noiseDb) => withNight(setup, { room: { ...setup.night.room, noiseDb } })
  ),
  number(
    'night.light_lux',
    'Light',
    RANGES.lightLux,
    'lux',
    (setup) => setup.night.room.lightLux,
    (setup, lightLux) => withNight(setup, { room: { ...setup.night.room, lightLux } })
  ),
  number(
    'night.warmth_c',
    'Warmth',
    RANGES.warmthC,
    '°C',
    (setup) => setup.night.room.temperatureC,
    (setup, temperatureC) => withNight(setup, { room: { ...setup.night.room, temperatureC } })
  ),
  number('night.number', 'Night number', RANGES.nightNumber, '', (setup) => setup.seed, withSeed),

  ...CONDITION_WORDS.map((words) =>
    choice(
      `condition.${words.id}`,
      words.name,
      SEVERITIES,
      (setup) => severityWord(setup.conditions.find((one) => one.id === words.id)?.severity ?? 0),
      (setup, word) => withCondition(setup, words.id, SEVERITIES.find((one) => one.value === word)!.severity)
    )
  ),

  ...SUBSTANCE_WORDS.flatMap((words) => [
    number(
      `taken.${words.id}`,
      words.name,
      words.daily ? RANGES.dailyDose : RANGES.dose,
      words.unit[1],
      (setup) => taken(setup, words.id)?.dose ?? 0,
      (setup, dose) => withSubstance(setup, words.id, dose, taken(setup, words.id)?.takenAt ?? words.at)
    ),
    // What is taken every day is taken when it is: only what is taken on the night has a time.
    ...(words.daily
      ? []
      : [
          time(
            `taken.${words.id}.at`,
            `${words.name}: taken at`,
            (setup) => taken(setup, words.id)?.takenAt ?? words.at,
            (setup, at) => {
              const dose = taken(setup, words.id)?.dose ?? 0;
              return dose > 0 ? withSubstance(setup, words.id, dose, at) : `taken.${words.id}.at needs taken.${words.id} above 0 first.`;
            }
          )
        ])
  ]),

  choice(
    'protocol.wake_every_min',
    'Woken on a schedule',
    SCHEDULES,
    (setup) => (setup.wakeEvery ? String(setup.wakeEvery) : 'never'),
    (setup, every) => withWakeEvery(setup, every === 'never' ? null : Number(every))
  ),
  choice(
    'protocol.clicks',
    'Clicks in deep sleep',
    LOOPS,
    (setup) => setup.loop ?? 'none',
    (setup, loop) => withLoop(setup, loop === 'none' ? null : (loop as 'up' | 'down'))
  ),
  yesNo('protocol.lucid_signal', 'Asked to signal a lucid dream', (setup) => setup.signal === true, withSignal),
  yesNo('protocol.mask', 'A mask at night', (setup) => setup.mask, withMask),

  choice(
    'band.device',
    'Device',
    CATALOGUE.map((device) => ({ value: device.id, label: device.name })),
    (setup) => setup.deviceId,
    withDevice
  ),
  choice(
    'band.size',
    'Size',
    SIZES.map((size) => ({ value: size, label: size })),
    (setup) => setup.fit.size,
    worn((setup, size: string) => withFit(setup, { size: size as FitState['size'] }))
  ),
  fitNumber('band.tension', 'How tight', 'tension', 'from loose to tight'),
  fitNumber('band.height_mm', 'Higher on the head', 'heightMm', 'mm above where it is designed to sit'),
  fitNumber('band.tilt_deg', 'Tilted', 'tiltDeg', 'degrees, more than 0 lifting its front'),
  fitNumber('band.turn_deg', 'Turned', 'turnDeg', 'degrees, more than 0 carrying its front toward the sleeper’s left')
];

export const PATHS: readonly string[] = SETTINGS.map((setting) => setting.path);
export const settingAt = (path: string): Setting | undefined => SETTINGS.find((setting) => setting.path === path);

/** One change as the visitor is shown it: the setting's label, and its value before and after. */
/** A setting changed, as the visitor is shown it: its label, and its values before and after as the app writes them. */
export interface Changed {
  path: string;
  label: string;
  before: string;
  after: string;
}

/**
 * Applies changes in order to a setup, each checked by its setting: the setup they make and what
 * each changed, or the first reason one is refused. A change that leaves a setting as it was is
 * refused too, so a proposal never shows a change that is none.
 */
export function applied(setup: Setup, changes: readonly { path: string; value: string }[]): { setup: Setup; changed: Changed[] } | string {
  let at = setup;
  const changed: Changed[] = [];
  for (const { path, value } of changes) {
    const setting = settingAt(path);
    if (!setting) return `${path} is not a setting that can be changed.`;
    const before = setting.read(at);
    const next = setting.write(at, value.trim());
    if (typeof next === 'string') return next;
    const after = setting.read(next);
    if (after === before) return `${path} is ${before} already.`;
    const show = setting.show ?? ((value: string) => value);
    changed.push({ path, label: setting.label, before: show(before), after: show(after) });
    at = next;
  }
  return { setup: at, changed };
}
