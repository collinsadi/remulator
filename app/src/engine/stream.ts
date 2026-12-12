// The night streamed live to the bridge: a program on the visitor's own computer that republishes
// it as Lab Streaming Layer, for code that reads a device's streams. An engine of its own makes the
// night as it was when the stream began, so the night on show can change while the stream goes
// on, and it plays each cue the bridge passes on. The page opens the socket itself, on a press:
// a browser asks the visitor before a site may reach this computer, and does not ask for a Worker.

import {
  BRIDGE_ADDRESS,
  createStreamer,
  deviceById,
  outcomeAt,
  type CueOutcome,
  type Lens,
  type NightConfig,
  type NightView,
  type Streamer,
  type StreamState
} from '@remulator/engine';
import { createClient, workerPort, type Port } from './client.ts';

export { BRIDGE_ADDRESS };

/** A cue the bridge passed on, as it was played to the sleeper. */
export interface Heard {
  id: string;
  loudnessDb: number;
  /** The second of the night it was played at. */
  at: number;
  outcome: CueOutcome;
}

/** Where a stream stands: before the streamer's own states, the socket opening and the night being made. */
export type LiveState = { status: 'connecting' } | StreamState;

export interface LiveOptions {
  /** Where the bridge listens. */
  address: string;
  /** The pairing code the bridge printed. */
  code: string;
  config: NightConfig;
  lens: Lens;
  /** The second of the night the stream starts at: a whole number of four-second blocks. */
  start: number;
  /** The time of day at a second of the night, as "01:30:00". */
  clock(second: number): string;
  onState(state: LiveState): void;
  onCue(cue: Heard): void;
  /** Stand-ins for the engine's Worker and for the socket, in tests. */
  port?: Port;
  connect?(address: string): WebSocket;
  /** Whether this browser has been told not to let the site reach this computer. */
  refused?(): Promise<boolean>;
}

export interface LiveStream {
  /** Ends the stream, and tells the bridge why. */
  stop(reason: string): void;
  /** The night being streamed, with the cues played so far: nothing until it is made. */
  readonly view: NightView | null;
}

/** What the browser says of letting this site reach apps on this computer, where it says. */
export type Permission = 'granted' | 'prompt' | 'denied';

/** The permission's names: loopback-network from Chrome 145, local-network-access before it. */
const PERMISSIONS = ['loopback-network', 'local-network-access'];

/** Whether this browser lets the site reach apps on this computer, and its status to watch. Null where it has no such permission. */
export async function permissionOf(): Promise<PermissionStatus | null> {
  for (const name of PERMISSIONS) {
    try {
      return await navigator.permissions.query({ name } as unknown as PermissionDescriptor);
    } catch {
      // Not a permission this browser has.
    }
  }
  return null;
}

const refusedHere = async (): Promise<boolean> => (await permissionOf())?.state === 'denied';

/** A note in two parts: a line that stays in view, and the whole of it, behind a question mark. */
export interface StreamNote {
  line: string;
  more?: string;
}

/**
 * What the browser in use does as this site first reaches a program on this computer: said before
 * it happens. A copy of the site served from this computer is asked nothing.
 */
