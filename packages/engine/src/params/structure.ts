// The night in the large: the numbers behind the slow drivers.
//
// Few of these can be read off a paper. Papers report what a night looks like (how long people
// take to fall asleep, how much of each stage they get); the drivers are the machinery that has to
// produce those nights. So most numbers here are set by tuning against the published figures, and
// say which figure they serve. The targets themselves, with their sources, are in
// tools/validate/targets.json.

import { group, p, range, read, tuned, unread } from './registry.ts';

const DAAN = unread(
  'Daan, Beersma and Borbély 1984, Timing of human sleep: recovery process gated by a circadian pacemaker, Am J Physiol 246:R161–R183',
  'The time constants of Process S, as quoted in later open reviews of the two-process model',
  'https://doi.org/10.1152/ajpregu.1984.246.2.R161'
);
const LO = read(
  'Lo et al. 2004, Common scale-invariant patterns of sleep–wake transitions across mammalian species, PNAS 101(50):17545–17548',
  'Bouts of wake within sleep follow a power law with exponent 2.3 ± 0.3; bouts of sleep are exponential with a time scale of 22.0 ± 3.0 min (52 people, 25 ± 5 years)',
  'https://doi.org/10.1073/pnas.0408242101'
);
const SKARPSNO = read(
  'Skarpsno et al. 2017, Sleep positions and nocturnal body movements based on free-living accelerometer recordings, Nat Sci Sleep 9:267–275',
  'Ages 20–34: 47.7% of time in bed on a side, 41.2% on the back, 9.5% on the front; 1.8 (0.7) position shifts an hour',
  'https://doi.org/10.2147/NSS.S145777'
);
// The paper gives how often a sleeper turns and which way they lie. When a turn comes (with an
// arousal, with an awakening) is this project's own, set to give about that many turns.
const TURNS = tuned(
  'about 1.8 changes of position an hour, as Skarpsno et al. 2017 report for adults of 20 to 34. No row holds it: a test of the engine does, at that age'
);
const STRUCTURE = tuned('night structure in healthy adults by age (rows night.structure.*)');
const SHIFTED = read(
  'Monk TH, Buysse DJ, Carrier J, Kupfer DJ. 2000. Inducing jet-lag in older people: directional asymmetry. J Sleep Res 9(2):101–116',
  'Abstract, as Europe PMC gives it: a day moved by six hours either way disturbs sleep, an advance more than a delay. A sleeper at home has no such shift: the number is nothing',
  'https://europepmc.org/article/MED/10849237'
);
const EARLY_REM = read(
  'Andlauer O, Moore H, Jouhier L, et al. 2013. Nocturnal rapid eye movement sleep latency for identifying patients with narcolepsy/hypocretin deficiency. JAMA Neurol 70(7):891–902',
  'Abstract, as Europe PMC gives it: REM sleep within 15 minutes of falling asleep in 50.6 % of 516 people with narcolepsy, and in 0.8 % of 516 people without. A healthy sleeper by this rule has none',
  'https://europepmc.org/article/MED/23649748'
);
const FIRST_REM = unread(
  'No source was opened for it. Reviews of sleep in depression describe a first REM period that comes early. A healthy sleeper’s first NREM episode is as long as sleep pressure makes it: the number is 1',
  'Not taken from a source that was read'
);
const BROKEN_REM = read(
  'Mellman TA, Bustamante V, Fins AI, Pigeon WR, Nolan B. 2002. REM sleep and the early development of posttraumatic stress disorder. Am J Psychiatry 159(10):1696–1701',
  'Abstract, as Europe PMC gives it: in people who went on to develop the disorder, REM sleep ran for a shorter time before a change of stage, and came in more periods. In a healthy sleeper an arousal in REM is as likely to become an awakening as any other: the number is 1',
  'https://europepmc.org/article/MED/12359675'
);
const ONSET = tuned('time to fall asleep and its spread (row night.structure.sleep_onset_latency_25)');
const WAKE = tuned(
  'wake after sleep onset, number of awakenings and sleep efficiency by age (rows night.structure.waso_*, night.structure.sleep_efficiency_*)'
);
const AROUSALS = tuned('arousals per hour of sleep by age (rows night.structure.arousal_index_*)');
const CYCLES = tuned(
  'number and length of NREM-REM cycles, time to first REM, share of REM (rows night.structure.rem_periods_25, night.structure.rem_latency_25, night.structure.rem_share_25)'
);
const DEEP = tuned('share of N3 by age (rows night.structure.n3_share_*). Where in the night it falls has no row yet');

