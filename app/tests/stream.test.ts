import { createNight, decodeBlock, outcomeAt, STREAM_PROTOCOL, type Lens, type NightConfig, type PageMessage } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import type { Port } from '../src/engine/client.ts';
import { createHost } from '../src/engine/host.ts';
import {
  bridgeAddress,
  LET_THROUGH_NOTE,
  NOT_LET_THROUGH,
  NOT_LET_THROUGH_NOTE,
  notAnswered,
  startLive,
  streamNote,
  type Heard,
  type LiveState
} from '../src/engine/stream.ts';

const config: NightConfig = {
  seed: 5,
  sleeper: {
    age: 30,
    sex: 'female',
    headCircumferenceCm: 56,
    hair: { type: 'straight', style: 'loose', density: 0.5, lengthCm: 20 },
    neckCm: 34,
    bmi: 22,
    chronotypeHours: 0,
    sleepNeedHours: 8,
    dreamRecall: 0.5,
    lucidFrequency: 0.1
  },
  night: {
    bedtime: '23:00',
    alarm: '01:00',
    sleepDebtHours: 0,
    startingPosition: 'back',
    room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
  },
  conditions: [],
  substances: [],
  events: []
};
const BAND: Lens = { device: 'forehead-4', fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: config.night.room };
const ADDRESS = 'ws://127.0.0.1:5290';
const START = 2400;

/** The engine's host in this thread, standing in for its Worker. */
function standIn(): Port {
  let listener: (reply: Parameters<Parameters<Port['listen']>[0]>[0]) => void = () => {};
  const host = createHost((reply, transfer) => {
    const crossed = structuredClone(reply, { transfer });
    queueMicrotask(() => listener(crossed));
  });
  return {
    post: (request) => host.handle(structuredClone(request)),
    listen(next) {
      listener = next;
    },
    close() {}
  };
}

/** A socket that goes nowhere: the test opens it, says what the bridge says, and reads what the page sent. */
function fakeSocket() {
  const listeners: Record<string, ((event: never) => void)[]> = {};
  const sent: (string | ArrayBuffer)[] = [];
  let closed = false;
  const socket = {
    binaryType: 'blob',
    addEventListener(type: string, listener: (event: never) => void) {
      (listeners[type] ??= []).push(listener);
    },
    send(message: string | ArrayBuffer) {
      if (closed) throw new Error('Sent on a closed socket.');
      sent.push(message);
    },
    close() {
      if (closed) return;
      closed = true;
      fire('close', { reason: '' });
    }
  };
  const fire = (type: string, event: object): void => listeners[type]?.forEach((listener) => listener(event as never));
  return {
    socket: socket as unknown as WebSocket,
    sent,
    get closed() {
      return closed;
    },
    open: () => fire('open', {}),
    say: (message: object) => fire('message', { data: JSON.stringify(message) }),
    /** The bridge goes, or was never there. */
    go: () => {
      closed = true;
      fire('close', { reason: '' });
    },
    texts: () => sent.filter((one): one is string => typeof one === 'string').map((one) => JSON.parse(one) as PageMessage),
    blocks: () => sent.filter((one): one is ArrayBuffer => typeof one !== 'string').map(decodeBlock)
  };
}

/** Waits until something is so, letting promises and the stand-in's answers run. */
async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 400 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  expect(check()).toBe(true);
}

function started(options: { refused?: boolean } = {}) {
  const wire = fakeSocket();
  const states: LiveState[] = [];
  const heard: Heard[] = [];
  const live = startLive({
    address: ADDRESS,
    code: '123456',
    config,
    lens: BAND,
    start: START,
    clock: (second) => `second ${second}`,
    onState: (state) => states.push(state),
    onCue: (cue) => heard.push(cue),
    port: standIn(),
    connect: () => wire.socket,
    refused: () => Promise.resolve(options.refused ?? false)
  });
  return { wire, states, heard, live, last: () => states.at(-1)! };
}

