// What makes a night unlike a healthy sleeper's ordinary one: its conditions, what was taken
// before it, and a treatment that is worn. Each is a patch, a list of changes to named
// parameters (see tuning.ts), and that is all it is: nothing else in the engine looks at a
// condition, a substance or a treatment. This is the one module that reads them from a night's
// configuration.
//
// A condition or a substance whose table has not been written changes nothing.

import { conditions as how } from '../params/conditions.ts';
import type { ConditionId, NightConfig, SleeperProfile, SubstanceId } from '../types.ts';
import { quirksOf, sleeperModel, type Of, type SleeperModel } from './sleeper.ts';
import { tuned, type Change, type Patch, type Tuning } from './tuning.ts';

/**
 * What a condition does at its most severe: the changes, each to a parameter by name, by a
 * number that is itself a parameter (see ../params/conditions.ts). `grows` says how much of
 * them a severity brings, where that is not simply the severity.
 */
const CONDITIONS: Partial<Record<ConditionId, { changes: readonly Change[]; grows?: (severity: number) => number }>> = {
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
  // Sleep that comes at once, goes straight into REM as often as not, and is broken all night.
  narcolepsy: {
    changes: [
      { id: 'rem.at_onset', plus: how.narcolepsy.remAtOnset },
      { id: 'onset.minutes', times: how.narcolepsy.onset },
      { id: 'awakening.chance_at_25', times: how.narcolepsy.awakens },
      { id: 'arousal.per_hour_at_25', times: how.narcolepsy.arousals }
    ]
  },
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

/** What a substance does: the changes at the dose they are written for, and how they come and go from the moment it is taken. */
const SUBSTANCES: Partial<Record<SubstanceId, { changes: readonly Change[] }>> = {};

/** The patches of a night: one for each condition it has and each thing that was taken, in the order they are given. */
export function patchesOf(config: NightConfig): Patch[] {
  const patches: Patch[] = [];
  for (const { id, severity } of config.conditions) {
    const table = CONDITIONS[id];
    if (!table) continue;
    const within = severity < 0 ? 0 : severity > 1 ? 1 : severity;
    patches.push({ from: id, changes: table.changes, amount: table.grows ? table.grows(within) : within });
  }
  for (const { id, dose } of config.substances) {
    const table = SUBSTANCES[id];
    if (table) patches.push({ from: id, changes: table.changes, amount: dose < 0 ? 0 : dose });
  }
  // The mask: worn from the second it is put on to the second it is taken off. It comes last, so that it has the
  // last word on what a condition raised.
  const switches = config.events
    .filter((event) => event.kind === 'cpap-on' || event.kind === 'cpap-off')
    .map((event) => ({ at: event.at, on: event.kind === 'cpap-on' }))
    .sort((a, b) => a.at - b.at);
  if (switches.some((one) => one.on)) {
    patches.push({
      from: 'cpap',
      changes: UNDER_PRESSURE,
      course(seconds) {
        let worn = false;
        for (const one of switches) {
          if (one.at > seconds) break;
          worn = one.on;
        }
        return worn ? 1 : 0;
      }
    });
  }
  return patches;
}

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
