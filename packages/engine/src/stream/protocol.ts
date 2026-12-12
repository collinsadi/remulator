// What a page and the bridge say to each other, so that a night can be streamed to Lab Streaming
// Layer at a device's own pace. The bridge is a small program on the developer's own computer; the
// page reaches it there over a WebSocket. The bridge keeps time: it asks for samples up to a little
// ahead of its own clock, and the page answers with them. It also passes on a cue asked for by the
// developer's own program, which the page plays to the sleeper.
//
// A text message is a JSON object with a `type`. Samples go as binary messages, each a stretch of
// one stream. Each side refuses a version of this protocol other than its own.

import type { Channel, ChannelKind, Device } from '../lens/device.ts';
import type { SensorKind, SensorStreamId } from '../sensors/sensor.ts';

/** The version of what is said here. It goes up whenever a message changes. */
export const STREAM_PROTOCOL = 1;

/** Where the bridge listens unless it is told otherwise: on this computer, and nowhere else. */
export const BRIDGE_ADDRESS = 'ws://127.0.0.1:5290';

/** The loudest sound a cue may ask for, in decibels: as loud as a sound in a night can be. */
export const LOUDEST_CUE_DB = 130;

/** One channel of a stream. */
export interface StreamChannel {
  label: string;
  unit: string;
  /** What it records, as LSL names it: EEG, EOG, EMG, ECG and so on. */
  type: string;
}

/**
 * A stream: the channels of a device of one kind, rate and unit, which the engine hands over
 * together; or one of the streams of its other sensors, as the device sends them.
 */
export interface StreamDescription {
  /** Unique among the device's streams: EEG, EMG, ECG, Motion and so on. */
  name: string;
  /** What LSL is told the stream holds. */
  type: string;
  /** The kind of the channels, or the stream of the other sensors. */
  kind: ChannelKind | SensorStreamId;
  /** Samples a second. */
  rate: number;
  /** The unit the channels share: empty when they do not, as in a stream of motion's acceleration and turning. */
  unit: string;
  channels: StreamChannel[];
}

/** The device a stream comes from. */
export interface DeviceDescription {
  id: string;
  name: string;
  /** The device on sale whose layout it follows, if any. A bridge asked to can name the streams as that device's are named. */
  layoutAs: { maker: string; product: string } | null;
}

/** What the page says. */
export type PageMessage =
  /**
   * The first thing said: the pairing code the bridge printed, the device and its streams, the
   * second of the night the stream starts at, and the time of day the night's clock shows then.
   */
  | {
      type: 'hello';
      protocol: number;
      code: string;
      device: DeviceDescription;
      streams: StreamDescription[];
      start: number;
      clock: string;
    }
  /** Something that happened so many seconds into the stream: a cue that was played, and what came of it, as JSON. */
  | { type: 'marker'; at: number; text: string }
  /** The stream is over: the night has ended, or the page has stopped. */
  | { type: 'end'; reason: string };

/** A sound for the sleeper, asked for by the developer's own program. */
export interface CueRequest {
  /** The asker's own name for it, given back with what came of it. */
  id: string;
  loudnessDb: number;
}

/** What the bridge says. */
export type BridgeMessage =
  /** The pairing code was right, and the stream begins. `names` are the streams as LSL lists them; `lead` is how far ahead the bridge asks, in seconds. */
  | { type: 'welcome'; protocol: number; bridge: string; lead: number; names: string[] }
  /** Send the samples up to this many seconds into the stream. */
  | { type: 'pull'; until: number }
  /** Play a sound to the sleeper. */
  | ({ type: 'cue' } & CueRequest)
  /** The bridge will not stream. The message is for a person to read. */
  | { type: 'refused'; message: string };

/** What came of a cue: nothing to see, a K-complex, an arousal, an awakening, or a sleeper already awake. */
export type CueOutcome = 'nothing' | 'k-complex' | 'arousal' | 'awakening' | 'awake';

