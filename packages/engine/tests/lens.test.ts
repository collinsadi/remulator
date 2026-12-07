import { describe, expect, it } from 'vitest';
import { CATALOGUE, DEVICES, DRY_HEADBAND, FOREHEAD_BAND, LAB, SALINE_HEADSET } from '../src/devices.ts';
import { checksum } from '../src/core/checksum.ts';
import type { Device } from '../src/lens/device.ts';
import { filter, highPass, lowPass, notch } from '../src/lens/filters.ts';
import { createLens, type Lens } from '../src/lens/lens.ts';
import { REM, WAKE } from '../src/score/drivers.ts';
import { EYE } from '../src/score/eyes.ts';
import { buildScore } from '../src/score/score.ts';
import { createSources } from '../src/synth/sources.ts';
import { ordinaryNight } from './fixtures.ts';
import { bandPower, variance } from './measure.ts';

/** How much of a sine of one frequency a chain of filters lets through. */
function gainAt(chain: ReturnType<typeof lowPass>, hz: number, rate: number): number {
  const signal = new Float64Array(rate * 40);
  for (let n = 0; n < signal.length; n += 1) signal[n] = Math.sin((2 * Math.PI * hz * n) / rate);
  filter(chain, signal);
  return Math.sqrt(2 * variance(signal.subarray(signal.length / 2)));
}

describe('the filters of an amplifier', () => {
  it('let through what they should, and half the power at the corner', () => {
    for (const order of [1, 2, 4]) {
      const low = lowPass(35, 256, order);
      expect(gainAt(low, 35, 256)).toBeCloseTo(Math.SQRT1_2, 2);
      expect(gainAt(low, 2, 256)).toBeCloseTo(1, 2);
      expect(gainAt(low, 100, 256)).toBeLessThan(order === 1 ? 0.4 : 0.15);
      const high = highPass(0.3, 256, order);
      expect(gainAt(high, 0.3, 256)).toBeCloseTo(Math.SQRT1_2, 2);
      expect(gainAt(high, 10, 256)).toBeCloseTo(1, 2);
    }
  });

  it('hold a steady level through a low-pass and lose it through a high-pass', () => {
    const steady = new Float64Array(256 * 30).fill(40);
    filter(lowPass(35, 256), steady);
    expect(steady[steady.length - 1]).toBeCloseTo(40, 6);
    const lost = new Float64Array(256 * 30).fill(40);
    filter(highPass(0.3, 256, 1), lost);
    expect(Math.abs(lost[lost.length - 1]!)).toBeLessThan(1e-6);
    // After eight seconds, the lead-in the lens gives every block, less than a millionth is left.
    expect(Math.abs(lost[256 * 8]!) / 40).toBeLessThan(1e-6);
  });

  it('take one frequency out with a notch and leave its neighbours', () => {
    const chain = notch(50, 256);
    expect(gainAt(chain, 50, 256)).toBeLessThan(0.01);
    expect(gainAt(chain, 40, 256)).toBeGreaterThan(0.97);
    expect(gainAt(chain, 60, 256)).toBeGreaterThan(0.97);
  });

  it('refuse a corner they cannot have', () => {
    expect(() => lowPass(200, 256)).toThrow(RangeError);
    expect(() => highPass(0, 256)).toThrow(RangeError);
    expect(() => lowPass(10, 256, 3)).toThrow(RangeError);
  });
});

