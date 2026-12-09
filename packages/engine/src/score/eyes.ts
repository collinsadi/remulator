// Eye movements: the bursts of rapid movements in REM, the slow rolling of the eyes as sleep
// comes on, and blinks and glances while the eyes are open. Sizes are in degrees of gaze; the
// lens turns gaze into microvolts at whatever electrodes a device has.

import { clamp, cos, exp, log, sin, smoothstep, TAU } from '../core/maths.ts';
import { normal, stream, STREAM, uniform, uniformOpen } from '../core/rng.ts';
import type { Tuned } from '../model/causes.ts';
import * as events from '../params/events.ts';
import { ASKED, NREM, WAKE, type DriverRun } from './drivers.ts';
import { addEvent, createTable, type EventTable } from './table.ts';
import type { Tracks } from './tracks.ts';

/** The kinds of eye movement, by number. */
export const EYE = { rapid: 0, roll: 1, blink: 2, glance: 3 } as const;

/** `dx` and `dy` are the change of gaze in degrees: to the sleeper's right and upward are positive. */
export type EyeMovements = EventTable<'start' | 'duration' | 'kind' | 'dx' | 'dy'>;
export type SawtoothWaves = EventTable<'start' | 'duration' | 'frequency' | 'amplitude'>;
export type Twitches = EventTable<'start' | 'duration' | 'strength'>;

export interface EyeEvents {
  movements: EyeMovements;
  sawtooth: SawtoothWaves;
  /** Brief twitches of the chin muscle, which come with the bursts of eye movements in REM. */
  twitches: Twitches;
}

// Which draw of the eyes' stream is for what, within one second. Each use has numbers of its own:
// the movements of a burst take ten each from 100 on, so no two uses ever share a draw.
const E = {
  burst: 0,
  alone: 1,
  count: 2,
  offset: 3,
  latency: 4,
  sawtooth: 10,
  twitchCount: 20,
  twitchStart: 21,
  twitchLength: 31,
  twitchSize: 41,
  movement: 100,
  roll: 300,
  open: 400,
  closed: 500,
  nrem: 600
} as const;
// Within a movement's ten.
const M = { size: 0, angle: 1, sideways: 2, sign: 3, gap: 4 } as const;

