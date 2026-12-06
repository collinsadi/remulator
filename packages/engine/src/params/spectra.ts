// The background of the cortex: the spectrum of its ongoing activity in each state.
//
// Powers are given as a lab would measure them at the scalp over the patch of cortex concerned,
// in microvolts squared per hertz. They are set so that the spectrum of a simulated night, stage
// by stage, lies with the spectra measured on real nights (tools/validate/reference): that
// comparison, not any one paper, is their source.

import { byRegion, p, tuned } from './registry.ts';

const REAL = tuned('the spectrum of each stage at the lab derivations, against real nights (rows night.spectra.*)');
const SPACE = tuned(
  'where on the head each rhythm is largest, and how alike neighbouring channels are (rows night.spectra.topography_*, night.spectra.coherence_*)'
);

/**
 * The part of a spectrum with no rhythm in it: flat below a knee, then falling as a power of the
 * frequency, and steeper again above a second corner.
 */
export interface Aperiodic {
  /** Power at 1 Hz. */
  at1Hz: number;
  /** How fast power falls with frequency: power goes as frequency to the minus this. */
  slope: number;
  /** Above this frequency power falls faster still. */
  cornerHz: number;
  /** By how much faster. */
  extraSlope: number;
}

/** A rhythm: a bump in the spectrum. */
export interface Peak {
  hz: number;
  /** Width of the bump (its standard deviation), in hertz. */
  widthHz: number;
  /** The power the rhythm carries, in microvolts squared. */
  power: number;
}