/** Sleep pressure (Process S of the two-process model). It runs from 0 to 1. */
export const pressure = group({
  riseHours: p('pressure.rise', 18.18, 'h', 'Time constant with which sleep pressure rises toward its ceiling while awake.', DAAN),
  fallHours: p('pressure.fall', 4.2, 'h', 'Time constant with which sleep pressure falls during NREM sleep.', DAAN),
  remFallShare: p(
    'pressure.fall_in_rem',
    0.3,
    'share',
    'How fast sleep pressure falls in REM, as a share of its rate in NREM. Slow waves are what discharge it, and REM has none.',
    STRUCTURE
  ),
  atWaking: p(
    'pressure.at_waking',
    0.17,
    '0–1',
    'Sleep pressure on waking after a full night, from which a normal day builds it back up.',
    STRUCTURE
  ),
  hoursAwake: p('pressure.hours_awake', 16, 'h', 'Hours awake before bedtime on a normal day. Sleep debt adds to it.', STRUCTURE)
});

/** The body clock (Process C). */
export const clock = group({
  wakePeak: p(
    'clock.wake_peak',
    20.5,
    'h (clock time)',
    'Clock time at which the body clock pushes hardest toward wake, in a person of average chronotype: the evening zone in which falling asleep is hardest. The push is weakest eight hours later, near 04:30.',
    ONSET
  ),
  /** The shape of the daily swing: a skewed sine, as five harmonics. It rises for 16 hours and falls for 8. */
  harmonics: [
    p('clock.harmonic_1', 0.97, 'share', "First harmonic of the body clock's daily swing.", DAAN),
    p(
      'clock.harmonic_2',
      0.22,
      'share',
      'Second harmonic: it skews the swing, so the push toward wake builds slowly and falls away fast.',
      DAAN
    ),
    p('clock.harmonic_3', 0.07, 'share', 'Third harmonic of the daily swing.', DAAN),
    p('clock.harmonic_4', 0.03, 'share', 'Fourth harmonic of the daily swing.', DAAN),
    p('clock.harmonic_5', 0.001, 'share', 'Fifth harmonic of the daily swing.', DAAN)
  ] as const,
  remPeak: p('clock.rem_peak', 7.0, 'h (clock time)', 'Clock time at which REM sleep comes most easily.', CYCLES),
  remSwing: p(
    'clock.rem_swing',
    0.3,
    'share',
    'How much the body clock lengthens REM periods at its best time and shortens them at its worst.',
    CYCLES
  ),
  offset: p(
    'clock.offset',
    0,
    'h',
    'Hours by which the body clock runs behind the clock on the wall, over and above a sleeper’s own leaning: nothing at home, and as many as the time zones crossed after a journey east.',
    SHIFTED
  ),
  bedtime: p(
    'clock.bedtime',
    23,
    'h (clock time)',
    'Clock time from which the body clock no longer holds sleep off, in a person of average chronotype: the usual bedtime, two and a half hours after its hardest push toward wake. A clock that has been left behind adds awakenings for as long as it still reads an earlier hour than this.',
    tuned('wake that a day moved forward adds, more of it in the first half of the night (rows conditions.jet_lag.*)')
  )
});

