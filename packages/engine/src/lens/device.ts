// What a recording device is, as data: its channels, where each listens, what its amplifier does
// to the signal. The lens reads a description like this and needs no code for a new device.

import type { SiteName } from '../head/sites.ts';

/** A place on the head: a named site, or one of the two eye electrodes of a sleep recording. */
export type Place = SiteName | 'E1' | 'E2';

export type ChannelKind =
  /** The voltage between two places on the head. EEG and EOG differ only in where they listen. */
  | 'head'
  /** The voltage over one muscle away from the head. */
  | 'muscle'
  /** The heart, between two electrodes on the chest. */
  | 'heart'
  /** Air at the nose and mouth, by its warmth: follows how fast air moves. */
  | 'airflow'
  /** Air at the nose, by its pressure: follows the square of how fast it moves. */
  | 'nasal-pressure'
  /** A belt round the chest or the abdomen: follows how full it is. */
  | 'effort'
  /** Oxygen in the blood, at a fingertip. */
  | 'oximetry'
  /** A microphone or a vibration sensor at the throat. */
  | 'snore'
  /** Which way the body lies, as a number. */
  | 'position';

export interface Channel {
  /** As shown in the app: "F4-M1". */
  label: string;
  /** As written to a file: "EEG F4-M1". At most 16 characters. */
  fileLabel: string;
  kind: ChannelKind;
  /** For a channel on the head: the electrode, and the one it is measured against. */
  plus?: Place;
  minus?: Place;
  /** For a muscle channel. */
  muscle?: 'chin' | 'left-leg' | 'right-leg';
  /** For an effort channel. */
  belt?: 'chest' | 'abdomen';
  /**
   * Samples a second. An electrical channel can have any rate at which four seconds hold a whole
   * number of samples, up to the engine's own 256.
   */
  rate: number;
  unit: string;
  /** What the amplifier lets through. A corner left out is not applied. */
  highPassHz?: number;
  lowPassHz?: number;
  /** True if the amplifier takes the mains frequency out. */
  notch?: boolean;
  /**
   * The noise of the channel before its filters, as a spread in the channel's unit. On the head it
   * is the noise of the two electrodes, so channels that share an electrode share half of it.
   */
  noise: number;
  /** The lowest and highest value the device can hold. A signal beyond them is cut off there. */
  range: readonly [number, number];
  /** The size of one step of the device's converter, in the channel's unit. Left out, the steps are too fine to matter. */
  step?: number;
  /** The sensor, as written to a file. */
  transducer: string;
}

/** What an electrode is made of, which decides how well it touches the head and for how long. */
export type ElectrodeType = 'gel-cup' | 'hydrogel' | 'saline-felt' | 'dry-fabric' | 'dry-pins';

export interface Device {
  id: string;
  name: string;
  channels: readonly Channel[];
  /** What its electrodes on the head are made of. */
  electrode: ElectrodeType;
  /** The input impedance of its amplifier, in megohms, where the maker gives it. Left out, a usual value stands in. */
  inputImpedanceMohm?: number;
  /** What a channel shows once one of its electrodes has come off: the end of the converter's range, or a flat line. */
  whenOff: 'rail' | 'flat';
  /** How much mains hum reaches a channel on the body before any notch, in microvolts. */
  mainsMicrovolts: number;
  /**
   * How much the potential of each electrode on the head wanders, over seconds, in microvolts:
   * sweat and the slow settling of skin and gel. A channel shows the difference of two of them.
   */
  driftMicrovolts: number;
}
