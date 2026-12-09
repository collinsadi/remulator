// The groups of neurons that hold a sleeper awake or asleep, as far as a night can be played
// with them. Five, each with a level: none of it (0, as a lesion would leave), as it is in a
// healthy sleeper (1), twice as much (2).
//
// This is a teaching model, and it is no second simulator. A level is a patch of changes to the
// engine's own parameters, by name, and reaches the engine where a condition and a substance do
// (./causes.ts): the night is still made by the same drivers and scored by the same rules. With
// every level as it is, there is no patch, and the night is the same night to the last sample.
//
// A condition and a substance are levels too. Narcolepsy is orexin gone, as much of it as the
// condition is severe; coffee blocks adenosine's signal for as long as it is in the body. Each
// takes its share of a group, and the group's level is what it is set to, times what they leave
// of it: none of a group twice over is still none of it.

import { mechanisms as how } from '../params/mechanisms.ts';
import { read } from '../params/registry.ts';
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
  /** Where what is said of it comes from: each was read, and says how much of it. */
  sources: readonly ParameterSource[];
  firm: Firmness;
  /** What the doubt is, in a sentence a reader can act on. */
  doubt: string;
  /** What it changes of a night with less of it, and with twice as much: each a list of changes to parameters by name. */
  tables: { less: readonly Change[]; more: readonly Change[] };
  /**
   * How much of the group is gone where its table for less is at full strength: all of it, but
   * for adenosine, whose table is what a cup of coffee does.
   */
  unit: number;
}

const ARRIGONI = read(
  'Arrigoni E, Fuller PM. 2022. The sleep-promoting ventrolateral preoptic nucleus: what have we learned over the past 25 years? Int J Mol Sci 23(6):2905',
  'The review’s text, as Europe PMC gives it: many neurons of the nucleus fire faster in sleep than in wake, and hold GABA and galanin; the groups that make histamine, noradrenaline and serotonin inhibit it, and it them; rats with lesions of it on both sides had about 40 to 50 % less sleep, in pieces, and animals that have lost all of it still sleep, other groups making up for it in part; that adenosine acts through it is a model that remains to be tested',
  'https://europepmc.org/article/MED/35328326'
);
const PHILLIPS = read(
  'Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG. 2010. Mammalian sleep dynamics: how diverse features arise from a common physiological framework. PLoS Comput Biol 6(6):e1000826',
  'The paper’s introduction and results, as Europe PMC gives them: a drive of sleep pressure and a drive of the clock both reach the sleep-promoting group, and between them bring on the change from wake to sleep and back; the clock is set by light and reaches that group from the suprachiasmatic nucleus; adenosine is named among what may carry the pressure',
  'https://europepmc.org/article/MED/20585613'
);
const XU = read(
  'Xu Q, Chen Y, Wang T, Zhu Q, Xu J, Zhang L. 2025. A comprehensive review of current and emerging treatments for narcolepsy type 1. J Clin Med 14(23):8444',
  'The review’s introduction and its section on the orexin system, as Europe PMC gives them: orexin neurons of the lateral hypothalamus project widely to the regions that regulate arousal, maintaining and stabilizing wakefulness; narcolepsy type 1 is their loss, with orexin in the cerebrospinal fluid under 110 pg/mL',
  'https://europepmc.org/article/MED/41375746'
);
const FULLER = read(
  'Fuller PM, Saper CB, Lu J. 2007. The pontine REM switch: past and present. J Physiol 584(3):735–741',
  'Abstract, as Europe PMC gives it: monoamines inhibit REM sleep; and lesions of the nuclei that make noradrenaline or serotonin change REM sleep relatively little',
  'https://europepmc.org/article/MED/17884926'
);

const REICHERT = read(
  'Reichert CF, Deboer T, Landolt HP. 2022. Adenosine, caffeine, and sleep–wake regulation: state of the science and perspectives. J Sleep Res 31(4):e13597',
  'Abstract, as Europe PMC gives it: caffeine acts as an antagonist at the receptors that adenosine binds; adenosine is widely accepted as a substance of the body’s own that regulates sleep',
  'https://europepmc.org/article/MED/35575450'
);

const narcolepsy = how.orexin.less;
const coffee = how.adenosine.less;
const HARMONICS = [1, 2, 3, 4, 5].map((which) => `clock.harmonic_${which}`);
const swing = (times: number): Change[] => [...HARMONICS, 'clock.rem_swing'].map((id) => ({ id, times }));

