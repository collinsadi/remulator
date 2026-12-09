// The room a sleeper lies in: steady noise, a light left on, heat.
//
// A quiet, dark, cool room changes nothing. Past a level each of the three changes parameters of the
// engine, as a condition does (see ../model/causes.ts), and nothing else.

import { p, read } from './registry.ts';

const NOISE = read(
  'Basner M, McGuire S. 2018. WHO Environmental Noise Guidelines for the European Region: a systematic review on environmental noise and effects on sleep. Int J Environ Res Public Health 15(3):519',
  'Abstract: each 10 dB more of noise in the bedroom raises the odds of an awakening by about a third (odds ratios 1.35 and 1.36). The review is of noises that come and go; a steady noise is taken here to do the like, by this project’s own numbers',
  'https://www.mdpi.com/1660-4601/15/3/519/htm'
);
const LIGHT = read(
  'Cho JR, Joo EY, Koo DL, Hong SB. 2013. Let there be no light: the effect of bedside light on sleep quality and background electroencephalographic rhythms. Sleep Med 14(12):1422–1425',
  'Abstract, as Europe PMC gives it: ten people slept with a light on by the bed: more stage 1 sleep, less slow-wave sleep, more arousals, and less power of slow waves and of spindles. How much of each is not in the abstract',
  'https://europepmc.org/article/MED/24210607'
);
const DIM = read(
  'Cho CH, Lee HJ, Yoon HK, et al. 2016. Exposure to dim artificial light at night increases REM sleep and awakenings in humans. Chronobiol Int 33(1):117–123',
  'Abstract, as Europe PMC gives it: 5 lux or 10 lux through the night brought more wake after sleep onset and more N1, and the two levels did not differ: most of what light does, a dim light already does',
  'https://europepmc.org/article/MED/26654880'
);
const HEAT = read(
  'Okamoto-Mizuno K, Mizuno K. 2012. Effects of thermal environment on sleep and circadian rhythm. J Physiol Anthropol 31:14',
  'Abstract, as Europe PMC gives it: for a sleeper with bedding and clothing, heat increases wakefulness and decreases slow wave sleep and REM sleep, and cold does not change the stages. At what temperature, and by how much, is not in the abstract',
  'https://europepmc.org/article/MED/22738673'
);

export const room = {
  quiet: p('room.quiet', 35, 'dB', 'The loudest steady noise that leaves sleep as it is.', NOISE),
  noiseArousals: p(
    'room.noise_arousals',
    1.2,
    'times',
    'For each 10 dB of steady noise over that: how many times more arousals there are.',
    NOISE
  ),
  noiseAwakens: p('room.noise_awakens', 1.15, 'times', 'And how many times likelier an arousal is to become an awakening.', NOISE),

  dark: p('room.dark', 1, 'lux', 'The brightest room that leaves sleep as it is.', DIM),
  dim: p('room.dim', 5, 'lux', 'A dim light: a night light, or a street lamp through the curtains.', DIM),
  dimShare: p('room.dim_share', 0.6, 'share', 'How much of what a light left on does, a dim light already does.', DIM),
  lit: p('room.lit', 40, 'lux', 'A light left on by the bed. A brighter one does no more.', LIGHT),
  lightArousals: p('room.light_arousals', 1.3, 'times', 'With a light left on: how many times more arousals there are.', LIGHT),
  lightAwakens: p('room.light_awakens', 1.25, 'times', 'How many times likelier an arousal is to become an awakening.', LIGHT),
  lightDepth: p('room.light_depth', 0.85, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', LIGHT),
  lightSpindles: p('room.light_spindles', 0.92, 'times', 'How many spindles there are, against a dark room.', LIGHT),

  warmest: p(
    'room.warmest',
    24,
    '°C',
    'The warmest room that leaves sleep as it is, for a sleeper under bedding. A cold room does too.',
    HEAT
  ),
  hot: p('room.hot', 32, '°C', 'A hot night: the heat at which the changes below are in full.', HEAT),
  heatAwakens: p('room.heat_awakens', 1.6, 'times', 'On a hot night: how many times likelier an arousal is to become an awakening.', HEAT),
  heatArousals: p('room.heat_arousals', 1.25, 'times', 'How many times more arousals there are.', HEAT),
  heatDepth: p('room.heat_depth', 0.8, 'times', 'What is left of the deepening of NREM sleep by sleep pressure.', HEAT),
  heatRem: p('room.heat_rem', 0.8, 'times', 'What is left of the length of REM periods.', HEAT)
};
