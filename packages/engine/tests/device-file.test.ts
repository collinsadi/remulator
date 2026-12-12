import { describe, expect, it } from 'vitest';
import { addDevice, CATALOGUE, deviceById, DEVICES, DRY_HEADBAND, LAB, PAIRED_BAND, REFERENCE_LAB } from '../src/devices.ts';
import dryHeadband from '../src/devices/dry-headband.json' with { type: 'json' };
import lab from '../src/devices/psg.json' with { type: 'json' };
import { deviceFromFile, SENSOR_TOPICS, TOPICS } from '../src/lens/device-file.ts';
import { recordNight } from '../src/export/recording.ts';
import { createNight } from '../src/night.ts';
import { ordinaryNight } from './fixtures.ts';

/** A copy of a device's file to change. */
const copyOf = (file: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
const faultsOf = (file: unknown): string => {
  try {
    deviceFromFile(file);
  } catch (error) {
    return (error as Error).message;
  }
  return '';
};

describe('a device as a file of data', () => {
  it('describes each of the devices, with a fact for every part of the description', () => {
    expect(Object.keys(DEVICES).sort()).toEqual(['dry-headband', 'forehead-4', 'frontal-2', 'paired-band', 'psg', 'psg-m1', 'saline-14']);
    for (const device of Object.values(DEVICES)) {
      const covered = new Set(device.facts.flatMap((fact) => fact.covers));
      // A device's sensors are parts of its description too, where it has them.
      const streams = new Set((device.sensors ?? []).map((sensor) => sensor.stream));
      expect([...covered].sort()).toEqual([...TOPICS, ...SENSOR_TOPICS.filter((topic) => streams.has(topic))].sort());
      // What was read, or found at second hand, names where; a stand-in names nothing it does not have.
      for (const fact of device.facts) {
        if (fact.status === 'read' || fact.status === 'secondary') expect(fact.source).toBeTruthy();
        else expect(fact.source).toBeUndefined();
      }
      expect(device.about.length).toBeGreaterThan(20);
    }
    // The devices a visitor is offered say what they are laid out as; the laboratory is no one maker's.
    expect(CATALOGUE.filter((device) => device.layoutAs).map((device) => device.id)).toEqual([
      'forehead-4',
      'frontal-2',
      'dry-headband',
      'saline-14'
    ]);
    expect(LAB.layoutAs).toBeUndefined();
  });

  it('reads a band’s other sensors stream by stream, and refuses one it cannot place', () => {
    const forehead = deviceById('forehead-4');
    const streams = [...new Set((forehead.sensors ?? []).map((sensor) => sensor.stream))];
    expect(streams).toEqual(['motion', 'optics', 'battery']);
    // Each takes its stream's settings unless it says otherwise.
    expect(forehead.sensors?.[0]).toMatchObject({
      label: 'ACC X',
      fileLabel: 'ACC X',
      kind: 'acceleration',
      axis: 'x',
      stream: 'motion',
      rate: 52,
      unit: 'g'
    });
    expect(forehead.sensors?.find((sensor) => sensor.label === 'LI 850')).toMatchObject({
      kind: 'optical',
      place: 'left-inner',
      light: 850,
      rate: 64
    });
    expect(forehead.sensors?.at(-1)).toMatchObject({ label: 'Battery', kind: 'battery', unit: '%', rate: 1 });
    expect(deviceById('frontal-2').sensors).toBeUndefined();

    const file = copyOf(dryHeadband);
    const [motion] = file.sensors as Record<string, unknown>[];
    (motion!.channels as Record<string, unknown>[]).push({ label: 'LIGHT', kind: 'optical', place: 'centre' });
    file.sensors = [
      ...(file.sensors as unknown[]),
      { stream: 'smell', rate: 1, channels: [] },
      { stream: 'motion', rate: 52.5, channels: [] }
    ];
    const faults = faultsOf(file);
    expect(faults).toContain('Sensor LIGHT: a motion stream holds acceleration, rotation, magnetic, not optical.');
    expect(faults).toContain('Sensor LIGHT: "place" must be one of left-outer, left-inner, right-inner, right-outer.');
    expect(faults).toContain('Sensor LIGHT: "light" must be one of 660, 730, 850, ambient.');
    expect(faults).toContain('Sensor stream 2 must name its "stream", one of motion, optics, battery.');
    expect(faults).toContain('Sensor stream motion is given twice.');
    expect(faults).toContain('Sensor stream motion: "rate" must be a whole number of samples a second');

    // A stream of sensors is a part of the description: it needs a fact to say where its figures come from.
    const bare = copyOf(dryHeadband);
    bare.facts = (bare.facts as { covers: string[] }[]).filter((fact) => !fact.covers.includes('motion'));
    expect(faultsOf(bare)).toContain('No fact covers "motion"');
  });

  it('gives a channel what its group and the defaults of the file say, and what it says itself above both', () => {
    expect(LAB.channels).toHaveLength(19);
    expect(LAB.channels[0]).toEqual({
      label: 'F4-M1',
      fileLabel: 'EEG F4-M1',
      kind: 'head',
      plus: 'F4',
      minus: 'M1',
      rate: 256,
      unit: 'uV',
      highPassHz: 0.3,
      lowPassHz: 35,
      notch: true,
      noise: 0.9,
      range: [-3200, 3200],
      transducer: 'AgAgCl cup electrode'
    });
    expect(LAB.channels.find((channel) => channel.label === 'E1-M2')!.fileLabel).toBe('EOG E1-M2');
    expect(LAB.channels.find((channel) => channel.label === 'Chest')).toMatchObject({
      kind: 'effort',
      belt: 'chest',
      rate: 32,
      unit: 'mV'
    });
    expect(DRY_HEADBAND.channels.map((channel) => `${channel.plus}-${channel.minus}`)).toEqual([
      'F7-O1',
      'F7-O2',
      'F8-O1',
      'F8-O2',
      'F7-F8'
    ]);
    // A setting of its own wins over the defaults.
    const file = copyOf(dryHeadband);
    (file.channels as Record<string, unknown>[])[4]!.lowPassHz = 20;
    file.id = 'changed';
    const changed = deviceFromFile(file);
    expect(changed.channels.map((channel) => channel.lowPassHz)).toEqual([35, 35, 35, 35, 20]);
    // What a file leaves empty is left out of the device, for the engine's usual value to stand in.
    expect(DRY_HEADBAND).not.toHaveProperty('inputImpedanceMohm');
    expect(DRY_HEADBAND).not.toHaveProperty('link');
    expect(DRY_HEADBAND).toMatchObject({ clockPpm: 20, batteryHours: 24, cues: ['sound'] });
    expect(REFERENCE_LAB.cues).toEqual([]);
    expect(PAIRED_BAND.channels.map((channel) => channel.minus)).toEqual(['M1', 'M1']);
  });

  it('refuses a file with faults, and names every one of them', () => {
    const file = copyOf(lab);
    file.id = 'Not An Id';
    file.wings = 2;
    file.electrode = 'velcro';
    file.clockPpm = -3;
    file.cues = ['smell'];
    const channels = file.channels as Record<string, unknown>[];
    channels[0]!.plus = 'Nowhere';
    channels[1]!.rate = 100.1;
    channels[2]!.group = 'none';
    channels[3]!.range = [5, -5];
    channels[4]!.label = 'F4-M1';
    channels[5]!.loud = true;
    (file.facts as Record<string, unknown>[])[0]!.source = undefined;
    (file.facts as Record<string, unknown>[])[1]!.covers = ['colour'];
    const message = faultsOf(file);
    for (const part of [
      'has 16 faults',
      '"id" must be',
      '"wings" is not a part of a device file',
      '"electrode" must be one of',
      '"clockPpm" must be null',
      '"cues" must list',
      'Channel F4-M1: "plus" and "minus" must each be a site',
      'Channel C4-M1: "rate" must be above 0 and up to 256',
      'Channel O2-M1: there is no group "none"',
      'Channel F3-M2: "range" must be the lowest and the highest',
      'Two channels share the label "F4-M1"',
      'Channel O1-M2: "loud" is not a setting of a channel',
      'Fact 1: a figure that was found at second hand needs a "source"',
      'Fact 2: "colour" is not a part of a description'
    ]) {
      expect(message).toContain(part);
    }
    expect(faultsOf(copyOf(lab))).toBe('');
    expect(faultsOf([])).toBe('A device file holds one object.');
    expect(faultsOf({ ...copyOf(lab), schema: 2 })).toContain('"schema" must be 1');
    // Every figure needs its source: a file that drops a fact is told which part is left bare.
    const bare = copyOf(dryHeadband);
    bare.facts = (bare.facts as { about: string }[]).filter((fact) => fact.about !== 'Battery');
    expect(faultsOf(bare)).toContain('No fact covers "battery"');
  });

  it('lets a night be recorded with a device that was not there before', () => {
    const file = copyOf(dryHeadband);
    file.id = 'dry-open';
    file.name = 'Dry headband with nothing in its way';
    const defaults = file.defaults as Record<string, unknown>;
    delete defaults.highPassHz;
    delete defaults.lowPassHz;
    expect(() => deviceById('dry-open')).toThrow(RangeError);
    const device = addDevice(file);
    expect(deviceById('dry-open')).toBe(device);
    expect(() => addDevice(file)).toThrow('There is already a device called "dry-open".');
    expect(() => addDevice(copyOf(lab))).toThrow('There is already a device called "psg".');

    const config = ordinaryNight(9);
    const night = createNight(config);
    const fit = { size: 'S', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };
    const open = night.signals({ device: 'dry-open', fit, room: config.night.room }, { from: 3600, to: 3630 }).streams[0]!.data[4]!;
    const shut = night.signals({ device: 'dry-headband', fit, room: config.night.room }, { from: 3600, to: 3630 }).streams[0]!.data[4]!;
    // With no filters the slow wander of the electrodes comes through.
    const spread = (signal: Float32Array): number => Math.max(...signal) - Math.min(...signal);
    expect(spread(open)).toBeGreaterThan(spread(shut));
    expect(
      recordNight(night, { device: 'dry-open', fit, room: config.night.room }, { channels: ['F7-F8'] }).channels[0]!.highPassHz
    ).toBeUndefined();
  });
});
