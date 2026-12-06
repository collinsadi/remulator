// One of the threads that make a recording together. Each works out the same night for itself,
// which takes a tenth of a second, and then makes whichever stretches of one-second records it is
// asked for. A record depends only on the night and on its own place in it, so stretches made in
// any order, by any thread, are the bytes that one thread would have written.

import { parentPort, workerData } from 'node:worker_threads';
import { addDevice } from '../devices.ts';
import { recordNight, type RecordingOptions } from '../export/recording.ts';
import { createNight } from '../night.ts';
import type { Lens, NightConfig } from '../types.ts';

/** What every thread is started with: enough to make the same recording. */
export interface RecordingJob {
  /** The file of a device that is not among the engine's own, as it was read. */
  deviceFile?: unknown;
  config: NightConfig;
  lens: Lens;
  options: RecordingOptions;
}

/** Records to make: from `from` up to, and not including, `to`. */
export interface Stretch {
  from: number;
  to: number;
}

/** What a thread hands back: the bytes of the stretch that began at record `from`. */
export interface Made {
  from: number;
  bytes: Uint8Array<ArrayBuffer>;
}

const port = parentPort;
if (!port) throw new Error('This file runs only as a thread of the night command.');

const job = workerData as RecordingJob;
if (job.deviceFile !== undefined) addDevice(job.deviceFile);
const recording = recordNight(createNight(job.config), job.lens, job.options);
const recordBytes = (recording.bytes - recording.header.length) / recording.records;

port.on('message', ({ from, to }: Stretch) => {
  const bytes = new Uint8Array((to - from) * recordBytes);
  for (let index = from; index < to; index += 1) bytes.set(recording.record(index), (index - from) * recordBytes);
  const made: Made = { from, bytes };
  port.postMessage(made, [bytes.buffer]);
});