/** What each kind of channel is called in a stream's name, and what LSL is told it records. */
const KINDS: Readonly<Record<ChannelKind, { name: string; type: string }>> = {
  head: { name: 'EEG', type: 'EEG' },
  muscle: { name: 'EMG', type: 'EMG' },
  heart: { name: 'ECG', type: 'ECG' },
  airflow: { name: 'Airflow', type: 'Respiration' },
  'nasal-pressure': { name: 'Pressure', type: 'Respiration' },
  effort: { name: 'Effort', type: 'Respiration' },
  oximetry: { name: 'SpO2', type: 'SpO2' },
  snore: { name: 'Snore', type: 'Snore' },
  position: { name: 'Position', type: 'Position' }
};

/** What each stream of a device's other sensors is called, and what LSL is told it holds. */
const SENSOR_STREAMS: Readonly<Record<SensorStreamId, { name: string; type: string }>> = {
  motion: { name: 'Motion', type: 'Motion' },
  optics: { name: 'Optics', type: 'PPG' },
  battery: { name: 'Battery', type: 'Battery' }
};

/** What each of the other sensors records, as programs that read such bands name it. */
const SENSOR_TYPES: Readonly<Record<SensorKind, string>> = {
  acceleration: 'ACC',
  rotation: 'GYRO',
  magnetic: 'MAG',
  optical: 'PPG',
  battery: 'Battery'
};

/** What one channel records. A channel on the head that listens beside an eye records the eyes. */
function typeOf(channel: Channel): string {
  if (channel.kind !== 'head') return KINDS[channel.kind].type;
  const atAnEye = [channel.plus, channel.minus].some((place) => place === 'E1' || place === 'E2');
  return atAnEye ? 'EOG' : 'EEG';
}

/** The stream a block of signals holds for a description: the engine names it by its kind, or by the sensors' stream. */
export const sameStream = (stream: { name: string; rate: number; unit: string }, description: StreamDescription): boolean =>
  stream.name === description.kind && stream.rate === description.rate && stream.unit === description.unit;

/**
 * A device's streams, in the order the engine hands them over: its channels of one kind, rate and
 * unit together; then its other sensors, a stream for each of the device's own.
 */
export function streamsOf(device: Device): StreamDescription[] {
  const streams = new Map<string, StreamDescription>();
  for (const channel of device.channels) {
    const key = `${channel.kind} ${channel.rate} ${channel.unit}`;
    let stream = streams.get(key);
    if (!stream) {
      const { name, type } = KINDS[channel.kind];
      stream = { name, type, kind: channel.kind, rate: channel.rate, unit: channel.unit, channels: [] };
      streams.set(key, stream);
    }
    stream.channels.push({ label: channel.label, unit: channel.unit, type: typeOf(channel) });
  }
  const all = [...streams.values()];
  // Two streams of one kind are told apart by their rate, and two at one rate by their unit.
  const named = all.map((stream) => {
    const twins = all.filter((other) => other.name === stream.name);
    if (twins.length === 1) return stream.name;
    return twins.filter((other) => other.rate === stream.rate).length === 1
      ? `${stream.name} ${stream.rate} Hz`
      : `${stream.name} ${stream.rate} Hz ${stream.unit}`;
  });
  const others = new Map<SensorStreamId, StreamDescription>();
  for (const sensor of device.sensors ?? []) {
    const stream = others.get(sensor.stream);
    const channel = { label: sensor.label, unit: sensor.unit, type: SENSOR_TYPES[sensor.kind] };
    if (!stream) {
      const { name, type } = SENSOR_STREAMS[sensor.stream];
      others.set(sensor.stream, { name, type, kind: sensor.stream, rate: sensor.rate, unit: sensor.unit, channels: [channel] });
      continue;
    }
    if (stream.unit !== sensor.unit) stream.unit = '';
    stream.channels.push(channel);
  }
  return [...all.map((stream, index) => ({ ...stream, name: named[index]! })), ...others.values()];
}

/** The device, as the hello describes it. */
export const deviceDescription = (device: Device): DeviceDescription => ({
  id: device.id,
  name: device.name,
  layoutAs: device.layoutAs ?? null
});

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads what the bridge said. A message of a kind this page does not know is null, for a newer
 * bridge may say more than this one knows. A message that cannot be read is a RangeError.
 */
