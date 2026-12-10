// How large the background of NREM sleep is, by the depth of the sleep and by the sleeper.

import { exp, log, pow, smoothstep } from '../core/maths.ts';
import { hotZone } from '../params/dreams.ts';
import { slowWave as sw } from '../params/events.ts';
import { background as bg } from '../params/spectra.ts';
import { curve } from '../score/curve.ts';

/** The logarithm of the NREM background's level at 1 Hz, by depth. */
const LOG_LEVEL = bg.nrem.at1HzByDepth.map(([depth, level]) => [depth, log(level)] as const);

/**
 * The power of the NREM background at 1 Hz, in microvolts squared per hertz, at a depth of sleep.
 * The background of deep sleep is made of the same slow activity as its slow waves, so a sleeper
 * whose slow waves are smaller, as they are with age, has less of it by the same measure.
 */
export function nremLevel(depth: number, slowWaveAmplitude: number): number {
  const deep = smoothstep(0.4, 0.7, depth);
  return exp(curve(LOG_LEVEL, depth)) * pow(slowWaveAmplitude / sw.amplitude, 2 * deep);
}

/**
 * How much is left of a region's slow activity (the region by its number, as in `REGIONS`) when the
 * trace of an experience has come as far as `trace`, 0 to 1. All of it, with no experience.
 */
export const slowLeft = (region: number, trace: number): number => 1 + (hotZone.slow[region]! - 1) * trace;

/** How many times higher a region's fast activity stands at that moment. */
export const fastMore = (region: number, trace: number): number => 1 + (hotZone.fast[region]! - 1) * trace;
