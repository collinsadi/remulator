// The Worker the engine runs in. All it does is pass messages to the host and back.

import { createHost } from './host.ts';
import type { Request } from './protocol.ts';

const scope = self as unknown as {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<Request>) => void) | null;
};
const host = createHost((reply, transfer) => scope.postMessage(reply, transfer));
scope.onmessage = (event) => host.handle(event.data);
