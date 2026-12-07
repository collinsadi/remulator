import { describe, expect, it } from 'vitest';
import { DRY_HEADBAND, FOREHEAD_BAND, FRONTAL_BAND, LAB, SALINE_HEADSET } from '../src/devices.ts';
import { recordNight } from '../src/export/recording.ts';
import type { Device } from '../src/lens/device.ts';
import { createLens } from '../src/lens/lens.ts';
import { createClockedResampler, createResampler } from '../src/lens/resample.ts';
import { createNight } from '../src/night.ts';
import { buildScore } from '../src/score/score.ts';
import { BLOCK, FS } from '../src/synth/background.ts';
import { createSources } from '../src/synth/sources.ts';
import { ordinaryNight } from './fixtures.ts';
import { correlation, variance } from './measure.ts';

const HOUR = 3600;
const config = ordinaryNight(9);
const sources = createSources(buildScore(config));
const room = config.night.room;

/** A slow, smooth wave to resample: its value at any moment is known. */
const wave = (seconds: number): number => Math.sin(2 * Math.PI * 3 * seconds) + 0.5 * Math.sin(2 * Math.PI * 11.3 * seconds + 1);

describe('a resampler', () => {
  it('takes a channel late by what it is told', () => {
    const late = 0.0002;
    const resampler = createResampler(128, late);
    const input = Float32Array.from({ length: BLOCK + 2 * resampler.margin }, (_, i) => wave((i - resampler.margin) / FS));
    const out = new Float32Array(resampler.perBlock);
    resampler.block(input, out);
    for (let m = 10; m < resampler.perBlock; m += 37) expect(out[m]).toBeCloseTo(wave(m / 128 + late), 3);
    expect(() => createResampler(128, 0.01)).toThrow(RangeError);
  });

  it('follows a clock that runs fast or slow, and gives a sample the same value however it is reached', () => {
    for (const fast of [1.00004, 0.99997]) {
      const resampler = createClockedResampler(250, fast, 0.0001);
      const index = 5000;
      const need = resampler.needs(index);
      const input = Float32Array.from({ length: need.to - need.from }, (_, i) => wave((need.from + i) / FS));
      const out = new Float32Array(resampler.perBlock);
      resampler.block(index, input, need.from, out);
      // Sample n of the device is taken n / (rate × fast) seconds into the night.
      for (let m = 0; m < resampler.perBlock; m += 41) expect(out[m]).toBeCloseTo(wave((index * 1000 + m) / 250 / fast + 0.0001), 3);
      // By then the block has slid most of a second against the night's.
      const slid = (need.from + need.to) / 2 / FS - (index * 4 + 2);
      expect(Math.abs(slid)).toBeGreaterThan(0.4);
      expect(Math.sign(slid)).toBe(fast > 1 ? -1 : 1);
      // A longer stretch of input, starting earlier, changes nothing.
      const wider = Float32Array.from({ length: need.to - need.from + 300 }, (_, i) => wave((need.from - 200 + i) / FS));
      const again = new Float32Array(resampler.perBlock);
      resampler.block(index, wider, need.from - 200, again);
      expect(Array.from(again)).toEqual(Array.from(out));
    }
    expect(() => createClockedResampler(250, 1.01)).toThrow(RangeError);
  });
});

describe('a converter that reads its channels in turn', () => {
  it('takes each channel a little after the one before', () => {
    // Two channels on the same two electrodes: all that tells them apart is when the converter reads them.
    const one = { ...SALINE_HEADSET.channels[2]!, step: undefined };
    const twice: Device = { ...SALINE_HEADSET, id: 'twice', channels: [one, { ...one, label: 'again', fileLabel: 'EEG again' }] };
    delete (twice.channels[0] as { step?: number }).step;
    delete (twice.channels[1] as { step?: number }).step;
    const lens = createLens(sources, twice, room);
    let [cross, slope] = [0, 0];
    for (let index = 900; index < 930; index += 1) {
      const [first, second] = lens.block(index);
      for (let n = 1; n < first!.length - 1; n += 1) {
        // The second is the first taken a moment later: the difference of the two follows the slope of the first.
        const rising = ((first![n + 1]! - first![n - 1]!) / 2) * 128;
        cross += (second![n]! - first![n]!) * rising;
        slope += rising * rising;
      }
    }
    const late = cross / slope;
    const expected = 1 / (2048 * 2);
    expect(late).toBeGreaterThan(0.6 * expected);
    expect(late).toBeLessThan(1.4 * expected);
    // A device whose converter reads all its channels at once has no such lag.
    const atOnce = createLens(sources, { ...twice, id: 'at-once', converter: undefined } as Device, room);
    const [a, b] = atOnce.block(900);
    expect(Array.from(b!)).toEqual(Array.from(a!));
  });
});

