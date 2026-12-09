// What each group of neurons does to a night, in numbers.
//
// The level of a group goes from 0 (none of it, as a lesion would leave) through 1 (as it is in a
// healthy sleeper) to 2 (twice as much). A level changes parameters of the engine and nothing else
// (see ../model/mechanisms.ts, where the changes are listed by name). The numbers here say how
// large each change is with the group gone, and with twice as much of it; between, and beyond a
// healthy sleeper's level, a change grows in proportion.
//
// Two of the tables are not new. With no orexin a night is a night of narcolepsy at its most
// severe, and with adenosine's signal lowered it is a night after coffee: those numbers are the
// condition's and the substance's own, read from where they are registered.

import { conditions } from './conditions.ts';
import { p, tuned } from './registry.ts';
import { substances } from './substances.ts';

/** A size that no source gives: it is set so that a night with the group at one end of its range is what the sources describe. */
const SIZE = (what: string) => tuned(`${what} (rows mechanisms.*)`);
const LESION = SIZE(
  'with the preoptic group gone, about 40 to 50 % of sleep is lost and the rest is in pieces, as rats with lesions of it on both sides lose (Arrigoni and Fuller 2022, in the review’s text as Europe PMC gives it: https://europepmc.org/article/MED/35328326)'
);
const SILENT = SIZE(
  'with the wake groups silent, sleep comes fast and holds, and REM sleep comes early and long; with twice as much of them, sleep is slow to come, light and broken, and REM sleep is held off'
);
const LONG_DAY = SIZE(
  'with twice the adenosine a night is the night after a day twice as long: sleep comes fast, deep and steady, as sleep pressure makes it'
);
const NO_CLOCK = SIZE('with no clock a night has no time of day: nothing pushes toward wake by morning, and REM periods do not lengthen');

