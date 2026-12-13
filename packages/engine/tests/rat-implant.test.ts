import { describe, expect, it } from 'vitest';
import { fft, fftPlan } from '../src/core/fft.ts';
import { RAT_TOPICS, ratImplantFromFile } from '../src/rat/implant-file.ts';
import telemeteredFile from '../src/rat/implants/telemetered.json' with { type: 'json' };
import tethered from '../src/rat/implants/tethered.json' with { type: 'json' };
import {
  createRatSignals,
  ratDay,
  ratFile,
  RAT_IMPLANTS,
  ratImplantById,
  recordRat,
  RAT_BLOCK,
  RAT_FS,
  tetheredImplant
} from '../src/rat/index.ts';

const day = ratDay(7, { hours: 1 });
const recording = recordRat(createRatSignals(day));

const text = (bytes: Uint8Array, from: number, length: number): string =>
  new TextDecoder().decode(bytes.subarray(from, from + length)).trimEnd();

describe('a rat’s implant', () => {
  it('records the frontal and the parietal EEG and the neck’s EMG, each with its filters', () => {
    const implant = tetheredImplant();
    expect(implant.channels.map((c) => c.label)).toEqual(['EEG Frontal', 'EEG Parietal', 'EMG Neck']);
    expect(implant.rate).toBe(RAT_FS);
    expect(implant.link).toBe('tether');
    const [frontal, parietal, neck] = implant.channels;
    expect([frontal!.highPassHz, frontal!.lowPassHz]).toEqual([0.1, 40]);
    expect([neck!.highPassHz, neck!.lowPassHz]).toEqual([10, 100]);
    expect(frontal!.transducer).toBe('Steel skull screw at AP +2 ML 2 mm; reference over the cerebellum');
    expect(parietal!.transducer).toBe('Steel skull screw at AP -2 ML 2 mm; reference over the cerebellum');
    expect(neck!.transducer).toBe('Two stainless steel wires in the neck muscles');
  });

  it('makes any block alike on its own and after the ones before it', () => {
    for (const index of [0, 1, 2, 400]) {
      const alone = recordRat(createRatSignals(day)).block(index);
      const playing = recordRat(createRatSignals(day));
      for (let b = Math.max(0, index - 3); b < index; b += 1) playing.block(b);
      const after = playing.block(index);
      for (let c = 0; c < alone.length; c += 1) expect(Buffer.from(after[c]!.buffer).equals(Buffer.from(alone[c]!.buffer))).toBe(true);
    }
    expect(() => recording.block(recording.blocks)).toThrow(RangeError);
  });

  it('keeps out of each channel what its filters take away', () => {
    const plan = fftPlan(RAT_BLOCK);
    const power = (x: Float32Array, low: number, high: number): number => {
      const re = Float64Array.from(x);
      const im = new Float64Array(RAT_BLOCK);
      fft(plan, re, im);
      let sum = 0;
      for (let k = Math.ceil((low * RAT_BLOCK) / RAT_FS); k < (high * RAT_BLOCK) / RAT_FS; k += 1) sum += re[k]! * re[k]! + im[k]! * im[k]!;
      return sum;
    };
    let slowNeck = 0;
    let fastNeck = 0;
    let fastEeg = 0;
    let usualEeg = 0;
    for (let b = 100; b < 140; b += 1) {
      const [frontal, , neck] = recording.block(b);
      slowNeck += power(neck!, 0.5, 4);
      fastNeck += power(neck!, 20, 90);
      fastEeg += power(frontal!, 80, 120);
      usualEeg += power(frontal!, 0.5, 30);
    }
    expect(slowNeck).toBeLessThan(fastNeck / 1000);
    expect(fastEeg).toBeLessThan(usualEeg / 1000);
  });
});

