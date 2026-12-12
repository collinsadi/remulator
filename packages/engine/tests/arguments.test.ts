import { describe, expect, it } from 'vitest';
import { clockAfter, readArguments, UsageError } from '../src/cli/arguments.ts';
import { clockOf, startOf } from '../src/cli/making.ts';

describe('the night command reads its arguments', () => {
  it('takes a seed, a device and a file', () => {
    expect(readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf'])).toEqual({
      seed: 7,
      device: 'psg',
      out: 'night.edf',
      format: 'edf',
      age: 25,
      sex: 'female',
      bedtime: '23:00',
      alarm: '07:00',
      fit: {},
      signals: true,
      evidence: false,
      sounds: [],
      conditions: [],
      substances: [],
      levels: {},
      room: {}
    });
  });

  it('takes the levels of the groups of neurons', () => {
    const base = ['--seed', '7', '--device', 'psg', '--out', 'night.edf'];
    expect(readArguments(base)).toMatchObject({ levels: {} });
    expect(readArguments([...base, '--levels', 'orexin:0, adenosine:0.7,clock:2'])).toMatchObject({
      levels: { orexin: 0, adenosine: 0.7, clock: 2 }
    });
    for (const wrong of ['dopamine:1', 'orexin', 'orexin:3', 'orexin:-1', 'orexin:none'])
      expect(() => readArguments([...base, '--levels', wrong])).toThrow(/--levels takes/);
  });

  it('takes what the sleeper has, and a mask put on in the night', () => {
    const read = readArguments([
      '--seed',
      '7',
      '--device',
      'psg',
      '--out',
      'night.edf',
      '--conditions',
      'obstructive-apnea:0.67, central-apnea:0.2',
      '--cpap',
      '7200'
    ]);
    expect(read).toMatchObject({
      conditions: [
        { id: 'obstructive-apnea', severity: 0.67 },
        { id: 'central-apnea', severity: 0.2 }
      ],
      cpap: 7200
    });
    for (const wrong of ['snoring:1', 'obstructive-apnea', 'obstructive-apnea:2', 'obstructive-apnea:severe'])
      expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--conditions', wrong])).toThrow(
        /--conditions takes/
      );
    expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--cpap', 'on'])).toThrow(/--cpap takes/);
  });

  it('takes what the sleeper took, how much and when', () => {
    const read = readArguments([
      '--seed',
      '7',
      '--device',
      'psg',
      '--out',
      'night.edf',
      '--substances',
      'caffeine:2@21:00, alcohol:3@22:30'
    ]);
    expect(read).toMatchObject({
      substances: [
        { id: 'caffeine', dose: 2, takenAt: '21:00' },
        { id: 'alcohol', dose: 3, takenAt: '22:30' }
      ]
    });
    for (const wrong of ['tea:1@21:00', 'caffeine:2', 'caffeine@21:00', 'caffeine:9@21:00', 'caffeine:two@21:00'])
      expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--substances', wrong])).toThrow(
        /--substances takes/
      );
  });

  it('takes a room that is not quiet, dark and cool, and the night after a short one', () => {
    const read = readArguments([
      '--seed',
      '7',
      '--device',
      'psg',
      '--out',
      'night.edf',
      '--room',
      'noise=55, light=40,temperature=30',
      '--after',
      '4'
    ]);
    expect(read).toMatchObject({ room: { noiseDb: 55, lightLux: 40, temperatureC: 30 }, after: 4 });
    for (const wrong of ['noise=loud', 'smell=3', 'temperature=80'])
      expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--room', wrong])).toThrow(/--room takes/);
    expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'night.edf', '--after', '0'])).toThrow(/--after takes/);
    expect(clockAfter('23:00', 4)).toBe('03:00');
    expect(clockAfter('22:30', 8)).toBe('06:30');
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
      format: 'bdf',
      age: 70,
      sex: 'male',
      bedtime: '23:00',
      alarm: '07:00',
      fit: {},
      channels: ['C4-M1', 'Chin'],
      signals: false,
      evidence: false,
      sounds: [],
      conditions: [],
      substances: [],
      levels: {},
      room: {}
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

  it('takes a device’s other sensors, for a file', () => {
    const argv = ['--seed', '7', '--device', 'forehead-4', '--out', 'n.bdf'];
    expect(readArguments([...argv, '--sensors'])).toMatchObject({ sensors: true, format: 'bdf' });
    expect(readArguments(argv)).not.toHaveProperty('sensors');
    // A stream sends a band's sensors as the band does: always.
    expect(() => readArguments(['--seed', '7', '--sensors'], 'stream')).toThrow('--sensors: for writing a night to files');
  });

  it('takes every device at once, into a folder', () => {
    const argv = ['--seed', '7', '--device', 'all', '--out', 'nights/seven'];
    expect(readArguments(argv)).toMatchObject({ device: 'all', out: 'nights/seven', format: 'edf' });
    expect(readArguments([...argv, '--bdf'])).toMatchObject({ format: 'bdf' });
    expect(() => readArguments(['--seed', '7', '--device', 'all', '--out', 'night.edf'])).toThrow('--out names a folder');
    expect(() => readArguments([...argv, '--channels', 'C4-M1'])).toThrow('--channels goes with one device');
    expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'n.edf', '--bdf'])).toThrow('--bdf goes with --device all');
  });

  it('takes one of the six sleepers, the hours of the night, and how the device is worn', () => {
    const argv = ['--seed', '7', '--device', 'forehead-4', '--out', 'n.edf'];
    expect(readArguments([...argv, '--sleeper', 'maya', '--bedtime', '22:00', '--alarm', '7:30'])).toMatchObject({
      sleeper: 'maya',
      bedtime: '22:00',
      alarm: '07:30'
    });
    expect(readArguments(argv)).not.toHaveProperty('sleeper');
    expect(readArguments([...argv, '--fit', 'size=S, tension=0.1,height=12,tilt=-4,turn=6'])).toMatchObject({
      fit: { size: 'S', tension: 0.1, heightMm: 12, tiltDeg: -4, turnDeg: 6 }
    });
    expect(readArguments([...argv, '--fit', 'tension=1'])).toMatchObject({ fit: { tension: 1 } });
    for (const wrong of ['size=XL', 'tension=2', 'tension', 'height=90', 'snug=1', 'tilt=steep']) {
      expect(() => readArguments([...argv, '--fit', wrong])).toThrow(`not "${wrong}".`);
    }
    for (const wrong of ['25:00', '7', '07:75', 'noon']) {
      expect(() => readArguments([...argv, '--alarm', wrong])).toThrow(`--alarm must be a time of day such as 23:00, not "${wrong}".`);
    }
    expect(() => readArguments([...argv, '--sleeper', 'maya', '--age', '30'])).toThrow('leave --age and --sex out');
  });

  it("takes a device of the caller's own from a file", () => {
    const read = readArguments(['--seed', '7', '--device-file', 'mine.json', '--out', 'n.edf']);
    expect(read).toMatchObject({ device: '', deviceFile: 'mine.json', out: 'n.edf' });
    expect(readArguments(['--seed', '7', '--device', 'psg', '--out', 'n.edf'])).not.toHaveProperty('deviceFile');
    expect(() => readArguments(['--seed', '7', '--device', 'psg', '--device-file', 'mine.json', '--out', 'n.edf'])).toThrow(
      'Give --device or --device-file, not both.'
    );
    expect(() => readArguments(['--seed', '7', '--out', 'n.edf'])).toThrow('Missing --device.');
  });

  it('takes a scenario saved from the Studio, in place of what makes a night', () => {
    expect(readArguments(['--scenario', 'night.json', '--out', 'night.edf'])).toMatchObject({
      scenario: 'night.json',
      device: '',
      out: 'night.edf',
      format: 'edf'
    });
    expect(readArguments(['--scenario', 'night.json', '--device', 'all', '--out', 'nights', '--bdf'])).toMatchObject({
      scenario: 'night.json',
      device: 'all',
      format: 'bdf'
    });
    expect(readArguments(['--seed', '7', '--device', 'psg', '--out', 'n.edf'])).not.toHaveProperty('scenario');
    expect(() => readArguments(['--scenario', 'night.json', '--seed', '7', '--out', 'night.edf'])).toThrow(
      '--scenario holds the night and how it was recorded: leave out --seed.'
    );
    expect(() => readArguments(['--scenario', 'night.json', '--fit', 'tension=0.1', '--sleeper', 'kai', '--out', 'n.edf'])).toThrow(
      'leave out --sleeper, --fit.'
    );
    expect(() => readArguments(['--scenario', 'night.json'])).toThrow('Missing --out.');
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

describe('the stream command reads the night as the night command does', () => {
  it('takes a night, and where the bridge is and what to stream', () => {
    expect(readArguments(['--seed', '7', '--code', '482913'], 'stream')).toMatchObject({
      seed: 7,
      device: 'forehead-4',
      out: '',
      stream: { bridge: 'ws://127.0.0.1:5290', code: '482913', from: '0' }
    });
    expect(
      readArguments(
        ['--seed', '7', '--device', 'psg', '--sleeper', 'kai', '--from', '01:30', '--for', '60', '--bridge', 'ws://127.0.0.1:6000'],
        'stream'
      )
    ).toMatchObject({ device: 'psg', sleeper: 'kai', stream: { bridge: 'ws://127.0.0.1:6000', from: '01:30', seconds: 60 } });
    expect(readArguments(['--scenario', 'night.json'], 'stream')).toMatchObject({ scenario: 'night.json', device: '' });
    expect(readArguments(['--seed', '7', '--device', 'psg', '--out', 'n.edf'])).not.toHaveProperty('stream');
  });

  it.each([
    [['--seed', '7', '--out', 'n.edf'], '--out: for writing a night to files, with npm run night.'],
    [['--seed', '7', '--threads', '2', '--evidence'], '--evidence, --threads: for writing a night to files'],
    [['--seed', '7', '--device', 'all'], 'A stream comes from one device'],
    [['--device', 'psg'], 'Missing --seed.'],
    [['--seed', '7', '--bridge', 'http://127.0.0.1:5290'], '--bridge must be a ws:// address'],
    [['--seed', '7', '--from', 'midnight'], '--from must be a time of day'],
    [['--seed', '7', '--from', '25:00'], '--from must be a time of day'],
    [['--seed', '7', '--for', '0'], '--for takes a number of seconds above 0'],
    [['--seed', '7', '--code', 'two words'], '--code is the pairing code']
  ])('refuses %j', (argv, message) => {
    expect(() => readArguments(argv, 'stream')).toThrow(UsageError);
    expect(() => readArguments(argv, 'stream')).toThrow(message);
  });

  it("refuses a stream's arguments in the night command", () => {
    expect(() => readArguments(['--seed', '7', '--device', 'psg', '--out', 'n.edf', '--code', '1'])).toThrow(
      '--code: for streaming a night, with npm run stream.'
    );
  });

  it("starts at a time of day on the night's clock, or seconds from lights-out, on a four-second block", () => {
    expect(startOf('0', '23:00', 28800)).toBe(0);
    expect(startOf('01:30', '23:00', 28800)).toBe(9000);
    expect(startOf('23:00', '23:00', 28800)).toBe(0);
    expect(startOf('3601.5', '23:00', 28800)).toBe(3600);
    expect(clockOf('23:00', 9000)).toBe('01:30:00');
    expect(clockOf('23:00', 3725)).toBe('00:02:05');
    expect(() => startOf('08:00', '23:00', 28800)).toThrow('is not inside the night');
  });
});
