// What a night can be given beside its hours: what the sleeper has, what they took, and the room
// they lie in. Each with its name and the one line that says what it does to the night. The
// engine knows them by their ids; the words are here.

import type { Condition, ConditionId, NightSetup, Substance, SubstanceId } from '@remulator/engine';
import { ORDINARY_NIGHT, type Setup } from '../session/setup.ts';

/** What the page says wherever a condition is named. */
export const NOT_A_DIAGNOSIS =
  'Remulator is a simulator for learning and research. Every signal here is simulated: it is not a diagnostic tool, and it gives no medical advice.';

export interface ConditionWords {
  id: ConditionId;
  name: string;
  does: string;
}

export const CONDITION_WORDS: readonly ConditionWords[] = [
  {
    id: 'obstructive-apnea',
    name: 'Obstructive sleep apnea',
    does: 'The throat closes or narrows in sleep, again and again: the air stops, the oxygen falls, and an arousal ends it.'
  },
  {
    id: 'central-apnea',
    name: 'Central sleep apnea',
    does: 'The effort to breathe stops with the air, again and again: the belts lie still.'
  },
  { id: 'insomnia', name: 'Insomnia', does: 'Sleep is slow to come and does not hold: long awake at the start, and in the night.' },
  {
    id: 'narcolepsy',
    name: 'Narcolepsy',
    does: 'Sleep comes at once, goes straight into REM on about every other night, and is broken all night.'
  },
  {
    id: 'rem-behaviour-disorder',
    name: 'REM sleep behaviour disorder',
    does: 'The muscles keep their tone in REM sleep: the chin is active, limbs jerk, the sleeper talks.'
  },
  {
    id: 'periodic-limb-movements',
    name: 'Periodic limb movements',
    does: 'A leg moves every twenty seconds or so, in runs, some with an arousal.'
  },
  {
    id: 'bruxism',
    name: 'Teeth grinding',
    does: 'The jaw grinds for some seconds when an arousal comes, and swamps the electrodes near it.'
  },
  {
    id: 'sleepwalking',
    name: 'Sleepwalking and sleep terrors',
    does: 'On some nights the body rouses out of deep sleep, early in the night, while the traces go on in slow waves.'
  },
  { id: 'nightmares', name: 'Nightmares', does: 'Awakenings out of REM sleep with the heart racing, and REM sleep in pieces.' },
  {
    id: 'depression',
    name: 'Depression',
    does: 'The first REM period comes early, deep sleep is thinner, and the sleeper wakes before morning.'
  },
  {
    id: 'jet-lag',
    name: 'Jet lag',
    does: 'After a journey east the body clock runs behind the clock on the wall, by up to six hours: the sleeper lies awake while it is still evening for the body.'
  }
];

/** How severe a condition is, in four words. */
export const SEVERITIES = [
  { value: 'none', label: 'None', severity: 0 },
  { value: 'mild', label: 'Mild', severity: 1 / 3 },
  { value: 'moderate', label: 'Moderate', severity: 2 / 3 },
  { value: 'severe', label: 'Severe', severity: 1 }
] as const;
export type SeverityWord = (typeof SEVERITIES)[number]['value'];

/** The word for how severe a condition is: the nearest of the four. */
export function severityWord(severity: number): SeverityWord {
  let best: (typeof SEVERITIES)[number] = SEVERITIES[0];
  for (const one of SEVERITIES) if (Math.abs(one.severity - severity) < Math.abs(best.severity - severity)) best = one;
  return best.value;
}

export interface SubstanceWords {
  id: SubstanceId;
  name: string;
  /** One of it, and several. */
  unit: readonly [string, string];
  /** The time of day it is taken at, where nothing else is said. */
  at: string;
  /** True for what is taken every day: when in the day does not matter to the night. */
  daily?: boolean;
  does: string;
}

