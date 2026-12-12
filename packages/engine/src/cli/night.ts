// The command line for writing a night to a file: the recording as EDF+ or BDF+, and beside it
// the truth of the night and of the device as JSON. With every device at once, the same night
// goes to a folder, one recording for each. A scenario saved from the Studio is made again: its
// night, recorded by its device worn as it was, or by another worn as it was designed to be.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deviceReportOf } from '../export/device-report.ts';
import { evidenceOf } from '../export/evidence.ts';
import { formatFor, recordNight } from '../export/recording.ts';
import { truthOf } from '../export/truth.ts';
import { readArguments, USAGE, UsageError } from './arguments.ts';
import { makeNight } from './making.ts';
import type { RecordingJob } from './record-thread.ts';
import { writeRecording } from './write.ts';

try {
  const read = readArguments(process.argv.slice(2));
  if (read === 'help') {
    console.log(USAGE);
  } else {
    const everyDevice = read.device === 'all';
    const began = performance.now();
    const { night, devices, deviceFile, lensOf } = makeNight(read);
    if (everyDevice) mkdirSync(read.out, { recursive: true });
    // The truth is the night's, whatever records it: one file, beside the recordings.
    const stem = (path: string): string => path.replace(/\.(edf|bdf)$/i, '');
    const truthPath = everyDevice ? join(read.out, 'night.truth.json') : `${stem(read.out)}.truth.json`;
    writeFileSync(truthPath, `${JSON.stringify(truthOf(night))}\n`);
    if (read.evidence) writeFileSync(truthPath.replace(/truth\.json$/, 'evidence.json'), `${JSON.stringify(evidenceOf(night))}\n`);

    if (read.signals) {
      for (const device of devices) {
        // Every device in one form, as asked; with their sensors and unasked, each in the form its sensors need.
        const format = everyDevice && read.sensors && read.format === 'edf' ? formatFor(device.sensors ?? []) : read.format;
        const out = everyDevice ? join(read.out, `${device.id}.${format}`) : read.out;
        const job: RecordingJob = {
          ...(deviceFile === undefined ? {} : { deviceFile }),
          // Every thread makes the night that was made here: the one after, where that was asked for.
          config: night.config,
          lens: lensOf(device),
          options: { format, ...(read.channels ? { channels: read.channels } : {}), ...(read.sensors ? { sensors: true } : {}) }
        };
        const recording = recordNight(night, job.lens, job.options);
        await writeRecording(out, recording, job, read.threads);
        writeFileSync(`${stem(out)}.device.json`, `${JSON.stringify(deviceReportOf(night, job.lens))}\n`);
        const megabytes = (recording.bytes / 1048576).toFixed(1);
        const hours = Math.round((recording.records / 3600) * 100) / 100;
        const others = recording.sensors.length > 0 ? ` and ${recording.sensors.length} sensors` : '';
        console.log(`${out}: ${recording.channels.length} channels${others} of ${device.name}, ${hours} hours, ${megabytes} MB.`);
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
