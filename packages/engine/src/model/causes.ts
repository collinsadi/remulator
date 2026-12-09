// What makes a night unlike a healthy sleeper's ordinary one: its conditions, what was taken
// before it, and a treatment that is worn. Each is a patch, a list of changes to named
// parameters (see tuning.ts), and that is all it is: nothing else in the engine looks at a
// condition, a substance or a treatment. This is the one module that reads them from a night's
// configuration.
//
// A condition or a substance whose table has not been written changes nothing.

import { exp } from '../core/maths.ts';
import { clockHours } from '../core/time.ts';
import { conditions as how } from '../params/conditions.ts';
import { room as where } from '../params/room.ts';
import { substances as what } from '../params/substances.ts';
import type { ConditionId, GroupId, NightConfig, SleeperProfile, SubstanceId, UserEvent } from '../types.ts';
import { levelPatches, standingOf, type Standing, type Taken } from './mechanisms.ts';
import { quirksOf, sleeperModel, type Of, type SleeperModel } from './sleeper.ts';
import { tuned, type Change, type Patch, type Tuning } from './tuning.ts';

/**
 * What a condition does at its most severe: the changes, each to a parameter by name, by a
 * number that is itself a parameter (see ../params/conditions.ts). `grows` says how much of
 * them a severity brings, where that is not simply the severity. Or the condition is the loss
 * of a group of neurons, and takes as much of that group as it is severe: what that does to a
 * night is the group's own table (./mechanisms.ts).
 */
type Table = { changes: readonly Change[]; grows?: (severity: number) => number } | { takes: GroupId };
const CONDITIONS: Partial<Record<ConditionId, Table>> = {
  // A throat that closes or narrows in sleep, again and again, and snores between. Each of the three classes of
  // severity has two or three times the events of the one before, so they come as the square of the severity.
  'obstructive-apnea': {
    changes: [
      { id: 'apnea.per_hour', plus: how.obstructive.perHour },
      { id: 'snore.habit', plus: how.obstructive.snores }
    ],
    grows: (severity) => severity * severity
  },
  // An effort to breathe that stops or wanes, again and again.
  'central-apnea': {
    changes: [{ id: 'apnea.central_per_hour', plus: how.central.perHour }],
    grows: (severity) => severity * severity
  },
  // Sleep that is slow to come and does not hold.
  insomnia: {
    changes: [
      { id: 'onset.minutes', times: how.insomnia.onset },
      { id: 'onset.noise', times: how.insomnia.steady },
      { id: 'awakening.chance_at_25', times: how.insomnia.awakens },
      { id: 'awakening.tail', times: how.insomnia.staysAwake },
      { id: 'arousal.per_hour_at_25', times: how.insomnia.arousals },
      { id: 'nrem.peak_depth_gain', times: how.insomnia.depth }
    ]
  },
  // Sleep that comes at once, goes straight into REM as often as not, and is broken all night: what is left of a
  // night when the orexin is gone.
  narcolepsy: { takes: 'orexin' },
  // An early and long first REM period with busy eyes, shallower NREM sleep, and waking before morning.
  depression: {
    changes: [
      { id: 'nrem.first_share', times: how.depression.firstNrem },
      { id: 'rem.first_share', times: how.depression.firstRem },
      { id: 'rem.first_skipped', times: how.depression.skips },
      { id: 'nrem.peak_depth_gain', times: how.depression.depth },
      { id: 'eyes.bursts_per_minute', times: how.depression.eyes },
      { id: 'awakening.late_pressure', times: how.depression.early }
    ]
  },
  // Dreams that wake the sleeper: REM sleep broken by awakenings, with a racing heart.
  nightmares: {
    changes: [
      { id: 'arousal.in_rem', times: how.nightmares.arousals },
      { id: 'awakening.in_rem', times: how.nightmares.awakens },
      { id: 'heart.out_of_rem', times: how.nightmares.heart },
      { id: 'eyes.bursts_per_minute', times: how.nightmares.eyes },
      { id: 'nrem.peak_depth_gain', times: how.nightmares.depth }
    ]
  },
  // Tone that stays in REM sleep, bursts of it, and a dream acted out.
  'rem-behaviour-disorder': {
    changes: [
      { id: 'muscle.rem_held', plus: how.remBehaviour.held },
      { id: 'muscle.twitches_per_minute', times: how.remBehaviour.twitches },
      { id: 'muscle.twitch', times: how.remBehaviour.twitchSize },
      { id: 'limb.rem_per_hour', plus: how.remBehaviour.limbs },
      { id: 'talking.rem_per_hour', plus: how.remBehaviour.talks }
    ]
  },
  // Leg movements in runs, twenty seconds or so apart. Each class of severity has two or three times the movements of
  // the one before, so the runs come as the square of the severity.
  'periodic-limb-movements': {
    changes: [{ id: 'periodic.per_hour', plus: how.limbs.perHour }],
    grows: (severity) => severity * severity
  },
  // A jaw that grinds, an episode at a time.
  bruxism: { changes: [{ id: 'grinding.with_arousal', plus: how.bruxism.withArousal }] },
  // The body roused out of deep sleep while the cortex sleeps on: sitting up, walking, or a terror.
  sleepwalking: { changes: [{ id: 'partial.per_hour', plus: how.sleepwalking.perHour }] },
  // A body clock that is still where the journey began, or on another shift.
  'jet-lag': { changes: [{ id: 'clock.offset', plus: how.jetLag.hours }] }
};

