import { createNight, type Lens, type NightConfig } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { createClient, EngineError, type Port } from '../src/engine/client.ts';
import { createHost } from '../src/engine/host.ts';
import type { Reply, Request } from '../src/engine/protocol.ts';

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
const LAB: Lens = { device: 'psg', fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: config.night.room };

/**
 * A stand-in for the Worker: the real host, in this thread. Messages cross as they would between
 * threads (copied, with the listed buffers handed over), and what was handed over is noted.
 */
function standIn(): { port: Port; transfers: ArrayBuffer[][]; requests: Request[] } {
  const transfers: ArrayBuffer[][] = [];
  const requests: Request[] = [];
  let listener: (reply: Reply) => void = () => {};
  const host = createHost((reply, transfer) => {
    transfers.push(transfer);
    const crossed = structuredClone(reply, { transfer });
    queueMicrotask(() => listener(crossed));
  });
  return {
    transfers,
    requests,
    port: {
      post(request) {
        requests.push(request);
        host.handle(structuredClone(request));
      },
      listen(next) {
        listener = next;
      },
      close() {}
    }
  };
}

describe('the page and the engine', () => {
  it('opens a night and keeps a view of it that needs no message', async () => {
    const { port, requests } = standIn();
    const client = createClient(port);
    const night = await client.open(config);
    expect(night.view.duration).toBe(7200);
    expect(night.view.timeline().stages.length).toBe(240);
    expect(client.night).toBe(night);
    // The same answers as the engine gives when asked directly.
    const direct = createNight(config);
    expect(night.view.timeline().stages).toEqual(direct.timeline().stages);
    expect(night.view.body(3000.5)).toEqual(direct.body(3000.5));
    expect(Array.from(night.view.brain(3000.5).slow)).toEqual(Array.from(direct.brain(3000.5).slow));
    expect(night.view.events({ from: 0, to: 7200 }).length).toBe(direct.events({ from: 0, to: 7200 }).length);
    // All of that took one message.
    expect(requests.length).toBe(1);
    // The saved states stay with the engine: they are most of a score's size and only a branch needs them.
    expect(night.score.drivers.checkpoints.length).toBe(0);
  });

  it('gets signals without copying them: every array is handed over', async () => {
    const { port, transfers } = standIn();
    const client = createClient(port);
    await client.open(config);
    const block = await client.signals(LAB, { from: 3600, to: 3630 });
    const direct = createNight(config).signals(LAB, { from: 3600, to: 3630 });
    expect(block.streams.map((stream) => stream.name)).toEqual(direct.streams.map((stream) => stream.name));
    block.streams.forEach((stream, s) =>
      stream.data.forEach((data, c) => expect(Array.from(data)).toEqual(Array.from(direct.streams[s]!.data[c]!)))
    );
    const arrays = block.streams.reduce((count, stream) => count + stream.data.length, 0);
    expect(arrays).toBe(19);
    expect(transfers[transfers.length - 1]!.length).toBe(arrays);
    // Asked again, the same stretch comes back the same: the engine kept its own copy.
    const again = await client.signals(LAB, { from: 3600, to: 3630 });
    expect(Array.from(again.streams[0]!.data[0]!)).toEqual(Array.from(block.streams[0]!.data[0]!));
  });

  it('branches the night, and the view follows', async () => {
    const client = createClient(standIn().port);
    const before = await client.open(config);
    const after = await client.branch({ kind: 'awakening', at: 4000.2 });
    expect(after.view.config.events.length).toBe(1);
    expect(after.view.timeline().stages.slice(0, 130)).toEqual(before.view.timeline().stages.slice(0, 130));
    expect(after.view.body(4010).stage).toBe('W');
    expect(client.night).toBe(after);
    expect(after.view.events({ from: 0, to: 7200 }, ['cue']).length).toBe(1);
  });

  it('says in plain words what went wrong, and goes on', async () => {
    const client = createClient(standIn().port);
    await expect(client.signals(LAB, { from: 0, to: 10 })).rejects.toThrow('No night is open.');
    await client.open(config);
    await expect(client.signals({ ...LAB, device: 'nothing' }, { from: 0, to: 10 })).rejects.toBeInstanceOf(EngineError);
    expect((await client.signals(LAB, { from: 0, to: 10 })).streams.length).toBeGreaterThan(0);
  });

  it('answers nothing once it is closed', async () => {
    const client = createClient(standIn().port);
    await client.open(config);
    client.close();
    await expect(client.signals(LAB, { from: 0, to: 10 })).rejects.toThrow('closed');
  });
});
