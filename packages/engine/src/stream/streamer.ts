// The page's side of a stream to the bridge, and the command line's: it says hello, answers each
// pull with the samples asked for, and plays each cue to the sleeper at the first whole second of
// the night it has not yet sent, so that nothing sent is ever made again. The same code runs in the
// page, with the engine in its Worker, and in Node, with the engine at hand. It keeps no clock:
// the bridge keeps time, and a hidden page still answers it.

import type { Device } from '../lens/device.ts';
import type { SignalBlock, TimeRange } from '../types.ts';
import {
  cueMarker,
  deviceDescription,
  encodeBlock,
  readBridgeMessage,
  sameStream,
  STREAM_PROTOCOL,
  streamsOf,
  type CueOutcome,
  type CueRequest,
  type PageMessage
} from './protocol.ts';

/** Where the samples come from, and who plays a cue. */
export interface StreamSource {
  /** What the device records over a stretch of the night. */
  signals(range: TimeRange): Promise<SignalBlock>;
  /** Plays a sound to the sleeper at a second of the night, and says what came of it. Nothing before that second changes. */
  play(at: number, loudnessDb: number): Promise<CueOutcome>;
}

export type StreamState =
  /** The hello is said, and the bridge has not answered yet. */
  | { status: 'pairing' }
  /** `sent` is how far into the stream every stream has been sent, in seconds; `cues` how many have been played. */
  | { status: 'streaming'; bridge: string; names: readonly string[]; lead: number; sent: number; cues: number }
  | { status: 'ended'; reason: string }
  /** The bridge would not stream: a wrong pairing code, most often. */
  | { status: 'refused'; message: string }
  | { status: 'failed'; message: string };

export interface StreamOptions {
  /** How a message reaches the bridge. */
  send(message: string | ArrayBuffer): void;
  source: StreamSource;
  device: Device;
  /** How long the night is, in seconds. */
  duration: number;
  /** The second of the night the stream starts at: a whole number of four-second blocks, on which every rate has a sample. */
  start: number;
  /** The time of day on the night's clock at the start, as "01:30:00", for the bridge to show. */
  clock: string;
  /** The pairing code the bridge printed. */
  code: string;
  /** Hears each change of state. */
  onState?(state: StreamState): void;
  /** Hears each cue played: when in the night, and what came of it. */
  onCue?(cue: CueRequest, at: number, outcome: CueOutcome): void;
}

export interface Streamer {
  /** Hands over a text message from the bridge. */
  receive(text: string): void;
  /** Ends the stream, and says why to the bridge. Nothing is sent after it. */
  end(reason: string): void;
  /** The way to the bridge is gone: nothing more can be said. */
  lost(reason: string): void;
  readonly state: StreamState;
}

/** The most one answer holds, in seconds of samples: a bridge asks for a little at a time, and one that asks for more is answered a little at a time. */
const MOST_AT_ONCE = 8;

const over = (state: StreamState): boolean => state.status === 'ended' || state.status === 'refused' || state.status === 'failed';

