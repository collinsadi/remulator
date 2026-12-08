import { describe, expect, it } from 'vitest';
import { BESIDE, placeBeside } from '../src/learn/place.ts';

describe('where an answer stands', () => {
  it('stands an answer beside the thing, clear of it and inside the window', () => {
    const win = { width: 1440, height: 900 };
    const size = { width: 340, height: 200 };
    // A thing in the lower part of the window has its answer above it; one near the top, below it.
    const low = placeBeside({ left: 700, top: 600, width: 40, height: 10 }, size, win);
    expect(low).toEqual({ left: 700 + 20 - 170, top: 600 - BESIDE.gap - 200 });
    const high = placeBeside({ left: 700, top: 40, width: 40, height: 44 }, size, win);
    expect(high).toEqual({ left: 550, top: 40 + 44 + BESIDE.gap });
    // At the window's edges it is moved along until it is inside.
    expect(placeBeside({ left: 4, top: 600, width: 60, height: 20 }, size, win).left).toBe(BESIDE.edge);
    expect(placeBeside({ left: 1420, top: 600, width: 16, height: 20 }, size, win).left).toBe(1440 - BESIDE.edge - 340);
    // In a window as narrow as a phone it takes the width there is, and is still clear of the thing where it can be.
    const phone = placeBeside({ left: 20, top: 500, width: 80, height: 40 }, { width: 366, height: 260 }, { width: 390, height: 844 });
    expect(phone).toEqual({ left: 12, top: 500 - BESIDE.gap - 260 });
    // Where there is no room above a thing in the lower part, it goes below; where there is room nowhere, it stays inside the window.
    expect(placeBeside({ left: 100, top: 150, width: 40, height: 300 }, size, { width: 800, height: 700 }).top).toBe(460);
    const tight = placeBeside({ left: 100, top: 100, width: 40, height: 300 }, { width: 340, height: 400 }, { width: 800, height: 500 });
    expect(tight.top).toBeGreaterThanOrEqual(BESIDE.edge);
    expect(tight.top + 400).toBeLessThanOrEqual(500 - BESIDE.edge + 1);
  });
});
