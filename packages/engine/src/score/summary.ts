// The usual figures of a sleep report, worked out from the stages of a night.

import { EPOCH, STAGE } from './labels.ts';
import type { Score } from './score.ts';

export interface NightSummary {
  timeInBedMinutes: number;
  /** From lights out to the first epoch of sleep. NaN if sleep never came. */
  sleepOnsetLatencyMinutes: number;
  totalSleepMinutes: number;
  /** Wake between the first epoch of sleep and lights on. */
  wakeAfterSleepOnsetMinutes: number;
  efficiencyPercent: number;
  /** Minutes of W, N1, N2, N3 and R. W is counted from sleep onset. */
  stageMinutes: [number, number, number, number, number];
  /** N1, N2, N3 and R as a percentage of total sleep time. */
  stagePercent: [number, number, number, number];
  /** From the first epoch of sleep to the first epoch of R. NaN if there was no R. */
  remLatencyMinutes: number;
  /** REM periods: R epochs with less than 15 minutes of anything else between them belong to one period. */
  remPeriods: number;
  /** Stretches of W after sleep onset. */
  awakenings: number;
  /** Scored arousals per hour of sleep. */
  arousalIndex: number;
  stageShiftsPerHour: number;
  positionChanges: number;
}

export function summarize(score: Score): NightSummary {
  const { stages } = score.labels;
  const epochs = stages.length;
  const minutes = EPOCH / 60;
  let onset = -1;
  for (let e = 0; e < epochs; e += 1) {
    if (stages[e] !== STAGE.W) {
      onset = e;
      break;
    }
  }
  const count = [0, 0, 0, 0, 0];
  let firstRem = -1;
  let remPeriods = 0;
  let lastRem = -1e9;
  let awakenings = 0;
  let shifts = 0;
  if (onset >= 0) {
    for (let e = onset; e < epochs; e += 1) {
      const stage = stages[e]!;
      count[stage]! += 1;
      if (stage === STAGE.R) {
        if (firstRem < 0) firstRem = e;
        if (e - lastRem > 15 / minutes) remPeriods += 1;
        lastRem = e;
      }
      if (e > onset && stage !== stages[e - 1]) {
        shifts += 1;
        if (stage === STAGE.W) awakenings += 1;
      }
    }
  }
  const sleepEpochs = count[1]! + count[2]! + count[3]! + count[4]!;
  const totalSleep = sleepEpochs * minutes;
  let scored = 0;
  for (let i = 0; i < score.labels.arousalScored.length; i += 1) scored += score.labels.arousalScored[i]!;
  const share = (n: number) => (sleepEpochs ? (100 * n) / sleepEpochs : 0);

  return {
    timeInBedMinutes: epochs * minutes,
    sleepOnsetLatencyMinutes: onset < 0 ? NaN : onset * minutes,
    totalSleepMinutes: totalSleep,
    wakeAfterSleepOnsetMinutes: count[0]! * minutes,
    efficiencyPercent: epochs ? (100 * sleepEpochs) / epochs : 0,
    stageMinutes: [count[0]! * minutes, count[1]! * minutes, count[2]! * minutes, count[3]! * minutes, count[4]! * minutes],
    stagePercent: [share(count[1]!), share(count[2]!), share(count[3]!), share(count[4]!)],
    remLatencyMinutes: firstRem < 0 ? NaN : (firstRem - onset) * minutes,
    remPeriods,
    awakenings,
    arousalIndex: totalSleep ? scored / (totalSleep / 60) : 0,
    stageShiftsPerHour: totalSleep ? shifts / (totalSleep / 60) : 0,
    positionChanges: score.drivers.moves.count
  };
}
