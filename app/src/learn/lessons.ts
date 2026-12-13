// The lessons. A lesson does not describe a thing: it goes to it. Each of its steps is a rule
// over the night's own account of itself that finds a moment where the thing is true, with a
// caption that says what to look at, and under it that moment in its own numbers. Nothing here is
// written for a particular night: a step the night has nothing for is left out, and a lesson
// that lacks a step it needs says so.
//
// A lesson is short: three to six steps, one thing to try, the words to know, and two questions
// whose answers are read off the night.

import {
  APNEA,
  CATALOGUE,
  GROUPS,
  HEARD,
  PEOPLE,
  REASONS,
  TEACHING_MODEL,
  parameters,
  sizeFor,
  type Condition,
  type ConditionId,
  type BodyPosition,
  type Experience,
  type GroupId,
  type Lens,
  type NightView,
  type SleepEvent,
  type Stage,
  type SubstanceId,
  type UserEvent
} from '@remulator/engine';
import { EVENT_NOTES, type MadeKind } from '../explain/notes';
import { plainReason, stageInWords } from '../explain/plain';
import { guidedMoments, type Moment } from '../explain/tour';
import { WORN_AS, firstSetup, hoursInBed, withGroup, type Setup, type WornAs } from '../session/setup';
import { CONDITION_WORDS, NOT_A_DIAGNOSIS, SUBSTANCE_WORDS, doseWords, severityWord } from '../sheets/given';
import { STOPS } from '../sheets/neurons';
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
  /** The pages a lesson ends by asking to be scored, where it does: from the first, up to the one after the last. */
  score?(view: NightView): { from: number; to: number };
}

export const PARTS = {
  night: 'A night',
  signals: 'The signals',
  lens: 'A band is a lens',
  given: 'Breathing, conditions and substances',
  dreams: 'Dreams',
  score: 'Score it yourself',
  switch: 'How sleep is switched'
} as const;
export type PartId = keyof typeof PARTS;

// ---------------------------------------------------------------- finding moments

/** Seconds of the night shown before a moment's event, so that it is seen to arrive. */
const LEAD = 4;
const EPOCH = PEOPLE.epoch;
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
  const rates = beats.map((beat) => 60 / Math.max(beat.values.rr ?? 1, PEOPLE.shortestBeat));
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

// ---------------------------------------------------------------- breathing, conditions and substances

/** A name as it reads inside a sentence: its first letter small, unless it begins with an abbreviation. */
const inSentence = (name: string): string => (/^[A-Z]{2}/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));

/** The first sleeper's ordinary night with one condition, as severe as is said from 0 to 1. */
const withCondition =
  (id: ConditionId, severity: number) =>
  (setup: Setup): Setup => ({ ...setup, conditions: [{ id, severity }] });

/** The first sleeper's ordinary night after so much of something taken, at the time the Night sheet takes it at; with a condition too, where one is given. */
const withTaken =
  (id: SubstanceId, dose: number, condition?: Condition) =>
  (setup: Setup): Setup => ({
    ...setup,
    conditions: condition ? [condition] : [],
    substances: [{ id, dose, takenAt: SUBSTANCE_WORDS.find((one) => one.id === id)!.at }]
  });

/** The first step of a lesson in a night given a condition: lights out, the condition, how severe, and what it does. */
function withIt(view: NightView): LessonStep {
  const [given] = view.config.conditions;
  const words = CONDITION_WORDS.find((one) => one.id === given?.id)!;
  return {
    id: 'lights-out',
    time: 2,
    title: 'Lights out',
    text: `This lesson’s night is the first sleeper’s, with ${inSentence(words.name)}. ${words.does}`,
    detail: `Set to ${severityWord(given!.severity)}. ${NOT_A_DIAGNOSIS}`,
    view: 'bed'
  };
}

/** The first step of a lesson in a night after something taken: lights out, what was taken, how much and when, and what it does. */
function afterIt(view: NightView, text: string): LessonStep {
  const [taken] = view.config.substances;
  const words = SUBSTANCE_WORDS.find((one) => one.id === taken?.id)!;
  const condition = view.config.conditions[0];
  const also = condition
    ? ` With ${inSentence(CONDITION_WORDS.find((one) => one.id === condition.id)!.name)}, set to ${severityWord(condition.severity)}. ${NOT_A_DIAGNOSIS}`
    : '';
  return {
    id: 'lights-out',
    time: 2,
    title: 'Lights out',
    text: `${text} ${words.does}`,
    detail: `${doseWords(words, taken!.dose)}${words.daily ? '' : ` at ${taken!.takenAt}`}.${also}`,
    view: 'bed'
  };
}

/** Events of some kinds an hour of sleep. */
function perHourOfSleep(view: NightView, kinds: MadeKind[]): number {
  const slept = view.timeline().stages.filter((stage) => stage !== 'W').length * EPOCH;
  const found = kinds.reduce((sum, kind) => sum + searching(view).events(kind).length, 0);
  return slept > 0 ? found / (slept / 3600) : 0;
}

/** Three counts about a true one, the true one among them, and which it is. */
function around(value: number): { choices: string[]; right: number } {
  const n = Math.max(0, Math.round(value));
  const all = (n < 3 ? [n, n + 4, n + 12] : [Math.round(n / 3), n, n * 3]).sort((a, b) => a - b).map(String);
  return { choices: all, right: all.indexOf(String(n)) };
}

/** The stretches of wake after sleep began, the longest first, each as its first second and its length in seconds. */
function wakeAfterOnset(view: NightView): { from: number; seconds: number }[] {
  const { runs, asleep } = searching(view);
  return runs('W')
    .filter((run) => asleep >= 0 && run.from > asleep)
    .map((run) => ({ from: run.from * EPOCH, seconds: run.epochs * EPOCH }))
    .sort((a, b) => b.seconds - a.seconds || a.from - b.from);
}

/** Seconds awake after sleep began, in the first half of the night and in the second. */
function halves(view: NightView): [number, number] {
  const half = view.duration / 2;
  const wake = wakeAfterOnset(view);
  const sum = (some: typeof wake): number => some.reduce((all, one) => all + one.seconds, 0);
  return [sum(wake.filter((one) => one.from < half)), sum(wake.filter((one) => one.from >= half))];
}

/** The longest stretch of sleep with no page awake in it, from a moment on, as its first second and its length in seconds. */
function longestSleep(view: NightView, from = 0): { from: number; seconds: number } | null {
  const { stages } = view.timeline();
  let [best, start] = [null as { from: number; seconds: number } | null, -1];
  stages.forEach((stage, index) => {
    if (index * EPOCH < from) return;
    if (stage !== 'W' && start < 0) start = index;
    if ((stage === 'W' || index === stages.length - 1) && start >= 0) {
      const last = stage === 'W' ? index : index + 1;
      if (!best || (last - start) * EPOCH > best.seconds) best = { from: start * EPOCH, seconds: (last - start) * EPOCH };
      start = -1;
    }
  });
  return best;
}

/** REM sleep as a share of a night's sleep, in hundredths. */
function remShare(view: NightView): number {
  const { stages } = view.timeline();
  return share(stages.filter((stage) => stage === 'R').length, stages.filter((stage) => stage !== 'W').length);
}

/** From the first epoch of sleep to the first epoch of REM sleep, in seconds: -1 in a night without both. */
function remLatency(view: NightView): number {
  const { asleep, epoch } = searching(view);
  const rem = epoch('R');
  return asleep >= 0 && rem >= 0 ? (rem - asleep) * EPOCH : -1;
}

/** Hours on the clock from one time of day to the next time the clock reads another. */
function hoursFrom(from: string, to: string): number {
  const hours = (clock: string): number => {
    const [h, m] = clock.split(':').map(Number);
    return (h ?? 0) + (m ?? 0) / 60;
  };
  return (((hours(to) - hours(from)) % 24) + 24) % 24;
}

/** The leg movements of a night that come in series: four or more, each 5 to 90 seconds after the one before, as a scorer counts them. */
function legSeries(view: NightView): SleepEvent[][] {
  const series: SleepEvent[][] = [];
  let run: SleepEvent[] = [];
  for (const leg of searching(view).events('limb-movement')) {
    const last = run.at(-1);
    const gap = last ? leg.start - last.start : 0;
    if (last && gap >= 5 && gap <= 90) run.push(leg);
    else {
      if (run.length >= 4) series.push(run);
      run = [leg];
    }
  }
  if (run.length >= 4) series.push(run);
  return series;
}

/**
 * The first moment of REM sleep at which the chin holds twice its slack level or more for three
 * seconds, and that level: slack is what it gives most of the time in REM sleep, the lowest fifth.
 * Nothing, in a night with no such moment.
 */
