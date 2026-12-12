// A rat's recording as a file: EDF+, one record a second, from lights-on, with the turns of the
// light marked in it. Stages are not written: a laboratory's scorer writes them, and what the
// simulator knows of the rat's states is kept apart, in its truth.

import { createEdfWriter, type EdfAnnotation, type EdfDate, type EdfSignal } from '../edf/edf.ts';
import { day as dayParams } from '../params/rat.ts';
import { MODEL_VERSION } from '../version.ts';
import type { RatRecording } from './implant.ts';
import { RAT_BLOCK } from './signals.ts';

export interface RatFileOptions {
  /** The time of day of lights-on, in minutes after midnight. 07:00 unless said. */
  lightsOn?: number;
  /** The day the recording starts. 1 January 2026 unless said. */
  date?: EdfDate;
}

export interface RatFile {
  readonly header: Uint8Array;
  /** One record a second. */
  readonly records: number;
  readonly bytes: number;
  /** The bytes of record `index`, counted from 0. */
  record(index: number): Uint8Array;
}

/** The recording as an EDF+ file, record by record. */
export function ratFile(recording: RatRecording, options: RatFileOptions = {}): RatFile {
  const { implant, signals } = recording;
  const lightsOn = options.lightsOn ?? 7 * 60;
  const date = options.date ?? { year: 2026, month: 1, day: 1 };
  const records = signals.day.seconds;
  const edfSignals: EdfSignal[] = implant.channels.map((channel) => ({
    label: channel.label,
    transducer: channel.transducer,
    unit: 'uV',
    physicalMin: -channel.range,
    physicalMax: channel.range,
    prefilter: `HP:${channel.highPassHz}Hz LP:${channel.lowPassHz}Hz`,
    samplesPerRecord: implant.rate
  }));
  const annotations: EdfAnnotation[] = [];
  for (let t = 0; t < records; t += 24 * 3600) {
    annotations.push({ onset: t, text: 'Lights on' });
    const off = t + dayParams.lightHours * 3600;
    if (off < records) annotations.push({ onset: off, text: 'Lights off' });
  }
  const writer = createEdfWriter({
    format: 'edf',
    patient: { code: `rat-seed-${signals.day.seed}`, sex: 'M', name: 'Simulated rat' },
    recording: {
      start: { ...date, hour: Math.floor(lightsOn / 60), minute: lightsOn % 60, second: 0 },
      admin: 'Remulator',
      technician: 'Simulated',
      equipment: `${implant.id} model ${MODEL_VERSION}`
    },
    signals: edfSignals,
    records,
    annotations
  });
  if (writer.leftOver.length > 0) throw new Error(`${writer.leftOver.length} annotations found no room in the file.`);

  const perBlock = RAT_BLOCK / implant.rate;
  function record(index: number): Uint8Array {
    const block = recording.block(Math.floor(index / perBlock));
    const within = index % perBlock;
    return writer.record(
      index,
      block.map((samples) => samples.subarray(within * implant.rate, (within + 1) * implant.rate))
    );
  }

  return { header: writer.header, records, bytes: writer.header.length + records * writer.bytesPerRecord, record };
}
