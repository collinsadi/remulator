import { describe, expect, it } from 'vitest';
import { createNight, type EngineNight } from '../src/night.ts';
import { HEARD, NREM } from '../src/score/drivers.ts';
import type { UserEvent } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

// Apart from the other tests of a sound in the night, in night.test.ts: its three hundred branches take longer than all
// of those together, and test files run side by side.
describe('a sound in the night', () => {
  const night = createNight(ordinaryNight(21));
  const sound = (at: number, loudnessDb: number): UserEvent => ({ kind: 'sound', at, loudnessDb });
  const outcome = (branch: EngineNight): number => branch.score.drivers.sounds.columns.outcome[branch.score.drivers.sounds.count - 1]!;

  it('is heard less in deep sleep than in light sleep', () => {
    const woken = (from: [number, number], loudnessDb: number): number => {
      let count = 0;
      let tried = 0;
      const run = night.score.drivers;
      for (let t = 1800; t < run.seconds - 600 && tried < 150; t += 13) {
        if (run.hidden[t] !== NREM || run.depth[t]! < from[0] || run.depth[t]! > from[1] || run.aroused[t]) continue;
        tried += 1;
        const result = outcome(night.branch(sound(t + 0.5, loudnessDb)));
        if (result === HEARD.arousal || result === HEARD.awakening) count += 1;
      }
      expect(tried).toBe(150);
      return count / tried;
    };
    // Deep sleep about halves the odds: a sound of 80 dB arouses most light sleepers and under half the deep ones.
    const [lightly, deeply] = [woken([0.25, 0.45], 80), woken([0.8, 1], 80)];
    expect(lightly).toBeGreaterThan(0.5);
    expect(deeply).toBeLessThan(lightly - 0.08);
    expect(deeply).toBeGreaterThan(0.2);
  });
});
