import { describe, expect, it } from 'vitest';
import { fft, fftPlan } from '../src/core/fft.ts';
import { spindles as spindleParams, theta as thetaParams } from '../src/params/rat.ts';
import { beatsBetween, createRatSignals, ratDay, RAT_BLOCK, RAT_FS, type RatSignals } from '../src/rat/index.ts';
import { NREM, REM, WAKE } from '../src/score/drivers.ts';

const HOUR = 3600;
const day = ratDay(7);
const signals = createRatSignals(day);
// Four hours across the turn of the light, from the end of the light into the dark: every state is in them.
const FIRST = (10 * HOUR) / 4;
const LAST = (14 * HOUR) / 4;

type Kind = 'active' | 'quiet' | 'nrem' | 'rem';

/** The kind of an epoch that is one kind throughout, or null. */
function kindOf(block: number): Kind | null {
  const s = block * 4;
  const kinds = new Set<Kind | null>();
  for (let t = s; t < s + 4; t += 1) {
    const state = day.hidden[t];
    if (day.intermediate[t] === 1) kinds.add(null);
    else if (state === WAKE) kinds.add(day.longWake[t] === 1 ? 'active' : 'quiet');
    else if (state === NREM) kinds.add('nrem');
    else if (state === REM) kinds.add('rem');
  }
  return kinds.size === 1 ? [...kinds][0]! : null;
}

const plan = fftPlan(RAT_BLOCK);
const HZ = RAT_FS / RAT_BLOCK;
/** The power of a block in each band of frequency, by a periodogram under a Hann window. */
function spectrum(x: Float32Array, into: Float64Array): void {
  const re = new Float64Array(RAT_BLOCK);
  const im = new Float64Array(RAT_BLOCK);
  let mean = 0;
  for (const v of x) mean += v / RAT_BLOCK;
  for (let n = 0; n < RAT_BLOCK; n += 1) re[n] = (x[n]! - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (RAT_BLOCK - 1)));
  fft(plan, re, im);
  for (let k = 0; k < RAT_BLOCK / 2; k += 1) into[k] += re[k]! * re[k]! + im[k]! * im[k]!;
}
const band = (s: Float64Array, low: number, high: number): number => {
  let sum = 0;
  for (let k = Math.ceil(low / HZ); k < high / HZ; k += 1) sum += s[k]!;
  return sum;
};
const peak = (s: Float64Array, low: number, high: number): number => {
  let best = Math.ceil(low / HZ);
  for (let k = best; k < high / HZ; k += 1) if (s[k]! > s[best]!) best = k;
  return best * HZ;
};

interface Measured {
  frontal: Float64Array;
  parietal: Float64Array;
  epochs: number;
  neck: number;
  samples: number;
}

const measured = ((): Record<Kind, Measured> => {
  const out = {} as Record<Kind, Measured>;
  for (const kind of ['active', 'quiet', 'nrem', 'rem'] as const)
    out[kind] = { frontal: new Float64Array(RAT_BLOCK / 2), parietal: new Float64Array(RAT_BLOCK / 2), epochs: 0, neck: 0, samples: 0 };
  for (let b = FIRST; b < LAST; b += 1) {
    const kind = kindOf(b);
    if (!kind) continue;
    const block = signals.block(b);
    const m = out[kind];
    spectrum(block.frontal, m.frontal);
    spectrum(block.parietal, m.parietal);
    m.epochs += 1;
    for (const v of block.neck) m.neck += v * v;
    m.samples += RAT_BLOCK;
  }
  return out;
})();
const mean = (kind: Kind, which: 'frontal' | 'parietal', low: number, high: number): number =>
  band(measured[kind][which], low, high) / measured[kind].epochs;

