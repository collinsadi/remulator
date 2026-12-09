// The body's own rhythms: every breath and every heartbeat is an event, with a rate and a
// regularity that follow the state of sleep. Breathing that stops or grows shallow (see the
// drivers) is written into the breaths themselves, and from them into the blood's oxygen and the
// heart: nothing later has to know that there was an event.

import { clamp, exp, sin, smoothstep, TAU } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import type { Tuned } from '../model/causes.ts';
import { acts as actParams, partial as partialParams } from '../params/acts.ts';
import { apnea as apneaParams, snore as snoreParams } from '../params/breathing.ts';
import { breath, heart } from '../params/events.ts';
import { APNEA, CAUSE, NREM, REM, WAKE, type DriverRun } from './drivers.ts';
import { addEvent, createTable, firstFrom, type EventTable } from './table.ts';

/**
 * `depth` is the size of the breath as a share of a usual one: how hard the chest and the belly
 * work at it. `air` is how much of that work moves air: all of it, but through a throat that is
 * narrowed or closed. `chest` is how far the chest goes out as the belly does: 1 as it should,
 * less than nothing where it is drawn in against a closed throat. `short` is how much of a usual
 * breath's air this one fails to bring, in an event of breathing, and `snore` how loud its
 * snoring is, both from 0 to 1.
 */
export type Breaths = EventTable<'start' | 'duration' | 'inShare' | 'depth' | 'air' | 'chest' | 'short' | 'snore'>;
/**
 * The events of breathing as a recording shows them: from the first breath that is short of air to
 * the first that is not. `fall` is how far the oxygen at the lungs fell by it, in percent, and
 * `counts` says that a scorer would count it: an apnea of ten seconds, or a hypopnea of ten
 * seconds with an arousal or a fall of oxygen of three percent. `kind`, `flow` and `aroused` are
 * as the drivers made the event.
 */
export type BreathingEvents = EventTable<'start' | 'duration' | 'kind' | 'flow' | 'aroused' | 'fall' | 'counts'>;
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

/** How much of the deep breath that follows an event is left in each breath after it. */
const EASES = [1, 0.5, 0.25, 0.125];

export function buildBreaths(seed: number, run: DriverRun, night: Tuned): Breaths {
  const [br, ap, sn] = [night.of(breath), night.of(apneaParams), night.of(snoreParams)];
  const draws = stream(seed, STREAM.breaths);
  const table: Breaths = createTable(['start', 'duration', 'inShare', 'depth', 'air', 'chest', 'short', 'snore'], 8192);
  const arousals = run.arousals;
  let nextArousal = 0;
  // The breathing events: the first that has not ended, the last that has, and how many breaths have begun since it did.
  const events = run.apneas;
  const { start: eStart, duration: eLength, planned, kind, flow, aroused } = events.columns;
  let event = 0;
  let after = -1;
  let recovering = 0;
  let time = uniform(draws, 0, 9) * 2;
  while (time < run.seconds) {
    const t = Math.floor(time);
    night.at(t);
    const [perMinute, scatter] = breathingAt(run, t, br);
    // The rate itself wanders a little over minutes; each breath then scatters around it.
    const rate = perMinute * exp(0.04 * wander(draws, t, 240, 4));
    let duration = (60 / rate) * exp(scatter * normal(draws, t, 0));
    let depth = exp(scatter * 1.2 * normal(draws, t, 1));

    // Where this breath stands with breathing that stops: in an event, among the first breaths after one, or neither.
    let ended = -1;
    for (; event < events.count && eStart[event]! + eLength[event]! <= time; event += 1) ended = event;
    if (ended >= 0) [after, recovering] = [ended, 0];
    const under = event < events.count && eStart[event]! <= time ? event : -1;
    const comesBack = under < 0 && after >= 0 && recovering < EASES.length;

    // An arousal often brings one deep breath. Where air has only just come back, that breath is the deep one.
    while (nextArousal < arousals.count && arousals.columns.start[nextArousal]! < time - 4) nextArousal += 1;
    if (nextArousal < arousals.count && arousals.columns.start[nextArousal]! < time) {
      if (under < 0 && !comesBack && uniform(draws, Math.floor(arousals.columns.start[nextArousal]!), 2) < br.sighAfterArousal) {
        depth *= br.sighDepth;
        duration *= 1.25;
      }
      nextArousal += 1;
    }
    duration = clamp(duration, 1.8, 9);
    depth = clamp(depth, 0.3, 3.5);

    let [air, chest, short] = [1, 1, 0];
    // A throat that is closed, or narrowed: the sound it makes, or does not, is its own.
    let [closed, narrowed] = [false, false];
    if (under >= 0) {
      const which = kind[under]!;
      const left = flow[under]!;
      let through = clamp((time - eStart[under]!) / planned[under]!, 0, 1);
      const waits = which === APNEA.mixed && through < ap.mixedCentral;
      if (which === APNEA.central || waits) {
        // No effort: the chest and the belly lie all but still.
        depth *= ap.centralEffort;
        short = 1;
      } else if (which === APNEA.centralHypopnea) {
        depth *= left;
        short = 1 - left;
      } else {
        // Effort against a throat that is closed or narrowed, and more of it breath by breath.
        closed = which !== APNEA.hypopnea;
        narrowed = !closed;
        if (which === APNEA.mixed) through = (through - ap.mixedCentral) / (1 - ap.mixedCentral);
        const effort = 1 + (ap.effortGrows - 1) * through * (closed ? 1 : 0.5);
        depth *= effort;
        air = closed ? 0 : left / effort;
        chest = air - (1 - air) * ap.against;
        short = closed ? 1 : 1 - left;
      }
    } else if (comesBack) {
      const deepest = aroused[after]! > 0 ? ap.gasp : ap.gaspQuiet;
      depth *= 1 + (deepest - 1) * EASES[recovering]!;
    }

    // Snoring: by habit, less on a side and in REM; loud through a narrowed throat, silent behind a closed one or
    // where little air is asked for, and one snort when a closed throat opens.
    let loud = 0;
    const hidden = run.hidden[t]!;
    if (hidden !== WAKE && (sn.habit > 0 || narrowed)) {
      loud = sn.habit * (run.position[t] === 0 ? 1 : sn.onSide) * (hidden === REM ? sn.inRem : 1);
      if (loud > 0) loud = clamp(loud * exp(sn.scatter * normal(draws, t, 5)), 0, 1);
      if (narrowed) loud = Math.max(loud, sn.inHypopnea * (0.75 + 0.25 * uniform(draws, t, 6)));
      else if (closed) loud = 0;
      else if (short > 0) loud *= 1 - short;
    }
    // The snort of a throat that opens is heard whether or not its owner wakes with it.
    if (comesBack && recovering === 0 && (kind[after] === APNEA.obstructive || kind[after] === APNEA.mixed)) {
      loud = Math.max(loud, sn.atGasp * (0.75 + 0.25 * uniform(draws, t, 6)));
    }
    if (comesBack) recovering += 1;

    addEvent(table, {
      start: time,
      duration,
      inShare: clamp(br.inShare + 0.03 * normal(draws, t, 3), 0.3, 0.5),
      depth,
      air,
      chest,
      short,
      snore: loud
    });
    time += duration;
  }
  return table;
}

