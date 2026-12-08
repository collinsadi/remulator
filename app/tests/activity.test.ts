import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOKS, RESTS, drawsAgainBy, onLook, sceneDrew, sceneLooked } from '../src/stage/activity';

describe('when the glass looks at the scene', () => {
  let from = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    // Each test begins long after the last look of the one before it.
    from += 100_000;
  });
  afterEach(() => {
    drawsAgainBy(null);
    vi.useRealTimers();
  });

  it('looks at a scene that moves quickly eight times a second, and at no frame between', () => {
    let looks = 0;
    for (let frame = 0; frame < 120; frame += 1) if (sceneDrew(true, from + frame * 16.7)) looks += 1;
    // Two seconds of frames.
    expect(looks).toBeGreaterThanOrEqual(2000 / LOOKS.quick - 2);
    expect(looks).toBeLessThanOrEqual(2000 / LOOKS.quick + 1);
  });

  it('looks at a scene that only breathes once a second, and no oftener', () => {
    let looks = 0;
    for (let frame = 0; frame < 240; frame += 1) if (sceneDrew(false, from + frame * 16.7)) looks += 1;
    // Four seconds of frames.
    expect(looks).toBeGreaterThanOrEqual(4);
    expect(looks).toBeLessThanOrEqual(5);
  });

  it('tells those who look once the frame has been told to everyone, and says meanwhile that this frame is looked at', async () => {
    const told: string[] = [];
    const stop = onLook(() => told.push('look'));
    expect(sceneLooked()).toBe(false);
    expect(sceneDrew(true, from)).toBe(true);
    // Whoever keeps a picture of the scene is told of the frame after this, in the same turn: it is a frame to keep.
    expect(sceneLooked()).toBe(true);
    expect(told).toEqual([]);
    await Promise.resolve();
    expect(told).toEqual(['look']);
    expect(sceneLooked()).toBe(false);
    // A frame that is passed over tells nobody.
    expect(sceneDrew(true, from + 20)).toBe(false);
    expect(sceneLooked()).toBe(false);
    await Promise.resolve();
    expect(told).toEqual(['look']);
    stop();
    sceneDrew(true, from + 1000);
    await Promise.resolve();
    expect(told).toEqual(['look']);
  });

  it('asks the scene for one frame more when the last of a movement was passed over, and looks at that one', () => {
    const asked = vi.fn();
    drawsAgainBy(asked);
    expect(sceneDrew(true, from)).toBe(true);
    // The movement ends on a frame that came too soon after the last look.
    expect(sceneDrew(true, from + 40)).toBe(false);
    expect(asked).not.toHaveBeenCalled();
    vi.advanceTimersByTime(RESTS);
    expect(asked).toHaveBeenCalledTimes(1);
    // The frame it draws for that is looked at, though nothing in it is seen to move, and nothing more is owed.
    expect(sceneDrew(false, from + 140)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing while a scene goes on breathing, and for one frame once it has stopped', () => {
    const asked = vi.fn();
    drawsAgainBy(asked);
    expect(sceneDrew(false, from)).toBe(true);
    // Half a second of frames, sixty to the second: each is passed over, and the scene has not come to rest.
    for (let frame = 1; frame <= 30; frame += 1) {
      vi.advanceTimersByTime(16.7);
      expect(sceneDrew(false, from + frame * 16.7)).toBe(false);
    }
    expect(asked).not.toHaveBeenCalled();
    // It stops. Within a quarter of a second it is asked for the frame the glass will keep, once.
    vi.advanceTimersByTime(2 * RESTS);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(sceneDrew(true, from + 30 * 16.7 + 2 * RESTS)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('asks for no frame when one comes by itself in time', () => {
    const asked = vi.fn();
    drawsAgainBy(asked);
    expect(sceneDrew(true, from)).toBe(true);
    expect(sceneDrew(true, from + 60)).toBe(false);
    vi.advanceTimersByTime(60);
    // A frame of the scene's own, an eighth of a second after the look: it is looked at, and the asking is called off.
    expect(sceneDrew(true, from + 126)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(asked).not.toHaveBeenCalled();
  });

  it('says a frame is quick where nothing is said of it', () => {
    vi.setSystemTime(from);
    expect(sceneDrew(undefined, from)).toBe(true);
    expect(sceneDrew(undefined, from + LOOKS.quick + 1)).toBe(true);
  });
});
