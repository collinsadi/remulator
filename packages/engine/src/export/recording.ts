// A night as a recording file: what one device recorded, in EDF+ or BDF+, with the hypnogram and
// the scored events as annotations. The bytes are made a record at a time and handed back, so the
// same code writes a file from Node and offers a download in a browser.

import { clockHours } from '../core/time.ts';
import { deviceById } from '../devices.ts';
import {
  createEdfWriter,
  sleepStageAnnotations,
  type EdfAnnotation,
  type EdfDateTime,
  type EdfFormat,
  type EdfSignal
} from '../edf/edf.ts';
import type { Channel } from '../lens/device.ts';
import type { EngineNight } from '../night.ts';
import { HEARD, POSITIONS } from '../score/drivers.ts';
import { STAGE_NAMES } from '../score/labels.ts';
import type { Lens } from '../types.ts';
import { MODEL_VERSION } from '../version.ts';

export interface RecordingOptions {
  format?: EdfFormat;
  /** The channels to write, by their labels. Left out, all of the device's. */
  channels?: readonly string[];
  /** The calendar day of lights-out. A night has a time of day but no date of its own. */
  date?: { year: number; month: number; day: number };
}

export interface Recording {
  /** The channels written, in order. */
  readonly channels: readonly Channel[];
  readonly header: Uint8Array;
  /** One-second records in the file. */
  readonly records: number;
  readonly bytes: number;
  /** The bytes of record `index`. Records can be made in any order. */
  record(index: number): Uint8Array;
}

const prefilter = (channel: Channel, mainsHz: number): string =>
  [
    channel.highPassHz !== undefined ? `HP:${channel.highPassHz}Hz` : '',
    channel.lowPassHz !== undefined ? `LP:${channel.lowPassHz}Hz` : '',
    channel.notch ? `N:${mainsHz}Hz` : ''
  ]
    .filter(Boolean)
    .join(' ');

/** What a scorer would write beside the traces: stages, lights, arousals, changes of position, cues. */
export function annotationsOf(night: EngineNight): EdfAnnotation[] {
  const { score } = night;
  const run = score.drivers;
  const list: EdfAnnotation[] = [
    { onset: 0, text: 'Lights off' },
    ...sleepStageAnnotations(Array.from(score.labels.stages, (s) => STAGE_NAMES[s]!))
  ];
  for (let i = 0; i < run.arousals.count; i += 1) {
    if (!score.labels.arousalScored[i]) continue;
    list.push({ onset: run.arousals.columns.start[i]!, duration: run.arousals.columns.duration[i]!, text: 'Arousal' });
  }
  for (let i = 0; i < run.moves.count; i += 1) {
    const to = run.moves.columns.to[i]!;
    if (to !== run.moves.columns.from[i]) list.push({ onset: run.moves.columns.start[i]!, text: `Body position: ${POSITIONS[to]}` });
  }
  for (let i = 0; i < run.sounds.count; i += 1) {
    const awake = run.sounds.columns.outcome[i] === HEARD.awake;
    list.push({
      onset: run.sounds.columns.at[i]!,
      text: `Sound ${Math.round(run.sounds.columns.loudness[i]!)} dB${awake ? ' (awake)' : ''}`
    });
  }
  list.push({ onset: night.duration - 0.001, text: 'Lights on' });
  return list;
}

export function recordNight(night: EngineNight, lens: Lens, options: RecordingOptions = {}): Recording {
  const device = deviceById(lens.device);
  const wanted = options.channels;
  if (wanted) {
    const unknown = wanted.filter((label) => !device.channels.some((channel) => channel.label === label));
    if (unknown.length) throw new RangeError(`${device.name} has no channel called ${unknown.join(', ')}.`);
  }
  const picked = device.channels
    .map((channel, index) => ({ channel, index }))
    .filter(({ channel }) => !wanted || wanted.includes(channel.label));
  if (picked.length === 0) throw new RangeError('A recording needs at least one channel.');

  const { sleeper } = night.config;
  const day = options.date ?? { year: 2026, month: 1, day: 1 };
  const bedtime = Math.round(clockHours(night.config.night.bedtime) * 60);
  const start: EdfDateTime = { ...day, hour: Math.floor(bedtime / 60), minute: bedtime % 60, second: 0 };

  const signals: EdfSignal[] = picked.map(({ channel }) => ({
    label: channel.fileLabel,
    transducer: channel.transducer,
    unit: channel.unit,
    physicalMin: channel.range[0],
    physicalMax: channel.range[1],
    prefilter: prefilter(channel, lens.room.mainsHz),
    samplesPerRecord: channel.rate
  }));

  const writer = createEdfWriter({
    format: options.format ?? 'edf',
    patient: { code: `seed-${night.config.seed}`, sex: sleeper.sex === 'female' ? 'F' : 'M', name: 'Simulated sleeper' },
    // The field holds 80 characters in all, so the device goes in by its short id.
    recording: { start, admin: 'Remulator', technician: 'Simulated', equipment: `${device.id} model ${MODEL_VERSION}` },
    signals,
    records: night.duration,
    annotations: annotationsOf(night)
  });
  if (writer.leftOver.length > 0) throw new Error(`${writer.leftOver.length} annotations found no room in the file.`);

  const deviceLens = night.lensFor(lens);
  function record(index: number): Uint8Array {
    const block = deviceLens.block(Math.floor(index / 4));
    const within = index % 4;
    return writer.record(
      index,
      picked.map(({ channel, index: c }) => block[c]!.subarray(within * channel.rate, (within + 1) * channel.rate))
    );
  }

  return {
    channels: picked.map(({ channel }) => channel),
    header: writer.header,
    records: night.duration,
    bytes: writer.header.length + night.duration * writer.bytesPerRecord,
    record
  };
}