export function createStreamer(options: StreamOptions): Streamer {
  const { send, source, device, duration, start, onState, onCue } = options;
  if (!(start >= 0 && start < duration && Number.isInteger(start / 4))) {
    throw new RangeError(`A stream starts on a whole number of four-second blocks inside the night, not at ${start} s.`);
  }
  const streams = streamsOf(device);
  // How many samples of each stream have been sent, and how many there are before the night ends.
  const sent = streams.map(() => 0);
  const total = streams.map((stream) => Math.ceil((duration - start) * stream.rate - 1e-9));
  const firstOf = streams.map((stream) => start * stream.rate);

  let state: StreamState = { status: 'pairing' };
  const set = (next: StreamState): void => {
    state = next;
    onState?.(next);
  };
  const say = (message: PageMessage): void => send(JSON.stringify(message));
  /** How far every stream has been sent, and how far any has, in seconds. */
  const sentAll = (): number => Math.min(...streams.map((stream, i) => sent[i]! / stream.rate));
  const sentAny = (): number => Math.max(...streams.map((stream, i) => sent[i]! / stream.rate));
  const streaming = (change: Partial<Extract<StreamState, { status: 'streaming' }>>): void => {
    if (state.status === 'streaming') set({ ...state, sent: sentAll(), ...change });
  };

  let wanted = 0;
  const cues: CueRequest[] = [];
  let busy = false;

  function finish(status: 'ended' | 'failed', reason: string, tell: boolean): void {
    if (over(state)) return;
    if (tell) say({ type: 'end', reason });
    set(status === 'ended' ? { status, reason } : { status, message: reason });
  }

  /** Sends what the bridge has asked for and not yet had, a stretch at a time. False when there is nothing to send. */
  async function answer(): Promise<boolean> {
    const until = Math.min(wanted, sentAll() + MOST_AT_ONCE);
    const targets = streams.map((stream, i) => Math.min(total[i]!, Math.max(sent[i]!, Math.ceil(until * stream.rate - 1e-9))));
    const behind = streams.map((_, i) => targets[i]! > sent[i]!);
    if (!behind.some(Boolean)) return false;
    // One stretch of the night holds what every stream lacks. Its ends sit half a sample from the
    // samples wanted, so that no rounding can take one sample too many or too few.
    let from = Infinity;
    let to = 0;
    streams.forEach((stream, i) => {
      if (!behind[i]) return;
      from = Math.min(from, start + (sent[i]! - 0.5) / stream.rate);
      to = Math.max(to, start + (targets[i]! - 0.5) / stream.rate);
    });
    from = Math.max(0, from);
    const block = await source.signals({ from, to });
    if (state.status !== 'streaming') return false;
    streams.forEach((stream, i) => {
      if (!behind[i]) return;
      const found = block.streams.find((one) => sameStream(one, stream));
      // The engine hands over a stream from the first sample at or after `from`.
      const first = Math.max(0, Math.ceil(from * stream.rate));
      const lo = firstOf[i]! + sent[i]! - first;
      const hi = firstOf[i]! + targets[i]! - first;
      if (!found || lo < 0 || found.data.some((channel) => channel.length < hi)) {
        throw new Error(`The engine did not give the ${stream.name} stream's samples ${sent[i]} to ${targets[i]}.`);
      }
      send(encodeBlock(i, sent[i]!, found.data, lo, hi));
      sent[i] = targets[i]!;
    });
    streaming({});
    if (streams.every((_, i) => sent[i]! >= total[i]!)) {
      finish('ended', 'The night is over.', true);
      return false;
    }
    return true;
  }

  async function play(cue: CueRequest): Promise<void> {
    // The night hears a sound by the second: a sound changes the night from the start of the second
    // it falls in. So it is played at the first whole second not yet sent, and what was sent stays
    // as it was.
    const at = Math.ceil(start + sentAny() - 1e-9);
    if (at >= duration) return;
    const outcome = await source.play(at, cue.loudnessDb);
    if (state.status !== 'streaming') return;
    onCue?.(cue, at, outcome);
    say({ type: 'marker', at: at - start, text: cueMarker(cue, at, outcome) });
    streaming({ cues: state.cues + 1 });
  }

  /** Does what is asked, one thing at a time: a cue first, then samples. */
  async function work(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      while (state.status === 'streaming') {
        const cue = cues.shift();
        if (cue) await play(cue);
        else if (!(await answer())) break;
      }
    } catch (error) {
      finish('failed', error instanceof Error ? error.message : String(error), true);
    } finally {
      busy = false;
    }
  }

  say({
    type: 'hello',
    protocol: STREAM_PROTOCOL,
    code: options.code,
    device: deviceDescription(device),
    streams,
    start,
    clock: options.clock
  });

  return {
    receive(text) {
      if (over(state)) return;
      let message;
      try {
        message = readBridgeMessage(text);
      } catch (error) {
        finish('failed', error instanceof Error ? error.message : String(error), true);
        return;
      }
      if (!message) return;
      if (message.type === 'refused') {
        set({ status: 'refused', message: message.message });
      } else if (message.type === 'welcome') {
        if (state.status !== 'pairing') return;
        if (message.protocol !== STREAM_PROTOCOL) {
          finish(
            'failed',
            `The bridge speaks version ${message.protocol} of the stream's protocol, and this page version ${STREAM_PROTOCOL}. Get the bridge again from the same place as this page.`,
            true
          );
          return;
        }
        set({ status: 'streaming', bridge: message.bridge, names: message.names, lead: message.lead, sent: 0, cues: 0 });
      } else if (state.status === 'streaming') {
        if (message.type === 'pull') wanted = Math.max(wanted, message.until);
        else cues.push({ id: message.id, loudnessDb: message.loudnessDb });
        void work();
      }
    },
    end: (reason) => finish('ended', reason, true),
    lost: (reason) => finish('ended', reason, false),
    get state() {
      return state;
    }
  };
}
