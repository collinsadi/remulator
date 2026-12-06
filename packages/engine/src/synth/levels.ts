// How large the background of NREM sleep is, by the depth of the sleep and by the sleeper.

import { exp, log, pow, smoothstep } from '../core/maths.ts';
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
