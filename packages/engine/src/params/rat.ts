// A laboratory rat: the numbers behind its day of wake and sleep, and its signals. The implant they
// are recorded through is a file of data (`rat/implants/`), with its own sources. A rat sleeps about
// half of a day of 12 hours of light and 12 of dark, most of it in the light, in hundreds of short
// bouts. Wake is of two kinds: brief, and long (over five minutes); between two long wakes the rat
// cycles among brief wake, NREM and REM. These numbers are read only where a rat is made: the pages
// that do not make one do not carry them.

import { group, p, range, read, tuned, unread } from './registry.ts';

// ---------------------------------------------------------------- the day

const SIMASKO = read(
  'Simasko SM, Mukherjee S. 2009. Novel analysis of sleep patterns in rats separates periods of vigilance cycling from long-duration wake events. Behav Brain Res 196(2):228–236',
  'Abstract, as Europe PMC gives it: a wake of over 300 s is a long-duration wake, one of under 300 s a brief wake, and vigilance cycling differs between the light and the dark. The bouts’ lengths are not in the abstract, and the text did not open',
  'https://doi.org/10.1016/j.bbr.2008.09.003'
);
const GRADWOHL = read(
  'Gradwohl G, Berdugo-Boura N, Segev Y, Tarasiuk A. 2015. Sleep/wake dynamics changes during maturation in rats. PLoS One 10(4):e0125509',
  'Methods, Animals: male Sprague-Dawley rats, kept on a 12–12 light-dark cycle',
  'https://doi.org/10.1371/journal.pone.0125509'
);
const STEPHENSON = read(
  'Stephenson R, Famina S, Caron AM, Lim J. 2013. Statistical properties of sleep-wake behavior in the rat and their relation to circadian and ultradian phases. Sleep 36(9):1377–1390',
  'Abstract, as Europe PMC gives it: REM bouts last as one exponential would have them; NREM bouts as two would in the light, and as one in the dark',
  'https://doi.org/10.5665/sleep.2970'
);
const TWO_EXPONENTIALS = unread(
  'No source was opened for it. A Weibull shape under 1 stands in for the two exponentials that Stephenson and others (2013), in the abstract read, fit to bouts of NREM in the light',
  'A stand-in'
);
const TOPCHIY = unread(
  'Topchiy I, Kocsis B. 2025. CB-1 receptor agonist drastically changes oscillatory activity, defining active sleep. PNAS 122(16):e2411063122',
  'Located, not read: an intermediate stage of NREM sleep before REM, with spindles in the cortex while theta has begun in the hippocampus. Its length here, and how it shortens through the light, are a starting figure still to be checked against the text',
  'https://doi.org/10.1073/pnas.2411063122'
);
const DAY = tuned('a rat’s shares of wake, NREM and REM, and its bouts, in the light and the dark (rows rat.share.* and rat.bout.*)');
const CYCLE = tuned('the mode of a rat’s NREM-REM cycle in the first eight hours of the light (row rat.cycle.mode)');
const CLOCK = tuned('the hours about which a rat’s wake, NREM and REM gather over the day (rows rat.clock.*)');
const WAVES = tuned('slow-wave activity at lights-on and at the end of the light (rows rat.swa.*)');