/** Falling asleep: a random walk toward sleep with a steady pull. Sleep begins when it arrives. */
export const onset = group({
  minutes: p(
    'onset.minutes',
    9,
    'min',
    'Mean time for the walk toward sleep to arrive, at a normal bedtime after a normal day. It sets how long falling asleep takes.',
    ONSET
  ),
  noise: p(
    'onset.noise',
    0.24,
    'per √min',
    'How much the walk toward sleep wanders. It sets the spread of the time to fall asleep and its long tail.',
    ONSET
  ),
  pressureGain: p(
    'onset.pressure_gain',
    2.0,
    'per unit of pressure',
    'How strongly sleep pressure speeds falling asleep (as an exponent).',
    ONSET
  ),
  clockGain: p(
    'onset.clock_gain',
    0.5,
    'per unit of clock drive',
    'How strongly the body clock slows falling asleep when it pushes toward wake (as an exponent).',
    ONSET
  ),
  floor: p('onset.floor', -0.4, 'walk units', 'How far the walk toward sleep can stray away from sleep before it is turned back.', ONSET),
  firstDepth: p('onset.first_depth', 0.05, '0–1', 'Depth of NREM sleep at the moment sleep begins.', STRUCTURE),
  referencePressure: p(
    'onset.reference_pressure',
    0.656,
    '0–1',
    'Sleep pressure at a normal bedtime, against which more or less pressure is measured.',
    ONSET
  )
});

/** NREM episodes: how long each lasts and how deep it goes. */
export const nrem = group({
  minMinutes: p('nrem.min_minutes', 42, 'min', 'Length of an NREM episode when sleep pressure is spent.', CYCLES),
  pressureMinutes: p(
    'nrem.pressure_minutes',
    55,
    'min per unit of pressure',
    'How much sleep pressure lengthens an NREM episode: deep sleep holds REM off.',
    CYCLES
  ),
  spread: p('nrem.spread', 0.2, 'log units', 'Spread of the length of NREM episodes from one to the next.', CYCLES),
  holdPerDecade: p(
    'nrem.hold_per_decade',
    -0.08,
    'share per decade',
    'How much less sleep pressure holds REM off with each decade of age, as slow waves weaken: the first REM period comes sooner in older sleepers.',
    tuned('time to first REM (row night.structure.rem_latency_25). How it changes with age has no row yet')
  ),
  peakDepthBase: p('nrem.peak_depth_base', 0.3, '0–1', 'Deepest point of an NREM episode when sleep pressure is spent.', DEEP),
  peakDepthGain: p('nrem.peak_depth_gain', 1.4, 'per unit of pressure', 'How much sleep pressure deepens an NREM episode.', DEEP),
  peakDepthSpread: p('nrem.peak_depth_spread', 0.06, '0–1', 'Spread of the deepest point from one episode to the next.', DEEP),
  startShare: p(
    'nrem.start_share',
    0.45,
    'share of deepest point',
    'Depth an NREM episode heads for at its very start, as a share of its deepest point.',
    DEEP
  ),
  lightest: p('nrem.lightest', 0.3, '0–1', 'An NREM episode never heads for sleep lighter than this: settled N2.', DEEP),
  riseUntil: p(
    'nrem.rise_until',
    0.25,
    'share of episode',
    'Share of an NREM episode over which sleep deepens toward its deepest point.',
    DEEP
  ),
  holdUntil: p(
    'nrem.hold_until',
    0.7,
    'share of episode',
    'Share of an NREM episode after which sleep lightens again, on the way to REM.',
    DEEP
  ),
  endShare: p(
    'nrem.end_share',
    0.35,
    'share of deepest point',
    'Depth at the end of an NREM episode, just before REM, as a share of its deepest point.',
    DEEP
  ),
  deepenMinutes: p('nrem.deepen_minutes', 5, 'min', 'Time constant with which sleep deepens toward where the episode is taking it.', DEEP),
  lightenMinutes: p(
    'nrem.lighten_minutes',
    2,
    'min',
    'Time constant with which sleep lightens. Lightening is quicker than deepening.',
    DEEP
  ),
  settleMinutes: p(
    'nrem.settle_minutes',
    0.6,
    'min',
    'Time constant with which sleep that has been knocked lighter than settled N2 finds its way back there. It is quicker than the deepening that follows.',
    tuned('share of N1 (row night.structure.n1_share_25)')
  ),
  afterWake: p(
    'nrem.after_wake',
    0.2,
    '0–1',
    'Depth of NREM sleep when it returns after an awakening.',
    tuned('share of N1 (row night.structure.n1_share_25)')
  ),
  depthNoise: p('nrem.depth_noise', 0.004, 'per √s', 'How much the depth of sleep wanders from second to second.', DEEP),
  remGateDepth: p('nrem.rem_gate_depth', 0.5, '0–1', 'REM does not begin from sleep deeper than this.', CYCLES),
  restartAfterMinutes: p(
    'nrem.restart_after_minutes',
    15,
    'min',
    'A stretch of wake longer than this starts the NREM-REM cycle afresh when sleep returns.',
    CYCLES
  ),
  firstShare: p(
    'nrem.first_share',
    1,
    'share',
    'Length of the first NREM episode of the night, as a share of what sleep pressure would make it. Less, and the first REM period comes early.',
    FIRST_REM
  )
});

