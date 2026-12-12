import { describe, expect, it } from 'vitest';
import { deviceReportOf } from '../src/export/device-report.ts';
import { evidenceOf } from '../src/export/evidence.ts';
import { annotationsOf, recordNight } from '../src/export/recording.ts';
import { truthOf } from '../src/export/truth.ts';
import { createNight } from '../src/night.ts';
import type { Lens } from '../src/types.ts';
import { MODEL_VERSION } from '../src/version.ts';
import { ordinaryNight } from './fixtures.ts';

const config = ordinaryNight(4);
const LAB: Lens = { device: 'psg', fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: config.night.room };
const text = (bytes: Uint8Array, from: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(from, from + length)).trim();

describe('a night as a recording', () => {
  const night = createNight(config);

  it('writes a header for every channel of the device and one record for each second', () => {
    const recording = recordNight(night, LAB);
    expect(recording.channels.length).toBe(19);
    expect(recording.records).toBe(8 * 3600);
    // Nineteen signals and the annotations: 256 bytes for the file and 256 for each.
    expect(recording.header.length).toBe(256 * 21);
    expect(text(recording.header, 0, 8)).toBe('0');
    expect(text(recording.header, 8, 80)).toBe('seed-4 F X Simulated_sleeper');
    // The equipment names the device and the model that made the night, whichever it is.
    expect(text(recording.header, 88, 80)).toBe(`Startdate 01-JAN-2026 Remulator Simulated psg_model_${MODEL_VERSION}`);
    expect(text(recording.header, 168, 16)).toBe('01.01.2623.00.00');
    expect(text(recording.header, 192, 44)).toBe('EDF+C');
    expect(text(recording.header, 256, 16)).toBe('EEG F4-M1');
    const first = recording.record(0);
    expect(recording.bytes).toBe(recording.header.length + recording.records * first.length);
  });

  it('gives the same bytes for a record whenever it is asked for', () => {
    const forward = recordNight(night, LAB, { channels: ['C4-M1', 'E1-M2', 'Chin', 'SpO2'] });
    const backward = recordNight(createNight(config), LAB, { channels: ['C4-M1', 'E1-M2', 'Chin', 'SpO2'] });
    const wanted = [0, 1, 5, 4000, 4001, 4003, 28799];
    const once = wanted.map((index) => Array.from(forward.record(index)));
    const again = [...wanted].reverse().map((index) => Array.from(backward.record(index)));
    expect(again.reverse()).toEqual(once);
    expect(forward.channels.map((channel) => channel.label)).toEqual(['C4-M1', 'E1-M2', 'Chin', 'SpO2']);
    expect(forward.header.length).toBe(256 * 6);
  });

  it('refuses a channel the device does not have, and a night it cannot hold', () => {
    expect(() => recordNight(night, LAB, { channels: ['Fpz-M1'] })).toThrow(RangeError);
    expect(() => recordNight(night, { ...LAB, device: 'none' })).toThrow(RangeError);
  });

  it('annotates the stages, the lights, and the arousals a scorer would count', () => {
    const annotations = annotationsOf(night);
    const stages = annotations.filter((annotation) => annotation.text.startsWith('Sleep stage '));
    expect(stages.length).toBe(960);
    expect(stages.every((annotation) => annotation.duration === 30)).toBe(true);
    expect(annotations[0]).toEqual({ onset: 0, text: 'Lights off' });
    expect(annotations[annotations.length - 1]!.text).toBe('Lights on');
    const arousals = annotations.filter((annotation) => annotation.text === 'Arousal');
    expect(arousals.length).toBeGreaterThan(20);
    for (const arousal of arousals) expect(arousal.duration).toBeGreaterThanOrEqual(3);
    const withSound = night.branch({ kind: 'sound', at: 9000.5, loudnessDb: 70 });
    expect(annotationsOf(withSound).some((annotation) => annotation.text === 'Sound 70 dB' && annotation.onset === 9000.5)).toBe(true);
  });

  it('notes only the lights in a recording to be scored blind, and records the same samples', () => {
    const blind = recordNight(night, LAB, { channels: ['C4-M1'], blind: true });
    const scored = recordNight(night, LAB, { channels: ['C4-M1'] });
    const words = (recording: typeof blind, index: number): string => new TextDecoder('latin1').decode(recording.record(index));
    expect(words(scored, 30)).toContain('Sleep stage');
    for (const index of [0, 30, 3600, 9000, 28799]) {
      expect(words(blind, index)).not.toMatch(/Sleep stage|Arousal|Body position/);
      // The samples come first in each record, and are the same.
      expect(Array.from(blind.record(index).subarray(0, 512))).toEqual(Array.from(scored.record(index).subarray(0, 512)));
    }
    expect(words(blind, 0)).toContain('Lights off');
    expect(words(blind, 28799)).toContain('Lights on');
  });
});

