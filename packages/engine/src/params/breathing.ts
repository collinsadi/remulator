// Breathing that stops or grows shallow in sleep: apneas and hypopneas.
//
// A healthy sleeper by this rule has none: the two rates below are nothing. A condition raises
// one or the other, and everything else here says what an event is once there is one: how long it
// lasts, what kind it is, how it ends, what the blood's oxygen and the heart do about it.

import { group, p, range, read, tuned, unread } from './registry.ts';

const BORKER = read(
  'Borker PV, Reid M, Sofer T, et al. 2021. Non-REM apnea and hypopnea duration varies across population groups and physiologic traits. Am J Respir Crit Care Med 203(9):1173–1182',
  'Abstract, as Europe PMC gives it: 1,546 people of a cohort study (MESA) with an index of 5 or more, aged 68.9 ± 9.2; mean hypopnea in NREM 21.73 ± 5.60 s, mean apnea in NREM 23.87 ± 7.44 s',
  'https://europepmc.org/article/MED/33285084'
);
const KWON = read(
  'Kwon Y, Khan T, Pritzker M, Iber C. 2014. Circulation time measurement from sleep studies in patients with obstructive sleep apnea. J Clin Sleep Med 10(7):759–765',
  'Abstract, as Europe PMC gives it: from the first breath after an apnea to the lowest oxygen at the fingertip, 18.5 s (95 % CI 17.2 to 19.7) in 129 people with obstructive sleep apnea and no heart failure, and 26.1 s (24.3 to 28.0) in 42 with heart failure',
  'https://europepmc.org/article/MED/25024653'
);
const CARTWRIGHT = read(
  'Cartwright RD. 1984. Effect of sleep position on sleep apnea severity. Sleep 7(2):110–114',
  'Abstract, as Europe PMC gives it: of 30 men with sleep apnea, the 24 who slept both ways had about twice as many apneas an hour on the back as on a side',
  'https://europepmc.org/article/MED/6740055'
);
const RATNAVADIVEL = read(
  'Ratnavadivel R, Chau N, Stadler D, Yeo A, McEvoy RD, Catcheside PG. 2009. Marked reduction in obstructive sleep apnea severity in slow wave sleep. J Clin Sleep Med 5(6):519–524',
  'Abstract, as Europe PMC gives it: in 171 people with an index of 15 or more, the index falls from stage 1 to stage 4 of NREM sleep; in stage 4, 82 % have an index under 15 and 57 % under 5. The abstract gives no ratio: the number here is a reading of those shares',
  'https://europepmc.org/article/MED/20465017'
);
const FINDLEY = read(
  'Findley LJ, Wilhoit SC, Suratt PM. 1985. Apnea duration and hypoxemia during REM sleep in patients with obstructive sleep apnea. Chest 87(4):432–436',
  'Abstract, as Europe PMC gives it: apneas were longer in REM sleep than in NREM in all 12 patients. The abstract gives no lengths: how much longer is not from it',
  'https://europepmc.org/article/MED/3979129'
);
const FLETCHER = read(
  'Fletcher EC, Goodnight-White S, Munafo D, Miller CC, Luckett R, Qian W. 1991. Rate of oxyhemoglobin desaturation in obstructive versus nonobstructive apnea. Am Rev Respir Dis 143(3):657–660',
  'Abstract, as Europe PMC gives it: 0.60 to 0.87 % a second in six baboons whose airway was closed for 30 to 60 s. The number here is lower, so that an apnea of half a minute takes some six points off a person’s oxygen, as recordings show; no source for people was opened',
  'https://europepmc.org/article/MED/2001079'
);
const PEPPARD = read(
  'Peppard PE, Ward NR, Morrell MJ. 2009. The impact of obesity on oxygen desaturation during sleep-disordered breathing. Am J Respir Crit Care Med 180(8):788–793',
  'Abstract, as Europe PMC gives it: over 37,473 breathing events of 750 adults, each 10 kg/m² of body mass index predicted a fall of oxygen greater by 1.0 % (SE 0.2 %). Against a usual fall of about four points, that is a quarter more',
  'https://europepmc.org/article/MED/19644043'
);
const RULE = read(
  'American Academy of Sleep Medicine. 2012. Summary of updates in version 2.0 of the AASM Manual for the Scoring of Sleep and Associated Events',
  'VIII, Part 1, C and D: an apnea is a drop of the airflow signal by 90 % or more that lasts 10 s or more; a hypopnea a drop of the nasal pressure signal by 30 % or more for 10 s or more, with a fall of oxygen of 3 % or more or an arousal',
  'https://aasm.org/wp-content/uploads/2017/11/Summary-of-Updates-in-v2.0-FINAL.pdf'
);
const NOT_READ = unread(
  'No source was opened for it. Reviews of sleep apnea describe hypopneas as more common than apneas, central and mixed apneas as a small share of the events of obstructive sleep apnea, events as more frequent in REM sleep, and central events as rare in it',
  'Not taken from a source that was read'
);
const AS_SEEN = unread(
  'No source was opened for it. Set so that the belts, the flow and the sound look as recordings of obstructive events are drawn in textbooks: effort that grows against a closed throat, chest and belly out of step, one deep breath when it opens',
  'Not taken from a source that was read'
);
const AS_SCORED = tuned('the index a scorer counts from a recording, in each class of severity (rows conditions.apnea.index_*)');
const AROUSED = tuned(
  'the share of counted events that end with an arousal, which the source puts at 70 to 80 % (row conditions.apnea.aroused_share)'
);
const AFTER = tuned(
  'the heart rate over the eight seconds after an event, as a share of the rate before it (rows conditions.apnea.heart_after_*)'
);
const TURNS = tuned(
  'the time from the breath that ends an apnea to the lowest oxygen a fingertip sensor reads, on a recording (row conditions.apnea.oxygen_delay)'
);
const AS_STAGED = tuned(
  'the stages of nights with obstructive sleep apnea: more N1, less N3 and REM, more wake (rows conditions.apnea.stages_*)'
);
const OXYGEN = unread(
  'No source was opened for it. Physiology texts give a fall of oxygen in an apnea that begins after some seconds, as the store in the lungs is used, and a quick return once air moves',
  'Not taken from a source that was read'
);
const HEART = unread(
  'Guilleminault C, Connolly S, Winkle R, Melvin K, Tilkian A. 1984. Cyclical variation of the heart rate in sleep apnoea syndrome. Lancet 1(8369):126–131',
  'Its abstract, as Europe PMC gives it, describes a heart that slows through an apnea and quickens abruptly as breathing resumes, and gives no numbers. The number here is not from it'
);