export const day = group({
  lightHours: p('rat.day.light_hours', 12, 'h', 'Hours of light in a day, counted from lights-on; the rest is dark.', GRADWOHL),
  longWake: p(
    'rat.wake.long',
    300,
    's',
    'A wake longer than this is a long one, in which the rat is up and about; a shorter one is brief, and comes while the rat cycles.',
    SIMASKO
  ),

  longWakeLight: p('rat.bout.long_wake_light', 1180, 's', 'The mean length of a long wake in the light.', DAY),
  longWakeDark: p('rat.bout.long_wake_dark', 1720, 's', 'The mean length of a long wake in the dark.', DAY),
  cyclingLight: p(
    'rat.bout.cycling_light',
    5400,
    's',
    'In the light, the mean time a rat cycles among brief wake, NREM and REM between two long wakes.',
    DAY
  ),
  cyclingDark: p('rat.bout.cycling_dark', 1760, 's', 'The same in the dark.', DAY),
  cyclingPressure: p(
    'rat.bout.cycling_pressure',
    2,
    '',
    'In the light, how much longer a stretch of cycling lasts under more sleep pressure: at pressure p its mean is this many times p less the usual pressure longer. It puts sleep early in the light. In the dark the clock keeps the rat up whatever the pressure.',
    CLOCK
  ),
  nremLight: p('rat.bout.nrem_light', 84, 's', 'The mean length of a bout of NREM sleep in the light.', DAY),
  nremDark: p('rat.bout.nrem_dark', 65, 's', 'The mean length of a bout of NREM sleep in the dark.', DAY),
  remLight: p('rat.bout.rem_light', 80, 's', 'The mean length of a bout of REM sleep in the light.', DAY),
  remDark: p('rat.bout.rem_dark', 60, 's', 'The mean length of a bout of REM sleep in the dark.', DAY),
  briefWake: p('rat.bout.brief_wake', 45, 's', 'The mean length of a brief wake while a rat cycles.', DAY),

  nremPressure: p(
    'rat.bout.nrem_pressure',
    0.8,
    '',
    'How much longer a bout of NREM lasts under more sleep pressure: at pressure p its mean is this many times p less the usual pressure longer.',
    WAVES
  ),
  pressureUsual: p('rat.pressure.usual', 0.4, '', 'The sleep pressure at which a bout of NREM lasts as long as its mean.', WAVES),
  nremShapeLight: p(
    'rat.bout.nrem_shape_light',
    0.86,
    '',
    'In the light, the shape of the Weibull distribution of NREM bouts: under 1, many short ones and a long tail.',
    TWO_EXPONENTIALS
  ),
  nremShapeDark: p('rat.bout.nrem_shape_dark', 1, '', 'The same in the dark, where it is an exponential.', STEPHENSON),
  remShape: p('rat.bout.rem_shape', 1, '', 'The shape of the distribution of REM bouts: an exponential.', STEPHENSON),

  remChanceLight: p(
    'rat.rem.chance_light',
    0.82,
    '',
    'In the light, the chance that a bout of NREM ends in REM rather than in wake, once enough NREM has passed since the last REM.',
    DAY
  ),
  remChanceDark: p('rat.rem.chance_dark', 0.4, '', 'The same in the dark.', DAY),
  remBuild: p(
    'rat.rem.build',
    475,
    's',
    'How much NREM since the last REM it takes for the chance of REM to reach about two thirds of its full value: REM as a chance that builds through NREM, held off at first.',
    CYCLE
  ),

  remClockPeak: p('rat.rem.clock_peak', 12, 'h', 'The hour after lights-on at which the body clock makes REM likeliest.', CLOCK),
  remClockSwing: p(
    'rat.rem.clock_swing',
    0.7,
    '',
    'How much likelier REM is at that hour than on average, and less likely twelve hours away from it, as a share.',
    CLOCK
  ),
  remHold: p(
    'rat.rem.hold',
    0.6,
    '',
    'How far sleep pressure holds REM off: at the most pressure, the chance of REM is this share less. It puts REM late in the light.',
    CLOCK
  ),

  intermediateEarly: p(
    'rat.intermediate.early',
    26,
    's',
    'How long the intermediate stage before REM lasts at lights-on: spindles at the front of the cortex while theta has begun at the back. It shortens through the light.',
    TOPCHIY
  ),
  intermediateLate: p('rat.intermediate.late', 13, 's', 'How long it lasts at the end of the light, and in the dark.', TOPCHIY),

  pressureRise: p('rat.pressure.rise', 2, 'h', 'How fast sleep pressure rises in wake: its time constant.', WAVES),
  pressureFall: p('rat.pressure.fall', 1.2, 'h', 'How fast sleep pressure falls in NREM sleep: its time constant.', WAVES),
  depthBuild: p('rat.depth.build', 30, 's', 'How long slow waves take to build at the start of a bout of NREM.', WAVES)
});

// ---------------------------------------------------------------- the signals

