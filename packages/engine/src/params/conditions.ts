// What each condition does to a night, in numbers.
//
// A condition changes parameters of the engine and does nothing else (see ../model/causes.ts,
// where the changes are listed by name). How large each change is at the condition's most severe
// is a parameter like any other, and is registered here with where it comes from.

import { p, read, tuned } from './registry.ts';

/** A number of a condition that is set so that a measured sign of it comes out as published: `rows` names the sign and where it is held. */
const set = (rows: string) => tuned(rows);
const INSOMNIA = set('the time it takes to fall asleep and the time awake in the night, in insomnia (rows conditions.insomnia.*)');
const NARCOLEPSY = set(
  'how often REM sleep comes within 15 minutes of falling asleep, and how broken the night is, in narcolepsy (rows conditions.narcolepsy.*)'
);
const DEPRESSION = set(
  'an early first REM period, less deep sleep, denser eye movements and early waking, in depression (rows conditions.depression.*)'
);
const NIGHTMARES = set(
  'awakenings out of REM sleep with a racing heart, and REM sleep in shorter stretches (rows conditions.nightmares.*)'
);
const LIMBS = set('leg movements in series an hour of sleep, in each class of severity (rows conditions.limbs.*)');
const BRUXISM = set('episodes of teeth grinding an hour of sleep (rows conditions.bruxism.*)');
const ENACTED = set(
  'the share of REM sleep in which the chin muscle is active, and movement in REM sleep (rows conditions.rem_behaviour.*)'
);
const OUT_OF_DEEP = set('arousals out of deep sleep in a night, and when they come (rows conditions.sleepwalking.*)');
const JET_LAG = set('less sleep, and more of the night awake in its first half, after a day moved forward (rows conditions.jet_lag.*)');

const INDEX = tuned('the index a scorer counts from a recording, in each class of severity (rows conditions.apnea.index_*)');
const BRADLEY = read(
  'Bradley TD, Logan AG, Kimoff RJ, et al. 2005. Continuous positive airway pressure for central sleep apnea and heart failure. N Engl J Med 353(19):2025–2033',
  'Abstract, as Europe PMC gives it: in 258 people with heart failure and central sleep apnea (40 ± 16 events an hour), three months of the mask took 21 ± 16 events an hour off, against 2 ± 18 without it',
  'https://europepmc.org/article/MED/16282177'
);

