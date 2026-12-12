// A laboratory rat's day, as the states it is in: wake, NREM and REM, second by second, from
// lights-on. A rat is nocturnal and sleeps in hundreds of short bouts, most of them in the light.
//
// The day is made of two kinds of stretch. In a long wake (over five minutes) the rat is up and
// about. Between two long wakes it cycles: a bout of NREM, which ends in REM or in a brief wake; a
// bout of REM, which ends in a brief wake; a brief wake, which leads back into NREM. How long each
// kind of bout lasts, and how long a stretch of cycling goes on, depends on whether the lights are
// on. REM is a chance that builds through NREM and that sleep pressure holds off, so it comes late
// in the light. Sleep pressure rises in wake and falls in NREM, and sets how deep NREM is: its slow
// waves are largest at lights-on, after the dark's long wakes, and smallest at its end.
//
// The bouts are drawn one after another from a day before lights-on, so that the day begins as a
// rat's day does, in the middle of things.

import { cos, exp, log, pow, smoothstep, TAU } from '../core/maths.ts';
import { exponential, stream, STREAM, uniformOpen, type Stream } from '../core/rng.ts';
import { day as dayParams } from '../params/rat.ts';
import { NREM, REM, WAKE } from '../score/drivers.ts';
import { addEvent, createTable, type EventTable } from '../score/table.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;

export interface RatDay {
  /** The seed the day was made from: what the rat's signals are made from too. */
  seed: number;
  /** Length of the day in whole seconds. Every array below holds one value for each. */
  seconds: number;
  /** WAKE, NREM or REM, as the person's hidden states are numbered. */
  hidden: Uint8Array;
  /** 1 through a long wake: one of over five minutes. */
  longWake: Uint8Array;
  /** 1 in the seconds before REM in which the cortex shows spindles at the front and theta at the back. */
  intermediate: Uint8Array;
  /** 1 while the lights are on. */
  light: Uint8Array;
  /** Sleep pressure, 0 to 1. */
  pressure: Float32Array;
  /** Depth of NREM sleep, 0 to 1: how large its slow waves are. Zero in wake and REM. */
  depth: Float32Array;
  /** Each bout: `state` one of WAKE, NREM and REM; `long` 1 for a long wake. */
  bouts: EventTable<'start' | 'duration' | 'state' | 'long'>;
}

export interface RatDayOptions {
  /** Hours from lights-on. A day unless said. */
  hours?: number;
}

// Which draw of a bout's set is for what.
const B = { length: 0, next: 1, stretch: 2, lead: 3 } as const;

