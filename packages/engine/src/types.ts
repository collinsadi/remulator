// The engine's public types. A first sketch: each grows with the part of the engine that fills it.
//
// Time is in seconds from lights-out unless a name says otherwise. Severities and traits given as a
// share run from 0 to 1.

import type { PEOPLE } from './species.ts';

export type Seconds = number;

export interface TimeRange {
  from: Seconds;
  to: Seconds;
}

/** Sleep stages by their AASM names. */
export type Stage = (typeof PEOPLE)['stages'][number]['name'];

export type BodyPosition = 'back' | 'left' | 'right' | 'front' | 'upright';

// ---------------------------------------------------------------- the sleeper

export type Sex = 'female' | 'male';
export type HairType = 'straight' | 'wavy' | 'curly' | 'coily';
export type HairStyle = 'shaved' | 'short-crop' | 'loose' | 'braids' | 'cornrows' | 'locs';

/** The traits that change a recording, and only those. */
export interface SleeperProfile {
  /** Years, 18 to 85. */
  age: number;
  sex: Sex;
  headCircumferenceCm: number;
  hair: {
    type: HairType;
    style: HairStyle;
    /** 0 sparse to 1 dense. */
    density: number;
    lengthCm: number;
  };
  neckCm: number;
  bmi: number;
  /** Hours later (positive) or earlier (negative) than the average body clock. */
  chronotypeHours: number;
  sleepNeedHours: number;
  /** How often a dream is recalled on waking, 0 to 1. */
  dreamRecall: number;
  /** How often a dream turns lucid, 0 to 1. */
  lucidFrequency: number;
  /**
   * A whole number that sets this sleeper's own quirks: the exact frequency of their alpha rhythm and
   * spindles, how strong their alpha is, and the like. Two sleepers with the same traits and
   * different signatures differ as two real people of the same age do. Zero if left out.
   */
  signature?: number;
}

// ---------------------------------------------------------------- the night

export interface Room {
  noiseDb: number;
  lightLux: number;
  temperatureC: number;
  mainsHz: 50 | 60;
}

export interface NightSetup {
  /** Clock time of lights-out, as "23:00". */
  bedtime: string;
  /** Clock time of the alarm, as "07:00". */
  alarm: string;
  sleepDebtHours: number;
  startingPosition: BodyPosition;
  room: Room;
  /**
   * True for the fitting room: the sleeper sits awake, eyes open, for as long as the session lasts,
   * and does as asked (eyes open, eyes closed, look left, look right, blink, clench the jaw).
   */
  awake?: boolean;
}

export type ConditionId =
  | 'obstructive-apnea'
  | 'central-apnea'
  | 'insomnia'
  | 'narcolepsy'
  | 'rem-behaviour-disorder'
  | 'periodic-limb-movements'
  | 'bruxism'
  | 'sleepwalking'
  | 'nightmares'
  | 'depression'
  | 'jet-lag';

export interface Condition {
  id: ConditionId;
  /** 0 none to 1 severe. */
  severity: number;
}

export type SubstanceId = 'caffeine' | 'alcohol' | 'cannabis' | 'sleeping-pill' | 'antidepressant' | 'melatonin' | 'withdrawal';

export interface Substance {
  id: SubstanceId;
  dose: number;
  /** Clock time it was taken, as "22:00". */
  takenAt: string;
}

/** Something the visitor drops on the timeline. */
export type UserEventKind =
  | 'sound'
  | 'apnea'
  | 'leg-kick'
  | 'teeth-grinding'
  | 'roll-over'
  | 'sleep-talking'
  | 'awakening'
  // A mask that holds the throat open with air under pressure, put on or taken off: it is worn from then on.
  | 'cpap-on'
  | 'cpap-off'
  // The level of a group of neurons, set from this moment on.
  | 'level'
  // What an awake sleeper can be asked to do, as when a band is being fitted.
  | 'eyes-open'
  | 'eyes-closed'
  | 'look-left'
  | 'look-right'
  | 'blink'
  | 'clench'
  // A question put to the sleeper, as a sound: one who is dreaming lucidly may answer it with the eyes.
  | 'question'
  // A cue of light shone on the closed eyes, or of the band's vibration, from a band that can give one: it
  // may be taken into a dream, and in REM it makes a lucid dream more likely for a while. Neither wakes the
  // sleeper here. A cue of sound is a sound.
  | 'light'
  | 'vibration';

