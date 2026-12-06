import { describe, expect, it } from 'vitest';
import { evidenceOf } from '../src/export/evidence.ts';
import { annotationsOf, recordNight } from '../src/export/recording.ts';
import { truthOf } from '../src/export/truth.ts';
import { createNight } from '../src/night.ts';
import type { Lens } from '../src/types.ts';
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
    expect(text(recording.header, 88, 80)).toBe('Startdate 01-JAN-2026 Remulator Simulated psg_model_0');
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