/** REM periods. */
export const rem = group({
  longestMinutes: p(
    'rem.longest_minutes',
    44,
    'min',
    'Length a REM period would have with no sleep pressure left and the body clock neutral.',
    CYCLES
  ),
  pressureLimit: p(
    'rem.pressure_limit',
    0.7,
    '0–1',
    'Sleep pressure at which REM periods would shrink to nothing: slow-wave pressure holds REM down.',
    CYCLES
  ),
  spread: p('rem.spread', 0.4, 'log units', 'Spread of the length of REM periods.', CYCLES),
  minMinutes: p('rem.min_minutes', 2, 'min', 'Shortest REM period that is begun.', CYCLES),
  firstShare: p(
    'rem.first_share',
    0.8,
    'share',
    'The first REM period of the night is shorter than its place in the night alone would make it.',
    CYCLES
  ),
  firstSkipped: p(
    'rem.first_skipped',
    0.23,
    'chance',
    'Chance that the first REM period of the night does not come, and the first NREM episode runs on into the second.',
    read(
      'Rosenblum et al. 2025 (205 adults, AASM scoring), as collected in the open literature on NREM-REM cycles',
      'The first REM period is skipped in 23% of adults; 4.7 ± 0.9 cycles a night of 90.1 ± 24.9 min',
      ''
    )
  ),
  endDepth: p('rem.end_depth', 0.2, '0–1', 'Depth of NREM sleep on leaving REM.', STRUCTURE),
  endsAwake: p('rem.ends_awake', 0.3, 'chance', 'Chance that a REM period ends in an awakening.', WAKE),
  resumeAbove: p(
    'rem.resume_above',
    0.3,
    'share left',
    'A REM period broken off with more than this share of it left is taken up again once sleep returns.',
    CYCLES
  ),
  bridgeMinutes: p(
    'rem.bridge_minutes',
    2.5,
    'min',
    'Median length of the NREM sleep that leads back into a REM period that was broken off.',
    CYCLES
  ),
  atOnset: p(
    'rem.at_onset',
    0,
    'chance',
    'Chance that REM sleep comes within minutes of falling asleep at the start of the night, with next to no NREM sleep before it.',
    EARLY_REM
  ),
  atOnsetMinutes: p('rem.at_onset_minutes', 5, 'min', 'Median length of the NREM sleep before it when it does.', EARLY_REM)
});

