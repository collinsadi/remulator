// The events of the sleeping cortex: slow waves and K-complexes, spindles, vertex sharp waves.
//
// Each kind is drawn from the slow drivers. A place on a grid of short slots fires when its own
// random number falls under the chance the drivers give it, so an event depends only on the night
// up to its own moment, and the same night always gives the same events.

import { clamp, exp, log, smoothstep } from '../core/maths.ts';
import { loop } from '../params/dreams.ts';
import { wander } from '../core/noise.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import type { Tuned } from '../model/causes.ts';
import { slowWave, spindle, vertex } from '../params/events.ts';
import { curve } from './curve.ts';
import { arousalStarts, type DriverRun, NREM } from './drivers.ts';
import { addEvent, createTable, type EventTable } from './table.ts';

/** `lean` is how far a wave leans to one side of the head: positive toward the sleeper's right. */
export type SlowWaves = EventTable<'start' | 'duration' | 'amplitude' | 'isolated' | 'evoked' | 'travel' | 'depth' | 'lean'>;
export type Spindles = EventTable<'start' | 'duration' | 'frequency' | 'slowing' | 'amplitude' | 'fast' | 'phase'>;
export type VertexWaves = EventTable<'start' | 'duration' | 'amplitude'>;

const SLOT = 0.1; // seconds
/** A slow wave stands alone when this many seconds have passed since the last one ended. */
const ALONE_AFTER = 2;
/** A wave that stands alone is a K-complex while sleep is lighter than this. */
const K_COMPLEX_DEPTH = 0.62;

/** When a slow wave's trough falls: the middle of its negative half. */
export const troughOf = (start: number, duration: number) => start + (slowWave.negativeShare * duration) / 2;

/**
 * Slow waves. In deep sleep they come in trains; in light sleep one stands alone, larger and
 * sharper, and is a K-complex. `evoked` lists the moments at which something (a sound) calls one up.
 */
