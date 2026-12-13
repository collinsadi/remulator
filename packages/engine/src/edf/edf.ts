// EDF+ and BDF+ files, written one record at a time.
//
// A file is a text header followed by data records. Here every record is one second: the samples
// of each signal for that second, then a block of time-stamped annotations. EDF+ keeps a sample in
// 16 bits and BDF+ in 24; apart from that and the names in the header, the two are the same. The
// file is continuous, so record k starts k seconds after the start.
//
// The writer keeps no state and reads no clock, locale or file. The same input gives the same bytes
// on every machine, and records can be made in any order, or in several places at once. Bytes come
// back as Uint8Array for the caller to store: the header first, then the records in order.
//
//   const writer = createEdfWriter(info);
//   store(writer.header);
//   for (let index = 0; index < info.records; index += 1) store(writer.record(index, secondOfSamples(index)));
//
// Where the format leaves a choice, this is what the writer does.
//
// - Times. An onset or a duration is rounded to the nearest millisecond and written with only the
//   decimals that value needs: 30, 12.5, 0.004.
// - Order. Annotations are sorted by onset, then duration (none first), then text.
// - Place. An annotation goes in the record of the second its onset falls in, or in the first later
//   record with room for it. One that starts before the file goes in the first record, one that
//   starts after it in the last. All of this is settled when the writer is made.
// - Room. Unless the caller sets it, the annotation block of a record is the smallest in which every
//   annotation sits in the record of its own second: see annotationBytesNeeded.
// - Scaling. A physical minimum or maximum is written in plain decimals, with as many digits as fit
//   in the header's eight characters. Samples are scaled with the numbers as written, so a reader
//   recovers exactly the scaling that was used.
// - Text. The header holds printable ASCII only. The text of an annotation is stored as UTF-8 and
//   holds no control character: the format keeps three for its own use, and readers in wide use stop
//   at a line feed although the format allows one.

import { PEOPLE } from '../species.ts';

export type EdfFormat = 'edf' | 'bdf';

export interface EdfSignal {
  /** What is measured and where, such as "EEG F4-M1" or "SaO2". At most 16 characters. */
  label: string;
  /** The sensor, such as "AgAgCl cup electrode". At most 80 characters. */
  transducer: string;
  /** The unit of the physical values, such as "uV", "mV" or "%". At most 8 characters. */
  unit: string;
  /** The physical value stored as the lowest digital value. */
  physicalMin: number;
  /** The physical value stored as the highest digital value. */
  physicalMax: number;
  /** The filters already applied, such as "HP:0.3Hz LP:35Hz N:50Hz". At most 80 characters. */
  prefilter: string;
  /** Samples in each record. A record is one second, so this is the sampling rate in Hz. */
  samplesPerRecord: number;
}

export interface EdfAnnotation {
  /** Seconds from the start of the file. */
  onset: number;
  /** Seconds. Left out for an event that has no length. */
  duration?: number;
  /** What happened. Any text without control characters. */
  text: string;
}

export interface EdfDate {
  year: number;
  /** 1 for January. */
  month: number;
  day: number;
}

export interface EdfDateTime extends EdfDate {
  hour: number;
  minute: number;
  second: number;
}

export interface EdfInfo {
  format: EdfFormat;
  /** Who was recorded. A part left out is written as "X", which the format reads as unknown. */
  patient: { code?: string; sex?: 'F' | 'M'; birthdate?: EdfDate; name?: string };
  /** When and how. The start is local time, in a year from 1985 to 2084. A part left out is written as "X". */
  recording: { start: EdfDateTime; admin?: string; technician?: string; equipment?: string };
  signals: readonly EdfSignal[];
  /** How many one-second records the file will hold. */
  records: number;
  /** Every annotation of the file, in any order. */
  annotations: readonly EdfAnnotation[];
  /**
   * Bytes kept for annotations in each record, rounded up to whole samples. Left out, it is what
   * annotationBytesNeeded returns, so every annotation sits in the record of its own second. Set
   * lower, crowded seconds spill into later records and `leftOver` says what found no room at all.
   */
  annotationBytesPerRecord?: number;
}

