// The command line for streaming a night to the bridge, as the Studio's Live stream does: the night
// npm run night would write, recorded by one device, sent at the device's own pace as the bridge
// asks for it, with each cue the bridge passes on played to the sleeper.

import { createInterface } from 'node:readline/promises';
import { nightSource } from '../stream/source.ts';
import { createStreamer, type StreamState } from '../stream/streamer.ts';
import { readArguments, STREAM_USAGE, UsageError, type StreamArguments } from './arguments.ts';
import { clockOf, makeNight, startOf, type MadeNight } from './making.ts';

async function askFor(question: string): Promise<string> {
  if (!process.stdin.isTTY) throw new UsageError('Missing --code: the pairing code the bridge printed.');
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await reader.question(question)).trim();
  } finally {
    reader.close();
  }
}

/** The way to the bridge, once it is open. */
function connect(address: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(address);
    socket.binaryType = 'arraybuffer';
    socket.addEventListener('open', () => resolve(socket), { once: true });
    socket.addEventListener(
      'error',
      () => reject(new RangeError(`Nothing answered at ${address}. Start the bridge first: uv run tools/bridge/bridge.py`)),
      { once: true }
    );
  });
}

async function stream(asked: StreamArguments, { night, devices, lensOf }: MadeNight): Promise<void> {
  const device = devices[0]!;
  const { bedtime } = night.config.night;
  const start = startOf(asked.from, bedtime, night.duration);
  const code = asked.code ?? (await askFor('The pairing code the bridge printed: '));
  const socket = await connect(asked.bridge);
  let shown: StreamState['status'] = 'pairing';
  // Said once the bridge has had time to hear it: a stream that has ended closes its way to the bridge.
  const close = (): void => void setTimeout(() => socket.close(), 200);

  function told(state: StreamState): void {
    if (state.status === 'streaming' && asked.seconds !== undefined && state.sent >= asked.seconds) {
      streamer.end(`Streamed for ${asked.seconds} s, as asked.`);
      return;
    }
    if (state.status === shown) return;
    shown = state.status;
    if (state.status === 'streaming') {
      console.log(`Streaming ${device.name} from ${clockOf(bedtime, start)} on the night's clock, as ${state.names.join(', ')}.`);
      console.log(`The bridge asks ${state.lead} s ahead; a cue is heard that long after it is asked for. Ctrl-C stops.`);
    } else if (state.status === 'ended') {
      console.log(state.reason);
      close();
    } else if (state.status === 'refused' || state.status === 'failed') {
      console.error(state.status === 'refused' ? `The bridge would not stream: ${state.message}` : state.message);
      process.exitCode = 1;
      close();
    }
  }

  const streamer = createStreamer({
    send: (message) => socket.send(message),
    source: nightSource(night, lensOf(device)),
    device,
    duration: night.duration,
    start,
    clock: clockOf(bedtime, start),
    code,
    onState: told,
    onCue: (cue, at, outcome) =>
      console.log(`${clockOf(bedtime, at)}: a sound of ${cue.loudnessDb} dB (${cue.id}). What came of it: ${outcome}.`)
  });
  socket.addEventListener('message', (event: MessageEvent) => {
    if (typeof event.data === 'string') streamer.receive(event.data);
  });
  socket.addEventListener('close', () => streamer.lost('The bridge closed the connection.'));
  process.once('SIGINT', () => streamer.end('Stopped at the command line.'));
}

try {
  const read = readArguments(process.argv.slice(2), 'stream');
  if (read === 'help') console.log(STREAM_USAGE);
  else await stream(read.stream!, makeNight(read));
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`${error.message}\n\n${STREAM_USAGE}`);
    process.exitCode = 2;
  } else if (error instanceof RangeError) {
    console.error(error.message);
    process.exitCode = 1;
  } else throw error;
}
