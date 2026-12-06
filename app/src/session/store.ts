// What the visitor has chosen: the sleeper and the night, the device and how it sits, and where in
// the night they are looking. One small store, with no library behind it: a value, a way to change
// it, and a way to be told. React reads it with useSyncExternalStore.

import type { FitState, NightConfig, TimeRange } from '@remulator/engine';

export interface Session {
  config: NightConfig;
  /** The device the night is seen through, and how it sits on the head. */
  device: string;
  fit: FitState;
  /** Simulated seconds from lights-out. */
  playhead: number;
  playing: boolean;
  /** Simulated seconds for each real second. */
  speed: number;
  /** Seconds of the night across the trace view: a page of 30 or of 10. */
  page: 30 | 10;
  /** A stretch of the night the visitor has marked, if any. */
  selection: TimeRange | null;
}

export interface Store<T> {
  get(): T;
  /** Changes some of the value. Listeners are told once, and only if something changed. */
  set(change: Partial<T>): void;
  /** Returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(change) {
      const keys = Object.keys(change) as (keyof T)[];
      if (keys.every((key) => Object.is(value[key], change[key]))) return;
      // A new object each time, so that anything comparing by identity sees the change.
      value = { ...value, ...change };
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

export const FIT_AS_DESIGNED: FitState = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };

export function createSession(config: NightConfig, device = 'psg'): Store<Session> {
  return createStore<Session>({ config, device, fit: FIT_AS_DESIGNED, playhead: 0, playing: false, speed: 1, page: 30, selection: null });
}