export interface UserEvent {
  kind: UserEventKind;
  at: Seconds;
  /** For a sound. */
  loudnessDb?: number;
  /** For a level: which group, and what its level is from then on. */
  group?: GroupId;
  level?: number;
  /** For a question: its right answer, from 1 to 4, to be given as so many movements of the eyes to the left and back to the right. */
  answer?: number;
}

/** What came of a question put to the sleeper. */
export interface Answer {
  /** When it was put. */
  at: Seconds;
  /** Its right answer. */
  asked: number;
  /** Answered rightly, wrongly, with movements that cannot be read, or not at all. */
  outcome: 'correct' | 'incorrect' | 'unclear' | 'none';
  /** How many times the eyes went to the left and back, where that can be read; null otherwise. */
  given: number | null;
  /** When the answer began; null if there was none. */
  start: Seconds | null;
}

export type CueKind = 'sound' | 'light' | 'vibration';

/** Cues and scheduled awakenings that run by rule rather than by hand. */
export interface Protocol {
  cues: { kind: CueKind; at: Seconds; strength: number }[];
  awakenings: Seconds[];
  /** True if the sleeper was asked before sleep to signal a lucid dream with the eyes: left, right, left, right. */
  signal?: boolean;
  /** A click aimed at each slow oscillation of deep sleep: at its up state, in phase, or at its trough, out of phase. */
  closedLoop?: 'up' | 'down';
}

/** A group of neurons whose level a night can be played with. */
export type GroupId = 'orexin' | 'wake-tone' | 'preoptic' | 'adenosine' | 'clock';

/**
 * The level of each group that is not as it is in a healthy sleeper: none of it (0, as a lesion
 * would leave), as it is (1), twice as much (2). A group that is left out is at 1.
 */
export type Levels = Partial<Record<GroupId, number>>;

export interface NightConfig {
  seed: number;
  sleeper: SleeperProfile;
  night: NightSetup;
  conditions: Condition[];
  substances: Substance[];
  /** The levels of the groups of neurons, from lights-out: a teaching model, which changes the engine's own parameters and nothing else. */
  levels?: Levels;
  protocol?: Protocol;
  /** What the visitor dropped on the timeline, in time order. */
  events: UserEvent[];
}

// ---------------------------------------------------------------- the score

export type EventKind =
  | 'spindle'
  | 'slow-oscillation'
  | 'k-complex'
  | 'vertex-wave'
  | 'sawtooth-wave'
  | 'alpha'
  | 'eye-movement'
  | 'blink'
  | 'arousal'
  | 'awakening'
  | 'breath'
  | 'heartbeat'
  | 'movement'
  | 'position-change'
  | 'apnea'
  | 'hypopnea'
  | 'limb-movement'
  | 'teeth-grinding'
  | 'sleep-talking'
  // The body roused out of deep sleep while the cortex sleeps on: sleepwalking, or a sleep terror.
  | 'partial-arousal'
  | 'cue';

/** One event of the ground truth. */
export interface SleepEvent {
  id: number;
  kind: EventKind;
  start: Seconds;
  duration: Seconds;
  /** The numbers of this kind of event: a frequency, an amplitude, a direction. */
  values: Readonly<Record<string, number>>;
}

export interface Timeline {
  epochSeconds: (typeof PEOPLE)['epoch'];
  /** One stage for each 30-second epoch. */
  stages: readonly Stage[];
  /** For each epoch, the scoring rule that decided its stage. */
  rules: readonly string[];
  /** The slow drivers behind the night, one value a second. */
  drivers: Readonly<Record<string, Float32Array>>;
}

// ---------------------------------------------------------------- the body

