// A band's other sensors: how the head lies and moves, as a sensor of motion reads it, and the
// light its optical sensors get back from the forehead. Each sensor's own noise, range and step
// are the device's, in its file; what is here is the body that the sensors read.

import { group, p, read, tuned, unread } from './registry.ts';

const NONE = unread('Round figures for a head on a pillow. No source was read for them.', 'Not from a source');
const PRAHL = read(
  'Prahl S. 1999. Tabulated molar extinction coefficient for hemoglobin in water, compiled from Gratzer WB and Kollias N. Oregon Medical Laser Center',
  'The table of molar extinction coefficients, in cm⁻¹ per mole a litre, at 660, 730 and 850 nm',
  'https://omlc.org/spectra/hemoglobin/summary.html'
);
const SCHOLKMANN = read(
  'Scholkmann F, Wolf M. 2013. General equation for the differential pathlength factor of the frontal human head depending on wavelength and age. J Biomed Opt 18(10):105004. As printed by Hebden JC. 2020. Exploring the feasibility of wavelength modulated near-infrared spectroscopy. J Biomed Opt 25:110501',
  'Hebden, equation 11: the equation fitted to the published factors of the adult forehead, with its six terms, for 690 to 832 nm',
  'https://europepmc.org/article/PMC/PMC7610139'
);
const OXIMETER = read(
  'Al-Halawani R, Qassem M, Kyriacou PA. 2025. Monte Carlo simulation of the effect of melanin concentration on light-tissue interactions in reflectance pulse oximetry. Sensors 25:559',
  'Table 2, its last row: the commercial calibration, oxygen in percent as 110 minus 25 times the ratio of ratios',
  'https://europepmc.org/article/PMC/PMC11769186'
);
const OBATA = read(
  'Obata Y, Ong QJ, Magruder JT, Grichkevitch H, Berkowitz DE, Nyhan D, Steppan J, Barodka V. 2017. Noninvasive assessment of the effect of position and exercise on pulse arrival to peripheral vascular beds in healthy volunteers. Front Physiol 8:47',
  'Table 2, lying on the back at rest: from the R wave to the first rise of the pulse at the ear lobe, 0.12 ± 0.02 s (at a finger, 0.20 s). Taken for the forehead, which is as near the heart',
  'https://europepmc.org/article/PMC/PMC5292563'
);
const KIM = read(
  'Kim KH, Lee CH, Huh S, Song BS, Ju HM, Jeong SH, Ahn YW, Ok SM. 2025. Proposing an optimal occlusal angle for minimizing masticatory and cervical muscle activity in the supine position. Medicina 61(7):1274',
  'Results 3.2: the occlusal plane at 89.78° to the floor lying on the back with no pillow, and at 108.61° on a pillow 5 cm high. The plane is fixed to the skull, so the head is bowed 19° more on the pillow',
  'https://europepmc.org/article/PMC/PMC12300043'
);
const IMU = read(
  'STMicroelectronics. 2024. LSM6DSO datasheet, DS12140, revision 3',
  'Table 2, typical values: an accelerometer’s offset of ±20 mg and a gyroscope’s of ±1 degree a second, for a small motion sensor of the kind such bands carry',
  'https://www.st.com/resource/en/datasheet/lsm6dso.pdf'
);
const PULSE = unread('Round figures for a pulse wave at the forehead. No source was read for them.', 'Not from a source');
const HAEMODYNAMICS = unread(
  'Round figures for the slow changes of the blood in the forehead and the brain in sleep. No source was read for them.',
  'Not from a source'
);
const BAND = unread('The band’s lights and detectors are not described by the maker. Round figures stand in.', 'Not from a source');
const SHAKE = tuned('a turn in bed to show on the gyroscope and the accelerometer as a burst of seconds, as on a band’s own recording');
const FIELD = unread(
  'The Earth’s magnetic field at mid-latitudes, in round figures: about 50 microtesla, dipping some 60 degrees into the ground',
  'Not from a source'
);

