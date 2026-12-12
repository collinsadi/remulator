// The engine's side of the conversation: it holds the night that is open and answers questions
// about it. It knows nothing of Workers, so a test can talk to it directly.

import {
  annotationsCsv,
  createNight,
  eventsCsv,
  fingerprint,
  portableScore,
  recordNight,
  stagesCsv,
  type EngineNight
} from '@remulator/engine';
import { buffersOf, type Reply, type Request } from './protocol.ts';

export interface Host {
  handle(request: Request): void;
}

/** Records gathered into one piece of a file before the next is begun: ten minutes of a night. The small parts are let go as each piece is made. */
const PIECE = 600;
/** How often a recording says how far it has come: a hundred times in all. */
const TELLS = 100;

/** `post` sends an answer back, handing over the buffers listed with it. */
export function createHost(post: (reply: Reply, transfer: ArrayBuffer[]) => void, now: () => number = () => performance.now()): Host {
  let night: EngineNight | null = null;

  function record(open: EngineNight, request: Extract<Request, { kind: 'record' }>): void {
    const recording = recordNight(open, request.lens, { format: request.format, ...(request.sensors ? { sensors: true } : {}) });
    const pieces: Blob[] = [new Blob([recording.header as Uint8Array<ArrayBuffer>])];
    let parts: Uint8Array<ArrayBuffer>[] = [];
    const every = Math.max(1, Math.ceil(recording.records / TELLS));
    for (let index = 0; index < recording.records; index += 1) {
      parts.push(recording.record(index) as Uint8Array<ArrayBuffer>);
      if (parts.length === PIECE) {
        pieces.push(new Blob(parts));
        parts = [];
      }
      const done = index + 1;
      if (done % every === 0 && done < recording.records) post({ id: request.id, kind: 'progress', done, of: recording.records }, []);
    }
    pieces.push(new Blob(parts));
    const file = new Blob(pieces, { type: 'application/octet-stream' });
    post({ id: request.id, kind: 'recorded', file, records: recording.records }, []);
  }

  function answer(request: Request): void {
    if (request.kind === 'open' || request.kind === 'branch') {
      const began = now();
      if (request.kind === 'open') night = createNight(request.config);
      else {
        if (!night) throw new Error('No night is open.');
        night = night.branch(request.event);
      }
      post({ id: request.id, kind: 'night', score: portableScore(night.score), milliseconds: now() - began }, []);
      return;
    }
    if (request.kind === 'fingerprint') {
      post({ id: request.id, kind: 'fingerprint', fingerprint: fingerprint() }, []);
      return;
    }
    if (!night) throw new Error('No night is open.');
    if (request.kind === 'record') {
      record(night, request);
      return;
    }
    if (request.kind === 'tables') {
      post(
        { id: request.id, kind: 'tables', hypnogram: stagesCsv(night), annotations: annotationsCsv(night), events: eventsCsv(night) },
        []
      );
      return;
    }
    // The lens keeps what it has made, so the page is sent a copy and the copy's buffers are handed over.
    const made = night.signals(request.lens, request.range);
    const others = request.sensors ? (night.sensorsFor(request.lens)?.window(request.range).streams ?? []) : [];
    const streams = [...made.streams, ...others];
    const block = { t0: made.t0, streams: streams.map((stream) => ({ ...stream, data: stream.data.map((data) => data.slice()) })) };
    post({ id: request.id, kind: 'signals', block }, buffersOf(block));
  }

  return {
    handle(request) {
      try {
        answer(request);
      } catch (error) {
        post({ id: request.id, kind: 'failed', message: error instanceof Error ? error.message : String(error) }, []);
      }
    }
  };
}
