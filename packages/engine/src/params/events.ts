// The night in the small: the numbers behind each kind of event.
//
// Amplitudes are given as a lab would see them, in microvolts at the derivation where the event is
// largest (frontal against a mastoid for slow waves, central for spindles and vertex waves). The
// synthesizer works back from there to the strength of the source in the cortex.

import { byRegion, group, p, range, read, tuned, unread } from './registry.ts';

const AASM = unread(
  'The AASM Manual for the Scoring of Sleep and Associated Events (the scoring definitions, as restated in open sources)',
  'The definitions of the spindle, the K-complex, slow wave activity and the vertex sharp wave',
  'https://aasm.org/clinical-resources/scoring-manual/'
);
const PURCELL = unread(
  'Purcell et al. 2017, Characterizing sleep spindles in 11,630 individuals from the National Sleep Research Resource, Nat Commun 8:15930',
  'Spindle density, frequency, duration and amplitude by age and sex',
  'https://doi.org/10.1038/ncomms15930'
);
const MOLLE = unread(
  'Mölle et al. 2011, Fast and slow spindles during the sleep slow oscillation, Sleep 34(10):1411–1421',
  'Where in the slow oscillation fast and slow spindles fall',
  'https://doi.org/10.5665/SLEEP.1290'
);
// The paper says which way: fast spindles on the rise to the up state, slow ones at the front and
// later. It gives none of the sizes below, which are set on the rows named.
const ON_THE_RISE = tuned(
  'where in a slow wave the spindle band is fullest, and how closely it keeps to it (rows night.coupling.*). The direction is from Mölle et al. 2011, Sleep 34(10):1411, which was not read'
);
const TWO_KINDS = tuned(
  'the share of fast spindles, which no source read here gives: set so that the spindles a detector finds have the frequency real nights show (row night.events.spindle_frequency)'
);
const MASSIMINI = unread(
  'Massimini et al. 2004, The sleep slow oscillation as a traveling wave, J Neurosci 24(31):6862–6870',
  'Where slow oscillations start and how fast they travel',
  'https://doi.org/10.1523/JNEUROSCI.1318-04.2004'
);
const FORGET = read(
  'Forget D, Morin CM, Bastien CH. 2011. Sleep 34(9) (full text): 1.06 spontaneous K-complexes a minute of stage 2 (SD 0.30) in twelve good sleepers',
  'Results',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC3157667/'
);
const KOKKINOS = read(
  'Kokkinos V, Kostopoulos GK. 2011. J Sleep Res (abstract): spindles follow 72% of 1131 K-complexes in six young adults',
  'Abstract',
  'https://europepmc.org/abstract/MED/20477951'
);
const SPINDLES = tuned(
  'spindle density, length and size as a detector finds them on the lab montage and on real nights (rows night.events.spindle_*)'
);
const SLOW = tuned(
  'slow-wave density and size as a detector finds them, and the share of N3 by age (rows night.events.slow_wave_*, night.structure.n3_share_*)'
);
const EYES = tuned('eye-movement density in REM and the look of the eye channels (rows night.eyes.*, night.likeness.eyes_in_wake)');
const MUSCLE = tuned('chin muscle tone in REM against N2 (row night.muscle.rem_over_n2)');
const HELD = read(
  'Frauscher B, Iranzo A, Gaig C, et al. 2012. Normative EMG values during REM sleep for the diagnosis of REM sleep behavior disorder. Sleep 35(6):835–847',
  'Abstract, as Europe PMC gives it: of the stretches of three seconds of REM sleep, 18 % or more show activity of the chin muscle in REM sleep behaviour disorder, and fewer in every one of 30 people without it',
  'https://europepmc.org/article/MED/22654203'
);
const IN_NREM = read(
  'Schenck CH, Mahowald MW, Kim SW, O’Connor KA, Hurwitz TD. 1992. Prominent eye movements during NREM sleep and REM sleep behavior disorder associated with fluoxetine treatment of depression and obsessive-compulsive disorder. Sleep 15(3):226–235',
  'Abstract, as Europe PMC gives it: prominent eye movements in NREM sleep in 1 of 30 normal sleepers, and in 20 of 41 people taking fluoxetine',
  'https://europepmc.org/article/MED/1621023'
);
const MORE_SPINDLES = read(
  'Brunner DP, Dijk DJ, Münch M, Borbély AA. 1991. Effect of zolpidem on sleep and sleep EEG spectra in healthy young men. Psychopharmacology 104(1):1–5',
  'Abstract, as Europe PMC gives it: a sleeping pill raised the power of the EEG in the spindle range (12.25 to 13 Hz) in NREM sleep. Without one there are as many spindles as the sleeper has: the number is 1',
  'https://europepmc.org/article/MED/1881993'
);
const HEART = tuned('heart rate and its variability by stage, as textbooks describe them. No row holds it yet');
const BREATH = tuned('breathing rate and regularity by stage, as textbooks describe them. No row holds it yet');
const LOOK = tuned(
  'how the event looks beside real recordings: by eye, and by what the classifier of docs/validation/compass leans on. No row holds it'
);

