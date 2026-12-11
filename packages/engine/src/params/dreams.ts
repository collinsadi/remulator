// The dream layer: what a sleeper is living through while asleep, which no recording shows
// outright, and the trace it leaves at the back of the head.
//
// At each moment of sleep there is no experience, an experience whose content would be lost on
// waking, or one that would be recalled. Which, is drawn by rule from the stage, the hour of the
// night and the sleeper's own readiness to recall a dream. Nothing here changes how a night is
// slept: the stages, the events and the body are what they were.

import { byRegion, group, p, range, read, tuned, unread } from './registry.ts';

const REPORTS = read(
  'Wong W, and others. 2025. A dream EEG and mentation database. Nat Commun 16:7495',
  'Table 4: the class of report by sleep stage, over 1,550 awakenings pooled from twenty studies with different protocols. N1: 88 % an experience recalled, 1 % an experience without recall of what it was, 11 % none (110 awakenings). N2: 56, 8 and 36 % (861). N3: 48, 11 and 41 % (64). REM: 81, 2 and 17 % (515)',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC12350935/'
);
const SERIAL = read(
  'Siclari F, LaRocque JJ, Postle BR, Tononi G. 2013. Assessing sleep consciousness within subjects using a serial awakening paradigm. Front Psychol 4:542',
  'Results and discussion, read in full through Europe PMC: seven sleepers, 44 nights, 741 questionings. In N2 and N3 the reports with content came later in the night than those of no experience (t(6) = −2.9, p = 0.03); in REM the hour made no sure difference (p = 0.2). By how much is not given: the size here is this project’s own. The sleepers differed from one another in what they reported',
  'https://europepmc.org/article/PMC/PMC3747360'
);
const HOT_ZONE = read(
  'Siclari F, Baird B, Perogamvros L, and others. 2017. The neural correlates of dreaming. Nat Neurosci 20(6):872–878',
  'Read on 6 December 2026: less power of 1 to 4 Hz over a parieto-occipital region on both sides in the 20 s before an awakening with experience, in NREM sleep (32 people) and in REM sleep (10), and more power of 20 to 50 Hz. Watching that region foretold the report 87 % of the time, with 64 electrodes. How many times less the power was is not in what was read: the sizes here are this project’s own',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC5462120/'
);
const NONE = unread(
  'No source was opened for it. Reports from serial awakenings describe experiences that go on for minutes and come and go within a stage',
  'A stand-in'
);

/** The stages the shares are given for, in the order of every list here. */
export const DREAM_STAGES = ['N1', 'N2', 'N3', 'REM'] as const;

