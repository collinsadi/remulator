import { describe, expect, it } from 'vitest';
import { deviceById } from '../src/devices.ts';
import { createNight, type EngineNight } from '../src/night.ts';
import {
  decodeBlock,
  encodeBlock,
  readBridgeMessage,
  sameStream,
  STREAM_PROTOCOL,
  streamsOf,
  type StreamDescription
} from '../src/stream/protocol.ts';
import { nightSource, outcomeAt } from '../src/stream/source.ts';
import { createStreamer, type StreamState } from '../src/stream/streamer.ts';
import type { Lens } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

const config = ordinaryNight(4);
const night = createNight(config);
const lensOf = (device: string): Lens => ({
  device,
  fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 },
  room: config.night.room
});

/** Lets every promise the streamer is waiting on settle. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** A bridge in a test: it hears what the streamer says, and says what it is told to. */
function bridgeFor(device: string, start: number, of: EngineNight = night) {
  const said: (string | ArrayBuffer)[] = [];
  const states: StreamState[] = [];
  const source = nightSource(of, lensOf(device));
  const streamer = createStreamer({
    send: (message) => said.push(message),
    source,
    device: deviceById(device),
    duration: of.duration,
    start,
    clock: '00:00',
    code: '482913',
    onState: (state) => states.push(state)
  });
  const say = (message: object): void => streamer.receive(JSON.stringify(message));
  const texts = (): Record<string, unknown>[] =>
    said.filter((one): one is string => typeof one === 'string').map((one) => JSON.parse(one) as Record<string, unknown>);
  const blocks = () => said.filter((one): one is ArrayBuffer => one instanceof ArrayBuffer).map(decodeBlock);
  return { said, states, source, streamer, say, texts, blocks };
}

/** Each stream's samples as streamed, joined in order; every block must follow the one before. */
function joined(streams: StreamDescription[], blocks: ReturnType<typeof decodeBlock>[]): Float32Array[][] {
  return streams.map((stream, s) => {
    const mine = blocks.filter((block) => block.stream === s);
    let next = 0;
    for (const block of mine) {
      expect(block.first).toBe(next);
      next += block.channels[0]!.length;
    }
    return stream.channels.map((_, c) => {
      const all = new Float32Array(next);
      let at = 0;
      for (const block of mine) {
        all.set(block.channels[c]!, at);
        at += block.channels[c]!.length;
      }
      return all;
    });
  });
}

/** The second of the first epoch of a stage after an hour of the night, on a four-second block. */
function firstOf(stage: string): number {
  const stages = night.timeline().stages;
  const epoch = stages.findIndex((one, i) => i >= 120 && one === stage && stages[i + 1] === stage && stages[i + 2] === stage);
  return Math.floor((epoch * 30) / 4) * 4;
}

describe('the streams of a device', () => {
  it('are the channels the engine hands over together, named for what they record', () => {
    const forehead = streamsOf(deviceById('forehead-4'));
    expect(forehead).toEqual([
      {
        name: 'EEG',
        type: 'EEG',
        kind: 'head',
        rate: 256,
        unit: 'uV',
        channels: ['TP9', 'AF7', 'AF8', 'TP10'].map((label) => ({ label, unit: 'uV', type: 'EEG' }))
      },
      // Then its other sensors, a stream for each of the band's own: motion, light and the battery.
      {
        name: 'Motion',
        type: 'Motion',
        kind: 'motion',
        rate: 52,
        unit: '',
        channels: [
          ...['X', 'Y', 'Z'].map((axis) => ({ label: `ACC ${axis}`, unit: 'g', type: 'ACC' })),
          ...['X', 'Y', 'Z'].map((axis) => ({ label: `GYRO ${axis}`, unit: 'deg/s', type: 'GYRO' }))
        ]
      },
      { name: 'Optics', type: 'PPG', kind: 'optics', rate: 64, unit: 'a.u.', channels: expect.any(Array) },
      {
        name: 'Battery',
        type: 'Battery',
        kind: 'battery',
        rate: 1,
        unit: '%',
        channels: [{ label: 'Battery', unit: '%', type: 'Battery' }]
      }
    ]);
    expect(forehead[2]!.channels.map((channel) => channel.label).slice(0, 4)).toEqual(['LO 730', 'RO 730', 'LO 850', 'RO 850']);
    expect(forehead[2]!.channels.every((channel) => channel.type === 'PPG' && channel.unit === 'a.u.')).toBe(true);
    expect(forehead[2]!.channels).toHaveLength(16);
    const lab = deviceById('psg');
    const streams = streamsOf(lab);
    // In the order, and with the rates and units, of the streams the engine hands over.
    const block = night.signals(lensOf('psg'), { from: 3600, to: 3604 });
    expect(block.streams.length).toBe(streams.length);
    block.streams.forEach((one, i) => {
      expect(sameStream(one, streams[i]!)).toBe(true);
      expect(one.channels).toEqual(streams[i]!.channels.map((channel) => channel.label));
    });
    expect(new Set(streams.map((stream) => stream.name)).size).toBe(streams.length);
    // A channel that listens beside an eye records the eyes.
    const eeg = streams.find((stream) => stream.name === 'EEG')!;
    for (const channel of eeg.channels) expect(channel.type).toBe(/E[12]/.test(channel.label) ? 'EOG' : 'EEG');
    expect(eeg.channels.some((channel) => channel.type === 'EOG')).toBe(true);
    expect(streams.reduce((sum, stream) => sum + stream.channels.length, 0)).toBe(lab.channels.length);
  });
});

