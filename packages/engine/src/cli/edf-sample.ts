// Writes a small EDF+ or BDF+ file with known content, and beside it what a reader should find there.
//
//   node packages/engine/src/cli/edf-sample.ts <out.edf> [edf|bdf]
//
// The file holds one minute: four signals at three sampling rates and forty annotations. Every
// signal is a simple wave made with plain arithmetic, so a check in another language can work the
// values out again from the description of the wave. What a reader should find is written to
// <out>.expected.json. Without the second argument, a name that ends in .bdf gets the 24-bit form.

import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { createEdfWriter, sleepStageAnnotations } from '../edf/edf.ts';
import type { EdfAnnotation, EdfFormat, EdfInfo, EdfSignal } from '../edf/edf.ts';

/** A wave whose value at sample n needs nothing but whole-number arithmetic and one division. */
type Wave =
  | { kind: 'saw'; period: number; low: number; high: number }
  | { kind: 'square'; period: number; low: number; high: number }
  | { kind: 'triangle'; period: number; low: number; high: number }
  | { kind: 'steps'; count: number; first: number; step: number };

function waveAt(wave: Wave, n: number): number {
  switch (wave.kind) {
    case 'saw':
      // Climbs from low towards high over a period, then starts again.
      return wave.low + ((wave.high - wave.low) * (n % wave.period)) / wave.period;
    case 'square':
      // High for the first half of a period, low for the second.
      return n % wave.period < wave.period / 2 ? wave.high : wave.low;
    case 'triangle': {
      // Climbs from low to high over half a period and comes back down over the other half.
      const place = n % wave.period;
      const half = wave.period / 2;
      return wave.low + ((wave.high - wave.low) * (place < half ? place : wave.period - place)) / half;
    }
    case 'steps':
      // A staircase of `count` steps, then back to the first.
      return wave.first + wave.step * (n % wave.count);
  }
}

/** The length of the file in one-second records. */
const RECORDS = 60;
/** How many samples of each signal are listed in what a reader should find. */
const FIRST = 20;

const SIGNALS: { signal: EdfSignal; wave: Wave }[] = [
  {
    signal: {
      label: 'EEG F4-M1',
      transducer: 'AgAgCl cup electrode',
      unit: 'uV',
      physicalMin: -3276.8,
      physicalMax: 3276.7,
      prefilter: 'HP:0.3Hz LP:35Hz N:50Hz',
      samplesPerRecord: 256
    },
    wave: { kind: 'saw', period: 512, low: -128, high: 128 }
  },
  {
    signal: {
      label: 'ECG',
      transducer: 'AgAgCl electrode',
      unit: 'mV',
      physicalMin: -5,
      physicalMax: 5,
      prefilter: 'HP:0.3Hz LP:70Hz N:50Hz',
      samplesPerRecord: 256
    },
    wave: { kind: 'square', period: 256, low: -0.5, high: 1.5 }
  },
  {
    // The wave goes past the physical range at both ends, so its peaks are stored as the ends of the range.
    signal: {
      label: 'Resp nasal',
      transducer: 'Nasal pressure cannula',
      unit: 'cmH2O',
      physicalMin: -2,
      physicalMax: 2,
      prefilter: 'LP:15Hz',
      samplesPerRecord: 32
    },
    wave: { kind: 'triangle', period: 128, low: -2.5, high: 2.5 }
  },
  {
    signal: {
      label: 'SaO2',
      transducer: 'Finger pulse oximeter',
      unit: '%',
      physicalMin: 0,
      physicalMax: 100,
      prefilter: '',
      samplesPerRecord: 1
    },
    wave: { kind: 'steps', count: 5, first: 97, step: -0.5 }
  }
];

/** Onsets and durations are given in whole milliseconds, so the seconds are the plainest numbers possible. */
function event(onsetMs: number, text: string, durationMs?: number): EdfAnnotation {
  return durationMs === undefined ? { onset: onsetMs / 1000, text } : { onset: onsetMs / 1000, duration: durationMs / 1000, text };
}

