// A device as a file of data. The file says what the lens needs to know of a device, and where
// each figure in it was found: read in the maker's own pages, taken from a second hand, or a
// stand-in of the usual kind where nothing is published. Adding a device is adding a file.
//
// A file is checked as it is read, and refused with every fault it has in one message, since a
// file can come from anyone.

import { SITE_NAMES } from '../head/sites.ts';
import { FS } from '../synth/background.ts';
import {
  LIGHTS,
  OPTIC_PLACES,
  SENSOR_KINDS,
  SENSOR_STREAMS,
  type Light,
  type OpticPlace,
  type Sensor,
  type SensorKind,
  type SensorStreamId
} from '../sensors/sensor.ts';
import type { Channel, ChannelKind, Cue, Device, ElectrodeType } from './device.ts';

/** How a figure is known. */
export type FactStatus =
  /** The source was opened and says so. */
  | 'read'
  /** From a second hand: a review, a paper that cites it, a search result. */
  | 'secondary'
  /** Nothing is published. The value is of the usual kind for such a device. */
  | 'stand-in'
  /** Nothing is published, and the file leaves the value empty. */
  | 'not-published';

/** What is known of some of a device's figures, and from where. */
export interface DeviceFact {
  /** What it is about, in a few words. */
  about: string;
  /** The parts of the description it covers: see `TOPICS`. */
  covers: string[];
  /** What is known, in a sentence or two. */
  says: string;
  /** Where it was found. A stand-in has no source. */
  source?: string;
  url?: string;
  status: FactStatus;
}

/** The parts of a description that must each be covered by a fact. */
export const TOPICS = [
  'sites',
  'rate',
  'range',
  'filters',
  'noise',
  'electrode',
  'input-impedance',
  'when-off',
  'converter',
  'link',
  'clock',
  'battery',
  'cues'
] as const;

/** The parts of a description that a device's sensors add, each to be covered where the device has them. */
export const SENSOR_TOPICS = ['motion', 'optics'] as const;

/** A channel as a file gives it: any part may be left to the device's defaults or to a group. */
type ChannelPart = Partial<Channel> & {
  /** What goes before the label in a file where no label for the file is given: "EEG" unless said. */
  filePrefix?: string;
  /** The group of the file whose settings the channel takes. */
  group?: string;
};

export interface DeviceFile {
  schema: 1;
  id: string;
  name: string;
  /** What the device is, in a line. */
  about: string;
  /** The device on sale whose layout it follows. Shown only where product names are. */
  layoutAs?: { maker: string; product: string };
  electrode: ElectrodeType;
  whenOff: 'rail' | 'flat';
  inputImpedanceMohm: number | null;
  mainsMicrovolts: number;
  driftMicrovolts: number;
  converter: { internalHz: number } | null;
  link: { packetSamples: number; burstsPerHour: number; burstSeconds: number } | null;
  clockPpm: number | null;
  batteryHours: number | null;
  /** What the device itself can give the sleeper as a cue: light, sound, vibration. */
  cues: Cue[];
  /** What every channel has unless it says otherwise. */
  defaults?: ChannelPart;
  /** Named settings for a device whose channels are of several sorts. */
  groups?: Record<string, ChannelPart>;
  channels: (ChannelPart & { label: string })[];
  /** What else the device carries, stream by stream: a stream's settings hold for each of its sensors unless the sensor says otherwise. */
  sensors?: SensorStreamPart[];
  facts: DeviceFact[];
}

/** A sensor as a file gives it: any part may be left to its stream. */
type SensorPart = Partial<Omit<Sensor, 'stream' | 'rate'>> & { label: string };

/** A stream of sensors as a file gives it. */
interface SensorStreamPart extends Partial<Omit<Sensor, 'label' | 'fileLabel' | 'axis' | 'place' | 'light'>> {
  stream: SensorStreamId;
  rate: number;
  channels: SensorPart[];
}