export const SUBSTANCE_WORDS: readonly SubstanceWords[] = [
  {
    id: 'caffeine',
    name: 'Coffee',
    unit: ['cup', 'cups'],
    at: '21:00',
    does: 'Sleep comes slower and is lighter for as long as the caffeine lasts: half of it is gone in six hours.'
  },
  {
    id: 'alcohol',
    name: 'Alcohol',
    unit: ['drink', 'drinks'],
    at: '22:00',
    does: 'Sleep comes fast and deep while it lasts, with less REM; once it is cleared, the night is restless.'
  },
  { id: 'cannabis', name: 'Cannabis', unit: ['dose', 'doses'], at: '22:30', does: 'Sleep comes sooner, with less REM sleep.' },
  {
    id: 'sleeping-pill',
    name: 'A sleeping pill',
    unit: ['tablet', 'tablets'],
    at: '22:45',
    does: 'Sleep comes sooner and holds, with more spindles, smaller slow waves and less REM.'
  },
  {
    id: 'antidepressant',
    name: 'An antidepressant',
    unit: ['daily dose', 'daily doses'],
    at: '08:00',
    daily: true,
    does: 'Taken every day: REM sleep comes late and is short, and the eyes, the chin and the legs move where they should not.'
  },
  {
    id: 'melatonin',
    name: 'Melatonin',
    unit: ['tablet', 'tablets'],
    at: '21:00',
    daily: true,
    does: 'The body clock runs a little earlier, and sleep comes a little sooner.'
  },
  {
    id: 'withdrawal',
    name: 'Stopping a habit',
    unit: ['habit stopped', 'habits stopped'],
    at: '08:00',
    daily: true,
    does: 'The nights after stopping what held REM sleep down: REM comes early, long and busy, and sleep is hard to find.'
  }
];

/** Sleep that is owed, in words: "None", "1 hour", "1.4 hours". */
export function owedWords(hours: number): string {
  return hours === 0 ? 'None' : `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** How much of a substance, in words: "None", "1 cup", "3 drinks". */
export function doseWords(words: SubstanceWords, dose: number): string {
  return dose === 0 ? 'None' : `${dose} ${words.unit[dose === 1 ? 0 : 1]}`;
}

/** A night to start from that is given something: a condition, or something taken. */
export interface Given {
  conditions: readonly Condition[];
  substances: readonly Substance[];
}

/** A night to start from: a set of the same settings that can be changed below it. */
export interface Preset {
  id: string;
  name: string;
  about: string;
  night: Partial<NightSetup>;
  /** What the sleeper has and took on such a night: nothing, where it is left out. */
  given?: Given;
}

export const PRESETS: readonly Preset[] = [
  { id: 'ordinary', name: 'An ordinary night', about: 'Eleven to seven, after a normal day.', night: ORDINARY_NIGHT },
  {
    id: 'short',
    name: 'A short night',
    about: 'To bed late, up early: five and a half hours.',
    night: { ...ORDINARY_NIGHT, bedtime: '00:30', alarm: '06:00' }
  },
  {
    id: 'recovery',
    name: 'After a night awake',
    about: 'A whole night owed: sleep comes fast and goes deep.',
    night: { ...ORDINARY_NIGHT, bedtime: '22:00', alarm: '08:00', sleepDebtHours: 24 }
  },
  {
    id: 'apnea',
    name: 'Moderate sleep apnea',
    about: 'The throat closes in sleep, some 25 times an hour.',
    night: ORDINARY_NIGHT,
    given: { conditions: [{ id: 'obstructive-apnea', severity: 2 / 3 }], substances: [] }
  },
  {
    id: 'drinks',
    name: 'Two drinks at ten',
    about: 'Sleep comes fast and deep; later it is restless.',
    night: ORDINARY_NIGHT,
    given: { conditions: [], substances: [{ id: 'alcohol', dose: 2, takenAt: '22:00' }] }
  },
  {
    id: 'jet-lag',
    name: 'Jet-lagged',
    about: 'A body clock six hours behind the clock on the wall.',
    night: ORDINARY_NIGHT,
    given: { conditions: [{ id: 'jet-lag', severity: 1 }], substances: [] }
  }
];

export const NOTHING: Given = { conditions: [], substances: [] };

/** True when a setup is a preset's night, with what the preset gives the sleeper and nothing else. */
export const isPreset = (setup: Setup, preset: Preset): boolean =>
  (Object.keys(preset.night) as (keyof NightSetup)[]).every(
    (key) => JSON.stringify(setup.night[key]) === JSON.stringify(preset.night[key])
  ) &&
  !setup.mask &&
  Object.keys(setup.groups).length === 0 &&
  JSON.stringify(setup.conditions) === JSON.stringify((preset.given ?? NOTHING).conditions) &&
  JSON.stringify(setup.substances) === JSON.stringify((preset.given ?? NOTHING).substances);
