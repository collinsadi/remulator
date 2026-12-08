// How well an electrode touches the head: its impedance by kind, how that changes over a night,
// and what a poor contact does to a channel.
//
// Published figures fix the ends: a prepared gel electrode sits at a few kilohms, a dry one at a
// hundred or more, hair under a dry electrode multiplies it, and a saline felt dries within hours.
// Between those ends the numbers are this project's own, set so that each kind behaves over a
// night as its makers and the literature describe.

import { p, range, tuned, unread } from './registry.ts';

const PREPARED = unread(
  'The AASM scoring manual and the AAST technical guideline for standard polysomnography: electrode impedance of 5 kΩ or less for EEG and EOG',
  'Not read: the figure is the one both are cited for'
);
const ETIENNE = unread(
  'Etienne A, et al. 2020. Novel electrodes for reliable EEG recordings on coarse and curly hair. EMBC (bioRxiv 2020.02.26.965202)',
  'Abstract: about 615 kΩ on unbraided coarse, curly hair with standard electrodes; 22.6 kΩ with cornrows and clip electrodes; under 50 kΩ counted as good',
  'https://doi.org/10.1101/2020.02.26.965202'
);
const FELTS = unread(
  "The saline headset maker's knowledge base: felts lose their moisture after about an hour, one to two for its other saline headset, sooner where it is hot or dry",
  'On hydrating the felts'
);
const KAPPENMAN = unread(
  'Kappenman ES, Luck SJ. 2010. The effects of electrode impedance on data quality and statistical significance in ERP recordings. Psychophysiology 47:888',
  'High impedance does not shrink the signal: it adds low-frequency noise'
);
const RIJN = unread(
  'Metting van Rijn AC, Peper A, Grimbergen CA. 1990. High-quality recording of bioelectric events, part 1. Med Biol Eng Comput 28:389',
  'Mains interference from unequal electrode impedances: the common-mode voltage times the imbalance over the input impedance'
);
const OWN = tuned('how each kind of electrode behaves over a night, inside the ranges published for it (rows lens.contact.*)');
const PAIRED = tuned(
  'what a band shows beside a laboratory on real nights recorded with both: its slowest activity, and how far each is thrown when the sleeper moves (rows lens.paired.*, and tools/validate/reference/band_artifacts.json)'
);

/** One kind of electrode. */
export interface ElectrodeKind {
  /** Impedance once it has settled on bare skin, in kΩ. */
  settled: number;
  /** Impedance as it is put on. */
  fresh: number;
  /** Minutes it takes to settle. */
  settleMinutes: number;
  /** How many times higher the impedance is over a full head of hair. */
  hairTimes: number;
  /** Minutes over which it dries out, each multiplying the impedance by e. Infinity for a kind that does not dry. */
  dryMinutes: number;
  /** The size of each step in an electrode's potential while the sleeper moves, in microvolts. */
  popMicrovolts: number;
  /** How much its potential wanders over a second or so, beside its slower wander, in microvolts. */
  quickMicrovolts: number;
}

