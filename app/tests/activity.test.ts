import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOKS, sceneDrew, sceneMoving } from '../src/stage/activity';

describe('when the glass looks at the scene', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Whatever an earlier test left: the glass is at rest.
    vi.advanceTimersByTime(1000);
  });
  afterEach(() => vi.useRealTimers());

  it('looks at every frame of a scene that moves quickly, and for a moment after the last', () => {
    expect(sceneMoving()).toBe(false);
    for (let frame = 0; frame < 30; frame += 1) {
      expect(sceneDrew(true, 10_000 + frame * 16.7)).toBe(true);
      expect(sceneMoving()).toBe(true);
      vi.advanceTimersByTime(16);
    }
    vi.advanceTimersByTime(240);
    expect(sceneMoving()).toBe(false);
  });

  it('looks at a scene that only breathes once a second or so, and no oftener', () => {
    let looks = 0;
    let looking = 0;
    const frames = 240;
    for (let frame = 0; frame < frames; frame += 1) {
      if (sceneDrew(false, 20_000 + frame * 16.7)) looks += 1;
      if (sceneMoving()) looking += 1;
      vi.advanceTimersByTime(16.7);
    }
    // Four seconds of frames: a look each time one is due, each of a frame or three.
    const times = (frames * 16.7) / LOOKS.every;
    expect(looks).toBeGreaterThanOrEqual(times - 1);
    expect(looks).toBeLessThanOrEqual(3 * (times + 1));
    expect(looking).toBeLessThan(frames / 4);
    vi.advanceTimersByTime(100);
    expect(sceneMoving()).toBe(false);
  });

  it('takes a gentle frame in while it is looking at something quick, and goes on resting when that is over', () => {
    expect(sceneDrew(true, 30_000)).toBe(true);
    vi.advanceTimersByTime(100);
    // Still looking: the gentle frame is seen, and does not keep the glass looking any longer.
    expect(sceneDrew(false, 30_100)).toBe(true);
    vi.advanceTimersByTime(160);
    expect(sceneMoving()).toBe(false);
  });

  it('says a frame is quick where nothing is said of it', () => {
    expect(sceneDrew()).toBe(true);
    expect(sceneMoving()).toBe(true);
  });
});
