// The lens: what a device records of the sources in the head and body.
//
// For each channel it works out, once, how much of every source reaches it: each patch of cortex
// through the shells of the head, the eyes as two dipoles, the muscles by how near they are, the
// heart as a slope across the head. A block of the channel is then a weighted sum of the sources,
// with the amplifier's own noise, passed through the amplifier's filters.
//
// A filter remembers. So that any stretch can be made on its own and always comes out the same,
// every block is filtered from rest over a lead-in of the two blocks before it, eight seconds in
// which the filters of sleep recording forget everything, and only the block itself is kept.

import { acos, clamp, cos as cosOf, exp, sin as sinOf, TAU } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { chance, exponential, fillNoise, normal, stream, STREAM, uniform } from '../core/rng.ts';
import { eyes as eyesOf, offsetAlongScalp, siteDirection } from '../head/sites.ts';
import { leadField, type Dipole } from '../head/sphere.ts';
import { dot, unit, type Vec3 } from '../head/vector.ts';
import { contact as cp, electrodes as electrodeKinds } from '../params/contact.ts';
import { pickup } from '../params/events.ts';
import { head as hp } from '../params/head.ts';
import { BLOCK, FS } from '../synth/background.ts';
import { snore as snoreParams } from '../params/breathing.ts';
import { MUSCLE, MUSCLES, oxygenAt, SLOW_BLOCK, SLOW_FS } from '../synth/body-sources.ts';
import { PATCHES, patchGains } from '../synth/patches.ts';
import type { SourceBlock, Sources } from '../synth/sources.ts';
import { overlapping } from '../score/table.ts';
import type { FitState, Room, SignalBlock, Stream as SignalStream, TimeRange } from '../types.ts';
import { createContact, electrodePlaces, type Contact } from './contact.ts';
import { numberOf, type Channel, type Device, type Place } from './device.ts';
import { filter, highPass, lowPass, type Section } from './filters.ts';
import { fitFor } from './fit.ts';
import { landings } from './landings.ts';
import { createClockedResampler, createResampler, type ClockedResampler, type Resampler } from './resample.ts';

/** Seconds in a block. */
const SPAN = BLOCK / FS;
/** Samples between two readings of an electrode's drift: an eighth of a second. */
const DRIFT_STEP = 32;
/** Seconds between two knocks to an electrode while the body moves. */
const KNOCK_EVERY = 0.7;
/** Seconds a knock is followed for: by then all but a fiftieth of it has settled. */
const KNOCK_SECONDS = 24;
/** Blocks of lead-in before a block is filtered. */
const LEAD = 2;
const RADIANS = TAU / 360;

/** Where the muscles of the head lie. The chin and the legs are not on it. */
const MUSCLE_PLACES: readonly (readonly [number, Place])[] = [
  [MUSCLE.forehead, 'Fpz'],
  [MUSCLE.leftTemple, 'FT7'],
  [MUSCLE.rightTemple, 'FT8'],
  [MUSCLE.leftNeck, 'M1'],
  [MUSCLE.rightNeck, 'M2']
];
/** The line of the heart as the head sees it: down and to the left. */
const HEART_LINE = unit([0.5, -0.85, 0.15]);
const MUSCLE_OF = { chin: MUSCLE.chin, 'left-leg': MUSCLE.leftLeg, 'right-leg': MUSCLE.rightLeg } as const;
/** How the chest and the abdomen share a breath. */
const BELT_SHARE = { chest: 0.45, abdomen: 0.55 } as const;
const SNORE_MILLIVOLTS = snoreParams.millivolts;

/** How much of each source one channel hears. */
interface Mix {
  cortex: Float64Array | null;
  /** Microvolts for each unit the direction of the eyes changes: to the left, upward, forward. */
  eyes: readonly [number, number, number] | null;
  muscles: Float64Array | null;
  /** The channel's unit for each millivolt at the chest. */
  heart: number;
  chain: Section[];
  hum: number;
  humPhase: number;
  /** Samples a second at which the channel is made, before the device takes its own. */
  made: number;
  /** For a channel the device samples at another rate than it is made at, or a little late. */
  resampler: Resampler | null;
  /** The same for samples counted by the device's own clock. */
  clocked: ClockedResampler | null;
}

