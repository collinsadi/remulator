// The engine's side of the conversation: it holds the night that is open and answers questions
// about it. It knows nothing of Workers, so a test can talk to it directly.

import { createNight, fingerprint, portableScore, type EngineNight } from '@remulator/engine';
import { buffersOf, type Reply, type Request } from './protocol.ts';

export interface Host {
  handle(request: Request): void;
}

/** `post` sends an answer back, handing over the buffers listed with it. */
export function createHost(post: (reply: Reply, transfer: ArrayBuffer[]) => void, now: () => number = () => performance.now()): Host {
  let night: EngineNight | null = null;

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
    // The lens keeps what it has made, so the page is sent a copy and the copy's buffers are handed over.
    const made = night.signals(request.lens, request.range);
    const block = { t0: made.t0, streams: made.streams.map((stream) => ({ ...stream, data: stream.data.map((data) => data.slice()) })) };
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
