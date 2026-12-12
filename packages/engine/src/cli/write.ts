// Writing a recording to a file: the header, then every record, made by this thread alone or by
// several threads at once. The night command and the kit both write through it.

import { closeSync, openSync, writeSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Recording } from '../export/recording.ts';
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

/**
 * Writes a recording to a file. Threads each make the same night for themselves, so the job says
 * how to make it; left out, there is one for each core of the machine, up to eight.
 */
export async function writeRecording(path: string, recording: Recording, job: RecordingJob, threads?: number): Promise<void> {
  const many = Math.min(threads ?? Math.min(8, availableParallelism()), Math.ceil(recording.records / STRETCH));
  const file = openSync(path, 'w');
  try {
    writeSync(file, recording.header);
    if (many > 1) await writeTogether(file, recording, job, many);
    else writeAlone(file, recording);
  } finally {
    closeSync(file);
  }
}
