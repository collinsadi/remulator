import { describe, expect, it } from 'vitest';
import { readArguments, UsageError } from '../src/cli/arguments.ts';

describe('the night command reads its arguments', () => {
  it('takes a seed, a device and a file', () => {
    expect(readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf'])).toEqual({ seed: 7, device: 'psg', out: 'night.edf' });
  });

  it('answers --help', () => {
    expect(readArguments(['--help'])).toBe('help');
  });

  it.each([
    [['--device', 'psg', '--out', 'night.edf'], 'Missing --seed.'],
    [['--seed', '1.5', '--device', 'psg', '--out', 'night.edf'], '--seed must be a whole number'],
    [['--seed=-1', '--device', 'psg', '--out', 'night.edf'], '--seed must be a whole number'],
    [['--seed', '7', '--device', 'psg', '--out', 'night.txt'], '--out must end in .edf or .bdf'],
    [['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--speed', '2'], "Unknown option '--speed'"]
  ])('refuses %j', (argv, message) => {
    expect(() => readArguments(argv)).toThrow(UsageError);
    expect(() => readArguments(argv)).toThrow(message);
  });
});
