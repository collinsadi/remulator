// A device's other sensors on a night: what each records, four seconds at a time, as the lens
// does for its electrodes. They share the device's clock, its lost packets and its battery: a
// stretch the link loses is lost from every stream, and when the battery is empty they stop with
// the rest.

import { fillNoise, normal, stream, STREAM } from '../core/rng.ts';
import { numberOf, type Device } from '../lens/device.ts';
import type { RecordingFacts } from '../lens/lens.ts';
import { motion as motionParams } from '../params/sensors.ts';
import type { Score } from '../score/score.ts';
import { BLOCK, FS } from '../synth/background.ts';
import type { SignalBlock, Stream as SignalStream, TimeRange } from '../types.ts';
import { createMotion, type MotionReading } from './motion.ts';
import { createOptics, type OpticMoment } from './optics.ts';
import type { Sensor } from './sensor.ts';

const SPAN = BLOCK / FS;

export interface SensorLens {
  /** The device's sensors, in the order a file holds them. */
  readonly sensors: readonly Sensor[];
  /** The samples of each sensor over block `index`: four seconds at the sensor's own rate. */
  block(index: number): Float32Array[];
  /** What the sensors record over a stretch of the night, each stream's sensors together. Sample i of a stream is at i / rate seconds. */
  window(range: TimeRange): SignalBlock;
}

/** The unit a stream is labelled with: its sensors' own, where they share one. */
export const unitOf = (sensors: readonly Sensor[]): string =>
  sensors.every((one) => one.unit === sensors[0]!.unit) ? sensors[0]!.unit : '';

/**
 * The sensors of a device worn through a night, or null for a device that has none. `facts` are
 * those of the lens of the same device on the same night, whose clock, lost packets and battery
 * the sensors share.
 */
