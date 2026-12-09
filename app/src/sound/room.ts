// What the sleeper's room sounds like, made in the browser from what the engine says of each
// moment: the breath, a snore, the silence of a breath that has stopped and the gasp after it,
// and a sound the visitor makes. Nothing is recorded and nothing is fetched: it is hiss and two
// oscillators, shaped. And nothing sounds until it is asked for: no audio context is made before
// the visitor presses the loudspeaker.

import type { BodyState } from '@remulator/engine';

/** A sound made in the room at a moment of the night. */
export interface RoomCue {
  at: number;
  loudnessDb: number;
}

/** The moment the playhead is at. */
export interface Moment {
  /** Seconds from lights-out. */
  time: number;
  playing: boolean;
  /** Simulated seconds for each real second. */
  speed: number;
  /** What the body is doing, by the engine's account. Null while there is no sleeper to hear. */
  body: Pick<BodyState, 'airflow' | 'snoring'> | null;
  /** The sounds made in the room after one moment of the night and up to another. */
  cues(from: number, to: number): readonly RoomCue[];
}

export interface RoomSound {
  /** True while the room is listened to. */
  readonly on: boolean;
  /** Starts the sound. Only ever called from a press: a browser lets nothing sound before one. */
  turnOn(): void;
  turnOff(): void;
  /** Says where the playhead is. The room is heard while the night runs at its own speed, and is silent otherwise. */
  follow(moment: Moment): void;
  /** Lets go of everything. */
  dispose(): void;
}

/** How loud the whole of it is, and how quickly a level is reached: fast enough to follow a breath, slow enough not to click. */
const MASTER = 0.7;
const SMOOTH = 0.04;
/** The breath: how loud a usual breath's fastest flow is, the loudest a breath gets, and the pitch of the hiss going in and coming out. */
const BREATH = { gain: 0.045, most: 0.3, inHz: 850, outHz: 480 };
/** A snore: the flutter of the throat, its pitch and how loud snoring at its loudest is. */
const SNORE = { hz: 62, gain: 0.45 };
/** A sound in the room: the loudness, in decibels, that is played as loud as the page gets, and the quietest it is played. */
const KNOCK = { fullDb: 85, least: 0.03 };
/** A step of the playhead longer than this is a jump, and what lies between is not played. */
const JUMP = 2;

interface Nodes {
  master: GainNode;
  hiss: AudioBuffer;
  breath: GainNode;
  breathBand: BiquadFilterNode;
  snore: GainNode;
}

export function createRoomSound(makeContext: () => AudioContext = () => new AudioContext()): RoomSound {
  let context: AudioContext | null = null;
  let nodes: Nodes | null = null;
  let on = false;
  let last = Number.NaN;

  function build(made: AudioContext): Nodes {
    const master = made.createGain();
    master.gain.value = 0;
    master.connect(made.destination);

    // Two seconds of hiss, the same every time, played round and round.
    const hiss = made.createBuffer(1, Math.round(made.sampleRate * 2), made.sampleRate);
    const samples = hiss.getChannelData(0);
    let state = 22222;
    for (let n = 0; n < samples.length; n += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      samples[n] = state / 2147483648 - 1;
    }
    const noise = made.createBufferSource();
    noise.buffer = hiss;
    noise.loop = true;

    // The breath: the hiss through a band that sits higher as air goes in than as it comes out.
    const breathBand = made.createBiquadFilter();
    breathBand.type = 'bandpass';
    breathBand.frequency.value = BREATH.outHz;
    breathBand.Q.value = 0.7;
    const breath = made.createGain();
    breath.gain.value = 0;
    noise.connect(breathBand).connect(breath).connect(master);

    // A snore: a throat that flutters, with the rasp of the air it lets through.
    const flutter = made.createOscillator();
    flutter.type = 'sawtooth';
    flutter.frequency.value = SNORE.hz;
    const throat = made.createBiquadFilter();
    throat.type = 'lowpass';
    throat.frequency.value = 320;
    const rasp = made.createBiquadFilter();
    rasp.type = 'bandpass';
    rasp.frequency.value = 220;
    rasp.Q.value = 1.2;
    const snore = made.createGain();
    snore.gain.value = 0;
    flutter.connect(throat).connect(snore).connect(master);
    noise.connect(rasp).connect(snore);

    noise.start();
    flutter.start();
    return { master, hiss, breath, breathBand, snore };
  }

  /** A sound in the room: a thump, and the clap of it. */
  function knock(made: AudioContext, to: Nodes, loudnessDb: number): void {
    const now = made.currentTime;
    const level = Math.min(1, Math.max(KNOCK.least, 10 ** ((loudnessDb - KNOCK.fullDb) / 20)));
    const thump = made.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(95, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    const body = made.createGain();
    body.gain.setValueAtTime(level, now);
    body.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    thump.connect(body).connect(to.master);
    thump.start(now);
    thump.stop(now + 0.5);

    const clap = made.createBufferSource();
    clap.buffer = to.hiss;
    const band = made.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    const edge = made.createGain();
    edge.gain.setValueAtTime(0.5 * level, now);
    edge.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    clap.connect(band).connect(edge).connect(to.master);
    clap.start(now);
    clap.stop(now + 0.12);
  }

  return {
    get on() {
      return on;
    },
    turnOn() {
      context ??= makeContext();
      nodes ??= build(context);
      void context.resume();
      nodes.master.gain.setTargetAtTime(MASTER, context.currentTime, 0.2);
      on = true;
    },
    turnOff() {
      on = false;
      if (!context || !nodes) return;
      nodes.master.gain.setValueAtTime(0, context.currentTime);
      void context.suspend();
    },
    follow({ time, playing, speed, body, cues }) {
      const before = last;
      last = time;
      if (!on || !context || !nodes) return;
      const now = context.currentTime;
      // The room is heard at the night's own speed. Paused or faster, there is nothing true to play.
      const heard = playing && speed === 1 ? body : null;
      const flow = heard ? heard.airflow : 0;
      nodes.breath.gain.setTargetAtTime(Math.min(BREATH.most, BREATH.gain * Math.abs(flow) ** 1.3), now, SMOOTH);
      nodes.breathBand.frequency.setTargetAtTime(flow >= 0 ? BREATH.inHz : BREATH.outHz, now, SMOOTH);
      nodes.snore.gain.setTargetAtTime(heard ? SNORE.gain * heard.snoring : 0, now, SMOOTH);
      // A sound made in the room is heard as the playhead passes it, once: not after a jump, and not going back.
      if (!heard || !(time > before) || time - before > JUMP) return;
      for (const cue of cues(before, time)) if (cue.at > before && cue.at <= time) knock(context, nodes, cue.loudnessDb);
    },
    dispose() {
      on = false;
      void context?.close();
      context = null;
      nodes = null;
    }
  };
}
