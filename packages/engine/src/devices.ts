// The devices a night can be recorded with, by id. Each is a description, read by the lens.

import type { Device } from './lens/device.ts';
import { LAB, REFERENCE_LAB } from './lens/lab.ts';

export const DEVICES: Readonly<Record<string, Device>> = { [LAB.id]: LAB, [REFERENCE_LAB.id]: REFERENCE_LAB };

/** The device with this id. An id that names none is refused. */
export function deviceById(id: string): Device {
  const device = DEVICES[id];
  if (!device) throw new RangeError(`There is no device called "${id}". Known: ${Object.keys(DEVICES).join(', ')}.`);
  return device;
}
