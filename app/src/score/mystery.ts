// A mystery sleeper: someone spends a night in the sleep laboratory with something the matter with
// their sleep. Their night is shown with its stages, its marks and its condition out of sight; the
// visitor scores what they like of it and says what the condition is, and is then told, with the
// moments of the night that show it. Each case is a sleeper, a night and a condition at a severity,
// chosen so that the night holds all that the condition's lesson shows. What the sleeper, or whoever
// shares the room, says of it fits two or three conditions: the night decides.

import { AS_DESIGNED, castMember, type ConditionId, type NightView } from '@remulator/engine';
import { lessonById, type LessonStep } from '../learn/lessons';
import { firstSetup, withSeed, withSleeper, type Setup } from '../session/setup';

export type Severity = 'moderate' | 'severe';

export interface MysteryCase {
  /** Its own name: kept in this browser while it is being solved, and once it is. */
  id: string;
  condition: ConditionId;
  sleeper: string;
  severity: Severity;
  seed: number;
}

/** How severe each word is, from 0 to 1, as the Night sheet sets it. */
const SEVERE: Record<Severity, number> = { moderate: 2 / 3, severe: 1 };

/** The lesson on each condition. What its steps need is what a night with the condition shows. */
const LESSON_OF: Record<ConditionId, string> = {
  'obstructive-apnea': 'breathing',
  'central-apnea': 'central-apnea',
  insomnia: 'insomnia',
  narcolepsy: 'narcolepsy',
  'rem-behaviour-disorder': 'rem-behaviour-disorder',
  'periodic-limb-movements': 'periodic-limb-movements',
  bruxism: 'bruxism',
  sleepwalking: 'sleepwalking',
  nightmares: 'nightmares',
  depression: 'depression',
  'jet-lag': 'jet-lag'
};

/**
 * What a sleeper with each condition says of their nights, or whoever shares the room says of them,
 * and the conditions it fits: the true one first, and one or two more. It never names a condition.
 */
export const HISTORIES: Record<ConditionId, { says: readonly string[]; fits: readonly ConditionId[] }> = {
  'obstructive-apnea': {
    says: [
      '“I sleep a full night and wake up as tired as I went to bed, often with a headache.”',
      'Whoever shares the room: “The nights are restless. Some nights I sleep in the other room.”'
    ],
    fits: ['obstructive-apnea', 'central-apnea', 'periodic-limb-movements']
  },
  'central-apnea': {
    says: [
      '“I wake many times a night, sometimes short of breath, and I can’t say why.”',
      'Their doctor: “The heart is not as strong as it was.”'
    ],
    fits: ['central-apnea', 'obstructive-apnea', 'insomnia']
  },
  insomnia: {
    says: [
      '“It takes me an hour or more to fall asleep. I lie there watching the clock.”',
      '“When sleep does come, I wake in the night and lie awake again.”'
    ],
    fits: ['insomnia', 'depression', 'jet-lag']
  },
  narcolepsy: {
    says: ['“I could fall asleep anywhere in the day, however long the night was.”', '“My nights are broken, and full of dreams.”'],
    fits: ['narcolepsy', 'obstructive-apnea', 'depression']
  },
  'rem-behaviour-disorder': {
    says: [
      'Whoever shares the room: “There is shouting in the night, and thrashing, as if fighting someone off.”',
      '“I remember dreams of being chased.”'
    ],
    fits: ['rem-behaviour-disorder', 'nightmares', 'sleepwalking']
  },
  'periodic-limb-movements': {
    says: ['Whoever shares the room: “The bed shakes in the night, and I get kicked.”', '“I wake up tired, and I don’t know why.”'],
    fits: ['periodic-limb-movements', 'rem-behaviour-disorder', 'obstructive-apnea']
  },
  bruxism: {
    says: [
      '“I wake with a headache and a sore face most mornings.”',
      'Whoever shares the room: “There are noises in the night that I can’t place.”'
    ],
    fits: ['bruxism', 'obstructive-apnea']
  },
  sleepwalking: {
    says: [
      'Whoever shares the room: “Some nights there is a cry, and sitting up in bed with the eyes open, as if afraid.”',
      '“I sleep badly, and I’m tired in the day.”'
    ],
    fits: ['sleepwalking', 'nightmares', 'rem-behaviour-disorder']
  },
  nightmares: {
    says: [
      '“Two or three times a week I wake with my heart pounding, frightened.”',
      '“After that it is a long time before I sleep again.”'
    ],
    fits: ['nightmares', 'sleepwalking', 'central-apnea']
  },
  depression: {
    says: ['“I wake at four or five and can’t get back to sleep.”', '“I’m tired all day, and it has been months now.”'],
    fits: ['depression', 'insomnia']
  },
  'jet-lag': {
    says: ['“At bedtime I’m wide awake, and in the morning I can hardly get up.”', '“It has been like this since the start of the week.”'],
    fits: ['jet-lag', 'insomnia']
  }
};

