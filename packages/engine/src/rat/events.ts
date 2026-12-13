// What happens in a rat's day besides its states: the spindles of its NREM sleep, the twitches of
// its neck in REM, its heartbeats and its breaths. Each is drawn once for the whole day, from the
// day's seed, so that any stretch of the day's signals can be made on its own.

import { clamp, exp } from '../core/maths.ts';
import { exponential, normal, stream, STREAM, uniform, uniformOpen } from '../core/rng.ts';
import { breath as bp, heart as hp, neck as np, spindles as sp } from '../params/rat.ts';
import { NREM, REM } from '../score/drivers.ts';
import { addEvent, createTable, type EventTable } from '../score/table.ts';
import type { RatDay } from './day.ts';

export interface RatEvents {
  /** Spindles: when each starts and how long it is (s), its frequency (Hz), its height under the frontal screw (µV) and its phase (turns). */
  spindles: EventTable<'start' | 'duration' | 'hz' | 'size' | 'phase'>;
  /** Twitches of the neck in REM sleep: when each starts and how long it is (s), and its size (µV). */
  twitches: EventTable<'start' | 'duration' | 'size'>;
  /**
   * The heartbeats, counted: `beats[t]` is how many came before second t, and the last entry how
   * many in the whole day. Beat k (from 0) comes where the count passes k, give or take its spread.
   */
  beats: Float64Array;
  /**
   * The breaths, counted as the heartbeats are: `breaths[t]` is how many began before second t.
   * The implant does not record them: they are drawn, on the flank of the rat that is seen.
   */
  breaths: Float64Array;
}

// Which draws of a set are for what: a spindle's set is its number in the day, a twitch's its second.
const S = { wait: 0, at: 1, length: 2, hz: 3, phase: 4, gap: 5 } as const;
const T = { starts: 0, at: 1, length: 2, size: 3 } as const;
/** A spindle of NREM comes no sooner than this after the last one ends. */
const SPINDLE_GAP = 0.2;

/** The spindles, twitches, heartbeats and breaths of a rat's day. */
export function ratEvents(day: RatDay): RatEvents {
  return { spindles: spindlesOf(day), twitches: twitchesOf(day), beats: beatsOf(day), breaths: breathsOf(day) };
}

/**
 * Spindles come at random through NREM sleep, never two at once. A spindle and the gap after it
 * take time in which no other can start, so in the time left free they come a little more often
 * than they do over NREM as a whole: often enough to come at the rate given, over NREM as a whole.
 * In the intermediate stage before REM they come one after another, as a train.
 */
function spindlesOf(day: RatDay): RatEvents['spindles'] {
  const s = stream(day.seed, STREAM.ratEvents, 0);
  const table = createTable(['start', 'duration', 'hz', 'size', 'phase'] as const, 8192);
  const rate = sp.perMinute / 60;
  const taken = sp.seconds * exp(0.5 * sp.secondsSpread * sp.secondsSpread) + SPINDLE_GAP;
  const freeRate = rate / Math.max(0.05, 1 - rate * taken);
  let k = 0; // the next spindle's number
  let free = 0; // when it may start
  let wait = exponential(s, 1 / freeRate, k, S.wait); // the free NREM time before it starts
  const add = (start: number, train: boolean): void => {
    const duration = clamp(sp.seconds * exp(sp.secondsSpread * normal(s, k, S.length)), sp.shortest, sp.longest);
    const hz = clamp(sp.hz + sp.hzSpread * normal(s, k, S.hz), sp.lowestHz, sp.highestHz);
    addEvent(table, { start, duration, hz, size: sp.size * (train ? sp.trainSize : 1), phase: uniform(s, k, S.phase) });
    free = start + duration + (train ? sp.trainGap * (0.5 + uniform(s, k, S.gap)) : SPINDLE_GAP);
    k += 1;
    wait = exponential(s, 1 / freeRate, k, S.wait);
  };
  for (let t = 0; t < day.seconds; t += 1) {
    if (day.hidden[t] !== NREM) continue;
    if (day.intermediate[t] === 1) {
      while (free < t + 1) add(free > t ? free : t + uniform(s, k, S.at), true);
      continue;
    }
    while (free < t + 1) {
      const from = Math.max(t, free);
      if (wait >= t + 1 - from) {
        wait -= t + 1 - from;
        break;
      }
      add(from + wait, false);
    }
  }
  return table;
}