/** The five groups, in the order the page shows them. */
export const GROUPS: readonly Group[] = [
  {
    id: 'orexin',
    name: 'Orexin',
    transmitter: 'orexin, also called hypocretin',
    place: 'the lateral hypothalamus',
    does: 'Reaches the regions that keep a sleeper awake, and holds wakefulness steady.',
    less: 'Sleep comes at once, goes straight into REM as often as not, and is broken all night: narcolepsy.',
    more: 'Sleep is slower to come and steadier once it has, with the first REM period a little later.',
    sources: [XU],
    firm: 'firm',
    doubt:
      'That narcolepsy is the loss of these neurons is firm. What twice as much orexin does to a night is this model’s guess: no source says.',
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
    },
    unit: 1
  },
  {
    id: 'wake-tone',
    name: 'Wake tone',
    transmitter: 'noradrenaline, serotonin and histamine',
    place: 'the locus coeruleus, the dorsal raphe and the tuberomammillary nucleus',
    does: 'Three groups that hold sleep off: they quiet the preoptic group, which quiets them in turn, and what they release holds REM sleep off. They move the same numbers of a night, so they are one strip here.',
    less: 'Sleep comes fast and holds, and REM sleep comes early and long.',
    more: 'Sleep is slow to come, light and broken, the heart is faster, and REM sleep is held off.',
    sources: [ARRIGONI, FULLER],
    firm: 'supported',
    doubt:
      'Take the group that makes noradrenaline or serotonin away in an animal and REM sleep changes relatively little, far less than this strip changes a night: the others, and groups this board does not have, make up for it.',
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
    },
    unit: 1
  },
  {
    id: 'preoptic',
    name: 'The preoptic group',
    transmitter: 'GABA and galanin',
    place: 'the ventrolateral and median preoptic nuclei, at the front of the hypothalamus',
    does: 'Neurons that fire faster in sleep than in wake, and quiet the groups that hold sleep off: the sleep side of the switch.',
    less: 'Sleep still comes, and does not hold: between two and three fifths of it is left, in pieces.',
    more: 'Sleep comes sooner, goes deeper and is steadier.',
    sources: [ARRIGONI],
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
    },
    unit: 1
  },
  {
    id: 'adenosine',
    name: 'Adenosine',
    transmitter: 'adenosine',
    place: 'throughout the brain, and most in the basal forebrain',
    does: 'A substance of the body’s own that regulates sleep. Here it stands for sleep pressure, which builds up through the hours awake and is cleared in sleep.',
    less: 'A night after coffee, which blocks its signal: sleep is slower to come, lighter and more broken.',
    more: 'A night after a day twice as long: sleep comes fast, deep and steady.',
    sources: [REICHERT, PHILLIPS, ARRIGONI],
    firm: 'supported',
    doubt:
      'That adenosine carries sleep pressure is the usual account, and it is not the only candidate; how it reaches the sleep switch is, in a review’s words, a model that remains to be tested.',
    tables: {
      // What a cup of coffee does, when the caffeine in the body is at its highest.
      less: [
        { id: 'onset.minutes', times: coffee.onset },
        { id: 'nrem.peak_depth_gain', times: coffee.depth },
        { id: 'arousal.per_hour_at_25', times: coffee.arousals },
        { id: 'awakening.chance_at_25', times: coffee.awakens },
        { id: 'spindle.more', times: coffee.spindles }
      ],
      more: [
        { id: 'onset.minutes', times: how.adenosine.more.onset },
        { id: 'nrem.peak_depth_gain', times: how.adenosine.more.depth },
        { id: 'arousal.per_hour_at_25', times: how.adenosine.more.arousals },
        { id: 'awakening.chance_at_25', times: how.adenosine.more.awakens }
      ]
    },
    unit: how.adenosine.cup
  },
  {
    id: 'clock',
    name: 'The clock',
    transmitter: 'a pacemaker, and no transmitter',
    place: 'the suprachiasmatic nucleus, over the crossing of the optic nerves',
    does: 'A swing of about 24 hours, set by light, that reaches the sleep switch. In this engine it pushes toward wake through the day, hardest in the evening.',
    less: 'A night with no time of day: falling asleep is no harder in the evening, and a clock that a journey left behind costs nothing.',
    more: 'A night whose hour matters more: harder to fall asleep in the evening, and a clock left behind costs more.',
    sources: [PHILLIPS],
    firm: 'firm',
    doubt:
      'That there is a clock, and where, is firm. In a night at the usual hours it changes little, here as in an animal without one: it sets when sleep comes more than how much. Its light is not on this board.',
    tables: { less: swing(how.clock.less.swing), more: swing(how.clock.more.swing) },
    unit: 1
  }
];

