// The devices a night can be recorded with, by id. Each is a description, read by the lens.

import { DRY_HEADBAND, FOREHEAD_BAND, FRONTAL_BAND, PAIRED_BAND, SALINE_HEADSET } from './lens/bands.ts';
import type { Device } from './lens/device.ts';
import { LAB, REFERENCE_LAB } from './lens/lab.ts';

/** The devices a visitor can choose from, in the order they are offered. */
export const CATALOGUE: readonly Device[] = [LAB, FOREHEAD_BAND, FRONTAL_BAND, DRY_HEADBAND, SALINE_HEADSET];

/** Every device by its id: those of the catalogue, and two that only the validation tools use. */
export const DEVICES: Readonly<Record<string, Device>> = Object.fromEntries(
  [...CATALOGUE, REFERENCE_LAB, PAIRED_BAND].map((device) => [device.id, device])
);

/** The device with this id. An id that names none is refused. */
export function deviceById(id: string): Device {
  const device = DEVICES[id];
  if (!device) throw new RangeError(`There is no device called "${id}". Known: ${Object.keys(DEVICES).join(', ')}.`);
  return device;
}
