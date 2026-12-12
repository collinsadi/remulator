// A night's files, each made by an engine of its own in a Worker of its own: the night on show
// stays open in the first, and goes on playing. The same setup makes the same night to the last
// sample, so what is saved is the night on show.

import type { Lens, NightConfig } from '@remulator/engine';
import { createClient, workerPort, type Port } from './client';
import type { FileFormat, Tables } from './protocol';

export interface Making<T> {
  /** What was made. Stopped, it fails with the engine's words for that. */
  readonly done: Promise<T>;
  /** Stops it: the engine making it is closed, and its Worker with it. */
  stop(): void;
}

function making<T>(port: Port, config: NightConfig, ask: (engine: ReturnType<typeof createClient>) => Promise<T>): Making<T> {
  const engine = createClient(port);
  const done = (async () => {
    try {
      await engine.open(config);
      return await ask(engine);
    } finally {
      engine.close();
    }
  })();
  return { done, stop: () => engine.close() };
}

/** What a device recorded through the whole night, as EDF+ or BDF+. `onProgress` hears how far it has come. */
export function makeRecording(
  config: NightConfig,
  lens: Lens,
  format: FileFormat,
  onProgress: (done: number, of: number) => void,
  port: Port = workerPort()
): Making<Blob> {
  return making(port, config, async (engine) => (await engine.record(lens, format, onProgress)).file);
}

/** The night's tables, as CSV. */
export function makeTables(config: NightConfig, port: Port = workerPort()): Making<Tables> {
  return making(port, config, (engine) => engine.tables());
}