/** What the body is doing at one moment. The 3D scene draws exactly this. */
export interface BodyState {
  stage: Stage;
  /** 0 closed to 1 open. */
  eyesOpen: number;
  /** Gaze of each eye, in degrees: right and up are positive. */
  gaze: { left: [number, number]; right: [number, number] };
  /**
   * Where each is in its breath (0 to 1), how deep the breath is (0 to 1), and how full it is at
   * this moment (0 to 1): what a belt round it reads, and what a body that is drawn shows.
   */
  chest: { phase: number; depth: number; full: number };
  abdomen: { phase: number; depth: number; full: number };
  /** Air moving in (positive) or out, in usual breaths a second. None while the throat is closed, whatever the chest does. */
  airflow: number;
  /** 0 closed to 1 open. */
  mouthOpen: number;
  /** Each from 0 to 1. */
  snoring: number;
  jawClench: number;
  browTension: number;
  facialTwitch: number;
  limbMovement: number;
  skinFlush: number;
  /** True while the sleeper wears a mask that gives air under gentle pressure. */
  mask: boolean;
  /** How brightly the band's own light shines on the closed eyes, from 0 (out) to 1: for a few seconds after each cue of light. */
  cueLight: number;
  position: BodyPosition;
  /**
   * Head rotation in degrees, beyond how the head lies in that position: its turn to the sleeper's
   * left, its nod downward, its tilt toward the left shoulder. (One who lies on the front lies with
   * the head turned to the right. That turn is the position's own, and is not counted here.)
   */
  head: [number, number, number];
}

// ---------------------------------------------------------------- the dream layer

/** What a sleeper is living through at a moment of sleep: nothing, an experience whose content would be lost on waking, or one that would be recalled. */
export type Experience = 'none' | 'unrecalled' | 'recalled';

/** What a sleeper woken by a call says of what was going on. Its words are not the engine's: only what it holds. */
export interface DreamReport {
  /** The second they woke, counted from lights-out. */
  at: Seconds;
  /** The stage they were woken from, or W if they were awake already. */
  stage: Stage;
  /** What they say was going on: nothing, a dream they cannot tell, one they can, or, for one awake already, what they were thinking. */
  experience: Experience | 'awake';
  /** For a dream they can tell: how long it is told as, how vivid it was (0 to 1), and whether it is told as something lived through rather than thought. */
  length: 'short' | 'medium' | 'long' | null;
  vivid: number | null;
  story: boolean | null;
  /** For a dream they can tell: whether it was lucid when they woke. */
  lucid: boolean | null;
  /** For a dream they can tell: whether a cue, a sound, a light or a vibration, was taken into it. */
  cue: boolean | null;
}

/** What no recording shows outright, at one moment. */
export interface DreamState {
  /** What the sleeper is living through. Null while awake. */
  experience: Experience | null;
  /** True while a dream is lucid: the sleeper knows that it is a dream. */
  lucid: boolean;
  /** True while a dream holds a cue that was taken into it: woken then, the sleeper would tell of it. */
  cued: boolean;
  /** How far the trace an experience leaves at the back of the head has come, from 0 to 1: it comes and goes over some seconds. */
  trace: number;
}

// ---------------------------------------------------------------- the brain

/**
 * What the cortex is doing at one moment, patch by patch. Each list has one value for each patch
 * of cortex the engine models, in the order of `patches`. It is worked out from the same events
 * the traces are made of, so what a view draws from it is what the electrodes are hearing.
 */
export interface BrainState {
  /** The slow potential of any slow wave passing through: negative in its down state. Microvolts. */
  slow: Float32Array;
  /** How full any spindle is there: its height at this moment. Microvolts. */
  spindle: Float32Array;
  /** The sharp waves of light sleep and the sawtooth waves of REM. Microvolts. */
  sharp: Float32Array;
  /** How strong the alpha rhythm is there, from 0 to about 1. */
  alpha: Float32Array;
  /** The size of the ongoing background there. Microvolts. */
  level: Float32Array;
  /**
   * How far the trace of what is lived has come there, from 0 to 1: at its fullest where a dream leaves
   * the most, at the back of the head, and nothing at the front, or with no dream.
   */
  dream: Float32Array;
  /** Where the eyes point, in degrees: to the sleeper's right, and up. */
  gaze: [number, number];
}