describe('a rat’s file', () => {
  const file = ratFile(recording, { lightsOn: 7 * 60 });

  it('says what it holds in its header', () => {
    const { header } = file;
    expect(text(header, 8, 80)).toBe('rat-seed-7 M X Simulated_rat');
    expect(text(header, 88, 80)).toMatch(/^Startdate 01-JAN-2026 Remulator Simulated rat-tethered_model_\d+$/);
    expect(text(header, 168, 16)).toBe('01.01.2607.00.00');
    expect(Number(text(header, 236, 8))).toBe(day.seconds);
    const signals = Number(text(header, 252, 4));
    expect(signals).toBe(4);
    const labels = [0, 1, 2, 3].map((i) => text(header, 256 + 16 * i, 16));
    expect(labels).toEqual(['EEG Frontal', 'EEG Parietal', 'EMG Neck', 'EDF Annotations']);
    const prefilter = (i: number): string => text(header, 256 + signals * (16 + 80 + 8 + 8 + 8 + 8 + 8) + 80 * i, 80);
    expect(prefilter(0)).toBe('HP:0.1Hz LP:40Hz');
    expect(prefilter(2)).toBe('HP:10Hz LP:100Hz');
    expect(file.bytes).toBe(header.length + file.records * file.record(0).length);
  });

  it('holds in each record the implant’s samples for that second', () => {
    for (const r of [0, 5, 1801]) {
      const bytes = file.record(r);
      const block = recording.block(Math.floor(r / 4));
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const channels = tetheredImplant().channels;
      for (let c = 0; c < channels.length; c += 1) {
        const range = channels[c]!.range;
        for (let n = 0; n < RAT_FS; n += 1) {
          const digital = view.getInt16(2 * (c * RAT_FS + n), true);
          const physical = -range + ((digital + 32768) * (2 * range)) / 65535;
          expect(Math.abs(physical - block[c]![(r % 4) * RAT_FS + n]!)).toBeLessThanOrEqual((2 * range) / 65535);
        }
      }
    }
  });
});

describe('a rat’s implant as a file', () => {
  const faultsOf = (change: (file: Record<string, unknown>) => void): string => {
    const file = structuredClone(tethered) as Record<string, unknown>;
    change(file);
    try {
      ratImplantFromFile(file);
      return '';
    } catch (error) {
      return (error as Error).message;
    }
  };

  it('gives every part of each implant’s description a source, or calls it a stand-in', () => {
    for (const implant of Object.values(RAT_IMPLANTS)) {
      const covered = new Set(implant.facts.flatMap((fact) => fact.covers));
      expect([...covered].sort(), implant.id).toEqual([...RAT_TOPICS].sort());
      for (const fact of implant.facts) if (fact.status === 'read') expect(fact.source, implant.id).toBeTruthy();
    }
  });

  it('is refused with every fault it has, in one message', () => {
    const said = faultsOf((file) => {
      file.rate = 500;
      file.link = 'wifi';
      const [frontal, , neck] = file.channels as Record<string, unknown>[];
      frontal!.ahead = 12;
      frontal!.lowPassHz = 200;
      neck!.side = 2;
      file.facts = (file.facts as Record<string, unknown>[]).filter((fact) => !(fact.covers as string[]).includes('range'));
    });
    expect(said).toMatch(/^Implant file "rat-tethered" has 6 faults:/);
    for (const part of [
      '"rate" must be 256',
      '"link" must be tether or radio',
      '"ahead"',
      '"lowPassHz"',
      'no "ahead", "side" or "against"',
      'No fact covers "range"'
    ])
      expect(said).toContain(part);
  });

  it('reads a screw against another where its channel says so, and asks for a reference only where one is used', () => {
    const said = faultsOf((file) => {
      const [frontal, , neck] = file.channels as Record<string, unknown>[];
      frontal!.against = { over: 'frontal', ahead: 2, side: 2 };
      neck!.against = { over: 'parietal', ahead: -2, side: 2 };
      delete file.reference;
    });
    expect(said).toContain('"against" must give the other screw it is read against');
    expect(said).toContain('wires in a muscle have no "ahead", "side" or "against"');
    expect(said).toContain('"reference" must say what a screw is read against');
    expect(ratImplantById('rat-telemetered').channels[0]!.minus).toBe('parietal');
    expect(() => ratImplantById('rat-wireless')).toThrow('The implants are rat-tethered and rat-telemetered.');
  });

  it('refuses an EMG over the cortex, two channels of one label, and a figure read without its source', () => {
    const said = faultsOf((file) => {
      const channels = file.channels as Record<string, unknown>[];
      channels[2]!.over = 'frontal';
      channels[1]!.label = 'EEG Frontal';
      delete (file.facts as Record<string, unknown>[])[0]!.source;
    });
    expect(said).toContain('"over" must be neck for an EMG channel');
    expect(said).toContain('Two channels share the label "EEG Frontal"');
    expect(said).toContain('a figure that was read needs a "source"');
    expect(faultsOf(() => undefined)).toBe('');
  });
});

