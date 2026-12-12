// The light that comes back to a band's detectors on the forehead, as its optical sensors read it.
//
// The band shines light of three colours into the forehead (red at 660 nm and two near-infrared
// lights, at 730 and 850 nm) and four detectors read what comes back: two near the lights, which
// see mostly the skin and the scalp, and two farther off, whose light has gone deeper. Blood
// takes up the light, and how much it takes depends on the colour and on how much oxygen the
// blood carries. So the light dims a little with every beat of the heart (a pulse wave, the
// photoplethysmogram), sways with the breath, and drifts as the blood in the forehead and the
// brain behind it changes over seconds and minutes: the haemodynamics that functional
// near-infrared spectroscopy reads.
//
// Two standard readings come back out of these samples. The pulse: the red and the infrared
// pulses' sizes, each over its own light, give the usual "ratio of ratios", from which a pulse
// oximeter's formula gives the oxygen in the blood. And the slow changes: through the modified
// Beer–Lambert law, the change in light at two colours gives the change in oxygenated and
// deoxygenated haemoglobin. The model is written so that both give back what the night holds.

import { clamp, exp, LN10, log, pow, sin, TAU } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import { optics as params } from '../params/sensors.ts';
import { WAKE } from '../score/drivers.ts';
import type { Score } from '../score/score.ts';
import { breathingBlock, oxygenAt, SLOW_BLOCK, SLOW_FS } from '../synth/body-sources.ts';
import { BLOCK, FS } from '../synth/background.ts';
import { OPTIC_PLACES, type Light, type OpticPlace } from './sensor.ts';

const SPAN = BLOCK / FS;
const PI_HALF = TAU / 4;

/** Molar extinction coefficients of haemoglobin, in cm⁻¹ per mole a litre (base 10): with oxygen, then without. */
export const EXTINCTION: Readonly<Record<660 | 730 | 850, readonly [number, number]>> = {
  660: [params.extinction660[0], params.extinction660[1]],
  730: [params.extinction730[0], params.extinction730[1]],
  850: [params.extinction850[0], params.extinction850[1]]
};

/**
 * The differential pathlength factor of an adult's forehead at a wavelength and an age: how many
 * times longer than the gap between light and detector the light's path is, on average.
 */
export function pathFactor(nanometres: number, age: number): number {
  const [a, b, c, d, e, f] = params.pathFactorTerms;
  return a + b * pow(age, c) + d * nanometres * nanometres * nanometres + e * nanometres * nanometres + f * nanometres;
}

/** The ratio of ratios a pulse oximeter reads at a saturation, by the usual straight-line calibration. */
export const ratioAt = (saturation: number): number => (params.oximeterIntercept - saturation) / params.oximeterSlope;
/** The saturation a pulse oximeter gives for a ratio of ratios. */
export const saturationFor = (ratio: number): number => params.oximeterIntercept - params.oximeterSlope * ratio;

/** One moment, as all the detectors share it. */
export interface OpticMoment {
  /** How far the blood's swell with each heartbeat has gone, 0 between beats and 1 at its height. */
  pulse: number;
  /** The oxygen in the arterial blood of the forehead, in percent. */
  saturation: number;
  /** How large the pulse is against the usual, as the vessels of the skin widen and narrow. */
  perfusion: number;
  /** How full the chest is, as a share of a usual breath. */
  breath: number;
  /** The change in oxygenated and deoxygenated haemoglobin behind the forehead, in micromoles a litre: of the scalp, and of the brain. */
  scalp: [number, number];
  brain: [number, number];
}

export interface Optics {
  /** The moment `time` seconds into the night. */
  at(time: number, out: OpticMoment): OpticMoment;
  /** What one detector reads of one light at that moment, before the sensor's own noise, in the band's own units. */
  read(moment: OpticMoment, place: OpticPlace, light: Light, time: number): number;
}

/** The pulse wave's shape after the wave reaches the forehead: a quick swell, and a smaller wave reflected after it. */
export function pulseShape(since: number, stretch: number): number {
  let sum = 0;
  for (const [when, rise, fall, height] of params.pulseWaves) {
    const from = since - when * stretch;
    const x = from / ((from < 0 ? rise : fall) * stretch);
    if (x > -4 && x < 4) sum += height * exp(-0.5 * x * x);
  }
  return sum;
}