function twitchesOf(day: RatDay): RatEvents['twitches'] {
  const s = stream(day.seed, STREAM.ratEvents, 1);
  const table = createTable(['start', 'duration', 'size'] as const, 4096);
  const chance = np.twitchesPerMinute / 60;
  for (let t = 0; t < day.seconds; t += 1) {
    if (day.hidden[t] !== REM || uniformOpen(s, t, T.starts) >= chance) continue;
    addEvent(table, {
      start: t + uniform(s, t, T.at),
      duration: np.twitchSeconds * (0.6 + 0.8 * uniform(s, t, T.length)),
      size: np.twitchSize * exp(0.4 * normal(s, t, T.size))
    });
  }
  return table;
}

function beatsOf(day: RatDay): Float64Array {
  const beats = new Float64Array(day.seconds + 1);
  const settle = 1 - exp(-1 / hp.settle);
  let rate = rateIn(day.hidden[0]!, day.light[0] === 1);
  for (let t = 0; t < day.seconds; t += 1) {
    rate += (rateIn(day.hidden[t]!, day.light[t] === 1) - rate) * settle;
    beats[t + 1] = beats[t]! + rate / 60;
  }
  return beats;
}

function rateIn(state: number, light: boolean): number {
  return state === NREM ? hp.nrem : state === REM ? hp.rem : light ? hp.wakeLight : hp.wakeDark;
}

/** How long the wandering of the breath's rate takes to change, seconds: a few breaths. */
const WANDERS_OVER = 3;

/**
 * The breaths are counted as the heartbeats are, the rate settling at each state's. It wanders from
 * second to second as well, a little in NREM sleep, more in wake and most in REM.
 */
function breathsOf(day: RatDay): Float64Array {
  const s = stream(day.seed, STREAM.ratEvents, 3);
  const breaths = new Float64Array(day.seconds + 1);
  const settle = 1 - exp(-1 / bp.settle);
  const keep = exp(-1 / WANDERS_OVER);
  const fresh = Math.sqrt(1 - keep * keep);
  let rate = breathRateIn(day.hidden[0]!);
  let wander = 0;
  for (let t = 0; t < day.seconds; t += 1) {
    const state = day.hidden[t]!;
    rate += (breathRateIn(state) - rate) * settle;
    wander = wander * keep + normal(s, t) * fresh;
    const spread = state === NREM ? bp.wanderNrem : state === REM ? bp.wanderRem : bp.wanderWake;
    breaths[t + 1] = breaths[t]! + (rate * clamp(1 + spread * wander, 0.5, 1.5)) / 60;
  }
  return breaths;
}

function breathRateIn(state: number): number {
  return state === NREM ? bp.nrem : state === REM ? bp.rem : bp.wake;
}

/**
 * The times of the heartbeats from one time to another, in seconds, in order: each where the
 * count of beats passes a whole number, moved by its own small spread.
 */
export function beatsBetween(day: RatDay, events: RatEvents, from: number, to: number): number[] {
  const s = stream(day.seed, STREAM.ratEvents, 2);
  const { beats } = events;
  const last = day.seconds;
  const countAt = (t: number): number => {
    const second = Math.min(last - 1, Math.max(0, Math.floor(t)));
    const within = t - second;
    return beats[second]! + (beats[second + 1]! - beats[second]!) * within;
  };
  const out: number[] = [];
  const first = Math.max(0, Math.ceil(countAt(Math.max(0, from - 0.5))));
  const end = Math.floor(countAt(Math.min(last, to + 0.5)));
  let second = Math.max(0, Math.floor(from - 0.5));
  for (let k = first; k <= end; k += 1) {
    while (second < last - 1 && beats[second + 1]! <= k) second += 1;
    const perSecond = beats[second + 1]! - beats[second]!;
    if (perSecond <= 0) continue;
    const at = second + (k - beats[second]!) / perSecond + (hp.spread * normal(s, k)) / perSecond;
    if (at >= from && at < to) out.push(at);
  }
  return out;
}