/**
 * What a mask with air under pressure does while it is worn: the throat is held open, and does
 * not snore; the effort to breathe stops about half as often.
 */
const UNDER_PRESSURE: readonly Change[] = [
  { id: 'apnea.held_open', to: 1 },
  { id: 'snore.habit', to: 0 },
  { id: 'apnea.central_per_hour', times: how.pressure.central }
];

/** Every condition a sleeper can be given. */
export const CONDITION_IDS = Object.keys(CONDITIONS) as ConditionId[];

/** How strong some units of a substance are: each after the first adds less than as much again. */
const strengthOf = (units: number): number => (units <= 1 ? Math.max(0, units) : 1 + (units - 1) * what.more);

/** How much of one unit is at work some hours after it was taken: rising to its highest, then halving again and again. */
const worn = (hours: number, rises: number, halfLife: number): number =>
  hours <= 0 ? 0 : hours < rises ? hours / rises : exp((-0.6931471805599453 * (hours - rises)) / halfLife);

/** Drinks in the blood some hours after so many were drunk: taken up over a while, and cleared at a steady rate. */
const inBlood = (drinks: number, hours: number): number =>
  hours <= 0 ? 0 : Math.max(0, drinks * Math.min(1, hours / what.alcohol.absorbed) - what.alcohol.clearedPerHour * hours);

/** How restless sleep is once a night's drinks are cleared: it comes on over half an hour, and wears off over some hours. */
function afterDrinks(drinks: number, hours: number): number {
  const since = hours - drinks / what.alcohol.clearedPerHour;
  return since < 0 ? 0 : since < 0.5 ? since / 0.5 : Math.max(0, 1 - (since - 0.5) / what.alcohol.reboundHours);
}

/**
 * One way a substance acts: the changes one unit of it makes, and how strong they are some hours
 * after a dose was taken. Or it acts by taking from a group of neurons, and what that does to a
 * night is the group's own table.
 */
type Action = ({ changes: readonly Change[] } | { takes: GroupId }) & {
  /** Left out, it is as strong as the dose all night: something taken every day, or the lack of it. */
  course?(dose: number, hours: number): number;
};