const WHERE = tuned(
  'how large each kind of event is on each channel of the lab montage. It has no row of its own yet: the spectra by site hold it loosely (rows night.spectra.shape_*)'
);
const POLE = tuned(
  'the size of slow waves through a band on the forehead against their size at F3 and F4, on real nights recorded with both (rows lens.paired.*)'
);

/**
 * Where on the head each kind of event shows, as a share of where it is largest. The size of an
 * event is given where a lab measures it, and these say how much of it the other regions carry.
 */
export const where = group({
  slowWave: byRegion('where.slow_wave', [1, 0.82, 0.5, 0.36, 0.4], 'share', 'How large a slow wave is.', WHERE),
  fastSpindle: byRegion('where.fast_spindle', [0.45, 1, 0.95, 0.3, 0.3], 'share', 'How large a fast spindle is.', WHERE),
  slowSpindle: byRegion('where.slow_spindle', [1, 0.6, 0.3, 0.1, 0.3], 'share', 'How large a slow spindle is.', WHERE),
  vertex: byRegion('where.vertex', [0.45, 1, 0.5, 0.1, 0.15], 'share', 'How large a vertex sharp wave is on the midline.', WHERE),
  sawtooth: byRegion('where.sawtooth', [0.75, 1, 0.6, 0.15, 0.2], 'share', 'How large sawtooth waves are on the midline.', WHERE),
  polarSlow: p(
    'where.polar_slow',
    2.2,
    'times',
    'How much larger the slow background is at the frontal pole than over the rest of the frontal region.',
    WHERE
  ),
  polarFast: p(
    'where.polar_fast',
    1.3,
    'times',
    'How much larger the background above the slow waves is at the frontal pole than over the rest of the frontal region.',
    POLE
  ),
  polarSlowWave: p(
    'where.polar_slow_wave',
    3.6,
    'times',
    'How much larger a slow wave or a K-complex is at the frontal pole than over the rest of the frontal region.',
    POLE
  ),
  vertexAside: p(
    'where.vertex_aside',
    0.6,
    'share',
    'How much of a vertex sharp wave the patches to either side of the midline carry.',
    WHERE
  ),
  sawtoothAside: p(
    'where.sawtooth_aside',
    0.75,
    'share',
    'How much of a sawtooth wave the patches to either side of the midline carry.',
    WHERE
  ),
  spindleLagFrontToBack: p(
    'where.spindle_lag',
    0.04,
    'turns',
    'How far behind the front of the head the back runs in a spindle, in turns of its own rhythm.',
    WHERE
  )
});

