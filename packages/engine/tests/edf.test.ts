import { describe, expect, it } from 'vitest';
import { annotationBytesNeeded, createEdfWriter, SLEEP_EPOCH_SECONDS, SLEEP_STAGE_TEXT, sleepStageAnnotations } from '../src/edf/edf.ts';
import type { EdfAnnotation, EdfInfo, EdfSignal, EdfWriter } from '../src/edf/edf.ts';

function signal(over: Partial<EdfSignal> = {}): EdfSignal {
  return {
    label: 'EEG F4-M1',
    transducer: 'AgAgCl cup electrode',
    unit: 'uV',
    physicalMin: -3276.8,
    physicalMax: 3276.7,
    prefilter: 'HP:0.3Hz LP:35Hz N:50Hz',
    samplesPerRecord: 4,
    ...over
  };
}

function info(over: Partial<EdfInfo> = {}): EdfInfo {
  return {
    format: 'edf',
    patient: {},
    recording: { start: { year: 2026, month: 3, day: 14, hour: 23, minute: 5, second: 9 } },
    signals: [signal()],
    records: 4,
    annotations: [],
    ...over
  };
}

/** A signal whose physical values are its digital values. */
function plain(format: 'edf' | 'bdf', samplesPerRecord: number): EdfSignal {
  return format === 'edf'
    ? signal({ physicalMin: -32768, physicalMax: 32767, samplesPerRecord })
    : signal({ physicalMin: -8388608, physicalMax: 8388607, samplesPerRecord });
}

/** A second of zeros for every signal. */
function silence(of: EdfInfo): Float32Array[] {
  return of.signals.map((each) => new Float32Array(each.samplesPerRecord));
}

/** The characters of a header field, padding included. */
function field(header: Uint8Array, at: number, width: number): string {
  return String.fromCharCode(...header.subarray(at, at + width));
}

/** Field `index` of the header of signal `at`, without its padding. */
function signalField(header: Uint8Array, index: number, at: number): string {
  const widths = [16, 80, 8, 8, 8, 8, 8, 80, 8, 32];
  const signals = header.length / 256 - 1;
  let start = 256;
  for (let i = 0; i < index; i += 1) start += widths[i]! * signals;
  return field(header, start + widths[index]! * at, widths[index]!).trimEnd();
}

interface Stored {
  onset: string;
  duration?: string;
  text: string;
}

/** The entries of an annotation block. Checks that nothing but zeros follows the last one. */
function entriesIn(block: Uint8Array): Stored[] {
  const found: Stored[] = [];
  let at = 0;
  while (at < block.length && block[at] !== 0) {
    let end = at;
    while (end < block.length && !(block[end] === 20 && block[end + 1] === 0)) end += 1;
    expect(end).toBeLessThan(block.length);
    const split = block.indexOf(20, at);
    const [onset, duration] = String.fromCharCode(...block.subarray(at, split)).split('\x15');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(block.subarray(split + 1, end));
    found.push(duration === undefined ? { onset: onset!, text } : { onset: onset!, duration, text });
    at = end + 2;
  }
  expect(block.subarray(at).every((byte) => byte === 0)).toBe(true);
  return found;
}

/** The entries of every record of a file whose signals are silent. */
function entriesByRecord(writer: EdfWriter, of: EdfInfo): Stored[][] {
  const records: Stored[][] = [];
  for (let index = 0; index < of.records; index += 1) {
    const bytes = writer.record(index, silence(of));
    records.push(entriesIn(bytes.subarray(bytes.length - writer.annotationBytesPerRecord)));
  }
  return records;
}

/** The 16-bit samples of the first signal of a record. */
function samples16(bytes: Uint8Array, count: number): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: count }, (_, i) => view.getInt16(2 * i, true));
}

/** The 24-bit samples of the first signal of a record. */
function samples24(bytes: Uint8Array, count: number): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: count }, (_, i) => view.getUint16(3 * i, true) | (view.getInt8(3 * i + 2) << 16));
}