export const electrodes: Readonly<Record<'gel-cup' | 'hydrogel' | 'saline-felt' | 'dry-fabric' | 'dry-pins', ElectrodeKind>> = {
  // A cup of conductive gel on prepared skin, as a sleep laboratory fits it: low, and flat all night.
  'gel-cup': {
    settled: p('contact.gel_cup.settled', 4, 'kΩ', 'Impedance of a gel cup on prepared skin. A laboratory asks for 5 or less.', PREPARED),
    fresh: p('contact.gel_cup.fresh', 4, 'kΩ', 'The same as it is put on: the gel is wet from the start.', OWN),
    settleMinutes: 1,
    hairTimes: p(
      'contact.gel_cup.hair_times',
      1,
      'times',
      'What hair does to a gel cup: nothing, since the hair is parted and the gel reaches the skin.',
      OWN
    ),
    dryMinutes: Infinity,
    popMicrovolts: p(
      'contact.gel_cup.pop',
      45,
      'µV',
      'Each step in the potential of a gel cup while the sleeper moves: the leads are pulled as the body turns.',
      PAIRED
    ),
    quickMicrovolts: 0
  },
  // A sticky patch of solid gel on bare skin: nearly as good as a cup, and steady.
  hydrogel: {
    settled: p(
      'contact.hydrogel.settled',
      15,
      'kΩ',
      'Impedance of an adhesive hydrogel electrode on the forehead once it has settled.',
      OWN
    ),
    fresh: p('contact.hydrogel.fresh', 25, 'kΩ', 'The same as it is put on.', OWN),
    settleMinutes: p('contact.hydrogel.settle_minutes', 5, 'min', 'Time a hydrogel electrode takes to settle.', OWN),
    hairTimes: p('contact.hydrogel.hair_times', 8, 'times', 'What a full head of hair does to a patch that needs bare skin.', OWN),
    dryMinutes: Infinity,
    popMicrovolts: p(
      'contact.hydrogel.pop',
      35,
      'µV',
      'Each step in the potential of a hydrogel electrode while the sleeper moves.',
      PAIRED
    ),
    quickMicrovolts: p('contact.hydrogel.quick', 1, 'µV', 'How much its potential wanders from one second to the next.', PAIRED)
  },
  // A felt soaked in salt water: good while wet, and it dries.
  'saline-felt': {
    settled: p('contact.saline_felt.settled', 10, 'kΩ', 'Impedance of a saline felt while it is wet.', OWN),
    fresh: p('contact.saline_felt.fresh', 10, 'kΩ', 'The same as it is put on.', OWN),
    settleMinutes: 1,
    hairTimes: p(
      'contact.saline_felt.hair_times',
      2.5,
      'times',
      'What a full head of hair does to a wet felt, which soaks through it.',
      OWN
    ),
    dryMinutes: p(
      'contact.saline_felt.dry_minutes',
      90,
      'min',
      'Time in which the impedance of a drying felt grows by e (2.7 times): contact is no longer good within the hour, and gone before morning.',
      FELTS
    ),
    popMicrovolts: p('contact.saline_felt.pop', 50, 'µV', 'Each step in the potential of a saline felt while the sleeper moves.', PAIRED),
    quickMicrovolts: p('contact.saline_felt.quick', 1.5, 'µV', 'How much its potential wanders from one second to the next.', PAIRED)
  },
  // Conductive fabric on bare skin: high, better as the skin warms, and poor over hair.
  'dry-fabric': {
    settled: p(
      'contact.dry_fabric.settled',
      120,
      'kΩ',
      'Impedance of a dry fabric electrode on bare skin once the skin has warmed under it.',
      OWN
    ),
    fresh: p('contact.dry_fabric.fresh', 400, 'kΩ', 'The same as the band is put on.', OWN),
    settleMinutes: p('contact.dry_fabric.settle_minutes', 12, 'min', 'Time a dry fabric electrode takes to settle as the skin warms.', OWN),
    hairTimes: p(
      'contact.dry_fabric.hair_times',
      6,
      'times',
      'What a full head of hair does to a dry fabric electrode. Flat electrodes over coarse, curly hair have been measured near 600 kΩ.',
      ETIENNE
    ),
    dryMinutes: Infinity,
    popMicrovolts: p(
      'contact.dry_fabric.pop',
      50,
      'µV',
      'Each step in the potential of a dry fabric electrode while the sleeper moves.',
      PAIRED
    ),
    quickMicrovolts: p(
      'contact.dry_fabric.quick',
      9,
      'µV',
      'How much the potential of a dry fabric electrode wanders over a second or so. On real nights a dry band shows slow activity of its own from 0.5 to 1 Hz, plainest in light sleep and REM where the laboratory beside it shows next to none, and nothing of its own above 1 Hz.',
      PAIRED
    )
  },
  // Soft pins that reach between the hairs: high, but far less troubled by hair.
  'dry-pins': {
    settled: p('contact.dry_pins.settled', 180, 'kΩ', 'Impedance of a dry electrode of soft pins once it has settled.', OWN),
    fresh: p('contact.dry_pins.fresh', 500, 'kΩ', 'The same as the band is put on.', OWN),
    settleMinutes: p('contact.dry_pins.settle_minutes', 15, 'min', 'Time a dry pin electrode takes to settle.', OWN),
    hairTimes: p('contact.dry_pins.hair_times', 2, 'times', 'What a full head of hair does to pins made to reach through it.', OWN),
    dryMinutes: Infinity,
    popMicrovolts: p(
      'contact.dry_pins.pop',
      50,
      'µV',
      'Each step in the potential of a dry pin electrode while the sleeper moves.',
      PAIRED
    ),
    quickMicrovolts: p(
      'contact.dry_pins.quick',
      9,
      'µV',
      'How much the potential of a dry pin electrode wanders over a second or so: taken to be as for dry fabric.',
      PAIRED
    )
  }
};