/** A breathing event: an apnea, in which no air moves, or a hypopnea, in which too little does. */
export const apnea = group({
  perHour: p(
    'apnea.per_hour',
    0,
    'per hour',
    'How often the throat closes or narrows, in an hour of breathing freely in light NREM sleep on a side. A healthy sleeper by this rule has none of it: a condition brings it.',
    AS_SCORED
  ),
  centralPerHour: p(
    'apnea.central_per_hour',
    0,
    'per hour',
    'How often the effort to breathe stops or wanes, in the same hour. Nothing, but for a condition.',
    AS_SCORED
  ),
  inRem: p('apnea.in_rem', 2, 'times', 'How many times more often the throat closes in REM sleep.', NOT_READ),
  centralInRem: p('apnea.central_in_rem', 0.3, 'times', 'How many times as often the effort stops in REM sleep: less often.', NOT_READ),
  inDeep: p(
    'apnea.in_deep',
    0.15,
    'times',
    'How many times as often either happens in the deepest NREM sleep: far less often.',
    RATNAVADIVEL
  ),
  onBack: p(
    'apnea.on_back',
    2.8,
    'times',
    'How many times more often either happens to a sleeper who lies on the back. Set so that the events counted in an hour on the back come to about twice those on a side, as the source found: an event that is under way keeps the next from beginning, so the counts differ by less than this.',
    CARTWRIGHT
  ),
  seconds: p('apnea.seconds', 22, 's', 'Median length of a breathing event in NREM sleep.', BORKER),
  secondsSpread: p(
    'apnea.seconds_spread',
    0.32,
    'log units',
    'Spread of the length of events from one to the next in a night. The source gives how far people’s means differ, which is less.',
    BORKER
  ),
  shortest: p('apnea.shortest', 10, 's', 'Shortest event: a scorer counts one from ten seconds.', RULE),
  countedFall: p(
    'apnea.counted_fall',
    3,
    '%',
    'How far the oxygen has to fall for a scorer to count a hypopnea that ends with no arousal.',
    RULE
  ),
  longest: p('apnea.longest', 75, 's', 'Longest event.', NOT_READ),
  remLonger: p('apnea.rem_longer', 1.25, 'times', 'How many times longer events are in REM sleep.', FINDLEY),
  hypopneas: p('apnea.hypopneas', 0.6, 'share', 'Share of events in which breathing is shallow and does not stop.', NOT_READ),
  mixed: p(
    'apnea.mixed',
    0.06,
    'share',
    'Share of the apneas of a closed throat that begin with no effort to breathe, and end with effort against the closure.',
    NOT_READ
  ),
  hypopneaFlow: range(
    'apnea.hypopnea_flow',
    0.25,
    0.62,
    'share',
    'How much of the usual flow of air is left in a hypopnea: a scorer counts one when three tenths or more are gone.',
    RULE
  ),
  gap: p('apnea.gap', 14, 's', 'Shortest stretch of breathing between one event and the next.', AS_SCORED),
  arouses: p(
    'apnea.arouses',
    0.56,
    'chance',
    'Chance that an event ends with an arousal. Of the events a scorer counts, more do: a hypopnea that ends with none is counted only if the oxygen falls far enough.',
    AROUSED
  ),
  awakens: p(
    'apnea.awakens',
    0.4,
    'times',
    'How many times as often as another arousal the one that ends an event turns into an awakening: less often.',
    AS_STAGED
  ),
  lightens: p(
    'apnea.lightens',
    0.5,
    'times',
    'How many times as much as another arousal it sets back the depth of NREM sleep: less.',
    AS_STAGED
  ),
  heldOpen: p(
    'apnea.held_open',
    0,
    '0–1',
    'How far air under pressure holds the throat open: not at all, or wholly, as a mask with continuous positive pressure does.',
    AS_SEEN
  ),

  effortGrows: p(
    'apnea.effort_grows',
    2.2,
    'times',
    'How many times larger than a usual breath the last effort against a closed throat is.',
    AS_SEEN
  ),
  centralEffort: p('apnea.central_effort', 0.03, 'share', 'How much of a usual breath’s effort is left in a central apnea.', AS_SEEN),
  mixedCentral: p('apnea.mixed_central', 0.4, 'share', 'Share of a mixed apnea that passes before the effort to breathe returns.', AS_SEEN),
  gasp: p(
    'apnea.gasp',
    2.3,
    'times',
    'How many times deeper than usual the first breath is after an event that ends with an arousal.',
    AS_SEEN
  ),
  gaspQuiet: p('apnea.gasp_quiet', 1.5, 'times', 'The same after an event that ends with none.', AS_SEEN),
  against: p(
    'apnea.against',
    0.85,
    'share',
    'How far the chest is drawn in as the belly goes out, in an effort against a closed throat: 1 is as far as it would have gone out.',
    AS_SEEN
  ),

  oxygenAfter: p('apnea.oxygen_after', 8, 's', 'How long air has to be short before the oxygen in the blood begins to fall.', OXYGEN),
  oxygenPerSecond: p(
    'apnea.oxygen_per_second',
    0.3,
    '% a second',
    'How fast the oxygen then falls while no air moves, in a sleeper of ordinary build. In a hypopnea it falls as much slower as there is air.',
    FLETCHER
  ),
  oxygenByBuild: p(
    'apnea.oxygen_by_build',
    0.25,
    'share per 10 kg/m²',
    'How much faster it falls for each ten points of body mass index above 25, and slower below: a heavier chest holds less air in reserve.',
    PEPPARD
  ),
  circulation: p(
    'apnea.circulation',
    18.5,
    's',
    'How long the blood takes from the lungs to a fingertip: the oxygen read there is lowest this long after breathing resumes.',
    KWON
  ),
  oxygenTurns: p(
    'apnea.oxygen_turns',
    1,
    's',
    'How long into the breath that ends an event its air reaches the lungs, and the oxygen in the blood that leaves them turns.',
    TURNS
  ),
  oxygenBack: p('apnea.oxygen_back', 5, 's', 'How long the oxygen then takes to come most of the way back.', OXYGEN),

  heartSlows: p('apnea.heart_slows', 6, 'beats a minute', 'How much the heart has slowed by the end of an event.', HEART),
  heartAfter: p(
    'apnea.heart_after',
    0.115,
    'share',
    'How much faster than before the heart beats at its fastest, when breathing resumes with no arousal. Over the seconds that follow, that is the 8.5 % the source measured.',
    AFTER
  ),
  heartAfterAroused: p(
    'apnea.heart_after_aroused',
    0.145,
    'share',
    'The same when the event ends with an arousal: over the seconds that follow, the 10.7 % the source measured.',
    AFTER
  ),
  heartAfterSeconds: p('apnea.heart_after_seconds', 4, 's', 'How long after breathing resumes the heart is at its fastest.', HEART),
  heartFades: p('apnea.heart_fades', 6, 's', 'How long the quickening then takes to fade.', HEART)
});