describe('the live stream from the page', () => {
  it('says hello once the socket is open and the night made, and sends the night as the bridge asks', async () => {
    const { wire, last, live } = started();
    expect(last().status).toBe('connecting');
    wire.open();
    await until(() => wire.texts().length > 0);
    const hello = wire.texts()[0]!;
    expect(hello).toMatchObject({ type: 'hello', protocol: STREAM_PROTOCOL, code: '123456', start: START, clock: `second ${START}` });
    expect(last().status).toBe('pairing');
    wire.say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: ['Remulator-EEG (forehead-4)'] });
    wire.say({ type: 'pull', until: 2.5 });
    await until(() => last().status === 'streaming' && (last() as { sent: number }).sent >= 2.5);
    // What was sent is the night's own, to the sample.
    const own = createNight(config).signals(BAND, { from: START, to: START + 2.5 }).streams[0]!.data;
    const [block] = wire.blocks();
    expect(block!.first).toBe(0);
    block!.channels.forEach((channel, c) => expect(Array.from(channel)).toEqual(Array.from(own[c]!.subarray(0, channel.length))));
    expect(block!.channels[0]!.length).toBe(Math.ceil(2.5 * 256));
    live.stop('Stopped in the test.');
    expect(last()).toEqual({ status: 'ended', reason: 'Stopped in the test.' });
    expect(wire.texts().at(-1)).toEqual({ type: 'end', reason: 'Stopped in the test.' });
    expect(wire.closed).toBe(true);
  });

  it('plays a cue the bridge passes on, says what came of it, and streams the night with the sound', async () => {
    const { wire, heard, live, last } = started();
    wire.open();
    await until(() => wire.texts().length > 0);
    wire.say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    wire.say({ type: 'pull', until: 2 });
    await until(() => last().status === 'streaming' && (last() as { sent: number }).sent >= 2);
    wire.say({ type: 'cue', id: 'from-a-test', loudnessDb: 95 });
    wire.say({ type: 'pull', until: 4 });
    await until(() => heard.length === 1 && (last() as { sent: number }).sent >= 4);
    const cued = createNight(config).branch({ kind: 'sound', at: START + 2, loudnessDb: 95 });
    expect(heard[0]).toEqual({ id: 'from-a-test', loudnessDb: 95, at: START + 2, outcome: outcomeAt(cued, START + 2) });
    expect(wire.texts().find((one) => one.type === 'marker')).toMatchObject({ at: 2 });
    // The night the page keeps for the stream has the cue in it, and what followed it was that night's.
    expect(outcomeAt(live.view!, START + 2)).toBe(heard[0]!.outcome);
    const own = cued.signals(BAND, { from: START, to: START + 4 }).streams[0]!.data;
    const after = wire
      .blocks()
      .filter((one) => one.stream === 0)
      .at(-1)!;
    after.channels.forEach((channel, c) =>
      expect(Array.from(channel)).toEqual(Array.from(own[c]!.subarray(after.first, after.first + channel.length)))
    );
  });

  it('says nothing answered where no bridge is, and where the browser would not let the page through, says so', async () => {
    const none = started();
    none.wire.go();
    await until(() => none.last().status === 'failed');
    expect(none.last()).toEqual({ status: 'failed', message: notAnswered(ADDRESS) });
    const refused = started({ refused: true });
    refused.wire.go();
    await until(() => refused.last().status === 'failed');
    expect(refused.last()).toEqual({ status: 'failed', message: NOT_LET_THROUGH });
  });

  it('passes on the bridge refusing a wrong pairing code, and closes', async () => {
    const { wire, last } = started();
    wire.open();
    await until(() => wire.texts().length > 0);
    wire.say({ type: 'refused', message: 'That is not the pairing code the bridge printed.' });
    expect(last()).toEqual({ status: 'refused', message: 'That is not the pairing code the bridge printed.' });
    expect(wire.closed).toBe(true);
  });

  it('stops before it has begun, and nothing more is said', async () => {
    const { wire, live, last } = started();
    live.stop('Stopped.');
    expect(last()).toEqual({ status: 'ended', reason: 'Stopped.' });
    wire.open();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(wire.sent).toEqual([]);
  });

  it('knows an address the bridge can be at', () => {
    expect(bridgeAddress('ws://127.0.0.1:5290')).toBe(true);
    expect(bridgeAddress('ws://localhost:5290')).toBe(false);
    expect(bridgeAddress('wss://127.0.0.1:5290')).toBe(false);
    expect(bridgeAddress('ws://127.0.0.1')).toBe(false);
    expect(bridgeAddress('ws://user:secret@127.0.0.1:5290')).toBe(false);
    expect(bridgeAddress('not an address')).toBe(false);
  });

  it('says what the browser does in a line short enough for a phone, and in full behind it', () => {
    const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';
    const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';
    const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0';
    const notes = [streamNote(chrome, true), streamNote(safari, false), streamNote(chrome, false), streamNote(firefox, false)];
    for (const note of [...notes, NOT_LET_THROUGH_NOTE, LET_THROUGH_NOTE]) expect(note.line.length).toBeLessThanOrEqual(46);
    expect(notes.map((note) => note.more)).toEqual([
      expect.stringMatching(/served from this computer: no browser asks/),
      expect.stringMatching(/^Safari does not let/),
      expect.stringMatching(/asks whether this site may reach apps on this device/),
      expect.stringMatching(/^Firefox may ask/)
    ]);
    expect(NOT_LET_THROUGH_NOTE.more).toBe(NOT_LET_THROUGH);
  });
});