export interface EdfWriter {
  /** The whole header, ready to be written first. */
  readonly header: Uint8Array;
  /** The length of every record. */
  readonly bytesPerRecord: number;
  /** The bytes kept for annotations in each record, as used. */
  readonly annotationBytesPerRecord: number;
  /** Annotations that found no room. The file is complete only when this is empty. */
  readonly leftOver: EdfAnnotation[];
  /**
   * The bytes of record `index`, counted from 0. `samples[i]` holds the physical values of signal i
   * for that second. Each is stored as the nearest digital value, a half going up, and a value
   * outside the physical range as the nearest end of it. A NaN or an infinity is refused. The same
   * input always gives the same bytes, in whatever order records are asked for. With `into`, the
   * record is written there and no new bytes are made.
   */
  record(index: number, samples: readonly ArrayLike<number>[], into?: Uint8Array): Uint8Array;
}

export type SleepStage = (typeof PEOPLE)['stages'][number]['name'];

/** The standard annotation text for each sleep stage. */
export const SLEEP_STAGE_TEXT: Readonly<Record<SleepStage, string>> = {
  W: 'Sleep stage W',
  N1: 'Sleep stage N1',
  N2: 'Sleep stage N2',
  N3: 'Sleep stage N3',
  R: 'Sleep stage R'
};

/** The length of a scoring epoch in seconds. */
export const SLEEP_EPOCH_SECONDS = PEOPLE.epoch;

/** The annotations of a hypnogram: one of 30 seconds for each epoch, the first at the start of the file. */
export function sleepStageAnnotations(stages: readonly SleepStage[]): EdfAnnotation[] {
  return stages.map((stage, epoch) => ({
    onset: epoch * SLEEP_EPOCH_SECONDS,
    duration: SLEEP_EPOCH_SECONDS,
    text: SLEEP_STAGE_TEXT[stage]
  }));
}

// ---------------------------------------------------------------------------------------------
// The header

const FORMATS = {
  edf: { name: 'EDF', sampleBytes: 2, digitalMin: -32768, digitalMax: 32767 },
  bdf: { name: 'BDF', sampleBytes: 3, digitalMin: -8388608, digitalMax: 8388607 }
} as const;

/** The header is one block of this many bytes for the file and one for each signal. */
const HEADER_BLOCK = 256;

/** The count of signals has four characters, and the annotation signal is one of them. */
const MOST_SIGNALS = 9998;

/** A count of records, or of samples in a record, has eight characters. */
const MOST_IN_EIGHT = 99999999;

/** The fields of a signal's header, in the order they are stored, with their widths. */
const SIGNAL_FIELDS: readonly (readonly [what: string, width: number])[] = [
  ['The label', 16],
  ['The transducer', 80],
  ['The unit', 8],
  ['The physical minimum', 8],
  ['The physical maximum', 8],
  ['The digital minimum', 8],
  ['The digital maximum', 8],
  ['The prefilter', 80],
  ['The number of samples', 8],
  ['The reserved field', 32]
];

/** Readers take a signal with either label for annotations, whatever the format. */
const ANNOTATION_LABELS: readonly string[] = ['EDF Annotations', 'BDF Annotations'];

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

/** Powers of ten as literals: the power operator is not exact on every machine. */
const TENS = [1, 10, 100, 1000, 10000, 100000, 1000000] as const;

/** What is needed to store the samples of one signal. */
interface SignalPlan {
  label: string;
  /** Samples in a record. */
  count: number;
  /** Where the samples start in a record, in bytes. */
  offset: number;
  /** The physical minimum as written in the header. */
  low: number;
  /** From the physical minimum to the maximum, both as written in the header. */
  span: number;
}

