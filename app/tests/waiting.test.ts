import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAID_AFTER, onWaiting, waiting, type Shown } from '../src/stage/waiting';

describe('what the page is waiting for', () => {
  let said: (Shown | null)[];
  let stop: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    said = [];
    stop = onWaiting((now) => said.push(now));
  });
  afterEach(() => {
    for (const id of ['scene', 'night', 'controls']) waiting(id, null);
    stop();
    vi.useRealTimers();
  });
  const last = (): Shown | null => said.at(-1) ?? null;

  it('is nothing until something is waited for', () => {
    expect(said).toEqual([null]);
  });

  it('is said once it has lasted a quarter of a second, and not at all if it is over sooner', () => {
    waiting('night', { what: 'Making the night' }, false, performance.now());
    expect(last()).toBeNull();
    vi.advanceTimersByTime(SAID_AFTER - 10);
    expect(last()).toBeNull();
    vi.advanceTimersByTime(20);
    expect(last()).toEqual({ id: 'night', what: 'Making the night' });
    waiting('night', null);
    expect(last()).toBeNull();
    // One that is over before it is due is never said.
    const before = said.filter(Boolean).length;
    waiting('night', { what: 'Making the night' });
    vi.advanceTimersByTime(100);
    waiting('night', null);
    vi.advanceTimersByTime(1000);
    expect(said.filter(Boolean).length).toBe(before);
  });

  it('is said at once where that is asked', () => {
    waiting('scene', { what: 'Starting the 3D scene' }, true);
    expect(last()).toEqual({ id: 'scene', what: 'Starting the 3D scene' });
  });

  it('is said again as it gets further along, in the place it had and from the moment it began', () => {
    waiting('scene', { what: 'The 3D scene', share: 0.1, seen: '0.7 of 6.8 MB' }, true);
    waiting('night', { what: 'Making the night' }, true);
    expect(last()?.id).toBe('night');
    // The scene gets further along: the night, begun after it, is still the one that is said.
    waiting('scene', { what: 'The 3D scene', share: 0.5, seen: '3.4 of 6.8 MB' }, true);
    expect(last()?.id).toBe('night');
    waiting('night', null);
    expect(last()).toEqual({ id: 'scene', what: 'The 3D scene', share: 0.5, seen: '3.4 of 6.8 MB' });
    // Said again without "at once", it does not go away to come back.
    waiting('scene', { what: 'Building the 3D scene' });
    expect(last()).toEqual({ id: 'scene', what: 'Building the 3D scene' });
  });

  it('says the last thing begun of those that are due, and falls back to the one before when that is over', () => {
    waiting('scene', { what: 'Starting the 3D scene' }, true);
    waiting('controls', { what: 'Loading the controls' });
    // The controls are not yet due: the scene is said.
    expect(last()?.id).toBe('scene');
    vi.advanceTimersByTime(SAID_AFTER + 1);
    expect(last()?.id).toBe('controls');
    waiting('controls', null);
    expect(last()?.id).toBe('scene');
    waiting('scene', null);
    expect(last()).toBeNull();
  });

  it('makes nothing of the end of a wait that was never begun', () => {
    const before = said.length;
    waiting('never', null);
    expect(said.length).toBe(before);
  });
});
