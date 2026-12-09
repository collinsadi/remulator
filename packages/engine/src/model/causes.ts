// What makes a night unlike a healthy sleeper's ordinary one: its conditions, and what was taken
// before it. Each is a patch, a list of changes to named parameters (see tuning.ts), and that is
// all it is: nothing else in the engine looks at a condition or a substance. This is the one
// module that reads them from a night's configuration.
//
// A condition or a substance whose table has not been written changes nothing.

import type { ConditionId, NightConfig, SleeperProfile, SubstanceId } from '../types.ts';
import { quirksOf, sleeperModel, type Of, type SleeperModel } from './sleeper.ts';
import { tuned, type Change, type Patch, type Tuning } from './tuning.ts';

/** What a condition does at its most severe: the changes, each to a parameter by name. */
const CONDITIONS: Partial<Record<ConditionId, readonly Change[]>> = {};

/** What a substance does: the changes at the dose they are written for, and how they come and go from the moment it is taken. */
const SUBSTANCES: Partial<Record<SubstanceId, { changes: readonly Change[] }>> = {};

/** The patches of a night: one for each condition it has and each thing that was taken, in the order they are given. */
export function patchesOf(config: NightConfig): Patch[] {
  const patches: Patch[] = [];
  for (const { id, severity } of config.conditions) {
    const changes = CONDITIONS[id];
    if (changes) patches.push({ from: id, changes, amount: severity < 0 ? 0 : severity > 1 ? 1 : severity });
  }
  for (const { id, dose } of config.substances) {
    const table = SUBSTANCES[id];
    if (table) patches.push({ from: id, changes: table.changes, amount: dose < 0 ? 0 : dose });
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
