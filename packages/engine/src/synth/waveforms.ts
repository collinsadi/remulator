// The shape of each kind of event in the cortex, as a function of time. The synthesizer adds
// these to the background, and the brain view reads the same functions, so what is drawn inside
// the head is what is in the traces.

import { exp, sin, smoothstep, TAU } from '../core/maths.ts';
import { slowWave as sw } from '../params/events.ts';

const HALF_TURN = TAU / 2;

/**
 * A slow wave of peak-to-peak size 1, at a time since its start: a negative half (the down state)
 * and then a positive one. `duration` is the whole wave. Zero outside it.
 */
export function slowWaveAt(sinceStart: number, duration: number, isolated: boolean): number {
  if (sinceStart <= 0 || sinceStart >= duration) return 0;
  const x = sinceStart / duration;
  const negative = sw.negativeShare;
  // A K-complex, standing alone, has a deeper and sharper trough than a wave in a train.
  const down = isolated ? 0.66 : 0.6;
  if (x < negative) {
    const s = sin((HALF_TURN * x) / negative);
    return -down * (isolated ? s * Math.sqrt(s) : s);
  }
  return (1 - down) * sin((HALF_TURN * (x - negative)) / (1 - negative));
}

/**
 * How full a spindle is at a time since its start, 0 to 1. It waxes over its first quarter, holds
 * for two fifths of its length, and wanes over the rest, a little more slowly than it came: so it
 * is at half its height or more for seven tenths of its length, which is the length a scorer or a
 * detector would give it.
 */
export function spindleEnvelope(sinceStart: number, duration: number): number {
  if (sinceStart <= 0 || sinceStart >= duration) return 0;
  const x = sinceStart / duration;
  if (x < 0.25) return smoothstep(0, 0.25, x);
  if (x > 0.65) return 1 - smoothstep(0.65, 1, x);
  return 1;
}

/** A spindle of height 1 at a time since its start. `phase` is in turns. */
export function spindleAt(sinceStart: number, duration: number, hz: number, slowing: number, phase: number): number {
  const envelope = spindleEnvelope(sinceStart, duration);
  if (envelope === 0) return 0;
  return envelope * sin(TAU * (hz * sinceStart + 0.5 * slowing * sinceStart * sinceStart + phase));
}

/** A vertex sharp wave before it is scaled: a sharp negative peak, then a smaller and slower positive one. */
function vertexShape(x: number): number {
  const down = (x - 0.38) / 0.13;
  const up = (x - 0.74) / 0.16;
  // Tapered at both ends so it starts and stops at zero.
  return sin(HALF_TURN * x) * (-exp(-down * down) + 0.38 * exp(-up * up));
}

// The distance from the trough of that shape to its peak, so that a wave of size 1 measures 1.
const VERTEX_SPAN = (() => {
  let low = 0;
  let high = 0;
  for (let i = 0; i <= 2000; i += 1) {
    const value = vertexShape(i / 2000);
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return high - low;
})();

/** A vertex sharp wave of peak-to-peak size 1, at a time since its start. */
export function vertexWaveAt(sinceStart: number, duration: number): number {
  if (sinceStart <= 0 || sinceStart >= duration) return 0;
  return vertexShape(sinceStart / duration) / VERTEX_SPAN;
}

/** A train of sawtooth waves of peak-to-peak size 1: each wave climbs slowly and falls fast. */
export function sawtoothAt(sinceStart: number, duration: number, hz: number): number {
  if (sinceStart <= 0 || sinceStart >= duration) return 0;
  const turn = hz * sinceStart;
  const x = turn - Math.floor(turn);
  const tooth = x < 0.75 ? x / 0.75 - 0.5 : 0.5 - (x - 0.75) / 0.25;
  // The train swells in and dies away.
  const envelope = sin((HALF_TURN * sinceStart) / duration);
  return tooth * Math.sqrt(envelope);
}
