// The groups of neurons that hold a sleeper awake or asleep, as far as a night can be played
// with them. Five, each with a level: none of it (0, as a lesion would leave), as it is in a
// healthy sleeper (1), twice as much (2).
//
// This is a teaching model, and it is no second simulator. A level is a patch of changes to the
// engine's own parameters, by name, and reaches the engine where a condition and a substance do
// (./causes.ts): the night is still made by the same drivers and scored by the same rules. With
// every level as it is, there is no patch, and the night is the same night to the last sample.
//
// Two of the tables are a condition's and a substance's own. With no orexin a night is a night
// of narcolepsy; with adenosine's signal lowered it is a night after coffee.

import { mechanisms as how } from '../params/mechanisms.ts';
import { read, unread } from '../params/registry.ts';
import type { ParameterSource } from '../params/types.ts';
import type { GroupId, Levels, UserEvent } from '../types.ts';
import type { Change, Patch } from './tuning.ts';

/** How far what is said of a group can be leaned on. */
export type Firmness = 'firm' | 'supported' | 'unsettled';

/** One group, as the page shows it and as the engine applies it. */
export interface Group {
  id: GroupId;
  /** Its plain name. */
  name: string;
  /** What it signals with. */
  transmitter: string;
  /** Where in the brain it is. */
  place: string;
  /** One line: what it does. */
  does: string;
  /** One line each: a night with none of it, and with twice as much. */
  less: string;
  more: string;
  /** Where what is said of it comes from. */
  source: ParameterSource;
  firm: Firmness;
  /** What the doubt is, in a sentence a reader can act on. */
  doubt: string;
  /** What it changes of a night with none of it, and with twice as much: each a list of changes to parameters by name. */
  tables: { less: readonly Change[]; more: readonly Change[] };
}

const ARRIGONI = read(
  'Arrigoni E, Fuller PM. 2022. The sleep-promoting ventrolateral preoptic nucleus: what have we learned over the past 25 years? Int J Mol Sci 23(6):2905',
  'The review’s own text: the neurons fire faster in sleep than in wake, and reach the wake groups; animals that have lost the whole nucleus on both sides still sleep, with about 40 to 50 % less sleep and in pieces; that adenosine acts through them is a model that remains to be tested',
  'https://doi.org/10.3390/ijms23062905'
);
const PHILLIPS = read(
  'Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG. 2010. Mammalian sleep dynamics: how diverse features arise from a common physiological framework. PLoS Comput Biol 6(6):e1000826',
  'The paper’s own text: sleep pressure and the clock both act on the sleep-promoting group; the pressure is taken as a model of adenosine in the basal forebrain; the clock reaches that group from the suprachiasmatic nucleus',
  'https://doi.org/10.1371/journal.pcbi.1000826'
);
const XU = read(
  'Xu Q, Chen Y, Wang T, Zhu Q, Xu J, Zhang L. 2025. A comprehensive review of current and emerging treatments for narcolepsy type 1. J Clin Med 14(23):8444',
  'The review’s own text: orexin neurons project widely to the regions that regulate arousal, maintaining and stabilizing wakefulness; their loss is narcolepsy type 1',
  'https://doi.org/10.3390/jcm14238444'
);
const FULLER = unread(
  'Fuller PM, Saper CB, Lu J. 2007. The pontine REM switch: past and present. J Physiol 584(3):735–741',
  'A summary of the review, not its text: the groups that make noradrenaline, serotonin and histamine are active in wake, less so in NREM sleep and silent in REM sleep',
  'https://doi.org/10.1113/jphysiol.2007.140160'
);

const narcolepsy = how.orexin.less;
const coffee = how.adenosine.less;
/** A cup's change to a number, as many times over as it takes to block all of adenosine's signal. */
const whole = (times: number): number => 1 + (times - 1) / how.adenosine.cup;
const HARMONICS = [1, 2, 3, 4, 5].map((which) => `clock.harmonic_${which}`);
const swing = (times: number): Change[] => [...HARMONICS, 'clock.rem_swing'].map((id) => ({ id, times }));