/** Slow waves: slow oscillations in deep sleep, and K-complexes where they stand alone. */
export const slowWave = group({
  /** Depth of NREM sleep, and the waves a minute that the cortex makes at that depth. */
  rateByDepth: [
    [0.17, 0],
    [0.27, 1.2],
    [0.57, 2.5],
    [0.62, 13],
    [0.66, 17],
    [0.8, 25],
    [1, 32]
  ] as const,
  rateNote: p(
    'slow_wave.rate',
    32,
    'per minute',
    'Slow waves a minute in the deepest sleep. The rate at lesser depths is a curve up to this.',
    SLOW
  ),
  amplitude: p(
    'slow_wave.amplitude',
    88,
    'µV',
    'Median peak-to-peak size of a slow wave in deep sleep, at a frontal site, in a 25-year-old.',
    SLOW
  ),
  amplitudeSpread: p('slow_wave.amplitude_spread', 0.38, 'log units', 'Spread of slow-wave size.', SLOW),
  amplitudePerDecade: p(
    'slow_wave.amplitude_per_decade',
    -0.05,
    'share per decade',
    'How much slow waves shrink with each decade of age.',
    SLOW
  ),
  ratePerDecade: p('slow_wave.rate_per_decade', -0.04, 'share per decade', 'How much rarer slow waves get with each decade of age.', SLOW),
  amplitudeFemale: p('slow_wave.amplitude_female', 1.1, 'times', 'How much larger slow waves are in women.', SLOW),
  lightSleepBoost: p(
    'slow_wave.light_sleep_boost',
    1.5,
    'times',
    'How much larger than a slow wave of deep sleep a K-complex is: a wave that stands alone in light sleep.',
    SLOW
  ),
  seconds: p('slow_wave.seconds', 1.1, 's', 'Median length of a slow wave: its negative half and its positive half together.', MASSIMINI),
  secondsSpread: p('slow_wave.seconds_spread', 0.22, 'log units', 'Spread of the length of slow waves.', SLOW),
  shortest: p('slow_wave.shortest', 0.6, 's', 'Shortest slow wave. The scoring definition puts slow wave activity at 0.5 to 2 Hz.', AASM),
  longest: p('slow_wave.longest', 2, 's', 'Longest slow wave.', AASM),
  negativeShare: p('slow_wave.negative_share', 0.42, 'share', 'Share of a slow wave taken by its negative half, the down state.', LOOK),
  travelMs: p(
    'slow_wave.travel_ms',
    90,
    'ms',
    'Median time a slow wave takes to travel from the front of the head to the back.',
    MASSIMINI
  ),
  frontalStart: p('slow_wave.frontal_start', 0.8, 'share', 'Share of slow waves that start at the front of the head.', MASSIMINI),
  kComplexPerMinute: p(
    'slow_wave.k_complex_per_minute',
    1.1,
    'per minute',
    'K-complexes a minute of light sleep. Where slow waves come more often than this, only some of those that stand alone are K-complexes; the rest are small.',
    FORGET
  ),
  lean: p(
    'slow_wave.lean',
    0.3,
    'share',
    'How much larger a slow wave is on the side of the head it leans to, and smaller on the other: the spread of that share from wave to wave.',
    LOOK
  ),
  readsLarger: p(
    'slow_wave.reads_larger',
    30,
    'µV',
    'How much larger a slow wave reads on the trace than it was drawn, because the background adds to it. A scorer measures the trace, so the scoring rules add this to the size of a wave before they judge it. Measured on the frontal channel of the lab montage: 29 µV in light sleep, more in deep sleep.',
    SLOW
  ),
  spindleAfter: p(
    'slow_wave.spindle_after',
    0.72,
    'chance',
    'Chance that a K-complex carries a spindle on its rise, when no spindle has just passed.',
    KOKKINOS
  )
});