/** One of the patches of cortex the engine models. */
export interface CortexPatch {
  /** The site it lies under, as "F3". */
  name: string;
  /** frontal, central, parietal, occipital or temporal. */
  region: string;
  /** -1 left, 0 midline, 1 right. */
  side: number;
  /** From the centre of the head: +X toward the left ear, +Y up, +Z forward. A unit vector. */
  direction: readonly [number, number, number];
}

// ---------------------------------------------------------------- the lens

export type DeviceId = string;

/** Where a band sits on the head and how tight it is. */
/** How well an electrode touches the head. */
export type ContactState = 'good' | 'fair' | 'poor' | 'off';

/** One electrode's contact with the head at a moment. */
export interface ElectrodeContact {
  /** Where on the head it is: a site such as "AF7". */
  place: string;
  /** Its impedance, in kilohms. */
  kohm: number;
  state: ContactState;
}

/** How a worn device sits on the head. A laboratory's electrodes are glued on, and none of it applies to them. */
export interface FitState {
  /** The size of the band: S, M or L. One made for a smaller head sits tighter. */
  size: string;
  /** Millimetres above the designed position. */
  heightMm: number;
  /** Degrees the band is tilted about the axis through the ears: positive lifts its front and lowers its back. */
  tiltDeg: number;
  /** Degrees the band is turned about the head's upright axis: positive carries its front toward the sleeper's left. */
  turnDeg: number;
  /** 0 loose to 1 tight. */
  tension: number;
}

export interface Lens {
  device: DeviceId;
  fit: FitState;
  room: Room;
  /**
   * Whose clock the samples are counted by. Left out, the night's own: sample i of a channel is
   * taken i / rate seconds into the night, whatever the device. `device` counts them by the
   * device's clock, which runs a little fast or slow, as in the file the device would write.
   */
  clock?: 'night' | 'device';
}

export interface Stream {
  name: string;
  channels: readonly string[];
  /** Samples a second. */
  rate: number;
  unit: string;
  /** One array per channel. */
  data: Float32Array[];
}

/** What a device recorded over a stretch of the night. */
export interface SignalBlock {
  t0: Seconds;
  streams: Stream[];
}

// ---------------------------------------------------------------- a night

export interface Night {
  readonly config: NightConfig;
  readonly duration: Seconds;
  /** Stages for each epoch and the slow drivers. */
  timeline(): Timeline;
  /** The ground truth for a stretch of the night. */
  events(range: TimeRange, kinds?: EventKind[]): SleepEvent[];
  /** What the 3D scene shows at one moment. */
  body(t: Seconds): BodyState;
  /** The patches of cortex, in the order every brain state lists them. */
  readonly patches: readonly CortexPatch[];
  /** What the cortex is doing at one moment. `into`, if given, is filled and returned, so a view can ask every frame. */
  brain(t: Seconds, into?: BrainState): BrainState;
  /** What the sleeper is living through at one moment, and the trace it leaves. */
  dream(t: Seconds): DreamState;
  /** What the sleeper said each time a call woke them, or found them awake, in time order. */
  reports(): DreamReport[];
  /** What came of each question put to the sleeper, in time order. */
  answers(): Answer[];
  /** How well each electrode of a device touches the head at one moment, in the order the device's channels name them. */
  contact(lens: Lens, t: Seconds): ElectrodeContact[];
  /**
   * How a device is worn at a moment: as it was put on, and as far up or down the head as the
   * sleeper's turns have carried it since. A laboratory's electrodes are glued on, and stay.
   */
  wornAt(lens: Lens, t: Seconds): FitState;
  /** What a device records. Changing the lens never re-runs the night. */
  signals(lens: Lens, range: TimeRange): SignalBlock;
  /** A what-if: the same night with one more event. Nothing before the event changes. */
  branch(event: UserEvent): Night;
}