/**
 * The words that would give a condition away, its name among them, as they might be written: what a
 * case history never holds. Matched whole, in any case.
 */
export const SAID_AS: Record<ConditionId, readonly string[]> = {
  'obstructive-apnea': ['apnea', 'apnoea', 'OSA', 'obstructive', 'snore', 'snoring'],
  'central-apnea': ['central', 'apnea', 'apnoea', 'Cheyne-Stokes'],
  insomnia: ['insomnia', 'insomniac', 'sleeplessness'],
  narcolepsy: ['narcolepsy', 'narcoleptic', 'cataplexy'],
  'rem-behaviour-disorder': ['REM sleep behaviour disorder', 'REM sleep behavior disorder', 'RBD', 'acting out'],
  'periodic-limb-movements': ['periodic limb movements', 'PLM', 'PLMD', 'restless legs'],
  bruxism: ['bruxism', 'grinding', 'grinds', 'clenching'],
  sleepwalking: ['sleepwalking', 'sleepwalks', 'somnambulism', 'sleep terrors', 'night terrors'],
  nightmares: ['nightmare', 'nightmares'],
  depression: ['depression', 'depressed'],
  'jet-lag': ['jet lag', 'jet-lag', 'jetlag', 'time zone', 'flight']
};

/** Whether some words give any condition away. */
export function givesAway(text: string): boolean {
  return Object.values(SAID_AS).some((words) =>
    words.some((word) => new RegExp(`(^|[^a-z])${word.replace(/[-]/g, '[- ]?')}([^a-z]|$)`, 'i').test(text))
  );
}

/**
 * The cases: four of each condition, among the six sleepers, moderate and severe, each at the first
 * night from a number on that holds all its lesson needs. A test makes each night again and finds them.
 */
