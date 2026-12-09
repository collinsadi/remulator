// One night after another.
//
// A night leaves the next one something: the sleep pressure the sleeper woke with. The day between
// builds on it, and the next night begins that much heavier with sleep, or that much lighter. No
// ledger of hours is kept: what is owed is what the pressure says.

import { log } from '../core/maths.ts';
import { pressure } from '../params/structure.ts';
import type { Score } from '../score/score.ts';
import type { NightConfig } from '../types.ts';

/**
 * The sleep a night leaves owing, in hours: how many more hours awake than a usual day it would
 * take to reach the pressure the sleeper will have at the next bedtime. Nothing, after a full
 * night and a usual day. `hoursAwake` is the day between the two nights: what is left of 24
 * hours after the time in bed, where nothing is said.
 */
export function debtAfter(score: Score, hoursAwake = 24 - score.seconds / 3600): number {
  const atWaking = score.drivers.pressure[score.seconds - 1]!;
  const owed = hoursAwake - pressure.hoursAwake + pressure.riseHours * log((1 - pressure.atWaking) / (1 - atWaking));
  return owed > 0 ? owed : 0;
}

/**
 * The night that follows a night: the same sleeper in the same room, with what they have and what
 * they take, the next seed, and the sleep the first night left owing. Nothing that was dropped on
 * the first night is carried over.
 */
export function nightAfter(config: NightConfig, score: Score, hoursAwake?: number): NightConfig {
  return {
    ...config,
    seed: (config.seed + 1) >>> 0,
    night: { ...config.night, sleepDebtHours: debtAfter(score, hoursAwake) },
    events: []
  };
}
