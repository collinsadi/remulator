// What a sleeper's body does in sleep, beside breathing and the beating of the heart: a limb that
// moves, a jaw that grinds, a mouth that talks. Each is an act: it happens at a moment, lasts some
// seconds, shows in the muscles that make it, and may bring an arousal with it.
//
// A healthy sleeper's ordinary night has none of them by rule: they are dropped on a night by
// hand, or made by a condition that changes how often they come.

import { group, p, range, read, tuned, unread } from './registry.ts';

const GUGGISBERG = read(
  'Guggisberg AG, Hess CW, Mathis J. 2007. The significance of the sympathetic nervous system in the pathophysiology of periodic leg movements in sleep. Sleep 30(6):755–766',
  'Methods: leg movements were scored on the EMG of both anterior tibial muscles, each lasting 0.5 to 5 seconds. Results, Figure 1A: an acceleration of the heart rate starts 1 second before the onset of a movement and is followed by a deceleration 5 seconds after it',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC1978348'
);
const YAP = read(
  'Yap AU, Chua AP. 2016. Sleep bruxism: current knowledge and contemporary management. J Conserv Dent 19(5):383–389',
  'Introduction: the rhythmic activity of the jaw muscles in sleep is a slow (1 Hz) chewing-like movement, and is heralded by brain activation and a rise in heart rate. Figure 1: an episode lasting about 7 seconds, with an arousal and a quickened heart',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC5026093'
);
const WITHIN_THE_RULE = tuned(
  'a limb movement inside the half second to five seconds a scorer counts as one (Guggisberg et al. 2007, Methods). No row holds it'
);
const LIMB_AROUSAL = unread(
  'No source was opened for it. Reviews of periodic limb movements give the share that come with an arousal on the EEG as about a third, and far more with a quickened heart alone',
  'Not taken from a source that was read'
);
const LIMB_EMG = tuned(
  'a leg movement far enough over the 8 microvolts above rest at which a scorer begins to count one (Stefani et al. 2017, BMC Neurol 17:42, "Sleep and LM scoring criteria"). No row holds it'
);
const HEART_WITH_LIMB = unread(
  'Winkelman 1999, The evoked heart rate response to periodic leg movements of sleep, Sleep 22(5):575–580',
  'Not opened. As reviews give it: the heart quickens by some beats a minute over a few beats, with or without an arousal on the EEG'
);
const JAW = unread(
  'Lavigne, Rompré and Montplaisir 1996, Sleep bruxism: validity of clinical research diagnostic criteria, J Dent Res 75(1):546–552',
  'Not opened. As later reviews give the criteria: a burst of the jaw muscles lasts a quarter of a second to two seconds, and three or more make an episode'
);
const HERALDED = unread(
  'Kato, Rompré, Montplaisir, Sessle and Lavigne 2001, Sleep bruxism: an oromotor activity secondary to micro-arousal, J Dent Res 80(10):1940–1944',
  'Not opened. That the brain and the heart stir before the jaw is read in Yap and Chua 2016; by how long is as reviews give this paper: the EEG some seconds before, the heart a beat before'
);
const TALK = unread(
  'No source was opened for it. Descriptions of sleep talking give utterances of a few seconds, most often from light sleep or REM, often with a movement arousal',
  'Not taken from a source that was read'
);