/** Sleep spindles. */
export const spindle = group({
  /** Depth of NREM sleep, and the spindles a minute that the thalamus sends at that depth. */
  rateByDepth: [
    [0.17, 0],
    [0.27, 2.2],
    [0.34, 3.2],
    [0.45, 3.5],
    [0.58, 3.3],
    [0.66, 2.0],
    [0.8, 1.0],
    [1, 0.5]
  ] as const,
  rateNote: p('spindle.rate', 3.5, 'per minute', 'Spindles a minute in settled N2, before a detector has missed the small ones.', SPINDLES),
  ratePerDecade: p('spindle.rate_per_decade', -0.07, 'share per decade', 'How much rarer spindles get with each decade of age.', PURCELL),
  rateFemale: p('spindle.rate_female', 1.07, 'times', 'How many more spindles women have.', PURCELL),
  more: p(
    'spindle.more',
    1,
    'times',
    'How many times the spindles a sleeper would have there are: as many, but for what was taken. Some medicines bring more of them.',
    MORE_SPINDLES
  ),
  fastShare: p(
    'spindle.fast_share',
    0.72,
    'share',
    'Share of spindles in N2 that are fast ones, largest over the centre and back of the head.',
    TWO_KINDS
  ),
  fastShareDeep: p('spindle.fast_share_deep', 0.5, 'share', 'Share of spindles in deep sleep that are fast ones.', TWO_KINDS),
  fastHz: p('spindle.fast_hz', 13.6, 'Hz', 'Frequency of fast spindles in a 25-year-old.', PURCELL),
  slowHz: p('spindle.slow_hz', 11.6, 'Hz', 'Frequency of slow spindles, largest at the front of the head.', MOLLE),
  hzBetweenPeople: p('spindle.hz_between_people', 0.4, 'Hz', 'Spread of spindle frequency from one person to the next.', PURCELL),
  hzWithinNight: p('spindle.hz_within_night', 0.3, 'Hz', 'Spread of spindle frequency from one spindle to the next.', SPINDLES),
  hzPerDecade: p('spindle.hz_per_decade', -0.05, 'Hz per decade', 'How much spindle frequency falls with each decade of age.', PURCELL),
  slowing: p('spindle.slowing', -0.35, 'Hz per second', 'How much a spindle slows from its start to its end.', SPINDLES),
  seconds: p('spindle.seconds', 0.85, 's', 'Median length of a spindle.', PURCELL),
  secondsSpread: p('spindle.seconds_spread', 0.36, 'log units', 'Spread of the length of spindles.', SPINDLES),
  shortest: p('spindle.shortest', 0.4, 's', 'Shortest spindle that is made. The scoring definition counts a spindle from 0.5 s.', AASM),
  longest: p('spindle.longest', 2.6, 's', 'Longest spindle.', SPINDLES),
  amplitude: p(
    'spindle.amplitude',
    15,
    'µV',
    'Median height of a spindle at its fullest, at a central site, in a 25-year-old: half its peak-to-peak size.',
    SPINDLES
  ),
  amplitudeSpread: p('spindle.amplitude_spread', 0.36, 'log units', 'Spread of spindle size.', SPINDLES),
  amplitudePerDecade: p(
    'spindle.amplitude_per_decade',
    -0.06,
    'share per decade',
    'How much spindles shrink with each decade of age.',
    PURCELL
  ),
  quietSeconds: p('spindle.quiet_seconds', 2.6, 's', 'The quiet gap after a spindle, in which another is unlikely.', SPINDLES),
  clusterSeconds: p('spindle.cluster_seconds', 50, 's', 'The slow rhythm, about 0.02 Hz, on which spindles gather and thin out.', SPINDLES),
  clusterDepth: p('spindle.cluster_depth', 0.7, 'log units', 'How strongly spindles gather on that rhythm.', SPINDLES),
  upStateBoost: p(
    'spindle.up_state_boost',
    18,
    'times',
    'How much likelier a fast spindle is to begin at the trough of a slow wave than elsewhere.',
    ON_THE_RISE
  ),
  upStateWindow: range(
    'spindle.up_state_window',
    -0.1,
    0.2,
    's from the trough',
    "The stretch round a slow wave's trough in which fast spindles begin. One that begins there is at its fullest on the rise to the up state, a little before its peak, where real ones are.",
    ON_THE_RISE
  ),
  offStateFactor: p('spindle.off_state_factor', 0.25, 'times', 'How much rarer a spindle is in the rest of a slow wave.', ON_THE_RISE)
});

/** Vertex sharp waves, in the lightest sleep. */
export const vertex = group({
  perMinute: p('vertex.per_minute', 5, 'per minute', 'Vertex sharp waves a minute in the lightest sleep.', LOOK),
  depth: range('vertex.depth', 0.06, 0.26, '0–1', 'The depths of NREM sleep between which vertex sharp waves appear.', LOOK),
  amplitude: p('vertex.amplitude', 48, 'µV', 'Median size of a vertex sharp wave at the centre of the head.', LOOK),
  amplitudeSpread: p('vertex.amplitude_spread', 0.4, 'log units', 'Spread of the size of vertex sharp waves.', LOOK),
  seconds: range('vertex.seconds', 0.12, 0.26, 's', 'Length of a vertex sharp wave. The scoring definition puts it under 0.5 s.', AASM)
});

