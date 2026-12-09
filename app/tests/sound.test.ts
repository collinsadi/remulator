import { describe, expect, it } from 'vitest';
import { createRoomSound, type Moment, type RoomCue } from '../src/sound/room.ts';

/** A number of a node that can be set at once, steered toward, or ramped: the last asked for is kept. */
class Param {
  value = 0;
  target = 0;
  ramps: number[] = [];
  setValueAtTime(value: number): void {
    this.value = value;
    this.target = value;
  }
  setTargetAtTime(value: number): void {
    this.target = value;
  }
  exponentialRampToValueAtTime(value: number): void {
    this.ramps.push(value);
  }
}
class Node {
  type = '';
  gain = new Param();
  frequency = new Param();
  Q = new Param();
  buffer: unknown = null;
  loop = false;
  started = 0;
  stopped = 0;
  connect<T>(to: T): T {
    return to;
  }
  start(): void {
    this.started += 1;
  }
  stop(): void {
    this.stopped += 1;
  }
}
/** A stand-in for the browser's audio context that keeps what was made and what was asked of it. */
class Context {
  currentTime = 0;
  sampleRate = 8000;
  destination = new Node();
  gains: Node[] = [];
  filters: Node[] = [];
  oscillators: Node[] = [];
  sources: Node[] = [];
  resumed = 0;
  suspended = 0;
  closed = 0;
  createGain(): Node {
    return this.keep(this.gains);
  }
  createBiquadFilter(): Node {
    return this.keep(this.filters);
  }
  createOscillator(): Node {
    return this.keep(this.oscillators);
  }
  createBufferSource(): Node {
    return this.keep(this.sources);
  }
  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  async resume(): Promise<void> {
    this.resumed += 1;
  }
  async suspend(): Promise<void> {
    this.suspended += 1;
  }
  async close(): Promise<void> {
    this.closed += 1;
  }
  private keep(list: Node[]): Node {
    const node = new Node();
    list.push(node);
    return node;
  }
}

function listening(cues: readonly RoomCue[] = []) {
  const made: Context[] = [];
  const sound = createRoomSound(() => {
    made.push(new Context());
    return made.at(-1) as unknown as AudioContext;
  });
  const moment = (time: number, airflow: number, snoring = 0, more: Partial<Moment> = {}): Moment => ({
    time,
    playing: true,
    speed: 1,
    body: { airflow, snoring },
    cues: (from, to) => cues.filter((cue) => cue.at > from && cue.at <= to),
    ...more
  });
  // In the order they are made: the master, the breath, the snore; the breath's band first of the filters.
  const levels = () => ({
    master: made[0]!.gains[0]!.gain,
    breath: made[0]!.gains[1]!.gain,
    snore: made[0]!.gains[2]!.gain,
    band: made[0]!.filters[0]!.frequency
  });
  return { sound, made, moment, levels };
}

