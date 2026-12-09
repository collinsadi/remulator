// The groups of neurons a night can be played with, in words. The engine knows the five groups of neurons, what each does to
// a night with none of it and with twice as much, and where that was read. What the page says of
// a strip as it stands in a night, the stops a strip has, and the nights to start from are here.

import type { Group, GroupCourse, Levels, Substance } from '@remulator/engine';
import type { Setup } from '../session/setup';
import { CONDITION_WORDS, SUBSTANCE_WORDS } from './given.ts';

/** The stops of a strip: what a group can be set to. */
export const STOPS = [
  { value: 'none', level: 0, label: 'None', 'aria-label': 'None of it' },
  { value: 'half', level: 0.5, label: 'Half', 'aria-label': 'Half of it' },
  { value: 'usual', level: 1, label: 'As it is', 'aria-label': 'As it is in a healthy sleeper' },
  { value: 'more', level: 1.5, label: '1½×', 'aria-label': 'One and a half times as much' },
  { value: 'twice', level: 2, label: 'Twice', 'aria-label': 'Twice as much' }
] as const;
export type StopId = (typeof STOPS)[number]['value'];

/** The stop a level is at, or nothing where it is between two: a link can set it anywhere. */
export const stopOf = (level: number): StopId | null => STOPS.find((stop) => stop.level === level)?.value ?? null;

/** The level of a stop. */
export const levelOf = (stop: StopId): number => STOPS.find((one) => one.value === stop)!.level;

/** How firm what is said of a group is, as the page marks it. */
export const FIRM_WORDS = { firm: 'Firm', supported: 'Supported', unsettled: 'Unsettled' } as const;

/** A level against a healthy sleeper's, as it is read: "55 %". */
const percent = (level: number): string => `${Math.round(level * 100)} %`;

/** Where a group stands, in a clause: "none of it is left", "it is at 55 %". */
const stands = (level: number): string => (Math.round(level * 100) <= 0 ? 'none of it is left' : `it is at ${percent(level)}`);

/** The name of something that takes of a group, as it is said inside a sentence. */
function nameOf(id: string): string {
  const name = CONDITION_WORDS.find((words) => words.id === id)?.name ?? SUBSTANCE_WORDS.find((words) => words.id === id)?.name ?? id;
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/**
 * What the page says under a strip as it stands in a night of so many seconds: what the group
 * does where it is as it is, and what a night is like with less or more of it. Where a condition
 * or a substance takes of the group, it says so, and where the group then stands.
 */
export function stripWords(group: Group, course: GroupCourse, seconds: number): string {
  const [first, last] = [course.level(0), course.level(Math.max(0, seconds - 1))];
  const toward = first < 1 ? group.less : first > 1 ? group.more : group.does;
  if (course.by.length > 0) {
    const by = course.by.map(nameOf).join(' and ');
    const where = course.steady ? stands(first) : `${stands(first)} at lights-out and at ${percent(last)} by the alarm`;
    return `With ${by}, ${where}. ${toward}`;
  }
  // Half way to none of it, or to twice as much, a night is part of the way to what the line says.
  return first === 0 || first === 1 || first === 2 ? toward : `Part of the way to this: ${toward}`;
}

/** A night to start from on the board: where each group stands, and coffee where the night is a night after it. */
export interface NeuronPreset {
  id: string;
  name: string;
  /** One line: what such a night shows. */
  about: string;
  /** The groups that are not as a healthy sleeper has them. */
  groups: Levels;
  coffee?: Substance;
}

export const NEURON_PRESETS: readonly NeuronPreset[] = [
  { id: 'as-it-is', name: 'As it is', about: 'Every group as a healthy sleeper has it.', groups: {} },
  {
    id: 'no-orexin',
    name: 'No orexin',
    about: 'Sleep comes at once, goes straight into REM sleep on about every other night, and is broken all night: narcolepsy.',
    groups: { orexin: 0 }
  },
  {
    id: 'coffee',
    name: 'Coffee at ten',
    about: 'Coffee in the evening blocks part of adenosine’s signal, most of it as the night begins: sleep is slower to come and lighter.',
    groups: {},
    coffee: { id: 'caffeine', dose: 2, takenAt: '22:00' }
  },
  {
    id: 'will-not-hold',
    name: 'Sleep that will not hold',
    about: 'With the preoptic group gone the sleep side of the switch is missing: sleep still comes, and about half of it is lost.',
    groups: { preoptic: 0 }
  },
  {
    id: 'wake-up',
    name: 'Wake groups turned up',
    about: 'Twice the noradrenaline, serotonin and histamine: sleep is slow to come, light and broken, and REM sleep is held off.',
    groups: { 'wake-tone': 2 }
  },
  {
    id: 'no-clock',
    name: 'A night without the clock',
    about: 'A night with no time of day: sleep comes a little sooner. Give it jet lag in the Night sheet, and the journey costs nothing.',
    groups: { clock: 0 }
  }
];

/** What is said in place of a preset's line where the board was set by hand. */
export const BY_HAND = 'A board set by hand: each group that is not as it is says what it does, under the five groups.';

/** What is on the board of a setup: the groups that are set, and the condition and the substance that are groups under another name. */
const boardOf = (setup: Setup): { groups: Levels; narcolepsy: boolean; coffee: Substance | undefined } => ({
  groups: setup.groups,
  narcolepsy: setup.conditions.some((one) => one.id === 'narcolepsy'),
  coffee: setup.substances.find((one) => one.id === 'caffeine')
});

/** True where nothing on the board is set: every group is as a healthy sleeper has it, and nothing takes of one. */
export function isBoardPlain(setup: Setup): boolean {
  const { groups, narcolepsy, coffee } = boardOf(setup);
  return Object.keys(groups).length === 0 && !narcolepsy && !coffee;
}

/**
 * The same night with the board as it is: no group set, no narcolepsy and no coffee. Whatever
 * else the night was given, and what was done to it, stays: the two nights differ by the board alone.
 */
export function boardCleared(setup: Setup): Setup {
  return {
    ...setup,
    groups: {},
    conditions: setup.conditions.filter((one) => one.id !== 'narcolepsy'),
    substances: setup.substances.filter((one) => one.id !== 'caffeine')
  };
}

/** A night to start from, put on the board: it is another night, so what was done to the last one does not carry over. */
export function withNeuronPreset(setup: Setup, preset: NeuronPreset): Setup {
  const cleared = boardCleared(setup);
  return {
    ...cleared,
    groups: { ...preset.groups },
    substances: preset.coffee ? [...cleared.substances, preset.coffee] : cleared.substances,
    events: []
  };
}

/** True when the board of a setup is a preset's, and nothing else is on it. */
export function isNeuronPreset(setup: Setup, preset: NeuronPreset): boolean {
  const { groups, narcolepsy, coffee } = boardOf(setup);
  return (
    !narcolepsy &&
    JSON.stringify(Object.entries(groups).sort()) === JSON.stringify(Object.entries(preset.groups).sort()) &&
    JSON.stringify(coffee ?? null) === JSON.stringify(preset.coffee ?? null)
  );
}
