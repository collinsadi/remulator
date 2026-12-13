// The Worker the rat's engine runs in. All it does is pass messages to the host and back.

import { createRatHost } from './rat-host.ts';
import type { RatRequest } from './rat-protocol.ts';

const scope = self as unknown as {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<RatRequest>) => void) | null;
};
const host = createRatHost((reply, transfer) => scope.postMessage(reply, transfer));
scope.onmessage = (event) => host.handle(event.data);
