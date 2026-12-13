// What each stage of sleep and each kind of event is, in a sentence or two, for someone who has
// never read a sleep recording. The words are fixed. Every number in a sentence comes from the
// engine: from the event itself, or from the night it belongs to. The guided night's captions and
// the summary of a page of traces are both built from these.

import { APNEA, CAUSE, HEARD, PEOPLE, type EventKind, type SleepEvent, type Stage } from '@remulator/engine';

/** The kinds of event a night can hold. */
export type MadeKind = Exclude<EventKind, 'alpha'>;

export interface StageNote {
  /** The stage as a scorer writes it, and as it is said. */
  name: string;
  /** What the stage is. */
  what: string;
  /** What it looks like in the traces. */
  shows: string;
}

export const STAGE_NOTES: Readonly<Record<Stage, StageNote>> = {
  W: {
    name: 'Wake',
    what: 'Awake, or awake again for a while in the night.',
    shows:
      'With the eyes closed the back of the head carries the alpha rhythm. With them open the trace is low and fast, the eyes blink and look about, and the chin is tense.'
  },
  N1: {
    name: 'N1, the lightest sleep',
    what: 'The few minutes between wake and sleep.',
    shows: 'The alpha rhythm has gone, the eyes roll slowly from side to side, and sharp waves appear at the top of the head.'
  },
  N2: {
    name: 'N2, light sleep',
    what: 'Settled light sleep: about half of a night.',
    shows:
      'On a quiet trace two things stand out: K-complexes, which are single large slow waves, and spindles, short bursts of a faster rhythm.'
  },
  N3: {
    name: 'N3, deep sleep',
    what: 'The deepest sleep, most of it in the first half of the night.',
    shows: 'Large slow waves fill the trace, each taking about a second, biggest at the front of the head.'
  },
  R: {
    name: 'REM sleep',
    what: 'The sleep most vivid dreams come from, in longer stretches toward morning.',
    shows: 'The trace looks nearly awake, the eyes dart under closed lids, and the chin muscle is at its slackest of the night.'
  }
};

export interface EventNote {
  /** The name of the kind, as a heading. */
  name: string;
  /** What the kind of event is. It holds no number. */
  what: string;
  /** This one, in its own numbers. */
  says(event: SleepEvent): string;
}

const whole = (value: number): string => String(Math.round(value));
const tenths = (value: number): string => (Math.round(value * 10) / 10).toFixed(1);
const seconds = (value: number): string => `${tenths(value)} s`;
/** What followed a breathing event: how far the oxygen fell, and whether an arousal ended it. */
const after = (values: SleepEvent['values']): string =>
  `${(values.fall ?? 0) >= 1 ? ` The oxygen in the blood fell by ${whole(values.fall ?? 0)} %, some twenty seconds later.` : ''}${values.aroused ? ' An arousal ended it.' : ''}`;
const FROM = ['From the back', 'From the left side', 'From the right side', 'From lying face down', 'From sitting up'];
const ONTO = ['onto the back', 'onto the left side', 'onto the right side', 'onto the front', 'to sitting up'];