/** What each substance does: one action, or two where what it does while it lasts and what follows are not the same. */
const SUBSTANCES: Partial<Record<SubstanceId, readonly Action[]>> = {
  // Coffee blocks adenosine's signal, by as much as there is caffeine left in the body: sleep is slower to come,
  // lighter and more broken.
  caffeine: [{ takes: 'adenosine', course: (dose, hours) => strengthOf(dose) * worn(hours, what.caffeine.rises, what.caffeine.halfLife) }],
  // Alcohol: while it is in the blood, sleep comes fast and deep and holds, REM is held off, the throat is slacker.
  // Once it is cleared, sleep is restless and REM comes back.
  alcohol: [
    {
      changes: [
        { id: 'onset.minutes', times: what.alcohol.onset },
        { id: 'nrem.peak_depth_gain', times: what.alcohol.depth },
        { id: 'rem.longest_minutes', times: what.alcohol.rem },
        { id: 'nrem.first_share', times: what.alcohol.firstNrem },
        { id: 'awakening.chance_at_25', times: what.alcohol.awakens },
        { id: 'snore.habit', plus: what.alcohol.snores },
        { id: 'apnea.per_hour', times: what.alcohol.apnea }
      ],
      course: (dose, hours) => strengthOf(inBlood(dose, hours))
    },
    {
      changes: [
        { id: 'arousal.per_hour_at_25', times: what.alcohol.reboundArousals },
        { id: 'awakening.chance_at_25', times: what.alcohol.reboundAwakens },
        { id: 'rem.longest_minutes', times: what.alcohol.reboundRem }
      ],
      course: (dose, hours) => strengthOf(dose) * afterDrinks(dose, hours)
    }
  ],
  // Cannabis: sleep comes sooner, with less REM.
  cannabis: [
    {
      changes: [
        { id: 'onset.minutes', times: what.cannabis.onset },
        { id: 'rem.longest_minutes', times: what.cannabis.rem }
      ],
      course: (dose, hours) => strengthOf(dose) * worn(hours, what.cannabis.rises, what.cannabis.halfLife)
    }
  ],
  // A sleeping pill: sleep comes sooner and holds, with more spindles, smaller slow waves and a little less REM.
  'sleeping-pill': [
    {
      changes: [
        { id: 'onset.minutes', times: what.sleepingPill.onset },
        { id: 'awakening.chance_at_25', times: what.sleepingPill.awakens },
        { id: 'awakening.tail', times: what.sleepingPill.staysAsleep },
        { id: 'arousal.per_hour_at_25', times: what.sleepingPill.arousals },
        { id: 'spindle.more', times: what.sleepingPill.spindles },
        { id: 'slow_wave.amplitude', times: what.sleepingPill.slowWaves },
        { id: 'nrem.peak_depth_gain', times: what.sleepingPill.depth },
        { id: 'rem.longest_minutes', times: what.sleepingPill.rem }
      ],
      course: (dose, hours) => strengthOf(dose) * worn(hours, what.sleepingPill.rises, what.sleepingPill.halfLife)
    }
  ],
  // An antidepressant, taken every day: REM late and short, and eyes, chin and legs that move where they should not.
  antidepressant: [
    {
      changes: [
        { id: 'rem.longest_minutes', times: what.antidepressant.rem },
        { id: 'nrem.first_share', times: what.antidepressant.firstNrem },
        { id: 'muscle.rem_held', plus: what.antidepressant.held },
        { id: 'periodic.per_hour', plus: what.antidepressant.limbs },
        { id: 'eyes.nrem_per_minute', plus: what.antidepressant.eyes }
      ]
    }
  ],
  // Melatonin in the evening: an earlier body clock, and sleep that comes a little sooner.
  melatonin: [
    {
      changes: [
        { id: 'clock.offset', plus: -what.melatonin.earlier },
        { id: 'onset.minutes', times: what.melatonin.onset }
      ]
    }
  ],
  // The nights after stopping what held REM down: REM comes early, long and busy, and sleep is hard to find and to keep.
  withdrawal: [
    {
      changes: [
        { id: 'nrem.first_share', times: what.withdrawal.firstNrem },
        { id: 'rem.first_skipped', times: what.withdrawal.skips },
        { id: 'rem.longest_minutes', times: what.withdrawal.rem },
        { id: 'eyes.bursts_per_minute', times: what.withdrawal.eyes },
        { id: 'onset.minutes', times: what.withdrawal.onset },
        { id: 'nrem.peak_depth_gain', times: what.withdrawal.depth },
        { id: 'awakening.chance_at_25', times: what.withdrawal.awakens }
      ]
    }
  ]
};

/** Everything a sleeper can have taken. */
export const SUBSTANCE_IDS = Object.keys(SUBSTANCES) as SubstanceId[];

/**
 * Hours since a clock time, at each second of a night. A time that falls in the night is that
 * moment of it; any other is the last time the clock showed it before lights-out.
 */
function hoursSince(config: NightConfig, takenAt: string): (seconds: number) => number {
  const [bed, taken] = [clockHours(config.night.bedtime), clockHours(takenAt)];
  const night = (clockHours(config.night.alarm) - bed + 24) % 24 || 24;
  const into = (taken - bed + 24) % 24;
  if (into > 0 && into < night) return (seconds) => seconds / 3600 - into;
  const before = (bed - taken + 24) % 24;
  return (seconds) => seconds / 3600 + before;
}

