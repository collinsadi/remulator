// What each substance does to a night, in numbers.
//
// A substance changes parameters of the engine and does nothing else (see ../model/causes.ts,
// where the changes are listed by name). Each change is written for one everyday unit of the
// substance in the body: a cup of coffee, a drink, a tablet. How much of it is in the body at
// each hour of the night follows from when it was taken and how fast the body clears it.

import { p, read, tuned, unread } from './registry.ts';

const LANDOLT = read(
  'Landolt HP, Werth E, Borbély AA, Dijk DJ. 1995. Caffeine intake (200 mg) in the morning affects human sleep and EEG power spectra at night. Brain Res 675(1–2):67–74',
  'Abstract, as Europe PMC gives it: in nine men who took 200 mg at 07:10, caffeine in the saliva was highest an hour later (17 µmol/l) and at 3 µmol/l by 23:00, which is half every six hours; sleep that night was shorter and less efficient, its slowest waves weaker and its spindle range stronger',
  'https://europepmc.org/article/MED/7796154'
);
const DRAKE = read(
  'Drake C, Roehrs T, Shambroom J, Roth T. 2013. Caffeine effects on sleep taken 0, 3, or 6 hours before going to bed. J Clin Sleep Med 9(11):1195–1200',
  'Abstract, as Europe PMC gives it: 400 mg taken at bedtime, three hours before or six hours before each disturbed sleep against a placebo, and total sleep time was reduced even at six hours',
  'https://europepmc.org/article/MED/24235903'
);
const EBRAHIM = read(
  'Ebrahim IO, Shapiro CM, Williams AJ, Fenwick PB. 2013. Alcohol and sleep I: effects on normal sleep. Alcohol Clin Exp Res 37(4):539–549',
  'Abstract, as Europe PMC gives it: at every dose alcohol shortens the time to fall asleep, consolidates the first half of sleep and disrupts the second, and delays the first REM period; slow wave sleep is increased in the first half; REM sleep over the night is reduced at moderate and high doses',
  'https://europepmc.org/article/MED/23347102'
);
const BABSON = read(
  'Babson KA, Sottile J, Morabito D. 2017. Cannabis, cannabinoids, and sleep: a review of the literature. Curr Psychiatry Rep 19(4):23',
  'Abstract, as Europe PMC gives it: THC may decrease the time to fall asleep. That REM sleep is reduced is described in the literature the review covers, and is not in its abstract',
  'https://europepmc.org/article/MED/28349316'
);
const BRUNNER = read(
  'Brunner DP, Dijk DJ, Münch M, Borbély AA. 1991. Effect of zolpidem on sleep and sleep EEG spectra in healthy young men. Psychopharmacology 104(1):1–5',
  'Abstract, as Europe PMC gives it: 10 mg at bedtime reduced REM sleep; in NREM sleep the EEG had less power at 1.25 to 2.5 Hz and at 5.25 to 10 Hz and more in the spindle range (12.25 to 13 Hz), over the first four hours of sleep',
  'https://europepmc.org/article/MED/1881993'
);
const WICHNIAK = read(
  'Wichniak A, Wierzbicka A, Walęcka M, Jernajczyk W. 2017. Effects of antidepressants on sleep. Curr Psychiatry Rep 19(9):63',
  'Abstract, as Europe PMC gives it: some antidepressants may bring on or worsen restless legs, bruxism, REM sleep behaviour disorder and nightmares. That most of them push REM sleep later and reduce it is the review’s subject, and is not in its abstract',
  'https://europepmc.org/article/MED/28791566'
);
const HABA_RUBIO = read(
  'Haba-Rubio J, Marti-Soler H, Marques-Vidal P, et al. 2016. Prevalence and determinants of periodic limb movements in the general population. Ann Neurol 79(3):464–474',
  'Abstract, as Europe PMC gives it: in 2,162 people, taking an antidepressant went with having more than 15 periodic limb movements an hour of sleep, whatever else was allowed for',
  'https://europepmc.org/article/MED/26703954'
);
const FERRACIOLI = read(
  'Ferracioli-Oda E, Qawasmi A, Bloch MH. 2013. Meta-analysis: melatonin for the treatment of primary sleep disorders. PLoS One 8(5):e63773',
  'Abstract, as Europe PMC gives it: over 19 studies and 1,683 people with a primary sleep disorder, melatonin shortened the time to fall asleep by 7.06 minutes (95 % confidence interval 4.37 to 9.75) and lengthened sleep by 8.25 minutes (1.74 to 14.75)',
  'https://europepmc.org/article/MED/23691095'
);
const BOLLA = read(
  'Bolla KI, Lesage SR, Gamaldo CE, et al. 2008. Sleep disturbance in heavy marijuana users. Sleep 31(6):901–908',
  'Abstract, as Europe PMC gives it: on the second night after stopping, 17 heavy users slept less than 14 people who used nothing, less efficiently and with less slow wave sleep, took longer to fall asleep, and came to REM sleep sooner',
  'https://europepmc.org/article/MED/18548836'
);
const SCHENCK = read(
  'Schenck CH, Mahowald MW, Kim SW, O’Connor KA, Hurwitz TD. 1992. Prominent eye movements during NREM sleep and REM sleep behavior disorder associated with fluoxetine treatment of depression and obsessive-compulsive disorder. Sleep 15(3):226–235',
  'Abstract, as Europe PMC gives it: prominent eye movements in NREM sleep in 20 of 41 people taking fluoxetine (48.8 %), in 3 of 52 taking a tricyclic and in 1 of 30 normal sleepers',
  'https://europepmc.org/article/MED/1621023'
);
const SIMOU = read(
  'Simou E, Britton J, Leonardi-Bee J. 2018. Alcohol and the risk of sleep apnoea: a systematic review and meta-analysis. Sleep Med 42:38–46',
  'Abstract, as Europe PMC gives it: over 21 studies, people who drink more have sleep apnoea a quarter more often (relative risk 1.25, 95 % confidence interval 1.13 to 1.38)',
  'https://europepmc.org/article/MED/29458744'
);
const HOLBROOK = read(
  'Holbrook AM, Crowther R, Lotter A, Cheng C, King D. 2000. Meta-analysis of benzodiazepine use in the treatment of insomnia. CMAJ 162(2):225–233',
  'Abstract, as Europe PMC gives it: over 45 trials and 2,672 people with insomnia, benzodiazepines lengthened sleep by 61.8 minutes (95 % confidence interval 37.4 to 86.2) and shortened the time to fall asleep by 4.2 minutes (−0.7 to 9.2)',
  'https://europepmc.org/article/MED/10674059'
);
const CLEARED = unread(
  'No source was opened for it. Textbooks of pharmacology give the rates at which the body clears each substance; they differ widely from person to person',
  'Not taken from a source that was read'
);
const SIZE = (rows: string) => tuned(`${rows}. The direction is the source's; how much is set here`);