describe('two devices on one night', () => {
  it('are two instruments: the same head under both, and noise of their own', () => {
    // The laboratory twice over, under two names. All that differs is what is drawn for each.
    const twin: Device = { ...LAB, id: 'twin' };
    const [one, other, again] = [createLens(sources, LAB, room), createLens(sources, twin, room), createLens(sources, LAB, room)];
    let [apart, alike] = [0, 0];
    for (let index = 1800; index < 1808; index += 1) {
      const [a, b, c] = [one.block(index)[0]!, other.block(index)[0]!, again.block(index)[0]!];
      // One device is itself however often it is asked.
      expect(Array.from(c)).toEqual(Array.from(a));
      apart += variance(a.map((value, n) => value - b[n]!)) / 8;
      alike += correlation(a, b) / 8;
    }
    // The two hear the same brain, and each adds electrodes and an amplifier that the other has not.
    expect(alike).toBeGreaterThan(0.9);
    expect(Math.sqrt(apart)).toBeGreaterThan(1);
    expect(Math.sqrt(apart)).toBeLessThan(15);
  });
});

describe('a link through the air', () => {
  // A link that loses far more than any real one, so that every case turns up in a few minutes.
  const lossy: Device = { ...FOREHEAD_BAND, id: 'lossy', link: { packetSamples: 12, burstsPerHour: 1500, burstSeconds: 0.8 } };
  // The same band with a wire for a link. It keeps its id, and with it everything else drawn for it.
  const sure: Device = { ...FOREHEAD_BAND, link: undefined } as Device;

  it('loses a few short stretches of a night, on every channel at once', () => {
    const lens = createLens(sources, FOREHEAD_BAND, room);
    const lost = lens.recording.dropouts({ from: 0, to: 8 * HOUR });
    expect(lost.length).toBeGreaterThan(15);
    expect(lost.length).toBeLessThan(90);
    const longest = Math.max(...lost.map((one) => one.duration));
    expect(longest).toBeLessThan(2.5);
    expect(lost.reduce((sum, one) => sum + one.duration, 0)).toBeLessThan(60);

    const whole = createLens(sources, sure, room);
    const one = lost.find((run) => run.duration > 0.2 && Math.floor(run.start / 4) === Math.floor((run.start + run.duration) / 4))!;
    const index = Math.floor(one.start / 4);
    const [from, to] = [Math.round((one.start - index * 4) * 256), Math.round((one.start + one.duration - index * 4) * 256)];
    const [with_, without] = [lens.block(index), whole.block(index)];
    for (let c = 0; c < 4; c += 1) {
      // The line holds the last sample that arrived, and is itself again once the link is back.
      for (let n = from; n < to; n += 1) expect(with_[c]![n]).toBe(without[c]![from - 1]);
      for (let n = 0; n < from; n += 1) expect(with_[c]![n]).toBe(without[c]![n]);
      for (let n = to; n < 1024; n += 1) expect(with_[c]![n]).toBe(without[c]![n]);
    }
  });

  it('holds its line across the join of two blocks, and is the same by a jump as played through', () => {
    const played = createLens(sources, lossy, room);
    const blocks: Float32Array[] = [];
    for (let index = 300; index < 340; index += 1) blocks.push(played.block(index)[1]!);
    const runs = played.recording.dropouts({ from: 1200, to: 1360 });
    const across = runs.filter((run) => Math.floor(run.start / 4) !== Math.floor((run.start + run.duration - 1e-9) / 4));
    expect(across.length).toBeGreaterThan(2);
    for (const run of across) {
      const [first, last] = [Math.round(run.start * 256), Math.round((run.start + run.duration) * 256) - 1];
      const at = (n: number): number => blocks[Math.floor(n / 1024) - 300]![n % 1024]!;
      if (first / 1024 < 301) continue;
      for (let n = first; n <= last; n += 1) expect(at(n)).toBe(at(first - 1));
    }
    const jumped = createLens(sources, lossy, room);
    for (const index of [339, 317, 301]) expect(Array.from(jumped.block(index)[1]!)).toEqual(Array.from(blocks[index - 300]!));
  });

  it('loses nothing for a device that is wired, or that keeps the night in its own memory', () => {
    for (const device of [LAB, FRONTAL_BAND, DRY_HEADBAND]) {
      expect(createLens(sources, device, room).recording.dropouts({ from: 0, to: 8 * HOUR })).toEqual([]);
    }
    // Two devices do not lose the same moments.
    const [band, headset] = [FOREHEAD_BAND, SALINE_HEADSET].map((device) =>
      createLens(sources, device, room).recording.dropouts({ from: 0, to: HOUR })
    );
    expect(band.map((one) => one.start)).not.toEqual(headset.map((one) => one.start));
  });
});