/** Arousals and awakenings that come by chance. */
export const arousal = group({
  perHourAt25: p('arousal.per_hour_at_25', 17, 'per hour of sleep', 'Arousals per hour of sleep in a healthy 25-year-old.', AROUSALS),
  perHourPerDecade: p(
    'arousal.per_hour_per_decade',
    2.6,
    'per hour per decade',
    'How much the arousal rate rises with each decade of age.',
    unread(
      'Boulos et al. 2019, Normal polysomnography parameters in healthy adults: a systematic review and meta-analysis, Lancet Respir Med 7:533–543',
      'Abstract: arousal index rises 2.1 per hour for each decade of age',
      'https://doi.org/10.1016/S2213-2600(19)30057-8'
    )
  ),
  inN1: p('arousal.in_n1', 2.2, 'times', 'How many times likelier an arousal is in the lightest sleep than in N2.', AROUSALS),
  inN3: p('arousal.in_n3', 0.35, 'times', 'How many times likelier an arousal is in deep sleep than in N2.', AROUSALS),
  inRem: p('arousal.in_rem', 1.1, 'times', 'How many times likelier an arousal is in REM than in N2.', AROUSALS),
  swing: p(
    'arousal.swing',
    0.6,
    'log units',
    'How much the arousal rate swells and ebbs over minutes, so that arousals come in clusters.',
    AROUSALS
  ),
  swingMinutes: p('arousal.swing_minutes', 6, 'min', 'How long a swell or an ebb of the arousal rate lasts.', AROUSALS),
  seconds: p('arousal.seconds', 7, 's', 'Median length of a brief arousal.', AROUSALS),
  secondsSpread: p('arousal.seconds_spread', 0.45, 'log units', 'Spread of the length of brief arousals.', AROUSALS),
  shortest: p('arousal.shortest', 3, 's', 'Shortest arousal. The scoring rule counts an arousal from 3 seconds.', AROUSALS),
  longest: p('arousal.longest', 14, 's', 'Longest brief arousal. Anything longer is an awakening.', AROUSALS),
  gap: p(
    'arousal.gap',
    10,
    's',
    'Sleep needed after one arousal before the next can begin. The scoring rule asks for 10 seconds.',
    AROUSALS
  ),
  knock: range('arousal.knock', 0.1, 0.45, 'share of depth', 'How much of the depth of NREM sleep an arousal takes away.', DEEP),
  moves: p('arousal.moves', 0.05, 'chance', 'Chance that a brief arousal comes with a change of body position.', TURNS)
});

/** Awakenings: an arousal that turns into a stretch of wake. */
export const awakening = group({
  chanceAt25: p('awakening.chance_at_25', 0.17, 'chance', 'Chance that an arousal becomes an awakening, in a healthy 25-year-old.', WAKE),
  chancePerDecade: p(
    'awakening.chance_per_decade',
    0.006,
    'chance per decade',
    'How much that chance rises with each decade of age.',
    WAKE
  ),
  latePressure: p(
    'awakening.late_pressure',
    0.9,
    'per unit of pressure lost',
    'How much likelier and longer awakenings get as sleep pressure runs out toward morning.',
    WAKE
  ),
  shortest: p(
    'awakening.shortest',
    22,
    's',
    'Shortest awakening: a little over half an epoch, the least that can make an epoch wake.',
    WAKE
  ),
  tail: p(
    'awakening.tail',
    1.3,
    'exponent',
    'How fast long awakenings get rare: the chance that one outlasts a time falls as that time to the power of minus this.',
    LO
  ),
  longest: p('awakening.longest', 75, 'min', 'Longest awakening.', WAKE),
  longerPerDecade: p(
    'awakening.longer_per_decade',
    0.16,
    'share per decade',
    'How much longer awakenings last with each decade of age.',
    WAKE
  ),
  alertSeconds: p('awakening.alert_seconds', 45, 's', 'How long before sleep returns the sleeper begins to drowse again.', WAKE),
  movesWhenLong: p(
    'awakening.moves_when_long',
    0.75,
    'chance',
    'Chance that an awakening of more than a minute and a half comes with a change of body position.',
    TURNS
  ),
  movesWhenBrief: p(
    'awakening.moves_when_brief',
    0.4,
    'chance',
    'Chance that a briefer awakening comes with a change of body position.',
    TURNS
  ),
  clockGain: p(
    'awakening.clock_gain',
    3,
    'per unit of clock drive',
    'How much likelier and longer awakenings get where a body clock that has been left behind pushes harder toward wake than it does at the usual bedtime (as an exponent). Only what the shift adds counts: at home it changes nothing.',
    SHIFTED
  ),
  inRem: p(
    'awakening.in_rem',
    1,
    'times',
    'How many times likelier an arousal in REM sleep is to become an awakening than one in NREM sleep.',
    BROKEN_REM
  )
});