const FERRI = read(
  'Ferri R, Zucconi M, Manconi M, Plazzi G, Bruni O, Ferini-Strambi L. 2006. New approaches to the study of periodic leg movements during sleep in restless legs syndrome. Sleep 29(6):759–769',
  'Abstract, as Europe PMC gives it: in 65 people with restless legs, the time from one leg movement to the next has a wide peak at about 15 to 30 s, reaching from 10 to 90 s',
  'https://europepmc.org/article/MED/16796214'
);
const LAVIGNE = read(
  'Lavigne GJ, Rompré PH, Montplaisir JY. 1996. Sleep bruxism: validity of clinical research diagnostic criteria in a controlled polysomnographic study. J Dent Res 75(1):546–552',
  'Abstract, as Europe PMC gives it: 18 people who grind their teeth had 5.4 ± 0.6 episodes an hour of sleep, of 7.0 ± 0.7 bursts each, 36.1 bursts an hour; 18 who do not, 1.7 ± 0.3 episodes an hour. A healthy sleeper by this rule has none',
  'https://europepmc.org/article/MED/8655758'
);
const SCHENCK = read(
  'Schenck CH, Pareja JA, Patterson AL, Mahowald MW. 1998. Analysis of polysomnographic events surrounding 252 slow-wave sleep arousals in thirty-eight adults with injurious sleepwalking and sleep terrors. J Clin Neurophysiol 15(2):159–166',
  'Abstract, as Europe PMC gives it: after an arousal out of slow-wave sleep the EEG most often goes on in slow waves (2.2 Hz, 85 µV, for 20 s, as its most typical form), and the heart quickens abruptly. A healthy sleeper by this rule has no such arousal',
  'https://europepmc.org/article/MED/9563584'
);
const IN_RUNS = unread(
  'No source was opened for it. Reviews of periodic limb movements describe runs of a few minutes to an hour, in light NREM sleep far more than in deep sleep or REM',
  'Not taken from a source that was read'
);
const ENACTED = unread(
  'No source was opened for it. Descriptions of REM sleep behaviour disorder: jerks of the limbs and talking or shouting in REM sleep, as a dream is acted out',
  'Not taken from a source that was read'
);
const OUT_OF_DEEP = unread(
  'No source was opened for it. Descriptions of sleepwalking and sleep terrors: episodes of under a minute to several minutes, the body roused and moving, the heart racing in a terror, and sleep going on after most of them',
  'Not taken from a source that was read'
);

/** A limb that moves in sleep: a leg drawn up or kicked. */
export const limb = group({
  seconds: p('limb.seconds', 2, 's', 'Median length of a limb movement in sleep.', WITHIN_THE_RULE),
  secondsSpread: p('limb.seconds_spread', 0.5, 'log units', 'Spread of the length of limb movements.', WITHIN_THE_RULE),
  shortest: p('limb.shortest', 0.5, 's', 'Shortest limb movement: a scorer counts one from half a second.', GUGGISBERG),
  longest: p('limb.longest', 5, 's', 'Longest limb movement that is counted as one.', GUGGISBERG),
  microvolts: p(
    'limb.microvolts',
    45,
    'µV',
    'Height of the leg muscle’s activity while the limb moves, over an electrode on the shin.',
    LIMB_EMG
  ),
  arouses: p('limb.arouses', 0.3, 'chance', 'Chance that a limb movement in sleep brings an arousal with it.', LIMB_AROUSAL),
  remPerHour: p(
    'limb.rem_per_hour',
    0,
    'per hour of REM',
    'How often a limb jerks in REM sleep, where the muscles should be slack. Nothing, in a healthy sleeper.',
    ENACTED
  )
});

/** Leg movements that come in runs, one every twenty seconds or so. */
export const periodic = group({
  perHour: p(
    'periodic.per_hour',
    0,
    'per hour',
    'How often a run of leg movements begins, in an hour of light NREM sleep without one. Nothing, in a healthy sleeper.',
    IN_RUNS
  ),
  inDeep: p('periodic.in_deep', 0.3, 'times', 'How many times as often a run begins in deep sleep.', IN_RUNS),
  inRun: p('periodic.in_run', 12, 'movements', 'Median number of movements in a run.', IN_RUNS),
  inRunSpread: p('periodic.in_run_spread', 0.6, 'log units', 'Spread of the number of movements from one run to the next.', IN_RUNS),
  fewest: p('periodic.fewest', 4, 'movements', 'Fewest movements in a run: a scorer counts a series from four.', GUGGISBERG),
  interval: p('periodic.interval', 22, 's', 'Median time from one movement of a run to the next.', FERRI),
  intervalSpread: p('periodic.interval_spread', 0.28, 'log units', 'Spread of that time.', FERRI),
  closest: p('periodic.closest', 10, 's', 'Shortest time from one movement of a run to the next.', FERRI),
  furthest: p('periodic.furthest', 60, 's', 'Longest time from one movement of a run to the next.', FERRI)
});

/**
 * An arousal out of deep sleep that does not reach the cortex: the body rouses, sits up or walks,
 * or screams, while the EEG goes on in slow waves. Sleepwalking and sleep terrors are of this kind.
 */