/**
 * What breathing that stops does to the oxygen in the blood, and the events as a recording shows
 * them. `dips` is how far the oxygen read at a fingertip is under where it would be, in percent,
 * at each second: nothing, in a night without events.
 *
 * At the lungs the oxygen begins to fall once air has been short for some seconds, falls for as
 * long as it is, and comes back within a few breaths. A fingertip reads what left the lungs a
 * circulation earlier: its lowest point comes that long after breathing resumes.
 */
export function buildOxygen(run: DriverRun, breaths: Breaths, night: Tuned): { dips: Float32Array; events: BreathingEvents } {
  const seconds = run.seconds;
  const dips = new Float32Array(seconds);
  const events: BreathingEvents = createTable(['start', 'duration', 'kind', 'flow', 'aroused', 'fall', 'counts'], 256);
  const made = run.apneas;
  if (made.count === 0) return { dips, events };
  const ap = night.of(apneaParams);
  const { start, duration, short } = breaths.columns;

  // At the lungs, second by second. How short of air a second is, is the mean over the breaths that fill it; and
  // a breath tells on the blood a moment after it begins, when its air has reached the lungs.
  const lungs = new Float64Array(seconds + 1);
  let breathAt = 0;
  let lack = 0;
  let deficit = 0;
  for (let t = 0; t < seconds; t += 1) {
    night.at(t);
    const [begins, ends] = [t - ap.oxygenTurns, t + 1 - ap.oxygenTurns];
    while (breathAt + 1 < breaths.count && start[breathAt + 1]! <= begins) breathAt += 1;
    let missing = 0;
    for (let i = breathAt; i < breaths.count && start[i]! < ends; i += 1) {
      if (short[i]! <= 0) continue;
      const [from, to] = [Math.max(begins, start[i]!), Math.min(ends, start[i]! + duration[i]!)];
      if (to > from) missing += short[i]! * (to - from);
    }
    if (missing > 0) {
      // While air is short the oxygen does not come back: it falls, once the store in the lungs is used.
      lack += missing;
      if (lack > ap.oxygenAfter) deficit += ap.oxygenPerSecond * night.sleeper.oxygenFall * missing;
    } else {
      // Full breaths bring it back: most of the way in the time the parameter names.
      lack = 0;
      deficit -= (deficit * 2) / ap.oxygenBack;
    }
    lungs[t + 1] = deficit;
  }

  // At the fingertip, a circulation later.
  for (let t = 0; t < seconds; t += 1) {
    night.at(t);
    const left = t - ap.circulation;
    if (left <= 0) continue;
    const whole = Math.floor(left);
    dips[t] = lungs[whole]! + (lungs[whole + 1]! - lungs[whole]!) * (left - whole);
  }

  // The events, as the recording shows them: from the first breath that began in one to the first that began after it.
  let first = 0;
  for (let i = 0; i < made.count; i += 1) {
    const [begins, ends] = [made.columns.start[i]!, made.columns.start[i]! + made.columns.duration[i]!];
    while (first < breaths.count && start[first]! < begins) first += 1;
    if (first >= breaths.count || start[first]! >= ends) continue;
    let next = first;
    while (next < breaths.count && start[next]! < ends) next += 1;
    const [shown, over] = [start[first]!, next < breaths.count ? start[next]! : seconds];
    night.at(Math.floor(shown));
    // How far the oxygen fell by it: from where it stood as the event began to its lowest, which is as air comes back.
    const before = lungs[Math.floor(shown)]!;
    let lowest = before;
    for (let t = Math.floor(shown); t <= Math.min(seconds, Math.ceil(over) + 2); t += 1) lowest = Math.max(lowest, lungs[t]!);
    const fall = lowest - before;
    const which = made.columns.kind[i]!;
    const stops = which === APNEA.obstructive || which === APNEA.central || which === APNEA.mixed;
    const counts = over - shown >= ap.shortest && (stops || made.columns.aroused[i]! > 0 || fall >= ap.countedFall);
    addEvent(events, {
      start: shown,
      duration: over - shown,
      kind: which,
      flow: made.columns.flow[i]!,
      aroused: made.columns.aroused[i]!,
      fall,
      counts: counts ? 1 : 0
    });
  }
  return { dips, events };
}

