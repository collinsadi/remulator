import { describe, expect, it } from 'vitest';
import { DRAG, STEP, dragged, keyed, wheeled } from '../src/stage/hand.ts';

describe("a visitor's hand on the camera", () => {
  it('turns the scene with the finger: the camera goes the other way round, and up as the finger comes down', () => {
    expect(dragged(100, 0)).toEqual({ round: -100 * DRAG.round, high: 0 });
    expect(dragged(0, 50)).toEqual({ round: -0, high: 50 * DRAG.high });
    // Across a window of ordinary width the camera goes all the way round, and no faster.
    expect(1440 * DRAG.round).toBeGreaterThan(360);
    expect(1440 * DRAG.round).toBeLessThan(540);
  });

  it('brings the camera nearer as a wheel is turned away, and as two fingers are drawn apart', () => {
    expect(wheeled(-100, false).near).toBeGreaterThan(1);
    expect(wheeled(100, false).near).toBeLessThan(1);
    expect(wheeled(-100, false).near! * wheeled(100, false).near!).toBeCloseTo(1);
    // A trackpad tells of two fingers in small numbers: each counts for more.
    expect(wheeled(-10, true).near).toBeGreaterThan(wheeled(-10, false).near!);
    expect(wheeled(0, false)).toEqual({ near: 1 });
  });

  it('moves the camera with the arrow keys, plus and minus, and puts it back with Home', () => {
    expect(keyed('ArrowRight')).toEqual({ round: STEP.round });
    expect(keyed('ArrowLeft')).toEqual({ round: -STEP.round });
    expect(keyed('ArrowUp')).toEqual({ high: STEP.high });
    expect(keyed('ArrowDown')).toEqual({ high: -STEP.high });
    expect(keyed('+')).toEqual({ near: STEP.near });
    expect(keyed('=')).toEqual(keyed('+'));
    expect(keyed('-')!.near! * keyed('+')!.near!).toBeCloseTo(1);
    expect(keyed('Home')).toBeNull();
    // Any other key is somebody else's.
    for (const key of [' ', 'Enter', 'Tab', 'Escape', 'v', 'r']) expect(keyed(key)).toBeUndefined();
  });
});
