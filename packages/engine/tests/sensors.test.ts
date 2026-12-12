import { describe, expect, it } from 'vitest';
import { checksumOf } from '../src/core/checksum.ts';
import { recordNight } from '../src/export/recording.ts';
import { KIT_NIGHTS, kitConfig } from '../src/export/kit.ts';
import { createNight } from '../src/night.ts';
import { POSITIONS } from '../src/score/drivers.ts';
import { oxygenAt } from '../src/synth/body-sources.ts';
import { createMotion, inHead, postureOf, type MotionReading } from '../src/sensors/motion.ts';
import { pulseRatio730, ratioAt, saturationFor } from '../src/sensors/optics.ts';
import { bitsFor } from '../src/sensors/sensor.ts';
import type { Lens } from '../src/types.ts';
import { motion as motionParams, optics as opticsParams } from '../src/params/sensors.ts';
import { ordinaryNight } from './fixtures.ts';

const FIT = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 } as const;
const UP = [0, 0, 1] as const;
const close = (a: readonly number[], b: readonly number[], within: number): boolean =>
  a.every((value, i) => Math.abs(value - b[i]!) <= within);
const mean = (values: ArrayLike<number>): number => Array.from(values).reduce((a, b) => a + b, 0) / values.length;

describe('how the head lies, as a sensor of motion reads it', () => {
  it('reads 1 g along whichever of the head’s axes is up', () => {
    const up = (position: string, facesRight = false): number[] => inHead(postureOf(POSITIONS.indexOf(position as never), facesRight), UP);
    // On the back the forehead is up, tipped a little toward the feet by the pillow.
    const bow = (motionParams.pillowBowDeg * Math.PI) / 180;
    expect(close(up('back'), [Math.cos(bow), 0, Math.sin(bow)], 1e-9)).toBe(true);
    // On a side, the ear that is up: the right ear lying on the left, and the left on the right.
    expect(close(up('left'), [0, -1, 0], 1e-9)).toBe(true);
    expect(close(up('right'), [0, 1, 0], 1e-9)).toBe(true);
    // On the front with the face turned to the right, the left cheek is on the pillow: much as on the left side.
    const down = (motionParams.frontFaceDownDeg * Math.PI) / 180;
    expect(close(up('front', true), [-Math.sin(down), -Math.cos(down), 0], 1e-9)).toBe(true);
    expect(close(up('front', false), [-Math.sin(down), Math.cos(down), 0], 1e-9)).toBe(true);
    // Sitting up, the crown is up, the head bowed a little.
    expect(up('upright')[2]).toBeGreaterThan(0.98);
  });

  const night = createNight(ordinaryNight(4));
  const sensors = night.sensorsFor({ device: 'forehead-4', fit: FIT, room: night.config.night.room })!;
  const moves = night.score.drivers.moves;

  it('shows each change of position: a burst of turning, and gravity where the new position puts it', () => {
    expect(moves.count).toBeGreaterThan(5);
    for (let i = 0; i < moves.count; i += 1) {
      const start = moves.columns.start[i]!;
      const end = start + moves.columns.duration[i]!;
      const during = sensors.window({ from: start, to: end }).streams.find((one) => one.name === 'motion')!;
      const turning = Math.max(...[3, 4, 5].flatMap((c) => Array.from(during.data[c]!, Math.abs)));
      expect(turning).toBeGreaterThan(20);
      // Settled again, gravity is within the spread of how a head settles of the new position's.
      const after = sensors.window({ from: end + 5, to: end + 15 }).streams.find((one) => one.name === 'motion')!;
      const g = [0, 1, 2].map((c) => mean(after.data[c]!));
      const to = moves.columns.to[i]!;
      const expected = [true, false].map((right) => inHead(postureOf(to, right), UP));
      const angle = Math.min(
        ...expected.map((e) => Math.acos(Math.min(1, (g[0]! * e[0] + g[1]! * e[1] + g[2]! * e[2]) / Math.hypot(...g))))
      );
      expect(angle).toBeLessThan((25 * Math.PI) / 180);
      expect(Math.hypot(...g)).toBeCloseTo(1, 1);
    }
  });

  it('is still between moves but for the breath and the beat of the heart', () => {
    const motion = createMotion(night.score);
    const reading: MotionReading = { acceleration: [0, 0, 0], rotation: [0, 0, 0], magnetic: [0, 0, 0] };
    const quiet = moves.columns.start[0]! - 120;
    let fastest = 0;
    for (let t = quiet; t < quiet + 60; t += 1 / 52) {
      motion.read(t, reading);
      fastest = Math.max(fastest, Math.hypot(...reading.rotation));
      expect(Math.hypot(...reading.acceleration)).toBeCloseTo(1, 1);
    }
    expect(fastest).toBeGreaterThan(0.05);
    expect(fastest).toBeLessThan(3);
  });
});

