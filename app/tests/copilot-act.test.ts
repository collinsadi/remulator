import { describe, expect, it } from 'vitest';
import { createNight } from '@remulator/engine';
import { ACTIONS, type ActionId } from '../src/actions/actions.ts';
import type { ToolOutcome } from '../src/copilot/loop.ts';
import { accepted, type Change } from '../src/copilot/proposals.ts';
import { NOT_DONE, PROPOSED, actTool } from '../src/copilot/tools/act.ts';
import type { World } from '../src/copilot/tutor.ts';
import { configOf, firstSetup, nextSeed, withEvent, withSeed, type Setup } from '../src/session/setup.ts';

const first = firstSetup();
const night = createNight(configOf(first));
let setup: Setup = first;
let at = 3600;
let open = true;
let hidden = new Set<number>();
// What the page offers at this moment, and what was done through it.
let offered: ReadonlySet<ActionId> = new Set(ACTIONS.map((action) => action.id));
const done: ActionId[] = [];
const world: World = {
  night: () => (open ? { view: night, score: night.score } : null),
  setup: () => setup,
  lightsOut: () => first.night.bedtime,
  playhead: () => at,
  seek: () => undefined,
  setSpeed: () => undefined,
  act: (id) => offered.has(id) && done.push(id) > 0,
  offers: (id) => offered.has(id),
  phase: () => 'night',
  camera: () => ({ room: 'bedroom', view: 'bed' }),
  frame: () => undefined,
  hidden: () => hidden,
  mystery: () => false,
  graded: () => null,
  past: () => [],
  signals: () => Promise.reject(new Error('not asked for'))
};
const tool = actTool(world);
const run = async (action: unknown): Promise<ToolOutcome> => tool.run({ action });
async function said(action: string): Promise<Record<string, unknown>> {
  const outcome = await run(action);
  if (outcome.kind !== 'result') throw new Error(JSON.stringify(outcome));
  return JSON.parse(outcome.content) as Record<string, unknown>;
}
async function proposed(action: string): Promise<Change> {
  const outcome = await run(action);
  if (outcome.kind !== 'proposal') throw new Error(JSON.stringify(outcome));
  return outcome.change as Change;
}

describe('the Copilot doing what a visitor can', () => {
  it('proposes good night as a step of its own, which begins the night only on the visitor’s yes', async () => {
    done.length = 0;
    expect(await run('good-night')).toEqual({
      kind: 'proposal',
      change: { kind: 'plan', steps: [{ kind: 'action', id: 'good-night', title: 'Say good night: the night begins, or goes on' }] }
    });
    expect(done).toEqual([]);
    // Where it is not offered, as at the night itself, nothing is proposed.
    offered = new Set(ACTIONS.map((action) => action.id).filter((id) => id !== 'good-night'));
    expect(await said('good-night')).toMatchObject({ done: false, why: 'It is not offered at this moment.' });
    offered = new Set(ACTIONS.map((action) => action.id));
  });

  it('reaches every action of the page by its id, and is the same text, byte for byte, each time it is made', () => {
    const ids = ACTIONS.map((action) => action.id);
    expect((tool.spec.input as { properties: { action: { enum: string[] } } }).properties.action.enum).toEqual(ids);
    for (const action of ACTIONS) expect(tool.spec.description).toContain(`${action.id} (${action.title})`);
    expect(JSON.stringify(actTool(world).spec)).toBe(JSON.stringify(tool.spec));
  });

  it('does at once what only changes how the night is shown, through the page, and only what is never done or proposed', async () => {
    done.length = 0;
    const atOnce = ACTIONS.map((action) => action.id).filter((id) => !PROPOSED.has(id) && !NOT_DONE.has(id));
    for (const id of atOnce) {
      const title = ACTIONS.find((action) => action.id === id)!.title;
      expect(await said(id), id).toEqual({ action: title, done: true });
    }
    expect(done).toEqual(atOnce);
    for (const id of ['play', 'look', 'night', 'fitting-room', 'next-rem', 'inside', 'level-expert'] as const) expect(atOnce).toContain(id);
  });

  it('says so when the page does not offer it at this moment, and does nothing', async () => {
    done.length = 0;
    offered = new Set(['play']);
    expect(await said('look')).toEqual({
      action: 'Move the camera to its next place',
      done: false,
      why: 'It is not offered at this moment.'
    });
    expect(done).toEqual([]);
    offered = new Set(ACTIONS.map((action) => action.id));
  });

  it('proposes another night of the same sleeper, by the next night number, as the Night sheet sets it', async () => {
    setup = withSeed(first, 41);
    const change = await proposed('another');
    expect(change.changed).toEqual([{ path: 'night.number', label: 'Night number', before: '41', after: '42' }]);
    expect(change.to).toEqual(withSeed(setup, nextSeed(41)));
    expect(change.branch).toBeNull();
    expect(accepted(change, setup)).toEqual({ kind: 'go', setup: change.to });
    setup = first;
  });

  it('proposes what happens at the playhead, as the plus offers it: the mask on where it is off, and off where it is on', async () => {
    at = 3600;
    const sound = await proposed('sound');
    expect(sound.events).toEqual([{ kind: 'sound', name: 'A sound in the room', at: '00:00:00', at_s: 3600 }]);
    expect(sound.to.events).toEqual([{ kind: 'sound', at: 3600, loudnessDb: 65 }]);
    const on = await proposed('mask');
    expect(on.events.map((event) => event.name)).toEqual(['Put the mask on']);
    setup = withEvent(first, { kind: 'cpap-on', at: 1800 });
    const off = await proposed('mask');
    expect(off.events.map((event) => event.name)).toEqual(['Take the mask off']);
    expect(off.from).toBe(setup);
    setup = first;
  });

  it('changes nothing while a stretch is scored, does no scoring, and does not take a lesson or open itself', async () => {
    hidden = new Set([4, 5]);
    expect(await run('another')).toEqual({ kind: 'invalid', reason: expect.stringMatching(/scores it/) });
    expect(await run('wake')).toEqual({ kind: 'invalid', reason: expect.stringMatching(/scores it/) });
    hidden = new Set();
    done.length = 0;
    for (const id of ['say-w', 'say-n1', 'say-n2', 'say-n3', 'say-r', 'hint', 'mark-event', 'undo', 'grade', 'stop-scoring'])
      expect(await said(id), id).toMatchObject({ done: false, why: expect.stringMatching(/^Scoring is the visitor’s own/) });
    expect(await said('guide')).toMatchObject({ done: false, why: expect.stringMatching(/lesson, taken without the Copilot/) });
    expect(await said('copilot')).toMatchObject({ done: false, why: 'The Copilot is open already.' });
    expect(done).toEqual([]);
  });

  it('proposes nothing before a night is made, and refuses an id it does not know', async () => {
    open = false;
    expect(await run('kick')).toEqual({ kind: 'invalid', reason: expect.stringMatching(/^No night is on show/) });
    open = true;
    expect(await run('dance')).toEqual({ kind: 'invalid', reason: 'action must be one of the ids listed.' });
    expect(await tool.run('play')).toEqual({ kind: 'invalid', reason: 'action must be one of the ids listed.' });
  });
});