export function buildHeartbeats(seed: number, run: DriverRun, night: Tuned, breaths: Breaths): Heartbeats {
  const { sleeper } = night;
  const [hr, about, ap, roused] = [night.of(heart), night.of(actParams), night.of(apneaParams), night.of(partialParams)];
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
  const stopped = run.apneas;
  let firstStop = 0;
  const partials = run.partials;
  let firstPartial = 0;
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
      // The arousal that ends a breathing event is part of what the heart does about the event: see below.
      if (arousals.columns.cause[i] === CAUSE.breathing) continue;
      const since = time - arousals.columns.start[i]!;
      // An awakening out of REM may bring more of it: a dream that frightened the sleeper awake.
      const frightened = arousals.columns.awakening[i] && arousals.columns.from[i] === REM ? hr.outOfRem : 1;
      const size = hr.arousalRise * exp(0.4 * normal(draws, Math.floor(arousals.columns.start[i]!), 5)) * frightened;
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

    // And about breathing that stops: the heart slows through the event, and quickens when air moves again, more so
    // if the event ends with an arousal of its own.
    while (firstStop < stopped.count && stopped.columns.start[firstStop]! + stopped.columns.duration[firstStop]! < time - 60)
      firstStop += 1;
    for (let i = firstStop; i < stopped.count && stopped.columns.start[i]! <= time; i += 1) {
      const [began, length] = [stopped.columns.start[i]!, stopped.columns.duration[i]!];
      const since = time - began - length;
      if (since < 0) {
        rise -= ap.heartSlows * clamp((time - began) / stopped.columns.planned[i]!, 0, 1);
        continue;
      }
      const size = settled * (stopped.columns.aroused[i] === 1 ? ap.heartAfterAroused : ap.heartAfter);
      const x = since / ap.heartAfterSeconds;
      rise += size * (since < ap.heartAfterSeconds ? x * (2 - x) : exp(-(since - ap.heartAfterSeconds) / ap.heartFades));
    }

    // And about an arousal out of deep sleep: the heart races within seconds, for as long as the body is roused, and
    // settles after. In a terror it races more.
    while (firstPartial < partials.count && partials.columns.start[firstPartial]! + partials.columns.duration[firstPartial]! < time - 60)
      firstPartial += 1;
    for (let i = firstPartial; i < partials.count && partials.columns.start[i]! <= time; i += 1) {
      const [since, length] = [time - partials.columns.start[i]!, partials.columns.duration[i]!];
      const size = roused.heartRise * (partials.columns.kind[i] ? roused.terrorHeart : 1);
      rise += size * (since < 3 ? since / 3 : since < length ? 1 : exp(-(since - length) / 10));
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