describe('a rat’s signals', () => {
  it('holds every state in the hours tested', () => {
    for (const kind of ['active', 'quiet', 'nrem', 'rem'] as const) expect(measured[kind].epochs, kind).toBeGreaterThan(20);
  });

  it('is the same for the same day, block by block', () => {
    const again = createRatSignals(ratDay(7));
    for (const index of [0, 999, FIRST + 7]) {
      const a = signals.block(index);
      const b = again.block(index);
      for (const key of ['frontal', 'parietal', 'neck'] as const)
        expect(Buffer.from(b[key].buffer).equals(Buffer.from(a[key].buffer))).toBe(true);
    }
  });

  it('makes any block alike on its own and after the one before, with no step between blocks', () => {
    for (const index of [1, 2000, FIRST + 101]) {
      const alone = createRatSignals(day).block(index);
      const playing = createRatSignals(day);
      const before = playing.block(index - 1);
      const after = playing.block(index);
      for (const key of ['frontal', 'parietal', 'neck'] as const) {
        expect(Buffer.from(after[key].buffer).equals(Buffer.from(alone[key].buffer))).toBe(true);
        // The step from one block into the next is no larger than steps within a block.
        let largest = 0;
        for (let n = 1; n < RAT_BLOCK; n += 1) largest = Math.max(largest, Math.abs(before[key][n]! - before[key][n - 1]!));
        expect(Math.abs(after[key][0]! - before[key][RAT_BLOCK - 1]!)).toBeLessThanOrEqual(largest * 1.5);
      }
    }
  });

  // A rat's background is large beside its rhythms: in the recorded days, the slow waves of NREM
  // have two to three times the power of wake's, and theta in REM about twice that of NREM.
  it('has the slow waves of NREM, largest at the front', () => {
    expect(mean('nrem', 'frontal', 0.5, 4)).toBeGreaterThan(2 * mean('quiet', 'frontal', 0.5, 4));
    expect(mean('nrem', 'frontal', 0.5, 4)).toBeGreaterThan(2 * mean('rem', 'frontal', 0.5, 4));
    expect(mean('nrem', 'frontal', 0.5, 4)).toBeGreaterThan(1.5 * mean('nrem', 'parietal', 0.5, 4));
  });

  it('has the hippocampus’s theta at the back in REM and in active wake, at its own frequency', () => {
    const rem = peak(measured.rem.parietal, 4, 10);
    expect(Math.abs(rem - thetaParams.remHz)).toBeLessThanOrEqual(HZ);
    expect(Math.abs(peak(measured.active.parietal, 4, 10) - thetaParams.wakeHz)).toBeLessThanOrEqual(HZ);
    expect(mean('rem', 'parietal', 6, 9)).toBeGreaterThan(1.5 * mean('nrem', 'parietal', 6, 9));
    expect(mean('rem', 'parietal', 6, 9)).toBeGreaterThan(1.5 * mean('rem', 'frontal', 6, 9));
  });

  it('has spindles in NREM, at the front, of the frequencies and lengths given', () => {
    expect(mean('nrem', 'frontal', 10, 16)).toBeGreaterThan(2 * mean('nrem', 'parietal', 10, 16));
    expect(mean('nrem', 'frontal', 10, 16)).toBeGreaterThan(3 * mean('quiet', 'frontal', 10, 16));
    const { start, duration, hz } = signals.events.spindles.columns;
    let alone = 0;
    for (let i = 0; i < signals.events.spindles.count; i += 1) {
      const t = Math.floor(start[i]!);
      expect(day.hidden[t]).toBe(NREM);
      expect(hz[i]).toBeGreaterThanOrEqual(10);
      expect(hz[i]).toBeLessThanOrEqual(16);
      expect(duration[i]).toBeGreaterThanOrEqual(0.4);
      expect(duration[i]).toBeLessThanOrEqual(2);
      if (i > 0) expect(start[i]).toBeGreaterThan(start[i - 1]! + duration[i - 1]!);
      if (day.intermediate[t] !== 1) alone += 1;
    }
    let nrem = 0;
    for (let t = 0; t < day.seconds; t += 1) if (day.hidden[t] === NREM && day.intermediate[t] !== 1) nrem += 1;
    expect((60 * alone) / nrem).toBeCloseTo(spindleParams.perMinute, 0);
  });

  it('has a neck that is busiest when the rat is up and about and slack in REM, with the heartbeat showing there', () => {
    const spread = (kind: Kind): number => Math.sqrt(measured[kind].neck / measured[kind].samples);
    expect(spread('active')).toBeGreaterThan(spread('quiet'));
    expect(spread('quiet')).toBeGreaterThan(spread('nrem'));
    expect(spread('nrem')).toBeGreaterThan(spread('rem'));
    // In a stretch of REM, the neck is at its largest on the heartbeats.
    const remBlock = firstWhole(signals, 'rem');
    const neck = signals.block(remBlock).neck;
    const from = remBlock * 4;
    const beats = beatsBetween(day, signals.events, from, from + 4);
    expect(beats.length).toBeGreaterThan(20);
    expect(beats.length).toBeLessThan(25);
    let onBeats = 0;
    for (const beat of beats) {
      const n = Math.round((beat - from) * RAT_FS);
      if (n > 0 && n < RAT_BLOCK) onBeats = Math.max(onBeats, Math.abs(neck[n]!));
    }
    let typical = 0;
    for (const v of neck) typical += v * v;
    expect(onBeats).toBeGreaterThan(1.5 * Math.sqrt(typical / RAT_BLOCK));
  });

  it('has twitches only in REM', () => {
    const { start } = signals.events.twitches.columns;
    expect(signals.events.twitches.count).toBeGreaterThan(100);
    for (let i = 0; i < signals.events.twitches.count; i += 1) expect(day.hidden[Math.floor(start[i]!)]).toBe(REM);
  });

  it('refuses a block outside the day', () => {
    expect(() => signals.block(-1)).toThrow(RangeError);
    expect(() => signals.block(signals.blocks)).toThrow(RangeError);
    expect(signals.blocks).toBe((day.seconds * RAT_FS) / RAT_BLOCK);
  });
});

/** The first epoch of the hours tested that is REM throughout and has no twitch in it. */
function firstWhole(s: RatSignals, kind: Kind): number {
  const { start, duration } = s.events.twitches.columns;
  for (let b = FIRST; b < LAST; b += 1) {
    if (kindOf(b) !== kind) continue;
    let twitch = false;
    for (let i = 0; i < s.events.twitches.count; i += 1) if (start[i]! < b * 4 + 4 && start[i]! + duration[i]! > b * 4) twitch = true;
    if (!twitch) return b;
  }
  throw new Error(`No whole epoch of ${kind}`);
}