describe('the sleep laboratory', () => {
  const config = ordinaryNight(9);
  const score = buildScore(config);
  const make = (device: Device = LAB): Lens => createLens(createSources(score), device, config.night.room);
  const channel = (label: string): number => LAB.channels.findIndex((c) => c.label === label);
  const digest = (block: Float32Array[]): string => {
    const sum = checksum();
    for (const signal of block) sum.add(signal);
    return sum.digest();
  };

  it('records nineteen channels, each at its own rate', () => {
    const block = make().block(50);
    expect(block.length).toBe(19);
    LAB.channels.forEach((c, i) => expect(block[i]!.length).toBe(c.rate * 4));
    for (const c of LAB.channels) expect(c.fileLabel.length).toBeLessThanOrEqual(16);
    expect(new Set(LAB.channels.map((c) => c.label)).size).toBe(19);
  });

  it('gives the same samples by a jump as by playing through', () => {
    const wanted = [0, 1, 2, 3, 1200, 1201, 1202, 1203];
    const jumped = wanted.map((index) => digest(make().block(index)));
    const played = make();
    const seen: string[] = [];
    for (let index = 0; index <= 1203; index += index < 4 || index >= 1190 ? 1 : 1186) {
      const sum = digest(played.block(index));
      if (wanted.includes(index)) seen.push(sum);
    }
    expect(seen).toEqual(jumped);
    const backward = make();
    expect([...wanted].reverse().map((index) => digest(backward.block(index)))).toEqual([...jumped].reverse());
  });

  it('cuts a stretch of the night the same however it is asked for', () => {
    const lens = make();
    const whole = lens.window({ from: 3601.3, to: 3632.7 });
    const first = make().window({ from: 3601.3, to: 3615 });
    const second = make().window({ from: 3615, to: 3632.7 });
    expect(whole.t0).toBe(3601.3);
    expect(whole.streams.map((s) => s.name)).toContain('head');
    whole.streams.forEach((stream, s) => {
      stream.data.forEach((data, c) => {
        const joined = [...first.streams[s]!.data[c]!, ...second.streams[s]!.data[c]!];
        expect(data.length).toBe(Math.ceil(3632.7 * stream.rate) - Math.ceil(3601.3 * stream.rate));
        expect(Array.from(data)).toEqual(joined);
      });
    });
    const eeg = whole.streams.find((s) => s.name === 'head')!;
    expect(eeg.channels).toEqual(['F4-M1', 'C4-M1', 'O2-M1', 'F3-M2', 'C3-M2', 'O1-M2', 'E1-M2', 'E2-M2']);
    expect(eeg.rate).toBe(256);
  });

  it('reads a K-complex at the front of the head at about the size the score gave it', () => {
    const lens = make();
    const { start, duration, amplitude, isolated } = score.slowWaves.columns;
    const ratios: number[] = [];
    for (let i = 1; i < score.slowWaves.count - 1 && ratios.length < 25; i += 1) {
      const clear = start[i]! - (start[i - 1]! + duration[i - 1]!) > 4 && start[i + 1]! - (start[i]! + duration[i]!) > 4;
      if (!isolated[i] || !clear || amplitude[i]! < 110) continue;
      const cut = lens.window({ from: start[i]! - 0.1, to: start[i]! + duration[i]! + 0.3 });
      const f4 = cut.streams[0]!.data[channel('F4-M1')]!;
      ratios.push((Math.max(...f4) - Math.min(...f4)) / amplitude[i]!);
    }
    expect(ratios.length).toBeGreaterThan(10);
    const middle = [...ratios].sort((a, b) => a - b)[Math.floor(ratios.length / 2)]!;
    // The background adds to the wave and the amplifier's high-pass takes a little away.
    expect(middle).toBeGreaterThan(0.85);
    expect(middle).toBeLessThan(1.5);
  });

  it('shows a sideways eye movement as opposite swings on the two eye channels', () => {
    const lens = make();
    const { start, duration, kind, dx, dy } = score.eyes.columns;
    let seen = 0;
    for (let i = 1; i < score.eyes.count - 1 && seen < 8; i += 1) {
      const alone = start[i]! - start[i - 1]! > 6 && start[i + 1]! - start[i]! > 0.5;
      if (kind[i] !== EYE.rapid || !alone || Math.abs(dx[i]!) < 10 || Math.abs(dy[i]!) > 2) continue;
      const cut = lens.window({ from: start[i]! - 0.1, to: start[i]! + duration[i]! + 0.05 });
      const e1 = cut.streams[0]!.data[channel('E1-M2')]!;
      const e2 = cut.streams[0]!.data[channel('E2-M2')]!;
      const swing = (signal: Float32Array): number => signal[signal.length - 1]! - signal[0]!;
      // To the right, the front of each eye turns toward E2 and away from E1.
      expect(Math.sign(swing(e2))).toBe(Math.sign(dx[i]!));
      expect(Math.sign(swing(e1))).toBe(-Math.sign(dx[i]!));
      // Between them, some microvolts for each degree: a little under what electrodes level with the eyes would read.
      expect(Math.abs(swing(e2) - swing(e1)) / Math.abs(dx[i]!)).toBeGreaterThan(7);
      expect(Math.abs(swing(e2) - swing(e1)) / Math.abs(dx[i]!)).toBeLessThan(17);
      seen += 1;
    }
    expect(seen).toBeGreaterThan(2);
  });

  it('shows the chin slack in REM and the heart beating throughout', () => {
    const lens = make();
    const level = (state: number, label: string): number => {
      let total = 0;
      let blocks = 0;
      for (let t = 400; t < score.seconds - 400 && blocks < 25; t += 4) {
        if (![-4, 0, 4, 7].every((k) => score.drivers.hidden[t + k] === state && !score.drivers.aroused[t + k])) continue;
        total += Math.sqrt(variance(lens.block(t / 4)[channel(label)]!));
        blocks += 1;
      }
      return total / blocks;
    };
    expect(level(REM, 'Chin')).toBeLessThan(level(WAKE, 'Chin') / 3);
    const ecg = lens.block(900)[channel('ECG')]!;
    let peaks = 0;
    for (let n = 1; n < ecg.length - 1; n += 1) if (ecg[n]! > 0.6 && ecg[n]! >= ecg[n - 1]! && ecg[n]! > ecg[n + 1]!) peaks += 1;
    // Four seconds at 40 to 100 beats a minute.
    expect(peaks).toBeGreaterThanOrEqual(2);
    expect(peaks).toBeLessThanOrEqual(7);
  });

  it('records breathing, oxygen and position in their own units', () => {
    const block = make().block(1500);
    const oxygen = block[channel('SpO2')]!;
    for (const value of oxygen) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(93);
      expect(value).toBeLessThanOrEqual(100);
    }
    for (const value of block[channel('Position')]!) expect([0, 1, 2, 3, 4]).toContain(value);
    const chest = block[channel('Chest')]!;
    const abdomen = block[channel('Abdomen')]!;
    expect(Math.max(...chest)).toBeGreaterThan(0.1);
    expect(Math.max(...abdomen)).toBeGreaterThan(Math.max(...chest));
    // The pressure at the nose swings both ways with each breath.
    let most = 0;
    let least = 0;
    for (let index = 1500; index < 1504; index += 1) {
      const pressure = make().block(index)[channel('Nasal pressure')]!;
      most = Math.max(most, ...pressure);
      least = Math.min(least, ...pressure);
    }
    expect(most).toBeGreaterThan(0.2);
    expect(least).toBeLessThan(-0.05);
  });

  it('hears the mains only where no notch takes it out', () => {
    const open: Device = {
      ...LAB,
      id: 'open',
      mainsMicrovolts: 8,
      channels: LAB.channels.map((c) => ({ ...c, notch: false, lowPassHz: c.kind === 'head' ? 100 : c.lowPassHz }))
    };
    const withHum = make(open).block(2000)[channel('C4-M1')]!;
    const without = make({ ...open, mainsMicrovolts: 0 }).block(2000)[channel('C4-M1')]!;
    const line = (signal: Float32Array): number => bandPower(signal, 256, 49.5, 50.5);
    expect(line(withHum)).toBeGreaterThan(20 * line(without));
    const notched = make().block(2000)[channel('C4-M1')]!;
    expect(line(notched)).toBeLessThan(line(withHum) / 20);
  });

  it('refuses a device it cannot be', () => {
    // Four seconds of the night have to hold a whole number of a channel's samples.
    const odd: Device = { ...LAB, channels: [{ ...LAB.channels[0]!, rate: 200.1 }] };
    expect(() => make(odd)).toThrow(RangeError);
    const lost: Device = { ...LAB, channels: [{ ...LAB.channels[0]!, minus: undefined }] };
    expect(() => make(lost)).toThrow(RangeError);
  });
});

