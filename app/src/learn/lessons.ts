// The lessons. A lesson does not describe a thing: it goes to it. Each of its steps is a rule
// over the night's own account of itself that finds a moment where the thing is true, with a
// caption that says what to look at, and under it that moment in its own numbers. Nothing here is
// written for a particular night: a step the night has nothing for is left out, and a lesson
// that lacks a step it needs says so.
//
// A lesson is short: three to six steps, one thing to try, the words to know, and two questions
// whose answers are read off the night.

import {
  CATALOGUE,
  HEARD,
  REASONS,
  sizeFor,
  type BodyPosition,
  type Experience,
  type Lens,
  type NightView,
  type SleepEvent,
  type Stage,
  type UserEvent
} from '@remulator/engine';
import { EVENT_NOTES, type MadeKind } from '../explain/notes';
import { plainReason, stageInWords } from '../explain/plain';
import { guidedMoments, type Moment } from '../explain/tour';
import { WORN_AS, firstSetup, hoursInBed, type Setup, type WornAs } from '../session/setup';
import type { View } from '../stage/framing';
import { resistance } from './askable';

/** What the page is set to while a step is on show. The visitor's own choices come back when the lesson is left. */
export interface StepSetting {
  /** The device the night is listened to with. */
  device?: string;
  /** How that device is worn. */
  worn?: WornAs;
  /** The laboratory's rows under the device's own. */
  compare?: boolean;
  /** The head looked through, to the standard sites. */
  through?: boolean;
  /** How long a page of traces is. */
  pageSeconds?: 10 | 30;
}

export interface LessonStep {
  /** What the step is, for the lesson to say which it needs and for a test to tell them apart. */
  id: string;
  /** The second of the night to be at. */
  time: number;
  title: string;
  /** The caption: what to look at. It holds no number of this night's. */
  text: string;
  /** This moment in its own numbers, where it has any. */
  detail?: string;
  /** Where the camera stands for it. */
  view: View;
  with?: StepSetting;
  /** What the caption speaks of, which can be asked about there: the thing, and the words that ask. */
  asks?: readonly [ask: string, words: string];
}

/** A question whose answer is read off the night. It is not marked: the answer is given, with its reason. */
export interface Question {
  text: string;
  choices: readonly string[];
  /** Which of the choices is so. */
  right: number;
  /** Why, in this night's own numbers where it has any. */
  because: string;
}

export interface Lesson {
  id: string;
  /** Its place in the list of lessons. */
  number: number;
  part: PartId;
  title: string;
  /** What whoever takes it will be able to do: each is something its steps show. */
  can: readonly string[];
  /** The steps found in a night, in the order they are shown. */
  steps(view: NightView, lens: Lens): LessonStep[];
  /** The steps without which it is not the lesson: a night that lacks one is not the night for it. */
  needs: readonly string[];
  /** One thing to do with the controls that changes what is seen. */
  try: string;
  /** Words to know: things that can be asked about. */
  words: readonly string[];
  check(view: NightView, lens: Lens): Question[];
  /**
   * The night of the lesson's own, for one whose thing an ordinary night does not have: the first
   * sleeper's ordinary night, as this changes it. Without it, the lesson's night is that night as
   * it is.
   */
  night?(setup: Setup): Setup;
}

export const PARTS = {
  night: 'A night',
  signals: 'The signals',
  lens: 'A band is a lens',
  dreams: 'Dreams'
} as const;
export type PartId = keyof typeof PARTS;

// ---------------------------------------------------------------- finding moments

/** Seconds of the night shown before a moment's event, so that it is seen to arrive. */
const LEAD = 4;
const EPOCH = 30;
/**
 * Where the night is put for something that begins at a second: a little before it, so that it is
 * seen to arrive, and never on the page before the one it is on.
 */
const before = (second: number, page: number = EPOCH): number => Math.max(0, Math.floor(second / page) * page, second - LEAD);
const minutes = (seconds: number): string => {
  const whole = Math.round(seconds / 60);
  if (whole < 60) return `${whole} min`;
  return whole % 60 === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
};
const says = (event: SleepEvent): string => EVENT_NOTES[event.kind as MadeKind].says(event);

/** What a night is searched by: its stages, and its events of a kind from a moment on. */
function searching(view: NightView) {
  const { stages, rules } = view.timeline();
  const end = view.duration;
  const epoch = (stage: Stage, from = 0): number => stages.findIndex((one, index) => index >= from && one === stage);
  const events = (kind: MadeKind, from = 0, to = end): SleepEvent[] => view.events({ from, to }, [kind]);
  const stageAt = (second: number): Stage => stages[Math.min(stages.length - 1, Math.floor(second / EPOCH))] ?? 'W';
  /** The first epoch of sleep: -1 in a night with none. */
  const asleep = stages.findIndex((stage) => stage !== 'W');
  /** The stretches of one stage, each as the epoch it begins at and how many epochs it lasts. */
  const runs = (stage: Stage): { from: number; epochs: number }[] => {
    const found: { from: number; epochs: number }[] = [];
    stages.forEach((one, index) => {
      if (one !== stage) return;
      const last = found.at(-1);
      if (last && last.from + last.epochs === index) last.epochs += 1;
      else found.push({ from: index, epochs: 1 });
    });
    return found;
  };
  /** How many beats a minute the heart makes over a stretch. */
  const heartRate = (from: number, to: number): number | null => {
    const beats = events('heartbeat', from, to);
    if (beats.length < 4) return null;
    const mean = beats.reduce((sum, beat) => sum + (beat.values.rr ?? 1), 0) / beats.length;
    return Math.round(60 / mean);
  };
  return { stages, rules, end, epoch, events, stageAt, asleep, runs, heartRate };
}

/** The kinds of eye movement, as the engine numbers them: a dart of REM sleep, a slow roll as sleep comes, and a turn made awake. */
const EYES = { dart: 0, roll: 1, glance: 3 } as const;

/** The forehead band the lessons on the lens are given with: every sleeper wears the same, so that what is said of it holds. */
const BAND = 'forehead-4';

/** How each electrode of a device touches the head at a moment, in words. */
function touching(view: NightView, lens: Lens, second: number): string {
  return view
    .contact(lens, second)
    .map((one) => `${one.place} ${one.state} (${resistance(one.kohm)})`)
    .join(', ');
}

/** The lens of the band, worn one of the three ways, on the head of the night's sleeper. */
function worn(view: NightView, lens: Lens, way: WornAs): Lens {
  return { ...lens, device: BAND, fit: { size: sizeFor(view.config.sleeper.headCircumferenceCm), ...WORN_AS[way] } };
}

/**
 * A minute of the night at which the band, worn well, touches well at every electrode: dry
 * fabric takes a while to settle on the skin. The first such minute from a moment on, within
 * three hours of it; or that moment, in a night that has none.
 */
function settled(view: NightView, lens: Lens, from: number, end: number): number {
  const well = worn(view, lens, 'well');
  for (let second = from; second < Math.min(end - EPOCH, from + 3 * 3600); second += 60)
    if (view.contact(well, second).every((one) => one.state === 'good')) return second;
  return Math.min(end - EPOCH, from);
}

/** A share of a whole, as a whole number of hundredths. */
const share = (part: number, whole: number): number => (whole > 0 ? Math.round((100 * part) / whole) : 0);

/** Three choices of a length of time about a true one, the true one among them, and which it is. */
function about(seconds: number): { choices: string[]; right: number } {
  const others = [seconds * 0.35, seconds * 2.4].map((one) => minutes(Math.max(60, one)));
  const choices = [minutes(seconds), ...others].sort((a, b) => parseLength(a) - parseLength(b));
  return { choices, right: choices.indexOf(minutes(seconds)) };
}
function parseLength(text: string): number {
  const hours = /(\d+) h/.exec(text);
  const mins = /(\d+) min/.exec(text);
  return Number(hours?.[1] ?? 0) * 60 + Number(mins?.[1] ?? 0);
}

// ---------------------------------------------------------------- the lessons

/** What each moment of the guided night speaks of, which can be asked about there. */
const GUIDE_ASKS: Readonly<Partial<Record<Moment['id'], readonly [string, string]>>> = {
  'lights-out': ['event:alpha', 'What is the alpha rhythm?'],
  'k-complex': ['event:k-complex', 'What is a K-complex?'],
  spindle: ['event:spindle', 'What is a spindle?'],
  deep: ['stage:N3', 'What is deep sleep?'],
  turn: ['event:position-change', 'What does turning over do?'],
  rem: ['stage:R', 'What is REM sleep?']
};

const NIGHT: Lesson = {
  id: 'a-night',
  number: 1,
  part: 'night',
  title: 'A night at a glance',
  can: ['Say what the ribbon along the foot of the page shows.', 'Say when in a night deep sleep comes, and when REM sleep.'],
  steps: (view) =>
    guidedMoments(view).map((moment) => {
      const asks = GUIDE_ASKS[moment.id];
      return { ...moment, ...(asks ? { asks } : {}) };
    }),
  needs: ['lights-out', 'sleep', 'morning'],
  try: 'Play the night at 600 times its speed, and watch the playhead cross the ribbon: sleep goes down into deep sleep and comes back up to REM about every ninety minutes.',
  words: ['stage:W', 'stage:N1', 'stage:N2', 'stage:N3', 'stage:R'],
  check: (view) => {
    const { stages } = searching(view);
    const third = Math.ceil(stages.length / 3);
    const inThirds = (stage: Stage): number[] =>
      [0, 1, 2].map((part) => stages.slice(part * third, (part + 1) * third).filter((one) => one === stage).length);
    const [deep, rem] = [inThirds('N3'), inThirds('R')];
    const most = (counts: number[]): number => counts.indexOf(Math.max(...counts));
    const thirds = ['In its first third', 'In its middle third', 'In its last third'];
    const total = (counts: number[]): number => counts.reduce((sum, one) => sum + one, 0);
    return [
      {
        text: 'When in this night does most of the deep sleep come?',
        choices: thirds,
        right: most(deep),
        because: `${minutes(deep[most(deep)]! * EPOCH)} of this night’s ${minutes(total(deep) * EPOCH)} of deep sleep fall there. Deep sleep is paid off first.`
      },
      {
        text: 'And most of the REM sleep?',
        choices: thirds,
        right: most(rem),
        because: `${minutes(rem[most(rem)]! * EPOCH)} of this night’s ${minutes(total(rem) * EPOCH)} of REM sleep fall there. REM periods lengthen toward morning.`
      }
    ];
  }
};