describe('the header', () => {
  const full = info({
    patient: { code: 'MCH 0234567', sex: 'F', birthdate: { year: 1951, month: 5, day: 2 }, name: 'Sample Sleeper' },
    recording: {
      start: { year: 2026, month: 3, day: 4, hour: 23, minute: 5, second: 9 },
      admin: 'PSG 1234/2026',
      technician: 'Night shift',
      equipment: 'Virtual PSG'
    },
    signals: [
      signal(),
      signal({ label: 'SaO2', transducer: 'Finger pulse oximeter', unit: '%', physicalMin: 0, physicalMax: 100, prefilter: '' }),
      signal({ label: 'Resp nasal', transducer: 'Thermistor', unit: '', physicalMin: -1, physicalMax: 1, samplesPerRecord: 2 })
    ],
    records: 28800,
    annotationBytesPerRecord: 60
  });

  it('is 256 bytes, and 256 more for each signal and for the annotations', () => {
    expect(createEdfWriter(full).header.length).toBe(256 * 5);
    expect(createEdfWriter(info()).header.length).toBe(256 * 3);
  });

  it('holds every fixed field at its place', () => {
    const { header } = createEdfWriter(full);
    expect(field(header, 0, 8)).toBe('0       ');
    expect(field(header, 8, 80)).toBe('MCH_0234567 F 02-MAY-1951 Sample_Sleeper'.padEnd(80));
    expect(field(header, 88, 80)).toBe('Startdate 04-MAR-2026 PSG_1234/2026 Night_shift Virtual_PSG'.padEnd(80));
    expect(field(header, 168, 8)).toBe('04.03.26');
    expect(field(header, 176, 8)).toBe('23.05.09');
    expect(field(header, 184, 8)).toBe('1280    ');
    expect(field(header, 192, 44)).toBe('EDF+C'.padEnd(44));
    expect(field(header, 236, 8)).toBe('28800   ');
    expect(field(header, 244, 8)).toBe('1       ');
    expect(field(header, 252, 4)).toBe('4   ');
  });

  it('holds the fields of each signal, one field at a time', () => {
    const { header } = createEdfWriter(full);
    expect(field(header, 256, 16 * 4)).toBe(
      ['EEG F4-M1', 'SaO2', 'Resp nasal', 'EDF Annotations'].map((label) => label.padEnd(16)).join('')
    );
    const fields = (at: number) => Array.from({ length: 10 }, (_, index) => signalField(header, index, at));
    expect(fields(0)).toEqual([
      'EEG F4-M1',
      'AgAgCl cup electrode',
      'uV',
      '-3276.8',
      '3276.7',
      '-32768',
      '32767',
      'HP:0.3Hz LP:35Hz N:50Hz',
      '4',
      ''
    ]);
    expect(fields(1)).toEqual(['SaO2', 'Finger pulse oximeter', '%', '0', '100', '-32768', '32767', '', '4', '']);
    expect(fields(2)).toEqual(['Resp nasal', 'Thermistor', '', '-1', '1', '-32768', '32767', 'HP:0.3Hz LP:35Hz N:50Hz', '2', '']);
    // The annotations are one more signal: 60 bytes are 30 samples of two bytes.
    expect(fields(3)).toEqual(['EDF Annotations', '', '', '-1', '1', '-32768', '32767', '', '30', '']);
  });

  it('is printable ASCII throughout', () => {
    expect(createEdfWriter(full).header.every((byte) => byte >= 32 && byte <= 126)).toBe(true);
  });

  it('writes X for what is not known', () => {
    const { header } = createEdfWriter(info({ patient: { name: '  ' }, recording: { start: info().recording.start, admin: '' } }));
    expect(field(header, 8, 80).trimEnd()).toBe('X X X X');
    expect(field(header, 88, 80).trimEnd()).toBe('Startdate 14-MAR-2026 X X X');
  });

  it('names every month in English capitals', () => {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    months.forEach((name, index) => {
      const start = { year: 1999, month: index + 1, day: 9, hour: 0, minute: 0, second: 0 };
      const { header } = createEdfWriter(info({ recording: { start } }));
      expect(field(header, 88, 21)).toBe(`Startdate 09-${name}-1999`);
      expect(field(header, 168, 8)).toBe(`09.${String(index + 1).padStart(2, '0')}.99`);
    });
  });

  it('marks the 24-bit form in the version, the reserved field and the annotation signal', () => {
    const { header } = createEdfWriter(info({ format: 'bdf', annotationBytesPerRecord: 60 }));
    expect(header[0]).toBe(255);
    expect(field(header, 1, 7)).toBe('BIOSEMI');
    expect(field(header, 192, 44)).toBe('BDF+C'.padEnd(44));
    expect(signalField(header, 0, 1)).toBe('BDF Annotations');
    expect([signalField(header, 5, 0), signalField(header, 6, 0)]).toEqual(['-8388608', '8388607']);
    expect([signalField(header, 5, 1), signalField(header, 6, 1)]).toEqual(['-8388608', '8388607']);
    // 60 bytes are 20 samples of three bytes.
    expect(signalField(header, 8, 1)).toBe('20');
  });

  it('refuses what a header cannot hold', () => {
    const start = info().recording.start;
    expect(() => createEdfWriter(info({ signals: [signal({ label: 'EEG Fp1-Fp2-M1-M2' })] }))).toThrow(/at most 16 characters: .* has 17/);
    expect(() => createEdfWriter(info({ signals: [signal({ unit: 'µV' })] }))).toThrow(/printable ASCII/);
    expect(() => createEdfWriter(info({ signals: [signal({ label: 'EDF Annotations' })] }))).toThrow(/annotation signal/);
    expect(() => createEdfWriter(info({ signals: [signal({ label: 'BDF Annotations ' })] }))).toThrow(/annotation signal/);
    expect(() => createEdfWriter(info({ signals: [signal({ samplesPerRecord: 2.5 })] }))).toThrow(RangeError);
    expect(() => createEdfWriter(info({ signals: [] }))).toThrow(/signals/);
    expect(() => createEdfWriter(info({ records: 0 }))).toThrow(/records/);
    expect(() => createEdfWriter(info({ patient: { name: 'Zoë' } }))).toThrow(/printable ASCII/);
    expect(() => createEdfWriter(info({ patient: { name: 'N'.repeat(80) } }))).toThrow(/at most 80 characters/);
    expect(() => createEdfWriter(info({ recording: { start: { ...start, month: 2, day: 30 } } }))).toThrow(/calendar/);
    expect(() => createEdfWriter(info({ recording: { start: { ...start, year: 1984 } } }))).toThrow(/1985 to 2084/);
    expect(() => createEdfWriter(info({ recording: { start: { ...start, year: 2085 } } }))).toThrow(/1985 to 2084/);
    expect(() => createEdfWriter(info({ recording: { start: { ...start, hour: 24 } } }))).toThrow(/hour/);
    expect(() => createEdfWriter(info({ recording: { start: { ...start, year: 2028, month: 2, day: 29 } } }))).not.toThrow();
  });
});

