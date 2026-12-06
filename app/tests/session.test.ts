import { describe, expect, it } from 'vitest';
import { createClock, SPEEDS } from '../src/session/clock.ts';
import { createStore } from '../src/session/store.ts';

describe('the clock of a night being played', () => {
  it('stands still until it is played, then runs at its speed', () => {
    const clock = createClock(28800);
    expect(clock.advance(100)).toBe(false);
    expect(clock.time).toBe(0);
    clock.play();
    clock.setSpeed(30);
    expect(clock.advance(100)).toBe(true);
    expect(clock.time).toBeCloseTo(3, 9);
    clock.pause();
    clock.advance(100);
    expect(clock.time).toBeCloseTo(3, 9);
  });

  it('does not leap when the tab was hidden for a while', () => {
    const clock = createClock(28800);
    clock.play();
    clock.advance(60_000);
    expect(clock.time).toBeCloseTo(0.25, 9);
  });

  it('stops at the end of the night, and starts again from the beginning', () => {
    const clock = createClock(100, 99.9);
    clock.play();
    clock.setSpeed(600);
    clock.advance(16);
    expect(clock.time).toBe(100);
    expect(clock.playing).toBe(false);
    clock.play();
    expect(clock.time).toBe(0);
    expect(clock.playing).toBe(true);
  });

  it('jumps where it is told, within the night', () => {
    const clock = createClock(100);
    clock.seek(250);
    expect(clock.time).toBe(100);
    clock.seek(-5);
    expect(clock.time).toBe(0);
    clock.seek(42.5);
    expect(clock.time).toBe(42.5);
    expect(() => clock.setSpeed(0)).toThrow(RangeError);
    expect(SPEEDS[0]).toBe(1);
  });
});

describe('a store', () => {
  it('tells its listeners once for each change, and not at all for none', () => {
    const store = createStore({ playhead: 0, playing: false });
    let told = 0;
    const stop = store.subscribe(() => (told += 1));
    store.set({ playhead: 10, playing: true });
    expect(told).toBe(1);
    expect(store.get()).toEqual({ playhead: 10, playing: true });
    store.set({ playhead: 10 });
    expect(told).toBe(1);
    const before = store.get();
    store.set({ playhead: 11 });
    expect(store.get()).not.toBe(before);
    stop();
    store.set({ playhead: 12 });
    expect(told).toBe(2);
  });
});