export const experience = group({
  recalled: [
    p(
      'dream.recalled.n1',
      0.92,
      'share',
      'Of moments of N1 sleep: how many hold an experience that would be recalled on waking. The table gives 88 % of awakenings a scorer calls N1; a little more is drawn here, since a scorer calls N1 some moments this engine counts as N2.',
      tuned(
        'the class of report by scored stage (dreams.report.n1.recalled, dreams.report.n2.recalled), held to table 4 of the DREAM database'
      )
    ),
    p(
      'dream.recalled.n2',
      0.54,
      'share',
      'Of moments of N2 sleep: how many hold an experience that would be recalled. The table gives 56 % of awakenings a scorer calls N2; a little less is drawn here, for the same reason the other way.',
      tuned(
        'the class of report by scored stage (dreams.report.n1.recalled, dreams.report.n2.recalled), held to table 4 of the DREAM database'
      )
    ),
    p('dream.recalled.n3', 0.48, 'share', 'Of moments of N3 sleep: how many hold an experience that would be recalled.', REPORTS),
    p('dream.recalled.rem', 0.81, 'share', 'Of moments of REM sleep: how many hold an experience that would be recalled.', REPORTS)
  ],
  unrecalled: [
    p(
      'dream.unrecalled.n1',
      0.01,
      'share',
      'Of moments of N1 sleep: how many hold an experience whose content would be lost on waking.',
      REPORTS
    ),
    p('dream.unrecalled.n2', 0.08, 'share', 'Of moments of N2 sleep: how many hold an experience whose content would be lost.', REPORTS),
    p('dream.unrecalled.n3', 0.11, 'share', 'Of moments of N3 sleep: how many hold an experience whose content would be lost.', REPORTS),
    p('dream.unrecalled.rem', 0.02, 'share', 'Of moments of REM sleep: how many hold an experience whose content would be lost.', REPORTS)
  ],
  deepest: p(
    'dream.depth.n2_n3',
    0.63,
    'of 1',
    'The depth of NREM sleep from which a moment counts as N3: where a scorer’s N3 begins. Lighter NREM sleep counts as N2 where a K-complex or a spindle has come since the last arousal, and as N1 where none has, as a scorer counts it.',
    tuned('the class of report by scored stage (dreams.report.*)')
  ),
  lasts: p(
    'dream.lasts',
    150,
    's',
    'How long, on average, an experience or the lack of one goes on in NREM sleep before it may change.',
    NONE
  ),
  lastsRem: p('dream.lasts_rem', 300, 's', 'How long, on average, an experience or the lack of one goes on in REM sleep.', NONE),
  later: p(
    'dream.later',
    1.15,
    'times',
    'In N2 and N3 sleep: how many times the odds of an experience that is recalled grow with each hour of the night. In the lightest sleep and in REM sleep the hour changes nothing.',
    SERIAL
  ),
  middles: [
    p(
      'dream.middle.n2',
      4.2,
      'h',
      'The hour of the night, counted from lights-out, at which N2 sleep has the shares above: the hour its epochs fall at, on average.',
      tuned('the class of report by scored stage (dreams.report.*)')
    ),
    p(
      'dream.middle.n3',
      2.3,
      'h',
      'The hour at which N3 sleep has the shares above. Deep sleep comes early.',
      tuned('the class of report by scored stage (dreams.report.*)')
    )
  ],
  trait: p(
    'dream.trait',
    2.5,
    'times',
    'How many times the odds of recalling an experience are, for a sleeper who nearly always recalls a dream, those of one who does on half of all mornings; and as many times less for one who never does.',
    SERIAL
  )
});

/** What an experience leaves in the recording. */
export const hotZone = {
  slow: byRegion(
    'dream.hot_zone.slow',
    [1, 0.96, 0.78, 0.74, 0.9],
    'times',
    'With an experience under way: how much is left of the height of activity under 4 Hz, the slow waves included.',
    HOT_ZONE
  ),
  fast: byRegion(
    'dream.hot_zone.fast',
    [1, 1.02, 1.12, 1.15, 1.05],
    'times',
    'With an experience under way: how many times higher the activity of 20 to 50 Hz stands.',
    HOT_ZONE
  ),
  seconds: p('dream.hot_zone.seconds', 8, 's', 'How long the change takes to come, and to go.', NONE)
};

const RICHNESS = read(
  'Siclari F, LaRocque JJ, Postle BR, Tononi G. 2013. Assessing sleep consciousness within subjects using a serial awakening paradigm. Front Psychol 4:542',
  'Table 2 and results, read in full through Europe PMC: what was recalled was longest, richest and most perceptual from REM sleep, short and poor from N2 and N3, and between thought and perception there (main effects of the stage on richness, F(3) = 3.8, p = 0.03, and on thinking against perceiving, F(3) = 9.2, p < 0.001). The table gives levels, high, intermediate and low, and no numbers: the sizes here are this project’s own',
  'https://europepmc.org/article/PMC/PMC3747360'
);