export function streamNote(agent: string, local: boolean): StreamNote {
  if (local)
    return {
      line: 'Served from this computer: nothing to allow.',
      more: 'This copy of the site is served from this computer: no browser asks before it reaches the bridge.'
    };
  // Every browser on an iPhone or iPad is Safari's engine underneath, and is held to its rules.
  const apple = /iPhone|iPad|iPod/.test(agent) || (/Safari\//.test(agent) && !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(agent));
  if (apple)
    return {
      line: 'Safari cannot reach the bridge from this site.',
      more: 'Safari does not let a site served over https reach a program on this computer, and asks nothing. Run a copy of the site on this computer and stream from there, or use Chrome, Edge or Firefox.'
    };
  if (/Firefox\//.test(agent))
    return {
      line: 'Firefox may ask first. The stream needs a yes.',
      more: 'Firefox may ask whether this site may reach apps on this device. The stream needs a yes.'
    };
  return {
    line: 'This browser will ask. The stream needs a yes.',
    more: 'As it connects, the browser asks whether this site may reach apps on this device. The stream needs a yes.'
  };
}

/** What is said when the browser would not let the page reach the bridge. */
export const NOT_LET_THROUGH =
  'This browser has been told not to let this site reach apps on this device. That is changed in the site’s settings, by the address bar, and then the stream can be started again.';

/** The same, said before anything is pressed. */
export const NOT_LET_THROUGH_NOTE: StreamNote = { line: 'This browser does not let this site through.', more: NOT_LET_THROUGH };

/** What is said where the browser has already said yes. */
export const LET_THROUGH_NOTE: StreamNote = { line: 'This browser lets this site through.' };

/** What is said when nothing answered at the bridge's address. */
export const notAnswered = (address: string): string =>
  `Nothing answered at ${address}. Check that the bridge is running on this computer, and at that address.`;

/** True for an address the bridge can be at: a WebSocket on 127.0.0.1, at a port. */
export function bridgeAddress(address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === 'ws:' && url.hostname === '127.0.0.1' && url.port !== '' && !url.username && !url.password;
  } catch {
    return false;
  }
}

const over = (state: LiveState): boolean => state.status === 'ended' || state.status === 'refused' || state.status === 'failed';

/** Starts a stream: the socket opens at once, and the night is made beside it. The stream begins when both are ready. */
export function startLive(options: LiveOptions): LiveStream {
  const { address, code, config, lens, start, onCue } = options;
  const engine = createClient(options.port ?? workerPort());
  let state: LiveState = { status: 'connecting' };
  let streamer: Streamer | null = null;
  let view: NightView | null = null;
  let socket: WebSocket | null = null;
  let opened = false;
  let duration = 0;

  const close = (): void => {
    socket?.close(1000);
    engine.close();
  };
  const set = (next: LiveState): void => {
    if (over(state)) return;
    state = next;
    options.onState(next);
    if (over(next)) close();
  };
  const fail = (message: string): void => set({ status: 'failed', message });

  /** Once the socket is open and the night made: the streamer says hello. */
  const begin = (): void => {
    if (!opened || !view || streamer || over(state) || !socket) return;
    const to = socket;
    try {
      streamer = createStreamer({
        send: (message) => to.send(message),
        source: {
          // A stream sends what the device sends: its other sensors too.
          signals: (range) => engine.signals(lens, range, true),
          async play(at, loudnessDb) {
            const made = await engine.branch({ kind: 'sound', at, loudnessDb });
            view = made.view;
            const outcome = outcomeAt(made.view, at);
            if (!outcome) throw new Error(`The night holds no sound at ${at} s.`);
            return outcome;
          }
        },
        device: deviceById(lens.device),
        duration,
        start,
        clock: options.clock(start),
        code,
        onState: set,
        onCue: (cue, at, outcome) => onCue({ id: cue.id, loudnessDb: cue.loudnessDb, at, outcome })
      });
      // The hello is said: the bridge has the pairing code to check.
      set(streamer.state);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  };

  try {
    socket = (options.connect ?? ((at: string) => new WebSocket(at)))(address);
    socket.binaryType = 'arraybuffer';
  } catch {
    socket = null;
  }
  options.onState(state);
  if (!socket) {
    fail(notAnswered(address));
    return { stop: () => undefined, view: null };
  }

  socket.addEventListener('open', () => {
    opened = true;
    begin();
  });
  socket.addEventListener('message', (event: MessageEvent) => {
    if (typeof event.data === 'string') streamer?.receive(event.data);
  });
  socket.addEventListener('close', (event: CloseEvent) => {
    if (over(state)) return;
    if (streamer) {
      streamer.lost(event.reason || 'The bridge stopped.');
      return;
    }
    if (opened) {
      fail('The bridge closed the connection before the night was ready.');
      return;
    }
    // A refusal by the browser and a port where nothing listens look the same to the page: the browser's permission tells them apart.
    void (options.refused ?? refusedHere)().then(
      (refused) => fail(refused ? NOT_LET_THROUGH : notAnswered(address)),
      () => fail(notAnswered(address))
    );
  });

  engine.open(config).then(
    (night) => {
      view = night.view;
      duration = night.view.duration;
      begin();
    },
    (error: unknown) => fail(`The night could not be made: ${error instanceof Error ? error.message : String(error)}`)
  );

  return {
    stop(reason) {
      if (streamer) streamer.end(reason);
      else set({ status: 'ended', reason });
    },
    get view() {
      return view;
    }
  };
}
