// The usual figures of a sleep report, worked out from the stages of a night.

import { oxygenAt } from '../synth/body-sources.ts';
import { APNEA } from './drivers.ts';
import { EPOCH, STAGE } from './labels.ts';
import type { Score } from './score.ts';
import { firstFrom } from './table.ts';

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
  /** Apneas and hypopneas a scorer would count, per hour of sleep: the apnea–hypopnea index. */
  breathingEventsPerHour: number;
}

/** The figures of a sleep report that are about breathing. */
export interface BreathingSummary {
  /** Apneas and hypopneas a scorer would count, per hour of sleep. */
  index: number;
  apneas: number;
  hypopneas: number;
  /** Of those apneas: how many were obstructive, central and mixed. */
  obstructive: number;
  central: number;
  mixed: number;
  /** Every event that was made, counted or not, per hour of sleep. */
  madePerHour: number;
  /** The index in REM and in NREM sleep, and lying on the back and lying any other way. NaN where there was no such sleep. */
  indexRem: number;
  indexNrem: number;
  indexBack: number;
  indexOffBack: number;
  /** Share of the counted events that ended with an arousal or an awakening. */
  arousedShare: number;
  /** Mean length of the counted apneas and hypopneas that began in NREM sleep, in seconds. NaN where there were none. */
  apneaSeconds: number;
  hypopneaSeconds: number;
  /** Mean fall of oxygen over the counted events, in percent. */
  meanFall: number;
  /** Events an hour of sleep with a fall of oxygen of three percent or more, and of four or more. */
  fallsOf3PerHour: number;
  fallsOf4PerHour: number;
  /** The lowest oxygen a fingertip sensor read in the night, in whole percent, and the share of the night it read under 90. */
  lowestOxygen: number;
  under90Share: number;
  /**
   * The heart rate over the eight seconds after an event, as a share of the rate over the ten
   * seconds before it began: over the events that ended with an arousal of their own, and over
   * those that ended with none. NaN where there were none.
   */
  heartAfterAroused: number;
  heartAfterQuiet: number;
  /** The heart rate over the last five seconds of an event, less the rate over the ten seconds before it, in beats a minute. */
  heartSlowed: number;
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
    positionChanges: score.drivers.moves.count,
    breathingEventsPerHour: totalSleep ? counted(score) / (totalSleep / 60) : 0
  };
}

/** How many of a night's breathing events a scorer would count. */
function counted(score: Score): number {
  let count = 0;
  for (let i = 0; i < score.breathing.count; i += 1) count += score.breathing.columns.counts[i]!;
  return count;
}

export function summarizeBreathing(score: Score): BreathingSummary {
  const { stages } = score.labels;
  const run = score.drivers;
  const events = score.breathing;
  const { start, duration, kind, aroused, fall, counts } = events.columns;
  const stageAt = (time: number): number => stages[Math.min(stages.length - 1, Math.floor(time / EPOCH))]!;

  // Hours of sleep: in all, in REM, and on the back.
  let [sleep, rem, back] = [0, 0, 0];
  for (let e = 0; e < stages.length; e += 1) {
    if (stages[e] === STAGE.W) continue;
    sleep += EPOCH;
    if (stages[e] === STAGE.R) rem += EPOCH;
    if (run.position[e * EPOCH] === 0) back += EPOCH;
  }
  const perHour = (count: number, seconds: number): number => (seconds > 0 ? count / (seconds / 3600) : NaN);

  // The heart rate over a stretch, from the beats that fall in it.
  const beats = score.heartbeats;
  const rate = (from: number, to: number): number => {
    let [sum, count] = [0, 0];
    for (let i = firstFrom(beats, from); i < beats.count && beats.columns.start[i]! < to; i += 1) {
      sum += beats.columns.rr[i]!;
      count += 1;
    }
    return count ? 60 / (sum / count) : NaN;
  };

  let [apneas, hypopneas, obstructive, central, mixed] = [0, 0, 0, 0, 0];
  let [inRem, onBack, endedAroused, falls, of3, of4] = [0, 0, 0, 0, 0, 0];
  const lengths = { apnea: [0, 0], hypopnea: [0, 0] };
  const after = { aroused: [0, 0], quiet: [0, 0] };
  const slowed = [0, 0];
  for (let i = 0; i < events.count; i += 1) {
    if (!counts[i]) continue;
    const which = kind[i]!;
    const shallow = which === APNEA.hypopnea || which === APNEA.centralHypopnea;
    if (shallow) hypopneas += 1;
    else {
      apneas += 1;
      if (which === APNEA.central) central += 1;
      else if (which === APNEA.mixed) mixed += 1;
      else obstructive += 1;
    }
    const stage = stageAt(start[i]!);
    if (stage === STAGE.R) inRem += 1;
    else {
      const list = shallow ? lengths.hypopnea : lengths.apnea;
      list[0]! += duration[i]!;
      list[1]! += 1;
    }
    if (run.position[Math.floor(start[i]!)] === 0) onBack += 1;
    if (aroused[i]! > 0) endedAroused += 1;
    falls += fall[i]!;
    if (fall[i]! >= 3) of3 += 1;
    if (fall[i]! >= 4) of4 += 1;

    const [begins, ends] = [start[i]!, start[i]! + duration[i]!];
    const before = rate(begins - 10, begins);
    const [late, then] = [rate(ends - 5, ends), rate(ends, ends + 8)];
    if (before === before && late === late) {
      slowed[0]! += late - before;
      slowed[1]! += 1;
    }
    if (before === before && then === then && aroused[i] !== 2) {
      const list = aroused[i] === 1 ? after.aroused : after.quiet;
      list[0]! += then / before;
      list[1]! += 1;
    }
  }
  const all = apneas + hypopneas;
  const mean = ([sum, count]: number[]): number => (count ? sum! / count : NaN);

  let [lowest, under] = [100, 0];
  for (let t = 0; t < score.seconds; t += 1) {
    const read = Math.round(oxygenAt(score, t));
    if (read < lowest) lowest = read;
    if (read < 90) under += 1;
  }

  return {
    index: sleep ? all / (sleep / 3600) : 0,
    apneas,
    hypopneas,
    obstructive,
    central,
    mixed,
    madePerHour: sleep ? run.apneas.count / (sleep / 3600) : 0,
    indexRem: perHour(inRem, rem),
    indexNrem: perHour(all - inRem, sleep - rem),
    indexBack: perHour(onBack, back),
    indexOffBack: perHour(all - onBack, sleep - back),
    arousedShare: all ? endedAroused / all : NaN,
    apneaSeconds: mean(lengths.apnea),
    hypopneaSeconds: mean(lengths.hypopnea),
    meanFall: all ? falls / all : NaN,
    fallsOf3PerHour: sleep ? of3 / (sleep / 3600) : 0,
    fallsOf4PerHour: sleep ? of4 / (sleep / 3600) : 0,
    lowestOxygen: lowest,
    under90Share: score.seconds ? under / score.seconds : 0,
    heartAfterAroused: mean(after.aroused),
    heartAfterQuiet: mean(after.quiet),
    heartSlowed: mean(slowed)
  };
}
