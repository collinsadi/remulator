// The figures of a sleep report, for one night: each a name, a number, and the number in words.
// They are worked out from the night's own score by the engine's summaries, the same that the
// validation reads.

import { summarize, summarizeBreathing, type Score } from '@remulator/engine';

export interface Figure {
  id: 'asleep' | 'onset' | 'awake' | 'awakenings' | 'arousals' | 'deep' | 'rem' | 'first-rem' | 'breathing' | 'oxygen';
  name: string;
  /** The number itself: minutes, a count, a rate or a percentage. NaN where the night has none. */
  value: number;
  /** The number as it is read. */
  shown: string;
}

/** Minutes as they are said: "43 min", "6 h 52 min". Nothing to say, for a figure the night does not have. */
export function minutesInWords(minutes: number): string {
  if (!(minutes === minutes)) return 'None';
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  return whole % 60 === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
}

const rate = (value: number): string => (value === value ? value.toFixed(1) : 'None');

/** The figures of one night, in the order a report gives them. */
export function figuresOf(score: Score): Figure[] {
  const night = summarize(score);
  const breathing = summarizeBreathing(score);
  return [
    { id: 'asleep', name: 'Asleep', value: night.totalSleepMinutes, shown: minutesInWords(night.totalSleepMinutes) },
    { id: 'onset', name: 'To fall asleep', value: night.sleepOnsetLatencyMinutes, shown: minutesInWords(night.sleepOnsetLatencyMinutes) },
    {
      id: 'awake',
      name: 'Awake in the night',
      value: night.wakeAfterSleepOnsetMinutes,
      shown: minutesInWords(night.wakeAfterSleepOnsetMinutes)
    },
    { id: 'awakenings', name: 'Awakenings', value: night.awakenings, shown: String(night.awakenings) },
    { id: 'arousals', name: 'Arousals an hour', value: night.arousalIndex, shown: rate(night.arousalIndex) },
    { id: 'deep', name: 'Deep sleep (N3)', value: night.stageMinutes[3], shown: minutesInWords(night.stageMinutes[3]) },
    { id: 'rem', name: 'REM sleep', value: night.stageMinutes[4], shown: minutesInWords(night.stageMinutes[4]) },
    { id: 'first-rem', name: 'To the first REM sleep', value: night.remLatencyMinutes, shown: minutesInWords(night.remLatencyMinutes) },
    { id: 'breathing', name: 'Breathing events an hour', value: breathing.index, shown: rate(breathing.index) },
    {
      id: 'oxygen',
      name: 'Lowest oxygen',
      value: breathing.lowestOxygen,
      shown: breathing.lowestOxygen === breathing.lowestOxygen ? `${Math.round(breathing.lowestOxygen)} %` : 'None'
    }
  ];
}