/** What became of a recording on its way from the head to the file. */
export interface RecordingFacts {
  /** How far the device's clock runs fast on this night, in parts in a million. Negative is slow. */
  readonly clockPpm: number;
  /** True when the samples are counted by that clock, and not by the night's. */
  readonly byDeviceClock: boolean;
  /** The second at which the battery is empty and the recording ends. Infinity for a device on mains power. */
  readonly endsAt: number;
  /** The stretches of a part of the recording that were lost on the way to the recorder, in seconds. */
  dropouts(range: TimeRange): { start: number; duration: number }[];
}

export interface Lens {
  readonly device: Device;
  /** How well each of the device's electrodes touches the head, through the night. */
  readonly contact: Contact;
  readonly recording: RecordingFacts;
  /** The samples of each channel over block `index`: four seconds at the channel's own rate. */
  block(index: number): Float32Array[];
  /**
   * What the device records over a stretch of the night, channels of one kind together. Sample i
   * of a stream is at i / rate seconds; a stream holds the samples from `from` up to `to`.
   */
  window(range: TimeRange): SignalBlock;
}

/**
 * A device on the head of a night's sleeper. Left to itself it is worn as designed, in the size
 * that fits the head.
 */
export function createLens(sources: Sources, device: Device, room: Room, worn?: FitState, clock: 'night' | 'device' = 'night'): Lens {
  const { head, score } = sources;
  const fit = worn ?? fitFor(score.config.sleeper.headCircumferenceCm);
  // What is drawn for one device is not drawn for another: two devices on one night are two
  // instruments, each with electrodes, amplifiers and a way to the recorder of its own.
  const deviceNumber = numberOf(device);
  // How far this device's clock is off on this night, and whether its samples are counted by it.
  const clockPpm = device.clockPpm ? device.clockPpm * (2 * uniform(stream(score.config.seed, STREAM.link, deviceNumber, 1), 0) - 1) : 0;
  const clockRate = clock === 'device' ? 1 + clockPpm * 1e-6 : 1;
  // A converter that reads the channels on the head in turn takes each a little after the one before.
  const inTurn = device.channels.filter((channel) => channel.kind === 'head');
  const lateBy = (channel: Channel): number =>
    device.converter && channel.kind === 'head' ? inTurn.indexOf(channel) / (device.converter.internalHz * inTurn.length) : 0;
  const seed = score.config.seed;
  const eyePlaces = eyesOf(head.scalpRadius);
  const directionOf = (place: Place): Vec3 => (place === 'E1' ? eyePlaces.e1 : place === 'E2' ? eyePlaces.e2 : siteDirection(place));

  // ---------------------------------------------------------------- what each electrode hears

  const places: Place[] = electrodePlaces(device);
  const contact = createContact(score, device, places, fit);
  // A worn device's electrodes lie where its fit has carried them.
  const directions = landings(device, fit, head.scalpRadius).map((one) => one.at);
  const cortexGain = patchGains(head, directions);

  // The eyes: each a dipole at its centre that points where the eye looks. Both move together, so
  // an electrode hears the sum of the two, for each of the three parts of their direction.
  const axes: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ];
  const eyeDipoles: Dipole[] = [];
  for (const centre of [eyePlaces.leftCentre, eyePlaces.rightCentre])
    for (const axis of axes) eyeDipoles.push({ position: centre, orientation: axis });
  // Two electrodes a centimetre outside the outer corners of the eyes, where an eye recording puts them.
  const outside = [
    offsetAlongScalp(eyePlaces.leftCanthus, -hp.eyeElectrodeOffsetMm, 0, head.scalpRadius),
    offsetAlongScalp(eyePlaces.rightCanthus, hp.eyeElectrodeOffsetMm, 0, head.scalpRadius)
  ];
  const eyeField = leadField(head, eyeDipoles, [...directions, ...outside], 'homogeneous');
  const eyeAt = (electrode: number, axis: number): number =>
    eyeField.values[electrode * 6 + axis]! + eyeField.values[electrode * 6 + 3 + axis]!;
  // The strength of the eyes is set by what a sideways turn does between those two electrodes.
  const acrossEyes = Math.abs(eyeAt(places.length, 0) - eyeAt(places.length + 1, 0));
  const eyeStrength = hp.eyeMicrovoltsPerDegree / (RADIANS * acrossEyes);

  const muscleAt = (direction: Vec3, which: number): number => {
    const place = MUSCLE_PLACES.find(([muscle]) => muscle === which)![1];
    return exp(-acos(clamp(dot(direction, directionOf(place)), -1, 1)) / pickup.muscleReach);
  };

  const quirks = stream(seed, STREAM.channels);
  const mixes: Mix[] = device.channels.map((channel, c) => {
    const electrical = channel.kind === 'head' || channel.kind === 'muscle' || channel.kind === 'heart';
    // An electrical channel is made at the engine's own rate, filtered there as the amplifier
    // would, and only then sampled at the device's rate.
    const fast = electrical || channel.kind === 'snore';
    const made = electrical ? FS : channel.rate;
    const chain: Section[] = [];
    if (channel.highPassHz !== undefined) chain.push(...highPass(channel.highPassHz, made, channel.highPassHz < 1 ? 1 : 2));
    if (channel.lowPassHz !== undefined && channel.lowPassHz < made / 2) chain.push(...lowPass(channel.lowPassHz, made, 2));
    // A thermistor warms and cools slowly: it follows the air a fraction of a second late.
    if (channel.kind === 'airflow') chain.push(...lowPass(0.9, made, 1));
    const mix: Mix = {
      cortex: null,
      eyes: null,
      muscles: null,
      heart: 0,
      chain,
      hum: 0,
      humPhase: 0,
      made,
      resampler: null,
      clocked: null
    };
    if (electrical && clockRate !== 1) mix.clocked = createClockedResampler(channel.rate, clockRate, lateBy(channel));
    else if (electrical && (channel.rate !== FS || lateBy(channel) > 0)) mix.resampler = createResampler(channel.rate, lateBy(channel));
    if (electrical && !channel.notch) {
      mix.hum = device.mainsMicrovolts * (0.4 + 1.2 * uniform(quirks, c, 0)) * (channel.unit === 'mV' ? 0.001 : 1);
      mix.humPhase = uniform(quirks, c, 1);
    }
    if (channel.kind === 'head') {
      const plus = places.indexOf(channel.plus!);
      const minus = places.indexOf(channel.minus!);
      const count = PATCHES.length;
      mix.cortex = new Float64Array(count);
      for (let p = 0; p < count; p += 1) mix.cortex[p] = cortexGain[plus * count + p]! - cortexGain[minus * count + p]!;
      mix.eyes = [
        eyeStrength * (eyeAt(plus, 0) - eyeAt(minus, 0)),
        eyeStrength * (eyeAt(plus, 1) - eyeAt(minus, 1)),
        eyeStrength * (eyeAt(plus, 2) - eyeAt(minus, 2))
      ];
      mix.muscles = new Float64Array(MUSCLES);
      for (const [which] of MUSCLE_PLACES) mix.muscles[which] = muscleAt(directions[plus]!, which) - muscleAt(directions[minus]!, which);
      mix.heart = (pickup.heartMicrovolts * (dot(directions[plus]!, HEART_LINE) - dot(directions[minus]!, HEART_LINE))) / 2;
    } else if (channel.kind === 'muscle') {
      if (!channel.muscle) throw new RangeError(`Channel ${channel.label} needs a muscle.`);
      mix.muscles = new Float64Array(MUSCLES);
      mix.muscles[MUSCLE_OF[channel.muscle]] = 1;
    } else if (channel.kind === 'heart') {
      mix.heart = 1;
    }
    const wanted = fast ? FS : channel.kind === 'oximetry' || channel.kind === 'position' ? 0 : SLOW_FS;
    if (!electrical && (wanted ? channel.rate !== wanted : SLOW_FS % channel.rate !== 0 && channel.rate !== 1)) {
      throw new RangeError(`Channel ${channel.label} cannot be sampled ${channel.rate} times a second.`);
    }
    return mix;
  });

  // ---------------------------------------------------------------- a block before its filters

  const noise = new Float64Array(BLOCK);
  const amplifiers = device.channels.map((_, c) => stream(seed, STREAM.amplifier, c, deviceNumber));
  // Each electrode on the head has noise of its own and a potential that wanders. A channel shows
  // the difference of its two electrodes, so channels that share one (a mastoid, say) share that
  // much of their noise and their drift.
  const electrodes = places.map((_, e) => stream(seed, STREAM.amplifier, 1000 + e, deviceNumber));
  const electrodeNoise = places.map(() => new Float32Array(BLOCK));
  const electrodeDrift = places.map(() => new Float32Array(BLOCK));
  let electrodesAt = -1;

  // What a body movement does to an electrode: it is knocked again and again while the body
  // moves, each knock a step in its potential, and it settles back once the body is still: most
  // of the way in a second or two, the rest over several.
  const knocks = stream(seed, STREAM.contact, 1, deviceNumber);
  const popSize = electrodeKinds[device.electrode].popMicrovolts;
  const moves = score.drivers.moves;

  /** The noise and the drift of every electrode over a block, as its contact at the time makes them. */
  function electrodesOver(index: number): void {
    if (index === electrodesAt) return;
    electrodesAt = index;
    const from = index * SPAN;
    const [firstMove, endMove] = overlapping(moves, from - KNOCK_SECONDS, from + SPAN);
    places.forEach((_, e) => {
      const kohm = contact.kohm(e, from);
      // A poorer contact is a noisier one, and wanders more. The device's own figures are for
      // electrodes that have settled on bare skin: what is made here is counted from there.
      const noisier = Math.sqrt((1 + kohm / cp.noiseKohm) / (1 + contact.settledKohm / cp.noiseKohm));
      const wandering = (1 + kohm / cp.driftKohm) / (1 + contact.settledKohm / cp.driftKohm);
      fillNoise(electrodes[e]!, index * BLOCK, noise, 0, BLOCK);
      const own = electrodeNoise[e]!;
      // Half the channel's noise comes from each of its two electrodes.
      for (let n = 0; n < BLOCK; n += 1) own[n] = noise[n]! * 0.7071067811865476 * noisier;
      // The drift is slow: worked out eight times a second and joined by straight lines.
      const drift = electrodeDrift[e]!;
      let last = driftAt(e, from, wandering);
      for (let k = 0; k < BLOCK / DRIFT_STEP; k += 1) {
        const next = driftAt(e, from + ((k + 1) * DRIFT_STEP) / FS, wandering);
        for (let n = 0; n < DRIFT_STEP; n += 1) drift[k * DRIFT_STEP + n] = last + ((next - last) * n) / DRIFT_STEP;
        last = next;
      }
      // Each movement of the body knocks the electrode, from its start to its end.
      for (let m = firstMove; m < endMove; m += 1) {
        // Drawn by the second the movement begins in: a place in the night, whatever came before.
        const second = Math.floor(moves.columns.start[m]!);
        const count = 1 + Math.floor(moves.columns.duration[m]! / KNOCK_EVERY);
        for (let k = 0; k < count; k += 1) {
          const sub = 64 * e + 3 * k;
          const size = popSize * exp(cp.popSpread * normal(knocks, second, sub)) * (normal(knocks, second, sub + 1) < 0 ? -1 : 1);
          const begins = moves.columns.start[m]! + KNOCK_EVERY * (k + uniform(knocks, second, sub + 2));
          if (begins >= from + SPAN || begins + KNOCK_SECONDS <= from) continue;
          for (let n = Math.max(0, Math.ceil((begins - from) * FS)); n < BLOCK; n += 1) {
            const since = from + n / FS - begins;
            if (since >= KNOCK_SECONDS) break;
            drift[n] = drift[n]! + size * (1 - exp(-since / 0.04)) * (0.6 * exp(-since / 1.2) + 0.4 * exp(-since / 6));
          }
        }
      }
    });
  }
  // An electrode's potential wanders over seconds, the more the poorer its contact. One that
  // touches less surely than a cup of gel wanders over a second or so as well: by how much is
  // the skin's, and differs from spot to spot.
  const quick = electrodeKinds[device.electrode].quickMicrovolts;
  const [quicker, slower] = cp.quickSeconds;
  const driftAt = (e: number, time: number, wandering: number): number =>
    wandering * (device.driftMicrovolts * (0.8 * wander(electrodes[e]!, time, 2.5, 1) + 0.6 * wander(electrodes[e]!, time, 8, 2))) +
    (quick > 0
      ? quick * contact.restless(e) * (0.75 * wander(electrodes[e]!, time, quicker, 3) + 0.66 * wander(electrodes[e]!, time, slower, 4))
      : 0);

  function unfiltered(index: number): Float32Array[] {
    const source: SourceBlock = sources.block(index);
    return device.channels.map((channel, c) => {
      const mix = mixes[c]!;
      const length = mix.made * SPAN;
      const out = new Float32Array(length);
      const from = index * SPAN;

      if (mix.cortex) {
        for (let p = 0; p < PATCHES.length; p += 1) {
          const gain = mix.cortex[p]!;
          const patch = source.cortex[p]!;
          for (let n = 0; n < BLOCK; n += 1) out[n] = out[n]! + gain * patch[n]!;
        }
      }
      if (mix.eyes && source.gaze) {
        const [toLeft, upward, forward] = mix.eyes;
        const { left, up, forward: ahead } = source.gaze;
        for (let n = 0; n < BLOCK; n += 1) out[n] = out[n]! + toLeft * left[n]! + upward * up[n]! + forward * ahead[n]!;
      }
      if (mix.muscles) {
        for (let m = 0; m < MUSCLES; m += 1) {
          const gain = mix.muscles[m]!;
          if (gain === 0) continue;
          const muscle = source.muscles[m]!;
          for (let n = 0; n < BLOCK; n += 1) out[n] = out[n]! + gain * muscle[n]!;
        }
      }
      if (mix.heart !== 0) for (let n = 0; n < BLOCK; n += 1) out[n] = out[n]! + mix.heart * source.heart[n]!;

      switch (channel.kind) {
        case 'airflow':
          for (let n = 0; n < length; n += 1) out[n] = source.flow[n]!;
          break;
        case 'nasal-pressure':
          // Pressure goes as the square of the flow, and keeps its direction.
          for (let n = 0; n < length; n += 1) out[n] = source.flow[n]! * Math.abs(source.flow[n]!);
          break;
        case 'effort':
          {
            const belt = channel.belt ?? 'chest';
            const moves = belt === 'chest' ? source.chest : source.volume;
            for (let n = 0; n < length; n += 1) out[n] = BELT_SHARE[belt] * moves[n]!;
          }
          break;
        case 'oximetry':
          // A sensor reads whole percents, and holds each for a second.
          for (let n = 0; n < length; n += 1) out[n] = Math.round(oxygenAt(score, from + Math.floor(n / mix.made)));
          break;
        case 'position':
          for (let n = 0; n < length; n += 1)
            out[n] = score.drivers.position[Math.min(score.seconds - 1, from + Math.floor(n / mix.made))]!;
          break;
        default:
          break;
      }

      if (channel.kind === 'head') {
        electrodesOver(index);
        const plus = places.indexOf(channel.plus!);
        const minus = places.indexOf(channel.minus!);
        const [noisePlus, noiseMinus] = [electrodeNoise[plus]!, electrodeNoise[minus]!];
        const [driftPlus, driftMinus] = [electrodeDrift[plus]!, electrodeDrift[minus]!];
        for (let n = 0; n < BLOCK; n += 1) {
          out[n] = out[n]! + channel.noise * (noisePlus[n]! - noiseMinus[n]!) + driftPlus[n]! - driftMinus[n]!;
        }
      } else if (channel.noise > 0) {
        fillNoise(amplifiers[c]!, index * length, noise, 0, length);
        if (channel.kind === 'snore') {
          // A healthy sleeper is all but silent: the hiss of the microphone, and the faint rush of each breath in.
          for (let n = 0; n < length; n += 1) {
            const breath = source.flow[Math.floor((n * SLOW_BLOCK) / length)]!;
            out[n] = channel.noise * noise[n]! * (1 + (breath > 0 ? 2.5 * breath : 0.8 * -breath));
          }
          // A snorer is not: the flutter of the throat, as loud as the breath makes it.
          const snoring = source.snore;
          if (snoring) for (let n = 0; n < length; n += 1) out[n] = out[n]! + SNORE_MILLIVOLTS * snoring[Math.floor((n * BLOCK) / length)]!;
        } else {
          for (let n = 0; n < length; n += 1) out[n] = out[n]! + channel.noise * noise[n]!;
        }
      }

      if (mix.hum > 0) {
        // The mains: a steady sine, kept going by turning it a step for each sample. A block is a
        // whole number of mains cycles long, so every block starts at the same point of the cycle.
        // On the head it is also let in by the two contacts being unequal: the voltage the body
        // carries, times the difference of their impedances, over the amplifier's own.
        let hum = mix.hum;
        if (channel.kind === 'head') {
          const unequal = Math.abs(contact.kohm(places.indexOf(channel.plus!), from) - contact.kohm(places.indexOf(channel.minus!), from));
          hum += (cp.commonModeMillivolts * 1000 * unequal) / (contact.inputMohm * 1000);
        }
        const step = (TAU * room.mainsHz) / mix.made;
        const turn = mix.humPhase * TAU;
        const [stepSin, stepCos] = [sinOf(step), cosOf(step)];
        let x = sinOf(turn);
        let y = cosOf(turn);
        for (let n = 0; n < length; n += 1) {
          out[n] = out[n]! + hum * x;
          const next = x * stepCos + y * stepSin;
          y = y * stepCos - x * stepSin;
          x = next;
        }
      }
      return out;
    });
  }

  // ---------------------------------------------------------------- blocks, kept ready

  const raw = new Map<number, Float32Array[]>();
  const done = new Map<number, Float32Array[]>();
  const keep = <T>(map: Map<number, T>, index: number, most: number, make: () => T): T => {
    let found = map.get(index);
    if (found !== undefined) map.delete(index);
    else {
      found = make();
      if (map.size >= most) map.delete(map.keys().next().value!);
    }
    map.set(index, found);
    return found;
  };

  // ---------------------------------------------------------------- the way to the recorder

  // A device that sends its samples through the air loses a run of packets now and then. Whether
  // a run begins at a packet, and how long it lasts, are drawn by the packet's number, so a
  // stretch of the night has the same losses however it is reached.
  const link = device.link;
  const packets = stream(seed, STREAM.link, deviceNumber, 0);
  const linkRate = inTurn[0]?.rate ?? 0;
  const perPacket = link ? link.packetSamples : 1;
  const meanPackets = link ? Math.max(1, (link.burstSeconds * linkRate) / perPacket) : 0;
  const longest = Math.ceil(6 * meanPackets) + 1;
  const beginsChance = link ? (link.burstsPerHour / 3600) * (perPacket / linkRate) : 0;
  /** How many packets are lost in the run that begins at packet `p`, or 0 if none does. */
  const lostFrom = (p: number): number => {
    if (p < 0 || !chance(packets, beginsChance, p, 0)) return 0;
    return Math.min(longest, 1 + Math.floor(exponential(packets, meanPackets, p, 1)));
  };
  /** The samples lost between two sample numbers of the recording, as runs: the first lost, and one past the last. */
  function lostBetween(from: number, to: number): [number, number][] {
    const runs: [number, number][] = [];
    if (!link || to <= from) return runs;
    const last = Math.floor((to - 1) / perPacket);
    for (let p = Math.floor(from / perPacket) - longest; p <= last; p += 1) {
      const length = lostFrom(p);
      if (length === 0) continue;
      const [start, end] = [Math.max(from, p * perPacket), Math.min(to, (p + length) * perPacket)];
      if (end <= start) continue;
      const before = runs[runs.length - 1];
      if (before && start <= before[1]) before[1] = Math.max(before[1], end);
      else runs.push([start, end]);
    }
    return runs;
  }

  // A recording ends when the battery is empty.
  const endsAt = device.batteryHours ? device.batteryHours * 3600 : Infinity;

  const recording: RecordingFacts = {
    clockPpm,
    byDeviceClock: clockRate !== 1,
    endsAt,
    dropouts(range) {
      if (!link) return [];
      const to = Math.min(range.to, endsAt);
      return lostBetween(Math.max(0, Math.ceil(range.from * linkRate)), Math.ceil(to * linkRate)).map(([start, end]) => ({
        start: start / linkRate,
        duration: (end - start) / linkRate
      }));
    }
  };

  function block(index: number): Float32Array[] {
    return keep(done, index, 40, () => {
      // After the battery has run out there is nothing.
      if (index * SPAN >= endsAt) return device.channels.map((channel) => new Float32Array(channel.rate * SPAN));
      const first = Math.max(0, Math.min(index, sources.blocks - 1) - LEAD);
      const before: Float32Array[][] = [];
      for (let i = first; i <= Math.min(index, sources.blocks - 1); i += 1) before.push(keep(raw, i, 8, () => unfiltered(i)));
      const own = before[before.length - 1]!;
      const lost = link ? lostBetween(index * SPAN * linkRate, (index + 1) * SPAN * linkRate) : [];
      // A channel sampled at a rate of the device's own needs a little of the block after, too.
      const needsAfter = mixes.some((mix) => mix.resampler !== null) && index + 1 < sources.blocks;
      const after = needsAfter ? keep(raw, index + 1, 8, () => unfiltered(index + 1)) : null;
      return device.channels.map((channel, c) => {
        const { chain, made, resampler, clocked } = mixes[c]!;
        const length = made * SPAN;
        let block: Float32Array;
        if (clocked) {
          // Counted by the device's clock, the block has slid against the night's: the stretch
          // that is filtered runs from a lead-in before the first of the engine's samples it
          // needs to the last of them. Where the night has nothing, its first or last value stands in.
          const need = clocked.needs(index);
          const [firstBlock, lastBlock] = [
            Math.max(0, Math.min(sources.blocks - 1, Math.floor(need.from / length)) - LEAD),
            Math.min(sources.blocks - 1, Math.floor((need.to - 1) / length))
          ];
          const start = Math.min(need.from, firstBlock * length);
          const run = new Float32Array(Math.max(need.to, (lastBlock + 1) * length) - start);
          for (let i = firstBlock; i <= lastBlock; i += 1) run.set(keep(raw, i, 8, () => unfiltered(i))[c]!, i * length - start);
          run.fill(run[firstBlock * length - start]!, 0, firstBlock * length - start);
          run.fill(run[(lastBlock + 1) * length - start - 1]!, (lastBlock + 1) * length - start);
          filter(chain, run);
          block = new Float32Array(clocked.perBlock);
          clocked.block(index, run, start, block);
        } else if (!resampler) {
          if (chain.length === 0) block = own[c]!;
          else {
            const run = new Float32Array(before.length * length);
            before.forEach((blocks, i) => run.set(blocks[c]!, i * length));
            filter(chain, run);
            block = run.slice(run.length - length);
          }
        } else {
          // The stretch that is filtered runs from the lead-in to a little past the block; where
          // the night has nothing before or after, its first or last value stands in.
          const margin = resampler.margin;
          const lead = (before.length - 1) * length;
          const run = new Float32Array(margin + lead + length + margin);
          run.fill(before[0]![c]![0]!, 0, margin);
          before.forEach((blocks, i) => run.set(blocks[c]!, margin + i * length));
          if (after) run.set(after[c]!.subarray(0, margin), margin + lead + length);
          else run.fill(own[c]![length - 1]!, margin + lead + length);
          filter(chain, run);
          block = new Float32Array(resampler.perBlock);
          resampler.block(run.subarray(lead), block);
        }
        // A channel one of whose electrodes has come off shows nothing of the head: the end of
        // the converter's range, or a flat line, second by second.
        if (channel.kind === 'head') {
          const [plus, minus] = [places.indexOf(channel.plus!), places.indexOf(channel.minus!)];
          for (let second = 0; second < SPAN; second += 1) {
            const at = index * SPAN + second;
            if (contact.state(plus, at) !== 'off' && contact.state(minus, at) !== 'off') continue;
            if (block === own[c]) block = block.slice();
            block.fill(device.whenOff === 'rail' ? channel.range[1] : 0, second * channel.rate, (second + 1) * channel.rate);
          }
        }
        // The converter holds whole steps, between its lowest and highest.
        if (channel.step !== undefined || resampler || clocked) {
          const [lowest, highest] = channel.range;
          const step = channel.step ?? 0;
          if (block === own[c]) block = block.slice();
          for (let n = 0; n < block.length; n += 1) {
            let value = block[n]!;
            if (step > 0) value = Math.round(value / step) * step;
            block[n] = value < lowest ? lowest : value > highest ? highest : value;
          }
        }
        // What was lost on the way to the recorder: the line holds the last sample that arrived.
        if (lost.length > 0 && channel.kind === 'head') {
          if (block === own[c]) block = block.slice();
          const origin = index * block.length;
          for (const [start, end] of lost) {
            let held: number;
            if (start > origin) held = block[start - origin - 1]!;
            else held = index > 0 ? self(index - 1)[c]![block.length - 1]! : block[0]!;
            block.fill(held, start - origin, end - origin);
          }
        }
        // The battery, emptied part of the way through the block.
        const alive = Math.ceil((endsAt - index * SPAN) * channel.rate);
        if (alive < block.length) {
          if (block === own[c]) block = block.slice();
          block.fill(0, Math.max(0, alive));
        }
        return block;
      });
    });
  }
  const self = block;

  function window(range: TimeRange): SignalBlock {
    const groups = new Map<string, SignalStream>();
    const firstBlock = Math.max(0, Math.floor(range.from / SPAN));
    const lastBlock = Math.min(sources.blocks - 1, Math.floor(range.to / SPAN));
    const made: Float32Array[][] = [];
    for (let index = firstBlock; index <= lastBlock; index += 1) made.push(block(index));
    device.channels.forEach((channel, c) => {
      const from = Math.max(0, Math.ceil(range.from * channel.rate));
      const to = Math.max(from, Math.min(Math.ceil(range.to * channel.rate), sources.blocks * SPAN * channel.rate));
      const data = new Float32Array(to - from);
      const perBlock = channel.rate * SPAN;
      for (let i = from; i < to; i += 1) data[i - from] = made[Math.floor(i / perBlock) - firstBlock]![c]![i % perBlock]!;
      const key = `${channel.kind} ${channel.rate} ${channel.unit}`;
      let group = groups.get(key);
      if (!group) {
        group = { name: channel.kind, channels: [], rate: channel.rate, unit: channel.unit, data: [] };
        groups.set(key, group);
      }
      (group.channels as string[]).push(channel.label);
      group.data.push(data);
    });
    return { t0: range.from, streams: [...groups.values()] };
  }

  return { device, contact, recording, block, window };
}