export function buildSlowWaves(
  seed: number,
  run: DriverRun,
  night: Tuned,
  evoked: readonly number[] = [],
  aimed: { at: 'up' | 'down'; clicks: number[] } | null = null
): SlowWaves {
  // The parameters, and the sleeper's own numbers, as the night has them at the second being worked on.
  const { sleeper } = night;
  const sw = night.of(slowWave);
  const draws = stream(seed, STREAM.slowWaves);
  const table: SlowWaves = createTable(['start', 'duration', 'amplitude', 'isolated', 'evoked', 'travel', 'depth', 'lean'], 4096);
  const lastSlot = Math.floor(run.seconds / SLOT);
  const arousalFrom = arousalStarts(run);
  let nextEvoked = 0;

  const make = (start: number, slot: number, depth: number, called: boolean, gain = 1): number => {
    const duration = clamp(sw.seconds * exp(sw.secondsSpread * normal(draws, slot, 2)), sw.shortest, sw.longest);
    // Deeper sleep makes larger waves, and most of the growth comes as light sleep turns to deep.
    const scatter = exp(sw.amplitudeSpread * normal(draws, slot, 3));
    const size = sleeper.slowWaveAmplitude * (0.5 + 0.5 * smoothstep(0.56, 0.68, depth)) * scatter;
    const frontal = uniform(draws, slot, 4) < sw.frontalStart;
    const travel = (frontal ? 1 : -1) * sw.travelMs * exp(0.4 * normal(draws, slot, 5));
    // A wave that follows no other stands out from the background: in light sleep it is a
    // K-complex, larger and sharper. Only what came before is looked at, so a wave is settled
    // for good the moment it starts.
    const last = table.count - 1;
    const sinceLast = last < 0 ? Infinity : start - (table.columns.start[last]! + table.columns.duration[last]!);
    const alone = sinceLast > ALONE_AFTER && depth < K_COMPLEX_DEPTH;
    // K-complexes come about once a minute, however many slow waves there are: where waves are
    // more frequent than that, only some of those that stand alone are K-complexes.
    const perMinute = curve(sw.rateByDepth, depth) * sleeper.slowWaveRate;
    const complex = alone && (called || uniform(draws, slot, 7) * perMinute < sw.kComplexPerMinute);
    addEvent(table, {
      start,
      duration,
      // A K-complex is a large wave however light the sleep it stands in.
      amplitude: complex ? sleeper.slowWaveAmplitude * sw.lightSleepBoost * scatter : size * gain,
      isolated: complex ? 1 : 0,
      evoked: called ? 1 : 0,
      travel,
      depth,
      // Each wave starts somewhere, and is larger on that side of the head.
      lean: clamp(sw.lean * normal(draws, slot, 6), -0.6, 0.6)
    });
    return start + duration;
  };

  let slot = 0;
  let chanceSecond = -1;
  let chance = 0;
  // A slow oscillation called up by a click in phase with the one before it: when it is to begin, and how deep the sleep was.
  let calledAt = -1;
  let calledDepth = 0;
  while (slot < lastSlot) {
    const time = slot * SLOT;
    const second = Math.floor(time);
    night.at(second);

    // The slow oscillation a click on an up state calls up, whatever the chance of one by itself.
    if (calledAt >= 0 && calledAt < time + SLOT) {
      const at = Math.max(time, calledAt);
      calledAt = -1;
      if (run.hidden[second] === NREM && !run.aroused[second] && at < arousalFrom[second]!) {
        slot = Math.ceil(make(at, slot, calledDepth, false, loop.gain) / SLOT);
        continue;
      }
    }

    // A wave that was called up comes whatever the chance of one by itself.
    if (nextEvoked < evoked.length && evoked[nextEvoked]! < time + SLOT) {
      const at = Math.max(time, evoked[nextEvoked]!);
      nextEvoked += 1;
      if (run.hidden[second] === NREM) {
        slot = Math.ceil(make(at, slot, Math.max(0.35, run.depth[second]!), true) / SLOT);
        continue;
      }
    }

    if (run.hidden[second] !== NREM || run.aroused[second]) {
      slot += 1;
      continue;
    }
    const depth = run.depth[second]!;
    // The chance of a wave in a slot holds for the whole second, so it is worked out once for it.
    if (second !== chanceSecond) {
      chanceSecond = second;
      const perMinute = curve(sw.rateByDepth, depth) * sleeper.slowWaveRate;
      // The rate fixes the mean gap from the end of one wave to the start of the next.
      chance = perMinute <= 0 ? 0 : Math.min(0.9, SLOT / Math.max(0.08, 60 / perMinute - sw.seconds));
    }
    if (chance <= 0) {
      slot += 1;
      continue;
    }
    const at = time + SLOT * uniform(draws, slot, 1);
    // No wave begins once an arousal has: one that starts earlier in the same second still does.
    if (uniform(draws, slot, 0) < chance && at < arousalFrom[second]!) {
      const ends = make(at, slot, depth, false);
      slot = Math.ceil(ends / SLOT);
      // Closed loop: a click aimed at this one, if the sleep is deep enough. On its up state it calls up the next.
      const made = table.count - 1;
      if (aimed && depth >= loop.depth && table.columns.isolated[made] === 0) {
        const duration = table.columns.duration[made]!;
        aimed.clicks.push(aimed.at === 'up' ? at + 0.75 * duration : at + 0.25 * duration);
        if (aimed.at === 'up') {
          calledAt = ends + loop.follows;
          calledDepth = depth;
        }
      }
    } else {
      slot += 1;
    }
  }

  return table;
}

