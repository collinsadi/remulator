import { describe, expect, it } from 'vitest';
import { createRatSignals, ratDay, ratImplantById, ratMarks, recordRat } from '../src/rat/index.ts';

describe('what a reader would mark on a rat’s traces', () => {
  const signals = createRatSignals(ratDay(3));
  const tethered = recordRat(signals, ratImplantById('rat-tethered'));
  const telemetered = recordRat(signals, ratImplantById('rat-telemetered'));
  const all = ratMarks(tethered, 0, signals.day.seconds);

  it('are the day’s spindles, twitches and tugs, in order of their start', () => {
    expect(all.filter((mark) => mark.kind === 'spindle')).toHaveLength(signals.events.spindles.count);
    expect(all.filter((mark) => mark.kind === 'twitch')).toHaveLength(signals.events.twitches.count);
    expect(all.filter((mark) => mark.kind === 'tug')).toHaveLength(tethered.tugs.count);
    for (const kind of ['spindle', 'twitch', 'tug']) expect(all.some((mark) => mark.kind === kind)).toBe(true);
    for (let k = 1; k < all.length; k += 1) expect(all[k]!.start).toBeGreaterThanOrEqual(all[k - 1]!.start);
  });

  it('on a stretch, are each that overlaps it, and no other', () => {
    for (const [from, to] of [
      [0, 4],
      [3600, 3604],
      [40_000, 40_060],
      [86_396, 86_400]
    ] as const) {
      expect(ratMarks(tethered, from, to)).toEqual(all.filter((mark) => mark.start < to && mark.start + mark.duration > from));
    }
  });

  it('hold no tugs for an implant that is not tethered, and the rest as for one that is', () => {
    const untugged = ratMarks(telemetered, 0, signals.day.seconds);
    expect(untugged.some((mark) => mark.kind === 'tug')).toBe(false);
    expect(untugged).toEqual(all.filter((mark) => mark.kind !== 'tug'));
  });
});
