import { describe, expect, it } from 'vitest';
import { pickup } from '../src/params/events.ts';
import { REM, WAKE } from '../src/score/drivers.ts';
import { EYE } from '../src/score/eyes.ts';
import { buildScore } from '../src/score/score.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import {
  breathingBlock,
  gazeAt,
  gazeBlock,
  heartBlock,
  MUSCLE,
  muscleBlock,
  oxygenAt,
  SLOW_BLOCK,
  SLOW_FS
} from '../src/synth/body-sources.ts';
import { ordinaryNight } from './fixtures.ts';
import { bandPower, variance } from './measure.ts';

describe('the sources of the body', () => {
  const score = buildScore(ordinaryNight(5));
  const blockOf = (time: number): number => Math.floor(time / 4);

  it('points the eyes the same way block by block as moment by moment', () => {
    const { start, kind } = score.eyes.columns;
    let checked = 0;
    for (let i = 0; i < score.eyes.count && checked < 12; i += 37) {
      const gaze = gazeBlock(score, blockOf(start[i]!));
      expect(gaze).not.toBeNull();
      for (let n = 0; n < BLOCK; n += 13) {
        const [h, v, blink] = gazeAt(score, blockOf(start[i]!) * 4 + n / FS);
        expect(gaze!.h[n]).toBeCloseTo(h, 3);
        expect(gaze!.v[n]).toBeCloseTo(v, 3);
        expect(gaze!.blink[n]).toBeCloseTo(blink, 4);
      }
      checked += 1;
    }
    expect(checked).toBe(12);
    expect([...kind.subarray(0, score.eyes.count)].some((k) => k === EYE.rapid)).toBe(true);
  });

  it('keeps the eyes still where nothing moves them', () => {
    // Deep sleep: no eye movement for a long way either side.
    let deepest = 0;
    for (let t = 0; t < score.seconds; t += 1) if (score.drivers.depth[t]! > score.drivers.depth[deepest]!) deepest = t;
    expect(gazeBlock(score, blockOf(deepest))).toBeNull();
    expect(gazeAt(score, deepest)).toEqual([0, 0, 0]);
  });

  it('swings the eyes by the size of a rapid movement', () => {
    // A rapid movement with none in the five seconds before it: the gaze changes by its size.
    const { start, duration, kind, dx, dy } = score.eyes.columns;
    let found = -1;
    for (let i = 1; i < score.eyes.count && found < 0; i += 1) {
      if (kind[i] === EYE.rapid && start[i]! - start[i - 1]! > 12 && Math.abs(dx[i]!) > 4) found = i;
    }
    expect(found).toBeGreaterThan(0);
    const before = gazeAt(score, start[found]! - 0.01).slice();
    const after = gazeAt(score, start[found]! + duration[found]! + 0.001);
    expect(after[0] - before[0]!).toBeCloseTo(dx[found]!, 0);
    expect(after[1] - before[1]!).toBeCloseTo(dy[found]!, 0);
  });

  it('gives each muscle its tone, least of all in REM', () => {
    const level = (which: number, state: number): number => {
      let total = 0;
      let blocks = 0;
      for (let t = 600; t < score.seconds - 600 && blocks < 30; t += 4) {
        // Whole blocks in one state, with no arousal in them or just before.
        const quiet = [0, 1, 2, 3, 4, 5].every((k) => score.drivers.hidden[t - 1 + k] === state && !score.drivers.aroused[t - 1 + k]);
        if (!quiet) continue;
        total += Math.sqrt(variance(muscleBlock(score, which, t / 4)));
        blocks += 1;
      }
      return total / blocks;
    };
    const chinAwake = level(MUSCLE.chin, WAKE);
    const chinDreaming = level(MUSCLE.chin, REM);
    expect(chinDreaming).toBeLessThan(chinAwake / 3);
    expect(chinDreaming).toBeGreaterThan(0.3);
    expect(level(MUSCLE.leftLeg, REM) / chinDreaming).toBeCloseTo(pickup.leg, 0);
  });

  it('makes muscle activity fast: most of it between 20 and 110 Hz', () => {
    const signal = muscleBlock(score, MUSCLE.chin, 30);
    expect(bandPower(signal, FS, 20, 112)).toBeGreaterThan(8 * bandPower(signal, FS, 0, 12));
    // And never the same from one muscle to the next.
    const other = muscleBlock(score, MUSCLE.forehead, 30);
    expect(Array.from(signal.subarray(0, 8))).not.toEqual(Array.from(other.subarray(0, 8)));
    expect(Array.from(muscleBlock(score, MUSCLE.chin, 30))).toEqual(Array.from(signal));
  });

  it('draws a heartbeat at every beat of the score', () => {
    const { start } = score.heartbeats.columns;
    for (const index of [10, 1500, 4000]) {
      const signal = heartBlock(score, index);
      // Count the tall peaks: each is an R wave.
      let peaks = 0;
      for (let n = 1; n < BLOCK - 1; n += 1)
        if (signal[n]! > 0.7 && signal[n]! >= signal[n - 1]! && signal[n]! > signal[n + 1]!) peaks += 1;
      let beats = 0;
      for (let i = 0; i < score.heartbeats.count; i += 1) {
        const at = (start[i]! - index * 4) * FS;
        if (at >= 1 && at < BLOCK - 1) beats += 1;
      }
      expect(peaks).toBe(beats);
      expect(Math.max(...signal)).toBeGreaterThan(1);
      expect(Math.max(...signal)).toBeLessThan(1.3);
    }
  });

  it('moves air in step with the chest: the flow is the rate at which the chest fills', () => {
    for (const index of [20, 2000]) {
      const { flow, volume } = breathingBlock(score, index);
      expect(flow.length).toBe(SLOW_BLOCK);
      let worst = 0;
      let largest = 0;
      for (let n = 1; n < SLOW_BLOCK - 1; n += 1) {
        const slope = ((volume[n + 1]! - volume[n - 1]!) * SLOW_FS) / 2;
        worst = Math.max(worst, Math.abs(slope - flow[n]!));
        largest = Math.max(largest, Math.abs(flow[n]!));
      }
      // Within a few percent of the largest flow, but for the corner where breathing in turns to breathing out.
      expect(worst / largest).toBeLessThan(0.25);
      expect(Math.min(...volume)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...volume)).toBeLessThan(4);
      expect(Math.max(...flow)).toBeGreaterThan(0.2);
      expect(Math.min(...flow)).toBeLessThan(-0.1);
    }
  });

  it('keeps the oxygen of a healthy sleeper in the high nineties', () => {
    for (let t = 0; t < score.seconds; t += 97) {
      const value = oxygenAt(score, t);
      expect(value).toBeGreaterThan(94);
      expect(value).toBeLessThanOrEqual(100);
    }
  });
});
