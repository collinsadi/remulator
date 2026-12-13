// A tether's tugs. A rat recorded through a cable pulls on it at times while it is up and about,
// and the screws see a slow swing that can go past the amplifier's range: a tug. Tugs come in a long
// wake only, likelier in a second in which the neck is busier, and each is two slow swings under a
// window, the same at both screws but for its size. They are drawn once for the day, each from the
// second it may start in, from a stream of their own.
//
// A tug is added to what the amplifier gives, after its filters: its swings are inside their band,
// and a tug added before them would leave a tail through the lead-in of every block that follows.

import { cos, exp, sin, TAU } from '../core/maths.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import { neck as np, tether as tp } from '../params/rat.ts';
import { addEvent, createTable, overlapping, type EventTable } from '../score/table.ts';
import type { RatBlock, RatSignals } from './signals.ts';
import { RAT_BLOCK, RAT_FS } from './signals.ts';

/** A day's tugs: when each starts and how long it lasts, in seconds; its size at the frontal screw, in µV, and against it at the parietal; its two swings' rates, in hertz, and phases. */
export type RatTugs = EventTable<'start' | 'duration' | 'size' | 'parietal' | 'slowHz' | 'fastHz' | 'slowPhase' | 'fastPhase'>;

// Which draw of a second's set is for what.
const T = { fire: 0, at: 1, length: 2, size: 3, parietal: 4, slowHz: 5, fastHz: 6, slowPhase: 7, fastPhase: 8 } as const;
/** The second swing's size, against the first's; the two together reach at most the tug's size. */
const FAST_SHARE = 0.5;
const NORM = 1 / (1 + FAST_SHARE);

const between = ([low, high]: readonly [number, number], draw: number): number => low + (high - low) * draw;

/** The tugs of a day recorded through a tether; none where the implant is not tethered. */
export function ratTugs(signals: RatSignals, tethered = true): RatTugs {
  const { day } = signals;
  const s = stream(day.seed, STREAM.ratTether, 0);
  const tugs: RatTugs = createTable(['start', 'duration', 'size', 'parietal', 'slowHz', 'fastHz', 'slowPhase', 'fastPhase'] as const, 1024);
  if (!tethered) return tugs;
  const perSecond = tp.perHour / 3600;
  for (let t = 0; t < day.seconds; t += 1) {
    if (day.longWake[t] !== 1) continue;
    // The neck's level over a long wake's mean: a tug is likelier while the rat moves more.
    if (uniform(s, t, T.fire) >= (perSecond * signals.second(t).tone) / np.active) continue;
    addEvent(tugs, {
      start: t + uniform(s, t, T.at),
      duration: between(tp.seconds, uniform(s, t, T.length)),
      size: tp.size * exp(tp.sizeSpread * normal(s, t, T.size)),
      parietal: between(tp.parietal, uniform(s, t, T.parietal)),
      slowHz: between(tp.swingHz, uniform(s, t, T.slowHz)),
      fastHz: between(tp.swingHz, uniform(s, t, T.fastHz)),
      slowPhase: TAU * uniform(s, t, T.slowPhase),
      fastPhase: TAU * uniform(s, t, T.fastPhase)
    });
  }
  return tugs;
}

/**
 * Adds the tugs over block `index` to a screw's signal for it, the parietal's at its own size. A
 * screw read against another screw sees the difference of the two: what they share cancels.
 */
export function addTugs(out: Float32Array, index: number, tugs: RatTugs, screw: keyof RatBlock, against?: keyof RatBlock): void {
  const from = index * RAT_BLOCK;
  const [first, end] = overlapping(tugs, from / RAT_FS, (from + RAT_BLOCK) / RAT_FS);
  const { start, duration, size, parietal: atBack, slowHz, fastHz, slowPhase, fastPhase } = tugs.columns;
  for (let k = first; k < end; k += 1) {
    const at = (source: keyof RatBlock | undefined): number => (source === 'parietal' ? atBack[k]! : source === 'frontal' ? 1 : 0);
    const height = size[k]! * NORM * (at(screw) - at(against));
    const length = duration[k]!;
    const begin = Math.max(0, Math.ceil(start[k]! * RAT_FS) - from);
    const stop = Math.min(RAT_BLOCK, Math.ceil((start[k]! + length) * RAT_FS) - from);
    for (let n = begin; n < stop; n += 1) {
      const into = (from + n) / RAT_FS - start[k]!;
      // A window that rises from nothing and falls back to it over the tug.
      const window = 0.5 - 0.5 * cos((TAU * into) / length);
      const swing = sin(TAU * slowHz[k]! * into + slowPhase[k]!) + FAST_SHARE * sin(TAU * fastHz[k]! * into + fastPhase[k]!);
      out[n] = out[n]! + height * window * swing;
    }
  }
}