const THETA = read(
  'Wei TY, Young CP, Liu YT, and others. 2019. Development of a rule-based automatic five-sleep-stage scoring method for rats. Biomed Eng Online 18(1):92',
  'Background, paragraph 4: theta of 6–9 Hz in wake, and a regular theta in REM; Methods, “Feature extraction”, paragraph 2: theta taken as 6–9 Hz. The value here is this model’s own, within that band',
  'https://doi.org/10.1186/s12938-019-0712-8'
);
const YANG = read(
  'Yang M, Eschenko O. 2026. Differential locus coeruleus-hippocampus interactions during offline states. eLife 14:RP109159',
  'Results, “Peri-ripple LC modulation depends on the cortical–hippocampal interaction”, paragraph 3: spindles at 8.4 ± 0.8 a minute, from a screw over the frontal cortex, found in NREM sleep. Whether the minute is of NREM or of the recording is not said',
  'https://doi.org/10.7554/eLife.109159'
);
const DURAN = read(
  'Durán E, Pandinelli M, Logothetis NK, Eschenko O. 2023. Altered norepinephrine transmission after spatial learning impairs sleep-mediated memory consolidation in rats. Sci Rep 13(1):4231',
  'Methods, “Event detection”: spindles found in a band of 10–16 Hz, lasting 0.4–2.0 s',
  'https://doi.org/10.1038/s41598-023-31308-1'
);
const FICIARA = read(
  'Ficiarà E, Faniyan OO, Simayi R, and others. 2025. Sleep phenotyping in a rat model of susceptibility to substance use disorders. PLoS One 20(5):e0324459',
  'Results, “Sleep spindles”, the caption of Fig 5: the frequency of spindles peaks around 14 Hz in Wistar rats (at 13.3 Hz in msP rats)',
  'https://doi.org/10.1371/journal.pone.0324459'
);
const VA = read(
  'Va A, Namboodiri N, Gulia KK. 2025. Assessment of sleep-wake state-associated dynamic changes in heart rate variability in female rat: autonomic system modelling approaches for studying behavioural dysregulation. Ann Neurosci',
  'Table 5: the median heart rates of female Wistar rats in epochs of 30 s, in the light and in the dark: wake 341.57 and 365.25, NREM 315.03 and 317.36, REM 341.36 and 337.99 beats a minute',
  'https://doi.org/10.1177/09727531251371350'
);
/** The size of a rat's signals, state by state, set against recorded days of real rats, measured by the same code. */
const RECORDINGS = tuned(
  'the size of a rat’s EEG and EMG, state by state, and the shape of their spectra, against three recorded days of laboratory rats (rows rat.recorded.*)'
);
const SHAPE = unread(
  'No source was opened for it, and the recorded days were not measured for it: a shape of the rat’s signals, kept simple',
  'A stand-in'
);
/** How a rhythm divides between the two screws: recordings can say only where their screws and reference are known. */
const BETWEEN_SCREWS = unread(
  'No source was opened for it, and the recorded days cannot settle it: their files do not say where the screws and their reference were, and in two of the three theta is larger at the frontal screw',
  'A stand-in'
);

/** The cortex under the frontal and the parietal screw, with no event in it. */
export const cortex = group({
  alike: p(
    'rat.eeg.alike',
    0.37,
    '',
    'How alike the backgrounds under the frontal and the parietal screw are, as the correlation of the two. The same at every frequency.',
    RECORDINGS
  ),
  flatWake: p(
    'rat.eeg.flat_wake',
    330,
    'µV²/Hz',
    'In wake, the power of the background at its lowest frequencies. Above the knee it falls off as the square of the frequency.',
    RECORDINGS
  ),
  flatSleep: p('rat.eeg.flat_sleep', 190, 'µV²/Hz', 'The same in NREM and REM sleep, besides the slow waves of NREM.', RECORDINGS),
  kneeWake: p('rat.eeg.knee_wake', 6.2, 'Hz', 'Where the background of wake begins to fall off.', RECORDINGS),
  kneeSleep: p('rat.eeg.knee_sleep', 10.6, 'Hz', 'Where the background of sleep begins to fall off.', RECORDINGS),
  deltaPower: p(
    'rat.eeg.delta_power',
    8100,
    'µV²',
    'The power of the slow waves of NREM sleep under the frontal screw, at a depth of 1: they grow with the depth of NREM.',
    RECORDINGS
  ),
  deltaHz: p('rat.eeg.delta_hz', 1.5, 'Hz', 'Where the slow waves’ power is centred.', SHAPE),
  deltaWidth: p('rat.eeg.delta_width', 1, 'Hz', 'How widely it is spread about that centre, as a standard deviation.', SHAPE),
  deltaBack: p(
    'rat.eeg.delta_back',
    0.7,
    '',
    'The slow waves under the parietal screw, as a share of the frontal’s by size. Slow activity is largest at the front.',
    BETWEEN_SCREWS
  )
});