export function readBridgeMessage(text: string): BridgeMessage | null {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    throw new RangeError('The bridge said something that is not JSON.');
  }
  if (!isRecord(read) || typeof read.type !== 'string') throw new RangeError('The bridge said something with no type.');
  const wrong = (): never => {
    throw new RangeError(`The bridge said "${read.type as string}" in a form this page cannot read.`);
  };
  switch (read.type) {
    case 'welcome': {
      const { protocol, bridge, lead, names } = read;
      if (typeof protocol !== 'number' || typeof bridge !== 'string' || typeof lead !== 'number' || !(lead > 0)) return wrong();
      if (!Array.isArray(names) || !names.every((name) => typeof name === 'string')) return wrong();
      return { type: 'welcome', protocol, bridge, lead, names: names as string[] };
    }
    case 'pull':
      if (typeof read.until !== 'number' || !Number.isFinite(read.until) || read.until < 0) return wrong();
      return { type: 'pull', until: read.until };
    case 'cue': {
      const { id, loudnessDb } = read;
      if (typeof id !== 'string' || id.length > 64) return wrong();
      if (typeof loudnessDb !== 'number' || !(loudnessDb >= 0 && loudnessDb <= LOUDEST_CUE_DB)) return wrong();
      return { type: 'cue', id, loudnessDb };
    }
    case 'refused':
      if (typeof read.message !== 'string') return wrong();
      return { type: 'refused', message: read.message };
    default:
      return null;
  }
}

/** What came of a cue played at a second of the night, as a marker's text: JSON for the developer's program to read. */
export const cueMarker = (cue: CueRequest, at: number, outcome: CueOutcome): string =>
  JSON.stringify({ cue: 'sound', id: cue.id, loudnessDb: cue.loudnessDb, at, outcome });

/** The bytes before the samples of a binary message. */
export const BLOCK_HEADER_BYTES = 16;
/** What a binary message holds: only samples, so far. */
const SAMPLES = 1;

/**
 * A stretch of one stream as a binary message, little-endian: one byte that says it holds samples,
 * one for the stream's place in the hello's list, two for the number of channels, four for the
 * number of samples, and eight for the index in the stream of the first, as a double; then each
 * sample in turn, every channel of it, as a 32-bit float. Samples `from` up to `to` of `data` go.
 */
export function encodeBlock(stream: number, first: number, data: readonly Float32Array[], from: number, to: number): ArrayBuffer {
  const count = to - from;
  const channels = data.length;
  const buffer = new ArrayBuffer(BLOCK_HEADER_BYTES + 4 * count * channels);
  const view = new DataView(buffer);
  view.setUint8(0, SAMPLES);
  view.setUint8(1, stream);
  view.setUint16(2, channels, true);
  view.setUint32(4, count, true);
  view.setFloat64(8, first, true);
  let at = BLOCK_HEADER_BYTES;
  for (let i = from; i < to; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      view.setFloat32(at, data[c]![i]!, true);
      at += 4;
    }
  }
  return buffer;
}

/** A binary message read back: which stream, the index of its first sample, and each channel's samples. */
export function decodeBlock(buffer: ArrayBuffer): { stream: number; first: number; channels: Float32Array[] } {
  if (buffer.byteLength < BLOCK_HEADER_BYTES) throw new RangeError('A block is shorter than its header.');
  const view = new DataView(buffer);
  if (view.getUint8(0) !== SAMPLES) throw new RangeError('A binary message that holds no samples.');
  const channels = view.getUint16(2, true);
  const count = view.getUint32(4, true);
  if (buffer.byteLength !== BLOCK_HEADER_BYTES + 4 * channels * count)
    throw new RangeError('A block whose length is not that of its samples.');
  const data = Array.from({ length: channels }, () => new Float32Array(count));
  let at = BLOCK_HEADER_BYTES;
  for (let i = 0; i < count; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      data[c]![i] = view.getFloat32(at, true);
      at += 4;
    }
  }
  return { stream: view.getUint8(1), first: view.getFloat64(8, true), channels: data };
}
