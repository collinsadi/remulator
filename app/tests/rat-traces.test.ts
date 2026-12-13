import { describe, expect, it } from 'vitest';
import { HEAD_HALF_RANGE, layoutTraces, NECK_HALF_RANGE, roundSize, SKULL_HALF_RANGE } from '../src/traces/layout.ts';

describe('a page of a rat’s traces', () => {
  it('draws a rat’s EEG positive up, at its own scale, with the viewer’s gain, and its neck at a scale of its own', () => {
    const rat = [
      { label: 'EEG Frontal', kind: 'skull', unit: 'uV', rate: 256 },
      { label: 'EMG Neck', kind: 'neck', unit: 'uV', rate: 256 }
    ];
    const layout = layoutTraces(rat, 1000, 200, 4);
    expect(layout.rows.map((row) => row.halfRange)).toEqual([SKULL_HALF_RANGE, NECK_HALF_RANGE]);
    // The neck's largest swing on a page of a long wake, about 75 µV, keeps to its own row: it reaches less than half a
    // row each way. The largest twitches of REM, about 30 µV, still stand over a tenth of a row high.
    const neck = layout.rows[1]!;
    expect(Math.abs(75 * neck.scale)).toBeLessThan(neck.height / 2);
    expect(Math.abs(30 * neck.scale)).toBeGreaterThan(neck.height / 10);
    // Rodent recordings are shown with positive up, as the rest of a page is.
    expect(layout.rows[0]!.scale).toBeLessThan(0);
    const louder = layoutTraces(rat, 1000, 200, 4, { 'EEG Frontal': 2 });
    expect(louder.rows[0]!.scale).toBeCloseTo(2 * layout.rows[0]!.scale, 9);
    // Each of the four heights a bench offers has a scale bar of its own, as a person's head has.
    const sizes = (half: number) => [0.5, 1, 2, 4].map((gain) => roundSize(half / gain));
    expect(sizes(SKULL_HALF_RANGE)).toEqual([500, 200, 100, 50]);
    expect(new Set(sizes(HEAD_HALF_RANGE)).size).toBe(4);
  });
});
