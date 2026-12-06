// The command line for writing a night to a file: the recording as EDF+ or BDF+, and beside it
// the truth of the night as JSON.

import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { deviceById } from '../devices.ts';
import { fitFor } from '../lens/fit.ts';
import { evidenceOf } from '../export/evidence.ts';
import { recordNight, type Recording } from '../export/recording.ts';
import { truthOf } from '../export/truth.ts';
import { averageSleeper } from '../model/sleeper.ts';
import { createNight } from '../night.ts';
import type { NightConfig } from '../types.ts';
import { readArguments, USAGE, UsageError } from './arguments.ts';
import type { Made, RecordingJob, Stretch } from './record-thread.ts';

/**
 * Records a thread makes before it asks for more: five minutes. A stretch needs a few seconds of
 * signal from before its start, which the thread before it also made, so short stretches would
 * make much of the night twice.
 */
const STRETCH = 300;

/** Writes every record of a recording, in order, from this thread. */
function writeAlone(file: number, recording: Recording): void {
  for (let index = 0; index < recording.records; index += 1) writeSync(file, recording.record(index));
}

/**
 * Writes every record of a recording with several threads at once. Each takes the next stretch
 * that nobody has, and what it hands back is written at its own place in the file, so the order
 * in which stretches are finished does not matter.
 */
function writeTogether(file: number, recording: Recording, job: RecordingJob, threads: number): Promise<void> {
  const recordBytes = (recording.bytes - recording.header.length) / recording.records;
  return new Promise((resolve, reject) => {
    const workers: Worker[] = [];
    let next = 0;
    let out = 0;
    let over = false;
    const end = (error?: unknown): void => {
      if (over) return;
      over = true;
      for (const worker of workers) void worker.terminate();
      if (error === undefined) resolve();
      else reject(error instanceof Error ? error : new Error(String(error)));
    };
    const give = (worker: Worker): void => {
      if (next >= recording.records) return;
      const stretch: Stretch = { from: next, to: Math.min(recording.records, next + STRETCH) };
      next = stretch.to;
      out += 1;
      worker.postMessage(stretch);
    };
    for (let i = 0; i < threads; i += 1) {
      const worker = new Worker(new URL('./record-thread.ts', import.meta.url), { workerData: job });
      workers.push(worker);
      worker.on('error', end);
      worker.on('message', ({ from, bytes }: Made) => {
        if (over) return;
        try {
          writeSync(file, bytes, 0, bytes.length, recording.header.length + from * recordBytes);
        } catch (error) {
          end(error);
          return;
        }
        out -= 1;
        give(worker);
        if (out === 0) end();
      });
      give(worker);
    }
  });
}

try {
  const read = readArguments(process.argv.slice(2));
  if (read === 'help') {
    console.log(USAGE);
  } else {
    const device = deviceById(read.device);
    const config: NightConfig = {
      seed: read.seed,
      sleeper: averageSleeper(read.age, read.sex, read.seed),
      night: {
        bedtime: '23:00',
        alarm: '07:00',
        sleepDebtHours: 0,
        startingPosition: 'back',
        room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
      },
      conditions: [],
      substances: [],
      events: read.sounds.map(({ at, loudnessDb }) => ({ kind: 'sound' as const, at, loudnessDb }))
    };
    const began = performance.now();
    const night = createNight(config);
    const truthPath = read.out.replace(/\.(edf|bdf)$/i, '.truth.json');
    writeFileSync(truthPath, `${JSON.stringify(truthOf(night))}\n`);
    if (read.evidence) writeFileSync(read.out.replace(/\.(edf|bdf)$/i, '.evidence.json'), `${JSON.stringify(evidenceOf(night))}\n`);

    if (read.signals) {
      const job: RecordingJob = {
        config,
        lens: { device: device.id, fit: fitFor(config.sleeper.headCircumferenceCm), room: config.night.room },
        options: { format: /\.bdf$/i.test(read.out) ? 'bdf' : 'edf', ...(read.channels ? { channels: read.channels } : {}) }
      };
      const recording = recordNight(night, job.lens, job.options);
      const threads = Math.min(read.threads ?? Math.min(8, availableParallelism()), Math.ceil(recording.records / STRETCH));
      const file = openSync(read.out, 'w');
      try {
        writeSync(file, recording.header);
        if (threads > 1) await writeTogether(file, recording, job, threads);
        else writeAlone(file, recording);
      } finally {
        closeSync(file);
      }
      const megabytes = (recording.bytes / 1048576).toFixed(1);
      console.log(`${read.out}: ${recording.channels.length} channels of ${device.name}, ${night.duration / 3600} hours, ${megabytes} MB.`);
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