export function buildEyeEvents(seed: number, run: DriverRun, tracks: Tracks, night: Tuned): EyeEvents {
  // The parameters as the night has them at the second being worked on.
  const [ey, muscle, st] = [night.of(events.eyes), night.of(events.muscle), night.of(events.sawtooth)];
  const draws = stream(seed, STREAM.eyes);
  const pending: { start: number; duration: number; kind: number; dx: number; dy: number }[] = [];
  const sawtooth: SawtoothWaves = createTable(['start', 'duration', 'frequency', 'amplitude'], 256);
  const twitches: Twitches = createTable(['start', 'duration', 'strength'], 256);

  // One rapid eye movement, keyed by the slot of time it falls in.
  const rapid = (start: number, key: number, which: number): void => {
    const own = E.movement + 10 * which;
    const size = clamp(ey.degrees * exp(ey.degreesSpread * normal(draws, key, own + M.size)), 2, 35);
    const sideways = uniform(draws, key, own + M.sideways) < ey.sideways;
    const angle = sideways ? 0.3 * normal(draws, key, own + M.angle) : TAU * uniform(draws, key, own + M.angle);
    const sign = uniform(draws, key, own + M.sign) < 0.5 ? -1 : 1;
    // Larger movements take longer. Those of REM are slower than a waking glance.
    pending.push({ start, duration: 0.025 + 0.0028 * size, kind: EYE.rapid, dx: sign * size * cos(angle), dy: size * sin(angle) });
  };

  // ---------------------------------------------------------------- REM
  const rem = run.remPeriods;
  let periodSeen = -1;
  for (let i = 0; i < rem.count; i += 1) {
    const from = rem.columns.start[i]!;
    const to = from + rem.columns.duration[i]!;
    const index = rem.columns.index[i]!;
    // The eyes are still for a while as a REM period begins.
    let first = from;
    night.at(Math.floor(from));
    if (index !== periodSeen) {
      periodSeen = index;
      first = from + ey.firstAfterSeconds * exp(0.6 * normal(draws, Math.floor(from), E.latency));
    }
    let busyUntil = first;
    for (let t = Math.ceil(first); t < to && t < run.seconds; t += 1) {
      if (t < busyUntil || run.aroused[t]) continue;
      night.at(t);
      const burstChance = (ey.burstsPerMinute * (1 + ey.burstsLater * index)) / 60;
      if (uniform(draws, t, E.burst) < burstChance) {
        // A burst is on its way. Everything about it is settled at this second, and each part
        // of it then looks only at the state of its own moment, so nothing later reaches back.
        let at = t + uniform(draws, t, E.offset);

        // Sawtooth waves often lead into a burst: the train starts now and the eyes follow.
        if (uniform(draws, t, E.sawtooth) < st.beforeBurst) {
          const [slow, fast] = st.hz;
          const [fewest, most] = st.waves;
          const [soonest, longest] = st.leadSeconds;
          const frequency = slow + (fast - slow) * uniform(draws, t, E.sawtooth + 1);
          const length = (fewest + (most - fewest) * uniform(draws, t, E.sawtooth + 2)) / frequency;
          const lead = soonest + (longest - soonest) * uniform(draws, t, E.sawtooth + 3);
          addEvent(sawtooth, {
            start: at,
            duration: length,
            frequency,
            amplitude: st.amplitude * exp(0.3 * normal(draws, t, E.sawtooth + 4))
          });
          at += lead + length * 0.6;
        }

        // Several movements, a fraction of a second apart. The burst stops short if REM ends or
        // an arousal breaks in.
        const count = Math.min(12, 1 + Math.floor(-(ey.perBurst - 1) * log(uniformOpen(draws, t, E.count))));
        const burstStart = at;
        let broken = false;
        for (let k = 0; k < count; k += 1) {
          const second = Math.floor(at);
          if (at >= to || second >= run.seconds || run.aroused[second]) broken = true;
          if (!broken) rapid(at, t, k);
          at += ey.withinBurstSeconds * exp(0.5 * normal(draws, t, E.movement + 10 * k + M.gap));
        }
        busyUntil = at + 1.5;

        // And the chin twitches with it.
        const twitchCount = Math.floor((muscle.twitchesPerMinute / 60) * (at - burstStart + 2) * 6 * uniform(draws, t, E.twitchCount));
        const [briefest, longestTwitch] = muscle.twitchSeconds;
        for (let k = 0; k < twitchCount && k < 6; k += 1) {
          const start = burstStart + (at - burstStart + 1) * uniform(draws, t, E.twitchStart + k);
          if (start >= to) continue;
          addEvent(twitches, {
            start,
            duration: briefest + (longestTwitch - briefest) * uniform(draws, t, E.twitchLength + k),
            strength: muscle.twitchMicrovolts * exp(0.5 * normal(draws, t, E.twitchSize + k))
          });
        }
      } else if (uniform(draws, t, E.alone) < ey.alonePerMinute / 60) {
        rapid(t + uniform(draws, t, E.offset), t, 0);
        busyUntil = t + 1.5;
      }
    }
  }

  // ---------------------------------------------------------------- light NREM, where the eyes should be still
  // Some medicines set the eyes moving in NREM sleep: single quick movements, now and then, while the chin holds the
  // tone of NREM sleep. With the chin as slack as in REM they would be REM's own, and a scorer would read them so.
  for (let t = 0; t < run.seconds; t += 1) {
    if (run.hidden[t] !== NREM || run.aroused[t] || run.depth[t]! >= 0.6) continue;
    night.at(t);
    if (ey.nremPerMinute <= 0 || tracks.tone[t]! < 2 * muscle.rem) continue;
    if (uniform(draws, t, E.nrem) >= ey.nremPerMinute / 60) continue;
    rapid(t + uniform(draws, t, E.nrem + 1), t, 19);
  }

  // ---------------------------------------------------------------- slow rolling at sleep onset
  let direction = 1;
  let next = 0;
  while (next < run.seconds) {
    const t = Math.floor(next);
    night.at(t);
    // How strongly the eyes roll: as a waking person nears sleep, and through the lightest sleep.
    let pull = 0;
    if (run.hidden[t] === WAKE && !tracks.eyesOpen[t]) pull = smoothstep(ey.rollFromDrowsy, 0.9, run.drowsy[t]!);
    else if (run.hidden[t] === NREM && !run.aroused[t]) pull = 1 - smoothstep(ey.rollUntilDepth * 0.5, ey.rollUntilDepth, run.depth[t]!);
    if (pull <= 0 || uniform(draws, t, E.roll) >= (ey.rollPerMinute / 60) * pull * 2.2) {
      next = t + 1;
      continue;
    }
    const duration = clamp(ey.rollSeconds * exp(0.35 * normal(draws, t, E.roll + 1)), 1, 6);
    const size = ey.rollDegrees * exp(0.4 * normal(draws, t, E.roll + 2)) * (0.5 + 0.5 * pull);
    if (uniform(draws, t, E.roll + 3) < 0.85) direction = -direction;
    const start = t + uniform(draws, t, E.roll + 4);
    pending.push({ start, duration, kind: EYE.roll, dx: direction * size, dy: 0.15 * size * normal(draws, t, E.roll + 5) });
    next = start + duration;
  }

  // ---------------------------------------------------------------- eyes open: blinks and glances
  for (let t = 0; t < run.seconds; t += 1) {
    if (!tracks.eyesOpen[t]) continue;
    night.at(t);
    const [briefest, longestBlink] = ey.blinkSeconds;
    if (uniform(draws, t, E.open) < ey.blinksPerMinute / 60) {
      pending.push({
        start: t + uniform(draws, t, E.open + 1),
        duration: briefest + (longestBlink - briefest) * uniform(draws, t, E.open + 2),
        kind: EYE.blink,
        dx: 0,
        dy: 0
      });
    }
    if (uniform(draws, t, E.open + 3) < 0.6) {
      const size = clamp(7 * exp(0.6 * normal(draws, t, E.open + 4)), 1, 30);
      const angle = TAU * uniform(draws, t, E.open + 5);
      pending.push({
        start: t + uniform(draws, t, E.open + 6),
        duration: 0.02 + 0.0022 * size,
        kind: EYE.glance,
        dx: size * cos(angle),
        dy: 0.6 * size * sin(angle)
      });
    }
  }

  // ---------------------------------------------------------------- awake, with the eyes closed
  // Behind closed lids the eyes of someone awake still move: small, quick, mostly sideways. They
  // settle as drowsiness comes on, and the slow rolling takes over.
  for (let t = 0; t < run.seconds; t += 1) {
    if (run.hidden[t] !== WAKE || tracks.eyesOpen[t]) continue;
    night.at(t);
    const alert = 1 - smoothstep(ey.rollFromDrowsy - 0.25, ey.rollFromDrowsy + 0.2, run.drowsy[t]!);
    if (alert <= 0 || uniform(draws, t, E.closed) >= (ey.closedPerMinute / 60) * alert) continue;
    const size = clamp(ey.closedDegrees * exp(0.6 * normal(draws, t, E.closed + 1)), 1, 25);
    const sideways = uniform(draws, t, E.closed + 2) < 0.8;
    const angle = sideways ? 0.35 * normal(draws, t, E.closed + 3) : TAU * uniform(draws, t, E.closed + 3);
    const sign = uniform(draws, t, E.closed + 4) < 0.5 ? -1 : 1;
    pending.push({
      start: t + uniform(draws, t, E.closed + 5),
      duration: 0.02 + 0.0022 * size,
      kind: EYE.glance,
      dx: sign * size * cos(angle),
      dy: size * sin(angle)
    });
  }

  // ---------------------------------------------------------------- what an awake sleeper was asked to do
  // A look to one side and back, or a blink, a moment after the request.
  for (let i = 0; i < run.asked.count; i += 1) {
    const at = run.asked.columns.start[i]!;
    const kind = run.asked.columns.kind[i]!;
    const second = Math.floor(at);
    if (run.hidden[second] !== WAKE) continue;
    night.at(second);
    const begins = at + ey.askedDelay;
    if (kind === ASKED.blink) {
      pending.push({ start: begins, duration: 0.25, kind: EYE.blink, dx: 0, dy: 0 });
    } else if (kind === ASKED.lookLeft || kind === ASKED.lookRight) {
      const side = kind === ASKED.lookRight ? 1 : -1;
      const size = ey.askedDegrees;
      const held = ey.askedHoldSeconds;
      pending.push({ start: begins, duration: 0.02 + 0.0022 * size, kind: EYE.glance, dx: side * size, dy: 0 });
      // The look back: by then the eyes have drifted a part of the way home (a glance drifts back in 3 seconds).
      pending.push({ start: begins + held, duration: 0.02 + 0.0022 * size, kind: EYE.glance, dx: -side * size * exp(-held / 3), dy: 0 });
    }
  }

  // The kinds were made apart; the table holds them in order of time.
  pending.sort((a, b) => a.start - b.start || a.kind - b.kind);
  const movements: EyeMovements = createTable(['start', 'duration', 'kind', 'dx', 'dy'], Math.max(256, pending.length));
  for (const movement of pending) if (movement.start < run.seconds) addEvent(movements, movement);

  return { movements, sawtooth: sorted(sawtooth), twitches: sorted(twitches) };
}

/** The same events in order of their start. */
function sorted<K extends string>(table: EventTable<K>): EventTable<K> {
  const start = (table.columns as Record<string, Float64Array>).start!;
  const order = Array.from({ length: table.count }, (_, i) => i).sort((a, b) => start[a]! - start[b]! || a - b);
  const out = createTable(table.names, Math.max(256, table.count));
  for (const i of order) {
    const event = {} as Record<K, number>;
    for (const name of table.names) event[name] = table.columns[name][i]!;
    addEvent(out, event);
  }
  return out;
}