describe("a device's own clock", () => {
  it('is a few parts in a million off, and the laboratory keeps the time of the night', () => {
    const band = createLens(sources, FOREHEAD_BAND, room, undefined, 'device');
    expect(Math.abs(band.recording.clockPpm)).toBeGreaterThan(0.1);
    expect(Math.abs(band.recording.clockPpm)).toBeLessThanOrEqual(20);
    expect(band.recording.byDeviceClock).toBe(true);
    // Counted by the night's clock, the same device is off by as much, and its samples are not.
    const byNight = createLens(sources, FOREHEAD_BAND, room);
    expect(byNight.recording.clockPpm).toBe(band.recording.clockPpm);
    expect(byNight.recording.byDeviceClock).toBe(false);
    const lab = createLens(sources, LAB, room, undefined, 'device');
    expect(lab.recording).toMatchObject({ clockPpm: 0, byDeviceClock: false });
    expect(Array.from(lab.block(900)[2]!)).toEqual(Array.from(createLens(sources, LAB, room).block(900)[2]!));
    // Each device has a clock of its own.
    expect(createLens(sources, FRONTAL_BAND, room).recording.clockPpm).not.toBe(band.recording.clockPpm);
  });

  it('slides against the night by its error times the time gone', () => {
    // A clock far worse than any real one, so that the slide is plain after an hour.
    const off: Device = { ...FRONTAL_BAND, id: 'off', clockPpm: 400 };
    const [byNight, byDevice] = [createLens(sources, off, room), createLens(sources, off, room, undefined, 'device')];
    const ppm = byDevice.recording.clockPpm;
    expect(Math.abs(ppm)).toBeGreaterThan(40);
    const index = 900;
    // What the night's clock calls second 3600 the device calls 3600 × (1 + ppm / 1e6).
    const slide = Math.round(index * 4 * ppm * 1e-6 * 256);
    expect(Math.abs(slide)).toBeGreaterThan(30);
    const [truth, device] = [byNight.block(index)[0]!, byDevice.block(index)[0]!];
    const span = 1024 - Math.abs(slide);
    const lined = (shift: number): number => {
      const a = truth.subarray(Math.max(0, -shift), Math.max(0, -shift) + span - 40);
      const b = device.subarray(Math.max(0, shift), Math.max(0, shift) + span - 40);
      return correlation(a, b);
    };
    expect(lined(slide)).toBeGreaterThan(0.995);
    expect(lined(slide + 12)).toBeLessThan(lined(slide) - 0.01);
    expect(lined(0)).toBeLessThan(0.98);
    // By a jump it is what it is played through.
    const jumped = createLens(sources, off, room, undefined, 'device');
    byDevice.block(index + 1);
    expect(Array.from(jumped.block(index + 1)[1]!)).toEqual(Array.from(byDevice.block(index + 1)[1]!));
  });
});

describe('a battery', () => {
  it('ends the recording when it is empty', () => {
    const short: Device = { ...FRONTAL_BAND, id: 'short', batteryHours: 0.5005 };
    const lens = createLens(sources, short, room);
    expect(lens.recording.endsAt).toBeCloseTo(1801.8, 6);
    const last = lens.block(450)[0]!;
    // The block that holds the end: a signal up to it, and nothing after.
    expect(Math.max(...last.subarray(0, 460).map(Math.abs))).toBeGreaterThan(1);
    expect(Array.from(last.subarray(461))).toEqual(Array.from(new Float32Array(1024 - 461)));
    expect(Math.max(...lens.block(451)[1]!.map(Math.abs))).toBe(0);
    expect(createLens(sources, LAB, room).recording.endsAt).toBe(Infinity);
  });

  it('cuts the file of a night that outlasts it, and says so', () => {
    // Nine and a half hours in bed, in a headset that runs for nine.
    const long = createNight({ ...config, night: { ...config.night, bedtime: '22:00', alarm: '07:30' } });
    const lens = { device: 'saline-14', fit: { size: 'S', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room };
    const recording = recordNight(long, lens, { channels: ['AF3'] });
    expect(long.duration).toBe(9.5 * HOUR);
    expect(recording.records).toBe(9 * HOUR);
    expect(recording.lens.clock).toBe('device');
    // The scorer's notes sit in the records they fall in: the last one says why the file stops there.
    const text = (bytes: Uint8Array): string => new TextDecoder('latin1').decode(bytes);
    const last = text(recording.record(recording.records - 1));
    expect(last).toContain('Recording ends: battery empty');
    expect(last).not.toContain('Lights on');
    // The same headset on an ordinary night records all of it, by its own clock.
    const whole = recordNight(createNight(config), lens, { channels: ['AF3'] });
    const ppm = createNight(config).lensFor({ ...lens, clock: 'device' }).recording.clockPpm;
    expect(whole.records).toBe(Math.floor(8 * HOUR * (1 + ppm * 1e-6)));
    expect(text(whole.record(whole.records - 1))).not.toContain('battery');
  });
});