/** Sawtooth waves, in REM. */
export const sawtooth = group({
  beforeBurst: p(
    'sawtooth.before_burst',
    0.5,
    'chance',
    'Chance that a train of sawtooth waves leads into a burst of rapid eye movements.',
    LOOK
  ),
  hz: range('sawtooth.hz', 2.2, 4.5, 'Hz', 'Frequency of sawtooth waves. The scoring definition puts them at 2 to 6 Hz.', AASM),
  waves: range('sawtooth.waves', 4, 12, 'waves', 'Number of waves in a train.', LOOK),
  amplitude: p('sawtooth.amplitude', 42, 'µV', 'Median peak-to-peak size of sawtooth waves at the centre of the head.', LOOK),
  leadSeconds: range('sawtooth.lead_seconds', 0.5, 2.5, 's', 'How long before the eye movements a train begins.', LOOK)
});

/** Eye movements. Sizes are in degrees of gaze. */
export const eyes = group({
  burstsPerMinute: p(
    'eyes.bursts_per_minute',
    1.6,
    'per minute',
    'Bursts of rapid eye movements a minute of REM, in the first REM period.',
    EYES
  ),
  burstsLater: p('eyes.bursts_later', 0.22, 'share per period', 'How much denser the bursts get with each REM period of the night.', EYES),
  perBurst: p('eyes.per_burst', 4.2, 'movements', 'Mean number of rapid eye movements in a burst.', EYES),
  withinBurstSeconds: p('eyes.within_burst_seconds', 0.55, 's', 'Median time from one eye movement to the next within a burst.', EYES),
  alonePerMinute: p(
    'eyes.alone_per_minute',
    0.8,
    'per minute',
    'Rapid eye movements a minute of REM that come alone, outside any burst.',
    EYES
  ),
  firstAfterSeconds: p('eyes.first_after_seconds', 45, 's', 'Median time from the start of a REM period to its first eye movement.', EYES),
  degrees: p('eyes.degrees', 9, 'degrees', 'Median size of a rapid eye movement.', EYES),
  degreesSpread: p('eyes.degrees_spread', 0.55, 'log units', 'Spread of the size of rapid eye movements.', EYES),
  sideways: p('eyes.sideways', 0.62, 'share', 'Share of rapid eye movements that are mostly sideways.', EYES),
  nremPerMinute: p(
    'eyes.nrem_per_minute',
    0,
    'per minute',
    'Rapid eye movements a minute in light NREM sleep. A healthy sleeper by this rule has none: some medicines set the eyes moving there.',
    IN_NREM
  ),
  returnSeconds: p(
    'eyes.return_seconds',
    1.4,
    's',
    'Time constant with which the eyes drift back toward the middle after a movement in REM.',
    EYES
  ),
  rollPerMinute: p(
    'eyes.roll_per_minute',
    13,
    'per minute',
    'Slow rolling eye movements a minute at sleep onset, each one sweep to a side.',
    EYES
  ),
  rollSeconds: p('eyes.roll_seconds', 2.3, 's', 'Median length of one slow sweep.', EYES),
  rollDegrees: p('eyes.roll_degrees', 11, 'degrees', 'Median size of one slow sweep.', EYES),
  rollUntilDepth: p('eyes.roll_until_depth', 0.32, '0–1', 'Depth of NREM sleep by which slow rolling eye movements have died away.', EYES),
  rollFromDrowsy: p('eyes.roll_from_drowsy', 0.6, '0–1', 'How near sleep a waking person has to be before the eyes begin to roll.', EYES),
  askedDelay: p('eyes.asked_delay', 0.25, 's', 'Time from a request to an awake sleeper (look, blink, clench) to the movement.', EYES),
  askedDegrees: p('eyes.asked_degrees', 20, 'degrees', 'How far an awake sleeper looks to the side when asked.', EYES),
  askedHoldSeconds: p('eyes.asked_hold_seconds', 1.2, 's', 'How long that look is held before the eyes come back.', EYES),
  blinkSeconds: range('eyes.blink_seconds', 0.15, 0.4, 's', 'Length of a blink.', EYES),
  blinksPerMinute: p('eyes.blinks_per_minute', 14, 'per minute', 'Blinks a minute with the eyes open.', EYES),
  closedPerMinute: p(
    'eyes.closed_per_minute',
    14,
    'per minute',
    'Quick movements of the eyes a minute behind closed lids, in someone awake and not yet drowsy.',
    LOOK
  ),
  closedDegrees: p('eyes.closed_degrees', 6, 'degrees', 'Median size of those movements.', LOOK)
});