/** A rat's day from lights-on. The same seed gives the same day. */
export function ratDay(seed: number, options: RatDayOptions = {}): RatDay {
  const seconds = Math.round((options.hours ?? 24) * HOUR);
  const s = stream(seed, STREAM.ratDay);
  const params = dayParams;
  const lightSeconds = params.lightHours * HOUR;
  // A wake that lasts longer than this is a long wake.
  const LONG = params.longWake;
  const lit = (t: number): boolean => ((t % DAY) + DAY) % DAY < lightSeconds;

  // The bouts, drawn from a day before lights-on.
  const from = -DAY;
  const bouts = createTable(['start', 'duration', 'state', 'long'] as const, 4096);
  const intermediates: [number, number][] = [];
  let t = from;
  let n = 0;
  let state: number = WAKE;
  let long = true;
  let pressure = 0.5;
  let sinceRem = 0;
  let cyclingEnds = from;
  while (t < seconds) {
    const light = lit(t);
    let duration: number;
    if (state === WAKE && long) {
      duration = LONG + exponential(s, (light ? params.longWakeLight : params.longWakeDark) - LONG, n, B.length);
    } else if (state === WAKE) {
      // A brief wake is under five minutes by definition: a longer draw is made again.
      duration = exponential(s, params.briefWake, n, B.length);
      for (let again = 1; duration >= LONG && again < 8; again += 1) duration = exponential(s, params.briefWake, n, B.length + 4 * again);
      duration = Math.min(duration, LONG - 1);
    } else if (state === NREM) {
      // Under more pressure a bout of NREM lasts longer.
      const mean = (light ? params.nremLight : params.nremDark) * (1 + params.nremPressure * (pressure - params.pressureUsual));
      duration = weibull(s, mean, light ? params.nremShapeLight : params.nremShapeDark, n, B.length);
    } else {
      duration = weibull(s, light ? params.remLight : params.remDark, params.remShape, n, B.length);
    }
    duration = Math.max(1, Math.round(duration));
    addEvent(bouts, { start: t, duration, state, long: state === WAKE && long ? 1 : 0 });

    // Pressure over the bout, worked out in one step for each kind.
    if (state === WAKE) pressure = 1 - (1 - pressure) * exp(-duration / (params.pressureRise * HOUR));
    else if (state === NREM) pressure *= exp(-duration / (params.pressureFall * HOUR));
    if (state === NREM) sinceRem += duration;

    const end = t + duration;
    const endLight = lit(end);
    // What comes next.
    if (state === WAKE && long) {
      state = NREM;
      long = false;
      // In the light, under more sleep pressure, the rat cycles for longer before it is up and about
      // again; in the dark the clock keeps it up whatever the pressure.
      const stretch = endLight
        ? params.cyclingLight * Math.max(0.2, 1 + params.cyclingPressure * (pressure - params.pressureUsual))
        : params.cyclingDark;
      cyclingEnds = end + exponential(s, stretch, n, B.stretch);
    } else if (state === WAKE) {
      state = NREM;
    } else if (state === NREM) {
      // REM is held off for a while after the last REM, then grows likely, and pressure holds it off.
      // The body clock makes REM likelier late in the light.
      const built = sinceRem / params.remBuild;
      const clock = 1 + params.remClockSwing * cos((TAU * (end / HOUR - params.remClockPeak)) / 24);
      const chance =
        (endLight ? params.remChanceLight : params.remChanceDark) * (1 - exp(-built * built)) * (1 - params.remHold * pressure) * clock;
      if (uniformOpen(s, n, B.next) < chance) {
        state = REM;
        // The seconds before REM in which spindles and theta overlap: longer early in the light.
        const hoursLit = (((end % DAY) + DAY) % DAY) / HOUR;
        const { intermediateEarly: early, intermediateLate: late } = params;
        const lead = Math.round(endLight ? early - (early - late) * Math.min(1, hoursLit / params.lightHours) : late);
        intermediates.push([end - Math.min(lead, duration), end]);
      } else {
        state = WAKE;
        // Once the stretch of cycling is over, the next wake is a long one.
        long = end >= cyclingEnds;
      }
    } else {
      state = WAKE;
      long = end >= cyclingEnds;
      sinceRem = 0;
    }
    t = end;
    n += 1;
  }

  // Second by second, from lights-on.
  const hidden = new Uint8Array(seconds);
  const longWake = new Uint8Array(seconds);
  const intermediate = new Uint8Array(seconds);
  const light = new Uint8Array(seconds);
  const pressureBy = new Float32Array(seconds);
  const depth = new Float32Array(seconds);
  let p = 0.5;
  for (let i = 0; i < bouts.count; i += 1) {
    const start = bouts.columns.start[i]!;
    const length = bouts.columns.duration[i]!;
    const kind = bouts.columns.state[i]!;
    const isLong = bouts.columns.long[i]!;
    for (let k = 0; k < length; k += 1) {
      const at = start + k;
      if (kind === WAKE) p = 1 - (1 - p) * exp(-1 / (params.pressureRise * HOUR));
      else if (kind === NREM) p *= exp(-1 / (params.pressureFall * HOUR));
      if (at < 0 || at >= seconds) continue;
      hidden[at] = kind;
      longWake[at] = isLong;
      light[at] = lit(at) ? 1 : 0;
      pressureBy[at] = p;
      if (kind === NREM) depth[at] = p * smoothstep(0, params.depthBuild, k + 1);
    }
  }
  for (const [start, end] of intermediates) for (let at = Math.max(0, start); at < Math.min(seconds, end); at += 1) intermediate[at] = 1;

  // The bouts of the day itself, cut at lights-on and at its end.
  const kept = createTable(['start', 'duration', 'state', 'long'] as const, Math.max(256, bouts.count));
  for (let i = 0; i < bouts.count; i += 1) {
    const start = Math.max(0, bouts.columns.start[i]!);
    const end = Math.min(seconds, bouts.columns.start[i]! + bouts.columns.duration[i]!);
    if (end <= start) continue;
    addEvent(kept, { start, duration: end - start, state: bouts.columns.state[i]!, long: bouts.columns.long[i]! });
  }
  return { seed, seconds, hidden, longWake, intermediate, light, pressure: pressureBy, depth, bouts: kept };
}

/** A draw from a Weibull distribution with this mean and shape. */
function weibull(s: Stream, mean: number, shape: number, index: number, sub: number): number {
  const scale = mean / gamma(1 + 1 / shape);
  return scale * pow(-log(uniformOpen(s, index, sub)), 1 / shape);
}

// Lanczos's approximation to the gamma function, for arguments of a half and over.
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
];
function gamma(x: number): number {
  const z = x - 1;
  let a = LANCZOS[0]!;
  for (let i = 1; i < LANCZOS.length; i += 1) a += LANCZOS[i]! / (z + i);
  const t = z + 7.5;
  return Math.sqrt(2 * Math.PI) * pow(t, z + 0.5) * exp(-t) * a;
}
