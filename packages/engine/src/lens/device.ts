// What a recording device is, as data: its channels, where each listens, what its amplifier does
// to the signal. The lens reads a description like this and needs no code for a new device. The
// descriptions themselves are files of data: see `device-file.ts`.

import type { SiteName } from '../head/sites.ts';
import type { DeviceFact } from './device-file.ts';
import type { Sensor } from '../sensors/sensor.ts';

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

/** What a device can give the sleeper as a cue. */
export type Cue = 'light' | 'sound' | 'vibration';

/** What an electrode is made of, which decides how well it touches the head and for how long. */
export type ElectrodeType = 'gel-cup' | 'hydrogel' | 'saline-felt' | 'dry-fabric' | 'dry-pins';

export interface Device {
  id: string;
  name: string;
  /** What the device is, in a line. */
  about: string;
  /** The device on sale whose layout it follows. Shown only where product names are. */
  layoutAs?: { maker: string; product: string };
  /** Where each of its figures was found. */
  facts: readonly DeviceFact[];
  /** What the device itself can give the sleeper as a cue. */
  cues: readonly Cue[];
  channels: readonly Channel[];
  /** What else it carries: a sensor of motion, lights that look into the forehead, a battery that says how full it is. Made only when asked for. */
  sensors?: readonly Sensor[];
  /** What its electrodes on the head are made of. */
  electrode: ElectrodeType;
  /** The input impedance of its amplifier, in megohms, where the maker gives it. Left out, a usual value stands in. */
  inputImpedanceMohm?: number;
  /** What a channel shows once one of its electrodes has come off: the end of the converter's range, or a flat line. */
  whenOff: 'rail' | 'flat';
  /**
   * How its converter reads the channels on the head: left out, all at one instant. A converter
   * that reads them one after another, `internalHz` times a second each, takes every channel a
   * little later than the one before.
   */
  converter?: { internalHz: number };
  /**
   * How its samples reach the recorder, for a device that sends them through the air as it
   * records: how many samples of each channel go in one packet, how often a run of packets is
   * lost, and how long such a run lasts. A device that is wired, or that keeps the night in its
   * own memory, loses none and leaves this out.
   */
  link?: { packetSamples: number; burstsPerHour: number; burstSeconds: number };
  /** How far its clock may run fast or slow, in parts in a million. Left out for a device that keeps the laboratory's time. */
  clockPpm?: number;
  /** How long its battery lasts, in hours. A recording ends when it is empty. Left out for a device on mains power. */
  batteryHours?: number;
  /** How much mains hum reaches a channel on the body before any notch, in microvolts. */
  mainsMicrovolts: number;
  /**
   * How much the potential of each electrode on the head wanders, over seconds, in microvolts:
   * sweat and the slow settling of skin and gel. A channel shows the difference of two of them.
   */
  driftMicrovolts: number;
}

/**
 * A number for a device, from its id. Whatever is drawn for a device is keyed by it, so that two
 * devices on one night are two instruments: neither shares its noise, its knocks or its lost
 * packets with the other.
 */
export function numberOf(device: Pick<Device, 'id'>): number {
  let number = 0x811c9dc5;
  for (let i = 0; i < device.id.length; i += 1) number = Math.imul(number ^ device.id.charCodeAt(i), 0x01000193);
  return number;
}