export function createSensorLens(score: Score, device: Device, facts: RecordingFacts): SensorLens | null {
  const sensors = device.sensors ?? [];
  if (sensors.length === 0) return null;
  const seed = score.config.seed;
  const deviceNumber = numberOf(device);
  const clockRate = facts.byDeviceClock ? 1 + facts.clockPpm * 1e-6 : 1;
  const blocks = Math.ceil(score.seconds / SPAN);

  const moves = sensors.some((one) => one.kind === 'acceleration' || one.kind === 'rotation' || one.kind === 'magnetic')
    ? createMotion(score)
    : null;
  const light = sensors.some((one) => one.kind === 'optical') ? createOptics(score, deviceNumber) : null;

  // Each sensor's offset from zero, set when the band was made: on every axis of its motion sensor.
  const offsets = sensors.map((sensor, c) => {
    const spread =
      sensor.kind === 'acceleration'
        ? motionParams.accelerometerOffsetG
        : sensor.kind === 'rotation'
          ? motionParams.gyroscopeOffsetDps
          : sensor.kind === 'magnetic'
            ? motionParams.magnetometerOffsetMicrotesla
            : 0;
    return spread * normal(stream(seed, STREAM.sensors, 2, deviceNumber), c, 0);
  });
  const noises = sensors.map((_, c) => stream(seed, STREAM.sensors, 1000 + c, deviceNumber));
  const AXIS = { x: 0, y: 1, z: 2 } as const;

  const kept = new Map<number, Float32Array[]>();
  function block(index: number): Float32Array[] {
    const found = kept.get(index);
    if (found) return found;
    const made = sensors.map((sensor) => new Float32Array(sensor.rate * SPAN));
    if (index * SPAN < facts.endsAt) fill(index, made);
    kept.set(index, made);
    // A few blocks are kept: a stream asks for one after another, and a file for the four seconds of each record.
    if (kept.size > 8) kept.delete(kept.keys().next().value!);
    return made;
  }

  const reading: MotionReading = { acceleration: [0, 0, 0], rotation: [0, 0, 0], magnetic: [0, 0, 0] };
  const moment: OpticMoment = { pulse: 0, saturation: 0, perfusion: 0, breath: 0, scalp: [0, 0], brain: [0, 0] };

  function fill(index: number, made: Float32Array[]): void {
    // The sensors of one rate are read at the same moments: once a moment for all of them.
    const rates = [...new Set(sensors.map((one) => one.rate))];
    for (const rate of rates) {
      const perBlock = rate * SPAN;
      const first = index * perBlock;
      const own = sensors.map((sensor, c) => ({ sensor, c })).filter(({ sensor }) => sensor.rate === rate);
      const moving = moves !== null && own.some(({ sensor }) => sensor.axis !== undefined);
      const lit = light !== null && own.some(({ sensor }) => sensor.kind === 'optical');
      for (let n = 0; n < perBlock; n += 1) {
        // Counted by the device's clock: sample i is taken i / rate seconds by its clock into the night.
        const time = Math.min(score.seconds - 1e-6, (first + n) / (rate * clockRate));
        if (moving) moves.read(time, reading);
        if (lit) light.at(time, moment);
        for (const { sensor, c } of own) {
          let value: number;
          switch (sensor.kind) {
            case 'acceleration':
              value = reading.acceleration[AXIS[sensor.axis!]];
              break;
            case 'rotation':
              value = reading.rotation[AXIS[sensor.axis!]];
              break;
            case 'magnetic':
              value = reading.magnetic[AXIS[sensor.axis!]];
              break;
            case 'optical':
              value = light!.read(moment, sensor.place!, sensor.light!, time);
              break;
            default:
              // Full when the night begins, and empty when the recording ends for want of it.
              value = Number.isFinite(facts.endsAt) ? 100 * (1 - time / facts.endsAt) : 100;
          }
          made[c]![n] = value + offsets[c]!;
        }
      }
    }
    // The sensors' own noise, then the steps of each converter between its lowest and highest.
    const noise = new Float32Array(BLOCK);
    sensors.forEach((sensor, c) => {
      const out = made[c]!;
      if (sensor.noise > 0) {
        fillNoise(noises[c]!, index * out.length, noise, 0, out.length);
        for (let n = 0; n < out.length; n += 1) out[n] = out[n]! + sensor.noise * noise[n]!;
      }
      const [lowest, highest] = sensor.range;
      const step = sensor.step ?? 0;
      for (let n = 0; n < out.length; n += 1) {
        let value = out[n]!;
        // A battery says how full it is in whole steps, rounded down.
        if (step > 0) value = (sensor.kind === 'battery' ? Math.floor(value / step) : Math.round(value / step)) * step;
        out[n] = value < lowest ? lowest : value > highest ? highest : value;
      }
    });
    // What was lost on the way to the recorder: each stream holds the last sample that arrived.
    const lost = facts.dropouts({ from: index * SPAN, to: (index + 1) * SPAN });
    for (const { start, duration } of lost) {
      sensors.forEach((sensor, c) => {
        const out = made[c]!;
        const origin = index * out.length;
        const a = Math.max(origin, Math.ceil(start * sensor.rate));
        const b = Math.min(origin + out.length, Math.ceil((start + duration) * sensor.rate));
        if (b <= a) return;
        const held = a > origin ? out[a - origin - 1]! : index > 0 ? block(index - 1)[c]![out.length - 1]! : out[0]!;
        out.fill(held, a - origin, b - origin);
      });
    }
    // The battery, emptied part of the way through the block.
    sensors.forEach((sensor, c) => {
      const alive = Math.ceil((facts.endsAt - index * SPAN) * sensor.rate);
      if (alive < made[c]!.length) made[c]!.fill(0, Math.max(0, alive));
    });
  }

  function window(range: TimeRange): SignalBlock {
    const groups = new Map<string, SignalStream & { members: Sensor[] }>();
    const firstBlock = Math.max(0, Math.floor(range.from / SPAN));
    const lastBlock = Math.min(blocks - 1, Math.floor(range.to / SPAN));
    const made: Float32Array[][] = [];
    for (let index = firstBlock; index <= lastBlock; index += 1) made.push(block(index));
    sensors.forEach((sensor, c) => {
      const from = Math.max(0, Math.ceil(range.from * sensor.rate));
      const to = Math.max(from, Math.min(Math.ceil(range.to * sensor.rate), blocks * SPAN * sensor.rate));
      const data = new Float32Array(to - from);
      const perBlock = sensor.rate * SPAN;
      for (let i = from; i < to; i += 1) data[i - from] = made[Math.floor(i / perBlock) - firstBlock]![c]![i % perBlock]!;
      let group = groups.get(sensor.stream);
      if (!group) {
        group = { name: sensor.stream, channels: [], rate: sensor.rate, unit: '', data: [], members: [] };
        groups.set(sensor.stream, group);
      }
      (group.channels as string[]).push(sensor.label);
      group.members.push(sensor);
      group.data.push(data);
    });
    return {
      t0: range.from,
      streams: [...groups.values()].map(({ members, ...stream }) => ({ ...stream, unit: unitOf(members) }))
    };
  }

  return { sensors, block, window };
}