/** What each 10 dB of steady noise over a quiet room does. */
const NOISE: readonly Change[] = [
  { id: 'arousal.per_hour_at_25', times: where.noiseArousals },
  { id: 'awakening.chance_at_25', times: where.noiseAwakens }
];
/** What a light left on by the bed does. */
const LIGHT: readonly Change[] = [
  { id: 'arousal.per_hour_at_25', times: where.lightArousals },
  { id: 'awakening.chance_at_25', times: where.lightAwakens },
  { id: 'nrem.peak_depth_gain', times: where.lightDepth },
  { id: 'spindle.more', times: where.lightSpindles }
];
/** What a hot night does. */
const HEAT: readonly Change[] = [
  { id: 'awakening.chance_at_25', times: where.heatAwakens },
  { id: 'arousal.per_hour_at_25', times: where.heatArousals },
  { id: 'nrem.peak_depth_gain', times: where.heatDepth },
  { id: 'rem.longest_minutes', times: where.heatRem }
];

/** How much of what a light left on does, a light of so many lux does: nothing in the dark, most of it already when dim. */
function lit(lux: number): number {
  if (lux <= where.dark) return 0;
  if (lux < where.dim) return (where.dimShare * (lux - where.dark)) / (where.dim - where.dark);
  if (lux < where.lit) return where.dimShare + ((1 - where.dimShare) * (lux - where.dim)) / (where.lit - where.dim);
  return 1;
}

/** A severity, held between none and the most severe. */
const within = (severity: number): number => (severity < 0 ? 0 : severity > 1 ? 1 : severity);

/** What a night's conditions and substances take of each group of neurons, each with what takes it. */
function takenOf(config: NightConfig): Partial<Record<GroupId, { by: ConditionId | SubstanceId; share: Taken }[]>> {
  const taken: Partial<Record<GroupId, { by: ConditionId | SubstanceId; share: Taken }[]>> = {};
  for (const { id, severity } of config.conditions) {
    const table = CONDITIONS[id];
    if (table && 'takes' in table) (taken[table.takes] ??= []).push({ by: id, share: within(severity) });
  }
  for (const { id, dose, takenAt } of config.substances) {
    const since = hoursSince(config, takenAt);
    for (const action of SUBSTANCES[id] ?? []) {
      if (!('takes' in action)) continue;
      const course = action.course;
      (taken[action.takes] ??= []).push({ by: id, share: course ? (seconds) => course(dose, since(seconds)) : strengthOf(dose) });
    }
  }
  return taken;
}

/** What is taken of each group, without who takes it. */
const sharesOf = (config: NightConfig): Partial<Record<GroupId, Taken[]>> =>
  Object.fromEntries(Object.entries(takenOf(config)).map(([group, takers]) => [group, takers.map((one) => one.share)]));

/** How a group of neurons stands through a night, and which of the night's conditions and substances take of it. */
export interface GroupCourse extends Standing {
  by: readonly (ConditionId | SubstanceId)[];
}

/**
 * How each group of neurons stands through a night: the level it is set to, what the night's
 * conditions and substances take of it, and the level that leaves, second by second.
 */
export function groupsOf(config: NightConfig): Record<GroupId, GroupCourse> {
  const taken = takenOf(config);
  const standing = standingOf(config.levels, config.events, sharesOf(config));
  const groups = {} as Record<GroupId, GroupCourse>;
  for (const group of Object.keys(standing) as GroupId[]) {
    groups[group] = { ...standing[group], by: (taken[group] ?? []).map((taker) => taker.by) };
  }
  return groups;
}

/**
 * The patches of a night: one for what its room does, where it is not quiet, dark and cool, then
 * one for each condition the sleeper has and each thing that was taken, in the order they are
 * given, then those of the groups of neurons that are not as a healthy sleeper has them: by the
 * level each is set to, and by what a condition or a substance takes of it.
 */