describe('the sound of the room', () => {
  it('makes nothing until it is asked for', () => {
    const { sound, made, moment } = listening([{ at: 10, loudnessDb: 70 }]);
    for (let time = 0; time < 30; time += 0.05) sound.follow(moment(time, Math.sin(time), 0.8));
    expect(made).toEqual([]);
    expect(sound.on).toBe(false);
    sound.turnOff();
    sound.dispose();
    expect(made).toEqual([]);
  });

  it('on a press makes one context, and keeps it for as long as the page is open', () => {
    const { sound, made, levels } = listening();
    sound.turnOn();
    expect(sound.on).toBe(true);
    expect(made.length).toBe(1);
    expect(made[0]!.resumed).toBe(1);
    expect(levels().master.target).toBeGreaterThan(0.3);
    // The hiss and the flutter run from the start, and are silent until something is heard.
    expect(made[0]!.sources[0]!.started).toBe(1);
    expect(made[0]!.oscillators[0]!.started).toBe(1);
    expect(levels().breath.value).toBe(0);
    expect(levels().snore.value).toBe(0);
    sound.turnOff();
    sound.turnOn();
    expect(made.length).toBe(1);
    expect(made[0]!.resumed).toBe(2);
  });

  it('breathes as loudly as the air moves: silent while the breath has stopped, loud at the gasp', () => {
    const { sound, moment, levels } = listening();
    sound.turnOn();
    sound.follow(moment(100, 0.9));
    const usual = levels().breath.target;
    expect(usual).toBeGreaterThan(0.01);
    expect(levels().band.target).toBeGreaterThan(700);
    // Air coming out is quieter in pitch.
    sound.follow(moment(100.5, -0.6));
    expect(levels().breath.target).toBeGreaterThan(0);
    expect(levels().band.target).toBeLessThan(600);
    // A throat that is closed: the chest may work, and no air moves.
    sound.follow(moment(101, 0));
    expect(levels().breath.target).toBe(0);
    // The gasp.
    sound.follow(moment(101.5, 2.4));
    expect(levels().breath.target).toBeGreaterThan(usual * 2.5);
    sound.follow(moment(102, 40));
    expect(levels().breath.target).toBeLessThanOrEqual(0.3);
  });

  it('snores while the engine says the sleeper snores, and as loudly', () => {
    const { sound, moment, levels } = listening();
    sound.turnOn();
    sound.follow(moment(50, 0.8, 0));
    expect(levels().snore.target).toBe(0);
    sound.follow(moment(50.1, 0.8, 0.4));
    const soft = levels().snore.target;
    sound.follow(moment(50.2, 0.8, 1));
    expect(soft).toBeGreaterThan(0);
    expect(levels().snore.target).toBeCloseTo(soft * 2.5, 9);
  });

  it('is silent while the night is paused, or runs faster than its own speed, or has no sleeper in it', () => {
    const { sound, moment, levels } = listening();
    sound.turnOn();
    for (const quiet of [{ playing: false }, { speed: 30 }, { body: null }] as Partial<Moment>[]) {
      sound.follow(moment(10, 0.9, 0.8));
      expect(levels().breath.target).toBeGreaterThan(0);
      sound.follow(moment(10.1, 0.9, 0.8, quiet));
      expect([quiet, levels().breath.target, levels().snore.target]).toEqual([quiet, 0, 0]);
    }
  });

  it('plays a sound made in the room as the playhead passes it, once, louder for a louder one', () => {
    const { sound, made, moment } = listening([
      { at: 100, loudnessDb: 60 },
      { at: 200, loudnessDb: 80 }
    ]);
    sound.turnOn();
    const knocks = (): number => made[0]!.oscillators.length - 1;
    sound.follow(moment(99.9, 0.5));
    expect(knocks()).toBe(0);
    sound.follow(moment(100.02, 0.5));
    expect(knocks()).toBe(1);
    sound.follow(moment(100.1, 0.5));
    sound.follow(moment(100.2, 0.5));
    expect(knocks()).toBe(1);
    // A jump over the second one plays nothing; nor does going back over the first.
    sound.follow(moment(260, 0.5));
    sound.follow(moment(99, 0.5));
    expect(knocks()).toBe(1);
    // Played up to it, it is heard, and louder than the first.
    sound.follow(moment(199.95, 0.5));
    sound.follow(moment(200.01, 0.5));
    expect(knocks()).toBe(2);
    const [first, second] = [made[0]!.gains[3]!.gain.value, made[0]!.gains[5]!.gain.value];
    expect(second).toBeGreaterThan(first * 5);
    expect(second).toBeLessThanOrEqual(1);
    // Paused on a sound, nothing plays.
    sound.follow(moment(99.9, 0.5));
    sound.follow(moment(100.02, 0.5, 0, { playing: false }));
    expect(knocks()).toBe(2);
  });

  it('turned off is silent at once, and stays so; let go of, it closes', () => {
    const { sound, made, moment, levels } = listening([{ at: 5, loudnessDb: 70 }]);
    sound.turnOn();
    sound.follow(moment(4.9, 0.9, 0.5));
    sound.turnOff();
    expect(sound.on).toBe(false);
    expect(levels().master.value).toBe(0);
    expect(made[0]!.suspended).toBe(1);
    const before = { ...levels().breath };
    sound.follow(moment(5.05, 2, 1));
    expect(levels().breath.target).toBe(before.target);
    expect(made[0]!.oscillators.length).toBe(1);
    sound.dispose();
    expect(made[0]!.closed).toBe(1);
    // After that a press makes a new one.
    sound.turnOn();
    expect(made.length).toBe(2);
  });
});
