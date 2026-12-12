import { describe, expect, it } from 'vitest';
import { countedOf, gradeMarks, MARKABLE, markOf, type Counted, type Mark } from '../src/score/marks.ts';

const event = (kind: string, start: number, duration: number, values: Record<string, number> = {}) => ({ kind, start, duration, values });

describe('events marked by hand', () => {
  it('are graded against the events a scorer would mark: arousals only where the rules count them', () => {
    const counted = countedOf([
      event('arousal', 100, 4, { scored: 1 }),
      event('arousal', 200, 2, { scored: 0 }),
      event('apnea', 300, 18),
      event('spindle', 310, 1),
      event('limb-movement', 400, 1.5),
      event('hypopnea', 500, 25)
    ]);
    expect(counted).toEqual([
      { kind: 'arousal', start: 100, duration: 4 },
      { kind: 'apnea', start: 300, duration: 18 },
      { kind: 'limb-movement', start: 400, duration: 1.5 },
      { kind: 'hypopnea', start: 500, duration: 25 }
    ]);
  });

  const counted: Counted[] = [
    { kind: 'arousal', start: 100, duration: 4 },
    { kind: 'arousal', start: 160, duration: 6 },
    { kind: 'apnea', start: 290, duration: 18 },
    { kind: 'limb-movement', start: 400, duration: 1.5 }
  ];

  it('find an event that a mark of its kind lies over, any part of it, and count a mark over none as extra', () => {
    const marks: Mark[] = [
      { kind: 'arousal', start: 102, end: 103 },
      // Of the wrong kind: the arousal at 160 is missed, and this is extra.
      { kind: 'limb-movement', start: 161, end: 163 },
      // An apnea across the edge of a page, marked as two: found once, and neither is extra.
      { kind: 'apnea', start: 291, end: 300 },
      { kind: 'apnea', start: 300, end: 307 },
      { kind: 'hypopnea', start: 600, end: 615 }
    ];
    const graded = gradeMarks(counted, marks);
    expect(graded.byKind).toEqual([
      { kind: 'arousal', counted: 2, found: 1, extra: 0 },
      { kind: 'apnea', counted: 1, found: 1, extra: 0 },
      { kind: 'hypopnea', counted: 0, found: 0, extra: 1 },
      { kind: 'limb-movement', counted: 1, found: 0, extra: 1 }
    ]);
    expect(graded.missed).toEqual([counted[1], counted[3]]);
    expect(graded.extra).toEqual([marks[1], marks[4]]);
  });

  it('give every event found to a perfect marker, and every one missed to none', () => {
    const perfect = counted.map((one) => ({ kind: one.kind, start: one.start, end: one.start + one.duration }));
    const all = gradeMarks(counted, perfect);
    expect(all.missed).toEqual([]);
    expect(all.extra).toEqual([]);
    for (const kind of all.byKind) expect(kind.found).toBe(kind.counted);
    const none = gradeMarks(counted, []);
    expect(none.missed).toEqual(counted);
    expect(none.byKind.map((kind) => kind.found)).toEqual([0, 0, 0]);
  });

  it('take a mark that touches an event only at its edge for one that misses it', () => {
    const graded = gradeMarks(counted, [{ kind: 'arousal', start: 96, end: 100 }]);
    expect(graded.byKind[0]).toEqual({ kind: 'arousal', counted: 2, found: 0, extra: 1 });
  });

  it('keep only what is a mark', () => {
    expect(markOf({ kind: 'apnea', start: 10, end: 22.5 })).toEqual({ kind: 'apnea', start: 10, end: 22.5 });
    for (const bad of [
      null,
      3,
      {},
      { kind: 'spindle', start: 1, end: 2 },
      { kind: 'apnea', start: 5, end: 5 },
      { kind: 'apnea', start: -1, end: 2 }
    ])
      expect(markOf(bad)).toBeNull();
    expect(MARKABLE).toEqual(['arousal', 'apnea', 'hypopnea', 'limb-movement']);
  });
});
