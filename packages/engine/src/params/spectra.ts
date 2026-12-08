// The background of the cortex: the spectrum of its ongoing activity in each state.
//
// Powers are given as a lab would measure them at the scalp over the patch of cortex concerned,
// in microvolts squared per hertz. They are set so that the spectrum of a simulated night, stage
// by stage, lies with the spectra measured on real nights (tools/validate/reference): that
// comparison, not any one paper, is their source.

import { byRegion, p, tuned } from './registry.ts';

const REAL = tuned('the spectrum of each stage at the lab derivations, against real nights (rows night.spectra.*)');
const STILL = tuned(
  'how far the values of half a minute of trace depart from steady noise, against real nights (the compass: docs/validation/compass)'
);
const SPACE = tuned(
  'where on the head each rhythm is largest, and how alike channels are by their distance (rows night.spectra.* and night.likeness.channels_alike)'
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
  kneeHz: p('background.knee', 0.7, 'Hz', 'Below this frequency the background of NREM sleep is flat instead of rising further.', REAL),
  kneeAwakeHz: p(
    'background.knee_awake',
    0.4,
    'Hz',
    'The same in wake and in REM, where the slowest activity keeps rising for longer.',
    REAL
  ),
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
      at1Hz: p('background.alpha.at_1hz', 5.2, 'µV²/Hz', 'Background power at 1 Hz in relaxed wake.', REAL),
      slope: p('background.alpha.slope', 1.2, 'exponent', 'How fast the background falls with frequency in relaxed wake.', REAL),
      cornerHz: 45,
      extraSlope: p('background.alpha.extra_slope', 0.3, 'exponent', 'How much faster it falls above 45 Hz in relaxed wake.', REAL)
    },
    rhythm: p(
      'background.alpha.rhythm',
      7,
      'µV²',
      'Power of the alpha rhythm at the back of the head, in a person of usual alpha strength.',
      REAL
    ),
    rhythmWidth: p('background.alpha.rhythm_width', 1.0, 'Hz', 'Width of the alpha peak.', REAL),
    beta: p('background.alpha.beta', 5, 'µV²', 'Power of the broad beta bump (about 17 Hz) in relaxed wake.', REAL)
  },

  /** Wake without alpha (eyes open, or drowsing), and the lightest sleep: low voltage, mixed frequency. */
  drowsy: {
    aperiodic: {
      at1Hz: p('background.drowsy.at_1hz', 5.2, 'µV²/Hz', 'Background power at 1 Hz in drowsy wake.', REAL),
      slope: p('background.drowsy.slope', 1.2, 'exponent', 'How fast the background falls with frequency in drowsy wake.', REAL),
      cornerHz: 45,
      extraSlope: p('background.drowsy.extra_slope', 0.3, 'exponent', 'How much faster it falls above 45 Hz in drowsy wake.', REAL)
    },
    theta: p('background.drowsy.theta', 1.1, 'µV²', 'Power of the theta rhythm (4 to 7 Hz) in drowsy wake.', REAL),
    beta: p('background.drowsy.beta', 4, 'µV²', 'Power of the beta bump in drowsy wake.', REAL)
  },

  /** NREM sleep: the numbers at the lightest and at the deepest, between which depth moves it. */
  nrem: {
    /** Depth of NREM sleep, and the background power at 1 Hz at that depth, slow waves apart. Between them it is read on a logarithmic scale. */
    at1HzByDepth: [
      [0.05, p('background.nrem.at_1hz_onset', 3.5, 'µV²/Hz', 'Background power at 1 Hz as NREM sleep begins (depth 0.05).', REAL)],
      [0.25, p('background.nrem.at_1hz_light', 8.5, 'µV²/Hz', 'The same in light NREM sleep (depth 0.25).', REAL)],
      [0.4, p('background.nrem.at_1hz_settled', 68, 'µV²/Hz', 'The same in settled N2 (depth 0.4).', REAL)],
      [0.58, p('background.nrem.at_1hz_turning', 68, 'µV²/Hz', 'The same as light sleep turns to deep (depth 0.58).', REAL)],
      [0.9, p('background.nrem.at_1hz_deep', 290, 'µV²/Hz', 'The same in deep sleep (depth 0.9).', REAL)]
    ] as const,
    /** Depth of NREM sleep, and how fast the background falls with frequency at that depth. */
    slopeByDepth: [
      [
        0.15,
        p(
          'background.nrem.slope_onset',
          1.2,
          'exponent',
          'How fast the background falls with frequency in the lightest NREM sleep (depth 0.15 and less): as in drowsy wake.',
          REAL
        )
      ],
      [0.27, p('background.nrem.slope_light', 1.45, 'exponent', 'The same just before sleep settles (depth 0.27).', REAL)],
      [0.34, p('background.nrem.slope_settled', 2.1, 'exponent', 'The same in settled N2 (depth 0.34).', REAL)],
      [0.58, p('background.nrem.slope_turning', 2.2, 'exponent', 'The same as light sleep turns to deep (depth 0.58).', REAL)],
      [0.75, p('background.nrem.slope_slow', 2.7, 'exponent', 'The same in N3 (depth 0.75).', REAL)],
      [1, p('background.nrem.slope_deep', 2.95, 'exponent', 'The same in the deepest NREM sleep.', REAL)]
    ] as const,
    cornerHz: 20,
    extraSlope: p('background.nrem.extra_slope', 0.8, 'exponent', 'How much faster it falls above 20 Hz in NREM sleep.', REAL),
    theta: p('background.nrem.theta', 0.7, 'µV²', 'Power of the theta rhythm in the lightest NREM sleep. It fades as sleep deepens.', REAL),
    shoulder: p(
      'background.nrem.shoulder',
      3.8,
      'µV²',
      'Power of the broad activity between theta and alpha in NREM sleep. It fades a little as sleep deepens.',
      REAL
    ),
    shoulderHz: p('background.nrem.shoulder_hz', 8, 'Hz', 'Where that broad activity is centred.', REAL),
    shoulderWidth: p('background.nrem.shoulder_width', 2.6, 'Hz', 'How broad it is.', REAL),
    shoulderFade: p('background.nrem.shoulder_fade', 0.4, 'share', 'How much of it has gone by the deepest sleep.', REAL),
    sigma: p(
      'background.nrem.sigma',
      1.2,
      'µV²',
      'Power of the ongoing spindle-band activity in N2, apart from the spindles themselves.',
      REAL
    )
  },

  /** REM sleep. */
  rem: {
    aperiodic: {
      at1Hz: p('background.rem.at_1hz', 9, 'µV²/Hz', 'Background power at 1 Hz in REM.', REAL),
      slope: p('background.rem.slope', 1.35, 'exponent', 'How fast the background falls with frequency in REM.', REAL),
      cornerHz: 18,
      extraSlope: p(
        'background.rem.extra_slope',
        1.8,
        'exponent',
        'How much faster it falls above 18 Hz in REM, where it is steepest.',
        REAL
      )
    },
    theta: p('background.rem.theta', 1.0, 'µV²', 'Power of the theta rhythm in REM.', REAL),
    alpha: p('background.rem.alpha', 0.8, 'µV²', 'Power of the slow alpha of REM, a hertz or so below the waking rhythm.', REAL),
    beta: p('background.rem.beta', 0.35, 'µV²', 'Power of the faster activity of REM, a broad bump about 14 Hz.', REAL)
  },

  /** The level of the background is never still: it swells and ebbs over seconds. */
  swell: {
    spread: p(
      'background.swell.spread',
      0.24,
      'log units',
      'How far the size of the background wanders from moment to moment: the spread of the natural logarithm of its size.',
      STILL
    ),
    shared: p(
      'background.swell.shared',
      0.6,
      'share',
      "Share of that wandering which the whole head has in common, the rest being each patch's own.",
      STILL
    ),
    steadyDeep: p(
      'background.swell.steady_deep',
      0.55,
      'share',
      'How much of the wandering has gone in deep sleep, which is steadier.',
      STILL
    ),
    fastSeconds: p('background.swell.fast_seconds', 3, 's', 'How long the quicker part of the wandering takes to change.', STILL),
    slowSeconds: p('background.swell.slow_seconds', 11, 's', 'How long the slower part takes.', STILL)
  },

  sidesAlike: p(
    'background.sides_alike',
    0.7,
    'times',
    'How much nearer two patches count as being across the midline than along it: the two sides of the head are more alike than its front and its back.',
    SPACE
  ),

  reach: p(
    'background.reach',
    1.35,
    'head radii',
    'How far across the head the background stays alike: the distance, on a head of radius one, at which two patches are alike to 1 / e. It is the same at every frequency.',
    SPACE
  )
};