export const motion = group({
  pillowBowDeg: p('motion.pillow_bow', 19, 'degrees', 'On the back, how far a pillow tips the forehead toward the feet.', KIM),
  frontFaceDownDeg: p(
    'motion.front_face_down',
    25,
    'degrees',
    'On the front, how far the face, turned to one side, is still turned down into the pillow.',
    NONE
  ),
  uprightBowDeg: p('motion.upright_bow', 10, 'degrees', 'Sitting up, how far the head is bowed.', NONE),
  settleDeg: p('motion.settle', 5, 'degrees', 'The spread of how the head lies, from one time the sleeper settles to the next.', NONE),
  breathRockDeg: p('motion.breath_rock', 0.3, 'degrees', 'How far a usual breath rocks the head on the pillow.', NONE),
  beatG: p('motion.beat', 0.004, 'g', 'The jolt of each heartbeat at the head, along the body, at its largest.', NONE),
  beatNodDps: p('motion.beat_nod', 0.4, 'degrees/s', 'The nod of each heartbeat at the head, at its fastest.', NONE),
  /** The jolt of a heartbeat: when each of its waves comes after the R wave, how wide it is, and how tall, as a share of the largest. */
  beatWaves: [
    [0.12, 0.02, -0.4],
    [0.2, 0.025, 1],
    [0.28, 0.03, -0.6],
    [0.36, 0.035, 0.25]
  ] as readonly (readonly [number, number, number])[],
  moveShakeG: p('motion.move_shake', 0.12, 'g', 'While the body moves: the spread of the jolts the head takes.', SHAKE),
  moveSpinDps: p('motion.move_spin', 20, 'degrees/s', 'While the body moves: the spread of the head’s wobble, on top of its turn.', SHAKE),
  shakeSeconds: p('motion.shake_seconds', 0.12, 's', 'How quickly the jolts of a moving body change.', SHAKE),
  accelerometerOffsetG: p(
    'motion.accelerometer_offset',
    0.02,
    'g',
    'The spread of an accelerometer’s offset on each axis, from band to band.',
    IMU
  ),
  gyroscopeOffsetDps: p(
    'motion.gyroscope_offset',
    1,
    'degrees/s',
    'The spread of a gyroscope’s offset on each axis, from band to band.',
    IMU
  ),
  magnetometerOffsetMicrotesla: p(
    'motion.magnetometer_offset',
    5,
    'µT',
    'The spread of a magnetometer’s offset on each axis, from band to band.',
    NONE
  ),
  fieldMicrotesla: p('motion.field', 50, 'µT', 'The strength of the Earth’s magnetic field.', FIELD),
  fieldDipDeg: p('motion.field_dip', 60, 'degrees', 'How far the field dips into the ground.', FIELD)
});