export const EVENT_NOTES: Readonly<Record<MadeKind, EventNote>> = {
  spindle: {
    name: 'Spindle',
    what: 'A short burst of a faster rhythm that the thalamus and the cortex make together. It marks light sleep and is largest over the centre of the head.',
    says: ({ duration, values }) =>
      `${tenths(values.frequency ?? 0)} Hz for ${seconds(duration)}, ${whole(values.amplitude ?? 0)} µV at its largest. ${
        values.fast ? 'The faster kind, largest over the centre of the head.' : 'The slower kind, largest at the front.'
      }`
  },
  'slow-oscillation': {
    name: 'Slow wave',
    what: 'A large swing down and back, as great numbers of cortical cells fall silent together and start again. Enough of them make deep sleep.',
    says: ({ duration, values }) =>
      `${whole(values.amplitude ?? 0)} µV from trough to peak at the front of the head, over ${seconds(duration)}.`
  },
  'k-complex': {
    name: 'K-complex',
    what: 'A single large slow wave that stands alone in light sleep. The sleeping brain often answers a sound with one.',
    says: ({ duration, values }) =>
      `${whole(values.amplitude ?? 0)} µV from trough to peak at the front of the head, over ${seconds(duration)}.${values.evoked ? ' A sound in the room called it up.' : ''}`
  },
  'vertex-wave': {
    name: 'Vertex sharp wave',
    what: 'A brief sharp wave at the top of the head, as sleep begins.',
    says: ({ values }) => `${whole(values.amplitude ?? 0)} µV at the top of the head.`
  },
  'sawtooth-wave': {
    name: 'Sawtooth waves',
    what: 'A short run of notched waves over the centre of the head, just before or with the eye movements of REM sleep.',
    says: ({ duration, values }) => `${tenths(values.frequency ?? 0)} Hz for ${seconds(duration)}, ${whole(values.amplitude ?? 0)} µV.`
  },
  'eye-movement': {
    name: 'Eye movement',
    what: 'The eyes turn. Slow rolls come as sleep begins; quick darts fill REM sleep; a waking sleeper glances about.',
    says: ({ duration, values }) => {
      const [across, up] = [values.dx ?? 0, values.dy ?? 0];
      const side = Math.abs(across) >= 0.5 ? `${whole(Math.abs(across))}° to the ${across > 0 ? 'right' : 'left'}` : '';
      const height = Math.abs(up) >= 0.5 ? `${whole(Math.abs(up))}° ${up > 0 ? 'up' : 'down'}` : '';
      const turn = [side, height].filter(Boolean).join(' and ') || 'hardly at all';
      // A dart of the eyes is over in a few hundredths of a second: too short to be written in tenths.
      return `${values.kind === 1 ? 'A slow roll' : 'A quick turn'}: ${turn}, in ${duration < 0.05 ? 'under a twentieth of a second' : seconds(duration)}.`;
    }
  },
  blink: {
    name: 'Blink',
    what: 'The lids close and open. The eye is charged like a small battery, so a blink shows as a large wave at the front of the head.',
    says: ({ duration }) => `${seconds(duration)} from closing to open.`
  },
  arousal: {
    name: 'Arousal',
    what: 'A few seconds in which the brain comes close to waking: the trace quickens, the chin tenses, and sleep goes on, lighter than before.',
    says: ({ duration, values }) =>
      `${seconds(duration)} long.${values.cause === CAUSE.sound ? ' A sound in the room caused it.' : values.cause === CAUSE.breathing ? ' It ended a pause in breathing.' : ''}`
  },
  awakening: {
    name: 'Awakening',
    what: 'A stretch of wake in the night. Most are short and are not remembered in the morning.',
    says: ({ duration }) => (duration >= 90 ? `Awake for ${whole(duration / 60)} minutes.` : `Awake for ${whole(duration)} seconds.`)
  },
  breath: {
    name: 'Breath',
    what: 'One breath in and out. Breathing is slow and even in deep sleep, and uneven in REM sleep.',
    says: ({ duration }) => `${seconds(duration)} from one breath to the next: ${whole(60 / Math.max(duration, 0.5))} a minute.`
  },
  heartbeat: {
    name: 'Heartbeat',
    what: 'One beat of the heart. It beats slowest in deep sleep and quickens with every arousal.',
    says: ({ values }) => `${whole(60 / Math.max(values.rr ?? 1, PEOPLE.shortestBeat))} beats a minute at this beat.`
  },
  movement: {
    name: 'Movement',
    what: 'The body shifts without turning over. Every electrode is knocked, and the trace swings for some seconds.',
    says: ({ duration }) => `${seconds(duration)} long.`
  },
  'position-change': {
    name: 'Turning over',
    what: 'The sleeper turns to lie another way, some dozen times a night. Every electrode is knocked, and a band on the head can shift.',
    says: ({ duration, values }) => `${FROM[values.from ?? 0]} ${ONTO[values.to ?? 0]}, in ${seconds(duration)}.`
  },
  'limb-movement': {
    name: 'Leg movement',
    what: 'A leg twitches or is drawn up, for between half a second and five. The heart quickens with it, and now and then sleep is broken.',
    says: ({ duration, values }) =>
      `The ${(values.side ?? 0) < 0 ? 'left' : 'right'} leg, for ${seconds(duration)}.${values.aroused ? ' An arousal came with it.' : ''}`
  },
  'teeth-grinding': {
    name: 'Teeth grinding',
    what: 'The jaw closes again and again, about once a second, as in chewing. It comes with an arousal: the brain and the heart stir first, then the jaw.',
    says: ({ duration }) => `${seconds(duration)} from the arousal to the last closing of the jaw.`
  },
  'sleep-talking': {
    name: 'Sleep talking',
    what: 'A few words or a mumble, from a sleeper who does not wake to say them and does not remember them.',
    says: ({ duration, values }) => `${seconds(duration)} long.${values.aroused ? ' An arousal came with it.' : ''}`
  },
  apnea: {
    name: 'Apnoea',
    what: 'Breathing stops for ten seconds or more. In the obstructive kind the chest and the abdomen go on trying against a closed throat; in the central kind they stop too.',
    says: ({ duration, values }) => {
      const kind =
        values.kind === APNEA.central
          ? 'Central: no effort to breathe'
          : values.kind === APNEA.mixed
            ? 'Mixed: no effort at first, then effort against a closed throat'
            : 'Obstructive: effort against a closed throat';
      return `${kind}, for ${seconds(duration)}.${after(values)}`;
    }
  },
  hypopnea: {
    name: 'Hypopnoea',
    what: 'Breathing becomes shallow for ten seconds or more, by at least three tenths, and the oxygen in the blood falls or the sleeper is aroused.',
    says: ({ duration, values }) =>
      `${whole(100 * (values.flow ?? 0))} % of the usual air for ${seconds(duration)}${values.kind === APNEA.centralHypopnea ? ', with less effort' : ', through a narrowed throat'}.${after(values)}`
  },
  'partial-arousal': {
    name: 'Arousal out of deep sleep',
    what: 'The body rouses out of deep sleep and the brain does not. The sleeper may sit up, walk or cry out, with the heart racing, while the traces go on in slow waves; nothing of it is remembered. Sleepwalking and sleep terrors are of this kind.',
    says: ({ duration, values }) => `${values.kind ? 'A terror' : 'A quiet one'}, ${seconds(duration)} long.`
  },
  cue: {
    name: 'Sound',
    what: 'A sound in the sleeper’s room. How the sleeper answers depends on how loud it is and how deep the sleep.',
    says: ({ values }) => {
      const answer =
        values.outcome === HEARD.kComplex
          ? 'The sleeper answered with a K-complex and slept on.'
          : values.outcome === HEARD.arousal
            ? 'It caused an arousal.'
            : values.outcome === HEARD.awakening
              ? 'It woke the sleeper.'
              : values.outcome === HEARD.awake
                ? 'The sleeper was already awake.'
                : 'The sleeper did not stir.';
      return `${whole(values.loudness ?? 0)} dB. ${answer}`;
    }
  }
};