export const partial = group({
  perHour: p(
    'partial.per_hour',
    0,
    'per hour of deep sleep',
    'How often the body rouses out of deep sleep while the cortex sleeps on. Nothing, in a healthy sleeper.',
    SCHENCK
  ),
  fromDepth: p('partial.from_depth', 0.72, '0–1', 'How deep NREM sleep has to be for it.', SCHENCK),
  seconds: p('partial.seconds', 50, 's', 'Median length of such an episode.', OUT_OF_DEEP),
  secondsSpread: p('partial.seconds_spread', 0.6, 'log units', 'Spread of its length.', OUT_OF_DEEP),
  shortest: p('partial.shortest', 15, 's', 'Shortest episode.', OUT_OF_DEEP),
  longest: p('partial.longest', 300, 's', 'Longest episode.', OUT_OF_DEEP),
  gap: p('partial.gap', 600, 's', 'Shortest time from the end of one episode to the start of the next.', OUT_OF_DEEP),
  terrors: p(
    'partial.terrors',
    0.35,
    'share',
    'Share of the episodes that are terrors, with a scream and a racing heart, and not a quiet walk.',
    OUT_OF_DEEP
  ),
  heartRise: p(
    'partial.heart_rise',
    22,
    'beats a minute',
    'How much the heart quickens in an episode. It does so within a few seconds.',
    SCHENCK
  ),
  terrorHeart: p('partial.terror_heart', 2, 'times', 'How many times as much it quickens in a terror.', OUT_OF_DEEP),
  toneTimes: p('partial.tone_times', 1.4, 'times', 'How high chin tone is in an episode, against relaxed wake.', OUT_OF_DEEP),
  wakes: p(
    'partial.wakes',
    0.25,
    'chance',
    'Chance that an episode ends with the sleeper awake. After the others sleep goes on.',
    OUT_OF_DEEP
  )
});

/** What every act has in common. */
export const acts = group({
  lead: p(
    'acts.lead',
    1,
    's',
    'How long before the body moves the heart begins to quicken: the body stirs before it is seen to. An act that is asked for at a moment is seen this long after it.',
    GUGGISBERG
  ),
  heartRise: p(
    'acts.heart_rise',
    6,
    'beats a minute',
    'How much the heart quickens about an act, whether or not an arousal comes with it. An arousal adds its own.',
    HEART_WITH_LIMB
  ),
  heartSlows: p('acts.heart_slows', 5, 's', 'How long after the body begins to move the heart begins to slow again.', GUGGISBERG),
  heartFades: p('acts.heart_fades', 5, 's', 'How long the heart then takes to be back near where it was.', HEART_WITH_LIMB)
});

/** A jaw that grinds in sleep: a run of slow closings, as in chewing. */
export const grinding = group({
  hz: p('grinding.hz', 1, 'Hz', 'How often the jaw closes while it grinds.', YAP),
  seconds: p('grinding.seconds', 7, 's', 'Median length of an episode of grinding.', YAP),
  secondsSpread: p('grinding.seconds_spread', 0.35, 'log units', 'Spread of the length of episodes of grinding.', JAW),
  fewest: p('grinding.fewest', 3, 'closings', 'Fewest closings of the jaw that make an episode.', JAW),
  burstShare: p('grinding.burst_share', 0.55, 'share', 'How much of each closing the jaw muscles work: the rest of it they rest.', JAW),
  jawAfter: p(
    'grinding.jaw_after',
    1,
    's',
    'How long after the arousal that brings it the jaw begins to close. The brain and the heart stir first.',
    HERALDED
  ),
  microvolts: p(
    'grinding.microvolts',
    80,
    'µV',
    'Height of the jaw muscles’ activity at each closing, over an electrode on the temple. The chin shows less of it.',
    JAW
  ),
  withArousal: p(
    'grinding.with_arousal',
    0,
    'chance',
    'Chance that an arousal in light NREM sleep brings an episode of grinding with it. Nothing, in a healthy sleeper: the sleep of those who grind is otherwise as anyone’s.',
    LAVIGNE
  ),
  elsewhere: p('grinding.elsewhere', 0.3, 'times', 'How many times as likely that is in deep sleep or in REM.', JAW)
});

/** A sleeper who talks: a few words, or a mumble. */
export const talking = group({
  seconds: range('talking.seconds', 1, 4, 's', 'How long an utterance in sleep lasts.', TALK),
  syllablesHz: p('talking.syllables_hz', 3.5, 'Hz', 'How often the mouth opens and closes while the sleeper talks.', TALK),
  arouses: p('talking.arouses', 0.6, 'chance', 'Chance that talking in sleep brings an arousal with it.', TALK),
  microvolts: p('talking.microvolts', 35, 'µV', 'Height of the chin muscle’s activity while the sleeper talks.', TALK),
  remPerHour: p(
    'talking.rem_per_hour',
    0,
    'per hour of REM',
    'How often a sleeper talks or shouts in REM sleep, as a dream is acted out. Nothing, in a healthy sleeper.',
    ENACTED
  )
});