export const CASES: readonly MysteryCase[] = (
  [
    ['obstructive-apnea', 'maya', 'moderate', 10],
    ['obstructive-apnea', 'sam', 'severe', 13],
    ['obstructive-apnea', 'noa', 'moderate', 16],
    ['obstructive-apnea', 'leo', 'severe', 19],
    ['central-apnea', 'sam', 'moderate', 23],
    ['central-apnea', 'noa', 'severe', 26],
    ['central-apnea', 'leo', 'moderate', 29],
    ['central-apnea', 'ada', 'severe', 32],
    ['insomnia', 'noa', 'moderate', 36],
    ['insomnia', 'leo', 'severe', 39],
    ['insomnia', 'ada', 'moderate', 42],
    ['insomnia', 'kai', 'severe', 45],
    ['narcolepsy', 'leo', 'moderate', 50],
    ['narcolepsy', 'ada', 'severe', 53],
    ['narcolepsy', 'kai', 'moderate', 61],
    ['narcolepsy', 'maya', 'severe', 59],
    ['rem-behaviour-disorder', 'ada', 'moderate', 62],
    ['rem-behaviour-disorder', 'kai', 'severe', 65],
    ['rem-behaviour-disorder', 'maya', 'moderate', 68],
    ['rem-behaviour-disorder', 'sam', 'severe', 71],
    ['periodic-limb-movements', 'kai', 'moderate', 75],
    ['periodic-limb-movements', 'maya', 'severe', 78],
    ['periodic-limb-movements', 'sam', 'moderate', 81],
    ['periodic-limb-movements', 'noa', 'severe', 84],
    ['bruxism', 'maya', 'moderate', 88],
    ['bruxism', 'sam', 'severe', 91],
    ['bruxism', 'noa', 'moderate', 94],
    ['bruxism', 'leo', 'severe', 97],
    ['sleepwalking', 'sam', 'moderate', 101],
    ['sleepwalking', 'noa', 'severe', 104],
    ['sleepwalking', 'leo', 'moderate', 108],
    ['sleepwalking', 'ada', 'severe', 110],
    ['nightmares', 'noa', 'moderate', 114],
    ['nightmares', 'leo', 'severe', 117],
    ['nightmares', 'ada', 'moderate', 120],
    ['nightmares', 'kai', 'severe', 123],
    ['depression', 'leo', 'moderate', 127],
    ['depression', 'ada', 'severe', 130],
    ['depression', 'kai', 'moderate', 134],
    ['depression', 'maya', 'severe', 136],
    ['jet-lag', 'ada', 'moderate', 140],
    ['jet-lag', 'kai', 'severe', 143],
    ['jet-lag', 'maya', 'moderate', 146],
    ['jet-lag', 'sam', 'severe', 149]
  ] as const
).map(([condition, sleeper, severity, seed]) => ({ id: `${condition}.${sleeper}.${seed}`, condition, sleeper, severity, seed }));

export function caseById(id: string): MysteryCase | undefined {
  return CASES.find((one) => one.id === id);
}

/** Who a case is about, as they are introduced: "Leo, 52". */
export function whoOf(sleeper: string): string {
  const member = castMember(sleeper);
  return `${member.name}, ${member.profile.age}`;
}

/** A case's night: its sleeper's ordinary night, in the laboratory, with its condition. Nothing else of the visitor's own is in it. */
export function setupOf(one: MysteryCase): Setup {
  return {
    ...withSeed(withSleeper(firstSetup(), one.sleeper), one.seed),
    deviceId: 'psg',
    conditions: [{ id: one.condition, severity: SEVERE[one.severity] }]
  };
}

/**
 * What a case's night shows of its condition: the moments its lesson cannot do without, as the
 * laboratory hears them. A moment the lesson shows through another band is left out.
 */
export function signsOf(one: MysteryCase, view: NightView): LessonStep[] {
  const lesson = lessonById(LESSON_OF[one.condition])!;
  const lens = { device: 'psg', fit: AS_DESIGNED, room: setupOf(one).night.room };
  return lesson.steps(view, lens).filter((step) => lesson.needs.includes(step.id) && (step.with?.device ?? 'psg') === 'psg');
}

/** Whether every moment a case's lesson needs is in its night. */
export function showsAll(one: MysteryCase, view: NightView): boolean {
  const lesson = lessonById(LESSON_OF[one.condition])!;
  const found = new Set(lesson.steps(view, { device: 'psg', fit: AS_DESIGNED, room: setupOf(one).night.room }).map((step) => step.id));
  return lesson.needs.every((id) => found.has(id));
}

/**
 * The next case to meet: one not yet solved, of a condition met least often so far, at random among
 * those. Once every case is solved, any but the last.
 */
export function nextCase(solved: readonly string[], random: () => number = Math.random): MysteryCase {
  const met = (condition: ConditionId): number => solved.filter((id) => caseById(id)?.condition === condition).length;
  const open = CASES.filter((one) => !solved.includes(one.id));
  const pool = open.length > 0 ? open : CASES.filter((one) => one.id !== solved.at(-1));
  const fewest = Math.min(...pool.map((one) => met(one.condition)));
  const least = pool.filter((one) => met(one.condition) === fewest);
  return least[Math.min(least.length - 1, Math.floor(random() * least.length))]!;
}