/** Snoring: the sound of a throat that is narrowed and not closed. */
export const snore = group({
  habit: p(
    'snore.habit',
    0,
    '0–1',
    'How loudly a sleeper snores in ordinary breaths, asleep on the back: not at all, to as loud as snoring gets.',
    AS_SEEN
  ),
  onSide: p('snore.on_side', 0.45, 'share', 'How much of that is left lying on a side.', AS_SEEN),
  inRem: p('snore.in_rem', 0.6, 'share', 'How much of it is left in REM sleep.', AS_SEEN),
  scatter: p('snore.scatter', 0.25, 'share', 'How much its loudness differs from one breath to the next.', AS_SEEN),
  inHypopnea: p(
    'snore.in_hypopnea',
    0.8,
    '0–1',
    'How loud the snoring of a hypopnea is: the throat is at its narrowest that still lets air through.',
    AS_SEEN
  ),
  atGasp: p('snore.at_gasp', 1, '0–1', 'How loud the snort is with which breathing resumes after an apnea.', AS_SEEN),
  hz: range('snore.hz', 45, 90, 'Hz', 'The pitch at which the throat flutters, from one breath to the next.', AS_SEEN),
  millivolts: p('snore.millivolts', 1.6, 'mV', 'What a microphone on the throat gives for snoring at its loudest.', AS_SEEN)
});