/** Body position. */
// How often a sound wakes or arouses a sleeper is measured in laboratories that play recorded traffic to
// people asleep, one passing after another, and count what each did: Basner, Müller and Elmenhorst 2011
// (Sleep 34(1):11-23), and Elmenhorst, Griefahn, Rolny and Basner 2019 (Int J Environ Res Public Health
// 16(6):1073), which pools three such studies. What they found is in the rows named here. The numbers below
// are this project's own: a threshold in decibels for each depth of sleep, and how much it varies from one
// sound to the next, set so that sounds played to simulated nights do what those rows say.
const HEARING = tuned('how often a sound of 45 to 75 dB wakes or arouses a sleeper, by the stage they are in (rows conditions.sound.*)');
const EVOKED = unread(
  'Colrain 2005, "The K-complex: a 7-decade history", Sleep 28(2): 255-273',
  'Not read here. As reviews give it: the large negative wave of a K-complex called up by a sound peaks about 550 ms after the sound'
);

/**
 * A sound in the night: what it takes to be heard through sleep. A sound is one that lasts some
 * seconds, as a car going by or a voice in the next room does, and its loudness is its loudest
 * moment at the pillow.
 */
export const sound = group({
  thresholdLight: p(
    'sound.threshold_light',
    74,
    'dB',
    'Loudness at which a sound is as likely as not to arouse a sleeper in the lightest NREM sleep. Most sounds a bedroom hears are far under it, and now and then one of them arouses all the same: see the scatter.',
    HEARING
  ),
  thresholdDeep: p('sound.threshold_deep', 83, 'dB', 'The same in the deepest NREM sleep.', HEARING),
  thresholdRem: p('sound.threshold_rem', 79, 'dB', 'The same in REM.', HEARING),
  scatter: p(
    'sound.scatter',
    17,
    'dB',
    'How much the threshold varies from one sound to the next. It is wide: the same sound that is slept through nine times arouses the tenth.',
    HEARING
  ),
  awakenAbove: p('sound.awaken_above', 6, 'dB', 'How far over the threshold a sound has to be to wake the sleeper outright.', HEARING),
  kComplexBelow: p(
    'sound.k_complex_below',
    22,
    'dB',
    'How far under the threshold a sound can be and still call up a K-complex in light NREM sleep.',
    HEARING
  ),
  habituation: p('sound.habituation', 6, 'dB', 'How much a sound is dulled by another not long before it.', HEARING),
  habituationSeconds: p('sound.habituation_seconds', 600, 's', 'How long that dulling takes to fade.', HEARING),
  delay: range('sound.delay', 0.35, 0.9, 's', 'Time from a sound to the start of an arousal or an awakening it brings.', HEARING),
  kComplexDelay: range(
    'sound.k_complex_delay',
    0.25,
    0.4,
    's',
    'Time from a sound to the start of a K-complex it calls up. The trough of the wave comes a fifth of the way into it, so it falls about half a second after the sound.',
    EVOKED
  )
});

export const position = group({
  /** Order: back, left, right, front. */
  preference: [
    p('position.back', 0.41, 'share', 'Share of position changes that end on the back.', SKARPSNO),
    p('position.left', 0.245, 'share', 'Share of position changes that end on the left side.', SKARPSNO),
    p('position.right', 0.245, 'share', 'Share of position changes that end on the right side.', SKARPSNO),
    p('position.front', 0.1, 'share', 'Share of position changes that end on the front.', SKARPSNO)
  ] as const
});