export function patchesOf(config: NightConfig): Patch[] {
  const patches: Patch[] = [];
  const { noiseDb, lightLux, temperatureC } = config.night.room;
  if (noiseDb > where.quiet) patches.push({ from: 'noise', changes: NOISE, amount: (noiseDb - where.quiet) / 10 });
  if (lit(lightLux) > 0) patches.push({ from: 'light', changes: LIGHT, amount: lit(lightLux) });
  if (temperatureC > where.warmest) {
    patches.push({ from: 'heat', changes: HEAT, amount: Math.min(1.5, (temperatureC - where.warmest) / (where.hot - where.warmest)) });
  }
  for (const { id, severity } of config.conditions) {
    const table = CONDITIONS[id];
    if (!table || 'takes' in table) continue;
    patches.push({ from: id, changes: table.changes, amount: table.grows ? table.grows(within(severity)) : within(severity) });
  }
  for (const { id, dose, takenAt } of config.substances) {
    const since = hoursSince(config, takenAt);
    for (const action of SUBSTANCES[id] ?? []) {
      if ('takes' in action) continue;
      const course = action.course;
      if (course) patches.push({ from: id, changes: action.changes, course: (seconds) => course(dose, since(seconds)) });
      else patches.push({ from: id, changes: action.changes, amount: strengthOf(dose) });
    }
  }
  // The groups of neurons, where any is not as it is in a healthy sleeper.
  patches.push(...levelPatches(config.levels, config.events, sharesOf(config)));
  // The mask: worn from the second it is put on to the second it is taken off. It comes last, so that it has the
  // last word on what a condition raised.
  const switches = maskSwitches(config.events);
  if (switches.some((one) => one.on)) {
    patches.push({ from: 'cpap', changes: UNDER_PRESSURE, course: (seconds) => (maskWornAt(switches, seconds) ? 1 : 0) });
  }
  return patches;
}

/** The mask going on, or coming off, at a moment of a night. */
export interface MaskSwitch {
  at: number;
  on: boolean;
}

/**
 * The moments of a night at which the mask goes on or comes off, in order. Put on and taken off
 * at one instant, it is on: the order is by the moment and then by which it is, never by where
 * each stands in the log, so that two logs of the same events are one night.
 */
export function maskSwitches(events: readonly UserEvent[]): MaskSwitch[] {
  return events
    .filter((event) => event.kind === 'cpap-on' || event.kind === 'cpap-off')
    .map((event) => ({ at: event.at, on: event.kind === 'cpap-on' }))
    .sort((a, b) => a.at - b.at || Number(a.on) - Number(b.on));
}

/** Whether the mask is worn at a moment, by switches in that order. */
export function maskWornAt(switches: readonly MaskSwitch[], seconds: number): boolean {
  let worn = false;
  for (const one of switches) {
    if (one.at > seconds) break;
    worn = one.on;
  }
  return worn;
}

/** Whether the sleeper of a night wears the mask at a moment of it, by what was done to the night. */
export const maskWorn = (events: readonly UserEvent[], seconds: number): boolean => maskWornAt(maskSwitches(events), seconds);

/** A night's parameters: as registered, but for what its conditions and substances change. */
export const tuningOf = (config: NightConfig): Tuning => tuned(patchesOf(config));

/**
 * A night's parameters together with the sleeper's own numbers, which are worked out from them.
 * The two are kept up to date together: whoever builds a part of the night says which second it
 * is at, and reads both as they are then.
 */
export interface Tuned {
  /** A group of parameters as this night has it: see `Tuning.of`. */
  readonly of: Of;
  /** The sleeper's own numbers, as the parameters make them at the second last asked about. One record, written over. */
  readonly sleeper: SleeperModel;
  /** Brings the parameters and the sleeper's numbers to a second of the night. True if any of them has changed since the second asked about before. */
  at(seconds: number): boolean;
  readonly tuning: Tuning;
}

export function tunedFor(profile: SleeperProfile, tuning: Tuning): Tuned {
  // The sleeper's quirks are drawn once: only what the parameters make of them is worked out again.
  const quirks = quirksOf(profile);
  const sleeper = sleeperModel(profile, tuning.of, quirks);
  return {
    of: tuning.of,
    sleeper,
    tuning,
    at(seconds) {
      if (!tuning.at(seconds)) return false;
      Object.assign(sleeper, sleeperModel(profile, tuning.of, quirks));
      return true;
    }
  };
}