export const optics = group({
  extinction660: [
    p('optics.extinction_660_oxy', 319.6, '/cm/M', 'How much red light at 660 nm haemoglobin with oxygen takes up.', PRAHL),
    p('optics.extinction_660_deoxy', 3226.56, '/cm/M', 'And haemoglobin without.', PRAHL)
  ],
  extinction730: [
    p('optics.extinction_730_oxy', 390, '/cm/M', 'How much light at 730 nm haemoglobin with oxygen takes up.', PRAHL),
    p('optics.extinction_730_deoxy', 1102.2, '/cm/M', 'And haemoglobin without.', PRAHL)
  ],
  extinction850: [
    p('optics.extinction_850_oxy', 1058, '/cm/M', 'How much light at 850 nm haemoglobin with oxygen takes up.', PRAHL),
    p('optics.extinction_850_deoxy', 691.32, '/cm/M', 'And haemoglobin without.', PRAHL)
  ],
  pathFactorTerms: [
    p('optics.path_factor_a', 223.3, '', 'The differential pathlength factor of the forehead: its constant term.', SCHOLKMANN),
    p('optics.path_factor_b', 0.05624, '', 'The term in age: its size.', SCHOLKMANN),
    p('optics.path_factor_c', 0.8493, '', 'The term in age: its power.', SCHOLKMANN),
    p('optics.path_factor_d', -5.723e-7, '/nm³', 'The term in the cube of the wavelength.', SCHOLKMANN),
    p('optics.path_factor_e', 0.001245, '/nm²', 'The term in its square.', SCHOLKMANN),
    p('optics.path_factor_f', -0.9025, '/nm', 'The term in the wavelength.', SCHOLKMANN)
  ],
  oximeterIntercept: p(
    'optics.oximeter_intercept',
    110,
    '%',
    'A pulse oximeter’s calibration: the oxygen at a ratio of ratios of nothing.',
    OXIMETER
  ),
  oximeterSlope: p('optics.oximeter_slope', 25, '%', 'And how much less for each 1 of the ratio.', OXIMETER),
  /**
   * The pulse wave from its first rise at the forehead: when each of its waves is at its height,
   * how quickly it rises and falls, and how tall it is. A quick rise and a slower fall, then a
   * smaller wave reflected back from the body, over a shallow notch. Stretched with a slower heart.
   * The first wave's rise, drawn on, meets the light's level two of its widths before its height:
   * where a reader of the pulse puts its foot.
   */
  pulseWaves: [
    [0.09, 0.045, 0.13, 1],
    [0.27, 0.08, 0.1, 0.3]
  ] as readonly (readonly [number, number, number, number])[],
  arrivalSeconds: p('optics.arrival', 0.12, 's', 'How long from the heart’s R wave until the pulse begins to rise at the forehead.', OBATA),
  nearPulse: p(
    'optics.near_pulse',
    0.008,
    'share',
    'The size of the infrared pulse, over its light’s level, at a detector near the lights.',
    PULSE
  ),
  farPulse: p('optics.far_pulse', 0.005, 'share', 'And at a detector farther off.', PULSE),
  breathPulse: p('optics.breath_pulse', 0.1, 'share', 'How much a usual breath swells and shrinks the pulse.', PULSE),
  breathLight: p('optics.breath_light', 0.002, 'share', 'How much a usual breath sways the light’s level.', PULSE),
  deepPerfusion: p(
    'optics.deep_perfusion',
    0.15,
    'share',
    'How much larger the pulse is in the deepest sleep, as the skin’s vessels widen.',
    PULSE
  ),
  arousalNarrowing: p(
    'optics.arousal_narrowing',
    0.3,
    'share',
    'How much smaller the pulse is at most after an arousal, as the vessels narrow.',
    PULSE
  ),
  arousalSeconds: [
    p('optics.arousal_rise', 3, 's', 'How quickly the blood answers an arousal.', HAEMODYNAMICS),
    p('optics.arousal_fall', 12, 's', 'And how slowly it settles again.', HAEMODYNAMICS)
  ],
  foreheadLeadSeconds: p(
    'optics.forehead_lead',
    10,
    's',
    'How much sooner the forehead hears of a change in the blood’s oxygen than a fingertip.',
    PULSE
  ),
  mayerHz: p('optics.mayer_hz', 0.1, 'Hz', 'The slow waves of blood pressure and flow (Mayer waves).', HAEMODYNAMICS),
  mayerMicromolar: p('optics.mayer_size', 0.3, 'µM', 'Their size in oxygenated haemoglobin, awake.', HAEMODYNAMICS),
  mayerSleepDrop: p('optics.mayer_sleep_drop', 0.5, 'share', 'How much smaller they are in the deepest sleep.', HAEMODYNAMICS),
  tissueTotalMicromolar: p('optics.tissue_total', 60, 'µM', 'Haemoglobin in the tissue the light goes through.', HAEMODYNAMICS),
  tissueArterialShare: p(
    'optics.tissue_arterial',
    0.7,
    'share',
    'How much of a fall in the blood’s oxygen the tissue’s haemoglobin shows.',
    HAEMODYNAMICS
  ),
  breathMicromolar: p('optics.breath_size', 0.15, 'µM', 'How much a usual breath sways the oxygenated haemoglobin.', HAEMODYNAMICS),
  arousalScalp: [
    p('optics.arousal_scalp_oxy', 0.6, 'µM', 'After an arousal, at most: the rise in the scalp’s oxygenated haemoglobin.', HAEMODYNAMICS),
    p('optics.arousal_scalp_deoxy', -0.15, 'µM', 'And in its deoxygenated haemoglobin.', HAEMODYNAMICS)
  ],
  arousalBrain: [
    p('optics.arousal_brain_oxy', 0.8, 'µM', 'And in the brain’s, on top of the scalp’s: oxygenated.', HAEMODYNAMICS),
    p('optics.arousal_brain_deoxy', -0.3, 'µM', 'Deoxygenated.', HAEMODYNAMICS)
  ],
  deepBrain: [
    p('optics.deep_brain_oxy', -1, 'µM', 'In the deepest sleep, against wake: the brain’s oxygenated haemoglobin.', HAEMODYNAMICS),
    p('optics.deep_brain_deoxy', 0.3, 'µM', 'And its deoxygenated haemoglobin.', HAEMODYNAMICS)
  ],
  nearGapCm: p('optics.near_gap', 1, 'cm', 'The gap between a light and a detector near it.', BAND),
  farGapCm: p('optics.far_gap', 3, 'cm', 'And a detector farther off.', BAND),
  nearBrainShare: p(
    'optics.near_brain',
    0.1,
    'share',
    'How much of what a near detector reads comes from the brain, and not the scalp.',
    BAND
  ),
  farBrainShare: p('optics.far_brain', 0.5, 'share', 'And a far one.', BAND),
  nearLevels: [
    p('optics.near_level_660', 5, 'units', 'The level of red light a near detector gets back, in the band’s units.', BAND),
    p('optics.near_level_730', 9, 'units', 'Of 730 nm light.', BAND),
    p('optics.near_level_850', 12, 'units', 'Of 850 nm light.', BAND)
  ],
  farLevels: [
    p('optics.far_level_660', 0.6, 'units', 'The level of red light a far detector gets back.', BAND),
    p('optics.far_level_730', 1.4, 'units', 'Of 730 nm light.', BAND),
    p('optics.far_level_850', 2.2, 'units', 'Of 850 nm light.', BAND)
  ],
  gainSpread: p(
    'optics.gain_spread',
    0.3,
    'share',
    'How much more or less light a detector gets back, from one wearer and night to the next.',
    BAND
  ),
  moveShift: p(
    'optics.move_shift',
    0.08,
    'share',
    'After a move, the spread of how much more or less light a detector gets back as the band settles again.',
    BAND
  ),
  moveShake: p('optics.move_shake', 0.05, 'share', 'While the body moves, how much the light shakes.', BAND),
  darkLevel: p('optics.dark', 0.05, 'units', 'What a detector reads with no light at all.', BAND),
  roomLeakPerLux: p('optics.room_leak', 0.002, 'units/lux', 'How much of the room’s light gets under the band, for each lux.', BAND)
});