/** How a sleeper who is woken tells what was going on. */
export const report = {
  story: [
    p(
      'dream.report.story.n1',
      0.5,
      'share',
      'Of experiences recalled from N1 sleep: how many are told as something lived through, seen and heard, and not as a thought.',
      RICHNESS
    ),
    p(
      'dream.report.story.n2',
      0.4,
      'share',
      'Of experiences recalled from N2 sleep: how many are told as something lived through.',
      RICHNESS
    ),
    p(
      'dream.report.story.n3',
      0.35,
      'share',
      'Of experiences recalled from N3 sleep: how many are told as something lived through.',
      RICHNESS
    ),
    p(
      'dream.report.story.rem',
      0.85,
      'share',
      'Of experiences recalled from REM sleep: how many are told as something lived through.',
      RICHNESS
    )
  ],
  vivid: [
    p(
      'dream.report.vivid.n1',
      0.4,
      'of 1',
      'How vivid an experience recalled from N1 sleep is told as, on average, from 0 to 1.',
      RICHNESS
    ),
    p('dream.report.vivid.n2', 0.3, 'of 1', 'How vivid an experience recalled from N2 sleep is told as, on average.', RICHNESS),
    p('dream.report.vivid.n3', 0.25, 'of 1', 'How vivid an experience recalled from N3 sleep is told as, on average.', RICHNESS),
    p('dream.report.vivid.rem', 0.7, 'of 1', 'How vivid an experience recalled from REM sleep is told as, on average.', RICHNESS)
  ],
  shortUnder: p(
    'dream.report.short_under',
    60,
    's',
    'An experience that had gone on for less than this when the sleeper woke is told as a short one.',
    NONE
  ),
  longFrom: p(
    'dream.report.long_from',
    240,
    's',
    'One that had gone on for this long or more is told as a long one; between the two, as neither.',
    NONE
  )
};

const DIALOGUE = read(
  'Konkoly KR, Appel K, Chabani E, and others. 2021. Real-time dialogue between experimenters and dreamers during REM sleep. Curr Biol 31(7):1417–1427',
  'Read on 6 December 2026: 36 people in four laboratories, chosen for dreaming lucidly or trained to; 57 sessions with REM sleep, 15 of them with a lucid dream shown by its agreed signal of the eyes (26 %). A signal counted where three of four raters agreed on it; how large or how quick it was is not given',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC8162929/'
);

/** A dream that turns lucid, and the signal a sleeper who was asked to gives of it. */
export const lucid = {
  slots: p(
    'dream.lucid.slots',
    650,
    'slots',
    'How many slots of ten seconds of REM dreaming a night holds, about, over which a sleeper’s readiness to become lucid is spread: a readiness of 0.15 then gives a lucid dream on about one night in five, most of them late in the night.',
    NONE
  ),
  signalAfter: range(
    'dream.lucid.signal_after',
    5,
    20,
    's',
    'How long after becoming lucid a sleeper who was asked to signal it moves the eyes: left, right, left, right, and back.',
    DIALOGUE
  ),
  signalDegrees: p(
    'dream.lucid.signal_degrees',
    30,
    'degrees',
    'How far the eyes go to each side in that signal: as far as they go, on purpose.',
    NONE
  ),
  signalGap: p('dream.lucid.signal_gap', 0.45, 's', 'How long from one movement of the signal to the next.', NONE)
};

const ANSWERS = read(
  'Konkoly KR, Appel K, Chabani E, and others. 2021. Real-time dialogue between experimenters and dreamers during REM sleep. Curr Biol 31(7):1417–1427',
  'Read on 6 December 2026: in the 15 sessions with a lucid dream shown by its signal, 158 questions were put: 29 answered rightly (18.4 %), 5 wrongly (3.2 %), 28 not clearly (17.7 %) and 96 not at all (60.8 %; the running text says 60.1 %, the table’s counts give 60.8). One laboratory gave 21 of the 29 right answers. The shares are those of questions put in those sessions; here they are those of questions put while the dream is lucid',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC8162929/'
);