export function createOptics(score: Score, deviceNumber: number): Optics {
  const draws = stream(score.config.seed, STREAM.sensors, 1, deviceNumber);
  const run = score.drivers;
  const beats = score.heartbeats.columns.start;
  const rr = score.heartbeats.columns.rr;
  const age = score.config.sleeper.age;
  const lux = score.config.night.room.lightLux;

  // How much light each detector gets back, as worn tonight: the near ones much more than the far.
  const gains = new Map<string, number>();
  OPTIC_PLACES.forEach((place, p) => {
    for (const light of [660, 730, 850] as const) {
      const near = place.endsWith('inner');
      const level = (near ? params.nearLevels : params.farLevels)[light === 660 ? 0 : light === 730 ? 1 : 2]!;
      gains.set(`${place} ${light}`, level * (1 + params.gainSpread * (2 * uniform(draws, p, light) - 1)));
    }
  });

  function lastBeat(time: number): number {
    let low = 0;
    let high = score.heartbeats.count - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (beats[mid]! <= time) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found;
  }

  // The breath, four seconds at a time.
  let breathAt = -1;
  let fullness = new Float32Array(SLOW_BLOCK + 1);
  function breathing(time: number): number {
    const index = Math.floor(time / SPAN);
    if (index !== breathAt) {
      breathAt = index;
      const own = breathingBlock(score, index).volume;
      fullness = new Float32Array(SLOW_BLOCK + 1);
      fullness.set(own);
      fullness[SLOW_BLOCK] = (index + 1) * SPAN < score.seconds ? breathingBlock(score, index + 1).volume[0]! : own[SLOW_BLOCK - 1]!;
    }
    const at = (time - index * SPAN) * SLOW_FS;
    const n = Math.min(SLOW_BLOCK - 1, Math.floor(at));
    return fullness[n]! + (fullness[n + 1]! - fullness[n]!) * (at - n);
  }

  /** Oxygen at the forehead, which hears of a change some seconds before a fingertip does. */
  function saturationAt(time: number): number {
    const t = clamp(time + params.foreheadLeadSeconds, 0, score.seconds - 1);
    const second = Math.floor(t);
    const a = oxygenAt(score, second);
    const b = second + 1 < score.seconds ? oxygenAt(score, second + 1) : a;
    return a + (b - a) * (t - second);
  }

  // The arousals, for the blood's answer to each: the brain's and the skin's.
  const arousals = run.arousals.columns.start;
  function lastArousal(time: number): number {
    let low = 0;
    let high = run.arousals.count - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (arousals[mid]! <= time) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found;
  }
  /** The answer to an arousal `since` seconds after it began: up over some seconds, and back over more. */
  const [rise, fall] = params.arousalSeconds;
  // Scaled so that its height is 1: it is highest where rising and settling balance.
  const peak = rise * log(1 + fall / rise);
  const height = (1 - exp(-peak / rise)) * exp(-peak / fall);
  const answer = (since: number): number => (since <= 0 ? 0 : ((1 - exp(-since / rise)) * exp(-since / fall)) / height);

  const usual = oxygenAt(score, 0);

  function at(time: number, out: OpticMoment): OpticMoment {
    const second = clamp(Math.floor(time), 0, score.seconds - 1);
    const awake = run.hidden[second] === WAKE;
    const depth = run.depth[second]!;

    // The pulse: each beat's wave reaches the forehead a little after the heart's R wave.
    const b = lastBeat(time - params.arrivalSeconds);
    let pulse = 0;
    for (let k = Math.max(0, b - 1); k <= b && k >= 0; k += 1) {
      const stretch = Math.sqrt(clamp(rr[k]!, 0.4, 1.5));
      pulse += pulseShape(time - beats[k]! - params.arrivalSeconds, stretch);
    }

    // The skin's vessels: wider in deep sleep, narrowed for a while after an arousal.
    const a = lastArousal(time);
    let after = 0;
    for (let k = Math.max(0, a - 2); k <= a && k >= 0; k += 1) after += answer(time - arousals[k]!);
    const perfusion = (1 + params.deepPerfusion * depth) * (1 - params.arousalNarrowing * Math.min(1, after));

    const breath = breathing(time);
    const saturation = saturationAt(time);

    // The slow changes. Mayer waves, near a tenth of a hertz, in the skin and the brain alike;
    // the brain's blood a little lower in deep sleep; both rising after an arousal; and the
    // haemoglobin that loses its oxygen when the blood does.
    const mayerPhase = TAU * params.mayerHz * time + 2 * wander(draws, time, 60, 1);
    const mayer = params.mayerMicromolar * (awake ? 1 : 1 - params.mayerSleepDrop * depth) * sin(mayerPhase);
    const lost = (params.tissueTotalMicromolar * params.tissueArterialShare * (saturation - usual)) / 100;
    const sway = params.breathMicromolar * (breath - 0.5);
    out.scalp[0] = mayer + lost + sway + params.arousalScalp[0] * after;
    out.scalp[1] = -0.3 * mayer - lost - 0.5 * sway + params.arousalScalp[1] * after;
    out.brain[0] = out.scalp[0] + params.deepBrain[0] * depth + params.arousalBrain[0] * after;
    out.brain[1] = out.scalp[1] + params.deepBrain[1] * depth + params.arousalBrain[1] * after;

    out.pulse = pulse;
    out.saturation = saturation;
    out.perfusion = perfusion;
    out.breath = breath;
    return out;
  }

  const pathFactors = { 660: pathFactor(660, age), 730: pathFactor(730, age), 850: pathFactor(850, age) };
  // The room's light that reaches the detectors under the band, and the detectors' own dark level.
  const leak = params.darkLevel + params.roomLeakPerLux * lux;

  // How well each detector meets the skin: as it was put on, and after each move as the band
  // settles again a little differently. While the body moves the band is shaken against the skin.
  const moves = run.moves.columns;
  function lastMove(time: number): number {
    let low = 0;
    let high = run.moves.count - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (moves.start[mid]! <= time) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found;
  }
  function coupling(place: OpticPlace, time: number): number {
    const m = lastMove(time);
    if (m < 0) return 1;
    const p = OPTIC_PLACES.indexOf(place);
    const settled = 1 + params.moveShift * normal(draws, m + 1, 10 + p);
    const x = (time - moves.start[m]!) / moves.duration[m]!;
    if (x >= 1) return settled;
    // Part of the way to how it settles, and shaken on the way.
    const before = m > 0 ? 1 + params.moveShift * normal(draws, m, 10 + p) : 1;
    return before + (settled - before) * x + params.moveShake * sin(PI_HALF * 2 * x) * wander(draws, time, 0.15, 20 + p);
  }

  function read(moment: OpticMoment, place: OpticPlace, light: Light, time: number): number {
    if (light === 'ambient') return leak;
    const near = place.endsWith('inner');
    const gain = gains.get(`${place} ${light}`)! * coupling(place, time);
    // The pulse: its size over the light's level, the infrared's set by the skin's blood flow and
    // the red's and the 730's by the oxygen, as an oximeter reads them.
    const infrared = (near ? params.nearPulse : params.farPulse) * moment.perfusion * (1 + params.breathPulse * (moment.breath - 0.5));
    const size =
      light === 850 ? infrared : light === 660 ? infrared * ratioAt(moment.saturation) : infrared * pulseRatio730(moment.saturation);
    // The slow changes, by the modified Beer–Lambert law, along the path of this light to this detector.
    const [withOxygen, without] = EXTINCTION[light];
    const gap = near ? params.nearGapCm : params.farGapCm;
    const brainShare = near ? params.nearBrainShare : params.farBrainShare;
    const oxy = (1 - brainShare) * moment.scalp[0] + brainShare * moment.brain[0];
    const deoxy = (1 - brainShare) * moment.scalp[1] + brainShare * moment.brain[1];
    const density = (withOxygen * oxy + without * deoxy) * 1e-6 * gap * pathFactors[light];
    const breathSway = 1 - params.breathLight * (moment.breath - 0.5);
    return gain * (1 - size * moment.pulse) * exp(-density * LN10) * breathSway + leak;
  }

  return { at, read };
}

/** The 730 nm pulse against the 850 nm one, as haemoglobin's light-taking at the two gives it. */
export function pulseRatio730(saturation: number): number {
  const s = clamp(saturation / 100, 0, 1);
  const [o730, d730] = EXTINCTION[730];
  const [o850, d850] = EXTINCTION[850];
  return (o730 * s + d730 * (1 - s)) / (o850 * s + d850 * (1 - s));
}
