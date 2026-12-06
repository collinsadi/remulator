// The devices a night can be recorded with, by id. Each is a file of data in `devices/`, read and
// checked here; the lens needs no code for a new one.

import dryHeadband from './devices/dry-headband.json' with { type: 'json' };
import foreheadBand from './devices/forehead-4.json' with { type: 'json' };
import frontalBand from './devices/frontal-2.json' with { type: 'json' };
import pairedBand from './devices/paired-band.json' with { type: 'json' };
import referenceLab from './devices/psg-m1.json' with { type: 'json' };
import lab from './devices/psg.json' with { type: 'json' };
import salineHeadset from './devices/saline-14.json' with { type: 'json' };
import type { Device } from './lens/device.ts';
import { deviceFromFile } from './lens/device-file.ts';

/** The sleep laboratory: the montage a full polysomnography records. */
export const LAB: Device = deviceFromFile(lab);
/** A forehead band of four channels: two electrodes on the forehead and one behind each ear. */
export const FOREHEAD_BAND: Device = deviceFromFile(foreheadBand);
/** A frontal band of two channels on a patch of gel. */
export const FRONTAL_BAND: Device = deviceFromFile(frontalBand);
/** A dry headband with electrodes at the front and the back. */
export const DRY_HEADBAND: Device = deviceFromFile(dryHeadband);
/** A headset of fourteen channels on saline felts. */
export const SALINE_HEADSET: Device = deviceFromFile(salineHeadset);
/** The laboratory of the real nights the engine is compared with. For the validation tools. */
export const REFERENCE_LAB: Device = deviceFromFile(referenceLab);
/** The band of the real paired nights the lens is compared with. For the validation tools. */
export const PAIRED_BAND: Device = deviceFromFile(pairedBand);

/** The devices a visitor can choose from, in the order they are offered. */
export const CATALOGUE: readonly Device[] = [LAB, FOREHEAD_BAND, FRONTAL_BAND, DRY_HEADBAND, SALINE_HEADSET];

const known = new Map<string, Device>([...CATALOGUE, REFERENCE_LAB, PAIRED_BAND].map((device) => [device.id, device]));

/** Every device by its id: those of the catalogue, and two that only the validation tools use. */
export const DEVICES: Readonly<Record<string, Device>> = Object.fromEntries(known);

/**
 * Makes a device from a file of data known by its id, so that a night can be recorded with it.
 * The file is checked first. An id that is already in use is refused.
 */
export function addDevice(file: unknown): Device {
  const device = deviceFromFile(file);
  if (known.has(device.id)) throw new RangeError(`There is already a device called "${device.id}".`);
  known.set(device.id, device);
  return device;
}

/** The device with this id. An id that names none is refused. */
export function deviceById(id: string): Device {
  const device = known.get(id);
  if (!device) throw new RangeError(`There is no device called "${id}". Known: ${[...known.keys()].join(', ')}.`);
  return device;
}
