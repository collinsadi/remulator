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
const LIMB_EMG = unread(
  'The scoring rule for a leg movement asks for a rise of the tibial EMG of at least 8 microvolts over its level at rest; how large one is beyond that depends on the electrodes',
  'The rule as free summaries give it. Not read in the manual'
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
  arouses: p('limb.arouses', 0.3, 'chance', 'Chance that a limb movement in sleep brings an arousal with it.', LIMB_AROUSAL)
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
  )
});

/** A sleeper who talks: a few words, or a mumble. */
export const talking = group({
  seconds: range('talking.seconds', 1, 4, 's', 'How long an utterance in sleep lasts.', TALK),
  syllablesHz: p('talking.syllables_hz', 3.5, 'Hz', 'How often the mouth opens and closes while the sleeper talks.', TALK),
  arouses: p('talking.arouses', 0.6, 'chance', 'Chance that talking in sleep brings an arousal with it.', TALK),
  microvolts: p('talking.microvolts', 35, 'µV', 'Height of the chin muscle’s activity while the sleeper talks.', TALK)
});