export const contact = {
  popSpread: p(
    'contact.pop_spread',
    0.8,
    'log units',
    "How much one step in an electrode's potential differs in size from the next: most are small, and a few are several times the usual.",
    PAIRED
  ),
  spread: p('contact.spread', 0.25, 'log units', 'How much the impedance differs from one electrode to the next of the same kind.', OWN),
  quickSeconds: range(
    'contact.quick_seconds',
    0.55,
    1,
    's',
    "Over how long an electrode's quick wander changes: two lengths at once, so that it does not read as a rhythm. A fifth of it lies from 0.5 to 1 Hz and little above 1 Hz.",
    PAIRED
  ),
  quickSpread: p(
    'contact.quick_spread',
    0.6,
    'log units',
    'How much the quick wander differs from one spot of skin and one night to the next: on the real nights it differed twentyfold in power between sleepers.',
    PAIRED
  ),
  pressLoose: p('contact.press_loose', 3, 'times', 'How many times higher the impedance of a band worn as loose as it goes.', OWN),
  pressTight: p('contact.press_tight', 0.8, 'times', 'The same for a band worn as tight as it goes.', OWN),
  lainOn: p(
    'contact.lain_on',
    0.75,
    'times',
    'What lying on an electrode of a band does to its impedance: it is pressed to the head.',
    OWN
  ),
  lifted: p('contact.lifted', 1.5, 'times', 'The same for the electrodes of the side that is up, which the band pulls away from.', OWN),
  proneTurn: p(
    'contact.prone_turn',
    62,
    'degrees',
    'How far one who lies on their front has the head turned to the right: nobody lies with the face straight down. With the head turned so, the electrodes of the left of the head are the ones that are lain on.',
    OWN
  ),
  noiseKohm: p(
    'contact.noise_kohm',
    300,
    'kΩ',
    'Impedance at which an electrode adds as much noise of its own as the amplifier has: above it the noise grows with the square root of the impedance.',
    KAPPENMAN
  ),
  driftKohm: p(
    'contact.drift_kohm',
    200,
    'kΩ',
    'Impedance at which the slow wander of an electrode has doubled: it grows in step with the impedance.',
    KAPPENMAN
  ),
  commonModeMillivolts: p(
    'contact.common_mode',
    30,
    'mV',
    'Mains voltage that the body carries against the amplifier. What reaches a channel is this, times the difference of its two impedances, over the input impedance.',
    RIJN
  ),
  inputMohmLab: p(
    'contact.input_mohm_lab',
    100,
    'MΩ',
    'Input impedance of an amplifier whose maker gives none, of the kind laboratories use.',
    OWN
  ),
  inputMohmDry: p('contact.input_mohm_dry', 1000, 'MΩ', 'The same for a device made for dry electrodes.', OWN),
  reseat: p(
    'contact.reseat',
    0.5,
    'share',
    'How much of its first settling a worn electrode may have to do again after the sleeper turns over: the band shifts, and the skin under it is new.',
    OWN
  ),
  // The contact a visitor is told of, by how the impedance compares with the amplifier's own.
  good: p('contact.good', 0.0002, 'share', 'Impedance, as a share of the input impedance, up to which contact is good.', OWN),
  fair: p('contact.fair', 0.001, 'share', 'The same up to which it is fair.', OWN),
  poor: p('contact.poor', 0.005, 'share', 'The same up to which it is poor. Above it the electrode counts as off.', OWN)
};

/** How a band sits: the heads its sizes are made for, and how it shifts in the night. */
export const fit = {
  small: p('fit.small', 54, 'cm', 'Head circumference a small band is made for.', OWN),
  medium: p('fit.medium', 56.5, 'cm', 'Head circumference a medium band is made for.', OWN),
  large: p('fit.large', 59, 'cm', 'Head circumference a large band is made for.', OWN),
  tightPerCm: p(
    'fit.tight_per_cm',
    0.06,
    'per cm',
    'How much tighter a band sits for each centimetre the head is larger than the band was made for, on the scale from loose (0) to tight (1).',
    OWN
  ),
  slipMm: p('fit.slip', 1.5, 'mm', 'How far up or down a band shifts, typically, each time the sleeper turns over.', OWN),
  slipKept: p(
    'fit.slip_kept',
    0.8,
    'share',
    'How much of the shift so far is still there after the next turn: a band works its way back as well as away.',
    OWN
  ),
  hairlineMm: p(
    'fit.hairline',
    25,
    'mm',
    'How far above its place an electrode on bare skin has to ride before it is fully in the hair.',
    OWN
  )
};

/** How much of the scalp under an electrode is covered by hair, by the way the hair is worn: 0 bare to 1 thick. */
export const hairCover = {
  shaved: p('hair.cover.shaved', 0, 'share', 'Hair between an electrode and the scalp on a shaved head.', OWN),
  'short-crop': p('hair.cover.short_crop', 0.45, 'share', 'The same for a short crop of full density.', OWN),
  loose: p('hair.cover.loose', 0.9, 'share', 'The same for hair worn loose, of full density.', OWN),
  braids: p('hair.cover.braids', 0.7, 'share', 'The same for braids, between which some scalp shows.', OWN),
  cornrows: p(
    'hair.cover.cornrows',
    0.3,
    'share',
    'The same for cornrows, which leave rows of bare scalp: electrodes placed between them have been measured near 23 kΩ.',
    ETIENNE
  ),
  locs: p('hair.cover.locs', 0.85, 'share', 'The same for locs.', OWN)
};

/** How far a kind of hair holds a flat electrode off the scalp, against the same cover of another kind. */
export const hairLift = {
  straight: p(
    'hair.lift.straight',
    0.85,
    'times',
    'What straight hair does to the cover an electrode has to get through: it lies flat.',
    OWN
  ),
  wavy: p('hair.lift.wavy', 0.95, 'times', 'The same for wavy hair.', OWN),
  curly: p('hair.lift.curly', 1.1, 'times', 'The same for curly hair, which springs back under an electrode.', OWN),
  coily: p(
    'hair.lift.coily',
    1.25,
    'times',
    'The same for coily hair: the hardest for a flat electrode, which standard ones were measured to touch poorly.',
    ETIENNE
  )
};