describe('the light at the forehead, as the band’s optical sensors read it', () => {
  const config = kitConfig(KIT_NIGHTS[1]!);
  const night = createNight(config);
  const lens: Lens = { device: 'forehead-4', fit: FIT, room: config.night.room };
  const sensors = night.sensorsFor(lens)!;
  const optics = (from: number, to: number) => sensors.window({ from, to }).streams.find((one) => one.name === 'optics')!;

  it('dims a little with each beat of the heart, a moment after it', () => {
    for (const from of [1800, 9000, 20000]) {
      const stream = optics(from, from + 60);
      const light = stream.data[stream.channels.indexOf('LI 850')]!;
      // The light is least when the swell of blood is greatest: one trough for each beat, the
      // least light within a quarter of a second either side, and a good part of a pulse below the most.
      const smooth = (n: number): number => (light[n - 2]! + light[n - 1]! + light[n]! + light[n + 1]! + light[n + 2]!) / 5;
      const deep = 0.3 * opticsParams.nearPulse * mean(light);
      const troughs: number[] = [];
      for (let n = 26; n < light.length - 26; n += 1) {
        const value = smooth(n);
        let least = true;
        let most = -Infinity;
        for (let k = n - 16; k <= n + 16; k += 1) {
          if (k !== n && (smooth(k) < value || (k > n && smooth(k) === value))) least = false;
          most = Math.max(most, smooth(k));
        }
        if (least && most - value > deep) troughs.push(from + n / 64);
      }
      // The beats whose troughs fall where they are looked for: each wave begins to rise as it
      // reaches the forehead, and is at its height a little after.
      const lagged = opticsParams.arrivalSeconds + opticsParams.pulseWaves[0]![0];
      const beats = Array.from(night.score.heartbeats.columns.start).filter((t) => t + lagged >= from + 0.5 && t + lagged < from + 59.5);
      expect(Math.abs(troughs.length - beats.length)).toBeLessThanOrEqual(1);
      const lag = beats.map((beat) => Math.min(...troughs.map((t) => Math.abs(t - beat - lagged))));
      expect(mean(lag)).toBeLessThan(0.05);
    }
  });

  it('gives back the oxygen of the blood by the oximeter’s ratio of ratios, and its fall after breathing stops', () => {
    // The usual calibration and the model agree by construction; what is checked here is that the
    // samples carry it, through noise, breath and the slow changes on top.
    expect(saturationFor(ratioAt(97))).toBeCloseTo(97, 9);
    expect(pulseRatio730(97)).toBeLessThan(pulseRatio730(80));
    const sizeOf = (light: Float32Array): number => {
      // The pulse alone: what is left once the second around each sample is taken away.
      let squares = 0;
      let level = 0;
      let count = 0;
      for (let n = 32; n < light.length - 32; n += 1) {
        let around = 0;
        for (let k = -32; k < 32; k += 1) around += light[n + k]!;
        around /= 64;
        squares += (light[n]! - around) ** 2;
        level += around;
        count += 1;
      }
      return Math.sqrt(squares / count) / (level / count);
    };
    const errors: number[] = [];
    for (let from = 1200; from < 27000; from += 600) {
      const stream = optics(from, from + 20);
      const red = stream.data[stream.channels.indexOf('LI 660')]!;
      const infrared = stream.data[stream.channels.indexOf('LI 850')]!;
      const read = saturationFor(sizeOf(red) / sizeOf(infrared));
      const truth = oxygenAt(night.score, Math.round(from + 10 + opticsParams.foreheadLeadSeconds));
      errors.push(read - truth);
    }
    // Read from the samples, within a few points of the blood's oxygen, most of the time.
    errors.sort((a, b) => Math.abs(a) - Math.abs(b));
    expect(Math.abs(errors[Math.floor(errors.length * 0.8)]!)).toBeLessThan(4);
  });

  it('holds a full battery at lights-out that is empty as the recording ends', () => {
    const at = (time: number): number =>
      sensors.window({ from: time, to: time + 1 }).streams.find((one) => one.name === 'battery')!.data[0]![0]!;
    expect(at(0)).toBe(100);
    expect(at(3600)).toBeCloseTo(90, 0);
    // In the band's own steps of a 256th of a percent, never above how full it is.
    expect(Number.isInteger(at(5000) * 256)).toBe(true);
    expect(at(5000)).toBeLessThanOrEqual(100 * (1 - 5000 / 36000));
  });
});

