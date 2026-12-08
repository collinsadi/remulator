import { describe, expect, it } from 'vitest';
import { AT_FIRST, PACE, paced } from '../src/stage/pace.ts';
import type { Pace } from '../src/stage/pace.ts';

/** The stage after so many frames in a row, each so far after the one before. */
const after = (from: Pace, frames: number, apart: number, least = 0.5): Pace => {
  let pace = from;
  for (let frame = 0; frame < frames; frame += 1) pace = paced(pace, apart, least);
  return pace;
};

describe('how many pixels the stage draws, by how its frames come', () => {
  it('draws all of them while frames come on time, however long', () => {
    expect(after(AT_FIRST, 5000, 16.7).share).toBe(1);
    // One frame in twenty that misses its turn is not lateness.
    let pace = AT_FIRST;
    for (let frame = 0; frame < 3000; frame += 1) pace = paced(pace, frame % 20 === 0 ? 33.3 : 16.7, 0.5);
    expect(pace.share).toBe(1);
  });

  it('draws fewer when frames come late, a step at a time while each step helps, and no fewer than the room allows', () => {
    const once = after(AT_FIRST, PACE.judged, 26);
    expect(once.share).toBeCloseTo(PACE.down);
    // The frames just after a change are not counted: the next step waits for a full count after them.
    expect(after(once, PACE.settles + PACE.judged - 1, 22).share).toBeCloseTo(PACE.down);
    // Sooner than before, and still late: another step.
    const twice = after(once, PACE.settles + PACE.judged, 22);
    expect(twice.share).toBeCloseTo(PACE.down ** 2);
    // Each step that helps is followed by another, down to the least the room allows, and no further.
    let pace = AT_FIRST;
    let apart = 40;
    for (let window = 0; window < 12; window += 1) {
      pace = after(pace, (window ? PACE.settles : 0) + PACE.judged, apart, 0.7);
      apart *= 0.93;
    }
    expect(pace.share).toBe(0.7);
    expect(after(pace, 500, 30, 0.7).share).toBe(0.7);
  });

  it('gives the pixels back when fewer of them did not help, and tries no fewer for a good while', () => {
    // Late for a reason that is not the stage's: after a step down the frames come as they did.
    const tried = after(AT_FIRST, PACE.judged, 22);
    expect(tried.share).toBeCloseTo(PACE.down);
    const back = after(tried, PACE.settles + PACE.judged, 22);
    expect(back.share).toBe(1);
    // Still late, and nothing is tried: the picture stays as fine as it was.
    expect(after(back, PACE.rests - PACE.judged, 22).share).toBe(1);
    // After a good while it is tried once more.
    expect(after(back, PACE.settles + PACE.rests + PACE.judged, 22).share).toBeCloseTo(PACE.down);
  });

  it('tries more again only after frames have come on time for a good while', () => {
    const fewer = after(AT_FIRST, PACE.judged, 22);
    // (Frames that come on time after the step are frames that come sooner: the step has helped.)
    const soon = after(fewer, PACE.settles + PACE.calm - PACE.judged, 16.7);
    expect(soon.share).toBeCloseTo(PACE.down);
    const later = after(fewer, PACE.settles + PACE.calm, 16.7);
    expect(later.share).toBeCloseTo(Math.min(1, PACE.down * PACE.up));
    // And never more than all of them.
    expect(after(fewer, 20000, 16.7).share).toBe(1);
    // Frames that are neither late nor on time leave it where it is, and begin the wait again.
    expect(after(after(fewer, PACE.settles + PACE.calm - PACE.judged, 16.7), 3000, 18.4).share).toBeCloseTo(PACE.down);
  });

  it('begins its count again after a rest: a frame that follows nothing says nothing', () => {
    const part = after(AT_FIRST, PACE.judged - 1, 40);
    expect(part.share).toBe(1);
    const rested = paced(part, null, 0.5);
    expect([rested.share, rested.counted, rested.sum]).toEqual([1, 0, 0]);
    // What was counted before the rest is forgotten: a full count is needed again.
    expect(after(rested, PACE.judged - 1, 40).share).toBe(1);
    expect(after(rested, PACE.judged, 40).share).toBeCloseTo(PACE.down);
    // The pixels held back are kept through a rest.
    const fewer = after(AT_FIRST, PACE.judged, 22);
    expect(paced(fewer, null, 0.5).share).toBeCloseTo(PACE.down);
  });
});
