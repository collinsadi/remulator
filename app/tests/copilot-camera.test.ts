import { describe, expect, it } from 'vitest';
import type { ToolOutcome } from '../src/copilot/loop.ts';
import { TURN, cameraTool } from '../src/copilot/tools/camera.ts';
import type { World } from '../src/copilot/tutor.ts';
import { firstSetup } from '../src/session/setup.ts';
import { VIEWS, type Orbit, type Room, type View } from '../src/stage/framing.ts';

let room: Room = 'bedroom';
// Why the camera cannot be moved now, if it cannot; and where it was put, and how it was turned.
let held: string | null = null;
const framed: { view: View; by: Orbit }[] = [];
const world: World = {
  night: () => null,
  setup: () => firstSetup(),
  lightsOut: () => '23:00',
  playhead: () => 0,
  seek: () => undefined,
  setSpeed: () => undefined,
  act: () => false,
  offers: () => false,
  phase: () => 'night',
  camera: () => ({ room, view: VIEWS[room][0] }),
  frame: (view, by) => held ?? void framed.push({ view, by }),
  hidden: () => new Set(),
  mystery: () => false,
  graded: () => null,
  past: () => [],
  signals: () => Promise.reject(new Error('not asked for'))
};
const tool = cameraTool(world);
const move = (place: string, round_deg: unknown = 0, up_deg: unknown = 0, nearer: unknown = 1): Promise<ToolOutcome> =>
  Promise.resolve(tool.run({ place, round_deg, up_deg, nearer }));
const said = async (outcome: Promise<ToolOutcome>): Promise<Record<string, unknown>> => {
  const made = await outcome;
  if (made.kind !== 'result') throw new Error(JSON.stringify(made));
  return JSON.parse(made.content) as Record<string, unknown>;
};

describe('the Copilot moving the camera', () => {
  it('knows every place of both rooms, by what each looks at, and is the same text each time it is made', () => {
    const input = tool.spec.input as { properties: { place: { enum: string[] } } };
    expect(input.properties.place.enum).toEqual([...VIEWS.studio, ...VIEWS.bedroom]);
    expect(tool.spec.description).toContain(
      'The places in the fitting room: seated (at the head and shoulders), eyes (at the eyes), side (at the side of the head). In the bedroom: bed (at the whole bed), face (at the face), shoulder (over the shoulder).'
    );
    expect(JSON.stringify(cameraTool(world).spec)).toBe(JSON.stringify(tool.spec));
  });

  it('puts the camera at a place of the room on show, as the place frames it, and turns it from there as asked', async () => {
    framed.length = 0;
    expect(await said(move('face'))).toEqual({ place: 'face', looking: 'at the face', done: true });
    expect(await said(move('shoulder', -30, 15, 1.5))).toEqual({
      place: 'shoulder',
      looking: 'over the shoulder',
      done: true,
      turned: { round_deg: -30, up_deg: 15, nearer: 1.5 },
      limits: 'It stops at the limits of its place: a turn past them goes only as far as they allow.'
    });
    expect(framed).toEqual([
      { view: 'face', by: { round: 0, high: 0, near: 1 } },
      { view: 'shoulder', by: { round: -30, high: 15, near: 1.5 } }
    ]);
  });

  it('keeps to the places of the room on show, and says which they are', async () => {
    framed.length = 0;
    room = 'studio';
    expect(await move('face')).toEqual({
      kind: 'invalid',
      reason:
        'face is a place in the bedroom, and the fitting room is on show. Its places: seated (at the head and shoulders), eyes (at the eyes), side (at the side of the head).'
    });
    expect(await said(move('eyes'))).toMatchObject({ place: 'eyes', done: true });
    room = 'bedroom';
    expect(await move('kitchen')).toEqual({ kind: 'invalid', reason: 'place must be one of seated, eyes, side, bed, face, shoulder.' });
    expect(framed.map((one) => one.view)).toEqual(['eyes']);
  });

  it('keeps a turn to what one call may ask, and the numbers to numbers', async () => {
    framed.length = 0;
    expect(await move('bed', TURN.round + 1)).toMatchObject({ kind: 'invalid', reason: 'round_deg must be a number from -180 to 180.' });
    expect(await move('bed', 0, -91)).toMatchObject({ kind: 'invalid', reason: 'up_deg must be a number from -90 to 90.' });
    expect(await move('bed', 0, 0, 0)).toMatchObject({ kind: 'invalid', reason: 'nearer must be a number from 0.25 to 4.' });
    expect(await move('bed', '30')).toMatchObject({ kind: 'invalid' });
    expect(await move('bed', Number.NaN)).toMatchObject({ kind: 'invalid' });
    expect(await tool.run('bed')).toMatchObject({ kind: 'invalid' });
    expect(framed).toEqual([]);
  });

  it('says so when no one is there to be looked at yet, and moves nothing', async () => {
    framed.length = 0;
    held = 'No one is on show to be looked at yet: the camera is free once the sleeper is chosen.';
    expect(await said(move('bed'))).toEqual({ place: 'bed', done: false, why: held });
    held = null;
    expect(framed).toEqual([]);
  });
});