describe('a block of samples', () => {
  it('goes as its header and then each sample, every channel of it, as little-endian floats', () => {
    const data = [new Float32Array([1, 2, 3]), new Float32Array([4, 5, 6])];
    const buffer = encodeBlock(2, 10, data, 1, 3);
    expect(buffer.byteLength).toBe(16 + 4 * 2 * 2);
    const view = new DataView(buffer);
    expect([view.getUint8(0), view.getUint8(1), view.getUint16(2, true), view.getUint32(4, true), view.getFloat64(8, true)]).toEqual([
      1, 2, 2, 2, 10
    ]);
    expect([16, 20, 24, 28].map((at) => view.getFloat32(at, true))).toEqual([2, 5, 3, 6]);
    expect(decodeBlock(buffer)).toEqual({ stream: 2, first: 10, channels: [new Float32Array([2, 3]), new Float32Array([5, 6])] });
  });

  it('is refused when its length is not that of its samples', () => {
    const buffer = encodeBlock(0, 0, [new Float32Array([1, 2])], 0, 2);
    expect(() => decodeBlock(buffer.slice(0, buffer.byteLength - 4))).toThrow(RangeError);
    expect(() => decodeBlock(new ArrayBuffer(8))).toThrow(RangeError);
  });
});

describe('what the bridge says', () => {
  it('is read when it is whole, passed over when it is new, and refused when it is broken', () => {
    expect(readBridgeMessage('{"type":"pull","until":1.5}')).toEqual({ type: 'pull', until: 1.5 });
    expect(readBridgeMessage('{"type":"cue","id":"a","loudnessDb":60}')).toEqual({ type: 'cue', id: 'a', loudnessDb: 60 });
    expect(readBridgeMessage('{"type":"welcome","protocol":1,"bridge":"b","lead":0.25,"names":["x"]}')).toMatchObject({
      type: 'welcome'
    });
    expect(readBridgeMessage('{"type":"refused","message":"no"}')).toEqual({ type: 'refused', message: 'no' });
    expect(readBridgeMessage('{"type":"weather","sky":"clear"}')).toBeNull();
    for (const broken of [
      'not json',
      '[]',
      '{"until":1}',
      '{"type":"pull","until":-1}',
      '{"type":"pull","until":"soon"}',
      '{"type":"cue","id":"a","loudnessDb":200}',
      '{"type":"welcome","protocol":1,"bridge":"b","lead":0,"names":[]}'
    ])
      expect(() => readBridgeMessage(broken), broken).toThrow(RangeError);
  });
});

