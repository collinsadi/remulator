// From a sleeper's traits to the numbers the engine runs on.
//
// The traits are the ones that change a recording, and only those. Each mapping from a trait to a
// number is a parameter with its source. On top of the traits every sleeper has quirks of their
// own (the exact frequency of their alpha rhythm, say), set by their signature.

import { exp } from '../core/maths.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import * as breathing from '../params/breathing.ts';
import * as events from '../params/events.ts';
import * as structure from '../params/structure.ts';
import type { SleeperProfile } from '../types.ts';

/** Which group of parameters is read: a night's own copy of a group, or the group as it is registered. */
export type Of = <T extends object>(group: T) => T;
/** The parameters as they are registered. */
export const asRegistered: Of = (group) => group;

export interface SleeperModel {
  /** Decades of age beyond 25. Negative for the youngest adults. */
  decades: number;
  female: boolean;

  /** Arousals per second of N2 sleep, before the rate's own swells and ebbs. */
  arousalRate: number;
  /** Chance that an arousal becomes an awakening, before the time of night is taken into account. */
  awakeningChance: number;
  /** How many times longer than a 25-year-old's this sleeper's awakenings last. */
  wakeLength: number;
  /** Hours by which this sleeper's body clock runs later (positive) or earlier than average. */
  clockShift: number;
  /** How strongly sleep pressure holds REM off in this sleeper, as a share of a 25-year-old's. */
  remHold: number;

  /** Median peak-to-peak size of this sleeper's slow waves in deep sleep, in microvolts at a frontal site. */
  slowWaveAmplitude: number;
  /** This sleeper's slow waves a minute, as a share of a 25-year-old's. */
  slowWaveRate: number;
  /** This sleeper's spindles a minute, as a share of a 25-year-old woman's or man's. */
  spindleRate: number;
  /** Median height of this sleeper's spindles, in microvolts at a central site. */
  spindleAmplitude: number;
  fastSpindleHz: number;
  slowSpindleHz: number;

  alphaHz: number;
  /** How strong this sleeper's alpha rhythm is, as a share of the usual. */
  alphaStrength: number;

  /** Beats a minute to add to every heart rate for this sleeper. */
  heartOffset: number;
  /** How many times faster than in a sleeper of ordinary build this sleeper's oxygen falls when no air moves. */
  oxygenFall: number;
}

const clampAge = (age: number) => (age < 18 ? 18 : age > 85 ? 85 : age);

// Which draw of the sleeper's stream sets which quirk.
const Q = {
  alphaHz: 0,
  alphaStrength: 1,
  weakAlpha: 2,
  fastHz: 3,
  slowHz: 4,
  slowWave: 5,
  spindleRate: 6,
  spindleSize: 7,
  heart: 8
} as const;

/**
 * A sleeper's quirks: the draws their signature gives, and what is worked out from those alone.
 * They are the same whatever the parameters are, and are drawn once for a sleeper.
 */
export interface Quirks {
  /** One draw for each quirk, in the order of `Q`: from a bell curve, but the one that says how likely little alpha is, which is even between 0 and 1. */
  draws: readonly number[];
  /** How many times the usual each of these is in this sleeper: the strength of their alpha, the size of their slow waves, the rate of their spindles and their size. */
  alphaStrength: number;
  slowWave: number;
  spindleRate: number;
  spindleSize: number;
}

export function quirksOf(profile: SleeperProfile): Quirks {
  const own = stream(profile.signature ?? 0, STREAM.sleeper);
  const draws = Object.values(Q).map((draw) => (draw === Q.weakAlpha ? uniform(own, 0, draw) : normal(own, 0, draw)));
  return {
    draws,
    alphaStrength: exp(0.3 * draws[Q.alphaStrength]!),
    slowWave: exp(0.12 * draws[Q.slowWave]!),
    spindleRate: exp(0.2 * draws[Q.spindleRate]!),
    spindleSize: exp(0.15 * draws[Q.spindleSize]!)
  };
}

