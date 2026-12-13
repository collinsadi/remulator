import { ratBodyAt } from '@remulator/engine/rat';
import { describe, expect, it } from 'vitest';
import { makeRatDay } from '../src/engine/rat-host.ts';
import { FIRST_DAY } from '../src/rat/link.ts';
import { ratShownAt, ratStageWords, type RatShownFrom } from '../src/rat/shown.ts';

const [W, NREM, REM] = [0, 1, 2];

// Eight epochs of four seconds: a long wake, NREM sleep, REM sleep, and a moment awake.
const day: RatShownFrom = {
  epochSeconds: 4,
  stages: Uint8Array.from([W, W, NREM, NREM, REM, REM, W, W]),
  longWake: Uint8Array.from([1, 1, 0, 0, 0, 0, 0, 0]),
  body: {
    // A breath and a half a second, from the first.
    breaths: Float64Array.from({ length: 33 }, (_, second) => 1.5 * second),
    // A twitch in the REM, and one listed in the NREM, which a rat's neck does not have.
    twitches: { start: Float64Array.from([9, 18]), duration: Float64Array.from([0.4, 0.4]), size: Float64Array.from([20, 20]) }
  }
};

describe('the rat in its cage, at a moment of its day', () => {
  it('is up with its eyes open when it has been awake a while', () => {
    expect(ratShownAt(day, 2)).toMatchObject({ pose: 'awake', eyes: 1, twitch: 0 });
  });

  it('opens its eyes where it lies when it wakes for a moment', () => {
    expect(ratShownAt(day, 26)).toMatchObject({ pose: 'curled', eyes: 1, twitch: 0 });
  });

  it('lies curled with its eyes shut in NREM sleep, and slack in REM sleep', () => {
    expect(ratShownAt(day, 10)).toMatchObject({ pose: 'curled', eyes: 0 });
    expect(ratShownAt(day, 17)).toMatchObject({ pose: 'slack', eyes: 0 });
  });

  it('twitches its neck in REM sleep only, as the day has it', () => {
    expect(ratShownAt(day, 18.2).twitch).toBeGreaterThan(0);
    expect(ratShownAt(day, 18.2).twitch).toBe(ratBodyAt(day.body, REM, 18.2).twitch);
    expect(ratShownAt(day, 17.9).twitch).toBe(0);
    expect(ratShownAt(day, 9.2).twitch).toBe(0);
  });

  it('breathes: its chest rises and falls with the day’s breaths, less far asleep', () => {
    const over = (from: number): number[] => Array.from({ length: 41 }, (_, at) => ratShownAt(day, from + at / 40).chest);
    const awake = over(1);
    const asleep = over(9);
    expect(Math.min(...awake)).toBeLessThan(0.05);
    expect(Math.max(...awake)).toBeGreaterThan(0.95);
    expect(Math.max(...asleep)).toBeLessThan(Math.max(...awake));
    expect(Math.max(...asleep)).toBeGreaterThan(0.5);
  });

  it('says a brief wake as one, and a long wake, NREM and REM sleep as they are', () => {
    expect(ratStageWords('W', true)).toBe('Awake');
    expect(ratStageWords('W', false)).toBe('Awake, briefly');
    expect(ratStageWords('NREM', false)).toBe('NREM sleep');
    expect(ratStageWords('REM', false)).toBe('REM sleep');
  });

  it('is shown before the day and after it as at its first and last moments', () => {
    expect(ratShownAt(day, -5).pose).toBe('awake');
    expect(ratShownAt(day, 40).pose).toBe('curled');
    expect(Number.isFinite(ratShownAt(day, 40).chest)).toBe(true);
  });

  it('follows a day the engine made: its pose and eyes by the stage, its twitches only in REM', () => {
    const { view } = makeRatDay(FIRST_DAY, 2);
    const poses = new Set<string>();
    for (let epoch = 0; epoch < view.stages.length; epoch += 1) {
      const stage = view.stages[epoch]!;
      for (const into of [0.5, 1.5, 2.5, 3.5]) {
        const shown = ratShownAt(view, epoch * view.epochSeconds + into);
        poses.add(shown.pose);
        expect(shown.pose).toBe(stage === REM ? 'slack' : stage === NREM || view.longWake[epoch] !== 1 ? 'curled' : 'awake');
        expect(shown.eyes).toBe(stage === W ? 1 : 0);
        if (stage !== REM) expect(shown.twitch).toBe(0);
        expect(shown.chest).toBeGreaterThanOrEqual(0);
        expect(shown.chest).toBeLessThanOrEqual(1);
      }
    }
    // Two hours from lights-on, a rat is seen asleep in both kinds of sleep.
    expect(poses.has('curled') && poses.has('slack')).toBe(true);
  });
});