export const mechanisms = {
  /**
   * Orexin, of the lateral hypothalamus. It holds the wake groups on, and so holds the switch
   * between sleep and wake where it is. With none of it the night is a night of narcolepsy.
   */
  orexin: {
    less: conditions.narcolepsy,
    more: {
      onset: p(
        'mechanism.orexin.more.onset',
        1.3,
        'times',
        'Orexin at twice its level: how long falling asleep takes, against a healthy sleeper. Wake holds.',
        SIZE('a night with twice the orexin: sleep slower to come and steadier once it has')
      ),
      awakens: p(
        'mechanism.orexin.more.awakens',
        0.7,
        'times',
        'How many times as likely an arousal is to become an awakening: the state that is held is not let go of.',
        SIZE('a night with twice the orexin: fewer awakenings')
      ),
      firstNrem: p(
        'mechanism.orexin.more.first_nrem',
        1.12,
        'times',
        'How long the first NREM episode is, against a healthy sleeper: REM sleep is held off a little longer.',
        SIZE('a night with twice the orexin: the first REM period later')
      )
    }
  },
  /**
   * Wake tone: the groups that make noradrenaline (the locus coeruleus), serotonin (the dorsal
   * raphe) and histamine (the tuberomammillary nucleus), taken together. They are active in wake,
   * less so in NREM sleep and silent in REM sleep, and they move the same numbers of a night.
   */
  wakeTone: {
    less: {
      onset: p(
        'mechanism.wake_tone.less.onset',
        0.55,
        'times',
        'The wake groups silent: how long falling asleep takes, against a healthy sleeper. Nothing holds sleep off.',
        SILENT
      ),
      arousals: p('mechanism.wake_tone.less.arousals', 0.7, 'times', 'How many times as many arousals there are.', SILENT),
      awakens: p(
        'mechanism.wake_tone.less.awakens',
        0.7,
        'times',
        'How many times as likely an arousal is to become an awakening.',
        SILENT
      ),
      rem: p(
        'mechanism.wake_tone.less.rem',
        1.35,
        'times',
        'How long the longest REM periods are, against a healthy sleeper: nothing holds REM sleep off.',
        SILENT
      ),
      firstNrem: p(
        'mechanism.wake_tone.less.first_nrem',
        0.7,
        'times',
        'How long the first NREM episode is: the first REM period comes early.',
        SILENT
      )
    },
    more: {
      onset: p(
        'mechanism.wake_tone.more.onset',
        1.9,
        'times',
        'The wake groups at twice their level: how long falling asleep takes, against a healthy sleeper.',
        SILENT
      ),
      steady: p(
        'mechanism.wake_tone.more.steady',
        0.72,
        'times',
        'How much the walk toward sleep wanders, against a healthy sleeper’s: the less it does, the less often sleep comes early by chance.',
        SILENT
      ),
      arousals: p('mechanism.wake_tone.more.arousals', 1.6, 'times', 'How many times as many arousals there are.', SILENT),
      awakens: p(
        'mechanism.wake_tone.more.awakens',
        1.5,
        'times',
        'How many times as likely an arousal is to become an awakening.',
        SILENT
      ),
      depth: p(
        'mechanism.wake_tone.more.depth',
        0.82,
        'times',
        'What is left of the deepening of NREM sleep by sleep pressure: sleep stays light.',
        SILENT
      ),
      rem: p('mechanism.wake_tone.more.rem', 0.6, 'times', 'How long the longest REM periods are: REM sleep is held off.', SILENT),
      firstNrem: p(
        'mechanism.wake_tone.more.first_nrem',
        1.4,
        'times',
        'How long the first NREM episode is: the first REM period comes late.',
        SILENT
      ),
      heart: p(
        'mechanism.wake_tone.more.heart',
        6,
        'beats a minute',
        'How much faster the heart beats in sleep, in every stage of it.',
        SIZE('a night with twice the wake tone: a faster heart in sleep')
      )
    }
  },
  /**
   * The preoptic group: the neurons of the ventrolateral and median preoptic nuclei that are
   * active in sleep and quiet the wake groups, by GABA and galanin. With none of them sleep still
   * comes, and does not hold.
   */
  preoptic: {
    less: {
      onset: p(
        'mechanism.preoptic.less.onset',
        2.2,
        'times',
        'The preoptic group gone: how long falling asleep takes, against a healthy sleeper.',
        LESION
      ),
      steady: p(
        'mechanism.preoptic.less.steady',
        0.72,
        'times',
        'How much the walk toward sleep wanders, against a healthy sleeper’s: the less it does, the less often sleep comes early by chance.',
        LESION
      ),
      arousals: p(
        'mechanism.preoptic.less.arousals',
        2.2,
        'times',
        'How many times as many arousals there are: sleep is in pieces.',
        LESION
      ),
      awakens: p('mechanism.preoptic.less.awakens', 2.3, 'times', 'How many times as likely an arousal is to become an awakening.', LESION),
      staysAwake: p(
        'mechanism.preoptic.less.stays_awake',
        0.67,
        'times',
        'The exponent of how long awakenings last, against a healthy sleeper’s: the smaller it is, the more of them are long. It is set so that about 40 to 50 % of sleep is lost.',
        LESION
      ),
      episodes: p(
        'mechanism.preoptic.less.episodes',
        0.55,
        'times',
        'How long an NREM episode is before REM sleep can follow it, against a healthy sleeper’s: sleep that is in pieces still reaches REM sleep, in shorter turns.',
        LESION
      ),
      depth: p(
        'mechanism.preoptic.less.depth',
        0.7,
        'times',
        'What is left of the deepening of NREM sleep by sleep pressure.',
        SIZE('a night with the preoptic group gone: lighter sleep')
      )
    },
    more: {
      onset: p(
        'mechanism.preoptic.more.onset',
        0.75,
        'times',
        'The preoptic group at twice its level: how long falling asleep takes, against a healthy sleeper.',
        SIZE('a night with twice the preoptic group: sleep sooner, deeper and steadier')
      ),
      arousals: p(
        'mechanism.preoptic.more.arousals',
        0.65,
        'times',
        'How many times as many arousals there are.',
        SIZE('a night with twice the preoptic group: fewer arousals')
      ),
      awakens: p(
        'mechanism.preoptic.more.awakens',
        0.6,
        'times',
        'How many times as likely an arousal is to become an awakening.',
        SIZE('a night with twice the preoptic group: fewer awakenings')
      ),
      depth: p(
        'mechanism.preoptic.more.depth',
        1.15,
        'times',
        'How much more sleep pressure deepens NREM sleep.',
        SIZE('a night with twice the preoptic group: deeper sleep')
      )
    }
  },
  /**
   * Adenosine: what builds up through the hours awake and is cleared in sleep. It is the engine's
   * sleep pressure under another name. A cup of coffee blocks a share of its signal; with all of
   * it blocked the changes are the cup's, as many times over.
   */
  adenosine: {
    cup: p(
      'mechanism.adenosine.cup',
      0.3,
      'share',
      'How much of adenosine’s signal a cup of coffee blocks when the caffeine in the body is at its highest: a cup is adenosine at 0.7 of its level.',
      SIZE('a night with adenosine’s signal lowered is a night after coffee, as many cups as it takes')
    ),
    less: substances.caffeine,
    more: {
      onset: p(
        'mechanism.adenosine.more.onset',
        0.5,
        'times',
        'Adenosine at twice its level, as after a day twice as long: how long falling asleep takes, against a healthy sleeper.',
        LONG_DAY
      ),
      depth: p('mechanism.adenosine.more.depth', 1.3, 'times', 'How much more sleep pressure deepens NREM sleep.', LONG_DAY),
      arousals: p('mechanism.adenosine.more.arousals', 0.8, 'times', 'How many times as many arousals there are.', LONG_DAY),
      awakens: p(
        'mechanism.adenosine.more.awakens',
        0.7,
        'times',
        'How many times as likely an arousal is to become an awakening.',
        LONG_DAY
      )
    }
  },
  /**
   * The clock, of the suprachiasmatic nucleus: a swing of 24 hours that pushes toward wake by day
   * and lets sleep through at night, and lengthens REM sleep toward morning. Its level is how far
   * it swings: none of it is a night without a time of day.
   */
  clock: {
    less: {
      swing: p(
        'mechanism.clock.less.swing',
        0,
        'times',
        'The clock gone: what is left of its daily swing, in its push toward wake and in the lengthening of REM sleep toward morning.',
        NO_CLOCK
      )
    },
    more: {
      swing: p(
        'mechanism.clock.more.swing',
        2,
        'times',
        'The clock at twice its level: how many times as far it swings.',
        SIZE('a night with a clock that swings twice as far')
      )
    }
  }
};
