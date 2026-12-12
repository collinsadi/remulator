// The command line for writing a night to a file: the recording as EDF+ or BDF+, and beside it
// the truth of the night and of the device as JSON. With every device at once, the same night
// goes to a folder, one recording for each. A scenario saved from the Studio is made again: its
// night, recorded by its device worn as it was, or by another worn as it was designed to be.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDevice, CATALOGUE, deviceById } from '../devices.ts';
import { deviceReportOf } from '../export/device-report.ts';
import { fitFor } from '../lens/fit.ts';
import { evidenceOf } from '../export/evidence.ts';
import { readScenario, type Scenario } from '../export/scenario.ts';
import { recordNight } from '../export/recording.ts';
import { truthOf } from '../export/truth.ts';
import { castMember } from '../model/cast.ts';
import { nightAfter } from '../model/nights.ts';
import { averageSleeper } from '../model/sleeper.ts';
import { createNight } from '../night.ts';
import { inOrder } from '../score/drivers.ts';
import type { NightConfig, UserEvent } from '../types.ts';
import { buildScore } from '../score/score.ts';
import { clockAfter, readArguments, USAGE, UsageError, type NightArguments } from './arguments.ts';
import type { RecordingJob } from './record-thread.ts';
import { writeRecording } from './write.ts';

/** The night the arguments make. */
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

try {
  const read = readArguments(process.argv.slice(2));
  if (read === 'help') {
    console.log(USAGE);
  } else {
    const everyDevice = read.device === 'all';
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
        throw new UsageError(
          `--scenario: ${read.scenario} cannot be made again. ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
    const devices = everyDevice
      ? CATALOGUE
      : [deviceFile === undefined ? deviceById(read.device || (scenario?.lens.device ?? '')) : addDevice(deviceFile)];
    const config = scenario?.config ?? configOf(read);
    const { sleeper } = config;
    const began = performance.now();
    // The night after a night of so many hours in bed: that night is made first, for what it leaves owing.
    const first = { ...config, night: { ...config.night, alarm: clockAfter(config.night.bedtime, read.after ?? 0) } };
    const owing = read.after === undefined ? config : nightAfter(first, buildScore(first));
    const night = createNight({ ...owing, night: { ...owing.night, alarm: config.night.alarm } });
    if (everyDevice) mkdirSync(read.out, { recursive: true });
    // The truth is the night's, whatever records it: one file, beside the recordings.
    const stem = (path: string): string => path.replace(/\.(edf|bdf)$/i, '');
    const truthPath = everyDevice ? join(read.out, 'night.truth.json') : `${stem(read.out)}.truth.json`;
    writeFileSync(truthPath, `${JSON.stringify(truthOf(night))}\n`);
    if (read.evidence) writeFileSync(truthPath.replace(/truth\.json$/, 'evidence.json'), `${JSON.stringify(evidenceOf(night))}\n`);

    if (read.signals) {
      for (const device of devices) {
        const out = everyDevice ? join(read.out, `${device.id}.${read.format}`) : read.out;
        const job: RecordingJob = {
          ...(deviceFile === undefined ? {} : { deviceFile }),
          // Every thread makes the night that was made here: the one after, where that was asked for.
          config: night.config,
          // The scenario's device is worn as it was in the Studio.
          lens:
            scenario?.lens.device === device.id
              ? scenario.lens
              : { device: device.id, fit: { ...fitFor(sleeper.headCircumferenceCm), ...read.fit }, room: config.night.room },
          options: { format: read.format, ...(read.channels ? { channels: read.channels } : {}) }
        };
        const recording = recordNight(night, job.lens, job.options);
        await writeRecording(out, recording, job, read.threads);
        writeFileSync(`${stem(out)}.device.json`, `${JSON.stringify(deviceReportOf(night, job.lens))}\n`);
        const megabytes = (recording.bytes / 1048576).toFixed(1);
        const hours = Math.round((recording.records / 3600) * 100) / 100;
        console.log(`${out}: ${recording.channels.length} channels of ${device.name}, ${hours} hours, ${megabytes} MB.`);
      }
    }
    console.log(`${truthPath}: the truth of the night. ${((performance.now() - began) / 1000).toFixed(1)} s.`);
  }
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`${error.message}\n\n${USAGE}`);
    process.exitCode = 2;
  } else if (error instanceof RangeError) {
    console.error(error.message);
    process.exitCode = 2;
  } else throw error;
}