/** Muscle tone at the chin, as the height of the EMG in microvolts (RMS). */
export const muscle = group({
  wake: p('muscle.wake', 5.6, 'µV', 'Chin tone in relaxed wake.', MUSCLE),
  light: p('muscle.light', 1.3, 'µV', 'Chin tone in light NREM sleep.', MUSCLE),
  deep: p('muscle.deep', 0.9, 'µV', 'Chin tone in deep NREM sleep.', MUSCLE),
  rem: p('muscle.rem', 0.6, 'µV', 'Chin tone in REM, when the muscles are slack: the lowest of the night.', MUSCLE),
  wander: p('muscle.wander', 0.25, 'log units', 'How much chin tone drifts over a minute or so.', MUSCLE),
  arousalTimes: range('muscle.arousal_times', 1.8, 4.5, 'times', 'How much chin tone rises in an arousal.', MUSCLE),
  moveMicrovolts: p('muscle.move', 30, 'µV', 'Height of the EMG during a body movement.', MUSCLE),
  clench: p('muscle.clench', 70, 'µV', 'Height of the EMG at the temples while an awake sleeper clenches the jaw when asked.', MUSCLE),
  clenchSeconds: p('muscle.clench_seconds', 1.5, 's', 'How long a clench of the jaw lasts.', MUSCLE),
  twitchesPerMinute: p(
    'muscle.twitches_per_minute',
    2.5,
    'per minute',
    'Brief twitches a minute during bursts of rapid eye movements.',
    MUSCLE
  ),
  twitchSeconds: range('muscle.twitch_seconds', 0.08, 0.35, 's', 'Length of a twitch.', MUSCLE),
  twitchMicrovolts: p('muscle.twitch', 5, 'µV', 'Median height of a twitch.', MUSCLE),
  remHeld: p(
    'muscle.rem_held',
    0,
    'share',
    'Share of REM sleep in which the chin keeps some of its tone, a few seconds at a time, where it should be slack. Nothing, in a healthy sleeper.',
    HELD
  ),
  remHeldTimes: p('muscle.rem_held_times', 4, 'times', 'How many times its slack level chin tone is while it is kept.', HELD)
});

/** The heart. */
export const heart = group({
  wake: p('heart.wake', 64, 'beats per minute', 'Heart rate lying awake at the start of the night, in a 25-year-old.', HEART),
  light: p('heart.light', 58, 'beats per minute', 'Heart rate in light NREM sleep.', HEART),
  deep: p('heart.deep', 55, 'beats per minute', 'Heart rate in deep NREM sleep.', HEART),
  rem: p('heart.rem', 61, 'beats per minute', 'Heart rate in REM.', HEART),
  female: p('heart.female', 3, 'beats per minute', 'How much faster the heart beats in women.', HEART),
  nightDip: p(
    'heart.night_dip',
    4,
    'beats per minute',
    'How much the heart slows from the start of the night to its slowest, in the small hours.',
    HEART
  ),
  breathSwing: p('heart.breath_swing', 0.045, 'share', 'How much the heart speeds and slows with each breath in NREM sleep.', HEART),
  breathSwingRem: p('heart.breath_swing_rem', 0.02, 'share', 'The same in REM and in wake, where it is smaller.', HEART),
  slowSwing: p('heart.slow_swing', 0.025, 'share', 'The slower swing of heart rate, about every ten seconds, in NREM sleep.', HEART),
  slowSwingRem: p('heart.slow_swing_rem', 0.055, 'share', 'The same in REM and in wake, where it is larger.', HEART),
  beatNoise: p('heart.beat_noise', 0.012, 'share', 'Beat-to-beat scatter that follows no rhythm.', HEART),
  arousalRise: p('heart.arousal_rise', 9, 'beats per minute', 'Median rise in heart rate at an arousal.', HEART),
  arousalPeakSeconds: p('heart.arousal_peak_seconds', 4, 's', 'Time from the start of an arousal to the fastest beat.', HEART),
  arousalFadeSeconds: p('heart.arousal_fade_seconds', 7, 's', 'Time constant with which the heart settles after an arousal.', HEART),
  outOfRem: p(
    'heart.out_of_rem',
    1,
    'times',
    'How many times as much the heart quickens at an awakening out of REM sleep as at any other. More, where a dream has frightened the sleeper awake.',
    HEART
  )
});