const ELECTRODES: readonly ElectrodeType[] = ['gel-cup', 'hydrogel', 'saline-felt', 'dry-fabric', 'dry-pins'];
const KINDS: readonly ChannelKind[] = ['head', 'muscle', 'heart', 'airflow', 'nasal-pressure', 'effort', 'oximetry', 'snore', 'position'];
const STATUSES: readonly FactStatus[] = ['read', 'secondary', 'stand-in', 'not-published'];
const CUES: readonly Cue[] = ['light', 'sound', 'vibration'];
const TOP = [
  'schema',
  'id',
  'name',
  'about',
  'layoutAs',
  'electrode',
  'whenOff',
  'inputImpedanceMohm',
  'mainsMicrovolts',
  'driftMicrovolts',
  'converter',
  'link',
  'clockPpm',
  'batteryHours',
  'cues',
  'defaults',
  'groups',
  'channels',
  'sensors',
  'facts'
];
const SENSOR_STREAM = ['stream', 'rate', 'kind', 'unit', 'noise', 'range', 'step', 'transducer', 'channels'];
const SENSOR = ['label', 'fileLabel', 'kind', 'axis', 'place', 'light', 'unit', 'noise', 'range', 'step', 'transducer'];
/** The kinds of sensor each stream holds. */
const HOLDS: Record<SensorStreamId, readonly SensorKind[]> = {
  motion: ['acceleration', 'rotation', 'magnetic'],
  optics: ['optical'],
  battery: ['battery']
};
const CHANNEL = [
  'label',
  'fileLabel',
  'filePrefix',
  'group',
  'kind',
  'plus',
  'minus',
  'muscle',
  'belt',
  'rate',
  'unit',
  'highPassHz',
  'lowPassHz',
  'notch',
  'noise',
  'range',
  'step',
  'transducer'
];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isText = (value: unknown, most: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= most;
const isPlace = (value: unknown): boolean => value === 'E1' || value === 'E2' || (SITE_NAMES as readonly unknown[]).includes(value);

/**
 * The device a file describes. A file with faults is refused, with all of them named.
 */
export function deviceFromFile(data: unknown): Device {
  const faults: string[] = [];
  const fault = (sentence: string): void => void faults.push(sentence);
  if (!isObject(data)) throw new RangeError('A device file holds one object.');
  const file = data;
  const id = isText(file.id, 32) && /^[a-z0-9][a-z0-9-]*$/.test(file.id) ? file.id : '';
  if (!id) fault('"id" must be up to 32 lower-case letters, digits and hyphens.');
  if (file.schema !== 1) fault('"schema" must be 1.');
  for (const key of Object.keys(file)) if (!TOP.includes(key)) fault(`"${key}" is not a part of a device file.`);
  if (!isText(file.name, 60)) fault('"name" must be a name of up to 60 characters.');
  if (!isText(file.about, 240)) fault('"about" must say what the device is, in up to 240 characters.');
  if (file.layoutAs !== undefined && !(isObject(file.layoutAs) && isText(file.layoutAs.maker, 60) && isText(file.layoutAs.product, 60))) {
    fault('"layoutAs" must name a maker and a product.');
  }
  if (!ELECTRODES.includes(file.electrode as ElectrodeType)) fault(`"electrode" must be one of ${ELECTRODES.join(', ')}.`);
  if (file.whenOff !== 'rail' && file.whenOff !== 'flat') fault('"whenOff" must be rail or flat.');
  if (!(file.inputImpedanceMohm === null || (isNumber(file.inputImpedanceMohm) && file.inputImpedanceMohm > 0))) {
    fault('"inputImpedanceMohm" must be a number above 0, or null where none is published.');
  }
  for (const key of ['mainsMicrovolts', 'driftMicrovolts']) {
    if (!(isNumber(file[key]) && (file[key] as number) >= 0)) fault(`"${key}" must be a number of 0 or more.`);
  }
  if (!(file.converter === null || (isObject(file.converter) && isNumber(file.converter.internalHz) && file.converter.internalHz >= FS))) {
    fault(`"converter" must be null, or give "internalHz" of ${FS} or more.`);
  }
  const link = file.link;
  if (!(
    link === null ||
    (isObject(link) &&
      Number.isInteger(link.packetSamples) &&
      (link.packetSamples as number) >= 1 &&
      isNumber(link.burstsPerHour) &&
      link.burstsPerHour >= 0 &&
      isNumber(link.burstSeconds) &&
      link.burstSeconds > 0 &&
      link.burstSeconds <= 2)
  )) {
    fault('"link" must be null, or give "packetSamples" (a whole number), "burstsPerHour" and "burstSeconds" (up to 2).');
  }
  if (!(file.clockPpm === null || (isNumber(file.clockPpm) && file.clockPpm > 0 && file.clockPpm <= 500))) {
    fault('"clockPpm" must be null, or a number above 0 and up to 500.');
  }
  if (!(file.batteryHours === null || (isNumber(file.batteryHours) && file.batteryHours > 0))) {
    fault('"batteryHours" must be null, or a number above 0.');
  }
  if (!(Array.isArray(file.cues) && file.cues.every((cue) => CUES.includes(cue as Cue)))) {
    fault(`"cues" must list what the device can give as a cue, of ${CUES.join(', ')}: an empty list for none.`);
  }

  // ---------------------------------------------------------------- the channels

  const defaults = isObject(file.defaults) ? file.defaults : {};
  if (file.defaults !== undefined && !isObject(file.defaults)) fault('"defaults" must be an object.');
  const groups = isObject(file.groups) ? file.groups : {};
  if (file.groups !== undefined && !isObject(file.groups)) fault('"groups" must be an object.');
  for (const [name, part] of [
    ['defaults', defaults] as const,
    ...Object.entries(groups).map(([name, part]) => [`group "${name}"`, part] as const)
  ]) {
    if (!isObject(part)) fault(`${name} must be an object.`);
    else
      for (const key of Object.keys(part))
        if (!CHANNEL.includes(key) || key === 'label' || key === 'group') fault(`${name}: "${key}" is not a setting of a channel.`);
  }

  const channels: Channel[] = [];
  const given = Array.isArray(file.channels) ? file.channels : [];
  if (given.length === 0) fault('"channels" must list at least one channel.');
  given.forEach((entry: unknown, index) => {
    if (!isObject(entry) || !isText(entry.label, 24)) return fault(`Channel ${index + 1} needs a "label" of up to 24 characters.`);
    const at = `Channel ${entry.label}`;
    for (const key of Object.keys(entry)) if (!CHANNEL.includes(key)) fault(`${at}: "${key}" is not a setting of a channel.`);
    let group: Record<string, unknown> = {};
    if (entry.group !== undefined) {
      const found = groups[entry.group as string];
      if (isObject(found)) group = found;
      else fault(`${at}: there is no group "${String(entry.group)}".`);
    }
    const merged: Record<string, unknown> = { ...defaults, ...group, ...entry };
    const kind = merged.kind as ChannelKind;
    if (!KINDS.includes(kind)) return fault(`${at}: "kind" must be one of ${KINDS.join(', ')}.`);
    const prefix = merged.filePrefix ?? 'EEG';
    const fileLabel = merged.fileLabel ?? (kind === 'head' ? `${String(prefix)} ${entry.label}`.slice(0, 16) : undefined);
    if (!isText(fileLabel, 16)) fault(`${at}: "fileLabel", its name in a file, must be given and hold up to 16 characters.`);
    if (kind === 'head') {
      if (!isPlace(merged.plus) || !isPlace(merged.minus))
        fault(`${at}: "plus" and "minus" must each be a site of the 10-5 system, or E1 or E2.`);
      else if (merged.plus === merged.minus) fault(`${at}: "plus" and "minus" are the same place.`);
    }
    if (kind === 'muscle' && !['chin', 'left-leg', 'right-leg'].includes(merged.muscle as string)) {
      fault(`${at}: "muscle" must be chin, left-leg or right-leg.`);
    }
    if (kind === 'effort' && merged.belt !== 'chest' && merged.belt !== 'abdomen') fault(`${at}: "belt" must be chest or abdomen.`);
    const rate = merged.rate;
    if (!(isNumber(rate) && rate > 0 && rate <= FS && Number.isInteger(rate * 4))) {
      fault(`${at}: "rate" must be above 0 and up to ${FS}, with a whole number of samples in four seconds.`);
    }
    if (typeof merged.unit !== 'string' || merged.unit.length > 8) fault(`${at}: "unit" must be a unit of up to 8 characters.`);
    for (const key of ['highPassHz', 'lowPassHz', 'step']) {
      if (merged[key] !== undefined && !(isNumber(merged[key]) && (merged[key] as number) > 0))
        fault(`${at}: "${key}" must be a number above 0.`);
    }
    if (isNumber(merged.highPassHz) && isNumber(merged.lowPassHz) && merged.highPassHz >= merged.lowPassHz) {
      fault(`${at}: "highPassHz" must lie under "lowPassHz".`);
    }
    if (merged.notch !== undefined && typeof merged.notch !== 'boolean') fault(`${at}: "notch" must be true or false.`);
    if (!(isNumber(merged.noise) && merged.noise >= 0)) fault(`${at}: "noise" must be a number of 0 or more.`);
    const range = merged.range;
    if (!(Array.isArray(range) && range.length === 2 && isNumber(range[0]) && isNumber(range[1]) && range[0] < range[1])) {
      fault(`${at}: "range" must be the lowest and the highest value the device holds.`);
    }
    if (!isText(merged.transducer, 80)) fault(`${at}: "transducer" must name the sensor, in up to 80 characters.`);
    const channel: Record<string, unknown> = { ...merged, fileLabel };
    delete channel.filePrefix;
    delete channel.group;
    channels.push(channel as unknown as Channel);
  });
  // ---------------------------------------------------------------- the other sensors

  const sensors: Sensor[] = [];
  const streamsGiven = file.sensors === undefined ? [] : Array.isArray(file.sensors) ? file.sensors : null;
  if (streamsGiven === null) fault('"sensors" must list streams of sensors.');
  const streamIds = new Set<string>();
  (streamsGiven ?? []).forEach((entry: unknown, index) => {
    if (!isObject(entry) || !SENSOR_STREAMS.includes(entry.stream as SensorStreamId)) {
      return fault(`Sensor stream ${index + 1} must name its "stream", one of ${SENSOR_STREAMS.join(', ')}.`);
    }
    const id = entry.stream as SensorStreamId;
    const at = `Sensor stream ${id}`;
    if (streamIds.has(id)) fault(`${at} is given twice.`);
    streamIds.add(id);
    for (const key of Object.keys(entry))
      if (!SENSOR_STREAM.includes(key)) fault(`${at}: "${key}" is not a setting of a stream of sensors.`);
    const rate = entry.rate;
    if (!(Number.isInteger(rate) && (rate as number) >= 1 && (rate as number) <= FS)) {
      fault(`${at}: "rate" must be a whole number of samples a second, from 1 to ${FS}, so that a second of a file holds whole samples.`);
    }
    const members = Array.isArray(entry.channels) ? entry.channels : [];
    if (members.length === 0) fault(`${at}: "channels" must list at least one sensor.`);
    members.forEach((part: unknown, k) => {
      if (!isObject(part) || !isText(part.label, 24)) return fault(`${at}: sensor ${k + 1} needs a "label" of up to 24 characters.`);
      const where = `Sensor ${part.label}`;
      for (const key of Object.keys(part)) if (!SENSOR.includes(key)) fault(`${where}: "${key}" is not a setting of a sensor.`);
      const { channels: _members, ...shared } = entry;
      void _members;
      const merged: Record<string, unknown> = { ...shared, ...part, stream: id, rate };
      const kind = merged.kind as SensorKind;
      if (!SENSOR_KINDS.includes(kind)) return fault(`${where}: "kind" must be one of ${SENSOR_KINDS.join(', ')}.`);
      if (!HOLDS[id].includes(kind)) fault(`${where}: a ${id} stream holds ${HOLDS[id].join(', ')}, not ${kind}.`);
      if ((kind === 'acceleration' || kind === 'rotation' || kind === 'magnetic') && !['x', 'y', 'z'].includes(merged.axis as string)) {
        fault(`${where}: "axis" must be x, y or z.`);
      }
      if (kind === 'optical') {
        if (!OPTIC_PLACES.includes(merged.place as OpticPlace)) fault(`${where}: "place" must be one of ${OPTIC_PLACES.join(', ')}.`);
        if (!LIGHTS.includes(merged.light as Light)) fault(`${where}: "light" must be one of ${LIGHTS.join(', ')}.`);
      }
      const fileLabel = merged.fileLabel ?? part.label;
      if (!isText(fileLabel, 16)) fault(`${where}: "fileLabel", its name in a file, must hold up to 16 characters.`);
      if (typeof merged.unit !== 'string' || merged.unit.length > 8) fault(`${where}: "unit" must be a unit of up to 8 characters.`);
      if (!(isNumber(merged.noise) && merged.noise >= 0)) fault(`${where}: "noise" must be a number of 0 or more.`);
      const span = merged.range;
      if (!(Array.isArray(span) && span.length === 2 && isNumber(span[0]) && isNumber(span[1]) && span[0] < span[1])) {
        fault(`${where}: "range" must be the lowest and the highest value the sensor holds.`);
      }
      if (merged.step !== undefined && !(isNumber(merged.step) && merged.step > 0)) fault(`${where}: "step" must be a number above 0.`);
      if (!isText(merged.transducer, 80)) fault(`${where}: "transducer" must name the sensor, in up to 80 characters.`);
      sensors.push({ ...merged, fileLabel } as unknown as Sensor);
    });
  });

  for (const key of ['label', 'fileLabel'] as const) {
    const seen = new Set<string>();
    for (const channel of [...channels, ...sensors]) {
      if (seen.has(channel[key])) fault(`Two channels share the ${key === 'label' ? 'label' : 'name in a file'} "${channel[key]}".`);
      seen.add(channel[key]);
    }
  }

  // ---------------------------------------------------------------- where the figures come from

  const facts: DeviceFact[] = [];
  const covered = new Set<string>();
  // A device's sensors are parts of its description too, each to be covered where it has them.
  const topics: readonly string[] = [...TOPICS, ...SENSOR_TOPICS.filter((topic) => streamIds.has(topic))];
  const told = Array.isArray(file.facts) ? file.facts : [];
  if (!Array.isArray(file.facts)) fault('"facts" must list where the figures come from.');
  told.forEach((entry: unknown, index) => {
    const at = `Fact ${index + 1}`;
    if (!isObject(entry)) return fault(`${at} must be an object.`);
    if (!isText(entry.about, 60)) fault(`${at}: "about" must say what it is about, in up to 60 characters.`);
    if (!isText(entry.says, 400)) fault(`${at}: "says" must say what is known, in up to 400 characters.`);
    if (!STATUSES.includes(entry.status as FactStatus)) fault(`${at}: "status" must be one of ${STATUSES.join(', ')}.`);
    const covers = Array.isArray(entry.covers) ? entry.covers : [];
    if (covers.length === 0) fault(`${at}: "covers" must name what it covers.`);
    for (const topic of covers) {
      if ((topics as readonly unknown[]).includes(topic)) covered.add(topic as string);
      else fault(`${at}: "${String(topic)}" is not a part of a description. The parts are ${topics.join(', ')}.`);
    }
    const sourced = entry.status === 'read' || entry.status === 'secondary';
    if (sourced && !isText(entry.source, 200))
      fault(`${at}: a figure that was ${entry.status === 'read' ? 'read' : 'found at second hand'} needs a "source".`);
    if (entry.url !== undefined && !(typeof entry.url === 'string' && /^https:\/\//.test(entry.url)))
      fault(`${at}: "url" must begin with https://.`);
    facts.push(entry as unknown as DeviceFact);
  });
  for (const topic of topics)
    if (!covered.has(topic)) fault(`No fact covers "${topic}": every figure needs its source, or to be called a stand-in.`);

  if (faults.length > 0) {
    throw new RangeError(
      `Device file${id ? ` "${id}"` : ''} has ${faults.length === 1 ? 'a fault' : `${faults.length} faults`}:\n${faults.map((one) => `  ${one}`).join('\n')}`
    );
  }

  const valid = file as unknown as DeviceFile;
  const device: Device = {
    id: valid.id,
    name: valid.name,
    about: valid.about,
    channels,
    electrode: valid.electrode,
    whenOff: valid.whenOff,
    mainsMicrovolts: valid.mainsMicrovolts,
    driftMicrovolts: valid.driftMicrovolts,
    cues: valid.cues,
    facts
  };
  if (valid.layoutAs) device.layoutAs = valid.layoutAs;
  if (valid.inputImpedanceMohm !== null) device.inputImpedanceMohm = valid.inputImpedanceMohm;
  if (valid.converter) device.converter = valid.converter;
  if (valid.link) device.link = valid.link;
  if (valid.clockPpm !== null) device.clockPpm = valid.clockPpm;
  if (valid.batteryHours !== null) device.batteryHours = valid.batteryHours;
  if (sensors.length > 0) device.sensors = sensors;
  return device;
}
