// The page's side of the conversation with the engine. It asks, and gets a promise.
//
// The page keeps the score of the night that is open, and a view made from it: the stage of every
// epoch, the events, the body and the brain at any moment. Those are answered here, at once, with
// no message. Only signals are asked of the Worker, and they arrive without being copied.

import {
  viewNight,
  type Lens,
  type NightConfig,
  type NightView,
  type Score,
  type SignalBlock,
  type TimeRange,
  type UserEvent
} from '@remulator/engine';
import type { FileChoice, Reply, Request, Tables } from './protocol.ts';

/** The way to the engine: a Worker, or anything that stands in for one. */
export interface Port {
  post(request: Request): void;
  /** Sets the one listener for answers. */
  listen(listener: (reply: Reply) => void): void;
  close(): void;
}

export interface OpenNight {
  readonly view: NightView;
  readonly score: Score;
  /** How long the engine took to make it, in milliseconds. */
  readonly milliseconds: number;
}

export interface EngineClient {
  /** Makes a night and keeps it open. Any night open before is replaced. */
  open(config: NightConfig): Promise<OpenNight>;
  /** The open night with one more event. */
  branch(event: UserEvent): Promise<OpenNight>;
  /** What a device records over a stretch of the open night; with `sensors`, what its other sensors read too. */
  signals(lens: Lens, range: TimeRange, sensors?: boolean): Promise<SignalBlock>;
  /** The engine's fingerprint: the same on every machine that makes the same nights. */
  fingerprint(): Promise<string>;
  /**
   * What a device records over the whole of the open night, as a file. The engine is busy until it
   * is made, so it is asked of an engine kept for it alone. `onProgress` hears how far it has come.
   */
  record(lens: Lens, file: FileChoice, onProgress?: (done: number, of: number) => void): Promise<{ file: Blob; records: number }>;
  /** The tables of the open night, as CSV. */
  tables(): Promise<Tables>;
  /** The night that is open, if any. */
  readonly night: OpenNight | null;
  close(): void;
}

/** The engine could not do what was asked. */
export class EngineError extends Error {}

export function createClient(port: Port): EngineClient {
  let next = 1;
  let night: OpenNight | null = null;
  let closed = false;
  let stopped: string | null = null;
  const waiting = new Map<number, { resolve(reply: Reply): void; reject(error: Error): void }>();
  /** Who hears how far a question has come, by the question's number. */
  const hearing = new Map<number, (done: number, of: number) => void>();

  port.listen((reply) => {
    // An answer to no question: the engine itself has stopped. Everyone waiting is told, and so is whoever asks later.
    if (reply.id === -1 && reply.kind === 'failed') {
      stopped = reply.message;
      for (const asked of waiting.values()) asked.reject(new EngineError(reply.message));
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
    if (reply.kind === 'failed') asked.reject(new EngineError(reply.message));
    else asked.resolve(reply);
  });

  function ask(request: Request): Promise<Reply> {
    if (closed) return Promise.reject(new EngineError('The engine has been closed.'));
    if (stopped !== null) return Promise.reject(new EngineError(stopped));
    return new Promise((resolve, reject) => {
      waiting.set(request.id, { resolve, reject });
      port.post(request);
    });
  }

  async function made(request: Request): Promise<OpenNight> {
    const reply = await ask(request);
    if (reply.kind !== 'night') throw new EngineError('The engine answered a different question.');
    night = { view: viewNight(reply.score), score: reply.score, milliseconds: reply.milliseconds };
    return night;
  }

  return {
    open: (config) => made({ id: next++, kind: 'open', config }),
    branch: (event) => made({ id: next++, kind: 'branch', event }),
    async signals(lens, range, sensors) {
      const reply = await ask({ id: next++, kind: 'signals', lens, range, ...(sensors ? { sensors } : {}) });
      if (reply.kind !== 'signals') throw new EngineError('The engine answered a different question.');
      return reply.block;
    },
    async fingerprint() {
      const reply = await ask({ id: next++, kind: 'fingerprint' });
      if (reply.kind !== 'fingerprint') throw new EngineError('The engine answered a different question.');
      return reply.fingerprint;
    },
    async record(lens, { format, sensors }, onProgress) {
      const id = next++;
      if (onProgress) hearing.set(id, onProgress);
      const reply = await ask({ id, kind: 'record', lens, format, ...(sensors ? { sensors } : {}) });
      if (reply.kind !== 'recorded') throw new EngineError('The engine answered a different question.');
      return { file: reply.file, records: reply.records };
    },
    async tables() {
      const reply = await ask({ id: next++, kind: 'tables' });
      if (reply.kind !== 'tables') throw new EngineError('The engine answered a different question.');
      return { hypnogram: reply.hypnogram, annotations: reply.annotations, events: reply.events };
    },
    get night() {
      return night;
    },
    close() {
      closed = true;
      for (const asked of waiting.values()) asked.reject(new EngineError('The engine has been closed.'));
      waiting.clear();
      hearing.clear();
      port.close();
    }
  };
}

/** The way to an engine running in a Worker of its own. */
export function workerPort(): Port {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'engine' });
  return {
    post: (request) => worker.postMessage(request),
    listen(listener) {
      worker.onmessage = (event: MessageEvent<Reply>) => listener(event.data);
      // A Worker that fails to start or throws outside a question answers nothing: say so to everyone waiting.
      worker.onerror = (event) => listener({ id: -1, kind: 'failed', message: event.message || 'The engine stopped.' });
    },
    close: () => worker.terminate()
  };
}