describe('a stream', () => {
  it('says hello first, with the pairing code, the device, its streams and where it starts', () => {
    const { texts, blocks } = bridgeFor('forehead-4', 3600);
    expect(texts()).toEqual([
      {
        type: 'hello',
        protocol: STREAM_PROTOCOL,
        code: '482913',
        device: { id: 'forehead-4', name: 'Forehead band, 4 channels', layoutAs: { maker: 'InteraXon', product: 'Muse S Athena' } },
        streams: streamsOf(deviceById('forehead-4')),
        start: 3600,
        clock: '00:00'
      }
    ]);
    expect(blocks()).toEqual([]);
  });

  it("sends, a pull at a time, the night's own samples, every stream at its own rate, none twice and none left out", async () => {
    const { say, blocks, streamer } = bridgeFor('psg', 3600);
    say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    for (const until of [0.3, 0.71, 0.71, 1.5, 3.33, 6]) {
      say({ type: 'pull', until });
      await settle();
    }
    expect(streamer.state).toMatchObject({ status: 'streaming', sent: 6 });
    const streams = streamsOf(deviceById('psg'));
    const streamed = joined(streams, blocks());
    const whole = night.signals(lensOf('psg'), { from: 3600, to: 3606 });
    streams.forEach((stream, s) => {
      const own = whole.streams.find((one) => sameStream(one, stream))!;
      expect(streamed[s]![0]!.length, stream.name).toBe(6 * stream.rate);
      stream.channels.forEach((_, c) => expect(streamed[s]![c], `${stream.name} ${c}`).toEqual(own.data[c]));
    });
  });

  it('sends a band’s other sensors as the band does: each of its streams at its own rate, to the sample', async () => {
    const { say, blocks, streamer } = bridgeFor('forehead-4', 3600);
    say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    for (const until of [0.4, 2.02, 6]) {
      say({ type: 'pull', until });
      await settle();
    }
    expect(streamer.state).toMatchObject({ status: 'streaming', sent: 6 });
    const streams = streamsOf(deviceById('forehead-4'));
    const streamed = joined(streams, blocks());
    const whole = night.sensorsFor(lensOf('forehead-4'))!.window({ from: 3600, to: 3606 });
    streams.slice(1).forEach((stream, i) => {
      const own = whole.streams.find((one) => sameStream(one, stream))!;
      expect(streamed[i + 1]![0]!.length, stream.name).toBe(6 * stream.rate);
      stream.channels.forEach((_, c) => expect(streamed[i + 1]![c], `${stream.name} ${c}`).toEqual(own.data[c]));
    });
  });

  it('plays a cue at the first whole second not yet sent, and sends the branch of the night from there on', async () => {
    const start = firstOf('N2');
    const { say, blocks, texts, source } = bridgeFor('forehead-4', start);
    say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    say({ type: 'pull', until: 1 });
    await settle();
    say({ type: 'cue', id: 'first', loudnessDb: 70 });
    await settle();
    say({ type: 'pull', until: 3 });
    await settle();

    const branched = night.branch({ kind: 'sound', at: start + 1, loudnessDb: 70 });
    const outcome = outcomeAt(branched, start + 1);
    expect(outcome).not.toBeNull();
    const marker = texts().find((one) => one.type === 'marker')!;
    expect(marker.at).toBe(1);
    expect(JSON.parse(marker.text as string)).toEqual({ cue: 'sound', id: 'first', loudnessDb: 70, at: start + 1, outcome });
    expect(source.night.events({ from: start, to: start + 3 }, ['cue']).length).toBe(1);

    const [eeg] = joined(streamsOf(deviceById('forehead-4')), blocks());
    const before = night.signals(lensOf('forehead-4'), { from: start, to: start + 1 }).streams[0]!.data;
    const after = branched.signals(lensOf('forehead-4'), { from: start + 1, to: start + 3 }).streams[0]!.data;
    eeg!.forEach((channel, c) => {
      expect(channel.subarray(0, 256)).toEqual(before[c]);
      expect(channel.subarray(256)).toEqual(after[c]);
    });
  });

  it('plays a cue asked for in the middle of a second at the next whole second, which was not yet sent', async () => {
    const start = firstOf('N2');
    const { say, blocks, texts } = bridgeFor('forehead-4', start);
    say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    say({ type: 'pull', until: 1.3 });
    await settle();
    say({ type: 'cue', id: 'later', loudnessDb: 95 });
    say({ type: 'pull', until: 3 });
    await settle();
    const marker = texts().find((one) => one.type === 'marker')!;
    expect(marker.at).toBe(2);
    expect(JSON.parse(marker.text as string)).toMatchObject({ id: 'later', at: start + 2 });
    // What was sent, and what followed, is the night with the sound: its second and those before it are as they were.
    const [eeg] = joined(streamsOf(deviceById('forehead-4')), blocks());
    const cued = night.branch({ kind: 'sound', at: start + 2, loudnessDb: 95 });
    const own = cued.signals(lensOf('forehead-4'), { from: start, to: start + 3 }).streams[0]!.data;
    eeg!.forEach((channel, c) => expect(channel).toEqual(own[c]));
  });

  it('ends when the night does, and says so', async () => {
    const start = Math.floor((night.duration - 6) / 4) * 4;
    const { say, texts, blocks, streamer } = bridgeFor('forehead-4', start);
    say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    say({ type: 'pull', until: 100 });
    await settle();
    const eeg = blocks().filter((block) => block.stream === 0);
    expect(eeg.reduce((sum, block) => sum + block.channels[0]!.length, 0)).toBe(Math.ceil((night.duration - start) * 256));
    expect(texts().at(-1)).toEqual({ type: 'end', reason: 'The night is over.' });
    expect(streamer.state).toEqual({ status: 'ended', reason: 'The night is over.' });
  });

  it('stops at a refusal, at another version of the protocol and at what it cannot read, and waits for a welcome', async () => {
    const refused = bridgeFor('forehead-4', 0);
    refused.say({ type: 'pull', until: 1 });
    await settle();
    expect(refused.blocks()).toEqual([]);
    refused.say({ type: 'refused', message: 'That is not the pairing code.' });
    expect(refused.streamer.state).toEqual({ status: 'refused', message: 'That is not the pairing code.' });
    refused.say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    expect(refused.streamer.state.status).toBe('refused');

    const newer = bridgeFor('forehead-4', 0);
    newer.say({ type: 'welcome', protocol: STREAM_PROTOCOL + 1, bridge: 'test', lead: 0.25, names: [] });
    expect(newer.streamer.state.status).toBe('failed');
    expect(newer.texts().at(-1)).toMatchObject({ type: 'end' });

    const garbled = bridgeFor('forehead-4', 0);
    garbled.say({ type: 'welcome', protocol: STREAM_PROTOCOL, bridge: 'test', lead: 0.25, names: [] });
    garbled.say({ type: 'weather', sky: 'clear' });
    expect(garbled.streamer.state.status).toBe('streaming');
    garbled.streamer.receive('{"type":"pull","until":"soon"}');
    expect(garbled.streamer.state.status).toBe('failed');

    expect(() => bridgeFor('forehead-4', 3601)).toThrow(RangeError);
  });
});