/** Theta: the hippocampus's rhythm, heard through the cortex above it. */
export const theta = group({
  remHz: p('rat.theta.rem_hz', 6.8, 'Hz', 'The frequency of theta in REM sleep.', THETA),
  wakeHz: p('rat.theta.wake_hz', 7, 'Hz', 'The frequency of theta in active wake.', THETA),
  width: p('rat.theta.width', 0.8, 'Hz', 'How widely theta’s power is spread about its frequency, as a standard deviation.', RECORDINGS),
  remPower: p('rat.theta.rem_power', 520, 'µV²', 'The power of theta under the parietal screw in REM sleep.', RECORDINGS),
  wakePower: p(
    'rat.theta.wake_power',
    400,
    'µV²',
    'The same in active wake: through a long wake, when the rat is up and about.',
    RECORDINGS
  ),
  intermediate: p(
    'rat.theta.intermediate',
    0.5,
    '',
    'Theta in the intermediate stage before REM, as a share of REM’s power: it has begun at the back while spindles go on at the front.',
    SHAPE
  ),
  front: p(
    'rat.theta.front',
    0.3,
    '',
    'Theta under the frontal screw, as a share of the parietal’s by size: the hippocampus is further from it.',
    BETWEEN_SCREWS
  )
});

/** Spindles: bursts of 10 to 16 Hz in NREM sleep, largest at the front. */
export const spindles = group({
  perMinute: p('rat.spindle.per_minute', 8.4, '/min', 'How many spindles come in a minute of NREM sleep.', YANG),
  hz: p('rat.spindle.hz', 14, 'Hz', 'The usual frequency of a spindle.', FICIARA),
  hzSpread: p('rat.spindle.hz_spread', 1, 'Hz', 'How far one spindle’s frequency is from the usual, as a standard deviation.', SHAPE),
  lowestHz: p('rat.spindle.lowest_hz', 10, 'Hz', 'No spindle is slower than this.', DURAN),
  highestHz: p('rat.spindle.highest_hz', 16, 'Hz', 'No spindle is faster than this.', DURAN),
  seconds: p('rat.spindle.seconds', 0.8, 's', 'The median length of a spindle.', SHAPE),
  secondsSpread: p(
    'rat.spindle.seconds_spread',
    0.35,
    '',
    'How far one spindle’s length is from the median, as a standard deviation of its logarithm.',
    SHAPE
  ),
  shortest: p('rat.spindle.shortest', 0.4, 's', 'No spindle is shorter than this.', DURAN),
  longest: p('rat.spindle.longest', 2, 's', 'No spindle is longer than this.', DURAN),
  size: p('rat.spindle.size', 194, 'µV', 'How high a spindle stands under the frontal screw, at its fullest.', RECORDINGS),
  back: p('rat.spindle.back', 0.4, '', 'A spindle under the parietal screw, as a share of the frontal’s.', BETWEEN_SCREWS),
  trainGap: p(
    'rat.spindle.train_gap',
    1.2,
    's',
    'In the intermediate stage before REM, spindles come as a train: the mean time from the end of one to the start of the next.',
    SHAPE
  ),
  trainSize: p('rat.spindle.train_size', 1.4, '', 'How much larger a spindle of such a train is than one of NREM.', SHAPE)
});

