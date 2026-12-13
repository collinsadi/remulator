// What a reader of a rat's traces would mark on a stretch of its day: the spindles of NREM sleep, the twitches of the
// neck in REM, and the tugs on a tether. Each comes from the engine's own account of the day, not from a search of the
// traces, so a mark is where the thing is.

import { overlapping, type EventTable } from '../score/table.ts';
import type { RatRecording } from './implant.ts';

export interface RatMark {
  kind: 'spindle' | 'twitch' | 'tug';
  /** Seconds from lights-on, and how long it lasts. */
  start: number;
  duration: number;
}

/** The order of kinds that start at the same moment. */
const ORDER: Readonly<Record<RatMark['kind'], number>> = { spindle: 0, twitch: 1, tug: 2 };

/** Every mark that overlaps the stretch from `from` to `to`, in seconds from lights-on, in order of start. */
export function ratMarks(recording: RatRecording, from: number, to: number): RatMark[] {
  const marks: RatMark[] = [];
  const add = (kind: RatMark['kind'], table: EventTable<'start' | 'duration' | string>): void => {
    const [first, end] = overlapping(table, from, to);
    const { start, duration } = table.columns as Record<'start' | 'duration', Float64Array>;
    for (let k = first; k < end; k += 1) marks.push({ kind, start: start[k]!, duration: duration[k]! });
  };
  add('spindle', recording.signals.events.spindles);
  add('twitch', recording.signals.events.twitches);
  add('tug', recording.tugs);
  return marks.sort((a, b) => a.start - b.start || ORDER[a.kind] - ORDER[b.kind] || a.duration - b.duration);
}
