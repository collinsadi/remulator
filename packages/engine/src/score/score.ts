// The score: a whole night as data. The slow drivers, every event, and the stage of every epoch.
// It is worked out once, in well under a second, and everything else (signals for any device, the
// body the 3D shows, the scoring mode, exports) is read from it.

import { clamp } from '../core/maths.ts';
import { tunedFor, tuningOf } from '../model/causes.ts';
import type { SleeperModel } from '../model/sleeper.ts';
import * as structure from '../params/structure.ts';
import type { NightConfig } from '../types.ts';
import { buildBreaths, buildHeartbeats, buildOxygen, type Breaths, type BreathingEvents, type Heartbeats } from './body.ts';
import { buildDreams, type Dreams } from './dreams.ts';
import { HEARD, runDrivers, type DriverRun } from './drivers.ts';
import { buildEyeEvents, type EyeMovements, type SawtoothWaves, type Twitches } from './eyes.ts';
import { buildLabels, type Labels } from './labels.ts';
import { buildTracks, type Tracks } from './tracks.ts';
import { buildSlowWaves, buildSpindles, buildVertexWaves, type SlowWaves, type Spindles, type VertexWaves } from './waves.ts';

export interface Score {
  config: NightConfig;
  sleeper: SleeperModel;
  /** Length of the night in whole seconds. */
  seconds: number;
  drivers: DriverRun;
  tracks: Tracks;
  slowWaves: SlowWaves;
  spindles: Spindles;
  vertexWaves: VertexWaves;
  sawtooth: SawtoothWaves;
  eyes: EyeMovements;
  twitches: Twitches;
  breaths: Breaths;
  heartbeats: Heartbeats;
  /** How far the oxygen read at a fingertip is under where it would be, in percent, at each second. */
  oxygenDips: Float32Array;
  /** Breathing that stopped or grew shallow, as a recording shows it. */
  breathing: BreathingEvents;
  /** What the sleeper is living through, which no recording shows outright. */
  dreams: Dreams;
  labels: Labels;
}

export interface ScoreOptions {
  /** An earlier score of the same night, and the second from which this one may differ from it. */
  resume?: { from: number; score: Score };
}

export function buildScore(config: NightConfig, options: ScoreOptions = {}): Score {
  // The night's parameters: as registered, but for what its conditions and substances change. Every
  // part of the score is built with them as they are at the second it is working on.
  const night = tunedFor(config.sleeper, tuningOf(config));
  const sound = night.of(structure.sound);
  const drivers = runDrivers(
    config,
    night,
    options.resume ? { resume: { from: options.resume.from, run: options.resume.score.drivers } } : {}
  );
  const seed = config.seed;

  const tracks = buildTracks(seed, drivers, night);
  // The K-complexes that sounds called up. One begins sooner after its sound than an arousal
  // would: the draw that timed the sound's effect is read on the K-complex's own, shorter scale,
  // so its start is a place fixed by the moment the sound was made.
  const called: number[] = [];
  for (let i = 0; i < drivers.sounds.count; i += 1) {
    if (drivers.sounds.columns.outcome[i] !== HEARD.kComplex) continue;
    const made = drivers.sounds.columns.at[i]!;
    night.at(Math.floor(made));
    const [soonest, latest] = sound.delay;
    const [waveSoonest, waveLatest] = sound.kComplexDelay;
    const share = clamp((drivers.sounds.columns.start[i]! - made - soonest) / (latest - soonest), 0, 1);
    called.push(made + waveSoonest + (waveLatest - waveSoonest) * share);
  }
  called.sort((a, b) => a - b);
  const slowWaves = buildSlowWaves(seed, drivers, night, called);
  const spindles = buildSpindles(seed, drivers, night, slowWaves);
  const vertexWaves = buildVertexWaves(seed, drivers, night);
  const eyeEvents = buildEyeEvents(seed, drivers, tracks, night);
  const breaths = buildBreaths(seed, drivers, night);
  const heartbeats = buildHeartbeats(seed, drivers, night, breaths);
  const oxygen = buildOxygen(drivers, breaths, night);
  const dreams = buildDreams(seed, drivers, night, config.sleeper.dreamRecall, { slowWaves, spindles });
  // The score keeps the sleeper's own numbers as they are at lights-out: what reads them later (the
  // scoring of epochs, the synthesizer) reads what does not change through a night.
  night.at(0);
  const sleeper: SleeperModel = { ...night.sleeper };
  const labels = buildLabels({ run: drivers, tracks, sleeper, slowWaves, spindles, vertexWaves, eyes: eyeEvents.movements });

  return {
    config,
    sleeper,
    seconds: drivers.seconds,
    drivers,
    tracks,
    slowWaves,
    spindles,
    vertexWaves,
    sawtooth: eyeEvents.sawtooth,
    eyes: eyeEvents.movements,
    twitches: eyeEvents.twitches,
    breaths,
    heartbeats,
    oxygenDips: oxygen.dips,
    breathing: oxygen.events,
    dreams,
    labels
  };
}