describe('a band’s sensors in a file', () => {
  const config = ordinaryNight(4);
  const night = createNight(config);
  const band: Lens = { device: 'forehead-4', fit: FIT, room: config.night.room };

  it('are written after the channels, in BDF+ where they need more than the 16 bits of EDF+', () => {
    const plain = recordNight(night, band);
    expect(plain.sensors).toEqual([]);
    expect(plain.format).toBe('edf');
    const full = recordNight(night, band, { sensors: true });
    expect(full.format).toBe('bdf');
    expect(full.channels.map((one) => one.label)).toEqual(['TP9', 'AF7', 'AF8', 'TP10']);
    expect(full.sensors).toHaveLength(23);
    expect(bitsFor(full.sensors.find((one) => one.kind === 'optical')!)).toBe(20);
    expect(bitsFor(full.sensors.find((one) => one.kind === 'acceleration')!)).toBe(16);
    // Four channels, twenty-three sensors and the annotations: 256 bytes for the file and 256 for each.
    expect(full.header.length).toBe(256 * 29);
    expect(full.records).toBe(plain.records);
    // A second: three bytes a sample, of 4 × 256, 6 × 52, 16 × 64 and 1, and the annotations.
    expect(full.record(100).length - 3 * (4 * 256 + 6 * 52 + 16 * 64 + 1)).toBeGreaterThan(0);
    // EDF+ would lose the steps of the light: it is refused, and says why.
    expect(() => recordNight(night, band, { sensors: true, format: 'edf' })).toThrow(/20 bits, and EDF\+ keeps 16/);
    // A band whose sensors fit in 16 bits keeps EDF+.
    const dry = recordNight(night, { ...band, device: 'dry-headband' }, { sensors: true });
    expect(dry.format).toBe('edf');
    expect(dry.sensors.map((one) => one.label)).toEqual(['ACC X', 'ACC Y', 'ACC Z']);
  });

  it('are the same from the same night, and leave the channels as they were', () => {
    const again = createNight(config);
    const a = recordNight(night, band, { sensors: true });
    const b = recordNight(again, band, { sensors: true });
    for (const index of [0, 777, 20000]) expect(checksumOf(a.record(index))).toBe(checksumOf(b.record(index)));
    // The channels' samples are those of a file without the sensors.
    const plain = recordNight(again, band, { format: 'bdf' });
    const header = (one: typeof a, index: number) => one.record(index).subarray(0, 3 * 4 * 256);
    expect(checksumOf(header(a, 777))).toBe(checksumOf(header(plain, 777)));
  });
});
