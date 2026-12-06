// The clock of a night being played: it turns real time into simulated time, at a speed, between
// the start and the end of the night. It reads no clock of its own: whoever drives it says how much
// real time has passed, so it can be tested and so a hidden tab does not leap ahead.

export interface PlaybackClock {
  /** Simulated seconds from lights-out. */
  readonly time: number;
  readonly playing: boolean;
  /** Simulated seconds for each real second. */
  readonly speed: number;
  play(): void;
  pause(): void;
  setSpeed(speed: number): void;
  /** Jumps to a moment of the night. */
  seek(time: number): void;
  /** Tells the clock that real time has passed. Returns true if simulated time moved. */
  advance(realMilliseconds: number): boolean;
}

/** The speeds the transport offers, as simulated seconds for each real second. */
export const SPEEDS = [1, 4, 30, 120, 600] as const;

/** The longest stretch of real time one step may stand for: a tab that was hidden resumes, it does not jump. */
const LONGEST_STEP_MS = 250;

export function createClock(duration: number, start = 0): PlaybackClock {
  let time = Math.min(Math.max(start, 0), duration);
  let playing = false;
  let speed = 1;
  return {
    get time() {
      return time;
    },
    get playing() {
      return playing;
    },
    get speed() {
      return speed;
    },
    play() {
      // Pressing play at the end starts the night again.
      if (time >= duration) time = 0;
      playing = true;
    },
    pause() {
      playing = false;
    },
    setSpeed(value) {
      if (!(value > 0) || !Number.isFinite(value)) throw new RangeError('A speed is a positive number.');
      speed = value;
    },
    seek(value) {
      time = Math.min(Math.max(value, 0), duration);
    },
    advance(realMilliseconds) {
      if (!playing || !(realMilliseconds > 0)) return false;
      time += (Math.min(realMilliseconds, LONGEST_STEP_MS) / 1000) * speed;
      if (time >= duration) {
        time = duration;
        playing = false;
      }
      return true;
    }
  };
}