function sampleAnnotations(): EdfAnnotation[] {
  const list: EdfAnnotation[] = [
    // Two epochs of 30 seconds.
    ...sleepStageAnnotations(['W', 'N1']),
    // Some share a second with a stage or with each other, and two share an onset.
    event(0, 'Lights off'),
    event(500, 'Calibration mark', 0),
    event(12500, 'Arousal', 4200),
    event(12750, 'Limb movement', 1500),
    event(12900, 'Limb movement', 600),
    event(20004, 'Obstructive apnea', 11250),
    event(30000, 'Body position supine'),
    event(33500, 'Oxygen desaturation', 9999),
    event(41008, 'Arousal', 3500),
    event(45000, 'Hypopnea', 10500),
    // Characters that take two, three and four bytes each. The last is written by its number.
    event(47123, 'Rêve éveillé: 夢, ondes α de 12 µV, \u{1d6fc}', 2000),
    event(59500, 'Lights on')
  ];
  for (let k = 0; k < 12; k += 1) list.push(event(3250 + 4500 * k, 'Sleep spindle', 500 + 125 * (k % 4)));
  for (let k = 0; k < 8; k += 1) list.push(event(5004 + 6371 * k, 'K-complex', 750));
  for (let k = 0; k < 6; k += 1) list.push(event(31250 + 4300 * k, 'Rapid eye movement'));
  return list;
}

function main(): void {
  const out = process.argv[2];
  const asked = process.argv[3] ?? (out?.toLowerCase().endsWith('.bdf') ? 'bdf' : 'edf');
  if (out === undefined || (asked !== 'edf' && asked !== 'bdf')) {
    console.error('Usage: node packages/engine/src/cli/edf-sample.ts <out.edf> [edf|bdf]');
    process.exitCode = 2;
    return;
  }
  const format: EdfFormat = asked;
  const sampleBytes = format === 'bdf' ? 3 : 2;
  const digitalMin = format === 'bdf' ? -8388608 : -32768;
  const digitalMax = format === 'bdf' ? 8388607 : 32767;

  const annotations = sampleAnnotations();
  const info: EdfInfo = {
    format,
    patient: { code: 'RM-0007', sex: 'F', birthdate: { year: 1990, month: 5, day: 17 }, name: 'Sample Sleeper' },
    recording: {
      start: { year: 2026, month: 11, day: 30, hour: 22, minute: 45, second: 10 },
      admin: 'PSG-0001',
      technician: 'Night shift',
      equipment: 'Virtual PSG'
    },
    signals: SIGNALS.map(({ signal }) => signal),
    records: RECORDS,
    annotations
  };
  const writer = createEdfWriter(info);
  if (writer.leftOver.length > 0) throw new Error(`${writer.leftOver.length} annotations found no room.`);

  // The header, then the records in order. The first samples of each signal are read back from the
  // bytes on their way to the file.
  const first: number[][] = SIGNALS.map(() => []);
  const file = openSync(out, 'w');
  let written = writeSync(file, writer.header);
  for (let index = 0; index < RECORDS; index += 1) {
    const samples = SIGNALS.map(({ signal, wave }) => {
      const values = new Float32Array(signal.samplesPerRecord);
      for (let i = 0; i < values.length; i += 1) values[i] = waveAt(wave, index * signal.samplesPerRecord + i);
      return values;
    });
    const bytes = writer.record(index, samples);
    written += writeSync(file, bytes);

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    SIGNALS.forEach(({ signal }, s) => {
      const span = signal.physicalMax - signal.physicalMin;
      for (let i = 0; i < signal.samplesPerRecord && first[s]!.length < FIRST; i += 1) {
        const place = at + i * sampleBytes;
        const digital = sampleBytes === 2 ? view.getInt16(place, true) : view.getUint16(place, true) | (view.getInt8(place + 2) << 16);
        first[s]!.push(signal.physicalMin + ((digital - digitalMin) * span) / (digitalMax - digitalMin));
      }
      at += signal.samplesPerRecord * sampleBytes;
    });
  }
  closeSync(file);

  const expected = {
    format,
    records: RECORDS,
    start: '2026-11-30T22:45:10',
    patient: { code: 'RM-0007', sex: 'F', birthdate: '1990-05-17', name: 'Sample_Sleeper' },
    recording: { admin: 'PSG-0001', technician: 'Night_shift', equipment: 'Virtual_PSG' },
    signals: SIGNALS.map(({ signal, wave }, s) => ({
      label: signal.label,
      rate: signal.samplesPerRecord,
      unit: signal.unit,
      physicalMin: signal.physicalMin,
      physicalMax: signal.physicalMax,
      digitalMin,
      digitalMax,
      wave,
      first: first[s]
    })),
    annotations: annotations
      .map(({ onset, duration, text }) => ({ onset, duration: duration ?? null, text }))
      .sort((a, b) => a.onset - b.onset || (a.duration ?? -1) - (b.duration ?? -1) || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0))
  };
  writeFileSync(`${out}.expected.json`, `${JSON.stringify(expected, null, 2)}\n`);

  console.log(
    `${out}: ${written} bytes, a header of ${writer.header.length} and ${RECORDS} records of ${writer.bytesPerRecord}, ` +
      `${writer.annotationBytesPerRecord} of them for annotations. ${annotations.length} annotations.`
  );
}

main();