/** The five groups, in the order the page shows them. */
export const GROUPS: readonly Group[] = [
  {
    id: 'orexin',
    name: 'Orexin',
    transmitter: 'orexin, also called hypocretin',
    place: 'the lateral hypothalamus',
    does: 'Keeps the wake groups going, so that whichever state the sleeper is in holds.',
    less: 'Sleep comes at once, goes straight into REM as often as not, and is broken all night: narcolepsy.',
    more: 'Sleep is slower to come and steadier once it has, with the first REM period a little later.',
    source: XU,
    firm: 'firm',
    doubt:
      'That losing these neurons is narcolepsy is firm. What twice as much orexin does to a night is this model’s guess: no one has it.',
    tables: {
      less: [
        { id: 'rem.at_onset', plus: narcolepsy.remAtOnset },
        { id: 'onset.minutes', times: narcolepsy.onset },
        { id: 'awakening.chance_at_25', times: narcolepsy.awakens },
        { id: 'arousal.per_hour_at_25', times: narcolepsy.arousals }
      ],
      more: [
        { id: 'onset.minutes', times: how.orexin.more.onset },
        { id: 'awakening.chance_at_25', times: how.orexin.more.awakens },
        { id: 'nrem.first_share', times: how.orexin.more.firstNrem }
      ]
    }
  },
  {
    id: 'wake-tone',
    name: 'Wake tone',
    transmitter: 'noradrenaline, serotonin and histamine',
    place: 'the locus coeruleus, the dorsal raphe and the tuberomammillary nucleus',
    does: 'Three groups that are active in wake, quieter in NREM sleep and silent in REM sleep. They move the same numbers of a night, so they are one strip here.',
    less: 'Sleep comes fast and holds, and REM sleep comes early and long.',
    more: 'Sleep is slow to come, light and broken, the heart is faster, and REM sleep is held off.',
    source: FULLER,
    firm: 'supported',
    doubt:
      'Take any one of the three away in an animal and its sleep changes far less than this strip changes a night: the others, and groups this board does not have, make up for it.',
    tables: {
      less: [
        { id: 'onset.minutes', times: how.wakeTone.less.onset },
        { id: 'arousal.per_hour_at_25', times: how.wakeTone.less.arousals },
        { id: 'awakening.chance_at_25', times: how.wakeTone.less.awakens },
        { id: 'rem.longest_minutes', times: how.wakeTone.less.rem },
        { id: 'nrem.first_share', times: how.wakeTone.less.firstNrem }
      ],
      more: [
        { id: 'onset.minutes', times: how.wakeTone.more.onset },
        { id: 'onset.noise', times: how.wakeTone.more.steady },
        { id: 'arousal.per_hour_at_25', times: how.wakeTone.more.arousals },
        { id: 'awakening.chance_at_25', times: how.wakeTone.more.awakens },
        { id: 'nrem.peak_depth_gain', times: how.wakeTone.more.depth },
        { id: 'rem.longest_minutes', times: how.wakeTone.more.rem },
        { id: 'nrem.first_share', times: how.wakeTone.more.firstNrem },
        { id: 'heart.light', plus: how.wakeTone.more.heart },
        { id: 'heart.deep', plus: how.wakeTone.more.heart },
        { id: 'heart.rem', plus: how.wakeTone.more.heart }
      ]
    }
  },
  {
    id: 'preoptic',
    name: 'The preoptic group',
    transmitter: 'GABA and galanin',
    place: 'the ventrolateral and median preoptic nuclei, at the front of the hypothalamus',
    does: 'Neurons that are active in sleep and quiet the wake groups: the sleep side of the switch.',
    less: 'Sleep still comes, and does not hold: nearly half of it is lost, and what is left is in pieces.',
    more: 'Sleep comes sooner, goes deeper and is steadier.',
    source: ARRIGONI,
    firm: 'firm',
    doubt:
      'They are needed to keep sleep going and are not all of it: an animal without them still sleeps, and other groups that this board does not have make up for part of the loss.',
    tables: {
      less: [
        { id: 'onset.minutes', times: how.preoptic.less.onset },
        { id: 'onset.noise', times: how.preoptic.less.steady },
        { id: 'arousal.per_hour_at_25', times: how.preoptic.less.arousals },
        { id: 'awakening.chance_at_25', times: how.preoptic.less.awakens },
        { id: 'awakening.tail', times: how.preoptic.less.staysAwake },
        { id: 'nrem.peak_depth_gain', times: how.preoptic.less.depth },
        { id: 'nrem.pressure_minutes', times: how.preoptic.less.episodes },
        { id: 'nrem.min_minutes', times: how.preoptic.less.episodes }
      ],
      more: [
        { id: 'onset.minutes', times: how.preoptic.more.onset },
        { id: 'arousal.per_hour_at_25', times: how.preoptic.more.arousals },
        { id: 'awakening.chance_at_25', times: how.preoptic.more.awakens },
        { id: 'nrem.peak_depth_gain', times: how.preoptic.more.depth }
      ]
    }
  },
  {
    id: 'adenosine',
    name: 'Adenosine',
    transmitter: 'adenosine',
    place: 'throughout the brain, and most in the basal forebrain',
    does: 'Builds up through the hours awake and is cleared in sleep: the engine’s sleep pressure under another name.',
    less: 'A night after coffee, which blocks its signal: sleep is slower to come, lighter and more broken.',
    more: 'A night after a day twice as long: sleep comes fast, deep and steady.',
    source: PHILLIPS,
    firm: 'supported',
    doubt:
      'It is the standard account of sleep pressure and the one every model uses; how it reaches the sleep switch is, in the review’s words, a model that remains to be tested.',
    tables: {
      less: [
        { id: 'onset.minutes', times: whole(coffee.onset) },
        { id: 'nrem.peak_depth_gain', times: whole(coffee.depth) },
        { id: 'arousal.per_hour_at_25', times: whole(coffee.arousals) },
        { id: 'awakening.chance_at_25', times: whole(coffee.awakens) },
        { id: 'spindle.more', times: whole(coffee.spindles) }
      ],
      more: [
        { id: 'onset.minutes', times: how.adenosine.more.onset },
        { id: 'nrem.peak_depth_gain', times: how.adenosine.more.depth },
        { id: 'arousal.per_hour_at_25', times: how.adenosine.more.arousals },
        { id: 'awakening.chance_at_25', times: how.adenosine.more.awakens }
      ]
    }
  },
  {
    id: 'clock',
    name: 'The clock',
    transmitter: 'a pacemaker, and no transmitter',
    place: 'the suprachiasmatic nucleus, over the crossing of the optic nerves',
    does: 'A swing of 24 hours: it pushes toward wake by day, lets sleep through at night, and lengthens REM sleep toward morning.',
    less: 'A night with no time of day: falling asleep is no harder in the evening, and a clock that a journey left behind costs nothing.',
    more: 'A night whose hour matters more: harder to fall asleep in the evening, and a clock left behind costs more.',
    source: PHILLIPS,
    firm: 'firm',
    doubt:
      'That there is a clock, and where, is firm. In a night at the usual hours it changes little, here as in an animal without one: it sets when sleep comes more than how much. Its light is not on this board.',
    tables: { less: swing(how.clock.less.swing), more: swing(how.clock.more.swing) }
  }
];