/** Every group, by name. */
export const GROUP_IDS: readonly GroupId[] = GROUPS.map((group) => group.id);

const within = (level: number): number => (level > 2 ? 2 : level > 0 ? level : 0);

/**
 * What something takes of a group: a strength of the group's table for less, all night or at
 * each second of it. For orexin that is the share of it that is gone; for adenosine it is cups
 * of coffee at their strongest.
 */
export type Taken = number | ((seconds: number) => number);

/** What is taken of each group in a night, each by what takes it. */
export type TakenOf = Partial<Record<GroupId, readonly Taken[]>>;

/** How a group stands through a night. */
export interface Standing {
  /** True where it is the same all night. */
  steady: boolean;
  /** The level it is set to at a second, before anything is taken of it. */
  set(seconds: number): number;
  /** How strong its table for less is at that second, and its table for more: one of them is nothing. */
  less(seconds: number): number;
  more(seconds: number): number;
  /** Its level at that second: what it is set to, times what is left of it. Never under none. */
  level(seconds: number): number;
}

/**
 * How each group stands through a night. `levels` are as they are from lights-out; an event of
 * the kind `level` sets a group's level from its moment on, and nothing before it; `taken` is
 * what the night's conditions and substances take of each group.
 *
 * Whatever takes of a group has its share of what the others leave, and the group's level is
 * what it is set to, times what is left. With one thing taking and the level as it is, the
 * table for less is exactly as strong as that thing says; with nothing taking, exactly as
 * strong as the level says.
 */
export function standingOf(levels: Levels | undefined, events: readonly UserEvent[], taken: TakenOf = {}): Record<GroupId, Standing> {
  const standing = {} as Record<GroupId, Standing>;
  for (const group of GROUPS) {
    const from = within(levels?.[group.id] ?? 1);
    // The moments its level is set at, in order: by the moment and then by the level, never by where each stands in the log.
    const moments = events
      .filter((event) => event.kind === 'level' && event.group === group.id)
      .map((event) => ({ at: event.at, level: within(event.level ?? 1) }))
      .sort((a, b) => a.at - b.at || a.level - b.level);
    const takers = taken[group.id] ?? [];
    const set = (seconds: number): number => {
      let level = from;
      for (const one of moments) {
        if (one.at > seconds) break;
        level = one.level;
      }
      return level;
    };
    const gone = (seconds: number): number => {
      let all = 0;
      for (const one of takers) {
        const share = typeof one === 'number' ? one : one(seconds);
        all = all + share - group.unit * all * share;
      }
      return all;
    };
    const less = (seconds: number): number => Math.max(0, (1 - set(seconds)) / group.unit + set(seconds) * gone(seconds));
    const more = (seconds: number): number => Math.max(0, set(seconds) * (1 - group.unit * gone(seconds)) - 1);
    standing[group.id] = {
      steady: moments.length === 0 && takers.every((one) => typeof one === 'number'),
      set,
      less,
      more,
      level: (seconds) => Math.max(0, set(seconds) * (1 - group.unit * gone(seconds)))
    };
  }
  return standing;
}

/**
 * The patches that the groups of a night make: for each, its table for less or its table for
 * more, as strong as the group stands from a healthy sleeper's. A group that is as it is all
 * night, with nothing taken of it, makes no patch.
 */
export function levelPatches(levels: Levels | undefined, events: readonly UserEvent[], taken: TakenOf = {}): Patch[] {
  const patches: Patch[] = [];
  const standing = standingOf(levels, events, taken);
  for (const group of GROUPS) {
    const { steady, less, more } = standing[group.id];
    if (steady) {
      if (less(0) > 0) patches.push({ from: group.id, changes: group.tables.less, amount: less(0) });
      else if (more(0) > 0) patches.push({ from: group.id, changes: group.tables.more, amount: more(0) });
      continue;
    }
    patches.push({ from: group.id, changes: group.tables.less, course: less });
    // Its table for more has a part only where it is set over a healthy sleeper's at some moment.
    const over =
      (levels?.[group.id] ?? 1) > 1 || events.some((event) => event.kind === 'level' && event.group === group.id && (event.level ?? 1) > 1);
    if (over) patches.push({ from: group.id, changes: group.tables.more, course: more });
  }
  return patches;
}