function heldTone(view: NightView): { at: number; slack: number } | null {
  const { stageAt, end } = searching(view);
  const tone = view.timeline().drivers.tone!;
  const last = Math.min(end, tone.length);
  const rem: number[] = [];
  for (let second = 0; second < last; second += 1) if (stageAt(second) === 'R') rem.push(tone[second]!);
  if (rem.length === 0) return null;
  const slack = [...rem].sort((a, b) => a - b)[Math.floor(rem.length / 5)]!;
  for (let second = 0; second + 3 <= last; second += 1) {
    let held = true;
    for (let at = second; held && at < second + 3; at += 1) held = stageAt(at) === 'R' && tone[at]! >= 2 * slack;
    if (held) return { at: second, slack };
  }
  return null;
}

/** The awakenings of a night that come straight out of REM sleep: the page before each is REM. */
function outOfRem(view: NightView): SleepEvent[] {
  const { events, stageAt } = searching(view);
  return events('awakening').filter((event) => event.start >= EPOCH && stageAt(event.start - EPOCH) === 'R');
}

/** In words, how a step of a lesson in a night given something should be looked at again with nothing given. */
const SIDE_BY_SIDE = 'then open Side by side from its More: the same night with nothing given, beside it';

const BREATHING: Lesson = {
  id: 'breathing',
  number: 20,
  part: 'given',
  title: 'Breathing',
  can: [
    'Read the air, the effort and the oxygen in the laboratory’s rows.',
    'Follow an obstructive apnoea from its first breath to the breath that ends it.'
  ],
  steps: (view) => {
    const { events, stageAt, asleep } = searching(view);
    const from = Math.max(0, asleep) * EPOCH;
    const steps: LessonStep[] = [withIt(view)];
    const stopped = [...events('apnea'), ...events('hypopnea')];
    const quiet = (second: number): boolean =>
      stopped.every((event) => event.start > second + 60 || event.start + event.duration < second - 60);
    const breath = events('breath', from).find((one) => stageAt(one.start) === 'N2' && quiet(one.start));
    if (breath)
      steps.push({
        id: 'breath',
        time: before(breath.start),
        title: 'Breathing in sleep',
        text: 'The laboratory’s rows for breathing: the air at the nose and mouth, two belts round the chest and the abdomen, and the oxygen in the blood, read at a fingertip. Between the events of the night the air and the belts rise and fall together, a breath every few seconds.',
        detail: says(breath),
        view: 'bed',
        with: { device: LAB },
        asks: ['channel:psg:Airflow', 'What is the airflow row?']
      });
    const apnea = events('apnea', from).find((event) => event.values.kind === APNEA.obstructive && event.values.aroused === 1);
    if (apnea) {
      steps.push({
        id: 'apnea',
        time: before(apnea.start),
        title: 'The throat closes',
        text: 'An obstructive apnoea. The throat closes and the air stops: the airflow row goes flat. The belts go on, the chest and the abdomen pulling against the closed throat, often the opposite way from each other.',
        detail: says(apnea),
        view: 'bed',
        with: { device: LAB },
        asks: ['event:apnea', 'What is an apnoea?']
      });
      steps.push({
        id: 'gasp',
        time: before(apnea.start + apnea.duration, 10),
        title: 'The breath that ends it',
        text: 'An arousal opens the throat: a deep breath, and sleep goes on. The oxygen is lowest some seconds later, the time blood takes from the lungs to the fingertip.',
        detail: (apnea.values.fall ?? 0) >= 1 ? `The oxygen fell by ${Math.round(apnea.values.fall ?? 0)} %.` : 'An arousal ended it.',
        view: 'face',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['channel:psg:SpO2', 'What is the oxygen row?']
      });
    }
    const hypopnea = events('hypopnea', apnea ? apnea.start + apnea.duration : from)[0];
    if (hypopnea)
      steps.push({
        id: 'hypopnea',
        time: before(hypopnea.start),
        title: 'Less air',
        text: 'A hypopnoea: the throat narrows and the air falls by a third or more, for ten seconds or longer, and the oxygen falls or an arousal comes. A scorer counts it with the apnoeas.',
        detail: says(hypopnea),
        view: 'bed',
        with: { device: LAB },
        asks: ['event:hypopnea', 'What is a hypopnoea?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['breath', 'apnea', 'gasp'],
  try: 'Back in your own night, with the sleep laboratory as the band, choose “A breath that stops” from the plus of the transport: the airflow row goes flat, and the belts go on.',
  words: ['event:apnea', 'event:hypopnea', 'channel:psg:SpO2', 'channel:psg:Chest'],
  check: (view) => {
    const index = perHourOfSleep(view, ['apnea', 'hypopnea']);
    return [
      {
        text: 'In an obstructive apnoea, what do the chest and the abdomen do?',
        choices: ['They go on trying, against a closed throat', 'They stop, with the air'],
        right: 0,
        because: 'They go on trying: the throat is closed, not the will to breathe. Where they stop with the air, the apnoea is central.'
      },
      {
        text: 'How many apnoeas and hypopnoeas came in an hour of this night’s sleep?',
        ...around(index),
        because: `${Math.round(index)} an hour, the apnoea–hypopnoea index. From 5 an hour sleep apnea is called mild, from 15 moderate, from 30 severe.`
      }
    ];
  },
  night: withCondition('obstructive-apnea', 2 / 3)
};

const CENTRAL: Lesson = {
  id: 'central-apnea',
  number: 21,
  part: 'given',
  title: 'Central sleep apnea',
  can: ['Tell a central apnoea from an obstructive one.'],
  steps: (view) => {
    const { events, asleep, stageAt } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const [first, second] = events('apnea', Math.max(0, asleep) * EPOCH).filter(
      (event) => event.values.kind === APNEA.central && stageAt(event.start) !== 'W'
    );
    if (first)
      steps.push({
        id: 'central',
        time: before(first.start),
        title: 'The belts lie still',
        text: 'A central apnoea. The air stops, and so do the belts round the chest and the abdomen: there is no effort to breathe at all. The throat is open; for a while the brain does not ask for a breath.',
        detail: says(first),
        view: 'bed',
        with: { device: LAB },
        asks: ['event:apnea', 'What is an apnoea?']
      });
    if (first && second)
      steps.push({
        id: 'again',
        time: before(second.start),
        title: 'And again',
        text: 'And again: breathing starts by itself, and in time stops once more. Each time the belts lie still with the air.',
        detail: `${minutes(second.start - first.start)} after the one before. ${says(second)}`,
        view: 'bed',
        with: { device: LAB },
        asks: ['channel:psg:Chest', 'What is the chest row?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['central', 'again'],
  try: 'Take the lesson on breathing, and look at the belts in an apnoea there: in an obstructive apnoea they go on, and in a central one they stop with the air.',
  words: ['event:apnea', 'channel:psg:Chest', 'channel:psg:Abdomen'],
  check: (view) => {
    const index = perHourOfSleep(view, ['apnea', 'hypopnea']);
    return [
      {
        text: 'In a central apnoea, what do the belts round the chest and the abdomen do?',
        choices: ['They lie still: there is no effort to breathe', 'They pull against a closed throat'],
        right: 0,
        because:
          'They lie still. The throat is open, and the brain has stopped asking for a breath. Where they pull against a closed throat, the apnoea is obstructive.'
      },
      {
        text: 'How many apnoeas and hypopnoeas came in an hour of this night’s sleep?',
        ...around(index),
        because: `${Math.round(index)} an hour. As for the obstructive kind, from 5 an hour it is called mild, from 15 moderate, from 30 severe.`
      }
    ];
  },
  night: withCondition('central-apnea', 2 / 3)
};

const INSOMNIA: Lesson = {
  id: 'insomnia',
  number: 21,
  part: 'given',
  title: 'Insomnia',
  can: ['Read how long sleep took to come, and how much of the night was spent awake.'],
  steps: (view) => {
    const { asleep } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Sleep, at last',
        text: 'Sleep comes at last, on this page. Until here the sleeper lay awake.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is falling asleep?']
      });
    const [longest] = wakeAfterOnset(view);
    if (longest)
      steps.push({
        id: 'awake',
        time: longest.from + 2,
        title: 'Awake in the night',
        text: 'Awake again, in the night, and for long. Sleep that does not hold is the other half of insomnia.',
        detail: `${minutes(longest.seconds)} awake.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'awake'],
  try: `Back in your own night, give the sleeper severe insomnia in the Night sheet, ${SIDE_BY_SIDE}.`,
  words: ['stage:W', 'stage:N1', 'event:awakening'],
  check: (view) => {
    const { asleep } = searching(view);
    const wake = wakeAfterOnset(view);
    const awake = wake.reduce((sum, one) => sum + one.seconds, 0);
    return [
      {
        text: 'How long did sleep take to come in this night?',
        ...about(Math.max(60, asleep * EPOCH)),
        because: `${minutes(asleep * EPOCH)}. In severe insomnia it takes half an hour or more, on average; a good sleeper takes ten minutes or so.`
      },
      {
        text: 'How much of the night after sleep began was spent awake?',
        ...about(Math.max(60, awake)),
        because: `${minutes(awake)}, in ${wake.length} stretches of a page or more: sleep that does not hold.`
      }
    ];
  },
  night: withCondition('insomnia', 1)
};

const NARCOLEPSY: Lesson = {
  id: 'narcolepsy',
  number: 21,
  part: 'given',
  title: 'Narcolepsy',
  can: ['Find REM sleep that comes within minutes of falling asleep.', 'Say how broken a night of narcolepsy is.'],
  steps: (view) => {
    const { asleep, epoch, events } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const latency = remLatency(view);
    if (latency >= 0 && latency <= 15 * 60)
      steps.push({
        id: 'early-rem',
        time: epoch('R') * EPOCH + 2,
        title: 'REM sleep at once',
        text: 'REM sleep, minutes after falling asleep: the chin slack, the eyes darting. Most sleepers reach it after an hour or more; within a quarter of an hour, it is a sign a laboratory looks for.',
        detail: `${minutes(latency)} after sleep began.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    const awakenings = events('awakening', Math.max(0, asleep) * EPOCH);
    const middle = awakenings[Math.floor(awakenings.length / 2)];
    if (middle)
      steps.push({
        id: 'broken',
        time: before(middle.start),
        title: 'Broken',
        text: 'Awake again. The night is broken all through: sleep comes easily, and does not hold.',
        detail: `One of ${awakenings.length} awakenings in this night.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['early-rem', 'broken'],
  try: 'Back in your own night, give the sleeper severe narcolepsy in the Night sheet and press “Next REM” at once. Press the night’s number for another, and again: on about half of them REM sleep comes within minutes.',
  words: ['stage:R', 'event:awakening', 'control:next-rem'],
  check: (view) => {
    const latency = Math.max(60, remLatency(view));
    return [
      {
        text: 'How long after falling asleep did REM sleep first come in this night?',
        ...about(latency),
        because: `${minutes(latency)}. Within a quarter of an hour is a sign of narcolepsy: it comes on about half of its nights.`
      },
      {
        text: 'Without narcolepsy, how often does REM sleep come within a quarter of an hour of falling asleep?',
        choices: ['On hardly any: under one night in sixty', 'On about one night in two'],
        right: 0,
        because:
          'On under one night in sixty. With narcolepsy, on about one night in two: a night that has it is a strong sign, and a night that does not proves nothing.'
      }
    ];
  },
  night: withCondition('narcolepsy', 1)
};

const RBD: Lesson = {
  id: 'rem-behaviour-disorder',
  number: 21,
  part: 'given',
  title: 'REM sleep behaviour disorder',
  can: ['Find REM sleep in which the muscles keep their tone.', 'Say what is acted out, and how it shows.'],
  steps: (view) => {
    const { events, stageAt } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const held = heldTone(view);
    if (held)
      steps.push({
        id: 'tone',
        time: before(held.at, 10),
        title: 'Tone where there should be none',
        text: 'REM sleep, and the chin is not slack: it holds its tone for seconds at a time. In REM sleep the muscles are held still; here the hold slips.',
        detail: `${microvolts(toneOver(view, held.at, held.at + 3))} of tone here, against ${microvolts(held.slack)} when slack.`,
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['channel:psg:Chin', 'What is the chin row?']
      });
    const jerk = events('limb-movement').find((event) => stageAt(event.start) === 'R');
    if (jerk)
      steps.push({
        id: 'jerk',
        time: before(jerk.start, 10),
        title: 'Acted out',
        text: 'A limb jerks in REM sleep: the dream is acted out. It need not wake the sleeper, and the page can stay REM sleep.',
        detail: says(jerk),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['event:limb-movement', 'What is a leg movement?']
      });
    const talk = events('sleep-talking').find((event) => stageAt(event.start) === 'R');
    if (talk)
      steps.push({
        id: 'talk',
        time: before(talk.start),
        title: 'Words',
        text: 'The sleeper talks out of REM sleep: words of the dream, said aloud. With the room’s sound on, they can be heard.',
        detail: says(talk),
        view: 'face',
        with: { compare: true },
        asks: ['event:sleep-talking', 'What is sleep talking?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['tone', 'jerk'],
  try: 'Turn on the room’s sound from the transport and play REM sleep in this night: the words of a dream can be heard. Then take the lesson on REM sleep in your own night, and compare the chin.',
  words: ['channel:psg:Chin', 'stage:R', 'event:limb-movement', 'event:sleep-talking'],
  check: (view) => {
    const { events, stageAt, stages } = searching(view);
    const remHours = (stages.filter((stage) => stage === 'R').length * EPOCH) / 3600;
    const acts = [...events('limb-movement'), ...events('sleep-talking')].filter((event) => stageAt(event.start) === 'R').length;
    const rate = remHours > 0 ? acts / remHours : 0;
    return [
      {
        text: 'What goes wrong in REM sleep in this disorder?',
        choices: ['The muscles keep their tone', 'The eyes stop moving', 'The brain wakes'],
        right: 0,
        because:
          'The muscles keep their tone: the hold that keeps the body still in REM sleep slips, and the dream is acted out. The brain sleeps on.'
      },
      {
        text: 'How many movements and words came in an hour of this night’s REM sleep?',
        ...around(rate),
        because: `${Math.round(rate)} an hour: ${acts} in ${minutes(remHours * 3600)} of REM sleep. A sleeper without the disorder has next to none.`
      }
    ];
  },
  night: withCondition('rem-behaviour-disorder', 1)
};

const LEGS: Lesson = {
  id: 'periodic-limb-movements',
  number: 21,
  part: 'given',
  title: 'Periodic limb movements',
  can: ['Find leg movements in series in the laboratory’s leg rows.', 'Say how far apart they come.'],
  steps: (view) => {
    const steps: LessonStep[] = [withIt(view)];
    const series = legSeries(view);
    const first = series[0];
    if (first)
      steps.push({
        id: 'series',
        time: before(first[0]!.start),
        title: 'A series',
        text: 'A leg moves, and again some twenty seconds later, and again: the laboratory’s leg rows burst in turn, as regular as a clock. The sleeper knows nothing of it.',
        detail: `${first.length} movements in this series.`,
        view: 'bed',
        with: { device: LAB },
        asks: ['event:limb-movement', 'What is a leg movement?']
      });
    const aroused = series.flat().find((leg) => leg.values.aroused === 1);
    if (aroused)
      steps.push({
        id: 'aroused',
        time: before(aroused.start, 10),
        title: 'With an arousal',
        text: 'This one comes with an arousal: the brain stirs, and sleep goes on, lighter. Enough of them break a night without the sleeper knowing why.',
        detail: says(aroused),
        view: 'bed',
        with: { device: LAB, pageSeconds: 10 },
        asks: ['event:arousal', 'What is an arousal?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['series', 'aroused'],
  try: 'Back in your own night, with the sleep laboratory as the band, choose “A leg kick” from the plus of the transport: one burst in a leg row, with no series behind it.',
  words: ['event:limb-movement', 'channel:psg:Leg L', 'event:arousal'],
  check: (view) => {
    const series = legSeries(view);
    const gaps = series.flatMap((run) => run.slice(1).map((leg, index) => leg.start - run[index]!.start)).sort((a, b) => a - b);
    const middle = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)]! : 0;
    const slept = view.timeline().stages.filter((stage) => stage !== 'W').length * EPOCH;
    const index = slept > 0 ? series.flat().length / (slept / 3600) : 0;
    return [
      {
        text: 'How far apart do the movements of a series come?',
        choices: ['About 2 seconds', 'About 20 seconds', 'About 2 minutes'],
        right: 1,
        because: `About twenty seconds: in this night, ${Math.round(middle)} s from one to the next, at the middle.`
      },
      {
        text: 'How many leg movements in series came in an hour of this night’s sleep?',
        ...around(index),
        because: `${Math.round(index)} an hour. In an adult, more than 15 an hour of sleep is the level taken as significant.`
      }
    ];
  },
  night: withCondition('periodic-limb-movements', 1)
};

const GRINDING: Lesson = {
  id: 'bruxism',
  number: 21,
  part: 'given',
  title: 'Teeth grinding',
  can: ['Find an episode of grinding, and the arousal it comes with.'],
  steps: (view) => {
    const { events } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const grind = events('teeth-grinding').find((event) => event.values.aroused === 1) ?? events('teeth-grinding')[0];
    if (grind) {
      steps.push({
        id: 'grind',
        time: before(grind.start, 10),
        title: 'The jaw grinds',
        text: 'The jaw closes again and again, about once a second, as in chewing: the chin row bursts with each closing. It comes with an arousal, the brain stirring first.',
        detail: says(grind),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:teeth-grinding', 'What is teeth grinding?']
      });
      steps.push({
        id: 'band',
        time: before(grind.start, 10),
        title: 'Through a band',
        text: 'The same moment through the forehead band. The jaw muscles lie under its electrodes behind the ears, and swamp them: what is not the brain can fill a band’s rows.',
        view: 'face',
        with: { device: BAND, pageSeconds: 10 },
        asks: [`device:${BAND}`, 'What does this band cover?']
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['grind', 'band'],
  try: 'Back in your own night, choose “Teeth grinding” from the plus of the transport, and look at the band’s rows behind the ears.',
  words: ['event:teeth-grinding', 'channel:psg:Chin', 'event:arousal'],
  check: (view) => {
    const index = perHourOfSleep(view, ['teeth-grinding']);
    return [
      {
        text: 'In an episode of grinding, what comes first?',
        choices: ['An arousal: the brain stirs, then the jaw', 'The jaw, which then wakes the brain'],
        right: 0,
        because: 'The arousal comes first, then the jaw. The grinding is part of the arousal, not its cause.'
      },
      {
        text: 'How many episodes came in an hour of this night’s sleep?',
        ...around(index),
        because: `${Math.round(index)} an hour, set to severe. People who do not grind their teeth do it about twice an hour; more than four an hour is the mark of those who do.`
      }
    ];
  },
  night: withCondition('bruxism', 1)
};

const SLEEPWALKING: Lesson = {
  id: 'sleepwalking',
  number: 21,
  part: 'given',
  title: 'Sleepwalking and sleep terrors',
  can: ['Find the body roused out of deep sleep while the brain sleeps on.'],
  steps: (view) => {
    const { events, heartRate } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const episode = events('partial-arousal')[0];
    if (episode) {
      steps.push({
        id: 'episode',
        time: before(episode.start),
        title: 'The body rouses',
        text: 'Out of deep sleep the body rouses: the chin tenses and the sleeper moves, sits up, may cry out. The rows from the head go on in slow waves: the brain sleeps on, and none of it will be remembered.',
        detail: says(episode),
        view: 'bed',
        with: { compare: true },
        asks: ['event:partial-arousal', 'What is an arousal out of deep sleep?']
      });
      const [ahead, during] = [
        heartRate(episode.start - 60, episode.start),
        heartRate(episode.start, episode.start + Math.max(20, episode.duration))
      ];
      steps.push({
        id: 'heart',
        time: before(episode.start),
        title: 'The heart races',
        text: 'The same moment with the laboratory’s whole set: the heart races and the legs move, under a page a scorer may still call deep sleep.',
        detail: ahead !== null && during !== null ? `${ahead} beats a minute before it; ${during} in it.` : says(episode),
        view: 'bed',
        with: { device: LAB },
        asks: ['channel:psg:ECG', 'What is the ECG?']
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['episode', 'heart'],
  try: `Back in your own night, give the sleeper this condition in the Night sheet and press the night’s number for others: an episode comes early in some nights, and in others not at all.`,
  words: ['event:partial-arousal', 'stage:N3', 'channel:psg:ECG'],
  check: (view) => {
    const episode = searching(view).events('partial-arousal')[0];
    return [
      {
        text: 'In an episode, what do the rows from the head show?',
        choices: ['Slow waves still: the brain sleeps on', 'The rhythms of waking'],
        right: 0,
        because: 'Slow waves still. The body rouses and the cortex does not, and nothing of it is remembered.'
      },
      {
        text: 'When in a night do such episodes come?',
        choices: ['Early, out of deep sleep', 'Late, out of REM sleep'],
        right: 0,
        because: `Early, out of deep sleep, which is early in the night.${episode ? ` In this night, ${minutes(episode.start)} after lights out.` : ''} A dream acted out late in the night is another disorder, of REM sleep.`
      }
    ];
  },
  night: withCondition('sleepwalking', 1)
};

const NIGHTMARES: Lesson = {
  id: 'nightmares',
  number: 21,
  part: 'given',
  title: 'Nightmares',
  can: ['Find an awakening out of REM sleep, with the heart racing.'],
  steps: (view) => {
    const { heartRate } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const racing = outOfRem(view)
      .map((event) => ({ event, ahead: heartRate(event.start - 60, event.start), after: heartRate(event.start, event.start + 20) }))
      .filter((one): one is { event: SleepEvent; ahead: number; after: number } => one.ahead !== null && one.after !== null)
      .sort((a, b) => b.after - b.ahead - (a.after - a.ahead))[0];
    if (racing) {
      steps.push({
        id: 'woken',
        time: before(racing.event.start),
        title: 'Out of REM sleep',
        text: 'Awake, straight out of REM sleep: a dream bad enough to wake the dreamer, who will remember it. The low, busy rows of REM sleep give way to those of waking.',
        detail: says(racing.event),
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
      steps.push({
        id: 'heart',
        time: before(racing.event.start),
        title: 'The heart races',
        text: 'The same moment with the laboratory’s whole set: the heart is racing as the sleeper wakes.',
        detail: `${racing.ahead} beats a minute before; ${racing.after} on waking.`,
        view: 'bed',
        with: { device: LAB },
        asks: ['channel:psg:ECG', 'What is the ECG?']
      });
    }
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['woken', 'heart'],
  try: 'Open Dreams from the dock and press Wake and ask in REM sleep, in your own night: woken out of REM sleep, most sleepers tell a dream.',
  words: ['stage:R', 'event:awakening', 'channel:psg:ECG'],
  check: (view) => [
    {
      text: 'Out of which sleep do nightmares wake the sleeper?',
      choices: ['REM sleep', 'Deep sleep'],
      right: 0,
      because: `REM sleep, where the most vivid dreams are: ${outOfRem(view).length} awakenings came out of it in this night. Waking in terror out of deep sleep, with nothing remembered, is a sleep terror.`
    },
    {
      text: 'What does the heart do as a nightmare wakes the sleeper?',
      choices: ['It races', 'It slows'],
      right: 0,
      because: 'It races, more than at an ordinary awakening out of REM sleep.'
    }
  ],
  night: withCondition('nightmares', 1)
};

const DEPRESSION: Lesson = {
  id: 'depression',
  number: 21,
  part: 'given',
  title: 'Depression',
  can: ['Find REM sleep that comes early, and waking that comes too early.'],
  steps: (view) => {
    const { epoch, end } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const latency = remLatency(view);
    if (latency >= 0 && latency < 75 * 60)
      steps.push({
        id: 'early-rem',
        time: epoch('R') * EPOCH + 2,
        title: 'REM sleep comes early',
        text: 'The first REM sleep of the night comes early, and the deep sleep before it is cut short.',
        detail: `${minutes(latency)} after sleep began; about ninety minutes is usual.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    const late = wakeAfterOnset(view)
      .filter((one) => one.from >= end - 2 * 3600)
      .sort((a, b) => a.from - b.from);
    if (late.length > 0)
      steps.push({
        id: 'early-waking',
        time: late[0]!.from + 2,
        title: 'Awake too early',
        text: 'Awake in the last hours of the night, before the alarm, and again and again: waking too early is a sign of depression that sleepers know well.',
        detail: `${minutes(late.reduce((sum, one) => sum + one.seconds, 0))} awake in the last two hours of the night, in ${late.length} stretches.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['early-rem', 'early-waking'],
  try: `Back in your own night, give the sleeper severe depression in the Night sheet, ${SIDE_BY_SIDE}: where REM sleep first comes, in each.`,
  words: ['stage:R', 'stage:N3', 'event:awakening'],
  check: (view) => {
    const latency = Math.max(60, remLatency(view));
    return [
      {
        text: 'How long after falling asleep did REM sleep first come in this night?',
        ...about(latency),
        because: `${minutes(latency)}. About ninety minutes is usual; in depression it comes sooner.`
      },
      {
        text: 'In which part of the night does depression add the most waking?',
        choices: ['The last hours', 'The first hour'],
        right: 0,
        because: 'The last hours: the sleeper wakes too early, and lies awake.'
      }
    ];
  },
  night: withCondition('depression', 1)
};

const JET_LAG: Lesson = {
  id: 'jet-lag',
  number: 21,
  part: 'given',
  title: 'Jet lag',
  can: ['Say what a body clock that runs behind does to a night.'],
  steps: (view) => {
    const { end, epoch } = searching(view);
    const steps: LessonStep[] = [withIt(view)];
    const first = wakeAfterOnset(view).find((one) => one.from < end / 2);
    if (first)
      steps.push({
        id: 'awake',
        time: first.from + 2,
        title: 'Awake in the body’s evening',
        text: 'Awake, in the first half of the night. After a journey east the body clock is hours behind the clock on the wall: for the body it is still evening, and the clock pushes for waking.',
        detail: `${minutes(first.seconds)} awake.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    const latency = remLatency(view);
    if (latency >= 0)
      steps.push({
        id: 'rem',
        time: epoch('R') * EPOCH + 2,
        title: 'Little REM sleep',
        text: 'REM sleep. The body clock gives most of it in the body’s early morning, and after a journey east that falls after the alarm: the night has little of it.',
        detail: `${minutes(latency)} after sleep began; ${remShare(view)} % of the night’s sleep is REM sleep, where a fifth to a quarter is usual.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['awake', 'rem'],
  try: `Back in your own night, give the sleeper jet lag in the Night sheet, ${SIDE_BY_SIDE}: the REM sleep of each.`,
  words: ['stage:R', 'event:awakening', 'stage:W'],
  check: (view) => [
    {
      text: 'After a journey east, why does the night hold little REM sleep?',
      choices: ['The body’s early morning, when most of it comes, falls after the alarm', 'The journey tired the sleeper'],
      right: 0,
      because: `The body clock gives most REM sleep in its early morning, and after a journey east that falls after the alarm. In this night, ${remShare(view)} % of sleep was REM sleep.`
    },
    {
      text: 'What runs behind after a journey east?',
      choices: ['The body clock', 'The sleep owed'],
      right: 0,
      because: 'The body clock, by as many hours as the journey crossed: it catches up by about an hour a day.'
    }
  ],
  night: withCondition('jet-lag', 1)
};

const COFFEE: Lesson = {
  id: 'coffee',
  number: 22,
  part: 'given',
  title: 'Coffee',
  can: ['Say why coffee in the evening keeps sleep away.', 'Find what it does to a night: sleep slow to come, and lighter.'],
  steps: (view) => {
    const { asleep, epoch } = searching(view);
    const steps: LessonStep[] = [afterIt(view, 'This lesson’s night is the first sleeper’s, after coffee in the evening.')];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Slow to come',
        text: 'Sleep at last. Caffeine takes the place of adenosine, which builds up through the hours awake and pulls toward sleep: while the caffeine lasts, the pull is weaker.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is falling asleep?']
      });
    const deep = epoch('N3');
    if (deep >= 0)
      steps.push({
        id: 'deep',
        time: deep * EPOCH + 2,
        title: 'Lighter',
        text: 'Deep sleep comes, and the caffeine takes from it: some of the depth the hours awake would give sleep is lost while it lasts.',
        detail: `${minutes(searching(view).stages.filter((stage) => stage === 'N3').length * EPOCH)} of deep sleep in this night.`,
        view: 'shoulder',
        with: { compare: true },
        asks: ['stage:N3', 'What is deep sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'deep'],
  try: `Back in your own night, give the sleeper two cups of coffee in the Night sheet, ${SIDE_BY_SIDE}. Then move the cups to the morning.`,
  words: ['stage:N1', 'stage:N3', 'control:beside'],
  check: (view) => {
    const { asleep } = searching(view);
    return [
      {
        text: 'What does caffeine take the place of?',
        choices: ['Adenosine, which pulls toward sleep', 'Melatonin, the signal of the dark'],
        right: 0,
        because:
          'Adenosine. It builds up through the hours awake and pulls toward sleep; caffeine takes its place, for as long as it lasts. Half of it is gone in about six hours.'
      },
      {
        text: 'How long did sleep take to come in this night?',
        ...about(Math.max(60, asleep * EPOCH)),
        because: `${minutes(asleep * EPOCH)} after lights out. Side by side puts it beside the same night without the coffee.`
      }
    ];
  },
  night: withTaken('caffeine', 2)
};

/** How many seconds after lights out the body has cleared the drinks of a night: -1 in a night with none. */
function clearedAt(view: NightView): number {
  const taken = view.config.substances.find((one) => one.id === 'alcohol');
  if (!taken) return -1;
  const perHour = PER_HOUR_CLEARED.value as number;
  const sinceTaken = hoursFrom(taken.takenAt, view.config.night.bedtime);
  return Math.max(0, (taken.dose / perHour - sinceTaken) * 3600);
}
/** How fast the body clears alcohol, at the same rate whatever is left. */
const PER_HOUR_CLEARED = parameters.find((one) => one.id === 'substance.alcohol.cleared_per_hour')!;

const ALCOHOL: Lesson = {
  id: 'alcohol',
  number: 22,
  part: 'given',
  title: 'Alcohol',
  can: ['Say what alcohol does to the first half of a night, and to the second.'],
  steps: (view) => {
    const { asleep, events } = searching(view);
    const steps: LessonStep[] = [afterIt(view, 'This lesson’s night is the first sleeper’s, after drinks in the evening.')];
    if (asleep >= 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Fast and deep',
        text: 'Sleep comes quickly. While the drinks are in the blood, sleep is deep and holds, and REM sleep is held off.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N3', 'What is deep sleep?']
      });
    const cleared = clearedAt(view);
    const restless = cleared >= 0 ? (events('awakening', cleared)[0] ?? events('arousal', cleared)[0]) : undefined;
    if (restless)
      steps.push({
        id: 'cleared',
        time: before(restless.start),
        title: 'Cleared, and restless',
        text: 'Once the body has cleared the drinks, sleep turns restless: more arousals, more awakenings, and REM sleep coming back strong.',
        detail: `The drinks were cleared ${minutes(cleared)} after lights out. ${says(restless)}`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'cleared'],
  try: `Back in your own night, give the sleeper three drinks in the Night sheet, ${SIDE_BY_SIDE}: the first half of the night, then the second.`,
  words: ['stage:N3', 'stage:R', 'event:awakening'],
  check: (view) => {
    const [first, second] = halves(view);
    return [
      {
        text: 'Which half of the night does alcohol in the evening break?',
        choices: ['The second, once it is cleared', 'The first, while it is in the blood'],
        right: 0,
        because: `The second. While it is in the blood, sleep is deep and holds; once it is cleared, sleep is restless. In this night, ${minutes(first)} awake in the first half and ${minutes(second)} in the second.`
      },
      {
        text: 'What does alcohol do to REM sleep while it is in the blood?',
        choices: ['It holds it off', 'It brings it sooner'],
        right: 0,
        because: 'It holds it off: the first REM sleep comes later, and there is less of it, until the drinks are cleared.'
      }
    ];
  },
  night: withTaken('alcohol', 3)
};

const CANNABIS: Lesson = {
  id: 'cannabis',
  number: 22,
  part: 'given',
  title: 'Cannabis',
  can: ['Say what cannabis is taken for, and why one night cannot show it.'],
  steps: (view) => {
    const { asleep, epoch } = searching(view);
    const steps: LessonStep[] = [afterIt(view, 'This lesson’s night is the first sleeper’s, after cannabis in the evening.')];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Sleep comes',
        text: 'Sleep comes. Cannabis is taken to bring it sooner, and on average it does, by a little: by less than one night differs from the next.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is falling asleep?']
      });
    const rem = epoch('R');
    if (rem >= 0)
      steps.push({
        id: 'rem',
        time: rem * EPOCH + 2,
        title: 'REM sleep',
        text: 'REM sleep. On average there is a little less of it after cannabis; how much a single night has depends more on the night than on the cannabis.',
        detail: `${remShare(view)} % of this night’s sleep is REM sleep.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'rem'],
  try: `Back in your own night, give the sleeper a dose of cannabis in the Night sheet, ${SIDE_BY_SIDE}. Press the night’s number for others, and count the nights with less REM sleep.`,
  words: ['stage:N1', 'stage:R', 'control:beside'],
  check: (view) => {
    const rem = remShare(view);
    return [
      {
        text: 'Can one night show what cannabis does to sleep?',
        choices: ['No: what it does is smaller than one night differs from the next', 'Yes: every night with it is changed the same way'],
        right: 0,
        because:
          'No. On average sleep comes a little sooner and there is a little less REM sleep, but one night differs from the next by more: it takes many nights, each beside one without, to see it.'
      },
      {
        text: 'What share of this night’s sleep was REM sleep?',
        choices: [`${Math.max(1, Math.round(rem / 2))} %`, `${rem} %`, `${Math.min(99, rem * 2)} %`],
        right: 1,
        because: `${rem} %. A fifth to a quarter is usual: this night alone says little about the cannabis.`
      }
    ];
  },
  night: withTaken('cannabis', 1)
};

const SLEEPING_PILL: Lesson = {
  id: 'sleeping-pill',
  number: 22,
  part: 'given',
  title: 'A sleeping pill',
  can: ['Find what a sleeping pill adds to sleep, and what it takes.'],
  steps: (view) => {
    const { stages, events } = searching(view);
    const steps: LessonStep[] = [
      afterIt(view, 'This lesson’s night is the first sleeper’s, who has insomnia and takes a sleeping pill at bedtime.')
    ];
    // The page of settled sleep with the most spindles, in the first four hours.
    let [busiest, most] = [-1, 0];
    stages.forEach((stage, index) => {
      if (stage !== 'N2' || index * EPOCH > 4 * 3600) return;
      const count = events('spindle', index * EPOCH, (index + 1) * EPOCH).length;
      if (count > most) [busiest, most] = [index, count];
    });
    if (busiest >= 0)
      steps.push({
        id: 'spindles',
        time: busiest * EPOCH,
        title: 'Spindles',
        text: 'Spindles crowd settled sleep: a pill of this kind strengthens the brain’s own brake, the same that shapes spindles, and adds to them.',
        detail: `${most} spindles on this page.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:spindle', 'What is a spindle?']
      });
    const held = longestSleep(view);
    if (held)
      steps.push({
        id: 'holds',
        time: held.from + 2,
        title: 'Sleep holds',
        text: 'From here, sleep holds: a pill of this kind makes awakenings fewer, while the slow waves of deep sleep are smaller and REM sleep a little less.',
        detail: `${minutes(held.seconds)} asleep without waking, from here.`,
        view: 'bed',
        with: { compare: true },
        asks: ['stage:N2', 'What is settled sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['spindles', 'holds'],
  try: `Back in your own night, give the sleeper moderate insomnia and a sleeping pill in the Night sheet, ${SIDE_BY_SIDE}.`,
  words: ['event:spindle', 'stage:N2', 'event:awakening'],
  check: (view) => {
    const asleep = view.timeline().stages.filter((stage) => stage !== 'W').length * EPOCH;
    return [
      {
        text: 'What does a sleeping pill of this kind add to settled sleep?',
        choices: ['Spindles', 'Slow waves', 'REM sleep'],
        right: 0,
        because:
          'Spindles. The slow waves of deep sleep are smaller, and REM sleep a little less: sleep that holds is not quite ordinary sleep.'
      },
      {
        text: 'How long did the sleeper sleep in this night?',
        ...about(Math.max(60, asleep)),
        because: `${minutes(asleep)}. In insomnia, a pill of this kind gives about an hour more sleep, on average.`
      }
    ];
  },
  night: withTaken('sleeping-pill', 1, { id: 'insomnia', severity: 2 / 3 })
};

const ANTIDEPRESSANT: Lesson = {
  id: 'antidepressant',
  number: 22,
  part: 'given',
  title: 'An antidepressant',
  can: ['Find what an antidepressant moves where it should not: the eyes, the legs.', 'Find REM sleep that comes late.'],
  steps: (view) => {
    const { events, stageAt, epoch } = searching(view);
    const steps: LessonStep[] = [afterIt(view, 'This lesson’s night is the first sleeper’s, on an antidepressant.')];
    const dart = events('eye-movement').find((event) => event.values.kind === EYES.dart && stageAt(event.start) === 'N2');
    if (dart)
      steps.push({
        id: 'eyes',
        time: before(dart.start, 10),
        title: 'Darting eyes, out of place',
        text: 'Quick darts of the eyes in settled sleep, where they belong to REM sleep alone. Some antidepressants bring them, and a scorer must not take them for REM sleep.',
        detail: says(dart),
        view: 'face',
        with: { compare: true, pageSeconds: 10 },
        asks: ['event:eye-movement', 'Why do the eyes show in the traces?']
      });
    const leg = legSeries(view)[0]?.[0];
    if (leg)
      steps.push({
        id: 'legs',
        time: before(leg.start),
        title: 'Legs in series',
        text: 'A leg moves, and again some twenty seconds later: some antidepressants bring on leg movements in series.',
        detail: says(leg),
        view: 'bed',
        with: { device: LAB },
        asks: ['event:limb-movement', 'What is a leg movement?']
      });
    const latency = remLatency(view);
    if (latency >= 0)
      steps.push({
        id: 'late-rem',
        time: epoch('R') * EPOCH + 2,
        title: 'REM sleep, late',
        text: 'REM sleep comes at last. Most antidepressants push it later in the night, and make it shorter.',
        detail: `${minutes(latency)} after sleep began; about ninety minutes is usual.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['eyes', 'legs', 'late-rem'],
  try: `Back in your own night, give the sleeper an antidepressant in the Night sheet, ${SIDE_BY_SIDE}: where REM sleep first comes, in each.`,
  words: ['event:eye-movement', 'event:limb-movement', 'stage:R'],
  check: (view) => {
    const latency = Math.max(60, remLatency(view));
    return [
      {
        text: 'Quick darts of the eyes in settled sleep, on an antidepressant: what are they?',
        choices: ['Out of place: they belong to REM sleep', 'A sign that REM sleep has begun'],
        right: 0,
        because: 'Out of place. The page is still settled sleep: a scorer reads the brain’s rows and the chin as well as the eyes.'
      },
      {
        text: 'How long after falling asleep did REM sleep first come in this night?',
        ...about(latency),
        because: `${minutes(latency)}. About ninety minutes is usual; most antidepressants make it later.`
      }
    ];
  },
  night: withTaken('antidepressant', 1)
};

const MELATONIN: Lesson = {
  id: 'melatonin',
  number: 22,
  part: 'given',
  title: 'Melatonin',
  can: ['Say what melatonin does to a night, and how little.'],
  steps: (view) => {
    const { asleep } = searching(view);
    const steps: LessonStep[] = [
      afterIt(view, 'This lesson’s night is the first sleeper’s, who has insomnia and takes melatonin each evening.')
    ];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'A little sooner',
        text: 'Sleep comes. Melatonin is the body’s own signal of the dark: taken in the evening, it sets the body clock earlier, and sleep comes a few minutes sooner.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is falling asleep?']
      });
    const [longest] = wakeAfterOnset(view);
    if (longest)
      steps.push({
        id: 'awake',
        time: longest.from + 2,
        title: 'Awake all the same',
        text: 'Awake in the night all the same: melatonin does little for sleep that does not hold.',
        detail: `${minutes(longest.seconds)} awake.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'awake'],
  try: `Back in your own night, give the sleeper moderate insomnia and melatonin in the Night sheet, ${SIDE_BY_SIDE}.`,
  words: ['stage:N1', 'event:awakening', 'control:beside'],
  check: (view) => {
    const { asleep } = searching(view);
    return [
      {
        text: 'What is melatonin, in the body?',
        choices: ['The signal of the dark, for the body clock', 'A brake on the brain, like a sleeping pill'],
        right: 0,
        because:
          'The signal of the dark: it tells the body clock that night has come. In insomnia it brings sleep some minutes sooner, on average, and adds a few minutes of sleep.'
      },
      {
        text: 'How long did sleep take to come in this night?',
        ...about(Math.max(60, asleep * EPOCH)),
        because: `${minutes(asleep * EPOCH)} after lights out. In insomnia, melatonin brings sleep a few minutes sooner, on average.`
      }
    ];
  },
  night: withTaken('melatonin', 1, { id: 'insomnia', severity: 2 / 3 })
};

const STOPPING: Lesson = {
  id: 'stopping',
  number: 22,
  part: 'given',
  title: 'Stopping a habit',
  can: ['Find REM sleep coming back early, in the nights after a habit that held it down is stopped.'],
  steps: (view) => {
    const { asleep, epoch } = searching(view);
    const steps: LessonStep[] = [
      afterIt(
        view,
        'This lesson’s night is the first sleeper’s, who has just stopped a habit: drinking every evening, say, or a drug of that kind.'
      )
    ];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Hard to find',
        text: 'Sleep comes at last: in the nights after stopping, it is hard to find.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is falling asleep?']
      });
    const latency = remLatency(view);
    if (latency >= 0 && latency < 75 * 60)
      steps.push({
        id: 'early-rem',
        time: epoch('R') * EPOCH + 2,
        title: 'REM sleep, early',
        text: 'REM sleep comes early: held down for so long, it comes back first, and strong.',
        detail: `${minutes(latency)} after sleep began; about ninety minutes is usual.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'early-rem'],
  try: `Back in your own night, choose “Stopping a habit” in the Night sheet, ${SIDE_BY_SIDE}: where REM sleep first comes, in each.`,
  words: ['stage:R', 'stage:N1', 'control:beside'],
  check: (view) => {
    const latency = Math.max(60, remLatency(view));
    return [
      {
        text: 'In the nights after stopping, what does REM sleep do?',
        choices: ['It comes back early, and strong', 'It stays away'],
        right: 0,
        because: 'It comes back early and strong, for some nights: held down for so long, it is made up.'
      },
      {
        text: 'How long after falling asleep did REM sleep first come in this night?',
        ...about(latency),
        because: `${minutes(latency)}. About ninety minutes is usual.`
      }
    ];
  },
  night: withTaken('withdrawal', 1)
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

// ---------------------------------------------------------------- how sleep is switched

/** The first sleeper's ordinary night with one group turned down or up, from none of it (0) to twice as much (2). */
const withLevel =
  (id: GroupId, level: number) =>
  (setup: Setup): Setup =>
    withGroup(setup, id, level);

/** The first step of a lesson in a night with a group turned down or up: lights out, the group, where it stands, and that the board is a teaching model. */
function levelStep(view: NightView, text: string): LessonStep {
  const [[id, level] = ['orexin', 1]] = Object.entries(view.config.levels ?? {}) as [GroupId, number][];
  const group = GROUPS.find((one) => one.id === id)!;
  const stop = STOPS.find((one) => one.level === level);
  return {
    id: 'lights-out',
    time: 2,
    title: 'Lights out',
    text,
    detail: `${group.name}: ${stop ? inSentence(stop['aria-label']) : `${Math.round(level * 100)} %`}. ${TEACHING_MODEL}`,
    view: 'bed'
  };
}

const OREXIN: Lesson = {
  id: 'orexin',
  number: 27,
  part: 'switch',
  title: 'Orexin',
  can: ['Say what orexin holds steady, and what a night is like without it.'],
  steps: (view) => {
    const { asleep, epoch, events } = searching(view);
    const steps: LessonStep[] = [
      levelStep(
        view,
        'This lesson’s night is the first sleeper’s, with no orexin. Orexin, made in the hypothalamus, reaches the groups that keep a sleeper awake and holds wakefulness steady.'
      )
    ];
    const latency = remLatency(view);
    if (latency >= 0 && latency <= 15 * 60)
      steps.push({
        id: 'early-rem',
        time: epoch('R') * EPOCH + 2,
        title: 'REM sleep at once',
        text: 'Without orexin the switch between wake, sleep and REM sleep is loose: REM sleep comes minutes after sleep, where it would come after an hour or more.',
        detail: `${minutes(latency)} after sleep began.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:R', 'What is REM sleep?']
      });
    const awakenings = events('awakening', Math.max(0, asleep) * EPOCH);
    const middle = awakenings[Math.floor(awakenings.length / 2)];
    if (middle)
      steps.push({
        id: 'broken',
        time: before(middle.start),
        title: 'A switch that does not hold',
        text: 'Awake again. Nor does the switch hold the other way: sleep comes easily, and wake breaks into it all night.',
        detail: `One of ${awakenings.length} awakenings in this night.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['early-rem', 'broken'],
  try: 'Back in your own night, open Neurons from the dock and choose “No orexin”, then press the night’s number for others: on about every other night REM sleep comes at once.',
  words: ['stage:R', 'event:awakening', 'control:neurons'],
  check: (view) => {
    const awakenings = searching(view).events('awakening').length;
    return [
      {
        text: 'What does orexin do?',
        choices: ['It holds wake, and sleep, steady', 'It makes REM sleep'],
        right: 0,
        because:
          'It holds the switch steady: without it wake, sleep and REM sleep tip into one another. People with narcolepsy of the first type have lost most of the cells that make it.'
      },
      {
        text: 'How many awakenings broke this night?',
        ...around(awakenings),
        because: `${awakenings}: the switch does not hold, and wake breaks into sleep all night.`
      }
    ];
  },
  night: withLevel('orexin', 0)
};

const WAKE_TONE: Lesson = {
  id: 'wake-tone',
  number: 27,
  part: 'switch',
  title: 'Wake tone',
  can: ['Say what the groups that hold sleep off do to a night when there is more of them.'],
  steps: (view) => {
    const { asleep, events, runs, heartRate } = searching(view);
    const steps: LessonStep[] = [
      levelStep(
        view,
        'This lesson’s night is the first sleeper’s, with twice the wake tone: noradrenaline, serotonin and histamine, from three groups in the brainstem and the hypothalamus that hold sleep off.'
      )
    ];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Slow to come',
        text: 'Sleep at last. The groups of wake tone quiet the preoptic group, the sleep side of the switch: with twice as much of them, the switch is slow to tip toward sleep.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is the lightest sleep?']
      });
    // The first stretch of deep sleep long enough for its heart to be read in it.
    const deep = runs('N3').find((run) => run.epochs >= 6) ?? runs('N3')[0];
    const rate = deep ? heartRate(deep.from * EPOCH + 60, deep.from * EPOCH + 180) : null;
    if (deep && rate !== null)
      steps.push({
        id: 'heart',
        time: deep.from * EPOCH + 60,
        title: 'A quicker heart',
        text: 'Deep sleep, and still the heart beats faster than in an ordinary night’s deep sleep: with more wake tone, the body is held nearer to wake.',
        detail: `${rate} beats a minute here.`,
        view: 'bed',
        with: { device: LAB },
        asks: ['channel:psg:ECG', 'What is the ECG?']
      });
    const awakenings = events('awakening', Math.max(0, asleep) * EPOCH);
    const middle = awakenings[Math.floor(awakenings.length / 2)];
    if (middle)
      steps.push({
        id: 'broken',
        time: before(middle.start),
        title: 'Broken',
        text: 'Awake again: the switch tips back toward wake easily, and the night is light and broken.',
        detail: `One of ${awakenings.length} awakenings in this night.`,
        view: 'face',
        with: { compare: true },
        asks: ['event:awakening', 'What is an awakening?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'broken'],
  try: 'Back in your own night, open Neurons from the dock and turn wake tone down to none: sleep comes fast and holds, and REM sleep comes early and long.',
  words: ['stage:N1', 'event:awakening', 'control:neurons'],
  check: (view) => {
    const { asleep } = searching(view);
    return [
      {
        text: 'What do the groups of wake tone and the preoptic group do to each other?',
        choices: ['Each quiets the other', 'Each wakes the other'],
        right: 0,
        because:
          'Each quiets the other, so the switch tips one way and stays there: wake or sleep, with little between. More wake tone holds it toward wake.'
      },
      {
        text: 'How long did sleep take to come in this night?',
        ...about(Math.max(60, asleep * EPOCH)),
        because: `${minutes(asleep * EPOCH)} after lights out: with twice the wake tone, the switch is slow to tip toward sleep.`
      }
    ];
  },
  night: withLevel('wake-tone', 2)
};

const PREOPTIC: Lesson = {
  id: 'preoptic',
  number: 27,
  part: 'switch',
  title: 'The preoptic group',
  can: ['Say what is left of sleep without the sleep side of the switch.'],
  steps: (view) => {
    const { asleep } = searching(view);
    const steps: LessonStep[] = [
      levelStep(
        view,
        'This lesson’s night is the first sleeper’s, with no preoptic group. At the front of the hypothalamus, it is more active in sleep than in wake, and quiets the groups that hold sleep off: the sleep side of the switch.'
      )
    ];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Sleep still comes',
        text: 'Sleep still comes: the pressure of the hours awake brings it by other ways.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is the lightest sleep?']
      });
    const [longest] = wakeAfterOnset(view);
    if (longest)
      steps.push({
        id: 'awake',
        time: longest.from + 2,
        title: 'And does not hold',
        text: 'Awake, and for long. With nothing to hold the other side quiet, wake comes back again and again: what is left of sleep is in pieces.',
        detail: `${minutes(longest.seconds)} awake.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:W', 'What is wake?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'awake'],
  try: 'Back in your own night, open Neurons from the dock and choose “Sleep that will not hold”, then compare its ribbon with the one under it: the same night with every group as it is.',
  words: ['stage:W', 'event:awakening', 'control:neurons'],
  check: (view) => {
    const slept = view.timeline().stages.filter((stage) => stage !== 'W').length * EPOCH;
    return [
      {
        text: 'Without the preoptic group, how much of sleep is lost?',
        choices: ['About half', 'All of it', 'None of it'],
        right: 0,
        because: 'About half, as in animals whose preoptic group was lost: sleep still comes, by other ways, and does not hold.'
      },
      {
        text: 'How long did the sleeper sleep in this night?',
        ...about(Math.max(60, slept)),
        because: `${minutes(slept)}. Without the preoptic group, about half of a night’s sleep is lost, on average.`
      }
    ];
  },
  night: withLevel('preoptic', 0)
};

const ADENOSINE: Lesson = {
  id: 'adenosine',
  number: 27,
  part: 'switch',
  title: 'Adenosine',
  can: ['Say what the pressure of the hours awake does to a night.'],
  steps: (view) => {
    const { asleep, epoch, stages } = searching(view);
    const steps: LessonStep[] = [
      levelStep(
        view,
        'This lesson’s night is the first sleeper’s, with twice the adenosine: as after a day twice as long. Adenosine builds up through the hours awake and is cleared in sleep: here it stands for sleep pressure.'
      )
    ];
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'At once',
        text: 'Sleep comes at once: the pressure of the hours awake pulls hard toward it.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is the lightest sleep?']
      });
    const deep = epoch('N3');
    if (deep >= 0)
      steps.push({
        id: 'deep',
        time: deep * EPOCH + 2,
        title: 'Deep, and long',
        text: 'Deep sleep, and plenty of it: the pressure is paid back in deep sleep first, and its slow waves are largest while the pressure is high.',
        detail: `${minutes(stages.filter((stage) => stage === 'N3').length * EPOCH)} of deep sleep in this night.`,
        view: 'shoulder',
        with: { compare: true },
        asks: ['stage:N3', 'What is deep sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['onset', 'deep'],
  try: 'Back in your own night, open Neurons from the dock and choose “Coffee at ten”: caffeine blocks adenosine’s signal, and sleep is slow to come and lighter.',
  words: ['stage:N3', 'stage:N1', 'control:neurons'],
  check: (view) => {
    const deep = view.timeline().stages.filter((stage) => stage === 'N3').length * EPOCH;
    return [
      {
        text: 'What does adenosine stand for in this engine?',
        choices: ['Sleep pressure: the hours awake', 'The time of day'],
        right: 0,
        because:
          'Sleep pressure. It builds up through the hours awake and is cleared in sleep, deep sleep first; coffee blocks its signal. The time of day is the clock’s.'
      },
      {
        text: 'How much deep sleep did this night hold?',
        ...about(Math.max(60, deep)),
        because: `${minutes(deep)}: the pressure of a long day is paid back in deep sleep first.`
      }
    ];
  },
  night: withLevel('adenosine', 2)
};

const CLOCK: Lesson = {
  id: 'the-clock',
  number: 27,
  part: 'switch',
  title: 'The clock',
  can: ['Say what decides when sleep comes: the pressure of the day against the push of the clock.'],
  steps: (view) => {
    const { asleep } = searching(view);
    const steps: LessonStep[] = [
      levelStep(
        view,
        'This lesson’s night is the first sleeper’s, with the clock’s swing twice as wide. The clock, a small group above the crossing of the optic nerves, swings once a day, set by light, and pushes toward wake through the day, hardest in the evening.'
      )
    ];
    if (asleep >= 4)
      steps.push({
        id: 'evening',
        time: Math.floor(asleep / 2) * EPOCH + 2,
        title: 'Still awake',
        text: 'Still awake, in bed: through the evening the clock pushes toward wake, and here it pushes twice as hard.',
        detail: `${minutes(Math.floor(asleep / 2) * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:W', 'What is wake?']
      });
    if (asleep > 0)
      steps.push({
        id: 'onset',
        time: asleep * EPOCH + 2,
        title: 'Sleep at last',
        text: 'Sleep comes when the pressure of the hours awake outweighs the push of the clock.',
        detail: `${minutes(asleep * EPOCH)} after lights out.`,
        view: 'face',
        with: { compare: true },
        asks: ['stage:N1', 'What is the lightest sleep?']
      });
    return steps.sort((a, b) => a.time - b.time);
  },
  needs: ['evening', 'onset'],
  try: 'Back in your own night, give the sleeper jet lag in the Night sheet, then open Neurons from the dock and choose “A night without the clock”: a clock left behind costs nothing.',
  words: ['stage:W', 'stage:N1', 'control:neurons'],
  check: (view) => {
    const { asleep } = searching(view);
    return [
      {
        text: 'What decides when sleep comes?',
        choices: ['The pressure of the hours awake, against the push of the clock', 'The clock alone'],
        right: 0,
        because:
          'Both: the pressure builds through the day, and the clock pushes toward wake, hardest in the evening. Sleep comes when the pressure outweighs the push: the two-process model of sleep.'
      },
      {
        text: 'How long did sleep take to come in this night?',
        ...about(Math.max(60, asleep * EPOCH)),
        because: `${minutes(asleep * EPOCH)} after lights out: here the clock pushes twice as hard toward wake through the evening.`
      }
    ];
  },
  night: withLevel('clock', 2)
};

// ---------------------------------------------------------------- score it yourself

/** How many pages the lesson on scoring asks to be scored: six minutes. */
const TO_SCORE = 12;

/** The pages the lesson on scoring asks to be scored: twelve, from four before sleep begins, so that wake, its end and sleep are among them. */
function stretchToScore(view: NightView): { from: number; to: number } {
  const { stages, asleep } = searching(view);
  const from = Math.max(0, Math.min(Math.max(0, asleep) - 4, stages.length - TO_SCORE));
  return { from, to: Math.min(stages.length, from + TO_SCORE) };
}

const SCORE_A_STRETCH: Lesson = {
  id: 'score-a-stretch',
  number: 26,
  part: 'score',
  title: 'Score a stretch of night',
  can: ['Give a page of 30 seconds the stage that fills most of it', 'Read a grade: the share that agrees, and kappa'],
  steps(view) {
    const { from, to } = stretchToScore(view);
    return [
      {
        id: 'first',
        time: from * EPOCH,
        title: 'Twelve pages',
        text: 'From a little before sleep into it. A scorer gives each page of 30 seconds one stage: the one that fills most of it, by the rules.',
        view: 'bed',
        with: { device: LAB }
      },
      {
        id: 'look',
        time: (from + Math.floor((to - from) / 2)) * EPOCH,
        title: 'Where to look',
        text: 'At the back of the head, for waves of 8 to 12 a second; at the eyes, for a slow roll; at the centre, for a spindle or a K-complex.',
        view: 'bed',
        with: { device: LAB },
        asks: ['channel:psg:O2-M1', 'What does the back of the head show?']
      },
      {
        id: 'last',
        time: (to - 1) * EPOCH,
        title: 'The last of them',
        text: 'Six minutes in all. At the end, score them: a stage for each page, then the grade, with any page scored otherwise shown again.',
        view: 'bed',
        with: { device: LAB }
      }
    ];
  },
  needs: ['first', 'last'],
  try: 'Open Score from the dock and score an hour of this night yourself: the grade’s table shows where you and the engine part.',
  words: ['stage:W', 'stage:N1', 'stage:N2', 'event:alpha', 'event:spindle'],
  check: () => [
    {
      text: 'Of a page, 18 seconds hold waves of 8 to 12 a second at the back of the head, and 12 seconds slower ones. Which stage is it?',
      choices: ['W', 'N1', 'N2'],
      right: 0,
      because: 'The rhythm of wake with the eyes closed fills more than half of it, 18 of its 30 seconds: the page is W.'
    },
    {
      text: 'What does Cohen’s kappa say that the share of pages agreeing does not?',
      choices: ['How much of the agreement is more than chance', 'Which pages were scored otherwise', 'How long the stretch is'],
      right: 0,
      because: 'Saying N2 of every page agrees on about half of a night, since about half of a night is N2; its kappa is 0, as chance.'
    }
  ],
  score: stretchToScore
};

/**
 * The night a lesson is taken in where the visitor's own does not serve: the first sleeper's ordinary
 * night, which a test holds to have all that every lesson shows, as the lesson changes it. The band
 * and how it is worn stay the visitor's; nothing else of their night comes in.
 */
export function ownNightOf(lesson: Lesson | null, visitor: Setup): Setup {
  const first: Setup = { ...firstSetup(), deviceId: visitor.deviceId, fit: visitor.fit };
  return lesson?.night ? lesson.night(first) : first;
}

/** The lessons, in their order. */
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
  BREATHING,
  CENTRAL,
  INSOMNIA,
  NARCOLEPSY,
  RBD,
  LEGS,
  GRINDING,
  SLEEPWALKING,
  NIGHTMARES,
  DEPRESSION,
  JET_LAG,
  COFFEE,
  ALCOHOL,
  CANNABIS,
  SLEEPING_PILL,
  ANTIDEPRESSANT,
  MELATONIN,
  STOPPING,
  DREAMS_WHERE,
  SIGNAL,
  CUE,
  SCORE_A_STRETCH,
  OREXIN,
  WAKE_TONE,
  PREOPTIC,
  ADENOSINE,
  CLOCK
];

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((lesson) => lesson.id === id);
}

/** The steps a lesson needs that a night does not have: empty where the night is one for the lesson. */
export function lacking(lesson: Lesson, steps: readonly LessonStep[]): string[] {
  return lesson.needs.filter((id) => !steps.some((step) => step.id === id));
}
