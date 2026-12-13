// How the rat in its cage is shown at a moment of its day. Awake a while, it is up on its feet with its
// eyes open; woken for a moment, it opens its eyes where it lies. Asleep it lies curled up, and in REM
// sleep slack, its neck twitching as the day's EMG does. Its chest rises and falls with the breaths the
// day has it draw, shallower in sleep.
import { ratBodyAt } from '@remulator/engine/rat';
import type { RatDayView } from '../engine/rat-protocol';
import type { RatShown } from '../stage/rat';

/** The day's stages, as its tables number them. */
const NREM = 1;
const REM = 2;

/** What of a day the rat is shown by. */
export type RatShownFrom = Pick<RatDayView, 'epochSeconds' | 'stages' | 'longWake' | 'body'>;

/** How the rat is shown at `t` seconds from lights-on. Before the day and after it, as at its first and last moments. */
export function ratShownAt(day: RatShownFrom, t: number): RatShown {
  const epoch = Math.min(day.stages.length - 1, Math.max(0, Math.floor(t / day.epochSeconds)));
  const stage = day.stages[epoch]!;
  const { chest, twitch } = ratBodyAt(day.body, stage, t);
  if (stage === REM) return { pose: 'slack', eyes: 0, chest, twitch };
  if (stage === NREM) return { pose: 'curled', eyes: 0, chest, twitch: 0 };
  return { pose: day.longWake[epoch] === 1 ? 'awake' : 'curled', eyes: 1, chest, twitch: 0 };
}