/** A number as written in the header, with the value those characters stand for. */
interface Written {
  text: string;
  value: number;
}

function whole(what: string, value: number, low: number, high: number): number {
  if (!Number.isInteger(value) || value < low || value > high) {
    throw new RangeError(`${what} is a whole number from ${low} to ${high}, not ${value}.`);
  }
  return value;
}

function two(value: number): string {
  return value < 10 ? `0${value}` : `${value}`;
}

function checkDate(what: string, date: EdfDate, firstYear: number, lastYear: number): void {
  const { year, month, day } = date;
  const thirty = month === 4 || month === 6 || month === 9 || month === 11;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = month === 2 ? (leap ? 29 : 28) : thirty ? 30 : 31;
  const isDate = Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day);
  if (!isDate || year < firstYear || year > lastYear || month < 1 || month > 12 || day < 1 || day > days) {
    throw new RangeError(`${what} is a day of the calendar in a year from ${firstYear} to ${lastYear}, not ${year}-${month}-${day}.`);
  }
}

/** A date as 02-AUG-1951. */
function longDate(date: EdfDate): string {
  return `${two(date.day)}-${MONTHS[date.month - 1]!}-${`${date.year}`.padStart(4, '0')}`;
}

/** One part of the patient or recording field: "X" when unknown, and no spaces inside. */
function part(text: string | undefined): string {
  const trimmed = (text ?? '').trim();
  return trimmed === '' ? 'X' : trimmed.replaceAll(' ', '_');
}

/**
 * A number in plain decimals that fit eight characters. `toward` says which neighbour to take when
 * the number has more digits than fit: 0 the nearest, -1 the one below, 1 the one above. Nothing
 * comes back when even the whole part does not fit.
 */
function eightCharacters(value: number, toward: -1 | 0 | 1): Written | undefined {
  const negative = value < 0;
  const size = Math.abs(value);
  if (!(size < 1e8)) return undefined;
  const grow = negative ? -toward : toward;
  for (let decimals = TENS.length - 1; decimals >= 0; decimals -= 1) {
    // The number as a whole count of tenths, hundredths and so on, as many decimals as are tried.
    // When a side is asked for and the count stands for a number on the other side, it moves by one.
    const unit = TENS[decimals]!;
    let count = Math.round(size * unit);
    if (grow > 0 && count / unit < size) count += 1;
    if (grow < 0 && count / unit > size) count -= 1;
    const digits = `${count}`.padStart(decimals + 1, '0');
    const rest = digits.slice(digits.length - decimals).replace(/0+$/, '');
    const sign = negative && count !== 0 ? '-' : '';
    const text = sign + digits.slice(0, digits.length - decimals) + (rest === '' ? '' : `.${rest}`);
    if (text.length <= 8) return { text, value: count === 0 ? 0 : (negative ? -count : count) / unit };
  }
  return undefined;
}

/** The physical minimum and maximum of a signal as the header will show them. They always differ. */
function writtenRange(signal: EdfSignal, digitalSpan: number): { min: Written; max: Written } {
  const { label, physicalMin, physicalMax } = signal;
  if (!Number.isFinite(physicalMin) || !Number.isFinite(physicalMax) || physicalMin === physicalMax) {
    throw new RangeError(`The physical range of "${label}" is two different numbers, not ${physicalMin} and ${physicalMax}.`);
  }
  const halfStep = Math.abs(physicalMax - physicalMin) / digitalSpan / 2;
  const up = physicalMax > physicalMin ? 1 : -1;
  const bound = (what: string, value: number, outward: -1 | 1): Written => {
    // The nearest number that fits may lie inside the range. If that would cost more than half a
    // step of the scale, samples near the end would be cut, so the next number outward is taken.
    const nearest = eightCharacters(value, 0);
    const cut = nearest === undefined ? 0 : (value - nearest.value) * outward;
    const written = cut > halfStep ? eightCharacters(value, outward) : nearest;
    if (written === undefined) {
      throw new RangeError(`The physical ${what} of "${label}" does not fit the eight characters of the header: ${value}.`);
    }
    return written;
  };
  const min = bound('minimum', physicalMin, up === 1 ? -1 : 1);
  const max = bound('maximum', physicalMax, up);
  if (min.value === max.value) {
    throw new RangeError(`The physical range of "${label}" is too narrow to write: ${physicalMin} to ${physicalMax}.`);
  }
  return { min, max };
}