/**
 * How large each part of the background is over each region of the cortex, as a share of where it
 * is largest. Regions in order: frontal, central, parietal, occipital, temporal.
 */
export const topography = {
  slow: byRegion(
    'topography.slow',
    [0.72, 0.78, 0.68, 0.7, 0.55],
    'share',
    'How large the slow part of the background (below about 4 Hz) is.',
    SPACE
  ),
  fast: byRegion('topography.fast', [0.65, 1, 0.85, 0.65, 0.75], 'share', 'How large the fast part of the background is.', SPACE),
  alpha: byRegion(
    'topography.alpha',
    [0.62, 0.72, 0.95, 1, 0.85],
    'share',
    'How large the alpha rhythm is: a rhythm of the back of the head, made less at the front. A trace from the front of the head shows more of it than is made there, through the bone and through the mastoid it is measured against.',
    SPACE
  ),
  theta: byRegion('topography.theta', [0.7, 1, 0.6, 0.4, 0.5], 'share', 'How large the theta rhythm is.', SPACE),
  sigma: byRegion('topography.sigma', [0.6, 1, 0.85, 0.35, 0.4], 'share', 'How large the ongoing spindle-band activity is.', SPACE),
  beta: byRegion('topography.beta', [0.65, 1, 0.7, 0.35, 0.6], 'share', 'How large the beta bump is.', SPACE)
};