describe('a telemetered implant', () => {
  const telemetered = ratImplantById('rat-telemetered');
  const signals = createRatSignals(day);

  it('records one EEG between the two screws and the neck, through what its transmitter passes', () => {
    expect(telemetered.link).toBe('radio');
    expect(telemetered.channels.map((c) => c.label)).toEqual(['EEG Fr-Par', 'EMG Neck']);
    const [eeg, neck] = telemetered.channels;
    expect([eeg!.source, eeg!.minus]).toEqual(['frontal', 'parietal']);
    expect([eeg!.highPassHz, eeg!.lowPassHz, eeg!.range]).toEqual([1, 40, 1250]);
    expect([neck!.highPassHz, neck!.lowPassHz, neck!.range]).toEqual([10, 50, 1250]);
    expect(eeg!.transducer).toBe('Steel skull screws at AP +1.1 ML 1.1 mm against one at AP -3 ML 1.5 mm');
  });

  it('gives the frontal screw less the parietal, as the two read apart through the same filters give it', () => {
    const file = structuredClone(telemeteredFile) as Record<string, unknown>;
    const place = { highPassHz: 1, lowPassHz: 40, range: 1250 };
    file.channels = [
      { label: 'F', kind: 'eeg', over: 'frontal', ahead: 1.1, side: 1.1, ...place },
      { label: 'P', kind: 'eeg', over: 'parietal', ahead: -3, side: 1.5, ...place },
      { label: 'F-P', kind: 'eeg', over: 'frontal', ahead: 1.1, side: 1.1, against: { over: 'parietal', ahead: -3, side: 1.5 }, ...place }
    ];
    file.reference = 'over the cerebellum';
    const [frontal, parietal, apart] = recordRat(signals, ratImplantFromFile(file)).block(100);
    let most = 0;
    for (let n = 0; n < RAT_BLOCK; n += 1) most = Math.max(most, Math.abs(apart![n]! - (frontal![n]! - parietal![n]!)));
    expect(most).toBeLessThan(1e-3);
    expect(Math.max(...apart!.map(Math.abs))).toBeGreaterThan(1);
  });

  it('has no tugs, and its file names it and its filters', () => {
    const through = recordRat(signals, telemetered);
    expect(through.tugs.count).toBe(0);
    const { header } = ratFile(through, { lightsOn: 7 * 60 });
    expect(text(header, 88, 80)).toMatch(/ rat-telemetered_model_\d+$/);
    const signalCount = Number(text(header, 252, 4));
    expect(signalCount).toBe(3);
    expect([0, 1, 2].map((i) => text(header, 256 + 16 * i, 16))).toEqual(['EEG Fr-Par', 'EMG Neck', 'EDF Annotations']);
    const prefilter = (i: number): string => text(header, 256 + signalCount * (16 + 80 + 8 + 8 + 8 + 8 + 8) + 80 * i, 80);
    expect([prefilter(0), prefilter(1)]).toEqual(['HP:1Hz LP:40Hz', 'HP:10Hz LP:50Hz']);
  });
});
