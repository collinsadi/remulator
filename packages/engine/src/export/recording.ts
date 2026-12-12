// A night as a recording file: what one device recorded, in EDF+ or BDF+, with the hypnogram and
// the scored events as annotations. The bytes are made a record at a time and handed back, so the
// same code writes a file from Node and offers a download in a browser.
//
// The file is the device's own. Its samples are counted by the device's clock, which runs a
// little fast or slow, and it ends when the battery does. Asked to, it holds the device's other
// sensors too, after its channels: as BDF+ unless asked otherwise, where a sensor's steps need
// more than the 16 bits of EDF+. The annotations are the scorer's, by
// the clock of the night: over eight hours the two drift apart by up to half a second, as a
// band's file and a laboratory's do.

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
import { bitsFor, type Sensor } from '../sensors/sensor.ts';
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
  /** True to leave out all that a scorer would write, for a night to be scored blind: the file then notes the lights, and a battery that ran out. */
  blind?: boolean;
  /** True to write the device's other sensors after its channels: motion, light, battery. */
  sensors?: boolean;
}

export interface Recording {
  /** The channels written, in order. */
  readonly channels: readonly Channel[];
  /** The sensors written after them, in order: none unless asked for. */
  readonly sensors: readonly Sensor[];
  /** EDF+ or BDF+. */
  readonly format: EdfFormat;
  /** The lens the file was recorded through: the device as worn, counted by its own clock. */
  readonly lens: Lens;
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

/** The format a recording of these sensors needs: BDF+ where any of them needs more than 16 bits. */
export const formatFor = (sensors: readonly Sensor[]): EdfFormat => (sensors.some((sensor) => bitsFor(sensor) > 16) ? 'bdf' : 'edf');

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
  const sensors = options.sensors ? (device.sensors ?? []) : [];
  const format = options.format ?? formatFor(sensors);
  const fine = sensors.find((sensor) => bitsFor(sensor) > 16);
  if (format === 'edf' && fine) {
    throw new RangeError(`${device.name} reads ${fine.label} in ${bitsFor(fine)} bits, and EDF+ keeps 16: write BDF+.`);
  }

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
  for (const sensor of sensors) {
    signals.push({
      label: sensor.fileLabel,
      transducer: sensor.transducer,
      unit: sensor.unit,
      physicalMin: sensor.range[0],
      physicalMax: sensor.range[1],
      prefilter: '',
      samplesPerRecord: sensor.rate
    });
  }

  // The device's own recording: by its clock, to the end of the night or of the battery.
  const own: Lens = { ...lens, clock: 'device' };
  const deviceLens = night.lensFor(own);
  const sensorLens = sensors.length > 0 ? night.sensorsFor(own) : null;
  const { clockPpm, endsAt } = deviceLens.recording;
  const whole = Math.floor(night.duration * (1 + clockPpm * 1e-6));
  const records = Math.max(1, Math.min(whole, Math.floor(endsAt)));
  const noted = options.blind
    ? [
        { onset: 0, text: 'Lights off' },
        { onset: night.duration - 0.001, text: 'Lights on' }
      ]
    : annotationsOf(night);
  const notes = noted.filter((note) => note.onset < records);
  if (records < whole) notes.push({ onset: records - 0.001, text: 'Recording ends: battery empty' });

  const writer = createEdfWriter({
    format,
    patient: { code: `seed-${night.config.seed}`, sex: sleeper.sex === 'female' ? 'F' : 'M', name: 'Simulated sleeper' },
    // The field holds 80 characters in all, so the device goes in by its short id.
    recording: { start, admin: 'Remulator', technician: 'Simulated', equipment: `${device.id} model ${MODEL_VERSION}` },
    signals,
    records,
    annotations: notes
  });
  if (writer.leftOver.length > 0) throw new Error(`${writer.leftOver.length} annotations found no room in the file.`);

  function record(index: number): Uint8Array {
    const block = deviceLens.block(Math.floor(index / 4));
    const within = index % 4;
    const others = sensorLens ? sensorLens.block(Math.floor(index / 4)) : [];
    return writer.record(index, [
      ...picked.map(({ channel, index: c }) => block[c]!.subarray(within * channel.rate, (within + 1) * channel.rate)),
      ...sensors.map((sensor, c) => others[c]!.subarray(within * sensor.rate, (within + 1) * sensor.rate))
    ]);
  }

  return {
    channels: picked.map(({ channel }) => channel),
    sensors,
    format,
    lens: own,
    header: writer.header,
    records,
    bytes: writer.header.length + records * writer.bytesPerRecord,
    record
  };
}
