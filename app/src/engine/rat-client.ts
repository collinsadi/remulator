// The page's side of the conversation with the rat's engine. It asks, and gets a promise. It stands apart from a
// person's client, so a page with a rat on show loads nothing of a person's night.

import type { SignalBlock, TimeRange } from '@remulator/engine';
import type { RatDaySetup, RatDayView, RatMark, RatReply, RatRequest, RatTables } from './rat-protocol.ts';

/** The way to the rat's engine: a Worker, or anything that stands in for one. */
export interface RatPort {
  post(request: RatRequest): void;
  /** Sets the one listener for answers. */
  listen(listener: (reply: RatReply) => void): void;
  close(): void;
}

export interface OpenDay {
  readonly day: RatDayView;
  /** How long the engine took to make it and score it, in milliseconds. */
  readonly milliseconds: number;
}

export interface RatClient {
  /** Makes a day and keeps it open. Any day open before is replaced. */
  open(setup: RatDaySetup): Promise<OpenDay>;
  /** What the implant records over a stretch of the open day, and what a reader would mark on it. */
  signals(range: TimeRange): Promise<{ block: SignalBlock; marks: RatMark[] }>;
  /** The open day as an EDF+ file. Asked of an engine kept for it alone. `onProgress` hears how far it has come. */
  record(onProgress?: (done: number, of: number) => void): Promise<{ file: Blob; records: number }>;
  /** The open day's tables, as CSV. */
  tables(): Promise<RatTables>;
  close(): void;
}

/** The rat's engine could not do what was asked. */
export class RatEngineError extends Error {}

export function createRatClient(port: RatPort): RatClient {
  let next = 1;
  let closed = false;
  let stopped: string | null = null;
  const waiting = new Map<number, { resolve(reply: RatReply): void; reject(error: Error): void }>();
  const hearing = new Map<number, (done: number, of: number) => void>();

  port.listen((reply) => {
    // An answer to no question: the engine itself has stopped. Everyone waiting is told, and so is whoever asks later.
    if (reply.id === -1 && reply.kind === 'failed') {
      stopped = reply.message;
      for (const asked of waiting.values()) asked.reject(new RatEngineError(reply.message));
      waiting.clear();
      hearing.clear();
      return;
    }
    if (reply.kind === 'progress') {
      hearing.get(reply.id)?.(reply.done, reply.of);
      return;
    }
    const asked = waiting.get(reply.id);
    if (!asked) return;
    waiting.delete(reply.id);
    hearing.delete(reply.id);
    if (reply.kind === 'failed') asked.reject(new RatEngineError(reply.message));
    else asked.resolve(reply);
  });

  function ask(request: RatRequest): Promise<RatReply> {
    if (closed) return Promise.reject(new RatEngineError('The engine has been closed.'));
    if (stopped !== null) return Promise.reject(new RatEngineError(stopped));
    return new Promise((resolve, reject) => {
      waiting.set(request.id, { resolve, reject });
      port.post(request);
    });
  }

  /** The answer, if it is of the kind asked for. */
  async function answer<K extends RatReply['kind']>(request: RatRequest, kind: K): Promise<Extract<RatReply, { kind: K }>> {
    const reply = await ask(request);
    if (reply.kind !== kind) throw new RatEngineError('The engine answered a different question.');
    return reply as Extract<RatReply, { kind: K }>;
  }

  return {
    async open(setup) {
      const { day, milliseconds } = await answer({ id: next++, kind: 'open', setup }, 'day');
      return { day, milliseconds };
    },
    async signals(range) {
      const { block, marks } = await answer({ id: next++, kind: 'signals', range }, 'signals');
      return { block, marks };
    },
    async record(onProgress) {
      const id = next++;
      if (onProgress) hearing.set(id, onProgress);
      const { file, records } = await answer({ id, kind: 'record' }, 'recorded');
      return { file, records };
    },
    async tables() {
      const { stages, truth, scored } = await answer({ id: next++, kind: 'tables' }, 'tables');
      return { stages, truth, scored };
    },
    close() {
      closed = true;
      for (const asked of waiting.values()) asked.reject(new RatEngineError('The engine has been closed.'));
      waiting.clear();
      hearing.clear();
      port.close();
    }
  };
}

/** The way to a rat's engine running in a Worker of its own. */
export function ratWorkerPort(): RatPort {
  const worker = new Worker(new URL('./rat-worker.ts', import.meta.url), { type: 'module', name: 'rat' });
  return {
    post: (request) => worker.postMessage(request),
    listen(listener) {
      worker.onmessage = (event: MessageEvent<RatReply>) => listener(event.data);
      // A Worker that fails to start or throws outside a question answers nothing: say so to everyone waiting.
      worker.onerror = (event) => listener({ id: -1, kind: 'failed', message: event.message || 'The engine stopped.' });
    },
    close: () => worker.terminate()
  };
}

/** Something being made by an engine of its own, in a Worker of its own: the day on show stays open in the first. */
export interface Making<T> {
  /** What was made. Stopped, it fails with the engine's words for that. */
  readonly done: Promise<T>;
  /** Stops it: the engine making it is closed, and its Worker with it. */
  stop(): void;
}

function making<T>(port: RatPort, setup: RatDaySetup, ask: (engine: RatClient) => Promise<T>): Making<T> {
  const engine = createRatClient(port);
  const done = (async () => {
    try {
      await engine.open(setup);
      return await ask(engine);
    } finally {
      engine.close();
    }
  })();
  return { done, stop: () => engine.close() };
}

/** The day as the implant records it, as EDF+. The same setup makes the same day, so what is saved is the day on show. */
export function makeRatFile(
  setup: RatDaySetup,
  onProgress: (done: number, of: number) => void,
  port: RatPort = ratWorkerPort()
): Making<Blob> {
  return making(port, setup, async (engine) => (await engine.record(onProgress)).file);
}

/** The day's tables, as CSV. */
export function makeRatTables(setup: RatDaySetup, port: RatPort = ratWorkerPort()): Making<RatTables> {
  return making(port, setup, (engine) => engine.tables());
}
