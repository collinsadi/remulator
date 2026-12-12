import { describe, expect, it } from 'vitest';
import { fft, fftPlan } from '../src/core/fft.ts';
import { implant as implantParams } from '../src/params/rat.ts';
import { createRatSignals, ratDay, ratFile, recordRat, RAT_BLOCK, RAT_FS, tetheredImplant } from '../src/rat/index.ts';

const day = ratDay(7, { hours: 1 });
const recording = recordRat(createRatSignals(day));

const text = (bytes: Uint8Array, from: number, length: number): string =>
  new TextDecoder().decode(bytes.subarray(from, from + length)).trimEnd();

describe('a rat’s implant', () => {
  it('records the frontal and the parietal EEG and the neck’s EMG, each with its filters', () => {
    const implant = tetheredImplant();
    expect(implant.channels.map((c) => c.label)).toEqual(['EEG Frontal', 'EEG Parietal', 'EMG Neck']);
    expect(implant.rate).toBe(RAT_FS);
    const [frontal, , neck] = implant.channels;
    expect([frontal!.highPassHz, frontal!.lowPassHz]).toEqual([implantParams.eegHighPass, implantParams.eegLowPass]);
    expect([neck!.highPassHz, neck!.lowPassHz]).toEqual([implantParams.emgHighPass, implantParams.emgLowPass]);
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
    expect(prefilter(0)).toBe(`HP:${implantParams.eegHighPass}Hz LP:${implantParams.eegLowPass}Hz`);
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