/** Every group, by name. */
export const GROUP_IDS: readonly GroupId[] = GROUPS.map((group) => group.id);

const within = (level: number): number => (level > 2 ? 2 : level > 0 ? level : 0);

/**
 * The patches that the levels of a night make. `levels` are as they are from lights-out; an
 * event of the kind `level` sets a group's level from its moment on, and nothing before it. A
 * group at 1 all night makes no patch.
 */
export function levelPatches(levels: Levels | undefined, events: readonly UserEvent[]): Patch[] {
  const patches: Patch[] = [];
  for (const group of GROUPS) {
    const from = within(levels?.[group.id] ?? 1);
    // The moments its level is set at, in order: by the moment and then by the level, never by where each stands in the log.
    const set = events
      .filter((event) => event.kind === 'level' && event.group === group.id)
      .map((event) => ({ at: event.at, level: within(event.level ?? 1) }))
      .sort((a, b) => a.at - b.at || a.level - b.level);
    if (set.length === 0) {
      if (from < 1) patches.push({ from: group.id, changes: group.tables.less, amount: 1 - from });
      else if (from > 1) patches.push({ from: group.id, changes: group.tables.more, amount: from - 1 });
      continue;
    }
    const at = (seconds: number): number => {
      let level = from;
      for (const one of set) {
        if (one.at > seconds) break;
        level = one.level;
      }
      return level;
    };
    patches.push({ from: group.id, changes: group.tables.less, course: (seconds) => Math.max(0, 1 - at(seconds)) });
    patches.push({ from: group.id, changes: group.tables.more, course: (seconds) => Math.max(0, at(seconds) - 1) });
  }
  return patches;
}