/** The words for a count of a kind of event: "2 spindles". */
const PLURAL: Readonly<Partial<Record<MadeKind, [string, string]>>> = {
  spindle: ['spindle', 'spindles'],
  'slow-oscillation': ['slow wave', 'slow waves'],
  'k-complex': ['K-complex', 'K-complexes'],
  'vertex-wave': ['vertex sharp wave', 'vertex sharp waves'],
  'sawtooth-wave': ['run of sawtooth waves', 'runs of sawtooth waves'],
  'eye-movement': ['eye movement', 'eye movements'],
  blink: ['blink', 'blinks'],
  arousal: ['arousal', 'arousals'],
  awakening: ['awakening', 'awakenings'],
  movement: ['movement', 'movements'],
  'position-change': ['turn of the body', 'turns of the body'],
  'limb-movement': ['leg movement', 'leg movements'],
  'teeth-grinding': ['bout of teeth grinding', 'bouts of teeth grinding'],
  'sleep-talking': ['bout of sleep talking', 'bouts of sleep talking'],
  'partial-arousal': ['arousal out of deep sleep', 'arousals out of deep sleep'],
  apnea: ['apnoea', 'apnoeas'],
  hypopnea: ['hypopnoea', 'hypopnoeas'],
  cue: ['sound', 'sounds']
};

/**
 * What a page of traces holds, in words, for anyone who cannot see it: the stage of each of its
 * epochs and a count of what happened, from the engine's own account of the night. `named` says
 * how a stage is called: left out, by the name its note gives it.
 */
export function pageSummary(
  stages: readonly Stage[],
  events: readonly SleepEvent[],
  named: (stage: Stage) => string = (stage) => STAGE_NOTES[stage].name
): string {
  const runs: string[] = [];
  stages.forEach((stage, i) => {
    if (i === 0 || stage !== stages[i - 1]) runs.push(named(stage));
  });
  return `${runs.join(', then ')}. ${marksOn(events)}`;
}

/** What is marked on a stretch, in a sentence: each kind of event, and how many of it. */
export function marksOn(events: readonly SleepEvent[]): string {
  const counts = new Map<MadeKind, number>();
  for (const event of events) {
    const kind = event.kind as MadeKind;
    if (PLURAL[kind]) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const held = [...counts].map(([kind, count]) => `${count} ${PLURAL[kind]![count === 1 ? 0 : 1]}`);
  return held.length === 0 ? 'Nothing is marked on it.' : `On it: ${held.join(', ')}.`;
}