// ---------------------------------------------------------------------------------------------
// Annotations

/** The bytes that give an entry its shape. */
const PLUS = 43;
const MINUS = 45;
const DURATION_FOLLOWS = 21;
const END_OF_PART = 20;
const END_OF_ENTRY = 0;

/** An annotation as it will be stored. */
interface Entry {
  source: EdfAnnotation;
  /** Whole milliseconds from the start of the file. */
  onset: number;
  /** Whole milliseconds, or -1 when there is no duration. */
  duration: number;
  /** The stored form: onset, duration if any, text, and the bytes between and after them. */
  bytes: Uint8Array;
  /** Its place in the caller's list, which settles the order of two that are the same. */
  order: number;
}

/** A number of seconds as whole milliseconds. */
function milliseconds(what: string, seconds: number): number {
  const value = Math.round(seconds * 1000);
  if (!Number.isSafeInteger(value)) throw new RangeError(`${what} is a number of seconds, not ${seconds}.`);
  return value === 0 ? 0 : value;
}

/** Whole milliseconds as seconds, with only the decimals that are needed. */
function secondsText(value: number): string {
  const seconds = Math.floor(value / 1000);
  const rest = value - seconds * 1000;
  return rest === 0 ? `${seconds}` : `${seconds}.${`${1000 + rest}`.slice(1).replace(/0+$/, '')}`;
}

/** Adds the digits and the dot of a number to `bytes`. */
function pushNumber(bytes: number[], text: string): void {
  for (let i = 0; i < text.length; i += 1) bytes.push(text.charCodeAt(i));
}

/** Adds text to `bytes` as UTF-8, and refuses what an annotation cannot hold. */
function pushText(bytes: number[], text: string, what: string): void {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.codePointAt(i)!;
    if (code < 32) throw new RangeError(`${what} holds a control character (code ${code}): an annotation has no place for it.`);
    if (code >= 0xd800 && code <= 0xdfff) throw new RangeError(`${what} holds half of a surrogate pair (code ${code}): it is not text.`);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      // A character this high takes two places in the string.
      i += 1;
    }
  }
}

/** Checks the annotations, puts each in its stored form, and sorts them into the order they are placed in. */
function entriesOf(annotations: readonly EdfAnnotation[]): Entry[] {
  const entries = annotations.map((source, order): Entry => {
    const onset = milliseconds(`The onset of annotation ${order}`, source.onset);
    const duration = source.duration === undefined ? -1 : milliseconds(`The duration of annotation ${order}`, source.duration);
    if (source.duration !== undefined && source.duration < 0) {
      throw new RangeError(`The duration of annotation ${order} is negative: ${source.duration}.`);
    }
    if (source.text === '') throw new RangeError(`Annotation ${order} has no text.`);
    const bytes = [onset < 0 ? MINUS : PLUS];
    pushNumber(bytes, secondsText(Math.abs(onset)));
    if (duration >= 0) {
      bytes.push(DURATION_FOLLOWS);
      pushNumber(bytes, secondsText(duration));
    }
    bytes.push(END_OF_PART);
    pushText(bytes, source.text, `The text of annotation ${order}`);
    bytes.push(END_OF_PART, END_OF_ENTRY);
    return { source, onset, duration, bytes: Uint8Array.from(bytes), order };
  });
  return entries.sort((a, b) => {
    if (a.onset !== b.onset) return a.onset - b.onset;
    if (a.duration !== b.duration) return a.duration - b.duration;
    if (a.source.text !== b.source.text) return a.source.text < b.source.text ? -1 : 1;
    return a.order - b.order;
  });
}