/** Sleep spindles: clustered, with a quiet gap after each, and gathered on the rising side of slow waves. */
export function buildSpindles(seed: number, run: DriverRun, night: Tuned, slowWaves: SlowWaves): Spindles {
  const { sleeper } = night;
  const [sw, sp] = [night.of(slowWave), night.of(spindle)];
  const arousalFrom = arousalStarts(run);
  const draws = stream(seed, STREAM.spindles);
  const clusters = stream(seed, STREAM.spindleClusters);
  const table: Spindles = createTable(['start', 'duration', 'frequency', 'slowing', 'amplitude', 'fast', 'phase'], 2048);
  const lastSlot = Math.floor(run.seconds / SLOT);
  const waves = slowWaves.columns;
  // What is worked out from the parameters once, and again whenever one of them has moved.
  let [windowFrom, windowTo, clusterMean, kComplexRate] = [0, 0, 0, 0];
  const derive = (): void => {
    [windowFrom, windowTo] = sp.upStateWindow;
    clusterMean = exp((sp.clusterDepth * sp.clusterDepth) / 2);
    // The rate, a second, that makes a spindle as likely over the window as a K-complex is to carry one.
    kComplexRate = -log(1 - sw.spindleAfter) / (windowTo - windowFrom);
  };
  night.at(0);
  derive();

  let wave = 0; // the slow wave at or after which the current moment falls
  let quietUntil = -1e9;
  let second = -1;
  let base = 0; // spindles a second at this second, before the quiet gap and the slow waves have their say

  let slot = 0;
  while (slot < lastSlot) {
    const time = slot * SLOT;
    const now = Math.floor(time);
    if (now !== second) {
      second = now;
      if (night.at(now)) derive();
      base = 0;
      if (run.hidden[now] === NREM && !run.aroused[now]) {
        const perMinute = curve(sp.rateByDepth, run.depth[now]!) * sleeper.spindleRate;
        base = (perMinute / 60) * (exp(sp.clusterDepth * wander(clusters, now, sp.clusterSeconds)) / clusterMean);
      }
    }
    if (base <= 0 || time < quietUntil) {
      slot += 1;
      continue;
    }

    // The quiet gap after a spindle: the chance of another comes back slowly.
    // Long after the last spindle the gap has nothing left to say, and the exponential need not be taken.
    const since = time - quietUntil;
    let chance = base * 1.25 * (since > 12 * sp.quietSeconds ? 1 : 1 - exp(-since / sp.quietSeconds));

    // On the rising side of a slow wave a spindle is far likelier; in the rest of the wave, rarer.
    while (wave < slowWaves.count && waves.start[wave]! + waves.duration[wave]! + 1 < time) wave += 1;
    let onUpState = false;
    let afterKComplex = false;
    for (let i = wave; i < slowWaves.count && waves.start[i]! <= time; i += 1) {
      const sinceTrough = time - troughOf(waves.start[i]!, waves.duration[i]!);
      if (sinceTrough >= windowFrom && sinceTrough <= windowTo) {
        onUpState = true;
        if (waves.isolated[i]) afterKComplex = true;
      } else if (time < waves.start[i]! + waves.duration[i]!) chance *= sp.offStateFactor;
    }
    if (onUpState) chance *= sp.upStateBoost;
    // A K-complex usually carries a spindle on its rise, however sparse spindles are just then.
    if (afterKComplex && chance < kComplexRate) chance = kComplexRate;

    if (uniform(draws, slot, 0) >= chance * SLOT) {
      slot += 1;
      continue;
    }

    const depth = run.depth[now]!;
    const fastShare = sp.fastShare + (sp.fastShareDeep - sp.fastShare) * smoothstep(0.6, 0.85, depth);
    // A spindle riding a slow wave's up state is a fast one.
    const fast = onUpState || uniform(draws, slot, 1) < fastShare;
    const duration = clamp(sp.seconds * exp(sp.secondsSpread * normal(draws, slot, 2)), sp.shortest, sp.longest);
    const start = time + SLOT * uniform(draws, slot, 3);
    // No spindle begins once an arousal has.
    if (start >= arousalFrom[now]!) {
      slot += 1;
      continue;
    }
    addEvent(table, {
      start,
      duration,
      frequency: (fast ? sleeper.fastSpindleHz : sleeper.slowSpindleHz) + sp.hzWithinNight * normal(draws, slot, 4),
      slowing: sp.slowing * (0.5 + uniform(draws, slot, 5)),
      amplitude: sleeper.spindleAmplitude * exp(sp.amplitudeSpread * normal(draws, slot, 6)),
      fast: fast ? 1 : 0,
      phase: uniform(draws, slot, 7)
    });
    quietUntil = start + duration + 0.4;
    slot = Math.ceil(quietUntil / SLOT);
  }
  return table;
}

/** Vertex sharp waves, in the lightest sleep. */
export function buildVertexWaves(seed: number, run: DriverRun, night: Tuned): VertexWaves {
  const vx = night.of(vertex);
  const arousalFrom = arousalStarts(run);
  const draws = stream(seed, STREAM.sharpWaves);
  const table: VertexWaves = createTable(['start', 'duration', 'amplitude'], 256);
  const step = 0.5;
  for (let slot = 0; slot * step < run.seconds; slot += 1) {
    const time = slot * step;
    const second = Math.floor(time);
    night.at(second);
    const [shallow, deep] = vx.depth;
    const [shortest, longest] = vx.seconds;
    if (run.hidden[second] !== NREM || run.aroused[second]) continue;
    const depth = run.depth[second]!;
    // Most where sleep is light but begun; none once it has deepened.
    const share = smoothstep(shallow, shallow + 0.05, depth) * (1 - smoothstep(deep - 0.08, deep, depth));
    if (share <= 0 || uniform(draws, slot, 0) >= (vx.perMinute / 60) * step * share) continue;
    const start = time + step * uniform(draws, slot, 1);
    if (start >= arousalFrom[second]!) continue;
    addEvent(table, {
      start,
      duration: shortest + (longest - shortest) * uniform(draws, slot, 2),
      amplitude: vx.amplitude * exp(vx.amplitudeSpread * normal(draws, slot, 3))
    });
  }
  return table;
}