const AWAKE: Lesson = {
  id: 'awake',
  number: 2,
  part: 'night',
  title: 'Awake',
  can: ['Tell the alpha rhythm of closed eyes when you see it.', 'Tell a blink and a glance from what the brain makes.'],
  steps: (view) => {
    const { events } = searching(view);
    const steps: LessonStep[] = [
      {
        id: 'alpha',
        time: 20,
        title: 'Eyes closed',
        text: 'Awake, with the eyes closed. A steady rhythm fills the back of the head: the alpha rhythm, 8 to 13 waves a second. The laboratory’s O2-M1 listens there.',
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:alpha', 'What is the alpha rhythm?']
      }
    ];
    // The glances of someone awake, in the minutes before sleep or in a stretch of wake after it.
    const glance = events('eye-movement', 40).find((event) => event.values.kind === 3);
    if (glance)
      steps.push({
        id: 'glance',
        time: before(glance.start),
        title: 'A glance',
        text: 'The eyes of someone awake turn quickly, a few times a minute. Each turn is a step in the channels at the front of the head.',
        detail: says(glance),
        view: 'face',
        with: { compare: true },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    const blink = events('blink', 40)[0];
    if (blink)
      steps.push({
        id: 'blink',
        time: before(blink.start, 10),
        title: 'A blink',
        text: 'A blink. The lid slides over the eye, and the front of the head swings: it is the eye that makes this wave, not the brain.',
        detail: says(blink),
        view: 'face',
        with: { pageSeconds: 10 },
        asks: ['event:blink', 'What is a blink in the traces?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['alpha', 'glance'],
  try: 'Go to the fitting room, from the search or from the Band sheet. Say “Close your eyes”, wait, then “Open them”: alpha comes at the back of the head and goes.',
  words: ['stage:W', 'event:alpha', 'event:blink', 'event:eye-movement'],
  check: (view) => {
    const { stages, events } = searching(view);
    const awake = stages.filter((stage) => stage === 'W').length * EPOCH;
    const blinks = events('blink').length;
    return [
      {
        text: 'Where on the head is the alpha rhythm largest?',
        choices: ['At the front', 'Over the centre', 'At the back'],
        right: 2,
        because: 'It is made at the back of the head, over the part of the cortex that sees. A band on the forehead catches little of it.'
      },
      {
        text: 'How long was this sleeper awake in bed, in all?',
        ...about(awake),
        because: `${minutes(awake)} awake, with ${blinks} blinks in that time.`
      }
    ];
  }
};

const FALLING: Lesson = {
  id: 'falling-asleep',
  number: 3,
  part: 'night',
  title: 'Falling asleep',
  can: ['Find the page on which sleep begins.', 'Name two signs that sleep is near.'],
  steps: (view) => {
    const { events, asleep, stages } = searching(view);
    if (asleep < 0) return [];
    const steps: LessonStep[] = [];
    if (asleep > 0)
      steps.push({
        id: 'last-wake',
        time: (asleep - 1) * EPOCH + 2,
        title: 'Still awake',
        text: 'The last page of wake. The alpha rhythm still fills more than half of it: look at the back of the head.',
        view: 'face',
        with: { compare: true }
      });
    steps.push({
      id: 'onset',
      time: asleep * EPOCH + 2,
      title: 'Sleep begins',
      text:
        stages[asleep] === 'N1'
          ? 'The next page. Alpha has faded from more than half of it, and nothing yet marks settled sleep: this is the lightest sleep, N1.'
          : 'The next page. Sleep has come at once, without the lightest stage: this sleeper was very sleepy.',
      detail: `${minutes(asleep * EPOCH)} after lights out.`,
      view: 'face',
      with: { compare: true },
      asks: ['stage:N1', 'What is the lightest sleep?']
    });
    // A slow roll of the eyes on the last page of wake, or after it.
    const roll = events('eye-movement', Math.max(0, (asleep - 1) * EPOCH + 6)).find((event) => event.values.kind === 1);
    if (roll)
      steps.push({
        id: 'roll',
        time: before(roll.start),
        title: 'The eyes roll',
        text: 'The eyes roll slowly from side to side, a few seconds each way. The two channels by the eyes drift apart and back.',
        detail: says(roll),
        view: 'face',
        with: { compare: true },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    const vertex = events('vertex-wave', asleep * EPOCH)[0];
    if (vertex)
      steps.push({
        id: 'vertex',
        time: before(vertex.start, 10),
        title: 'A vertex sharp wave',
        text: 'Brief and sharp, at the top of the head: the laboratory’s C4-M1 shows it best. They come as sleep begins.',
        detail: says(vertex),
        view: 'shoulder',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:vertex-wave', 'What is a vertex sharp wave?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'roll'],
  try: 'In the Night sheet, give the sleeper some hours of sleep owed, and take the lesson again: sleep comes sooner.',
  words: ['stage:N1', 'event:alpha', 'event:eye-movement', 'event:vertex-wave'],
  check: (view) => {
    const { asleep } = searching(view);
    return [
      {
        text: 'How long did this sleeper take to fall asleep?',
        ...about(Math.max(60, asleep * EPOCH)),
        because: `Sleep began ${minutes(asleep * EPOCH)} after lights out.`
      },
      {
        text: 'Which of these says that sleep is near?',
        choices: ['The eyes roll slowly', 'The eyes dart', 'The chin goes slack'],
        right: 0,
        because: 'Slow rolling of the eyes comes as wake gives way to sleep. Darting eyes and a slack chin belong to REM sleep.'
      }
    ];
  }
};

const SETTLED: Lesson = {
  id: 'settled-sleep',
  number: 4,
  part: 'night',
  title: 'Settled sleep',
  can: ['Tell a K-complex from a spindle.', 'Say what begins N2.'],
  steps: (view) => {
    const { events, epoch, stages } = searching(view);
    const light = epoch('N2');
    if (light < 0) return [];
    const steps: LessonStep[] = [];
    // The K-complex or the spindle that begins settled sleep comes on the page before, or at the head of this one.
    const complex = events('k-complex', Math.max(0, (light - 1) * EPOCH))[0];
    if (complex)
      steps.push({
        id: 'k-complex',
        time: before(complex.start, 10),
        title: 'A K-complex',
        text: 'One large slow wave that stands alone: down, then up, in about a second. It is largest at the front of the head.',
        detail: says(complex),
        view: 'shoulder',
        with: { pageSeconds: 10 },
        asks: ['event:k-complex', 'What is a K-complex?']
      });
    steps.push({
      id: 'begins',
      time: light * EPOCH + 2,
      title: 'Settled sleep',
      text: 'With the first K-complex or spindle, settled sleep has begun: N2. More of a night is spent in it than in any other stage.',
      detail: `${share(stages.filter((stage) => stage === 'N2').length, stages.length)} % of this night.`,
      view: 'bed',
      asks: ['stage:N2', 'What is settled sleep?']
    });
    const spindle = events('spindle', Math.max(light * EPOCH, (complex?.start ?? 0) + 20))[0];
    if (spindle)
      steps.push({
        id: 'spindle',
        time: before(spindle.start, 10),
        title: 'A spindle',
        text: 'A short burst of a faster rhythm, 11 to 16 waves a second, that swells and fades. It is largest over the centre of the head: the laboratory’s C4-M1 shows it best.',
        detail: says(spindle),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:spindle', 'What is a spindle?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['k-complex', 'begins', 'spindle'],
  try: 'Find a quiet page of settled sleep and press the bell. A sound in the room is often answered with a K-complex, and the sleeper sleeps on.',
  words: ['stage:N2', 'event:k-complex', 'event:spindle'],
  check: (view) => {
    const { events } = searching(view);
    const [spindles, complexes] = [events('spindle').length, events('k-complex').length];
    return [
      {
        text: 'Which is a burst of faster waves, and which a single large wave?',
        choices: ['A spindle is the burst, a K-complex the single wave', 'A K-complex is the burst, a spindle the single wave'],
        right: 0,
        because: `This night holds ${spindles} spindles and ${complexes} K-complexes.`
      },
      {
        text: 'Where on the head is a spindle largest?',
        choices: ['At the front', 'Over the centre', 'At the back'],
        right: 1,
        because: 'Over the centre of the head, where a band on the forehead has no electrode: it sees a spindle small, or not at all.'
      }
    ];
  }
};

const DEEP: Lesson = {
  id: 'deep-sleep',
  number: 5,
  part: 'night',
  title: 'Deep sleep',
  can: ['Tell deep sleep by its slow waves.', 'Say when in a night it comes.'],
  steps: (view) => {
    const { events, epoch, asleep, stages, runs, heartRate, end } = searching(view);
    const deep = epoch('N3');
    if (deep < 0) return [];
    const steps: LessonStep[] = [
      {
        id: 'first',
        time: deep * EPOCH + 2,
        title: 'Deep sleep',
        text: 'Large slow waves fill a fifth of this page or more: that is the whole rule for deep sleep, N3.',
        detail: `${minutes((deep - Math.max(0, asleep)) * EPOCH)} after sleep began.`,
        view: 'shoulder',
        asks: ['stage:N3', 'What is deep sleep?']
      }
    ];
    // The largest slow wave of the first stretch of deep sleep.
    const first = runs('N3')[0]!;
    const waves = events('slow-oscillation', first.from * EPOCH, (first.from + first.epochs) * EPOCH);
    const largest = waves.reduce<SleepEvent | null>(
      (best, wave) => ((wave.values.amplitude ?? 0) > (best?.values.amplitude ?? 0) ? wave : best),
      null
    );
    if (largest)
      steps.push({
        id: 'largest',
        time: before(largest.start, 10),
        title: 'One slow wave',
        text: 'One slow wave, from trough to peak: great numbers of cortical cells fall silent together and start again. It is largest at the front of the head.',
        detail: says(largest),
        view: 'shoulder',
        with: { pageSeconds: 10 },
        asks: ['event:slow-oscillation', 'What is a slow wave?']
      });
    const [quiet, waking] = [heartRate(deep * EPOCH + 60, deep * EPOCH + 240), heartRate(0, 180)];
    if (quiet !== null && waking !== null)
      steps.push({
        id: 'body',
        time: deep * EPOCH + 60,
        title: 'A quiet body',
        text: 'The body is as quiet as it gets. Watch the chest: breathing is slow and even, and the heart is at its slowest.',
        detail: `${quiet} beats a minute here; ${waking} at lights out.`,
        view: 'bed',
        asks: ['event:heartbeat', 'What does the heart do in sleep?']
      });
    const last = runs('N3').at(-1)!;
    const third = Math.ceil(stages.length / 3);
    const early = stages.slice(0, third).filter((stage) => stage === 'N3').length;
    steps.push({
      id: 'last',
      time: Math.min(end - EPOCH, (last.from + last.epochs) * EPOCH - 28),
      title: 'The last of it',
      text: 'The last deep sleep of the night ends here. Deep sleep is paid off first: most of it comes early.',
      detail: `${minutes(early * EPOCH)} of ${minutes(stages.filter((stage) => stage === 'N3').length * EPOCH)} came in the first third of this night.`,
      view: 'bed'
    });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['first', 'largest'],
  try: 'In the Sleeper sheet, choose the oldest sleeper and take the lesson again: deep sleep thins with the years.',
  words: ['stage:N3', 'event:slow-oscillation', 'unit:uV'],
  check: (view) => {
    const { epoch, asleep, stages } = searching(view);
    const deep = epoch('N3');
    const total = stages.filter((stage) => stage === 'N3').length * EPOCH;
    return [
      {
        text: 'How much of a page must large slow waves fill for it to be deep sleep?',
        choices: ['A fifth', 'A half', 'All of it'],
        right: 0,
        because: 'A fifth of the thirty seconds, or more. Less than that, and the page is settled sleep.'
      },
      {
        text: 'How long after sleep began did deep sleep first come?',
        ...about(Math.max(60, (deep - Math.max(0, asleep)) * EPOCH)),
        because: `${minutes((deep - Math.max(0, asleep)) * EPOCH)} after sleep began. This night holds ${minutes(total)} of it.`
      }
    ];
  }
};

const REM: Lesson = {
  id: 'rem-sleep',
  number: 6,
  part: 'night',
  title: 'REM sleep',
  can: ['Tell REM sleep from wake.', 'Say why the eyes and the chin matter to it.'],
  steps: (view) => {
    const { events, epoch, asleep, runs } = searching(view);
    const dreaming = epoch('R');
    if (dreaming < 0) return [];
    const steps: LessonStep[] = [
      {
        id: 'first',
        time: dreaming * EPOCH + 2,
        title: 'REM sleep',
        text: 'The trace is low and mixed, much as it is awake. What tells this from wake is the chin, which has gone slack: look at the laboratory’s chin row.',
        detail: `${minutes((dreaming - Math.max(0, asleep)) * EPOCH)} after sleep began.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      }
    ];
    const dart = events('eye-movement', dreaming * EPOCH).find((event) => event.values.kind === 0);
    if (dart)
      steps.push({
        id: 'dart',
        time: before(dart.start, 10),
        title: 'The eyes dart',
        text: 'The eyes dart under closed lids: watch the face. The two channels by the eyes swing opposite ways, which is how eyes are told from the brain.',
        detail: says(dart),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    const sawtooth = events('sawtooth-wave', dreaming * EPOCH)[0];
    if (sawtooth)
      steps.push({
        id: 'sawtooth',
        time: before(sawtooth.start, 10),
        title: 'Sawtooth waves',
        text: 'A short run of notched waves over the centre of the head, often just before the eyes move. Only REM sleep has them.',
        detail: says(sawtooth),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:sawtooth-wave', 'What are sawtooth waves?']
      });
    const longest = runs('R').reduce((best, run) => (run.epochs > best.epochs ? run : best));
    steps.push({
      id: 'longest',
      time: longest.from * EPOCH + 2,
      title: 'The longest REM period',
      text: 'REM sleep comes back about every ninety minutes, and each time it lasts longer. This is the longest of the night.',
      detail: `${minutes(longest.epochs * EPOCH)} long, ${minutes((longest.from - Math.max(0, asleep)) * EPOCH)} after sleep began.`,
      view: 'bed'
    });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['first', 'dart'],
  try: 'Press “Next REM” in the transport, again and again: count the REM periods of the night, and see each begin later and last longer.',
  words: ['stage:R', 'event:eye-movement', 'event:sawtooth-wave'],
  check: (view) => {
    const { epoch, asleep, runs } = searching(view);
    const dreaming = epoch('R');
    return [
      {
        text: 'What tells REM sleep from wake, when the brain’s trace looks the same?',
        choices: ['The chin is slack', 'The heart is slow', 'There are spindles'],
        right: 0,
        because: 'In REM sleep the muscles are held slack, the chin with them, while the eyes dart. Awake, the chin is tense.'
      },
      {
        text: 'How long after sleep began did REM sleep first come?',
        ...about(Math.max(60, (dreaming - Math.max(0, asleep)) * EPOCH)),
        because: `${minutes((dreaming - Math.max(0, asleep)) * EPOCH)} after sleep began. This night has ${runs('R').length} stretches of it.`
      }
    ];
  }
};

const STIRRING: Lesson = {
  id: 'stirring',
  number: 7,
  part: 'night',
  title: 'Arousals, awakenings and turning over',
  can: ['Tell an arousal from an awakening.', 'Say what each does to the sleep that follows.'],
  steps: (view) => {
    const { events, asleep, rules, stageAt } = searching(view);
    if (asleep < 0) return [];
    const from = asleep * EPOCH;
    const steps: LessonStep[] = [];
    const arousal = events('arousal', from).find((event) => ['N2', 'N3'].includes(stageAt(event.start)));
    if (arousal)
      steps.push({
        id: 'arousal',
        time: before(arousal.start),
        title: 'An arousal',
        text: 'For a few seconds the trace quickens and the chin tenses: the brain comes close to waking, and sleep goes on.',
        detail: says(arousal),
        view: 'face',
        with: { compare: true },
        asks: ['event:arousal', 'What is an arousal?']
      });
    // A page that is light sleep again because something stirred the sleeper.
    const lighter = rules.findIndex((rule, index) => index > asleep && rule === REASONS[2]);
    if (lighter >= 0)
      steps.push({
        id: 'lighter',
        time: lighter * EPOCH + 2,
        title: 'Lighter for it',
        text: 'What an arousal leaves behind. This page is light sleep again: settled sleep has to begin afresh, with a new K-complex or spindle.',
        view: 'bed',
        asks: ['stage:N1', 'What is the lightest sleep?']
      });
    const awakening = events('awakening', from).find((event) => event.duration >= EPOCH);
    if (awakening)
      steps.push({
        id: 'awakening',
        time: before(awakening.start),
        title: 'An awakening',
        text: 'A stretch of wake in the night. Most are short, and are not remembered in the morning.',
        detail: says(awakening),
        view: 'face',
        asks: ['event:awakening', 'What is an awakening?']
      });
    // A turn that is not the one the awakening began with, where the night has another.
    const turns = events('position-change', from);
    const turn = turns.find((event) => !awakening || Math.abs(event.start - awakening.start) > 2 * EPOCH) ?? turns[0];
    if (turn)
      steps.push({
        id: 'turn',
        time: before(turn.start),
        title: 'Turning over',
        text: 'The sleeper turns to lie another way. Every electrode is knocked, and the traces swing for some seconds: that is the body, not the brain.',
        detail: says(turn),
        view: 'bed',
        asks: ['event:position-change', 'What does turning over do?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['arousal', 'turn'],
  try: 'Press the bell in deep sleep, then in light sleep, then in REM sleep: the same sound does different things, and the line over the traces says which.',
  words: ['event:arousal', 'event:awakening', 'event:position-change', 'event:movement'],
  check: (view) => {
    const { events } = searching(view);
    const [arousals, turns, awakenings] = [events('arousal').length, events('position-change').length, events('awakening').length];
    return [
      {
        text: 'How many times did this sleeper turn over in the night?',
        choices: [`${Math.max(1, Math.round(turns / 4))}`, `${turns}`, `${turns * 5}`],
        right: 1,
        because: `${turns} turns, ${arousals} arousals and ${awakenings} awakenings: an ordinary night is broken more often than it feels.`
      },
      {
        text: 'After an arousal, what is the sleep?',
        choices: ['Lighter for a while', 'Deeper for a while', 'The same'],
        right: 0,
        because: 'An arousal ends settled or deep sleep: the pages after it are light sleep until a new K-complex or spindle comes.'
      }
    ];
  }
};

/** The reasons a lesson on scoring stops at: the rule that scores each of the five stages for the first time. */
const SCORED: readonly number[] = [0, 1, 3, 6, 7];

const SCORING: Lesson = {
  id: 'scoring',
  number: 8,
  part: 'night',
  title: 'How a page is scored',
  can: ['Say what an epoch is.', 'Read the rule a page was scored by.'],
  steps: (view) => {
    const { rules, stages } = searching(view);
    const steps: LessonStep[] = [];
    for (const reason of SCORED) {
      const epoch = rules.indexOf(REASONS[reason]!);
      if (epoch < 0) continue;
      const stage = stages[epoch]!;
      steps.push({
        id: `rule-${reason}`,
        time: epoch * EPOCH + 2,
        title: stageInWords(stage),
        text: plainReason(REASONS[reason]!, EPOCH),
        detail: `Epoch ${epoch + 1}. The rule: ${REASONS[reason]}.`,
        view: stage === 'R' || stage === 'W' ? 'face' : 'shoulder',
        with: { compare: true },
        asks: [`stage:${stage}`, `What is ${stageInWords(stage)}?`]
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: SCORED.map((reason) => `rule-${reason}`),
  try: 'Turn the pages with the arrow keys and read the line over the traces: every page says which rule gave it its stage. “Why this stage?” and “In plain words” turn one into the other.',
  words: ['unit:s', 'control:why', 'control:page'],
  check: (view) => {
    const { stages } = searching(view);
    return [
      {
        text: 'How long is the stretch that is given one stage?',
        choices: ['Ten seconds', 'Thirty seconds', 'A minute'],
        right: 1,
        because: `Thirty seconds: an epoch. This night is ${stages.length} of them.`
      },
      {
        text: 'A page holds twelve seconds of deep sleep’s slow waves and eighteen of quieter trace. What is it scored?',
        choices: ['Deep sleep', 'Settled sleep'],
        right: 0,
        because: 'Deep sleep: twelve seconds is more than a fifth of thirty. The rule asks for a fifth, not for most of the page.'
      }
    ];
  }
};

// ---------------------------------------------------------------- the signals

/** The laboratory, set for the steps that show a row only it has: the heart, the legs, how the sleeper lies. */
const LAB = 'psg';
/** How a sleeper lies, in words. */
const LYING: Readonly<Record<BodyPosition, string>> = {
  back: 'On the back',
  left: 'On the left side',
  right: 'On the right side',
  front: 'Face down',
  upright: 'Sitting up'
};

/** The chin's tone over a stretch, as the height of its trace in microvolts: what the engine holds of it, second by second. */
function toneOver(view: NightView, from: number, to: number): number {
  const tone = view.timeline().drivers.tone!;
  let [sum, n] = [0, 0];
  for (let second = Math.max(0, Math.floor(from)); second < Math.min(tone.length, to); second += 1) {
    sum += tone[second]!;
    n += 1;
  }
  return n > 0 ? sum / n : 0;
}
const microvolts = (value: number): string => `${value.toFixed(1)} µV`;

/** The quickest and the slowest the heart beats over a stretch, in beats a minute: null where it holds too few beats. */
function heartSpan(view: NightView, from: number, to: number): [number, number] | null {
  const beats = view.events({ from, to }, ['heartbeat']);
  if (beats.length < 4) return null;
  const rates = beats.map((beat) => 60 / Math.max(beat.values.rr ?? 1, 0.3));
  return [Math.round(Math.min(...rates)), Math.round(Math.max(...rates))];
}

const CHANNEL: Lesson = {
  id: 'a-channel',
  number: 9,
  part: 'signals',
  title: 'What a channel is',
  can: ['Say what one row of a recording is.', 'Read a wave’s size in microvolts, and which way is up.'],
  steps: (view) => {
    const { events, stageAt, asleep, runs } = searching(view);
    const from = Math.max(0, asleep) * EPOCH;
    const steps: LessonStep[] = [];
    const spindle = events('spindle', from).find((one) => one.values.fast === 1 && stageAt(one.start) === 'N2');
    if (spindle)
      steps.push({
        id: 'channel',
        time: before(spindle.start, 10),
        title: 'Two electrodes',
        text: 'Each row is one channel: the difference in voltage between two electrodes. C4-M1 is C4, over the centre of the head, against M1, on the bone behind the left ear. What both pick up alike cancels out, and what is left is drawn: here, a spindle.',
        detail: says(spindle),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['channel:psg:C4-M1', 'What is C4-M1?']
      });
    const deep = runs('N3')[0];
    const waves = deep ? events('slow-oscillation', deep.from * EPOCH, (deep.from + deep.epochs) * EPOCH) : [];
    const largest = waves.reduce<SleepEvent | null>(
      (best, wave) => ((wave.values.amplitude ?? 0) > (best?.values.amplitude ?? 0) ? wave : best),
      null
    );
    if (largest)
      steps.push({
        id: 'microvolts',
        time: before(largest.start, 10),
        title: 'Microvolts',
        text: 'The rows are drawn in microvolts, millionths of a volt. The slow waves of deep sleep are the largest thing the brain draws: this one, from its trough to its peak.',
        detail: says(largest),
        view: 'shoulder',
        with: { compare: true, pageSeconds: 10 },
        asks: ['unit:uV', 'What is a microvolt?']
      });
    const k = events('k-complex', from).find((one) => stageAt(one.start) === 'N2' && !one.values.evoked);
    if (k)
      steps.push({
        id: 'negative-up',
        time: before(k.start, 10),
        title: 'Negative is up',
        text: 'By a custom older than computers, a sleep recording draws negative up. A K-complex begins with a sharp negative swing, so it rises first and then falls. A tool over the traces turns every row the other way up.',
        detail: says(k),
        view: 'shoulder',
        with: { compare: true, pageSeconds: 10 },
        asks: ['control:polarity', 'Which way is up?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['channel', 'microvolts', 'negative-up'],
  try: 'Press the tool over the traces that turns them the other way up, and watch a K-complex fall first. Then draw the traces larger: the waves grow on the page, and their microvolts stay what they were.',
  words: ['channel:psg:C4-M1', 'unit:uV', 'control:polarity', 'event:k-complex'],
  check: (view) => {
    const { runs, events } = searching(view);
    const deep = runs('N3')[0];
    const waves = deep ? events('slow-oscillation', deep.from * EPOCH, (deep.from + deep.epochs) * EPOCH) : [];
    const largest = Math.round(Math.max(0, ...waves.map((wave) => wave.values.amplitude ?? 0)));
    return [
      {
        text: 'What is one row of a recording?',
        choices: ['What one electrode picks up', 'The difference between two electrodes', 'All the electrodes, added up'],
        right: 1,
        because:
          'The difference between two electrodes, in microvolts: what both pick up alike cancels out. C4-M1 is C4, over the centre of the head, against M1, behind the left ear.'
      },
      {
        text: 'On a sleep recording, which way is a negative swing drawn?',
        choices: ['Up', 'Down'],
        right: 0,
        because: `Up, by an old custom: a K-complex, which begins negative, rises first. The largest slow wave of this night’s first deep sleep was ${largest} µV from trough to peak.`
      }
    ];
  }
};

const THE_EYES: Lesson = {
  id: 'the-eyes',
  number: 10,
  part: 'signals',
  title: 'The eyes',
  can: ['Tell the eyes from the brain in a recording.', 'Name the eyes’ movements of wake, of falling asleep and of REM sleep.'],
  steps: (view) => {
    const { events, stageAt, asleep, epoch } = searching(view);
    const steps: LessonStep[] = [];
    const glance = events('eye-movement', 40).find((event) => event.values.kind === EYES.glance && stageAt(event.start) === 'W');
    if (glance)
      steps.push({
        id: 'glance',
        time: before(glance.start, 10),
        title: 'Two rows, opposite ways',
        text: 'The front of each eye is charged against its back. E1 sits beside the left eye, a little below it, and E2 beside the right, a little above: as the eyes turn, the charge comes nearer one and goes from the other, and the two rows swing opposite ways. A wave of the brain reaches both alike.',
        detail: says(glance),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['channel:psg:E1-M2', 'What is E1-M2?']
      });
    const blink = events('blink', 40).find((event) => stageAt(event.start) === 'W');
    if (blink)
      steps.push({
        id: 'blink',
        time: before(blink.start, 10),
        title: 'A blink',
        text: 'A blink: the lid slides down and the eye turns up under it. It is a large wave at the front of the head and in the rows by the eyes, and it is not the brain.',
        detail: says(blink),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:blink', 'What is a blink in the traces?']
      });
    const roll =
      asleep >= 0
        ? events('eye-movement', Math.max(0, (asleep - 1) * EPOCH + 6)).find((event) => event.values.kind === EYES.roll)
        : undefined;
    if (roll)
      steps.push({
        id: 'roll',
        time: before(roll.start),
        title: 'Slow rolling',
        text: 'As sleep comes, the eyes drift from side to side, each swing taking a second or more. The rows by the eyes rise and fall slowly against each other: wake is giving way.',
        detail: says(roll),
        view: 'face',
        with: { compare: true },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    const rem = epoch('R');
    const dart = rem >= 0 ? events('eye-movement', rem * EPOCH).find((event) => event.values.kind === EYES.dart) : undefined;
    if (dart)
      steps.push({
        id: 'dart',
        time: before(dart.start, 10),
        title: 'Darting',
        text: 'In REM sleep the eyes dart under the lids, quick and in no order: sharp swings, opposite ways in the two rows. They are one of the three signs of REM sleep.',
        detail: says(dart),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['stage:R', 'What is REM sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['glance', 'roll', 'dart'],
  try: 'Go to the fitting room and ask the sitter to look left, then right: the two rows by the eyes swing opposite ways each time, and the rows over the back of the head hardly at all.',
  words: ['channel:psg:E1-M2', 'channel:psg:E2-M2', 'event:eye-movement', 'event:blink'],
  check: (view) => {
    const { events, stageAt } = searching(view);
    const darts = events('eye-movement').filter((event) => event.values.kind === EYES.dart && stageAt(event.start) === 'R').length;
    return [
      {
        text: 'When the eyes turn, why do the two rows by the eyes swing opposite ways?',
        choices: ['Each eye’s charge comes nearer one electrode and goes from the other', 'The brain sends each eye the opposite signal'],
        right: 0,
        because:
          'The front of the eye is charged against its back, and the two electrodes sit on either side of the eyes, one a little below and one a little above. A wave of the brain reaches both alike, and swings them the same way.'
      },
      {
        text: 'Which movements of the eyes belong to REM sleep?',
        choices: ['Slow rolls', 'Quick darts', 'Glances'],
        right: 1,
        because: `Quick darts, in no order. Slow rolls come as sleep begins, and glances are made awake. In this night the eyes darted ${darts} times in REM sleep.`
      }
    ];
  }
};

const THE_CHIN: Lesson = {
  id: 'the-chin',
  number: 11,
  part: 'signals',
  title: 'The chin',
  can: ['Read how tense the muscles are from the chin row.', 'Say why a slack chin marks REM sleep.'],
  steps: (view) => {
    const { epoch, events, stageAt, runs } = searching(view);
    const steps: LessonStep[] = [];
    const page = (index: number): number => index * EPOCH;
    const awake = epoch('W');
    if (awake >= 0)
      steps.push({
        id: 'awake',
        time: page(awake) + 2,
        title: 'Awake',
        text: 'The chin row listens to the muscles under the chin. Awake and at ease they are never quite still: the row is a fine, even fuzz.',
        detail: `${microvolts(toneOver(view, page(awake), page(awake + 1)))} of tone.`,
        view: 'face',
        with: { compare: true },
        asks: ['channel:psg:Chin', 'What is the chin row?']
      });
    const settled = epoch('N2', Math.max(0, epoch('N2')) + 4);
    if (settled >= 0)
      steps.push({
        id: 'settled',
        time: page(settled) + 2,
        title: 'Settled sleep',
        text: 'In settled sleep the muscles ease: the fuzz thins, and the chin row is quieter than awake.',
        detail: `${microvolts(toneOver(view, page(settled), page(settled + 1)))} of tone.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N2', 'What is settled sleep?']
      });
    const rem = runs('R').find((run) => run.epochs >= 3)?.from ?? -1;
    if (rem >= 0)
      steps.push({
        id: 'rem',
        time: page(rem + 1) + 2,
        title: 'Slack',
        text: 'In REM sleep the chin goes slack, the lowest of the night: the body is held still while the brain is busy and the eyes dart. A slack chin is one of the three signs of REM sleep.',
        detail: `${microvolts(toneOver(view, page(rem + 1), page(rem + 2)))} of tone.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    const arousal =
      events('arousal', Math.max(0, rem) * EPOCH).find((event) => stageAt(event.start) === 'R') ??
      events('arousal').find((event) => stageAt(event.start) !== 'W');
    if (arousal)
      steps.push({
        id: 'arousal',
        time: before(arousal.start, 10),
        title: 'An arousal',
        text: 'An arousal: for a few seconds the brain comes close to waking, and the chin tenses with it. In REM sleep, the chin is how a scorer tells one.',
        detail: says(arousal),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:arousal', 'What is an arousal?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['awake', 'rem', 'arousal'],
  try: 'In settled sleep, open the plus of the transport and choose “Teeth grinding”: the chin row fills with a burst about once a second.',
  words: ['channel:psg:Chin', 'stage:R', 'event:arousal'],
  check: (view) => {
    const { epoch, runs } = searching(view);
    const [awake, rem] = [epoch('W'), runs('R').find((run) => run.epochs >= 3)?.from ?? -1];
    const [tense, slack] = [
      awake >= 0 ? toneOver(view, awake * EPOCH, (awake + 1) * EPOCH) : 0,
      rem >= 0 ? toneOver(view, (rem + 1) * EPOCH, (rem + 2) * EPOCH) : 0
    ];
    return [
      {
        text: 'When is the chin most slack?',
        choices: ['In deep sleep', 'In REM sleep', 'Awake'],
        right: 1,
        because: `In REM sleep, when the body is held still. In this night: ${microvolts(slack)} of tone in REM sleep, against ${microvolts(tense)} awake.`
      },
      {
        text: 'What does the chin do in an arousal?',
        choices: ['It tenses', 'It goes slack'],
        right: 0,
        because:
          'It tenses for a few seconds, with the brain. In REM sleep, where the brain’s own trace is already busy, that is how a scorer tells an arousal.'
      }
    ];
  }
};

const THE_HEART: Lesson = {
  id: 'the-heart',
  number: 12,
  part: 'signals',
  title: 'The heart',
  can: ['Find the beats in the ECG.', 'Say how the heart’s rate changes through a night.'],
  steps: (view) => {
    const { epoch, events, heartRate, runs } = searching(view);
    const steps: LessonStep[] = [];
    const beat = events('heartbeat', 60)[0];
    const waking = heartRate(0, 180);
    if (beat)
      steps.push({
        id: 'beat',
        time: before(beat.start, 10),
        title: 'A beat',
        text: 'The ECG row, from two electrodes on the chest: each tall spike is a beat, as the heart’s main chambers squeeze. The laboratory counts the time from one to the next.',
        detail: says(beat),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['channel:psg:ECG', 'What is the ECG?']
      });
    const deep = runs('N3')[0];
    const quiet = deep ? heartRate(deep.from * EPOCH + 60, deep.from * EPOCH + 180) : null;
    if (deep && quiet !== null)
      steps.push({
        id: 'deep',
        time: deep.from * EPOCH + 60,
        title: 'Slowest in deep sleep',
        text: 'In deep sleep the heart is at its slowest of the night, and beats evenly.',
        detail: `${quiet} beats a minute here${waking !== null ? `; ${waking} at lights out` : ''}.`,
        view: 'bed',
        with: { device: LAB },
        asks: ['event:heartbeat', 'What does the heart do in sleep?']
      });
    const rem = runs('R').find((run) => run.epochs >= 4);
    const span = rem ? heartSpan(view, (rem.from + 1) * EPOCH, (rem.from + 3) * EPOCH) : null;
    if (rem && span)
      steps.push({
        id: 'rem',
        time: (rem.from + 1) * EPOCH + 2,
        title: 'Uneven in REM sleep',
        text: 'In REM sleep the heart quickens and wanders from beat to beat, as the brain is busy.',
        detail: `From ${span[0]} to ${span[1]} beats a minute over this minute.`,
        view: 'bed',
        with: { device: LAB },
        asks: ['stage:R', 'What is REM sleep?']
      });
    const asleep = epoch('N2');
    const arousal = events('arousal', Math.max(0, asleep) * EPOCH).find((event) => event.duration >= 5);
    if (arousal) {
      const [ahead, during] = [heartRate(arousal.start - 30, arousal.start), heartRate(arousal.start, arousal.start + 20)];
      steps.push({
        id: 'arousal',
        time: before(arousal.start, 10),
        title: 'An arousal quickens it',
        text: 'With an arousal the heart quickens for a few beats, and settles again as sleep goes on.',
        detail: ahead !== null && during !== null ? `${ahead} beats a minute before it; ${during} with it.` : says(arousal),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['event:arousal', 'What is an arousal?']
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['beat', 'deep', 'rem'],
  try: 'In the Band sheet choose the sleep laboratory, then in deep sleep choose “Wake the sleeper” from the plus of the transport: in the ECG row, the heart quickens as they wake.',
  words: ['channel:psg:ECG', 'event:heartbeat', 'stage:N3'],
  check: (view) => {
    const { heartRate, runs } = searching(view);
    const deep = runs('N3')[0];
    const [quiet, waking] = [deep ? heartRate(deep.from * EPOCH + 60, deep.from * EPOCH + 180) : null, heartRate(0, 180)];
    return [
      {
        text: 'When in a night is the heart slowest?',
        choices: ['In deep sleep', 'In REM sleep', 'Awake, at lights out'],
        right: 0,
        because: `In deep sleep, and evenly.${quiet !== null && waking !== null ? ` In this night, ${quiet} beats a minute in its first deep sleep, against ${waking} at lights out.` : ''}`
      },
      {
        text: 'What does each tall spike of the ECG row mark?',
        choices: ['A beat of the heart', 'A breath', 'A movement of the eyes'],
        right: 0,
        because: 'A beat: the main chambers of the heart squeeze. The time from one spike to the next gives the rate.'
      }
    ];
  }
};

const THE_BODY: Lesson = {
  id: 'the-body',
  number: 13,
  part: 'signals',
  title: 'The body',
  can: ['Tell a turn of the body from the brain in the traces.', 'Read how the sleeper lies from the laboratory’s rows.'],
  steps: (view) => {
    const { events, asleep } = searching(view);
    const from = Math.max(0, asleep) * EPOCH;
    const steps: LessonStep[] = [];
    const turn = events('position-change', from)[0];
    if (turn)
      steps.push({
        id: 'turn',
        time: before(turn.start, 10),
        title: 'Turning over',
        text: 'The sleeper turns over. The laboratory’s Position row, from a sensor on the chest, steps to the new way of lying; every electrode on the head is knocked, and the rows swing for some seconds.',
        detail: says(turn),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['event:position-change', 'What is turning over?']
      });
    // How the sleeper lies, by the engine's numbers: 0 is on the back.
    const lying = view.body(2).position;
    steps.push({
      id: 'lying',
      time: 2,
      title: 'How the sleeper lies',
      text: 'Lights out, with the sleep laboratory. Its Position row, from a sensor on the chest, says how the sleeper lies: on the back, on either side, face down or sitting up. It holds while they lie still.',
      detail: `${LYING[lying]}.`,
      view: 'bed',
      with: { device: LAB },
      asks: ['channel:psg:Position', 'What is the position row?']
    });
    const onBack = events('position-change', from).find((event) => event.values.to === 0 && event.start !== turn?.start);
    if (onBack)
      steps.push({
        id: 'back',
        time: before(onBack.start, 10),
        title: 'Onto the back',
        text: 'A turn onto the back. Lying so, the tongue and the soft palate fall back, and the throat closes more easily: snoring is louder, and in sleep apnea the breath stops more often. A laboratory reads it off the Position row.',
        detail: says(onBack),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['event:position-change', 'What is turning over?']
      });
    const leg = events('limb-movement', from)[0];
    if (leg)
      steps.push({
        id: 'leg',
        time: before(leg.start, 10),
        title: 'A leg',
        text: 'A leg twitches. The laboratory’s two Leg rows listen to a muscle on each shin, and one of them bursts.',
        detail: says(leg),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['event:limb-movement', 'What is a leg movement?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['lying', 'turn'],
  try: 'Choose “Roll over” from the plus of the transport: the rows on the head swing; with the sleep laboratory as the band, its Position row steps as well.',
  words: ['event:position-change', 'channel:psg:Position', 'event:limb-movement'],
  check: (view) => {
    const turns = searching(view).events('position-change').length;
    return [
      {
        text: 'What does turning over do to the rows on the head?',
        choices: ['They swing for some seconds, as the electrodes are knocked', 'Nothing: the head does not move'],
        right: 0,
        because: 'Every electrode is knocked, and the rows swing for some seconds. It is the body, not the brain: a scorer reads past it.'
      },
      {
        text: 'Which of the laboratory’s rows says how the sleeper lies?',
        choices: ['Position', 'Chest', 'Snore'],
        right: 0,
        because: `Position, from a sensor on the chest: it steps at each turn. In this night the sleeper turned over ${turns} times.`
      }
    ];
  }
};

// ---------------------------------------------------------------- a band is a lens

const COVERS: Lesson = {
  id: 'what-a-band-covers',
  number: 14,
  part: 'lens',
  title: 'What each band covers',
  can: ['Say where each kind of band listens.', 'Say why two bands show the same night differently.'],
  steps: (view) => {
    const { events, epoch } = searching(view);
    const light = epoch('N2');
    if (light < 0) return [];
    // One moment for all of them: a spindle some minutes into settled sleep.
    const spindle = events('spindle', light * EPOCH + 300)[0] ?? events('spindle', light * EPOCH)[0];
    const time = before(spindle?.start ?? light * EPOCH + 300, 10);
    return CATALOGUE.map((device) => {
      const head = device.channels.filter((channel) => channel.kind === 'head' && channel.plus && channel.minus);
      const places = [...new Set(head.map((channel) => channel.plus!))];
      const against = [...new Set(head.map((channel) => channel.minus!))];
      return {
        id: `device-${device.id}`,
        time,
        title: device.name,
        text: device.about,
        detail: `Listens at ${places.join(', ')}, each against ${against.join(' or ')}.`,
        view: 'face' as const,
        with: { device: device.id, through: true, pageSeconds: 10 as const },
        asks: [`device:${device.id}`, 'What are its electrodes?'] as const
      };
    });
  },
  needs: CATALOGUE.map((device) => `device-${device.id}`),
  try: 'Open the Band sheet and choose each band in turn while the night stands still: the night does not change, only what is picked up of it.',
  words: CATALOGUE.map((device) => `device:${device.id}`),
  check: () => {
    const back = CATALOGUE.filter((device) =>
      device.channels.some((channel) => /^(O|PO)/.test(channel.plus ?? '') || /^(O|PO)/.test(channel.minus ?? ''))
    );
    const front = CATALOGUE.find((device) => device.id === BAND)!;
    return [
      {
        text: 'When the band is changed, what changes?',
        choices: ['The night itself', 'Only what is picked up of the night'],
        right: 1,
        because: 'The sleeper sleeps the same night whatever listens. A band is a lens: it shows a part, from where it sits.'
      },
      {
        text: 'Which of these listens at the back of the head?',
        choices: [front.name, back.find((device) => device.id !== 'psg')?.name ?? back[0]!.name],
        right: 1,
        because: `${back.map((device) => device.name).join('; ')}. The back of the head is where the alpha rhythm of closed eyes is.`
      }
    ];
  }
};

const SEES: Lesson = {
  id: 'what-a-forehead-band-sees',
  number: 15,
  part: 'lens',
  title: 'What a forehead band sees well',
  can: ['Name three things a forehead band shows as well as a laboratory does.'],
  steps: (view) => {
    const { events, epoch, runs } = searching(view);
    const steps: LessonStep[] = [];
    const set: StepSetting = { device: BAND, compare: true, pageSeconds: 10 };
    const deep = runs('N3')[0];
    if (deep) {
      const waves = events('slow-oscillation', deep.from * EPOCH, (deep.from + deep.epochs) * EPOCH);
      const largest = waves.reduce<SleepEvent | null>(
        (best, wave) => ((wave.values.amplitude ?? 0) > (best?.values.amplitude ?? 0) ? wave : best),
        null
      );
      if (largest)
        steps.push({
          id: 'slow-wave',
          time: before(largest.start, 10),
          title: 'Slow waves',
          text: 'Slow waves are largest at the front of the head, which is where this band sits. Its rows carry them as large as the laboratory’s F4-M1 under them.',
          detail: says(largest),
          view: 'shoulder',
          with: set,
          asks: ['event:slow-oscillation', 'What is a slow wave?']
        });
    }
    const light = epoch('N2');
    const complex = light >= 0 ? events('k-complex', light * EPOCH)[0] : undefined;
    if (complex)
      steps.push({
        id: 'k-complex',
        time: before(complex.start, 10),
        title: 'K-complexes',
        text: 'A K-complex is a wave of the front of the head too. The band shows it whole.',
        detail: says(complex),
        view: 'shoulder',
        with: set,
        asks: ['event:k-complex', 'What is a K-complex?']
      });
    const dreaming = epoch('R');
    const dart = dreaming >= 0 ? events('eye-movement', dreaming * EPOCH).find((event) => event.values.kind === 0) : undefined;
    if (dart)
      steps.push({
        id: 'eyes',
        time: before(dart.start, 10),
        title: 'The eyes',
        text: 'The eyes are just under the band. Every dart of REM sleep swings its two front rows, as it does the laboratory’s eye channels.',
        detail: says(dart),
        view: 'face',
        with: set,
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['slow-wave', 'k-complex', 'eyes'],
  try: 'Stay on a page of deep sleep and press “Compare with the sleep laboratory” off and on: the band’s rows hold their own.',
  words: [`device:${BAND}`, `channel:${BAND}:AF7`, `channel:${BAND}:AF8`, 'control:compare'],
  check: () => [
    {
      text: 'Why does a forehead band show slow waves so well?',
      choices: ['They are largest at the front of the head', 'Its electrodes are better', 'It filters everything else out'],
      right: 0,
      because: 'A band shows what is large where it sits. Slow waves and K-complexes are largest at the front of the head.'
    },
    {
      text: 'Which of these does a forehead band show well?',
      choices: ['The darting eyes of REM sleep', 'The alpha rhythm of closed eyes', 'The slack chin of REM sleep'],
      right: 0,
      because: 'The eyes are just under it. Alpha is at the back of the head, and the chin is a muscle it has no electrode on.'
    }
  ]
};

const MISSES: Lesson = {
  id: 'what-a-forehead-band-misses',
  number: 16,
  part: 'lens',
  title: 'What it sees badly, or not at all',
  can: ['Name three things a forehead band misses, and say why.'],
  steps: (view) => {
    const { events, epoch } = searching(view);
    const set: StepSetting = { device: BAND, compare: true };
    const steps: LessonStep[] = [
      {
        id: 'alpha',
        time: 20,
        title: 'Alpha',
        text: 'Awake with the eyes closed. The laboratory’s O2-M1, at the back of the head, carries the alpha rhythm. On the forehead it is faint.',
        view: 'face',
        with: { ...set, pageSeconds: 10 },
        asks: ['event:alpha', 'What is the alpha rhythm?']
      }
    ];
    const light = epoch('N2');
    const spindle = light >= 0 ? events('spindle', light * EPOCH).find((event) => event.values.fast) : undefined;
    if (spindle)
      steps.push({
        id: 'spindle',
        time: before(spindle.start, 10),
        title: 'A fast spindle',
        text: 'A spindle of the faster kind is largest over the centre of the head: plain on the laboratory’s C4-M1, small on the forehead.',
        detail: says(spindle),
        view: 'face',
        with: { ...set, pageSeconds: 10 },
        asks: ['event:spindle', 'What is a spindle?']
      });
    const dreaming = epoch('R');
    if (dreaming >= 0)
      steps.push({
        id: 'chin',
        time: dreaming * EPOCH + 2,
        title: 'The chin',
        text: 'REM sleep is told from wake by the chin, which goes slack: see the laboratory’s chin row. This band has no electrode there, and has to tell REM by the eyes alone.',
        view: 'face',
        with: set,
        asks: ['channel:psg:Chin', 'What does the chin channel show?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['alpha', 'spindle', 'chin'],
  try: 'On a page with a spindle, look only at the band’s rows and try to find it. Then look at C4-M1.',
  words: ['channel:psg:O2-M1', 'channel:psg:C4-M1', 'channel:psg:Chin', 'event:spindle'],
  check: (view) => {
    const { events } = searching(view);
    const all = events('spindle');
    const fast = all.filter((event) => event.values.fast).length;
    return [
      {
        text: 'Why is the alpha rhythm faint on a forehead band?',
        choices: ['It is made at the back of the head', 'It is too slow', 'The band filters it out'],
        right: 0,
        because: 'The alpha rhythm is largest at the back of the head, and little of it reaches the forehead.'
      },
      {
        text: 'Which spindles does the forehead see best?',
        choices: ['The slower kind, largest at the front', 'The faster kind, largest over the centre'],
        right: 0,
        because: `Of this night’s ${all.length} spindles, ${fast} are of the faster kind, largest over the centre, and ${all.length - fast} of the slower kind, largest at the front.`
      }
    ];
  }
};

const CONTACT: Lesson = {
  id: 'contact',
  number: 17,
  part: 'lens',
  title: 'Contact',
  can: ['Tell good contact from poor by the traces.', 'Say what loosening a band does.'],
  steps: (view, lens) => {
    const { epoch, end } = searching(view);
    const light = epoch('N2');
    if (light < 0) return [];
    const time = settled(view, lens, light * EPOCH + 600, end);
    const ways: readonly [WornAs, string, string][] = [
      ['well', 'Worn well', 'The band as it was designed to sit. Each electrode touches the skin, and the traces are what the head makes.'],
      ['loose', 'A little loose', 'The same minute, with the band loosened. The traces carry more noise, and some hum from the mains.'],
      [
        'badly',
        'Worn badly',
        'The same minute again: loose, high on the head and tilted back, so that the front electrodes ride into the hair. The traces wander and hum.'
      ]
    ];
    const steps: LessonStep[] = ways.map(([way, title, text]) => ({
      id: way,
      time,
      title,
      text,
      detail: touching(view, worn(view, lens, way), time),
      view: 'face',
      with: { device: BAND, worn: way, pageSeconds: 10 },
      asks: ['unit:kohm', 'What is a kilohm?']
    }));
    // A minute in which an electrode of a badly worn band has lifted off, if the night has one.
    const bad = worn(view, lens, 'badly');
    for (let second = time + 60; second < end - EPOCH; second += 60) {
      if (!view.contact(bad, second).some((one) => one.state === 'off')) continue;
      steps.push({
        id: 'off',
        time: second,
        title: 'An electrode off',
        text: 'Worn badly, an electrode has lifted off the skin. Its row is flat or pinned at the edge until it touches again: nothing in it is the brain.',
        detail: touching(view, bad, second),
        view: 'face',
        with: { device: BAND, worn: 'badly' },
        asks: ['contact:off', 'What does “off” mean?']
      });
      break;
    }
    return steps;
  },
  needs: ['well', 'loose', 'badly'],
  try: 'Go to the fitting room and take hold of the band on the head: pull it up into the hair, and watch the mark of each electrode change.',
  words: ['contact:good', 'contact:fair', 'contact:poor', 'contact:off', 'unit:kohm'],
  check: (view, lens) => {
    const { epoch, end } = searching(view);
    const time = settled(view, lens, Math.max(0, epoch('N2')) * EPOCH + 600, end);
    const mean = (way: WornAs): number => {
      const all = view.contact(worn(view, lens, way), time);
      return all.reduce((sum, one) => sum + one.kohm, 0) / Math.max(1, all.length);
    };
    return [
      {
        text: 'A lower number of kilohms is…',
        choices: ['Better contact', 'Worse contact'],
        right: 0,
        because: `It is how much the join resists the signal. In this minute the band’s electrodes average ${resistance(mean('well'))} worn well, and ${resistance(mean('badly'))} worn badly.`
      },
      {
        text: 'What does a loose band add to the traces?',
        choices: ['Noise and mains hum', 'Larger slow waves', 'More spindles'],
        right: 0,
        because: 'An electrode that barely touches picks up less of the head and more of the room. The brain makes what it made.'
      }
    ];
  }
};

const NOT_BRAIN: Lesson = {
  id: 'not-the-brain',
  number: 18,
  part: 'lens',
  title: 'What is not the brain',
  can: ['Tell a blink, a movement and mains hum from what the brain makes.'],
  steps: (view) => {
    const { events, asleep, epoch, end } = searching(view);
    const from = Math.max(0, asleep) * EPOCH;
    const steps: LessonStep[] = [];
    const blink = events('blink')[0];
    if (blink)
      steps.push({
        id: 'blink',
        time: before(blink.start, 10),
        title: 'A blink',
        text: 'A large wave at the front of the head, and none of it the brain’s: the lid slides over the eye, which is charged like a small battery.',
        detail: says(blink),
        view: 'face',
        with: { device: BAND, pageSeconds: 10 },
        asks: ['event:blink', 'What is a blink in the traces?']
      });
    // (A night may hold no movement apart from its turns: the step is there when it does.)
    const movement = events('movement', from)[0];
    if (movement)
      steps.push({
        id: 'movement',
        time: before(movement.start),
        title: 'A movement',
        text: 'The body shifts without turning over. Every electrode is knocked at once, and every row swings together: the brain does not do that.',
        detail: says(movement),
        view: 'bed',
        with: { device: BAND },
        asks: ['event:movement', 'What does a movement do?']
      });
    const turn = events('position-change', from)[0];
    if (turn)
      steps.push({
        id: 'turn',
        time: before(turn.start),
        title: 'Turning over',
        text: 'A turn of the whole body. The traces swing for some seconds, and a band can shift on the head: its contact may be different afterwards.',
        detail: says(turn),
        view: 'bed',
        with: { device: BAND },
        asks: ['event:position-change', 'What does turning over do?']
      });
    const light = epoch('N2');
    if (light >= 0) {
      steps.push({
        id: 'drift',
        time: Math.min(end - 2 * EPOCH, light * EPOCH + 570),
        title: 'A line that wanders',
        text: 'With the band a little loose, a row drifts slowly up and down: it is the skin under the electrode. A slow wave is over in a second or two; this takes many.',
        view: 'face',
        with: { device: BAND, worn: 'loose' },
        asks: ['contact:fair', 'What does “fair” contact mean?']
      });
      steps.push({
        id: 'hum',
        time: Math.min(end - EPOCH, light * EPOCH + 600),
        title: 'Mains hum',
        text: 'With the band worn badly, a fine even ripple rides on every row: the wiring of the room, at the frequency of the mains. A good contact keeps it out.',
        detail: `${view.config.night.room.mainsHz} waves a second in this room.`,
        view: 'face',
        with: { device: BAND, worn: 'badly', pageSeconds: 10 },
        asks: ['unit:Hz', 'What is a hertz?']
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['turn', 'drift', 'hum'],
  try: 'On the page with mains hum, set the band to “Worn well” in the Band sheet: the ripple goes, and the brain’s own trace is left.',
  words: ['event:blink', 'event:movement', 'event:position-change', 'unit:Hz'],
  check: (view) => {
    const { events } = searching(view);
    return [
      {
        text: 'Every row swings at the same moment. What is it most likely to be?',
        choices: ['The body moving', 'A slow wave', 'A spindle'],
        right: 0,
        because: `A movement knocks every electrode at once; what the brain makes is larger in one place than another. In this night the sleeper turned over ${events('position-change').length} times.`
      },
      {
        text: 'A fine, even ripple on every row is…',
        choices: ['A fast rhythm of the brain', 'Hum from the mains'],
        right: 1,
        because: `The mains, at ${view.config.night.room.mainsHz} waves a second: far steadier than anything the brain makes, and gone when the contact is good.`
      }
    ];
  }
};

const STAGING: Lesson = {
  id: 'staging-from-a-band',
  number: 19,
  part: 'lens',
  title: 'Staging from a band',
  can: ['Say which stages a forehead band tells well, and which it has to guess at.'],
  steps: (view) => {
    const { epoch, asleep } = searching(view);
    const set: StepSetting = { device: BAND, compare: true };
    const steps: LessonStep[] = [];
    const deep = epoch('N3');
    if (deep >= 0)
      steps.push({
        id: 'deep',
        time: deep * EPOCH + 2,
        title: 'Deep sleep: told well',
        text: 'Deep sleep is told by slow waves, which are largest where this band sits. From the forehead alone this page is plainly deep sleep.',
        view: 'shoulder',
        with: set,
        asks: ['stage:N3', 'What is deep sleep?']
      });
    const dreaming = epoch('R');
    if (dreaming >= 0)
      steps.push({
        id: 'rem',
        time: dreaming * EPOCH + 32,
        title: 'REM sleep: by the eyes alone',
        text: 'A laboratory tells REM sleep by a slack chin and darting eyes. This band has the eyes and not the chin: it has half of the evidence.',
        view: 'face',
        with: set,
        asks: ['stage:R', 'What is REM sleep?']
      });
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: (asleep - 1) * EPOCH + 2,
        title: 'Falling asleep: hard to see',
        text: 'Sleep begins when alpha fades at the back of the head, where this band does not listen. Wake and the lightest sleep are the two it is most likely to mix up.',
        view: 'face',
        with: set,
        asks: ['stage:N1', 'What is the lightest sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['deep', 'rem', 'onset'],
  try: 'Cover the laboratory’s rows with a hand, turn the pages about sleep onset, and say which page sleep begins on. Then read the line over the traces.',
  words: ['stage:N1', 'stage:N3', 'stage:R', 'channel:psg:Chin'],
  check: () => [
    {
      text: 'Which stage is a forehead band best placed to tell?',
      choices: ['Deep sleep', 'The lightest sleep', 'Wake with the eyes closed'],
      right: 0,
      because: 'Deep sleep is told by slow waves at the front of the head. The other two are told apart by alpha, at the back.'
    },
    {
      text: 'What does it lack for telling REM sleep?',
      choices: ['The chin', 'The eyes', 'The heart'],
      right: 0,
      because: 'A slack chin is one of the two signs of REM sleep. The band has the other: the eyes.'
    }
  ]
};

// ---------------------------------------------------------------- dreams

/** Seconds between the moments a night is searched at for what is lived: the engine draws it in slots of ten, from the start of the night. */
const SLOT = 10;

/** What a night is searched by for its dreams: what is lived at a moment, for how long, and where a dream turns lucid. */
function dreamSearching(view: NightView) {
  const { stageAt, end } = searching(view);
  const lived = (second: number): Experience | null => view.dream(second).experience;
  /** The first moment, from one on, by which a stage and what is lived in it have held for so many seconds: -1 in a night with none. */
  const find = (stage: Stage, what: Experience, seconds: number, from = 0): number => {
    for (let second = from + seconds; second < end - EPOCH; second += SLOT) {
      let held = true;
      for (let at = second - seconds; held && at <= second; at += SLOT) held = stageAt(at) === stage && lived(at) === what;
      if (held) return second;
    }
    return -1;
  };
  /** How long what is lived at a moment has been lived, back to where it began, up to half an hour. */
  const since = (second: number): number => {
    const what = lived(second);
    let at = second;
    while (at > 0 && second - at < 1800 && lived(at - 1) === what) at -= 1;
    return second - at;
  };
  /** The first second, from one on, at which a dream is lucid: -1 in a night with none. A dream turns lucid at the start of a slot. */
  const lucidFrom = (from = 0): number => {
    for (let second = Math.ceil(from / SLOT) * SLOT; second < end; second += SLOT) {
      if (!view.dream(second).lucid) continue;
      while (second > from && view.dream(second - 1).lucid) second -= 1;
      return second;
    }
    return -1;
  };
  /** The start of the page of thirty seconds a moment is on. */
  const page = (second: number): number => Math.floor(second / EPOCH) * EPOCH;
  return { find, since, lucidFrom, page };
}

/** Of all the moments of a stage in a night, the share that hold a dream the sleeper could tell. */
function toldShare(view: NightView, stage: Stage): number {
  let [told, all] = [0, 0];
  view.timeline().stages.forEach((one, index) => {
    if (one !== stage) return;
    for (let second = index * EPOCH; second < (index + 1) * EPOCH; second += SLOT) {
      all += 1;
      if (view.dream(second).experience === 'recalled') told += 1;
    }
  });
  return share(told, all);
}

/** A length of time from its start, in words: under a minute is said as such. */
const into = (seconds: number): string => (seconds < 60 ? 'less than a minute' : minutes(seconds));

const DREAMS_WHERE: Lesson = {
  id: 'where-dreams-are',
  number: 23,
  part: 'dreams',
  title: 'Where dreams are',
  can: ['Say in which stages of sleep a sleeper dreams.', 'Say what the traces can and cannot tell of a dream.'],
  steps: (view) => {
    const { stageAt } = searching(view);
    const { find, since, page } = dreamSearching(view);
    const steps: LessonStep[] = [];
    const rem = find('R', 'recalled', 60);
    if (rem >= 0) {
      steps.push({
        id: 'rem-dream',
        time: page(rem),
        title: 'A dream in REM sleep',
        text: 'Woken now, the sleeper would tell a dream: most of REM sleep holds one, often long and like a story. Nothing on the page says so outright. A dream leaves a little less slow activity at the back of the head, too little to see on one page: the Dreams sheet reads it over many.',
        detail: `In truth: a dream they could tell, ${into(since(page(rem)))} into it.`,
        view: 'face',
        with: { compare: true },
        asks: ['control:dreams', 'What is a dream, here?']
      });
      steps.push({
        id: 'band',
        time: page(rem),
        title: 'Through a band',
        text: 'The same dream, through a band on the forehead. It has no electrode at the back of the head, where a dream leaves its mark: it cannot tell this page from one with no dream in it.',
        view: 'face',
        with: { device: BAND },
        asks: [`device:${BAND}`, 'What does this band cover?']
      });
    }
    const settled = find('N2', 'recalled', 60);
    if (settled >= 0)
      steps.push({
        id: 'nrem-dream',
        time: page(settled),
        title: 'A dream in settled sleep',
        text: 'Dreams are not only in REM sleep. Woken from settled sleep, as here, a sleeper tells one a little over half the time: often shorter, and less like a story.',
        detail: `In truth: a dream they could tell, ${into(since(page(settled)))} into it.`,
        view: 'bed',
        with: { compare: true },
        asks: ['stage:N2', 'What is settled sleep?']
      });
    // Nothing at all is said most often from deep sleep; a night with little of it has nothing in settled sleep too.
    const blank = [find('N3', 'none', 60), find('N2', 'none', 60)].find((second) => second >= 0);
    if (blank !== undefined) {
      const deep = stageAt(blank) === 'N3';
      steps.push({
        id: 'no-dream',
        time: page(blank),
        title: 'Nothing at all',
        text: 'Woken here, the sleeper would say there was nothing: no dream at all. That is said most often from deep sleep, and even there only about two times in five.',
        detail: `In truth: nothing, for ${into(since(page(blank)))}.`,
        view: 'shoulder',
        with: { compare: true },
        asks: deep ? ['stage:N3', 'What is deep sleep?'] : ['stage:N2', 'What is settled sleep?']
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['rem-dream', 'nrem-dream', 'no-dream'],
  try: 'Open Dreams from the dock and press Wake and ask in REM sleep, then again in deep sleep. Whether they tell a dream is the engine’s; the words of it are invented, and say so.',
  words: ['control:dreams', 'stage:R', 'stage:N3', `device:${BAND}`],
  check: (view) => [
    {
      text: 'Woken from REM sleep, how often does a sleeper tell a dream?',
      choices: ['About one time in five', 'About half the time', 'About four times in five'],
      right: 2,
      because: `About four times in five, over the twenty studies the engine is drawn from. In this night, ${toldShare(view, 'R')} % of REM sleep held a dream the sleeper could have told.`
    },
    {
      text: 'Can a band on the forehead tell whether the sleeper is dreaming?',
      choices: ['Yes, from its slow waves', 'No: it has no electrode at the back of the head'],
      right: 1,
      because:
        'No. A dream leaves a little less slow activity at the back of the head, and a band on the forehead has no electrode there. Even where there is one, it is a matter of odds over many pages, never of one.'
    }
  ]
};

/**
 * How ready to know a dream for what it is the sleeper of the lesson on a lucid signal is: about as
 * ready as the people of the study that first put questions to lucid dreamers, who were chosen for
 * it and had a lucid dream in about one night of REM sleep in four. The lesson's night holds one.
 */
const LUCID_READY = 0.3;
/** Seconds that hold the whole of a signal from its first turn: five turns, each under half a second from the last. */
const SIGNAL_SPAN = 5;

const SIGNAL: Lesson = {
  id: 'lucid-signal',
  number: 24,
  part: 'dreams',
  title: 'A lucid signal',
  can: ['Say how a lucid dreamer tells the laboratory that they know they are dreaming.', 'Find the signal in the eye channels.'],
  steps: (view) => {
    const { events, stageAt } = searching(view);
    const { lucidFrom } = dreamSearching(view);
    const onset = lucidFrom();
    if (onset < 0) return [];
    const steps: LessonStep[] = [
      {
        id: 'lucid',
        time: onset,
        title: 'A dream turns lucid',
        text: 'Before sleep, this sleeper was asked to signal with the eyes when they know they are dreaming, as the people of studies of lucid dreams are. Here, in REM sleep, they come to know it. Nothing in the traces marks the moment: only what they do next.',
        detail: `${minutes(onset)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      }
    ];
    // Turns of the eyes made on purpose, in a dream that is lucid, are the signal.
    const signal = events('eye-movement', onset).find((event) => event.values.kind === EYES.glance && view.dream(event.start).lucid);
    if (signal) {
      const turns = events('eye-movement', signal.start, signal.start + SIGNAL_SPAN).filter((event) => event.values.kind === EYES.glance);
      const last = turns.at(-1)!;
      const widest = Math.max(...turns.map((turn) => Math.abs(turn.values.dx ?? 0)));
      steps.push({
        id: 'signal',
        time: before(signal.start, 10),
        title: 'The signal',
        text: 'Left, right, left, right, and back, as was agreed: the eyes swing on purpose, as far as they go, wider than the darting of REM sleep and in a set order. The two channels by the eyes swing opposite ways at each, and the eyes move under the lids.',
        detail: `${turns.length} turns of the eyes, the widest ${Math.round(widest)}°, in ${(last.start + last.duration - signal.start).toFixed(1)} s.`,
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
      steps.push({
        id: 'band',
        time: before(signal.start, 10),
        title: 'Through a band',
        text: 'The same signal, through the band on the forehead. Two of its electrodes sit above the eyes, one to each side, and the signal is plain in them: this is how a band at home can be told of a lucid dream.',
        view: 'face',
        with: { device: BAND, pageSeconds: 10 },
        asks: [`device:${BAND}`, 'What does this band cover?']
      });
    }
    // The darting of REM sleep that goes on after it, which a signal is told from.
    const dart = signal
      ? events('eye-movement', signal.start + SIGNAL_SPAN, signal.start + 20 * 60).find(
          (event) => event.values.kind === EYES.dart && stageAt(event.start) === 'R'
        )
      : undefined;
    if (dart)
      steps.push({
        id: 'dart',
        time: before(dart.start, 10),
        title: 'Not a signal',
        text: 'The eyes dart on under the lids, as in all REM sleep: quick, small and in no order. A signal is told from them by its size and its order.',
        detail: says(dart),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['lucid', 'signal'],
  try: 'Open Dreams and, under Lucid dreams and cues, ask a sleeper to signal and put a question while a dream is lucid: an answer is given with the eyes, left and back as many times.',
  words: ['control:dreams', 'stage:R', 'event:eye-movement', `device:${BAND}`],
  check: (view) => {
    const onset = dreamSearching(view).lucidFrom();
    return [
      {
        text: 'How does a lucid dreamer tell the laboratory that they know they are dreaming?',
        choices: ['They move the eyes left and right, as agreed', 'They wake and say so', 'They clench the jaw'],
        right: 0,
        because: `With the eyes. In REM sleep the body is held still and the eyes are not, so an agreed swing left and right is a message.${onset >= 0 ? ` In this night the dream turned lucid ${minutes(onset)} after lights out.` : ''}`
      },
      {
        text: 'Why can a band on the forehead read the signal?',
        choices: ['Its electrodes are near the eyes', 'It reads the back of the head'],
        right: 0,
        because:
          'Its electrodes are near the eyes. Each eye is charged, front against back, and as it turns the charge swings across the forehead: the same reason every recording on the forehead shows the eyes.'
      }
    ];
  },
  night: (setup) => ({ ...setup, profile: { ...setup.profile, lucidFrequency: LUCID_READY }, signal: true })
};

/**
 * The sounds of the lesson on a cue: as soft as a cue of sound given from the Dreams sheet, every so many
 * minutes, from so long after lights out until so long before the alarm.
 */
const SOFTLY = { db: 40, everyMinutes: 8, fromMinutes: 45, stopMinutes: 20 };

const CUE: Lesson = {
  id: 'a-cue',
  number: 25,
  part: 'dreams',
  title: 'A cue in the night',
  can: ['Say what a sound does to a sleeper, by how deep the sleep is.', 'Say how a sound can come into a dream unseen.'],
  steps: (view) => {
    const { events, stageAt } = searching(view);
    const [first, ...cues] = events('cue');
    if (!first) return [];
    // The first sound says what the night holds. Where it comes in deep sleep and stirs nothing, it shows that as well.
    const intro = `In this night the same soft sound comes every ${SOFTLY.everyMinutes} minutes, as in studies that cue sleepers. What each one does depends on the sleep it comes in, and on chance.`;
    const still = (cue: SleepEvent): boolean => cue.values.outcome === HEARD.nothing && stageAt(cue.start) === 'N3';
    const steps: LessonStep[] = [
      still(first)
        ? {
            id: 'unstirred',
            time: before(first.start),
            title: 'A sound in the room',
            text: `${intro} This one comes in deep sleep, and nothing that can be seen changes: deep sleep is the hardest to rouse from.`,
            detail: says(first),
            view: 'shoulder',
            with: { compare: true },
            asks: ['stage:N3', 'What is deep sleep?']
          }
        : {
            id: 'sounds',
            time: before(first.start),
            title: 'A sound in the room',
            text: intro,
            detail: says(first),
            view: 'bed',
            with: { compare: true },
            asks: ['event:cue', 'What is a sound, here?']
          }
    ];
    const answered = cues.find((cue) => cue.values.outcome === HEARD.kComplex);
    if (answered)
      steps.push({
        id: 'k-complex',
        time: before(answered.start),
        title: 'Answered with a K-complex',
        text: 'A sound like the others, in settled sleep. The brain answers this one with a single large slow wave, a K-complex, and the sleeper sleeps on.',
        detail: says(answered),
        view: 'shoulder',
        with: { compare: true },
        asks: ['event:k-complex', 'What is a K-complex?']
      });
    const unstirred = still(first) ? undefined : cues.find(still);
    if (unstirred)
      steps.push({
        id: 'unstirred',
        time: before(unstirred.start),
        title: 'Not a stir',
        text: 'A sound like the others, in deep sleep: nothing that can be seen changes. Deep sleep is the hardest to rouse from.',
        detail: says(unstirred),
        view: 'shoulder',
        with: { compare: true },
        asks: ['stage:N3', 'What is deep sleep?']
      });
    const roused = cues.find((cue) => cue.values.outcome === HEARD.arousal || cue.values.outcome === HEARD.awakening);
    if (roused)
      steps.push({
        id: 'roused',
        time: before(roused.start),
        title: 'Roused',
        text: 'A sound like the others, at a lighter moment: this one rouses the sleeper.',
        detail: says(roused),
        view: 'face',
        with: { compare: true },
        asks: ['event:arousal', 'What is an arousal?']
      });
    const taken = cues.find((cue) => stageAt(cue.start) === 'R' && tookIn(view, cue));
    if (taken)
      steps.push({
        id: 'into-dream',
        time: before(taken.start),
        title: 'Into the dream',
        text: 'A sound like the others, in REM sleep. The traces show nothing of it and the sleeper sleeps on, but the dream has taken it in: woken now, they would tell of it.',
        detail: `${says(taken)} In truth: the dream holds it from here.`,
        view: 'face',
        with: { compare: true },
        asks: ['control:dreams', 'What is a dream, here?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['k-complex', 'unstirred', 'into-dream'],
  try: 'Open Dreams and give a cue in REM sleep, then press Wake and ask a little later: now and then the sleeper says the cue came into the dream.',
  words: ['event:cue', 'event:k-complex', 'stage:N3', 'control:dreams'],
  check: (view) => {
    const cues = searching(view).events('cue');
    const count = (...outcomes: number[]): number => cues.filter((cue) => outcomes.includes(cue.values.outcome ?? -1)).length;
    const did = [
      [count(HEARD.kComplex), 'were answered with a K-complex'],
      [count(HEARD.arousal, HEARD.awakening), 'roused the sleeper'],
      [count(HEARD.awake), 'came while they were awake'],
      [count(HEARD.nothing), 'changed nothing that can be seen']
    ] as const;
    const said = did.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
    const listed = said.length > 1 ? `${said.slice(0, -1).join(', ')}, and ${said.at(-1)}` : said.join('');
    const taken = cues.filter((cue) => tookIn(view, cue)).length;
    return [
      {
        text: 'Every sound in this night was the same. What decided what each one did?',
        choices: ['How deep the sleep was when it came', 'Nothing: it was chance alone'],
        right: 0,
        because: `How deep the sleep was, and chance besides. Of ${cues.length} sounds, ${listed}.`
      },
      {
        text: 'Can the traces show that a sound came into a dream?',
        choices: ['Yes: as a K-complex', 'No: only the sleeper can say so'],
        right: 1,
        because: `No: only what the sleeper says on waking tells it. In this night ${taken} of the sounds came into a dream, and nothing in the traces marks which.`
      }
    ];
  },
  night: (setup) => {
    const events: UserEvent[] = [];
    const last = hoursInBed(setup.night) * 3600 - SOFTLY.stopMinutes * 60;
    for (let at = SOFTLY.fromMinutes * 60; at <= last; at += SOFTLY.everyMinutes * 60)
      events.push({ kind: 'sound', at, loudnessDb: SOFTLY.db });
    return { ...setup, events };
  }
};

/** True where a cue was taken into the dream it came in: the dream holds one from that second, and did not the second before. */
function tookIn(view: NightView, cue: SleepEvent): boolean {
  return view.dream(cue.start).cued && !view.dream(cue.start - 1).cued;
}

/**
 * The night a lesson is taken in where the visitor's own does not serve: the first sleeper's ordinary
 * night, which a test holds to have all that every lesson shows, as the lesson changes it. The band
 * and how it is worn stay the visitor's; nothing else of their night comes in.
 */
export function ownNightOf(lesson: Lesson | null, visitor: Setup): Setup {
  const first: Setup = { ...firstSetup(), deviceId: visitor.deviceId, fit: visitor.fit };
  return lesson?.night ? lesson.night(first) : first;
}

/** The lessons, in their order. One on scoring a stretch of night joins them with the scoring it needs. */
export const LESSONS: readonly Lesson[] = [
  NIGHT,
  AWAKE,
  FALLING,
  SETTLED,
  DEEP,
  REM,
  STIRRING,
  SCORING,
  CHANNEL,
  THE_EYES,
  THE_CHIN,
  THE_HEART,
  THE_BODY,
  COVERS,
  SEES,
  MISSES,
  CONTACT,
  NOT_BRAIN,
  STAGING,
  DREAMS_WHERE,
  SIGNAL,
  CUE
];

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((lesson) => lesson.id === id);
}

/** The steps a lesson needs that a night does not have: empty where the night is one for the lesson. */
export function lacking(lesson: Lesson, steps: readonly LessonStep[]): string[] {
  return lesson.needs.filter((id) => !steps.some((step) => step.id === id));
}
