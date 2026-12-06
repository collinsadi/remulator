// The score: a whole night as data. The slow drivers, every event, and the stage of every epoch.
// It is worked out once, in well under a second, and everything else (signals for any device, the
// body the 3D shows, the scoring mode, exports) is read from it.

import { sleeperModel, type SleeperModel } from '../model/sleeper.ts';
import type { NightConfig } from '../types.ts';
import { buildBreaths, buildHeartbeats, type Breaths, type Heartbeats } from './body.ts';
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
  labels: Labels;
}

export interface ScoreOptions {
  /** An earlier score of the same night, and the second from which this one may differ from it. */
  resume?: { from: number; score: Score };
}

export function buildScore(config: NightConfig, options: ScoreOptions = {}): Score {
  const sleeper = sleeperModel(config.sleeper);
  const drivers = runDrivers(
    config,
    sleeper,
    options.resume ? { resume: { from: options.resume.from, run: options.resume.score.drivers } } : {}
  );
  const seed = config.seed;

  const tracks = buildTracks(seed, drivers);
  // The K-complexes that sounds called up.
  const called: number[] = [];
  for (let i = 0; i < drivers.sounds.count; i += 1) {
    if (drivers.sounds.columns.outcome[i] === HEARD.kComplex) called.push(drivers.sounds.columns.start[i]!);
  }
  const slowWaves = buildSlowWaves(seed, drivers, sleeper, called);
  const spindles = buildSpindles(seed, drivers, sleeper, slowWaves);
  const vertexWaves = buildVertexWaves(seed, drivers);
  const eyeEvents = buildEyeEvents(seed, drivers, tracks);
  const breaths = buildBreaths(seed, drivers);
  const heartbeats = buildHeartbeats(seed, drivers, sleeper, breaths);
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
    labels
  };
}
