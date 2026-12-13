// What a rat's body is doing at a moment of its day, for whoever draws it: how full its chest is, and
// whether its neck is twitching. Both come from the day's own events: the breaths it draws, and the
// twitches of the neck that its EMG shows. What is drawn of the body is given in a few numbers a
// page can keep, so that the page can ask for any moment without asking the engine.

import { cos, sin } from '../core/maths.ts';
import { breath as bp, neck as np } from '../params/rat.ts';
import { NREM, REM } from '../score/drivers.ts';
import type { RatEvents } from './events.ts';

/** What a page keeps of a day to draw the body at any moment of it. */
export interface RatBodySource {
  /** How many breaths began before each second of the day: one more entry than the day has seconds. */
  breaths: Float64Array;
  /** The twitches of the neck in REM sleep, in order of their start: when each starts and how long it lasts (s), and its size (µV). */
  twitches: { start: Float64Array; duration: Float64Array; size: Float64Array };
}

/** The body at a moment. */
export interface RatBody {
  /** How full the chest is: 0 all breathed out, and as large as the state's breaths are when full (1 in wake). */
  chest: number;
  /** How far into a twitch of the neck it is: 0 when there is none, rising to its size as a share of a twitch's usual size and back. */
  twitch: number;
}

/** A breath's in-take, as a share of it: the rest is the breath going out. */
const TAKES_IN = 0.4;

/** What a page keeps of a day's events to draw the body: the count of breaths, and the twitches, trimmed to those there are. */
export function ratBodySource(events: RatEvents): RatBodySource {
  const { twitches } = events;
  const take = (column: Float64Array): Float64Array => column.slice(0, twitches.count);
  return {
    breaths: events.breaths,
    twitches: { start: take(twitches.columns.start), duration: take(twitches.columns.duration), size: take(twitches.columns.size) }
  };
}

/** The body at a moment `t` of the day, in seconds from lights-on, in the stage the day is in then (0 wake, 1 NREM, 2 REM). */
export function ratBodyAt(source: RatBodySource, stage: number, t: number): RatBody {
  const { breaths, twitches } = source;
  const last = breaths.length - 2;
  const second = Math.min(last, Math.max(0, Math.floor(t)));
  const within = Math.min(1, Math.max(0, t - second));
  const count = breaths[second]! + (breaths[second + 1]! - breaths[second]!) * within;
  const phase = count - Math.floor(count);
  // In, quickly, and out more slowly: a smooth rise to full and a smooth fall from it.
  const full =
    phase < TAKES_IN ? 0.5 - 0.5 * cos((Math.PI * phase) / TAKES_IN) : 0.5 + 0.5 * cos((Math.PI * (phase - TAKES_IN)) / (1 - TAKES_IN));
  const depth = stage === NREM ? bp.depthNrem : stage === REM ? bp.depthRem : 1;
  return { chest: full * depth, twitch: twitchAt(twitches, t) };
}

/** How far into a twitch the neck is at a moment: a rise and a fall over the twitch, as high as its size over a twitch's usual size. */
function twitchAt(twitches: RatBodySource['twitches'], t: number): number {
  const { start, duration, size } = twitches;
  // The last twitch to start at or before the moment.
  let low = 0;
  let high = start.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (start[middle]! <= t) low = middle + 1;
    else high = middle;
  }
  const at = low - 1;
  if (at < 0) return 0;
  const into = (t - start[at]!) / duration[at]!;
  if (into < 0 || into >= 1) return 0;
  return sin(Math.PI * into) * (size[at]! / np.twitchSize);
}
