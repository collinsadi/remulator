// The night the command line asks for, and the lens each device records it through: the same for
// the command that writes a night to files and the one that streams it. A scenario saved from the
// Studio is made again: its night, recorded by its device worn as it was, or by another worn as it
// was designed to be.

import { readFileSync } from 'node:fs';
import { addDevice, CATALOGUE, deviceById } from '../devices.ts';
import { readScenario, type Scenario } from '../export/scenario.ts';
import { fitFor } from '../lens/fit.ts';
import type { Device } from '../lens/device.ts';
import { castMember } from '../model/cast.ts';
import { nightAfter } from '../model/nights.ts';
import { averageSleeper } from '../model/sleeper.ts';
import { createNight, type EngineNight } from '../night.ts';
import { inOrder } from '../score/drivers.ts';
import { buildScore } from '../score/score.ts';
import type { Lens, NightConfig, UserEvent } from '../types.ts';
import { clockAfter, UsageError, type NightArguments } from './arguments.ts';

export interface MadeNight {
  night: EngineNight;
  /** The devices asked for: one, or every device a visitor can choose. */
  devices: readonly Device[];
  /** A device of the caller's own, as read from its file, for threads to read again. */
  deviceFile?: unknown;
  /** How a device records the night: as the scenario's was worn, or as it was designed to be worn, with the fit given. */
  lensOf(device: Device): Lens;
}

/** The night the arguments make, where no scenario makes it. */
function configOf(read: NightArguments): NightConfig {
  const own = read.sleeper === undefined ? averageSleeper(read.age, read.sex, read.seed) : castMember(read.sleeper).profile;
  const sleeper = read.lucid === undefined ? own : { ...own, lucidFrequency: read.lucid };
  return {
    seed: read.seed,
    sleeper,
    night: {
      bedtime: read.bedtime,
      alarm: read.alarm,
      sleepDebtHours: 0,
      startingPosition: 'back',
      room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50, ...read.room }
    },
    conditions: read.conditions,
    substances: read.substances,
    ...(Object.keys(read.levels).length > 0 ? { levels: read.levels } : {}),
    ...(read.signal ? { protocol: { cues: [], awakenings: [], signal: true } } : {}),
    events: inOrder([
      ...read.sounds.map(({ at, loudnessDb }): UserEvent => ({ kind: 'sound', at, loudnessDb })),
      ...(read.cpap === undefined ? [] : [{ kind: 'cpap-on', at: read.cpap } satisfies UserEvent])
    ])
  };
}

/** Makes the night the arguments ask for. A file that cannot be read is a UsageError, said in a sentence. */
export function makeNight(read: NightArguments): MadeNight {
  // A device of the caller's own is read from its file, checked, and known from then on by its id.
  let deviceFile: unknown;
  if (read.deviceFile !== undefined) {
    try {
      deviceFile = JSON.parse(readFileSync(read.deviceFile, 'utf8'));
    } catch (error) {
      throw new UsageError(
        `--device-file: ${read.deviceFile} could not be read as JSON (${error instanceof Error ? error.message : String(error)}).`
      );
    }
  }
  let scenario: Scenario | undefined;
  if (read.scenario !== undefined) {
    try {
      scenario = readScenario(readFileSync(read.scenario, 'utf8'));
    } catch (error) {
      throw new UsageError(`--scenario: ${read.scenario} cannot be made again. ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const devices =
    read.device === 'all'
      ? CATALOGUE
      : [deviceFile === undefined ? deviceById(read.device || (scenario?.lens.device ?? '')) : addDevice(deviceFile)];
  const config = scenario?.config ?? configOf(read);
  // The night after a night of so many hours in bed: that night is made first, for what it leaves owing.
  const first = { ...config, night: { ...config.night, alarm: clockAfter(config.night.bedtime, read.after ?? 0) } };
  const owing = read.after === undefined ? config : nightAfter(first, buildScore(first));
  const night = createNight({ ...owing, night: { ...owing.night, alarm: config.night.alarm } });
  return {
    night,
    devices,
    ...(deviceFile === undefined ? {} : { deviceFile }),
    // The scenario's device is worn as it was in the Studio.
    lensOf: (device) =>
      scenario?.lens.device === device.id
        ? scenario.lens
        : { device: device.id, fit: { ...fitFor(config.sleeper.headCircumferenceCm), ...read.fit }, room: config.night.room }
  };
}

/** Minutes into the day of a time of day, as "01:30". */
const minutesOf = (clock: string): number => {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours! * 60 + minutes!;
};

/** The time of day on the night's clock so many seconds after lights-out, as "01:30:04". */
export function clockOf(bedtime: string, seconds: number): string {
  const all = Math.floor(minutesOf(bedtime) * 60 + seconds) % 86400;
  return [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

/** The second a stream starts at, from a time of day on the night's clock or seconds from lights-out: the four-second block it falls in. */
export function startOf(from: string, bedtime: string, duration: number): number {
  const seconds = from.includes(':') ? ((minutesOf(from) - minutesOf(bedtime) + 1440) % 1440) * 60 : Number(from);
  if (!(seconds <= duration - 4)) {
    throw new UsageError(
      `--from ${from} is not inside the night, which runs from ${clockOf(bedtime, 0)} to ${clockOf(bedtime, duration)}.`
    );
  }
  return Math.floor(seconds / 4) * 4;
}
