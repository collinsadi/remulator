import { describe, expect, it } from 'vitest';
import { readArguments, UsageError } from '../src/cli/arguments.ts';

describe('the night command reads its arguments', () => {
  it('takes a seed, a device and a file', () => {
    expect(readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf'])).toEqual({
      seed: 7,
      device: 'psg',
      out: 'night.edf',
      age: 25,
      sex: 'female',
      signals: true,
      evidence: false,
      sounds: []
    });
  });

  it('takes a sleeper, a choice of channels, and a wish for the truth alone', () => {
    const argv = [
      '--seed',
      '7',
      '--device',
      'psg',
      '--out',
      'n.bdf',
      '--age',
      '70',
      '--sex',
      'male',
      '--channels',
      'C4-M1, Chin',
      '--truth-only'
    ];
    expect(readArguments(argv)).toEqual({
      seed: 7,
      device: 'psg',
      out: 'n.bdf',
      age: 70,
      sex: 'male',
      channels: ['C4-M1', 'Chin'],
      signals: false,
      evidence: false,
      sounds: []
    });
  });

  it('takes sounds for the room, and a wish for what the rules read', () => {
    const argv = ['--seed', '7', '--device', 'psg', '--out', 'n.edf'];
    expect(readArguments(argv)).toMatchObject({ evidence: false, sounds: [] });
    expect(readArguments([...argv, '--evidence', '--sounds', '3600:65, 3610.5:70'])).toMatchObject({
      evidence: true,
      sounds: [
        { at: 3600, loudnessDb: 65 },
        { at: 3610.5, loudnessDb: 70 }
      ]
    });
    for (const wrong of ['3600', '3600:loud', '-5:60', '10:20:30', '60:200']) {
      expect(() => readArguments([...argv, `--sounds=${wrong}`])).toThrow(
        `--sounds takes seconds:decibels, such as 3600:65, not "${wrong}".`
      );
    }
  });

  it('takes the number of threads that make the recording', () => {
    const argv = ['--seed', '7', '--device', 'psg', '--out', 'n.edf', '--threads', '3'];
    expect(readArguments(argv)).toMatchObject({ threads: 3 });
    expect(readArguments(argv.slice(0, 6))).not.toHaveProperty('threads');
    for (const wrong of ['0', '65', '2.5', 'many']) {
      expect(() => readArguments([...argv.slice(0, 7), wrong])).toThrow(`--threads must be a whole number from 1 to 64, not "${wrong}".`);
    }
  });

  it('answers --help', () => {
    expect(readArguments(['--help'])).toBe('help');
  });

  it.each([
    [['--device', 'psg', '--out', 'night.edf'], 'Missing --seed.'],
    [['--seed', '1.5', '--device', 'psg', '--out', 'night.edf'], '--seed must be a whole number'],
    [['--seed=-1', '--device', 'psg', '--out', 'night.edf'], '--seed must be a whole number'],
    [['--seed', '7', '--device', 'psg', '--out', 'night.txt'], '--out must end in .edf or .bdf'],
    [['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--speed', '2'], "Unknown option '--speed'"],
    [['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--age', '12'], '--age must be a number from 18 to 85'],
    [['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--sex', 'x'], '--sex must be female or male'],
    [['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--channels', ' , '], '--channels names no channel']
  ])('refuses %j', (argv, message) => {
    expect(() => readArguments(argv)).toThrow(UsageError);
    expect(() => readArguments(argv)).toThrow(message);
  });
});