/** The neck's muscles, between the two wires in them. */
export const neck = group({
  active: p(
    'rat.emg.active',
    21.5,
    'µV',
    'The spread of the neck’s activity through a long wake, when the rat is up and about.',
    RECORDINGS
  ),
  quiet: p('rat.emg.quiet', 12.9, 'µV', 'The same in a brief wake, when the rat is quiet.', RECORDINGS),
  nrem: p('rat.emg.nrem', 3, 'µV', 'The same in NREM sleep.', RECORDINGS),
  rem: p(
    'rat.emg.rem',
    1.4,
    'µV',
    'The same in REM sleep, when the neck is slack: it stands for all that the wires pick up then.',
    RECORDINGS
  ),
  moving: p(
    'rat.emg.moving',
    0.69,
    '',
    'How much the activity of a rat up and about swells and falls from second to second, as a standard deviation of its logarithm.',
    RECORDINGS
  ),
  twitchesPerMinute: p(
    'rat.emg.twitches_per_minute',
    11,
    '/min',
    'Short bursts of the neck’s activity in a minute of REM sleep, as the neck twitches.',
    RECORDINGS
  ),
  twitchSeconds: p('rat.emg.twitch_seconds', 0.06, 's', 'How long a twitch lasts.', SHAPE),
  twitchSize: p('rat.emg.twitch_size', 7, 'µV', 'The spread of the neck’s activity at the height of a twitch.', RECORDINGS),
  heart: p(
    'rat.emg.heart',
    8.4,
    'µV',
    'How high the heartbeat stands in the neck’s wires, before the implant’s filter. It shows when the neck is slack, in REM sleep.',
    RECORDINGS
  )
});

/** The heart. */
export const heart = group({
  nrem: p('rat.heart.nrem', 316, '/min', 'The heart’s rate in NREM sleep.', VA),
  rem: p('rat.heart.rem', 340, '/min', 'The heart’s rate in REM sleep.', VA),
  wakeLight: p('rat.heart.wake_light', 342, '/min', 'The heart’s rate in wake, in the light.', VA),
  wakeDark: p('rat.heart.wake_dark', 365, '/min', 'The heart’s rate in wake, in the dark.', VA),
  settle: p('rat.heart.settle', 8, 's', 'How long the heart takes to settle at a new state’s rate: its time constant.', SHAPE),
  spread: p('rat.heart.spread', 0.015, '', 'How far one beat is from where the rate puts it, as a share of the time between beats.', SHAPE)
});

const ROBERTS = read(
  'Roberts R, Huckstepp RTR. 2023. Innate sleep apnea in spontaneously hypertensive rats is associated with microvascular rarefaction and neuronal loss in the preBötzinger complex. Stroke 54(12):3141–3152',
  'Results, as Europe PMC gives the text: adult male Wistar-Kyoto rats, awake in the light, breathed 87 ± 15 times a minute (n = 9), measured in a plethysmograph while their EEG and EMG were recorded',
  'https://doi.org/10.1161/STROKEAHA.123.044732'
);
const STEPHENSON_BREATH = read(
  'Stephenson R, Liao KS, Hamrahi H, Horner RL. 2001. Circadian rhythms and sleep have additive effects on respiration in the rat. J Physiol 536(1):225–235',
  'Abstract, as Europe PMC gives it: six male Sprague-Dawley rats, recorded through a day of 12 hours of light and 12 of dark, breathe less often in NREM sleep than in wake and in REM sleep, and their breaths are smaller from wake to NREM to REM. The numbers by state are not in the abstract, and the text did not open',
  'https://doi.org/10.1111/j.1469-7793.2001.00225.x'
);
const KINKEAD = read(
  'Kinkead R, Montandon G, Bairam A, Lajeunesse Y, Horner R. 2009. Neonatal maternal separation disrupts regulation of sleep and breathing in adult male rats. Sleep 32(12):1611–1620',
  'Abstract, as Europe PMC gives it: in adult male Sprague-Dawley rats, how much the rate of breathing and the size of a breath vary falls in sleep',
  'https://doi.org/10.1093/sleep/32.12.1611'
);
const BREATH_AMOUNTS = unread(
  'No source read here gives how much less often a rat breathes in NREM sleep, how much smaller its breaths are, or how far its rate wanders in each state. These amounts are a stand-in, in the directions the sources read give',
  'A stand-in'
);

/**
 * The breath. The implant does not record it: it is drawn, on the flank of the rat that is seen. A rat breathes
 * less often in NREM sleep than awake or in REM, and less regularly in REM; its breaths are smaller from wake to
 * NREM to REM.
 */