export const substances = {
  /** Coffee: one unit is a cup, about 100 mg of caffeine. */
  caffeine: {
    rises: p('substance.caffeine.rises', 1, 'h', 'How long after a cup the caffeine in the body is at its highest.', LANDOLT),
    halfLife: p('substance.caffeine.half_life', 6, 'h', 'How long the body then takes to clear half of it.', LANDOLT),
    onset: p(
      'substance.caffeine.onset',
      1.45,
      'times',
      'A cup’s worth in the body: how many times weaker the pull toward sleep is.',
      SIZE('how long falling asleep takes after coffee (row conditions.caffeine.onset)')
    ),
    depth: p(
      'substance.caffeine.depth',
      0.9,
      'times',
      'What is left of the deepening of NREM sleep by sleep pressure.',
      SIZE('deep sleep after coffee (row conditions.caffeine.deep_sleep)')
    ),
    arousals: p('substance.caffeine.arousals', 1.12, 'times', 'How many times more arousals there are.', DRAKE),
    awakens: p(
      'substance.caffeine.awakens',
      1.2,
      'times',
      'How many times likelier an arousal is to become an awakening.',
      SIZE('sleep lost to coffee (row conditions.caffeine.sleep)')
    ),
    spindles: p('substance.caffeine.spindles', 1.06, 'times', 'How many times more spindles there are.', LANDOLT)
  },
  /** Alcohol: one unit is a drink. The body clears it at a steady rate, and sleep pays for it afterwards. */
  alcohol: {
    absorbed: p('substance.alcohol.absorbed', 0.75, 'h', 'How long a drink takes to be in the blood.', CLEARED),
    clearedPerHour: p(
      'substance.alcohol.cleared_per_hour',
      0.6,
      'drinks an hour',
      'How fast the body clears it: at the same rate whatever is left.',
      CLEARED
    ),
    onset: p(
      'substance.alcohol.onset',
      0.8,
      'times',
      'A drink’s worth in the blood: how long falling asleep takes, against without it.',
      SIZE('how long falling asleep takes after drinking (row conditions.alcohol.onset)')
    ),
    depth: p(
      'substance.alcohol.depth',
      1.1,
      'times',
      'How many times more sleep pressure deepens NREM sleep.',
      SIZE('deep sleep in the first half of the night after drinking (row conditions.alcohol.deep_first_half)')
    ),
    rem: p(
      'substance.alcohol.rem',
      0.8,
      'times',
      'What is left of the length of REM periods.',
      SIZE('REM sleep after drinking (row conditions.alcohol.rem)')
    ),
    firstNrem: p(
      'substance.alcohol.first_nrem',
      1.12,
      'times',
      'How many times longer the first NREM episode is: the first REM period comes late.',
      SIZE('the time to the first REM sleep after drinking (row conditions.alcohol.rem_latency)')
    ),
    awakens: p(
      'substance.alcohol.awakens',
      0.85,
      'times',
      'How likely an arousal is to become an awakening, against without it: sleep holds better while it lasts.',
      SIZE('wake in the first half of the night after drinking')
    ),
    snores: p('substance.alcohol.snores', 0.15, '0–1', 'How much louder the sleeper snores.', CLEARED),
    apnea: p('substance.alcohol.apnea', 1.25, 'times', 'How many times more often a throat that closes in sleep does so.', SIMOU),
    reboundHours: p('substance.alcohol.rebound_hours', 4, 'h', 'How long after the last of it is cleared sleep is restless.', EBRAHIM),
    reboundArousals: p(
      'substance.alcohol.rebound_arousals',
      1.2,
      'times',
      'A drink’s worth of that restlessness: how many times more arousals there are.',
      SIZE('wake in the second half of the night after drinking (row conditions.alcohol.second_half)')
    ),
    reboundAwakens: p(
      'substance.alcohol.rebound_awakens',
      1.3,
      'times',
      'How many times likelier an arousal is to become an awakening.',
      SIZE('wake in the second half of the night after drinking (row conditions.alcohol.second_half)')
    ),
    reboundRem: p(
      'substance.alcohol.rebound_rem',
      1.12,
      'times',
      'How many times longer REM periods are: REM sleep comes back.',
      SIZE('REM sleep in the second half of the night after drinking')
    )
  },
  /** Cannabis: one unit is a usual dose, smoked. */
  cannabis: {
    rises: p('substance.cannabis.rises', 0.25, 'h', 'How long after a dose its effect is at its highest.', CLEARED),
    halfLife: p('substance.cannabis.half_life', 3, 'h', 'How long the effect then takes to halve.', CLEARED),
    onset: p(
      'substance.cannabis.onset',
      0.8,
      'times',
      'A dose’s worth of the effect: how long falling asleep takes, against without it.',
      BABSON
    ),
    rem: p('substance.cannabis.rem', 0.8, 'times', 'What is left of the length of REM periods.', BABSON)
  },
  /** A sleeping pill of the kind that acts where benzodiazepines do: one unit is a tablet. */
  sleepingPill: {
    rises: p('substance.sleeping_pill.rises', 0.75, 'h', 'How long after a tablet its effect is at its highest.', CLEARED),
    halfLife: p('substance.sleeping_pill.half_life', 5, 'h', 'How long the effect then takes to halve.', CLEARED),
    onset: p(
      'substance.sleeping_pill.onset',
      0.65,
      'times',
      'A tablet’s worth of the effect: how long falling asleep takes, against without it.',
      SIZE('how long falling asleep takes after a tablet (row conditions.sleeping_pill.onset)')
    ),
    awakens: p(
      'substance.sleeping_pill.awakens',
      0.35,
      'times',
      'How likely an arousal is to become an awakening, against without it.',
      SIZE('awakenings after a tablet (row conditions.sleeping_pill.awakenings)')
    ),
    staysAsleep: p(
      'substance.sleeping_pill.stays_asleep',
      1.5,
      'times',
      'How many times larger the exponent is by which long awakenings get rare: those there are, are shorter.',
      HOLBROOK
    ),
    arousals: p('substance.sleeping_pill.arousals', 0.85, 'times', 'How many arousals there are, against without it.', HOLBROOK),
    spindles: p('substance.sleeping_pill.spindles', 1.3, 'times', 'How many times more spindles there are.', BRUNNER),
    slowWaves: p('substance.sleeping_pill.slow_waves', 0.85, 'times', 'What is left of the size of slow waves.', BRUNNER),
    depth: p('substance.sleeping_pill.depth', 0.9, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', BRUNNER),
    rem: p('substance.sleeping_pill.rem', 0.5, 'times', 'What is left of the length of REM periods.', BRUNNER)
  },
  /** An antidepressant taken every day: one unit is a usual daily dose, and it is in the body all night. */
  antidepressant: {
    rem: p('substance.antidepressant.rem', 0.6, 'times', 'A usual dose: what is left of the length of REM periods.', WICHNIAK),
    firstNrem: p(
      'substance.antidepressant.first_nrem',
      1.5,
      'times',
      'How many times longer the first NREM episode is: the first REM period comes late.',
      WICHNIAK
    ),
    held: p('substance.antidepressant.held', 0.05, 'share', 'The share of REM sleep in which the chin keeps some of its tone.', WICHNIAK),
    limbs: p(
      'substance.antidepressant.limbs',
      3,
      'per hour',
      'How often a run of leg movements begins, in an hour of light NREM sleep without one.',
      HABA_RUBIO
    ),
    eyes: p(
      'substance.antidepressant.eyes',
      0.5,
      'per minute',
      'Rapid eye movements a minute in light NREM sleep, where there should be none.',
      SCHENCK
    )
  },
  /** Melatonin in the evening: one unit is a tablet. It moves the clock and eases falling asleep. */
  melatonin: {
    earlier: p('substance.melatonin.earlier', 0.75, 'h', 'A tablet: how much earlier the body clock runs.', FERRACIOLI),
    onset: p('substance.melatonin.onset', 0.68, 'times', 'How long falling asleep takes, against without it.', FERRACIOLI)
  },
  /** The nights after stopping something that held REM sleep down: one unit is the stopping of a heavy habit. */
  withdrawal: {
    firstNrem: p(
      'substance.withdrawal.first_nrem',
      0.65,
      'times',
      'What is left of the first NREM episode: the first REM period comes early.',
      BOLLA
    ),
    skips: p(
      'substance.withdrawal.skips',
      0.4,
      'times',
      'How often the first REM period is passed over, against a healthy sleeper: seldom.',
      BOLLA
    ),
    rem: p(
      'substance.withdrawal.rem',
      1.3,
      'times',
      'How many times longer REM periods are.',
      SIZE('REM sleep in the nights after stopping (row conditions.withdrawal.rem)')
    ),
    eyes: p(
      'substance.withdrawal.eyes',
      1.3,
      'times',
      'How many times more bursts of eye movements there are in REM sleep.',
      SIZE('eye movements in REM sleep in the nights after stopping')
    ),
    onset: p('substance.withdrawal.onset', 1.6, 'times', 'How many times weaker the pull toward sleep is.', BOLLA),
    depth: p('substance.withdrawal.depth', 0.85, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', BOLLA),
    awakens: p('substance.withdrawal.awakens', 1.35, 'times', 'How many times likelier an arousal is to become an awakening.', BOLLA)
  },
  /** How much more a second unit does than the first: less than as much again. */
  more: p(
    'substance.more',
    0.5,
    'share',
    'What each unit after the first adds, as a share of what the first does: two cups do one and a half times what one does.',
    tuned('no row holds it: a rule of this project’s own, so that a large dose takes no number past nothing')
  )
};