/** A question put to a lucid dreamer, and how it is answered with the eyes. */
export const dialogue = {
  shares: [
    p(
      'dream.answer.correct',
      0.184,
      'share',
      'Of questions put to a sleeper while the dream is lucid: how many are answered rightly.',
      ANSWERS
    ),
    p('dream.answer.incorrect', 0.032, 'share', 'How many are answered wrongly.', ANSWERS),
    p(
      'dream.answer.unclear',
      0.177,
      'share',
      'How many are answered with movements that cannot be read. The rest are not answered.',
      ANSWERS
    )
  ],
  after: range('dream.answer.after', 3, 10, 's', 'How long after a question its answer begins.', NONE),
  degrees: p('dream.answer.degrees', 25, 'degrees', 'How far the eyes go to each side in an answer.', NONE),
  gap: p('dream.answer.gap', 0.5, 's', 'From one movement of an answer to the next.', NONE)
};

const TLR = unread(
  'Carr M, Konkoly K, Mallett R, Edwards C, Appel K, Blagrove M. 2023. Combining presleep cognitive training and REM-sleep stimulation in a laboratory morning nap for lucid dream induction. Psychol Conscious 10(4):413–430',
  'Located on 6 December 2026, not read: cues of sound and light in REM sleep, learnt before sleep, made lucid dreams more likely in a morning nap. By how much is this project’s own'
);

const SHONE = unread(
  'No source was opened for it. How long a band shines its light for one cue is a setting of the band, and a few seconds is taken here',
  'A stand-in'
);

/** What a cue does to a dream: a sound, a light or a vibration, given while the sleeper sleeps. */
export const cueing = {
  enters: [
    p(
      'dream.cue.enters_sound',
      0.3,
      'share',
      'Of sounds given during a dream of REM sleep that do not wake the sleeper: how many are taken into the dream. Half as many in NREM sleep.',
      NONE
    ),
    p('dream.cue.enters_light', 0.25, 'share', 'The same, for a light shone on the closed eyes.', NONE),
    p('dream.cue.enters_vibration', 0.2, 'share', 'The same, for a vibration of the band.', NONE)
  ],
  lucidAfter: p(
    'dream.cue.lucid_after',
    6,
    'times',
    'How many times more likely a dream of REM sleep is to turn lucid for a while after a cue given in REM sleep.',
    TLR
  ),
  lucidMinutes: p('dream.cue.lucid_minutes', 5, 'min', 'For how long after the cue.', TLR),
  /** How the band's own light shines on the closed eyes for one cue of light. */
  light: {
    seconds: p('dream.cue.light_seconds', 5, 's', 'How long the band’s light shines on the closed eyes for one cue of light.', SHONE),
    ramp: p('dream.cue.light_ramp', 0.3, 's', 'How long it takes to come on, and to go out.', SHONE)
  }
};

const LOOP = read(
  'Ngo H-VV, Martinetz T, Born J, Mölle M. 2013. Auditory closed-loop stimulation of the sleep slow oscillation enhances memory. Neuron 78(3):545–553',
  'Abstract read on 6 December 2026: clicks in phase with the up states of the slow oscillation strengthened it and the spindles coupled to it, and the memory of what was learnt; clicks out of phase did not. By how much is not in the abstract: the sizes here are this project’s own',
  'https://doi.org/10.1016/j.neuron.2013.03.006'
);

/** Sound aimed at a phase of each slow oscillation of deep sleep. */
export const loop = {
  depth: p('dream.loop.depth', 0.45, 'of 1', 'How deep NREM sleep must be for a slow oscillation in it to be aimed at.', LOOP),
  follows: p(
    'dream.loop.follows',
    0.15,
    's',
    'After a click on the up state of a slow oscillation, how soon the next one it calls up begins after the first ends.',
    LOOP
  ),
  gain: p(
    'dream.loop.gain',
    1.15,
    'times',
    'How many times larger the slow oscillation a click in phase calls up is than one would be by itself.',
    LOOP
  )
};