describe('the devices worn at home', () => {
  const config = ordinaryNight(9);
  const score = buildScore(config);
  const sources = createSources(score);
  const make = (device: Device): Lens => createLens(sources, device, config.night.room);
  const digest = (block: Float32Array[]): string => {
    const sum = checksum();
    for (const signal of block) sum.add(signal);
    return sum.digest();
  };
  /** Blocks of the night that lie wholly in N2. */
  const settled: number[] = [];
  for (let index = 100; index < sources.blocks && settled.length < 30; index += 7) {
    if (score.labels.stages[Math.floor((index * 4) / 30)] === 2 && score.labels.stages[Math.floor((index * 4 + 3) / 30)] === 2)
      settled.push(index);
  }

  it('are five in the catalogue, each with channels a file can name', () => {
    expect(CATALOGUE.map((device) => device.id)).toEqual(['psg', 'forehead-4', 'frontal-2', 'dry-headband', 'saline-14']);
    expect(Object.keys(DEVICES).length).toBe(7);
    for (const device of Object.values(DEVICES)) {
      expect(new Set(device.channels.map((c) => c.label)).size).toBe(device.channels.length);
      for (const c of device.channels) expect(c.fileLabel.length).toBeLessThanOrEqual(16);
      const block = make(device).block(40);
      device.channels.forEach((c, i) => expect(block[i]!.length, `${device.id} ${c.label}`).toBe(c.rate * 4));
    }
  });

  it('sample at their own rate, the same by a jump as by playing through', () => {
    for (const device of [DRY_HEADBAND, SALINE_HEADSET]) {
      const wanted = [0, 1, 2, 900, 901, 902];
      const jumped = wanted.map((index) => digest(make(device).block(index)));
      const played = make(device);
      const seen: string[] = [];
      for (let index = 0; index <= 902; index += index < 3 || index >= 895 ? 1 : 892) {
        const sum = digest(played.block(index));
        if (wanted.includes(index)) seen.push(sum);
      }
      expect(seen, device.id).toEqual(jumped);
    }
  });

  it('hold the signal a device sampling faster would, where both can carry it', () => {
    // The dry headband samples 250 times a second and lets through 0.4 to 35 Hz. The same band at
    // the engine's own rate holds the same signal: as large, over the same four seconds.
    // It keeps the band's id: what is drawn for a device goes by it, and this is the same device.
    const fine: Device = { ...DRY_HEADBAND, channels: DRY_HEADBAND.channels.map((c) => ({ ...c, rate: 256 })) };
    const [coarse, same] = [make(DRY_HEADBAND), make(fine)];
    for (const index of settled.slice(0, 12)) {
      const at250 = coarse.block(index);
      const at256 = same.block(index);
      for (let c = 0; c < at250.length; c += 1) {
        const ratio = variance(at250[c]!) / variance(at256[c]!);
        expect(ratio).toBeGreaterThan(0.97);
        expect(ratio).toBeLessThan(1.03);
        // And the two agree moment by moment, where a sample of each falls on the same instant.
        for (let second = 0; second < 4; second += 1) {
          expect(at250[c]![second * 250]!).toBeCloseTo(at256[c]![second * 256]!, 0);
        }
      }
    }
  });

  it('hold whole steps of their converter, between its ends', () => {
    const block = make(FOREHEAD_BAND).block(settled[0]!);
    const step = FOREHEAD_BAND.channels[0]!.step!;
    for (const signal of block) {
      for (let n = 0; n < signal.length; n += 16) {
        const steps = signal[n]! / step;
        expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-3);
        expect(Math.abs(signal[n]!)).toBeLessThanOrEqual(725);
      }
    }
    // A signal past the end of the converter is cut off there.
    const narrow: Device = {
      ...FOREHEAD_BAND,
      id: 'narrow',
      channels: FOREHEAD_BAND.channels.map((c) => ({ ...c, range: [-5, 5] as const }))
    };
    const cut = make(narrow).block(settled[0]!)[0]!;
    expect(Math.max(...cut)).toBeLessThanOrEqual(5);
    expect(Math.min(...cut)).toBeGreaterThanOrEqual(-5);
    expect(cut.filter((value) => Math.abs(value) > 4.99).length).toBeGreaterThan(10);
  });

  it('see far less of a spindle at the forehead than the laboratory sees at the centre', () => {
    const lab = make(LAB);
    const band = make(FOREHEAD_BAND);
    const c4 = LAB.channels.findIndex((c) => c.label === 'C4-M1');
    const af7 = FOREHEAD_BAND.channels.findIndex((c) => c.label === 'AF7');
    let centre = 0;
    let forehead = 0;
    for (const index of settled) {
      centre += bandPower(lab.block(index)[c4]!, 256, 11, 16);
      forehead += bandPower(band.block(index)[af7]!, 256, 11, 16);
    }
    expect(forehead).toBeLessThan(0.25 * centre);
    expect(forehead).toBeGreaterThan(0.005 * centre);
  });
});
