import { describe, expect, it } from 'vitest';
import { breath, neck } from '../src/params/rat.ts';
import { ratBodyAt, ratBodySource, ratDay, ratEvents } from '../src/rat/index.ts';
import { NREM, REM, WAKE } from '../src/score/drivers.ts';

const day = ratDay(7);
const events = ratEvents(day);
const source = ratBodySource(events);

/** The stretches of a day that are one state throughout, at least so long, each as [from, to) seconds. */
function stretches(state: number, least: number): [number, number][] {
  const found: [number, number][] = [];
  let from = -1;
  for (let t = 0; t <= day.seconds; t += 1) {
    const same = t < day.seconds && day.hidden[t] === state;
    if (same && from < 0) from = t;
    if (!same && from >= 0) {
      if (t - from >= least) found.push([from, t]);
      from = -1;
    }
  }
  return found;
}

/** Breaths a minute over the stretches of a state, leaving out their first half minute, while the rate settles. */
function rateIn(state: number): number {
  let breaths = 0;
  let seconds = 0;
  for (const [from, to] of stretches(state, 90)) {
    breaths += events.breaths[to]! - events.breaths[from + 30]!;
    seconds += to - from - 30;
  }
  return (breaths / seconds) * 60;
}

describe('a rat’s breaths', () => {
  it('are counted through the whole day, one more entry than it has seconds, always rising', () => {
    expect(events.breaths.length).toBe(day.seconds + 1);
    expect(events.breaths[0]).toBe(0);
    for (let t = 0; t < day.seconds; t += 1) expect(events.breaths[t + 1]!).toBeGreaterThan(events.breaths[t]!);
  });

  it('come at each state’s rate, less often in NREM sleep than awake or in REM', () => {
    const [wake, nrem, rem] = [rateIn(WAKE), rateIn(NREM), rateIn(REM)];
    expect(wake).toBeCloseTo(breath.wake, -0.5);
    expect(nrem).toBeCloseTo(breath.nrem, -0.5);
    expect(rem).toBeCloseTo(breath.rem, -0.5);
    expect(nrem).toBeLessThan(wake - 5);
    expect(nrem).toBeLessThan(rem - 5);
  });

  it('wander more in REM sleep than in NREM', () => {
    // How far the breaths of one second differ from those of the next, as a share of their mean, over long stretches.
    const wandering = (state: number): number => {
      let sum = 0;
      let count = 0;
      for (const [from, to] of stretches(state, 90)) {
        for (let t = from + 30; t < to - 1; t += 1) {
          const one = events.breaths[t + 1]! - events.breaths[t]!;
          const next = events.breaths[t + 2]! - events.breaths[t + 1]!;
          sum += Math.abs(next - one) / ((one + next) / 2);
          count += 1;
        }
      }
      return sum / count;
    };
    expect(wandering(REM)).toBeGreaterThan(3 * wandering(NREM));
  });

  it('are the same for the same day, and do not change the day’s other events', () => {
    const again = ratEvents(ratDay(7));
    expect(again.breaths).toEqual(events.breaths);
    expect(again.beats).toEqual(events.beats);
    expect(ratEvents(ratDay(8)).breaths).not.toEqual(events.breaths);
  });
});

describe('a rat’s body at a moment', () => {
  it('fills its chest and lets it out with each breath, as deep as the state’s breaths', () => {
    for (const [state, depth] of [
      [WAKE, 1],
      [NREM, breath.depthNrem],
      [REM, breath.depthRem]
    ] as const) {
      const [from] = stretches(state, 90)[0]!;
      let [least, most] = [Infinity, -Infinity];
      for (let t = from + 30; t < from + 40; t += 0.01) {
        const { chest } = ratBodyAt(source, state, t);
        least = Math.min(least, chest);
        most = Math.max(most, chest);
      }
      expect(least).toBeLessThan(0.01);
      expect(most).toBeGreaterThan(depth - 0.01);
      expect(most).toBeLessThanOrEqual(depth + 1e-9);
    }
  });

  it('moves smoothly: no jump from one moment to the next, even across a second', () => {
    let worst = 0;
    let before = ratBodyAt(source, WAKE, 1000).chest;
    for (let t = 1000.001; t < 1010; t += 0.001) {
      const now = ratBodyAt(source, WAKE, t).chest;
      worst = Math.max(worst, Math.abs(now - before));
      before = now;
    }
    expect(worst).toBeLessThan(0.02);
  });

  it('twitches its neck only in the day’s twitches, as high as each is large', () => {
    const { start, duration, size } = source.twitches;
    expect(start.length).toBe(events.twitches.count);
    expect(start.length).toBeGreaterThan(100);
    for (let k = 0; k < start.length; k += 1) {
      expect(day.hidden[Math.floor(start[k]!)]).toBe(REM);
      const middle = ratBodyAt(source, REM, start[k]! + duration[k]! / 2).twitch;
      expect(middle).toBeCloseTo(size[k]! / neck.twitchSize, 6);
      expect(ratBodyAt(source, REM, start[k]! - 0.001).twitch).toBe(0);
      expect(ratBodyAt(source, REM, start[k]! + duration[k]! + 0.001).twitch).toBe(0);
    }
    // Before the first and after the last.
    expect(ratBodyAt(source, WAKE, 0).twitch).toBe(0);
    expect(ratBodyAt(source, WAKE, day.seconds - 0.5).twitch).toBe(0);
  });

  it('is asked for at any moment of the day, and past its ends, without failing', () => {
    for (const t of [-5, 0, 0.5, day.seconds - 1, day.seconds, day.seconds + 10]) {
      const body = ratBodyAt(source, WAKE, t);
      expect(Number.isFinite(body.chest)).toBe(true);
      expect(Number.isFinite(body.twitch)).toBe(true);
    }
  });
});
