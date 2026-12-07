// The head: its shells, where the sites and the eyes are, and how strong the sources in it are.

import { p, read, tuned, unread } from './registry.ts';

const MNE = read(
  'MNE-Python 1.13.2, the source of make_sphere_model in bem.py',
  'The default relative radii and conductivities of the four shells',
  'https://github.com/mne-tools/mne-python/blob/v1.13.2/mne/bem.py'
);
const SPHERE = unread(
  'The usual spherical idealisation of the 10-20 system (Jasper 1958) and its 10-10 extension (Oostenveld and Praamstra 2001)',
  'Fpz, T7, Oz and T8 on the equator of the sphere, so that a tenth of the midline arc is 22.5 degrees'
);
const MASTOID = read(
  'The colin27_1005 table of electrode positions shipped with MNE-Python 1.13.2',
  'Its M1 lies 20 mm below its left preauricular point and 22 mm under its TP9',
  'https://github.com/mne-tools/mne-python/tree/v1.13.2/mne/channels/data/montages'
);
const ANATOMY = unread('Common round figures for the adult eye and face. No source was read for them.', 'Not from a source');
const AASM = unread(
  'The AASM Manual for the Scoring of Sleep and Associated Events, as open sources restate the placement of E1 and E2',
  'E1 1 cm below and 1 cm lateral to the left outer canthus; E2 1 cm above and 1 cm lateral to the right one',
  'https://aasm.org/clinical-resources/scoring-manual/'
);
const EOG = tuned('the size of eye movements on the eye channels of the lab montage (rows night.eyes.*)');
const DEPTH = tuned(
  'how far each rhythm and event spreads from channel to channel (rows night.spectra.shape_n3_front, night.spectra.shape_n2_back, night.likeness.channels_alike)'
);

export const head = {
  brainRadius: p('head.brain_radius', 0.9, 'of the scalp radius', 'Outer radius of the brain, the innermost shell of the head.', MNE),
  fluidRadius: p('head.fluid_radius', 0.92, 'of the scalp radius', 'Outer radius of the cerebrospinal fluid.', MNE),
  skullRadius: p('head.skull_radius', 0.97, 'of the scalp radius', 'Outer radius of the skull.', MNE),
  brainConductivity: p('head.brain_conductivity', 0.33, 'S/m', 'Conductivity of the brain.', MNE),
  fluidConductivity: p('head.fluid_conductivity', 1.0, 'S/m', 'Conductivity of the cerebrospinal fluid.', MNE),
  skullConductivity: p(
    'head.skull_conductivity',
    0.004,
    'S/m',
    'Conductivity of the skull. It is what blurs and weakens the cortex as the scalp sees it.',
    MNE
  ),
  scalpConductivity: p('head.scalp_conductivity', 0.33, 'S/m', 'Conductivity of the scalp.', MNE),

  nasionAngle: p(
    'head.nasion_angle',
    112.5,
    'degrees',
    'Angle from the vertex to the nasion, the inion and the points in front of the ears.',
    SPHERE
  ),
  mastoidDrop: p(
    'head.mastoid_drop',
    12.5,
    'degrees',
    'How far below TP9 and TP10 the mastoid electrodes sit, as arc from the vertex.',
    MASTOID
  ),

  eyeRadius: p('head.eye_radius', 0.012, 'm', 'Radius of an eyeball.', ANATOMY),
  eyeSeparation: p('head.eye_separation', 0.063, 'm', 'Distance between the centres of the two eyeballs.', ANATOMY),
  canthusFromEyeCentre: p(
    'head.canthus_from_eye_centre',
    0.014,
    'm',
    'How far to the side of the centre of its eye the outer corner of an eye lies.',
    ANATOMY
  ),
  eyeElectrodeOffsetMm: p(
    'head.eye_electrode_offset',
    10,
    'mm',
    'How far from the outer corner of its eye an eye electrode sits, each way.',
    AASM
  ),

  patchDepth: p(
    'head.patch_depth',
    0.84,
    'of the scalp radius',
    'How far from the centre of the head the sources of a patch of cortex lie: a little under the surface of the brain.',
    DEPTH
  ),
  patchSpread: p(
    'head.patch_spread',
    0.3,
    'radians',
    'How wide a patch of cortex is: its sources are spread over a cap of this angular radius, and all point outward.',
    DEPTH
  ),
  eyeMicrovoltsPerDegree: p(
    'head.eye_microvolts_per_degree',
    16,
    'µV per degree',
    'What a sideways turn of the eyes by one degree does to the voltage between two electrodes a centimetre outside the outer corners of the eyes.',
    EOG
  ),
  blinkDegrees: p(
    'head.blink_degrees',
    25,
    'degrees',
    'A blink shows on the eye channels as an upward turn of the eyes by this much: the lid sliding over the front of the eye.',
    EOG
  )
};