/**
 * A sleeper's own numbers, from their traits and from the parameters: as registered, or as a
 * night has them just then (see tuning.ts). Their quirks are the same either way: whoever works
 * the numbers out again and again for one sleeper hands the quirks in, and they are not drawn again.
 */
export function sleeperModel(profile: SleeperProfile, of: Of = asRegistered, quirks: Quirks = quirksOf(profile)): SleeperModel {
  const [alpha, heart, slowWave, spindle] = [of(events.alpha), of(events.heart), of(events.slowWave), of(events.spindle)];
  const [arousal, awakening, nrem] = [of(structure.arousal), of(structure.awakening), of(structure.nrem)];
  const apnea = of(breathing.apnea);
  const decades = (clampAge(profile.age) - 25) / 10;
  const older = decades > 0 ? decades : 0;
  const female = profile.sex === 'female';
  const quirk = (draw: number): number => quirks.draws[draw]!;

  // About one person in ten shows little alpha; the rest vary around the usual strength.
  const weakAlpha = quirk(Q.weakAlpha) < 1 / alpha.weakInOneIn;
  const alphaStrength = weakAlpha ? 0.12 : quirks.alphaStrength;

  return {
    decades,
    female,
    arousalRate: (arousal.perHourAt25 + arousal.perHourPerDecade * decades) / 3600,
    awakeningChance: awakening.chanceAt25 + awakening.chancePerDecade * older,
    wakeLength: 1 + awakening.longerPerDecade * older,
    clockShift: profile.chronotypeHours,
    remHold: Math.max(0.4, 1 + nrem.holdPerDecade * older),

    slowWaveAmplitude:
      slowWave.amplitude *
      Math.max(0.3, 1 + slowWave.amplitudePerDecade * decades) *
      (female ? slowWave.amplitudeFemale : 1) *
      quirks.slowWave,
    slowWaveRate: Math.max(0.3, 1 + slowWave.ratePerDecade * decades),
    spindleRate: Math.max(0.2, 1 + spindle.ratePerDecade * decades) * (female ? spindle.rateFemale : 1) * quirks.spindleRate * spindle.more,
    spindleAmplitude: spindle.amplitude * Math.max(0.3, 1 + spindle.amplitudePerDecade * decades) * quirks.spindleSize,
    fastSpindleHz: spindle.fastHz + spindle.hzPerDecade * decades + spindle.hzBetweenPeople * quirk(Q.fastHz),
    slowSpindleHz: spindle.slowHz + spindle.hzPerDecade * decades + spindle.hzBetweenPeople * 0.8 * quirk(Q.slowHz),

    alphaHz: alpha.hz + alpha.hzPerDecade * older + alpha.hzBetweenPeople * quirk(Q.alphaHz),
    alphaStrength,

    heartOffset: (female ? heart.female : 0) + 4 * quirk(Q.heart),
    oxygenFall: Math.max(0.5, 1 + (apnea.oxygenByBuild * (profile.bmi - 25)) / 10)
  };
}

/** Sleep pressure at bedtime, after a normal day plus any sleep debt. */
export function pressureAtBedtime(debtHours: number, of: Of = asRegistered): number {
  const pressure = of(structure.pressure);
  const hoursAwake = pressure.hoursAwake + (debtHours > 0 ? debtHours : 0);
  return 1 - (1 - pressure.atWaking) * exp(-hoursAwake / pressure.riseHours);
}

/** A healthy adult of a given age, with everything else average. A starting point for tests and presets. */
export function averageSleeper(age = 25, sex: SleeperProfile['sex'] = 'female', signature = 1): SleeperProfile {
  return {
    age,
    sex,
    headCircumferenceCm: sex === 'female' ? 55 : 57,
    hair: { type: 'straight', style: 'short-crop', density: 0.5, lengthCm: 5 },
    neckCm: sex === 'female' ? 33 : 38,
    bmi: 23,
    chronotypeHours: 0,
    sleepNeedHours: 8,
    dreamRecall: 0.5,
    lucidFrequency: 0.05,
    signature
  };
}
