// The devices a sleeper can wear at home, each laid out as one that is sold. Where the maker
// publishes a figure it is used, and the device's own page of facts names where it was read.
// Where the maker publishes none (the filters of a dry band, the noise of its amplifier), the
// value here is a stand-in of the usual kind for such a device, and is listed as one.
//
// No maker publishes how far its clock runs off or how many samples its link loses. A clock within
// 20 parts in a million is what the crystal of such a device is usually sold as; the losses of a
// link are set so that a night shows a few, each a fraction of a second long.

import type { Channel, Device, Place } from './device.ts';

interface Common {
  rate: number;
  highPassHz?: number;
  lowPassHz?: number;
  notch?: boolean;
  noise: number;
  range: readonly [number, number];
  step?: number;
  transducer: string;
}

const channel = (label: string, plus: Place, minus: Place, common: Common): Channel => ({
  label,
  fileLabel: `EEG ${label}`.slice(0, 16),
  kind: 'head',
  plus,
  minus,
  unit: 'uV',
  ...common
});

/**
 * A forehead band of four channels, laid out as the Muse S Athena: two electrodes on the forehead
 * and one behind each ear, all against the middle of the forehead. 256 samples a second in steps
 * of 0.0885 microvolts over 1450 microvolts. Its filters and noise are not published.
 */
const FOREHEAD: Common = { rate: 256, highPassHz: 0.5, noise: 1.6, range: [-725, 725], step: 0.0885, transducer: 'Dry fabric electrode' };
export const FOREHEAD_BAND: Device = {
  id: 'forehead-4',
  name: 'Forehead band, 4 channels',
  electrode: 'dry-fabric',
  whenOff: 'rail',
  // It sends twelve samples of each channel at a time to a telephone, and runs about ten hours.
  link: { packetSamples: 12, burstsPerHour: 5, burstSeconds: 0.3 },
  clockPpm: 20,
  batteryHours: 10,
  mainsMicrovolts: 4,
  driftMicrovolts: 14,
  channels: [
    channel('TP9', 'TP9', 'Fpz', FOREHEAD),
    channel('AF7', 'AF7', 'Fpz', FOREHEAD),
    channel('AF8', 'AF8', 'Fpz', FOREHEAD),
    channel('TP10', 'TP10', 'Fpz', FOREHEAD)
  ]
};

/**
 * A frontal band of two channels, laid out as the Hypnodyne ZMax: F7 and F8 against the middle of
 * the forehead, on a patch of hydrogel. 256 samples a second, 16 bits over plus and minus 1976
 * microvolts, 0.1 Hz and up.
 */
const FRONTAL: Common = { rate: 256, highPassHz: 0.1, noise: 1, range: [-1976, 1976], step: 0.06, transducer: 'Hydrogel electrode patch' };
export const FRONTAL_BAND: Device = {
  id: 'frontal-2',
  name: 'Frontal band, 2 channels',
  electrode: 'hydrogel',
  // The maker gives 0.8 to 2 gigohms.
  inputImpedanceMohm: 1000,
  whenOff: 'rail',
  // It keeps the night on a card of its own, so nothing is lost on the way. Eleven hours, by its maker.
  clockPpm: 20,
  batteryHours: 11,
  mainsMicrovolts: 1.5,
  driftMicrovolts: 7,
  channels: [channel('F7-Fpz', 'F7', 'Fpz', FRONTAL), channel('F8-Fpz', 'F8', 'Fpz', FRONTAL)]
};

/**
 * A dry headband with electrodes at the front and the back, laid out as the Dreem 3S: F7, F8, O1
 * and O2, read front to back and front to front. 250 samples a second. Its analog path is not
 * published; the band-pass here is the one its maker gave for the model before it.
 */
const DRY: Common = { rate: 250, highPassHz: 0.4, lowPassHz: 35, noise: 2, range: [-1500, 1500], transducer: 'Dry silicone electrode' };
export const DRY_HEADBAND: Device = {
  id: 'dry-headband',
  name: 'Dry headband, front and back',
  electrode: 'dry-pins',
  whenOff: 'flat',
  // It keeps the night in its own memory. Up to a day on one charge, by its maker.
  clockPpm: 20,
  batteryHours: 24,
  mainsMicrovolts: 5,
  driftMicrovolts: 18,
  channels: [
    channel('F7-O1', 'F7', 'O1', DRY),
    channel('F7-O2', 'F7', 'O2', DRY),
    channel('F8-O1', 'F8', 'O1', DRY),
    channel('F8-O2', 'F8', 'O2', DRY),
    channel('F7-F8', 'F7', 'F8', DRY)
  ]
};

/**
 * A headset of fourteen channels on saline felts, laid out as the Emotiv EPOC X, against a
 * reference at P3. 128 samples a second in steps of 0.51 microvolts over 8400, 0.2 to 45 Hz, with
 * the mains frequency taken out.
 */
const SALINE: Common = {
  rate: 128,
  highPassHz: 0.2,
  lowPassHz: 45,
  notch: true,
  noise: 1.2,
  range: [-4200, 4200],
  step: 0.51,
  transducer: 'Saline felt on AgAgCl'
};
const SALINE_SITES = ['AF3', 'F7', 'F3', 'FC5', 'T7', 'P7', 'O1', 'O2', 'P8', 'T8', 'FC6', 'F4', 'F8', 'AF4'] as const;
export const SALINE_HEADSET: Device = {
  id: 'saline-14',
  name: 'Saline headset, 14 channels',
  electrode: 'saline-felt',
  whenOff: 'flat',
  // One converter reads the fourteen channels in turn, 2048 times a second each, and every sample
  // goes to the receiver by itself. Nine hours, by its maker.
  converter: { internalHz: 2048 },
  link: { packetSamples: 1, burstsPerHour: 8, burstSeconds: 0.25 },
  clockPpm: 20,
  batteryHours: 9,
  mainsMicrovolts: 2,
  driftMicrovolts: 9,
  channels: SALINE_SITES.map((site) => channel(site, site, 'P3', SALINE))
};

/**
 * The band of the real paired nights the lens is compared with: two dry electrodes near AF7 and
 * AF8, against the left mastoid. It is for the validation tools and is in no catalogue.
 */
const PAIRED: Common = {
  rate: 256,
  highPassHz: 0.15,
  lowPassHz: 100,
  noise: 1.6,
  range: [-3200, 3200],
  transducer: 'Dry textile electrode'
};
export const PAIRED_BAND: Device = {
  id: 'paired-band',
  name: 'Forehead band of the paired nights',
  electrode: 'dry-fabric',
  whenOff: 'flat',
  mainsMicrovolts: 3,
  driftMicrovolts: 14,
  channels: [channel('AF7-M1', 'AF7', 'M1', PAIRED), channel('AF8-M1', 'AF8', 'M1', PAIRED)]
};