export const conditions = {
  obstructive: {
    perHour: p(
      'condition.obstructive_apnea.per_hour',
      80,
      'per hour',
      'Obstructive sleep apnea at its most severe: how often the throat closes or narrows in an hour of breathing freely in light NREM sleep on a side.',
      INDEX
    ),
    snores: p('condition.obstructive_apnea.snores', 0.75, '0–1', 'And how loudly the sleeper snores between, on the back.', INDEX)
  },
  central: {
    perHour: p(
      'condition.central_apnea.per_hour',
      112,
      'per hour',
      'Central sleep apnea at its most severe: how often the effort to breathe stops or wanes in an hour of breathing freely in light NREM sleep on a side.',
      INDEX
    )
  },
  insomnia: {
    onset: p(
      'condition.insomnia.onset',
      6,
      'times',
      'Insomnia at its most severe: how many times weaker the pull toward sleep is.',
      INSOMNIA
    ),
    steady: p(
      'condition.insomnia.steady',
      0.65,
      'times',
      'What is left of the wandering of the walk toward sleep: with less of it, sleep does not come by chance either.',
      INSOMNIA
    ),
    awakens: p('condition.insomnia.awakens', 1.6, 'times', 'How many times likelier an arousal is to become an awakening.', INSOMNIA),
    staysAwake: p(
      'condition.insomnia.stays_awake',
      0.8,
      'times',
      'What is left of the exponent by which long awakenings get rare: less of it, and they are longer.',
      INSOMNIA
    ),
    arousals: p('condition.insomnia.arousals', 1.25, 'times', 'How many times more arousals there are.', INSOMNIA),
    depth: p('condition.insomnia.depth', 0.88, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', INSOMNIA)
  },
  narcolepsy: {
    remAtOnset: p(
      'condition.narcolepsy.rem_at_onset',
      0.6,
      'chance',
      'Narcolepsy at its most severe: the chance that REM sleep comes within minutes of falling asleep.',
      NARCOLEPSY
    ),
    onset: p(
      'condition.narcolepsy.onset',
      0.4,
      'times',
      'How long falling asleep takes, against a healthy sleeper: sleep comes fast.',
      NARCOLEPSY
    ),
    awakens: p('condition.narcolepsy.awakens', 1.8, 'times', 'How many times likelier an arousal is to become an awakening.', NARCOLEPSY),
    arousals: p('condition.narcolepsy.arousals', 1.5, 'times', 'How many times more arousals there are.', NARCOLEPSY)
  },
  depression: {
    firstNrem: p(
      'condition.depression.first_nrem',
      0.55,
      'times',
      'Depression at its most severe: what is left of the first NREM episode, so that the first REM period comes early.',
      DEPRESSION
    ),
    firstRem: p('condition.depression.first_rem', 1.3, 'times', 'How many times longer the first REM period is.', DEPRESSION),
    skips: p(
      'condition.depression.skips',
      0.3,
      'times',
      'How often the first REM period is passed over, against a healthy sleeper: seldom.',
      DEPRESSION
    ),
    depth: p('condition.depression.depth', 0.72, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', DEPRESSION),
    eyes: p('condition.depression.eyes', 1.35, 'times', 'How many times more bursts of eye movements there are in REM sleep.', DEPRESSION),
    early: p(
      'condition.depression.early',
      2.2,
      'times',
      'How many times more strongly awakenings grow likelier and longer as sleep pressure runs out toward morning.',
      DEPRESSION
    )
  },
  nightmares: {
    arousals: p(
      'condition.nightmares.arousals',
      1.5,
      'times',
      'Nightmares at their worst: how many times more arousals there are in REM sleep.',
      NIGHTMARES
    ),
    awakens: p(
      'condition.nightmares.awakens',
      2,
      'times',
      'How many times likelier an arousal in REM sleep is to become an awakening.',
      NIGHTMARES
    ),
    heart: p(
      'condition.nightmares.heart',
      2.5,
      'times',
      'How many times as much the heart quickens at an awakening out of REM sleep.',
      NIGHTMARES
    ),
    eyes: p('condition.nightmares.eyes', 1.25, 'times', 'How many times more bursts of eye movements there are in REM sleep.', NIGHTMARES),
    depth: p('condition.nightmares.depth', 0.9, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', NIGHTMARES)
  },
  jetLag: {
    hours: p(
      'condition.jet_lag.hours',
      6,
      'h',
      'Jet lag at its worst: hours by which the body clock runs behind the clock on the wall, as after a flight east across that many time zones.',
      JET_LAG
    )
  },
  limbs: {
    perHour: p(
      'condition.limb_movements.per_hour',
      13,
      'per hour',
      'Periodic limb movements at their most severe: how often a run of leg movements begins, in an hour of light NREM sleep without one.',
      LIMBS
    )
  },
  bruxism: {
    withArousal: p(
      'condition.bruxism.with_arousal',
      0.76,
      'chance',
      'Bruxism at its most severe: the chance that an arousal in light NREM sleep brings an episode of grinding with it.',
      BRUXISM
    )
  },
  remBehaviour: {
    held: p(
      'condition.rem_behaviour.held',
      0.12,
      'share',
      'REM sleep behaviour disorder at its most severe: the share of REM sleep in which the chin keeps some of its tone.',
      ENACTED
    ),
    twitches: p('condition.rem_behaviour.twitches', 3, 'times', 'How many times more twitches there are in REM sleep.', ENACTED),
    twitchSize: p('condition.rem_behaviour.twitch_size', 2.5, 'times', 'How many times higher they are.', ENACTED),
    limbs: p('condition.rem_behaviour.limbs', 12, 'per hour of REM', 'How often a limb jerks in REM sleep.', ENACTED),
    talks: p('condition.rem_behaviour.talks', 4, 'per hour of REM', 'How often the sleeper talks or shouts in REM sleep.', ENACTED)
  },
  sleepwalking: {
    perHour: p(
      'condition.sleepwalking.per_hour',
      1.2,
      'per hour of deep sleep',
      'Sleepwalking and sleep terrors at their most severe: how often the body rouses out of deep sleep while the cortex sleeps on.',
      OUT_OF_DEEP
    )
  },
  pressure: {
    central: p(
      'condition.pressure.central',
      0.33,
      'times',
      'How often the effort to breathe still stops under a mask with air under pressure, against without it. Set so that the events counted in severe central sleep apnea come to about half, as the source found: the fewer there are, the more room each has. A closed throat the mask holds open.',
      BRADLEY
    )
  }
};
