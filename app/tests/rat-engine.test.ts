import {
  createRatSignals,
  RAT_BLOCK,
  ratDay,
  ratEvidence,
  ratFile,
  ratImplantById,
  ratMarks,
  ratScoredCsv,
  ratStages,
  ratStagesCsv,
  ratTruthCsv,
  recordRat,
  scoreRat
} from '@remulator/engine/rat';
import { describe, expect, it } from 'vitest';
import { createRatClient, makeRatFile, makeRatTables, RatEngineError, type RatPort } from '../src/engine/rat-client.ts';
import { createRatHost } from '../src/engine/rat-host.ts';
import type { RatDaySetup, RatReply, RatRequest } from '../src/engine/rat-protocol.ts';

const SETUP: RatDaySetup = { seed: 4, implant: 'rat-tethered', lightsOn: '07:00' };

/**
 * A stand-in for the Worker: the real host, in this thread. Messages cross as they would between threads (copied, with
 * the listed buffers handed over), and what was handed over is noted. `hours` makes a shorter day than a page asks for.
 */
function standIn(hours = 24): { port: RatPort; transfers: ArrayBuffer[][]; requests: RatRequest[] } {
  const transfers: ArrayBuffer[][] = [];
  const requests: RatRequest[] = [];
  let listener: (reply: RatReply) => void = () => {};
  const host = createRatHost(
    (reply, transfer) => {
      transfers.push(transfer);
      const crossed = structuredClone(reply, { transfer });
      queueMicrotask(() => listener(crossed));
    },
    () => 0,
    hours
  );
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

/** The engine's own day, made directly. */
function direct(setup: RatDaySetup, hours = 24) {
  const day = ratDay(setup.seed, { hours });
  const signals = createRatSignals(day);
  const recording = recordRat(signals, ratImplantById(setup.implant));
  return { day, signals, recording, score: scoreRat(ratEvidence(signals)) };
}

describe('the page and the rat’s engine', () => {
  const engine = direct(SETUP);

  it('opens a day and is sent what it keeps of it, in one message', async () => {
    const { port, requests } = standIn();
    const { day } = await createRatClient(port).open(SETUP);
    const stages = ratStages(engine.day);
    expect(day.seconds).toBe(86_400);
    expect(day.epochSeconds).toBe(4);
    expect(Array.from(day.stages)).toEqual(Array.from(stages.stages));
    expect(Array.from(day.light)).toEqual(Array.from(stages.light));
    expect(Array.from(day.longWake)).toEqual(Array.from(stages.longWake));
    expect(Array.from(day.scored)).toEqual(Array.from(engine.score.stages));
    expect(Array.from(day.reasons)).toEqual(Array.from(engine.score.reasons));
    expect(day.implant).toMatchObject({ id: 'rat-tethered', link: 'tether', rate: 256 });
    expect(day.implant.channels.map((channel) => channel.label)).toEqual(['EEG Frontal', 'EEG Parietal', 'EMG Neck']);
    expect(requests.length).toBe(1);
  });

  it('gets a stretch as the implant records it, with its marks, every array handed over', async () => {
    const { port, transfers } = standIn();
    const client = createRatClient(port);
    await client.open(SETUP);
    // A page that is one block, and a stretch that crosses three.
    const page = await client.signals({ from: 4000, to: 4004 });
    expect(page.block.t0).toBe(4000);
    const one = engine.recording.block(1000);
    page.block.streams[0]!.data.forEach((data, c) => expect(Array.from(data)).toEqual(Array.from(one[c]!)));
    const across = await client.signals({ from: 4002, to: 4010 });
    const joined = [1000, 1001, 1002].map((index) => engine.recording.block(index));
    across.block.streams[0]!.data.forEach((data, c) => {
      const whole = new Float32Array(3 * RAT_BLOCK);
      joined.forEach((block, b) => whole.set(block[c]!, b * RAT_BLOCK));
      expect(data.length).toBe(8 * 256);
      expect(Array.from(data)).toEqual(Array.from(whole.subarray(512, 512 + 8 * 256)));
    });
    expect(across.marks).toEqual(ratMarks(engine.recording, 4002, 4010));
    expect(transfers[transfers.length - 1]!.length).toBe(3);
  });

  it('records through the implant it is given: a telemetered one has two channels and no tugs', async () => {
    const setup = { ...SETUP, implant: 'rat-telemetered' };
    const client = createRatClient(standIn().port);
    const { day } = await client.open(setup);
    expect(day.implant).toMatchObject({ id: 'rat-telemetered', link: 'radio' });
    expect(day.implant.channels.map((channel) => channel.label)).toEqual(['EEG Fr-Par', 'EMG Neck']);
    const { block, marks } = await client.signals({ from: 0, to: 86_400 / 24 });
    expect(block.streams[0]!.data.length).toBe(2);
    expect(marks.some((mark) => mark.kind === 'tug')).toBe(false);
  });

  it('says in plain words what went wrong, and goes on', async () => {
    const client = createRatClient(standIn().port);
    await expect(client.signals({ from: 0, to: 4 })).rejects.toThrow('No day is open.');
    await expect(client.open({ ...SETUP, implant: 'rat-wireless' })).rejects.toThrow('No implant "rat-wireless"');
    await expect(client.open({ ...SETUP, seed: -1 })).rejects.toBeInstanceOf(RatEngineError);
    await expect(client.open({ ...SETUP, lightsOn: '7am' })).rejects.toThrow('07:00');
    await client.open(SETUP);
    expect((await client.signals({ from: 0, to: 4 })).block.streams[0]!.data[0]!.length).toBe(RAT_BLOCK);
  });

  it('answers nothing once it is closed', async () => {
    const client = createRatClient(standIn().port);
    await client.open(SETUP);
    client.close();
    await expect(client.signals({ from: 0, to: 4 })).rejects.toThrow('closed');
  });
});

describe('a rat’s day as files', () => {
  const HOURS = 1;
  const engine = direct(SETUP, HOURS);

  it('makes the file byte for byte as the engine writes it, and says how far it has come', async () => {
    const heard: number[] = [];
    const file = await makeRatFile(SETUP, (done) => heard.push(done), standIn(HOURS).port).done;
    const written = ratFile(engine.recording, { lightsOn: 7 * 60 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    expect(bytes.length).toBe(written.bytes);
    // The day's view said as much before the file was made.
    expect((await createRatClient(standIn(HOURS).port).open(SETUP)).day.fileBytes).toBe(bytes.length);
    const expected = new Uint8Array(written.bytes);
    expected.set(written.header, 0);
    for (let index = 0, at = written.header.length; index < written.records; index += 1) {
      const record = written.record(index);
      expected.set(record, at);
      at += record.length;
    }
    expect(bytes).toEqual(expected);
    expect(heard.length).toBeGreaterThan(10);
    expect(heard).toEqual([...heard].sort((a, b) => a - b));
  });

  it('makes the tables as the engine writes them, with the lights when they are asked for', async () => {
    const setup = { ...SETUP, lightsOn: '06:30' };
    const tables = await makeRatTables(setup, standIn(HOURS).port).done;
    expect(tables.stages).toBe(ratStagesCsv(engine.day, '06:30'));
    expect(tables.truth).toBe(ratTruthCsv(engine.day));
    expect(tables.scored).toBe(ratScoredCsv(engine.score));
  });
});
