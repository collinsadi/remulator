// What a band carries besides its electrodes: a sensor of motion, lights that look into the
// forehead, a battery that says how full it is. A device names them in its file as streams, each
// of one rate, as the band sends them. They are made only when they are asked for: a recording
// of a band's electrodes is the same with them or without them.

import { log2 } from '../core/maths.ts';

/** An axis of the head: x out of the forehead, y toward the left ear, z toward the crown. */
export type Axis = 'x' | 'y' | 'z';

export type SensorKind =
  /** What an accelerometer reads along one axis of the head, in g: 1 g upward at rest, and any jolt on top. */
  | 'acceleration'
  /** How fast the head turns about one of its axes, in degrees a second. */
  | 'rotation'
  /** The Earth's magnetic field along one axis of the head, in microtesla. */
  | 'magnetic'
  /** The light that comes back to one detector on the forehead, from one of the band's lights or from the room alone. */
  | 'optical'
  /** How full the battery is, in percent. */
  | 'battery';

export const SENSOR_KINDS: readonly SensorKind[] = ['acceleration', 'rotation', 'magnetic', 'optical', 'battery'];

/** The streams a band sends its sensors in. */
export type SensorStreamId = 'motion' | 'optics' | 'battery';

export const SENSOR_STREAMS: readonly SensorStreamId[] = ['motion', 'optics', 'battery'];

/** Where a detector of light sits on the forehead: the outer two farther from the lights than the inner two. */
export type OpticPlace = 'left-outer' | 'left-inner' | 'right-inner' | 'right-outer';

export const OPTIC_PLACES: readonly OpticPlace[] = ['left-outer', 'left-inner', 'right-inner', 'right-outer'];

/** The light a channel reads: the wavelength of one of the band's lights, in nanometres, or the room's light alone. */
export type Light = 660 | 730 | 850 | 'ambient';

export const LIGHTS: readonly Light[] = [660, 730, 850, 'ambient'];

export interface Sensor {
  /** As shown in the app and sent in a stream: "ACC_X". */
  label: string;
  /** As written to a file. At most 16 characters. */
  fileLabel: string;
  kind: SensorKind;
  /** The stream it is sent in. */
  stream: SensorStreamId;
  /** For motion: the axis of the head it reads along. */
  axis?: Axis;
  /** For light: where its detector sits, and which light it reads. */
  place?: OpticPlace;
  light?: Light;
  /** Samples a second: a whole number, so that a second of a file holds whole samples. */
  rate: number;
  unit: string;
  /** The sensor's own noise, as a spread in its unit. */
  noise: number;
  /** The lowest and highest value it can hold. */
  range: readonly [number, number];
  /** The size of one step of its converter, in its unit. */
  step?: number;
  /** The sensor, as written to a file. */
  transducer: string;
}

/** How many bits a file needs to keep a sensor's every step: 16 for a step too fine to matter. */
export function bitsFor(sensor: Pick<Sensor, 'range' | 'step'>): number {
  if (!sensor.step) return 16;
  // A converter of n bits holds 2^n values: as many steps from its lowest to its highest. A
  // published step is rounded, so a range a hair over 2^n of them is still n bits.
  return Math.max(1, Math.ceil(log2((sensor.range[1] - sensor.range[0]) / sensor.step) - 1e-4));
}