/** The length of the entry that opens a record and gives its start time: a sign, the second, and three bytes. */
function stampLength(index: number): number {
  return `${index}`.length + 4;
}

/** The record of the second an annotation starts in, or the nearest record when that second is outside the file. */
function homeOf(entry: Entry, records: number): number {
  return Math.min(records - 1, Math.max(0, Math.floor(entry.onset / 1000)));
}

/** The room a record needs for every sorted entry to stay in its own second, rounded up to a multiple of 6. */
function roomFor(entries: readonly Entry[], records: number): number {
  let most = stampLength(records - 1);
  let current = -1;
  let used = 0;
  for (const entry of entries) {
    const home = homeOf(entry, records);
    if (home !== current) {
      current = home;
      used = stampLength(home);
    }
    used += entry.bytes.length;
    if (used > most) most = used;
  }
  return Math.ceil(most / 6) * 6;
}

/**
 * Puts each sorted entry in its own record or the first later one with room. Entries are placed in
 * their sorted order, so within a record they stay sorted. What comes back is the bytes that follow
 * the start time in each record that holds an annotation, and the annotations that found no room.
 */
function place(entries: readonly Entry[], records: number, room: number): { placed: Map<number, Uint8Array>; leftOver: EdfAnnotation[] } {
  const placed = new Map<number, Uint8Array>();
  const leftOver: EdfAnnotation[] = [];
  if (entries.length === 0) return { placed, leftOver };

  // The free bytes of every record are the leaves of a tree in which a node holds the larger of
  // its two children. It finds the first record with enough room without looking at each in turn.
  let leaves = 1;
  while (leaves < records) leaves *= 2;
  const free = new Int32Array(2 * leaves).fill(-1);
  for (let index = 0; index < records; index += 1) free[leaves + index] = room - stampLength(index);
  for (let node = leaves - 1; node >= 1; node -= 1) free[node] = Math.max(free[2 * node]!, free[2 * node + 1]!);

  const firstWithRoom = (from: number, need: number): number => {
    let node = leaves + from;
    if (free[node]! >= need) return from;
    while (node > 1) {
      // Everything under the sibling to the right comes later in the file.
      if (node % 2 === 0 && free[node + 1]! >= need) {
        node += 1;
        while (node < leaves) {
          node *= 2;
          if (free[node]! < need) node += 1;
        }
        return node - leaves;
      }
      node = Math.floor(node / 2);
    }
    return -1;
  };

  const lists = new Map<number, Uint8Array[]>();
  for (const entry of entries) {
    const index = firstWithRoom(homeOf(entry, records), entry.bytes.length);
    if (index < 0) {
      leftOver.push(entry.source);
      continue;
    }
    const list = lists.get(index);
    if (list === undefined) lists.set(index, [entry.bytes]);
    else list.push(entry.bytes);
    let node = leaves + index;
    free[node] = free[node]! - entry.bytes.length;
    for (node = Math.floor(node / 2); node >= 1; node = Math.floor(node / 2)) {
      free[node] = Math.max(free[2 * node]!, free[2 * node + 1]!);
    }
  }

  for (const [index, list] of lists) {
    const joined = new Uint8Array(list.reduce((sum, bytes) => sum + bytes.length, 0));
    let at = 0;
    for (const bytes of list) {
      joined.set(bytes, at);
      at += bytes.length;
    }
    placed.set(index, joined);
  }
  return { placed, leftOver };
}

/**
 * The smallest `annotationBytesPerRecord` with which every annotation sits in the record of its own
 * second, so that none is moved and none is left over. It is a multiple of 6, a whole number of
 * samples in both formats. One crowded second sets it for every record.
 */
