// The body's own rhythms: every breath and every heartbeat is an event, with a rate and a
// regularity that follow the state of sleep.

import { clamp, exp, sin, smoothstep, TAU } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import type { Tuned } from '../model/causes.ts';
import { acts as actParams } from '../params/acts.ts';
import { breath, heart } from '../params/events.ts';
import { NREM, REM, WAKE, type DriverRun } from './drivers.ts';
import { addEvent, createTable, firstFrom, type EventTable } from './table.ts';

/** `depth` is the size of the breath as a share of a usual one. */
export type Breaths = EventTable<'start' | 'duration' | 'inShare' | 'depth'>;
/** `start` is the moment of the R wave. `rr` is the time to the next beat. */
export type Heartbeats = EventTable<'start' | 'rr'>;

/** Breaths a minute and their scatter, for the state at a second. */
function breathingAt(run: DriverRun, t: number, br: typeof breath): [number, number] {
  const hidden = run.hidden[t]!;
  if (hidden === WAKE) return [br.wake, br.scatterWake];
  if (hidden === REM) return [br.rem, br.scatterRem];
  const deep = smoothstep(0.3, 0.8, run.depth[t]!);
  return [br.light + (br.deep - br.light) * deep, br.scatterLight + (br.scatterDeep - br.scatterLight) * deep];
}

export function buildBreaths(seed: number, run: DriverRun, night: Tuned): Breaths {
  const br = night.of(breath);
  const draws = stream(seed, STREAM.breaths);
  const table: Breaths = createTable(['start', 'duration', 'inShare', 'depth'], 8192);
  const arousals = run.arousals;
  let nextArousal = 0;
  let time = uniform(draws, 0, 9) * 2;
  while (time < run.seconds) {
    const t = Math.floor(time);
    night.at(t);
    const [perMinute, scatter] = breathingAt(run, t, br);
    // The rate itself wanders a little over minutes; each breath then scatters around it.
    const rate = perMinute * exp(0.04 * wander(draws, t, 240, 4));
    let duration = (60 / rate) * exp(scatter * normal(draws, t, 0));
    let depth = exp(scatter * 1.2 * normal(draws, t, 1));
    // An arousal often brings one deep breath.
    while (nextArousal < arousals.count && arousals.columns.start[nextArousal]! < time - 4) nextArousal += 1;
    if (nextArousal < arousals.count && arousals.columns.start[nextArousal]! < time) {
      if (uniform(draws, Math.floor(arousals.columns.start[nextArousal]!), 2) < br.sighAfterArousal) {
        depth *= br.sighDepth;
        duration *= 1.25;
      }
      nextArousal += 1;
    }
    duration = clamp(duration, 1.8, 9);
    addEvent(table, {
      start: time,
      duration,
      inShare: clamp(br.inShare + 0.03 * normal(draws, t, 3), 0.3, 0.5),
      depth: clamp(depth, 0.3, 3.5)
    });
    time += duration;
  }
  return table;
}

export function buildHeartbeats(seed: number, run: DriverRun, night: Tuned, breaths: Breaths): Heartbeats {
  const { sleeper } = night;
  const [hr, about] = [night.of(heart), night.of(actParams)];
  night.at(0);
  const draws = stream(seed, STREAM.heart);
  const table: Heartbeats = createTable(['start', 'rr'], 32768);
  const arousals = run.arousals;
  const bStart = breaths.columns.start;
  const bLength = breaths.columns.duration;
  let breathAt = 0;
  let firstArousal = 0;
  const done = run.acts;
  let firstAct = 0;
  // The resting rate follows the state, but slowly: it takes the heart a while to settle.
  let settled = hr.wake + sleeper.heartOffset;
  let last = -1;
  let time = uniform(draws, 0, 9);
  while (time < run.seconds) {
    const t = Math.floor(time);
    for (let second = last + 1; second <= t; second += 1) {
      night.at(second);
      const hidden = run.hidden[second]!;
      let target: number;
      if (hidden === WAKE) target = hr.wake;
      else if (hidden === REM) target = hr.rem;
      else target = hr.light + (hr.deep - hr.light) * smoothstep(0.3, 0.8, run.depth[second]!);
      // The heart slows through the night to its slowest in the small hours, then picks up a little.
      const through = second / run.seconds;
      target += sleeper.heartOffset - hr.nightDip * sin(Math.min(1, through * 1.25) * (TAU / 4)) + 1.5 * wander(draws, second, 300, 4);
      settled += (target - settled) / 45;
    }
    last = t;
    night.at(t);

    // The rise at each arousal that began in the last half minute.
    let rise = 0;
    while (firstArousal < arousals.count && arousals.columns.start[firstArousal]! < time - 40) firstArousal += 1;
    for (let i = firstArousal; i < arousals.count && arousals.columns.start[i]! <= time; i += 1) {
      const since = time - arousals.columns.start[i]!;
      const size = hr.arousalRise * exp(0.4 * normal(draws, Math.floor(arousals.columns.start[i]!), 5));
      const x = since / hr.arousalPeakSeconds;
      rise += size * (since < hr.arousalPeakSeconds ? x * (2 - x) : exp(-(since - hr.arousalPeakSeconds) / hr.arousalFadeSeconds));
    }

    // And about each act of the body: the heart quickens from a moment before the body is seen to move, until some
    // seconds after it began, and is then let go. An act of a minute ago has nothing left to say.
    while (firstAct < done.count && done.columns.start[firstAct]! < time - 60) firstAct += 1;
    for (let i = firstAct; i < done.count && done.columns.start[i]! - about.lead <= time; i += 1) {
      const since = time - (done.columns.start[i]! - about.lead);
      const peak = about.lead + about.heartSlows;
      const x = since / peak;
      rise += about.heartRise * (since < peak ? x * (2 - x) : exp(-(since - peak) / about.heartFades));
    }

    // The swing with each breath, the slower swing, and beat-to-beat scatter.
    while (breathAt + 1 < breaths.count && bStart[breathAt + 1]! <= time) breathAt += 1;
    const breathPhase = breaths.count ? (time - bStart[breathAt]!) / bLength[breathAt]! : 0;
    const quiet = run.hidden[t] === NREM;
    const withBreath = (quiet ? hr.breathSwing : hr.breathSwingRem) * sin(TAU * breathPhase);
    const slow = (quiet ? hr.slowSwing : hr.slowSwingRem) * wander(draws, time, 10, 6);
    const rate = clamp((settled + rise) * (1 + withBreath + slow + hr.beatNoise * normal(draws, Math.floor(time * 4), 7)), 35, 150);
    const rr = 60 / rate;
    addEvent(table, { start: time, rr });
    time += rr;
  }
  return table;
}

/** The place of the last event that starts at or before a time, or -1. */
export function lastUpTo(table: EventTable<'start' | string>, time: number): number {
  let i = firstFrom(table, time);
  if (i < table.count && table.columns.start![i] === time) return i;
  i -= 1;
  return i;
}