export const background = {
  kneeHz: p('background.knee', 0.7, 'Hz', 'Below this frequency the background is flat instead of rising further.', REAL),
  topHz: p(
    'background.top',
    58,
    'Hz',
    'The cortex contributes nothing above this frequency; what a recording shows there is muscle and the amplifier.',
    REAL
  ),

  /** Relaxed wake with the eyes closed, when the alpha rhythm is in. */
  alpha: {
    aperiodic: {
      at1Hz: p('background.alpha.at_1hz', 7, 'µV²/Hz', 'Background power at 1 Hz in relaxed wake.', REAL),
      slope: p('background.alpha.slope', 1.5, 'exponent', 'How fast the background falls with frequency in relaxed wake.', REAL),
      cornerHz: 28,
      extraSlope: p('background.alpha.extra_slope', 0.6, 'exponent', 'How much faster it falls above 28 Hz in relaxed wake.', REAL)
    },
    rhythm: p(
      'background.alpha.rhythm',
      150,
      'µV²',
      'Power of the alpha rhythm at the back of the head, in a person of usual alpha strength.',
      REAL
    ),
    rhythmWidth: p('background.alpha.rhythm_width', 0.75, 'Hz', 'Width of the alpha peak.', REAL),
    beta: p('background.alpha.beta', 5, 'µV²', 'Power of the beta bump (about 20 Hz) in relaxed wake.', REAL)
  },

  /** Wake without alpha (eyes open, or drowsing), and the lightest sleep: low voltage, mixed frequency. */
  drowsy: {
    aperiodic: {
      at1Hz: p('background.drowsy.at_1hz', 10, 'µV²/Hz', 'Background power at 1 Hz in drowsy wake.', REAL),
      slope: p('background.drowsy.slope', 1.8, 'exponent', 'How fast the background falls with frequency in drowsy wake.', REAL),
      cornerHz: 28,
      extraSlope: p('background.drowsy.extra_slope', 0.8, 'exponent', 'How much faster it falls above 28 Hz in drowsy wake.', REAL)
    },
    theta: p('background.drowsy.theta', 16, 'µV²', 'Power of the theta rhythm (4 to 7 Hz) in drowsy wake.', REAL),
    beta: p('background.drowsy.beta', 4, 'µV²', 'Power of the beta bump in drowsy wake.', REAL)
  },

  /** NREM sleep: the numbers at the lightest and at the deepest, between which depth moves it. */
  nrem: {
    at1HzLight: p(
      'background.nrem.at_1hz_light',
      14,
      'µV²/Hz',
      'Background power at 1 Hz in the lightest NREM sleep, slow waves apart.',
      REAL
    ),
    at1HzGrowth: p(
      'background.nrem.at_1hz_growth',
      3.6,
      'log units',
      'How much that power grows from the lightest NREM sleep to the deepest, as an exponent.',
      REAL
    ),
    slopeLight: p(
      'background.nrem.slope_light',
      2.0,
      'exponent',
      'How fast the background falls with frequency in the lightest NREM sleep.',
      REAL
    ),
    slopeDeep: p('background.nrem.slope_deep', 2.7, 'exponent', 'The same in the deepest NREM sleep.', REAL),
    cornerHz: 25,
    extraSlope: p('background.nrem.extra_slope', 1.4, 'exponent', 'How much faster it falls above 25 Hz in NREM sleep.', REAL),
    theta: p('background.nrem.theta', 14, 'µV²', 'Power of the theta rhythm in the lightest NREM sleep. It fades as sleep deepens.', REAL),
    sigma: p(
      'background.nrem.sigma',
      4,
      'µV²',
      'Power of the ongoing spindle-band activity in N2, apart from the spindles themselves.',
      REAL
    )
  },

  /** REM sleep. */
  rem: {
    aperiodic: {
      at1Hz: p('background.rem.at_1hz', 12, 'µV²/Hz', 'Background power at 1 Hz in REM.', REAL),
      slope: p('background.rem.slope', 1.9, 'exponent', 'How fast the background falls with frequency in REM.', REAL),
      cornerHz: 25,
      extraSlope: p(
        'background.rem.extra_slope',
        2.2,
        'exponent',
        'How much faster it falls above 25 Hz in REM, where it is steepest.',
        REAL
      )
    },
    theta: p('background.rem.theta', 18, 'µV²', 'Power of the theta rhythm in REM.', REAL),
    alpha: p('background.rem.alpha', 5, 'µV²', 'Power of the slow alpha of REM, a hertz or so below the waking rhythm.', REAL),
    beta: p('background.rem.beta', 4, 'µV²', 'Power of the beta bump in REM.', REAL)
  },

  /** How much of each rhythm is shared across the head, the rest being each patch's own. */
  shared: {
    alpha: p(
      'background.shared.alpha',
      0.75,
      'share',
      'Share of the alpha rhythm that the patches of one side of the head have in common.',
      SPACE
    ),
    theta: p('background.shared.theta', 0.5, 'share', 'Share of the theta rhythm that all patches have in common.', SPACE),
    sigma: p('background.shared.sigma', 0.4, 'share', 'Share of the spindle-band activity that all patches have in common.', SPACE),
    beta: p('background.shared.beta', 0.15, 'share', 'Share of the beta bump that all patches have in common.', SPACE)
  },

  /** How far across the head the background stays alike, in radians of arc, from slow activity to fast. */
  reach: [
    [2, p('background.reach.below_2hz', 1.4, 'radians', 'Distance over which the background stays alike below 2 Hz.', SPACE)],
    [4, p('background.reach.below_4hz', 1.1, 'radians', 'The same from 2 to 4 Hz.', SPACE)],
    [8, p('background.reach.below_8hz', 0.8, 'radians', 'The same from 4 to 8 Hz.', SPACE)],
    [13, p('background.reach.below_13hz', 0.6, 'radians', 'The same from 8 to 13 Hz.', SPACE)],
    [20, p('background.reach.below_20hz', 0.45, 'radians', 'The same from 13 to 20 Hz.', SPACE)],
    [Infinity, p('background.reach.above_20hz', 0.35, 'radians', 'The same above 20 Hz.', SPACE)]
  ] as const
};

/**
 * How large each part of the background is over each region of the cortex, as a share of where it
 * is largest. Regions in order: frontal, central, parietal, occipital, temporal.
 */
export const topography = {
  slow: byRegion(
    'topography.slow',
    [1, 0.85, 0.7, 0.55, 0.6],
    'share',
    'How large the slow part of the background (below about 4 Hz) is.',
    SPACE
  ),
  fast: byRegion('topography.fast', [1, 1, 0.95, 0.9, 0.9], 'share', 'How large the fast part of the background is.', SPACE),
  alpha: byRegion('topography.alpha', [0.2, 0.35, 0.8, 1, 0.45], 'share', 'How large the alpha rhythm is.', SPACE),
  theta: byRegion('topography.theta', [0.9, 1, 0.6, 0.4, 0.5], 'share', 'How large the theta rhythm is.', SPACE),
  sigma: byRegion('topography.sigma', [0.6, 1, 0.85, 0.35, 0.4], 'share', 'How large the ongoing spindle-band activity is.', SPACE),
  beta: byRegion('topography.beta', [1, 1, 0.7, 0.5, 0.7], 'share', 'How large the beta bump is.', SPACE)
};