export const breath = group({
  wake: p('rat.breath.wake', 87, '/min', 'How often a rat breathes in wake.', ROBERTS),
  nrem: p('rat.breath.nrem', 76, '/min', 'How often a rat breathes in NREM sleep: less often than in wake.', BREATH_AMOUNTS),
  rem: p(
    'rat.breath.rem',
    87,
    '/min',
    'How often a rat breathes in REM sleep: as in wake, and more often than in NREM.',
    STEPHENSON_BREATH
  ),
  settle: p('rat.breath.settle', 8, 's', 'How long the breath takes to settle at a new state’s rate: its time constant.', SHAPE),
  wanderWake: p(
    'rat.breath.wander_wake',
    0.08,
    '',
    'How far the rate wanders from second to second in wake, as a share of it.',
    BREATH_AMOUNTS
  ),
  wanderNrem: p('rat.breath.wander_nrem', 0.03, '', 'How far the rate wanders in NREM sleep: less than in wake.', KINKEAD),
  wanderRem: p('rat.breath.wander_rem', 0.18, '', 'How far the rate wanders in REM sleep: more than in wake.', BREATH_AMOUNTS),
  depthNrem: p('rat.breath.depth_nrem', 0.9, '', 'How large a breath is in NREM sleep, as a share of one in wake.', BREATH_AMOUNTS),
  depthRem: p(
    'rat.breath.depth_rem',
    0.8,
    '',
    'How large a breath is in REM sleep, as a share of one in wake: smaller than in NREM.',
    STEPHENSON_BREATH
  )
});

const TUGS = tuned(
  'the share of epochs a detector leaves out as broken, against three recorded days of laboratory rats (row rat.recorded.broken)'
);
const KALINICHEV = read(
  'Kalinichev M, Gruner JA, Flik G, and others. 2026. Negative allosteric modulator of the metabotropic glutamate receptor 7 ADX71743 increases wakefulness, reduces sleep, and alters stress-induced changes in the brain neurotransmitter levels. Int J Neuropsychopharmacol 29(6):pyag025',
  'Materials and methods, “Analysis of EEG frequency changes”, paragraph 1: in rats recorded through a cable and a commutator, head movement or a passing fault in a connection gave large transients of voltage, normally a few seconds long, which were left out of the spectra. Read here as one to three seconds',
  'https://doi.org/10.1093/ijnp/pyag025'
);

/** A tether's tugs: a rat up and about pulls on its cable at times, and the screws see a slow swing that can go past the amplifier's range. */
export const tether = group({
  perHour: p(
    'rat.tether.tugs_per_hour',
    53,
    '/h',
    'How often a rat tugs on its cable, an hour of long wake. A tug is likelier in a second in which the neck is busier.',
    TUGS
  ),
  seconds: range('rat.tether.tug_seconds', 1, 3, 's', 'How long a tug lasts, drawn evenly from this range.', KALINICHEV),
  size: p(
    'rat.tether.tug_size',
    1500,
    'µV',
    'How far a tug swings at the frontal screw, at its height: the median of a spread. Most go past the amplifier’s range and are cut off there.',
    SHAPE
  ),
  sizeSpread: p('rat.tether.size_spread', 0.5, '', 'How far a tug’s size spreads, as a standard deviation of its logarithm.', SHAPE),
  swingHz: range(
    'rat.tether.swing_hz',
    1,
    4,
    'Hz',
    'How fast a tug swings: two swings, each drawn evenly from this range, the second at half the size of the first.',
    SHAPE
  ),
  parietal: range(
    'rat.tether.parietal',
    0.6,
    1.2,
    '',
    'How large a tug is at the parietal screw, against the frontal, drawn evenly from this range.',
    SHAPE
  )
});

const LINES = unread(
  'No source gives it. The rules say only raised or slack, and more or less; where each line falls, between the levels the rat’s signals are made at, is this project’s',
  'A stand-in'
);

/** Where the scoring rules draw their lines: the rules themselves are on the rat’s page, each with its source. */
export const scoring = group({
  raised: p(
    'rat.score.raised',
    1.5,
    '×',
    'The neck’s tone counts as raised above this many times its tone in NREM sleep. Raised for more than half an epoch, it is wake.',
    LINES
  ),
  slack: p(
    'rat.score.slack',
    0.6,
    '×',
    'The neck counts as slack below this many times its tone in NREM sleep. Slack for more than half an epoch, with theta running, it is REM.',
    LINES
  ),
  thetaOver: p(
    'rat.score.theta_over',
    0.7,
    '×',
    'Theta runs where the power at 6–9 Hz at the parietal screw is over this many times the power at 0.5–4 Hz. Below, it is weak beside the slow waves.',
    LINES
  )
});