describe('the truth of a night', () => {
  const night = createNight(config);
  const truth = truthOf(night);

  it('holds a stage and its rule for every epoch, and the figures of a sleep report', () => {
    expect(truth.stages.length).toBe(960);
    expect(truth.rules.length).toBe(960);
    for (const rule of truth.rules) expect(truth.ruleTexts[rule]).toBeTruthy();
    expect(truth.positions.length).toBe(960);
    expect(truth.minutes.depth.length).toBe(480);
    expect(truth.summary.totalSleepMinutes).toBeGreaterThan(300);
    expect(truth.config).toEqual(config);
    expect(truth.seconds).toBe(28800);
  });

  it('lists every event, and survives being written down and read back', () => {
    expect(truth.events.spindles!.columns).toEqual(['start', 'duration', 'frequency', 'slowing', 'amplitude', 'fast', 'phase']);
    expect(truth.events.spindles!.rows.length).toBe(night.score.spindles.count);
    expect(truth.events.arousals!.columns).toContain('scored');
    expect(truth.events.heartbeats!.rows.length).toBeGreaterThan(20000);
    const back = JSON.parse(JSON.stringify(truth)) as typeof truth;
    expect(back.events.slowWaves!.rows[10]).toEqual(truth.events.slowWaves!.rows[10]);
    expect(back.stages).toEqual(truth.stages);
    // The same night gives the same truth, to the letter.
    expect(JSON.stringify(truthOf(createNight(config)))).toBe(JSON.stringify(truth));
  });
});

describe('what the scoring rules read of a night', () => {
  const night = createNight(config);
  const evidence = evidenceOf(night);

  it('holds a value for every second, and every event in full', () => {
    const { score } = night;
    for (const track of [evidence.alpha, evidence.eyesOpen, evidence.tone]) expect(track.length).toBe(score.seconds);
    expect(evidence.stages.length).toBe(score.seconds / 30);
    expect(evidence.rules.length).toBe(evidence.stages.length);
    expect(evidence.slowWaves.count).toBe(score.slowWaves.count);
    expect(evidence.slowWaves.names).toContain('amplitude');
    expect(evidence.arousals.columns.start!.length).toBe(score.drivers.arousals.count);
    expect(evidence.arousalScored.length).toBe(score.drivers.arousals.count);
    // Nothing is rounded: a value is the one the rules had.
    expect(evidence.tone[1234]).toBe(score.tracks.tone[1234]);
    expect(evidence.spindles.columns.start![3]).toBe(score.spindles.columns.start[3]);
  });

  it('holds nothing a scorer could not see, and is the same whenever it is made', () => {
    expect(Object.keys(evidence)).not.toContain('hidden');
    expect(Object.keys(evidence)).not.toContain('depth');
    expect(JSON.stringify(evidenceOf(createNight(config)))).toBe(JSON.stringify(evidence));
  });
});

describe('the truth of a device', () => {
  const config = ordinaryNight(9);
  const night = createNight(config);
  const fit = { size: 'S', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };
  const lensOf = (device: string): Lens => ({ device, fit, room: config.night.room });

  it('says how each electrode touched the head, minute by minute', () => {
    const report = deviceReportOf(night, lensOf('saline-14'));
    expect(report).toMatchObject({ device: 'saline-14', fit, batteryHours: 9 });
    // By a clock that runs a little slow, the last second of the night is not a whole one.
    expect([28799, 28800]).toContain(report.recordedSeconds);
    expect(report.channels[0]).toEqual({ label: 'AF3', plus: 'AF3', minus: 'P3' });
    const { places, kohm, state, everySeconds } = report.contact;
    expect(everySeconds).toBe(60);
    expect(places).toHaveLength(15);
    expect(kohm).toHaveLength(15);
    expect(kohm[0]).toHaveLength(Math.ceil(report.recordedSeconds / 60));
    // A felt dries: what touched well at the start has come off by morning.
    expect(state[0]![0]).toBe('good');
    expect(state[0]!.at(-1)).toBe('off');
    const contact = night.lensFor({ ...lensOf('saline-14'), clock: 'device' }).contact;
    expect(kohm[3]![100]).toBeCloseTo(contact.kohm(3, 6000), 2);
  });

  it('lists what the link lost, the clock and the battery, as the recording had them', () => {
    const lens = lensOf('forehead-4');
    const report = deviceReportOf(night, lens);
    const facts = night.lensFor({ ...lens, clock: 'device' }).recording;
    expect(report.clockPpm).toBe(facts.clockPpm);
    expect(report.recordedSeconds).toBe(recordNight(night, lens).records);
    expect(report.dropouts).toEqual(facts.dropouts({ from: 0, to: report.recordedSeconds }).map((one) => [one.start, one.duration]));
    expect(report.dropouts.length).toBeGreaterThan(10);
    // It survives being written down and read back.
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
    // A laboratory is wired to the wall and keeps the time of the night.
    expect(deviceReportOf(night, LAB)).toMatchObject({ clockPpm: 0, batteryHours: null, dropouts: [], recordedSeconds: 28800 });
  });
});