describe('the physical range in the header', () => {
  function written(physicalMin: number, physicalMax: number, format: 'edf' | 'bdf' = 'edf'): [string, string] {
    const { header } = createEdfWriter(info({ format, signals: [signal({ physicalMin, physicalMax })] }));
    return [signalField(header, 3, 0), signalField(header, 4, 0)];
  }

  it('is written as it is when it fits', () => {
    expect(written(-3276.8, 3276.7)).toEqual(['-3276.8', '3276.7']);
    expect(written(0, 100)).toEqual(['0', '100']);
    expect(written(-0.5, 0.25)).toEqual(['-0.5', '0.25']);
    expect(written(-9999999, 99999999)).toEqual(['-9999999', '99999999']);
    expect(written(-187500, 187500, 'bdf')).toEqual(['-187500', '187500']);
  });

  it('keeps as many digits as fit in eight characters', () => {
    expect(written(1 / 3, 2 / 3)).toEqual(['0.333333', '0.666667']);
    expect(written(-1234.56789, 1234.56789)).toEqual(['-1234.57', '1234.568']);
    expect(written(-123456.789, 123456.789)).toEqual(['-123457', '123456.8']);
  });

  it('is not disturbed by the last bit of a sum', () => {
    expect(32767 * 0.1).not.toBe(3276.7);
    expect(written(-32768 * 0.1, 32767 * 0.1)).toEqual(['-3276.8', '3276.7']);
    expect(written(0.1 + 0.2, 1)).toEqual(['0.3', '1']);
  });

  it('never shows the two ends as the same number', () => {
    // Each pair would round to one number. The end that rounding pulls inside the range is moved outward instead.
    expect(written(1000000.1, 1000000.2)).toEqual(['1000000', '1000001']);
    expect(written(0.1234561, 0.1234563)).toEqual(['0.123456', '0.123457']);
    expect(written(-0.000001, 0.000001)).toEqual(['-0.00001', '0.000001']);
    expect(written(-0.0000004, 0.0000004)).toEqual(['-0.00001', '0.000001']);
  });

  it('may run from high to low', () => {
    const turned = info({ signals: [signal({ physicalMin: 100, physicalMax: -100 })] });
    const writer = createEdfWriter(turned);
    expect([signalField(writer.header, 3, 0), signalField(writer.header, 4, 0)]).toEqual(['100', '-100']);
    expect(samples16(writer.record(0, [[100, -100, 150, -150]]), 4)).toEqual([-32768, 32767, -32768, 32767]);
  });

  it('scales the samples with the numbers as written', () => {
    // 1000000.4 does not fit and is written as 1000000. With that maximum 500000 is exactly half
    // a step below zero and is stored as 0; with the maximum as given it would be stored as -1.
    const writer = createEdfWriter(info({ signals: [signal({ physicalMin: 0, physicalMax: 1000000.4 })] }));
    expect(signalField(writer.header, 4, 0)).toBe('1000000');
    expect(samples16(writer.record(0, [[500000, 0, 1000000, 1000000.4]]), 4)).toEqual([0, -32768, 32767, 32767]);
  });

  it('fits, differs and loses no more than half a step, whatever the numbers', () => {
    // Ranges of every size, and one in five very narrow for where it lies. The numbers come from a small generator.
    let state = 7;
    const next = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const sizes = [1e-7, 1e-5, 1e-3, 0.1, 1, 10, 1e3, 1e5, 1e7];
    for (let k = 0; k < 900; k += 1) {
      const format = k % 2 === 0 ? 'edf' : 'bdf';
      const [digitalMin, digitalMax] = format === 'edf' ? [-32768, 32767] : [-8388608, 8388607];
      const size = sizes[k % sizes.length]!;
      const low = (next() - 0.5) * 2 * size;
      const high = k % 5 === 0 ? low + (next() - 0.5) * size * 1e-3 : (next() - 0.5) * 2 * size;
      const writer = createEdfWriter(info({ format, signals: [signal({ physicalMin: low, physicalMax: high })] }));
      const texts = [signalField(writer.header, 3, 0), signalField(writer.header, 4, 0)];
      const [writtenLow, writtenHigh] = texts.map(Number) as [number, number];
      const halfStep = Math.abs(high - low) / (digitalMax - digitalMin) / 2;
      const up = high > low ? 1 : -1;

      expect(texts.every((text) => /^-?\d+(\.\d+)?$/.test(text) && text.length <= 8)).toBe(true);
      expect(writtenLow).not.toBe(writtenHigh);
      // How far each end as written lies inside the range as given.
      expect((writtenLow - low) * up).toBeLessThanOrEqual(halfStep * 1.000001);
      expect((high - writtenHigh) * up).toBeLessThanOrEqual(halfStep * 1.000001);
      // The ends as written are the ends of the digital range, so a reader gets the same scale.
      const bytes = writer.record(0, [[writtenLow, writtenHigh, writtenLow, writtenHigh]]);
      expect((format === 'edf' ? samples16 : samples24)(bytes, 2)).toEqual([digitalMin, digitalMax]);
    }
  });

  it('refuses a range that cannot be written', () => {
    expect(() => written(0, 123456789)).toThrow(/eight characters/);
    expect(() => written(-12345678, 0)).toThrow(/eight characters/);
    expect(() => written(0, 99999999.9)).toThrow(/eight characters/);
    expect(() => written(5, 5)).toThrow(/two different numbers/);
    expect(() => written(0, Number.NaN)).toThrow(/two different numbers/);
    expect(() => written(Number.NEGATIVE_INFINITY, 0)).toThrow(/two different numbers/);
  });
});