export function annotationBytesNeeded(annotations: readonly EdfAnnotation[], records: number): number {
  return roomFor(entriesOf(annotations), whole('The number of records', records, 1, MOST_IN_EIGHT));
}

// ---------------------------------------------------------------------------------------------
// The writer

/** Makes the writer of one file. Throws a RangeError for anything the format cannot hold. */
export function createEdfWriter(info: EdfInfo): EdfWriter {
  if (info.format !== 'edf' && info.format !== 'bdf') throw new RangeError(`The format is "edf" or "bdf", not "${String(info.format)}".`);
  const { name, sampleBytes, digitalMin, digitalMax } = FORMATS[info.format];
  const digitalSpan = digitalMax - digitalMin;
  const wide = sampleBytes === 3;
  const records = whole('The number of records', info.records, 1, MOST_IN_EIGHT);
  if (info.signals.length < 1 || info.signals.length > MOST_SIGNALS) {
    throw new RangeError(`A file holds from 1 to ${MOST_SIGNALS} signals, not ${info.signals.length}.`);
  }

  // One row of header fields for each signal, and what is needed to store its samples.
  const rows: string[][] = [];
  const plans: SignalPlan[] = [];
  let signalBytes = 0;
  for (const signal of info.signals) {
    const label = signal.label;
    if (ANNOTATION_LABELS.includes(label.trim())) {
      throw new RangeError(`"${label.trim()}" is the label of the annotation signal: no other signal can have it.`);
    }
    const count = whole(`The number of samples in a record of "${label}"`, signal.samplesPerRecord, 1, MOST_IN_EIGHT);
    const range = writtenRange(signal, digitalSpan);
    rows.push([
      label,
      signal.transducer,
      signal.unit,
      range.min.text,
      range.max.text,
      `${digitalMin}`,
      `${digitalMax}`,
      signal.prefilter,
      `${count}`,
      ''
    ]);
    plans.push({ label, count, offset: signalBytes, low: range.min.value, span: range.max.value - range.min.value });
    signalBytes += count * sampleBytes;
  }

  // Where every annotation goes. The annotation signal comes last, as one more row of the header.
  const entries = entriesOf(info.annotations);
  const asked = info.annotationBytesPerRecord ?? roomFor(entries, records);
  const least = stampLength(records - 1);
  if (!Number.isInteger(asked) || asked < least) {
    throw new RangeError(
      `annotationBytesPerRecord is a whole number of at least ${least}, to hold the start time of a record: not ${asked}.`
    );
  }
  const room = Math.ceil(asked / sampleBytes) * sampleBytes;
  const { placed, leftOver } = place(entries, records, room);
  rows.push([`${name} Annotations`, '', '', '-1', '1', `${digitalMin}`, `${digitalMax}`, '', `${room / sampleBytes}`, '']);
  const bytesPerRecord = signalBytes + room;

  const { patient, recording } = info;
  const start = recording.start;
  checkDate('The start of the recording', start, 1985, 2084);
  whole('The hour of the start', start.hour, 0, 23);
  whole('The minute of the start', start.minute, 0, 59);
  whole('The second of the start', start.second, 0, 59);
  if (patient.sex !== undefined && patient.sex !== 'F' && patient.sex !== 'M') {
    throw new RangeError(`The sex of the patient is "F", "M" or left out, not "${String(patient.sex)}".`);
  }
  if (patient.birthdate !== undefined) checkDate('The birthdate of the patient', patient.birthdate, 1, 9999);
  const birthdate = patient.birthdate === undefined ? 'X' : longDate(patient.birthdate);

  const header = new Uint8Array(HEADER_BLOCK * (1 + rows.length));
  let at = 0;
  const put = (what: string, width: number, text: string): void => {
    if (text.length > width) throw new RangeError(`${what} takes at most ${width} characters: "${text}" has ${text.length}.`);
    for (let i = 0; i < width; i += 1) {
      const code = i < text.length ? text.charCodeAt(i) : 32;
      if (code < 32 || code > 126) throw new RangeError(`${what} takes printable ASCII only: "${text}".`);
      header[at + i] = code;
    }
    at += width;
  };
  if (wide) {
    // The 24-bit form is told apart by a first byte of 255.
    header[0] = 255;
    at = 1;
    put('The version', 7, 'BIOSEMI');
  } else {
    put('The version', 8, '0');
  }
  put('The patient field', 80, [part(patient.code), patient.sex ?? 'X', birthdate, part(patient.name)].join(' '));
  put(
    'The recording field',
    80,
    ['Startdate', longDate(start), part(recording.admin), part(recording.technician), part(recording.equipment)].join(' ')
  );
  put('The start date', 8, `${two(start.day)}.${two(start.month)}.${two(start.year % 100)}`);
  put('The start time', 8, `${two(start.hour)}.${two(start.minute)}.${two(start.second)}`);
  put('The length of the header', 8, `${header.length}`);
  put('The reserved field', 44, `${name}+C`);
  put('The number of records', 8, `${records}`);
  put('The length of a record', 8, '1');
  put('The number of signals', 4, `${rows.length}`);
  // Each field is written for all the signals before the next field starts.
  SIGNAL_FIELDS.forEach(([what, width], field) => {
    rows.forEach((row, signal) => put(`${what} of signal ${signal}`, width, row[field]!));
  });

  function record(index: number, samples: readonly ArrayLike<number>[], into?: Uint8Array): Uint8Array {
    whole('The index of a record', index, 0, records - 1);
    if (samples.length !== plans.length) throw new RangeError(`A record takes ${plans.length} signals, not ${samples.length}.`);
    if (into !== undefined && into.length !== bytesPerRecord) {
      throw new RangeError(`A record is ${bytesPerRecord} bytes long: it cannot be written into ${into.length}.`);
    }
    const bytes = into ?? new Uint8Array(bytesPerRecord);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    for (let s = 0; s < plans.length; s += 1) {
      const { label, count, offset, low, span } = plans[s]!;
      const values = samples[s]!;
      if (values.length !== count) throw new RangeError(`"${label}" takes ${count} samples in a record, not ${values.length}.`);
      for (let i = 0; i < count; i += 1) {
        const physical = values[i]!;
        let digital = Math.round(((physical - low) / span) * digitalSpan + digitalMin);
        if (!(digital >= digitalMin && digital <= digitalMax)) {
          if (!Number.isFinite(physical)) {
            throw new RangeError(`Sample ${i} of "${label}" in record ${index} is ${physical}: a file cannot hold it.`);
          }
          digital = digital < digitalMin ? digitalMin : digitalMax;
        }
        if (wide) {
          // Two's complement in three bytes, lowest first.
          view.setUint16(offset + 3 * i, digital & 0xffff, true);
          view.setInt8(offset + 3 * i + 2, digital >> 16);
        } else {
          view.setInt16(offset + 2 * i, digital, true);
        }
      }
    }

    // The first entry gives the start time of the record and has no text. Unused bytes stay zero.
    bytes.fill(0, signalBytes);
    const second = `${index}`;
    let next = signalBytes;
    bytes[next] = PLUS;
    for (let i = 0; i < second.length; i += 1) bytes[next + 1 + i] = second.charCodeAt(i);
    next += 1 + second.length;
    bytes[next] = END_OF_PART;
    bytes[next + 1] = END_OF_PART;
    bytes[next + 2] = END_OF_ENTRY;
    const more = placed.get(index);
    if (more !== undefined) bytes.set(more, next + 3);
    return bytes;
  }

  return { header, bytesPerRecord, annotationBytesPerRecord: room, leftOver, record };
}