/** What the electrodes on the head pick up of the body. */
export const pickup = group({
  muscleReach: p(
    'pickup.muscle_reach',
    0.25,
    'radians',
    'How far over the scalp the activity of a muscle carries: it falls by e for each such stretch from the muscle.',
    MUSCLE
  ),
  forehead: p('pickup.forehead', 0.7, 'times', 'Tone of the forehead muscle, as a share of the chin muscle.', MUSCLE),
  temple: p('pickup.temple', 0.8, 'times', 'Tone of the muscles of the temples, as a share of the chin muscle.', MUSCLE),
  neck: p(
    'pickup.neck',
    0.85,
    'times',
    'Tone of the neck muscles where they join the bone behind each ear, under the mastoid electrodes, as a share of the chin muscle.',
    MUSCLE
  ),
  leg: p('pickup.leg', 0.35, 'times', 'Tone of the shin muscles, as a share of the chin muscle.', MUSCLE),
  heartMicrovolts: p(
    'pickup.heart',
    3,
    'µV per mV',
    'How much of the heartbeat reaches the head: microvolts between two electrodes a head apart along the line of the heart, for each millivolt of the R wave at the chest.',
    HEART
  )
});

/** Oxygen in the blood, as a fingertip sensor reads it. */
export const blood = group({
  awake: p('blood.awake', 97.2, '%', 'Oxygen saturation lying awake, in a healthy adult.', BREATH),
  asleepDrop: p('blood.asleep_drop', 0.8, '%', 'How much lower it sits in sleep.', BREATH),
  wander: p('blood.wander', 0.5, '%', 'How much it drifts over several minutes.', BREATH)
});

/** Breathing. */
export const breath = group({
  wake: p('breath.wake', 15.5, 'breaths per minute', 'Breathing rate lying awake.', BREATH),
  light: p('breath.light', 14.5, 'breaths per minute', 'Breathing rate in light NREM sleep.', BREATH),
  deep: p('breath.deep', 14, 'breaths per minute', 'Breathing rate in deep NREM sleep.', BREATH),
  rem: p('breath.rem', 15.5, 'breaths per minute', 'Breathing rate in REM.', BREATH),
  scatterWake: p('breath.scatter_wake', 0.12, 'share', 'Breath-to-breath scatter of length and depth awake.', BREATH),
  scatterLight: p('breath.scatter_light', 0.06, 'share', 'The same in light NREM sleep.', BREATH),
  scatterDeep: p('breath.scatter_deep', 0.035, 'share', 'The same in deep NREM sleep, where breathing is at its most regular.', BREATH),
  scatterRem: p('breath.scatter_rem', 0.14, 'share', 'The same in REM, where breathing is at its least regular.', BREATH),
  inShare: p('breath.in_share', 0.4, 'share', 'Share of a breath taken by breathing in.', BREATH),
  sighAfterArousal: p('breath.sigh_after_arousal', 0.5, 'chance', 'Chance that an arousal brings a deep breath.', BREATH),
  sighDepth: p('breath.sigh_depth', 2.1, 'times', 'How much deeper than usual a sigh is.', BREATH)
});

/** The alpha rhythm of relaxed wake. */
export const alpha = group({
  hz: p('alpha.hz', 10.1, 'Hz', 'Frequency of the alpha rhythm in a 25-year-old.', LOOK),
  hzPerDecade: p('alpha.hz_per_decade', -0.22, 'Hz per decade', 'How much the alpha rhythm slows with each decade of age past 25.', LOOK),
  hzBetweenPeople: p('alpha.hz_between_people', 0.6, 'Hz', 'Spread of alpha frequency from one person to the next.', LOOK),
  fadeFrom: p('alpha.fade_from', 0.5, '0–1', 'How near sleep a waking person has to be before the alpha rhythm starts to drop out.', LOOK),
  inArousal: range('alpha.in_arousal', 0.45, 1, 'share', 'How much of its waking strength the alpha rhythm shows in an arousal.', LOOK),
  weakInOneIn: p('alpha.weak_in_one_in', 10, 'people', 'About one person in this many shows little or no alpha rhythm.', LOOK)
});