describe('a record', () => {
  it('is as long as its samples and its annotations', () => {
    const signals = [
      signal({ samplesPerRecord: 256 }),
      signal({ label: 'ECG', samplesPerRecord: 32 }),
      signal({ label: 'SaO2', samplesPerRecord: 1 })
    ];
    const edf = info({ signals, annotationBytesPerRecord: 60 });
    const writer = createEdfWriter(edf);
    expect(writer.bytesPerRecord).toBe(2 * (256 + 32 + 1) + 60);
    expect(writer.record(0, silence(edf)).length).toBe(writer.bytesPerRecord);

    const bdf = info({ format: 'bdf', signals, annotationBytesPerRecord: 60 });
    expect(createEdfWriter(bdf).bytesPerRecord).toBe(3 * (256 + 32 + 1) + 60);
    expect(createEdfWriter(bdf).record(3, silence(bdf)).length).toBe(3 * (256 + 32 + 1) + 60);
  });

  it('keeps whole samples for annotations, rounding the room up', () => {
    expect(createEdfWriter(info({ annotationBytesPerRecord: 61 })).annotationBytesPerRecord).toBe(62);
    expect(createEdfWriter(info({ format: 'bdf', annotationBytesPerRecord: 61 })).annotationBytesPerRecord).toBe(63);
    expect(createEdfWriter(info({ format: 'bdf', annotationBytesPerRecord: 60 })).annotationBytesPerRecord).toBe(60);
  });

  it('stores the ends of the physical range as the ends of the digital range', () => {
    const writer = createEdfWriter(info());
    expect(samples16(writer.record(0, [[-3276.8, 3276.7, 0, 0.1]]), 4)).toEqual([-32768, 32767, 0, 1]);
  });

  it('rounds to the nearest digital value', () => {
    const writer = createEdfWriter(info({ signals: [plain('edf', 8)] }));
    const stored = samples16(writer.record(0, [[100.4, 100.6, -100.4, -100.6, 0.49, -0.49, 32766.6, -32767.6]]), 8);
    expect(stored).toEqual([100, 101, -100, -101, 0, 0, 32767, -32768]);
  });

  it('stores the middle of a range that is the same on both sides as 0', () => {
    // The middle is half a step below zero, and half a step is rounded up.
    const writer = createEdfWriter(info({ signals: [signal({ physicalMin: -100, physicalMax: 100 })] }));
    expect(samples16(writer.record(0, [[0, 0, 0, 0]]), 4)).toEqual([0, 0, 0, 0]);
  });

  it('stores what lies beyond the range as the nearest end', () => {
    const writer = createEdfWriter(info());
    const beyond = [3276.8, -3276.9, 1e9, -1e9];
    expect(samples16(writer.record(0, [beyond]), 4)).toEqual([32767, -32768, 32767, -32768]);
    expect(samples16(writer.record(0, [[Number.MAX_VALUE, -Number.MAX_VALUE, 5000, -5000]]), 4)).toEqual([32767, -32768, 32767, -32768]);
  });

  it('writes 16 bits with the low byte first', () => {
    const writer = createEdfWriter(info({ signals: [plain('edf', 4)] }));
    const bytes = writer.record(0, [[0x1234, -2, 1, -32768]]);
    expect(Array.from(bytes.subarray(0, 8))).toEqual([0x34, 0x12, 0xfe, 0xff, 0x01, 0x00, 0x00, 0x80]);
  });

  it('writes 24 bits with the low byte first', () => {
    const writer = createEdfWriter(info({ format: 'bdf', signals: [plain('bdf', 6)] }));
    const bytes = writer.record(0, [[0x123456, -2, 1, -8388608, 8388607, 1e9]]);
    expect(Array.from(bytes.subarray(0, 18))).toEqual([
      ...[0x56, 0x34, 0x12],
      ...[0xfe, 0xff, 0xff],
      ...[0x01, 0x00, 0x00],
      ...[0x00, 0x00, 0x80],
      ...[0xff, 0xff, 0x7f],
      ...[0xff, 0xff, 0x7f]
    ]);
  });

  it('puts the signals one after another', () => {
    const signals = [plain('edf', 2), plain('edf', 1), plain('edf', 3)];
    const writer = createEdfWriter(info({ signals }));
    const bytes = writer.record(0, [[1, 2], [3], [4, 5, 6]]);
    expect(samples16(bytes, 6)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('refuses a sample that is not a number', () => {
    const writer = createEdfWriter(info());
    expect(() => writer.record(2, [[0, Number.NaN, 0, 0]])).toThrow(/Sample 1 of "EEG F4-M1" in record 2 is NaN/);
    expect(() => writer.record(0, [[0, 0, 0, Number.POSITIVE_INFINITY]])).toThrow(/Sample 3 .* is Infinity/);
    expect(() => writer.record(0, [[Number.NEGATIVE_INFINITY, 0, 0, 0]])).toThrow(RangeError);
    expect(() => writer.record(0, [new Float32Array([0, 0, Number.NaN, 0])])).toThrow(/Sample 2/);
  });

  it('refuses a record that does not fit the file', () => {
    const writer = createEdfWriter(info());
    expect(() => writer.record(4, silence(info()))).toThrow(/from 0 to 3/);
    expect(() => writer.record(-1, silence(info()))).toThrow(RangeError);
    expect(() => writer.record(0.5, silence(info()))).toThrow(RangeError);
    expect(() => writer.record(0, [])).toThrow(/1 signals/);
    expect(() => writer.record(0, [[0, 0, 0]])).toThrow(/4 samples/);
    expect(() => writer.record(0, silence(info()), new Uint8Array(3))).toThrow(/bytes long/);
  });
});

describe('annotations', () => {
  it('open every record with its start time and no text', () => {
    const night = info({ records: 12 });
    const records = entriesByRecord(createEdfWriter(night), night);
    expect(records.map((entries) => entries[0])).toEqual(Array.from({ length: 12 }, (_, index) => ({ onset: `+${index}`, text: '' })));
    expect(records.every((entries) => entries.length === 1)).toBe(true);
  });

  it('count the seconds up to the last record a file can have', () => {
    const long = info({ records: 99999999 });
    const writer = createEdfWriter(long);
    expect(field(writer.header, 236, 8)).toBe('99999999');
    const bytes = writer.record(99999998, silence(long));
    expect(entriesIn(bytes.subarray(bytes.length - writer.annotationBytesPerRecord))).toEqual([{ onset: '+99999998', text: '' }]);
    expect(() => createEdfWriter(info({ records: 100000000 }))).toThrow(/records/);
  });

  it('are stored as onset, duration and text between the bytes 21, 20 and 0', () => {
    const one = info({ annotations: [{ onset: 1.5, duration: 30, text: 'Sleep stage N2' }], annotationBytesPerRecord: 40 });
    const bytes = createEdfWriter(one).record(1, silence(one));
    const expected = '+1\x14\x14\x00+1.5\x1530\x14Sleep stage N2\x14\x00';
    expect(String.fromCharCode(...bytes.subarray(8))).toBe(expected.padEnd(40, '\x00'));
  });

  it('write a time with only the decimals it needs, to the millisecond', () => {
    const times: [number, string][] = [
      [0, '+0'],
      [3, '+3'],
      [3.5, '+3.5'],
      [3.25, '+3.25'],
      [3.004, '+3.004'],
      [3.04, '+3.04'],
      [3.4, '+3.4'],
      [1 / 256, '+0.004'],
      [3.0004, '+3'],
      [2.9996, '+3'],
      [0.1 + 0.2, '+0.3'],
      [1 / 3, '+0.333'],
      [-1.5, '-1.5'],
      [-0.0004, '+0']
    ];
    for (const [onset, text] of times) {
      const one = info({ annotations: [{ onset, text: 'mark' }] });
      const found = entriesByRecord(createEdfWriter(one), one).flat();
      expect(found.filter((entry) => entry.text === 'mark')).toEqual([{ onset: text, text: 'mark' }]);
    }
    const lengths = info({
      annotations: [
        { onset: 0, duration: 30, text: 'a' },
        { onset: 0, duration: 0.5, text: 'b' },
        { onset: 0, duration: 0, text: 'c' },
        { onset: 0, duration: 1.23456, text: 'd' },
        { onset: 0, text: 'e' }
      ]
    });
    expect(entriesByRecord(createEdfWriter(lengths), lengths)[0]!.slice(1)).toEqual([
      { onset: '+0', text: 'e' },
      { onset: '+0', duration: '0', text: 'c' },
      { onset: '+0', duration: '0.5', text: 'b' },
      { onset: '+0', duration: '1.235', text: 'd' },
      { onset: '+0', duration: '30', text: 'a' }
    ]);
  });

  it('sit in the record of their own second, in order of onset, whatever order they came in', () => {
    const annotations: EdfAnnotation[] = [
      { onset: 2.75, text: 'late in 2' },
      { onset: 0, duration: 30, text: 'Sleep stage W' },
      { onset: 2, text: 'start of 2' },
      { onset: 3.999, text: 'end of 3' },
      { onset: 2.5, duration: 1, text: 'middle of 2' },
      { onset: 0, text: 'Lights off' }
    ];
    const night = info({ annotations });
    const writer = createEdfWriter(night);
    expect(writer.leftOver).toEqual([]);
    const texts = entriesByRecord(writer, night).map((entries) => entries.slice(1).map((entry) => entry.text));
    expect(texts).toEqual([['Lights off', 'Sleep stage W'], [], ['start of 2', 'middle of 2', 'late in 2'], ['end of 3']]);
  });

  it('take their second from the onset as it is written', () => {
    const near = info({
      annotations: [
        { onset: 2.9996, text: 'written as 3' },
        { onset: 1.9994, text: 'written as 1.999' }
      ]
    });
    const records = entriesByRecord(createEdfWriter(near), near).map((entries) => entries.slice(1));
    expect(records).toEqual([[], [{ onset: '+1.999', text: 'written as 1.999' }], [], [{ onset: '+3', text: 'written as 3' }]]);
  });

  it('that start together go by duration, the ones without first, and then by text', () => {
    const together = info({
      annotations: [
        { onset: 1, duration: 2, text: 'a' },
        { onset: 1, text: 'b' },
        { onset: 1, duration: 0.5, text: 'c' },
        { onset: 1, text: 'a' },
        { onset: 1, text: 'B' },
        { onset: 1, duration: 2, text: 'A' }
      ]
    });
    const entries = entriesByRecord(createEdfWriter(together), together)[1]!.slice(1);
    expect(entries.map((entry) => `${entry.text} ${entry.duration ?? 'none'}`)).toEqual([
      'B none',
      'a none',
      'b none',
      'c 0.5',
      'A 2',
      'a 2'
    ]);
  });

  it('move to the first later record with room, and are left over when there is none', () => {
    // A record keeps 20 bytes. Its start time takes 5 and leaves 15.
    const a = { onset: 1, text: 'AAAA' }; // 9 bytes
    const b = { onset: 1.5, text: 'BBBB' }; // 11 bytes
    const c = { onset: 1.25, duration: 2, text: 'CC' }; // 12 bytes
    const d = { onset: 2, text: 'D' }; // 6 bytes
    const e = { onset: 0.5, text: 'E' }; // 8 bytes
    const f = { onset: 1, text: 'F' }; // 6 bytes
    const crowded = info({ annotations: [d, b, f, a, e, c], annotationBytesPerRecord: 20 });
    const writer = createEdfWriter(crowded);
    const texts = entriesByRecord(writer, crowded).map((entries) => entries.slice(1).map((entry) => entry.text));
    // E has record 0 to itself. A and F fill record 1 to the last byte. C does not fit there and
    // goes to record 2, B fits neither and goes to record 3. That leaves D, of second 2, no room.
    expect(texts).toEqual([['E'], ['AAAA', 'F'], ['CC'], ['BBBB']]);
    expect(writer.leftOver).toEqual([d]);
    expect(writer.leftOver[0]).toBe(d);
  });

  it('are left over when one is longer than a record has room for', () => {
    const long = { onset: 0, text: 'x'.repeat(40) };
    const short = { onset: 0, text: 'short' };
    const writer = createEdfWriter(info({ annotations: [long, short], annotationBytesPerRecord: 30 }));
    expect(writer.leftOver).toEqual([long]);
  });

  it('go to the first record when they start before the file, and to the last when they start after it', () => {
    const outside = info({
      annotations: [
        { onset: -2.5, text: 'before' },
        { onset: 4, text: 'at the end' },
        { onset: 99, text: 'after' }
      ]
    });
    const records = entriesByRecord(createEdfWriter(outside), outside).map((entries) => entries.slice(1));
    expect(records).toEqual([
      [{ onset: '-2.5', text: 'before' }],
      [],
      [],
      [
        { onset: '+4', text: 'at the end' },
        { onset: '+99', text: 'after' }
      ]
    ]);
  });

  it('all go to the only record of a file that has one', () => {
    const one = info({
      records: 1,
      annotations: [
        { onset: 0.5, text: 'inside' },
        { onset: 7, text: 'after' },
        { onset: -1, text: 'before' }
      ]
    });
    const writer = createEdfWriter(one);
    expect(writer.leftOver).toEqual([]);
    expect(entriesByRecord(writer, one)[0]!.map((entry) => entry.text)).toEqual(['', 'before', 'inside', 'after']);
    // In 20 bytes the start time takes 5 and "before" 11. Neither of the others fits in the 4 that are left.
    const small = createEdfWriter({ ...one, annotationBytesPerRecord: 20 });
    expect(small.leftOver.map((annotation) => annotation.text)).toEqual(['inside', 'after']);
  });

  it('are placed as a search of every record in turn would place them', () => {
    // Many annotations in little room, so that most have to move. The numbers come from a small generator.
    let state = 12345;
    const next = (below: number): number => {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      return Math.floor((state / 4294967296) * below);
    };
    const records = 300;
    const annotations: EdfAnnotation[] = Array.from({ length: 600 }, (_, index) => {
      const onset = (next(40) < 30 ? next(100000) : 200000 + next(100000)) / 1000;
      const text = `event ${index} ${'x'.repeat(next(24))}`;
      return next(3) === 0 ? { onset, text } : { onset, duration: next(5000) / 1000, text };
    });
    const room = 64;
    const crowded = info({ records, annotations, annotationBytesPerRecord: room });
    const writer = createEdfWriter(crowded);

    const stored = (annotation: EdfAnnotation): Stored => {
      const onset = `+${Math.round(annotation.onset * 1000) / 1000}`;
      return annotation.duration === undefined
        ? { onset, text: annotation.text }
        : { onset, duration: `${Math.round(annotation.duration * 1000) / 1000}`, text: annotation.text };
    };
    const length = (entry: Stored): number =>
      entry.onset.length + (entry.duration === undefined ? 0 : 1 + entry.duration.length) + entry.text.length + 3;
    const sorted = [...annotations].sort(
      (x, y) => x.onset - y.onset || (x.duration ?? -1) - (y.duration ?? -1) || (x.text < y.text ? -1 : x.text > y.text ? 1 : 0)
    );
    const expected: Stored[][] = Array.from({ length: records }, () => []);
    const free = Array.from({ length: records }, (_, index) => room - `+${index}`.length - 3);
    const leftOver: EdfAnnotation[] = [];
    for (const annotation of sorted) {
      const entry = stored(annotation);
      let index = Math.floor(annotation.onset);
      while (index < records && free[index]! < length(entry)) index += 1;
      if (index === records) {
        leftOver.push(annotation);
      } else {
        expected[index]!.push(entry);
        free[index]! -= length(entry);
      }
    }

    expect(entriesByRecord(writer, crowded).map((entries) => entries.slice(1))).toEqual(expected);
    expect(writer.leftOver).toEqual(leftOver);
    // The test is only worth something if annotations moved, and some found no room.
    expect(leftOver.length).toBeGreaterThan(0);
    expect(leftOver.length).toBeLessThan(annotations.length / 2);
    expect(expected.flat().length + leftOver.length).toBe(annotations.length);
  });

  it('keep a long text in several scripts as UTF-8', () => {
    // One, two, three and four bytes to a character.
    const text = 'Rêve éveillé, 夢を見る, сон, α 10 Hz at 25 µV, \u{1d6fc}\u{1d6fd} '.repeat(12).trim();
    const dream = info({ annotations: [{ onset: 2.5, duration: 60, text }] });
    const writer = createEdfWriter(dream);
    expect(writer.leftOver).toEqual([]);
    const bytes = writer.record(2, silence(dream));
    const block = bytes.subarray(bytes.length - writer.annotationBytesPerRecord);
    expect(entriesIn(block)).toEqual([
      { onset: '+2', text: '' },
      { onset: '+2.5', duration: '60', text }
    ]);
    const encoded = new TextEncoder().encode(text);
    expect(encoded.length).toBeGreaterThan(600);
    const start = '+2\x14\x14\x00+2.5\x1560\x14'.length;
    expect(Array.from(block.subarray(start, start + encoded.length))).toEqual(Array.from(encoded));
  });

  it('refuse what an annotation cannot hold', () => {
    const withText = (text: string) => () => createEdfWriter(info({ annotations: [{ onset: 0, text }] }));
    expect(withText('')).toThrow(/no text/);
    expect(withText('one\x14two')).toThrow(/control character \(code 20\)/);
    expect(withText('one\x15two')).toThrow(/control character/);
    expect(withText('one\x00two')).toThrow(/control character/);
    expect(withText('one\ntwo')).toThrow(/control character \(code 10\)/);
    expect(withText('one\ttwo')).toThrow(/control character/);
    expect(withText('half \ud83c')).toThrow(/surrogate/);
    expect(withText('\udf19 half')).toThrow(/surrogate/);
    expect(() => createEdfWriter(info({ annotations: [{ onset: Number.NaN, text: 'a' }] }))).toThrow(/onset of annotation 0/);
    expect(() => createEdfWriter(info({ annotations: [{ onset: 0, duration: -1, text: 'a' }] }))).toThrow(/negative/);
    expect(() => createEdfWriter(info({ annotations: [{ onset: 0, duration: Number.POSITIVE_INFINITY, text: 'a' }] }))).toThrow(/duration/);
  });

  it('need room for the start time of the last record at least', () => {
    // "+99999", two bytes of 20 and one of 0.
    expect(() => createEdfWriter(info({ records: 100000, annotationBytesPerRecord: 8 }))).toThrow(/at least 9/);
    expect(() => createEdfWriter(info({ records: 100000, annotationBytesPerRecord: 9.5 }))).toThrow(RangeError);
    expect(createEdfWriter(info({ records: 100000, annotationBytesPerRecord: 9 })).annotationBytesPerRecord).toBe(10);
  });
});

describe('the room for annotations', () => {
  const annotations: EdfAnnotation[] = [
    ...sleepStageAnnotations(['W', 'N1', 'N2']),
    { onset: 31.5, duration: 4.25, text: 'Arousal' },
    { onset: 31.75, duration: 1.5, text: 'Limb movement' },
    { onset: 31.004, text: 'K-complex' },
    { onset: 75, duration: 12.5, text: 'Obstructive apnea' }
  ];

  it('is by default what keeps every annotation in the record of its own second', () => {
    const night = info({ records: 90, annotations });
    const writer = createEdfWriter(night);
    const needed = annotationBytesNeeded(annotations, 90);
    expect(writer.annotationBytesPerRecord).toBe(needed);
    expect(writer.leftOver).toEqual([]);
    const records = entriesByRecord(writer, night);
    for (const annotation of annotations) {
      const texts = records[Math.floor(annotation.onset)]!.map((entry) => entry.text);
      expect(texts).toContain(annotation.text);
    }
  });

  it('is the length of the most crowded second, in whole samples of both formats', () => {
    // Second 31 holds "+31" 20 20 0, then "+31.004" 20 "K-complex" 20 0, "+31.5" 21 "4.25" 20 "Arousal" 20 0
    // and "+31.75" 21 "1.5" 20 "Limb movement" 20 0: 6 + 19 + 20 + 26 bytes.
    expect(annotationBytesNeeded(annotations, 90)).toBe(72);
    expect(annotationBytesNeeded(annotations, 90) % 6).toBe(0);
    for (const format of ['edf', 'bdf'] as const) {
      const writer = createEdfWriter(info({ format, records: 90, annotations }));
      expect(writer.annotationBytesPerRecord).toBe(72);
      expect(writer.leftOver).toEqual([]);
    }
    // One byte less than the crowd needs, and one of the three has to move on.
    const tight = info({ records: 90, annotations, annotationBytesPerRecord: 70 });
    const moved = entriesByRecord(createEdfWriter(tight), tight);
    expect(moved[31]!.map((entry) => entry.text)).toEqual(['', 'K-complex', 'Arousal']);
    expect(moved[32]!.map((entry) => entry.text)).toEqual(['', 'Limb movement']);
  });

  it('is never less than the start time of the last record takes', () => {
    expect(annotationBytesNeeded([], 60)).toBe(6);
    expect(annotationBytesNeeded([], 28800)).toBe(12);
    expect(createEdfWriter(info({ records: 28800 })).annotationBytesPerRecord).toBe(12);
  });

  it('refuses the same annotations as the writer', () => {
    expect(() => annotationBytesNeeded([{ onset: 0, text: '' }], 10)).toThrow(/no text/);
    expect(() => annotationBytesNeeded([], 0)).toThrow(/records/);
  });
});

describe('the sleep stages', () => {
  it('have the standard texts', () => {
    expect(SLEEP_STAGE_TEXT).toEqual({
      W: 'Sleep stage W',
      N1: 'Sleep stage N1',
      N2: 'Sleep stage N2',
      N3: 'Sleep stage N3',
      R: 'Sleep stage R'
    });
    expect(SLEEP_EPOCH_SECONDS).toBe(30);
  });

  it('become one annotation of 30 seconds for each epoch', () => {
    expect(sleepStageAnnotations(['W', 'N1', 'N2', 'N3', 'R'])).toEqual([
      { onset: 0, duration: 30, text: 'Sleep stage W' },
      { onset: 30, duration: 30, text: 'Sleep stage N1' },
      { onset: 60, duration: 30, text: 'Sleep stage N2' },
      { onset: 90, duration: 30, text: 'Sleep stage N3' },
      { onset: 120, duration: 30, text: 'Sleep stage R' }
    ]);
  });
});

describe('the same input', () => {
  const signals = [
    signal({ samplesPerRecord: 64 }),
    signal({ label: 'ECG', unit: 'mV', physicalMin: -5, physicalMax: 5, samplesPerRecord: 16 })
  ];
  const annotations: EdfAnnotation[] = [
    ...sleepStageAnnotations(['N2', 'N3']),
    { onset: 12.5, duration: 4.2, text: 'Arousal' },
    { onset: 12.75, duration: 1.5, text: 'Limb movement' },
    { onset: 12.75, duration: 1.5, text: 'Limb movement' },
    { onset: 47.123, duration: 2, text: 'Rêve 夢 \u{1d6fc}' },
    { onset: 59.5, text: 'Lights on' }
  ];
  /** A second of both signals: a ramp and a square wave, in plain arithmetic. */
  const second = (index: number): Float32Array[] =>
    signals.map((each, s) =>
      Float32Array.from({ length: each.samplesPerRecord }, (_, i) => {
        const n = index * each.samplesPerRecord + i;
        return s === 0 ? ((n % 200) - 100) * 0.5 : n % 16 < 8 ? 1.5 : -0.5;
      })
    );
  const whole = (writer: EdfWriter, order: number[]): Uint8Array[] => {
    const records: Uint8Array[] = [];
    for (const index of order) records[index] = writer.record(index, second(index));
    return records;
  };
  const inOrder = Array.from({ length: 60 }, (_, index) => index);

  for (const format of ['edf', 'bdf'] as const) {
    const night = info({ format, signals, records: 60, annotations });

    it(`gives the same ${format} bytes twice`, () => {
      const one = createEdfWriter(night);
      const two = createEdfWriter(info({ format, signals, records: 60, annotations: annotations.map((each) => ({ ...each })) }));
      expect(two.header).toEqual(one.header);
      expect(whole(two, inOrder)).toEqual(whole(one, inOrder));
      expect(one.record(7, second(7))).toEqual(one.record(7, second(7)));
    });

    it(`gives the same ${format} bytes whatever order the annotations are listed in`, () => {
      const turned = [...annotations].reverse();
      const mixed = [...annotations.slice(3), ...annotations.slice(0, 3)];
      const first = whole(createEdfWriter(night), inOrder);
      expect(whole(createEdfWriter({ ...night, annotations: turned }), inOrder)).toEqual(first);
      expect(whole(createEdfWriter({ ...night, annotations: mixed }), inOrder)).toEqual(first);
    });

    it(`gives the same ${format} bytes whatever order the records are made in`, () => {
      const writer = createEdfWriter(night);
      const first = whole(writer, inOrder);
      const backwards = [...inOrder].reverse();
      const scattered = inOrder.map((index) => (index * 37 + 11) % 60);
      expect(new Set(scattered).size).toBe(60);
      expect(whole(writer, backwards)).toEqual(first);
      expect(whole(writer, scattered)).toEqual(first);
      expect(whole(createEdfWriter(night), scattered)).toEqual(first);
    });

    it(`writes one ${format} record into bytes it is given, over whatever was there`, () => {
      const writer = createEdfWriter(night);
      const pool = new Uint8Array(3 * writer.bytesPerRecord).fill(0xaa);
      const into = pool.subarray(writer.bytesPerRecord, 2 * writer.bytesPerRecord);
      expect(writer.record(12, second(12), into)).toBe(into);
      expect(into).toEqual(writer.record(12, second(12)));
      // Nothing is written outside the place given.
      expect(pool.subarray(0, writer.bytesPerRecord).every((byte) => byte === 0xaa)).toBe(true);
      expect(pool.subarray(2 * writer.bytesPerRecord).every((byte) => byte === 0xaa)).toBe(true);
    });
  }

  it('gives bytes that are known in advance', () => {
    // A checksum of a whole small file, so that a change in any byte shows.
    const checksum = (parts: Uint8Array[]): string => {
      let hash = 0x811c9dc5;
      for (const part of parts) for (const byte of part) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
      return hash.toString(16).padStart(8, '0');
    };
    const sums = (['edf', 'bdf'] as const).map((format) => {
      const writer = createEdfWriter(info({ format, signals, records: 60, annotations }));
      return checksum([writer.header, ...whole(writer, inOrder)]);
    });
    expect(sums).toEqual(['b4576242', '68fd374c']);
  });
});
