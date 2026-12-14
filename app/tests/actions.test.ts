import { describe, expect, it } from 'vitest';
import { ACTIONS, keyName, matching } from '../src/actions/actions.ts';
import { act, offer } from '../src/actions/handlers.ts';

describe('the actions of the page', () => {
  it('each have a name of their own, and no two share a key', () => {
    const ids = ACTIONS.map((action) => action.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Two share a key only where one is done while a night is scored and the other never is.
    for (const scoring of [false, true]) {
      const keys = ACTIONS.flatMap((action) => ('key' in action && 'scoring' in action === scoring ? [action.key] : []));
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(ACTIONS.filter((action) => 'key' in action && action.key === 'r').map((action) => action.id)).toEqual(['next-rem', 'say-r']);
    // What the dock opens and what the transport does are all in the list.
    for (const id of ['sleeper', 'band', 'night', 'play', 'speed', 'next-rem', 'sound']) expect(ids).toContain(id);
    // So is moving the camera, which has a key of its own.
    expect(ACTIONS.find((action) => action.id === 'look')).toMatchObject({ key: 'v', where: 'top' });
    expect(matching('camera', ACTIONS).map((action) => action.id)).toEqual(['look']);
    for (const word of ['face', 'shoulder']) expect(matching(word, ACTIONS)[0]!.id).toBe('look');
    // At night the eyes are the camera's. In the fitting room they are also what the sleeper is asked to close and open.
    expect(
      matching(
        'eyes',
        ACTIONS.filter((action) => action.where !== 'steps')
      )[0]!.id
    ).toBe('look');
    expect(matching('eyes', ACTIONS).map((action) => action.id)).toEqual(['ask-eyes-closed', 'ask-eyes-open', 'look']);
    // And looking through the head, to where the electrodes are.
    expect(ACTIONS.find((action) => action.id === 'sites')).toMatchObject({ key: 'x', where: 'top' });
    for (const word of ['sites', 'skull', 'x-ray']) expect(matching(word, ACTIONS)[0]!.id).toBe('sites');
    expect([keyName(' '), keyName('ArrowLeft'), keyName('r')]).toEqual(['Space', '←', 'R']);
  });

  it('are found by what is typed, the nearest first', () => {
    expect(matching('', ACTIONS)).toHaveLength(ACTIONS.length);
    expect(matching('rem', ACTIONS)[0]!.id).toBe('next-rem');
    expect(matching('band', ACTIONS)[0]!.id).toBe('band');
    // A word that is only among an action's other words still finds it.
    expect(matching('share', ACTIONS).map((action) => action.id)).toEqual(['link']);
    expect(matching('tour', ACTIONS).map((action) => action.id)).toEqual(['guide']);
    // Every word typed has to be found.
    expect(matching('traces larger', ACTIONS).map((action) => action.id)).toEqual(['larger']);
    expect(matching('traces purple', ACTIONS)).toEqual([]);
    expect(matching('  PLAY ', ACTIONS)[0]!.id).toBe('play');
  });

  it('are done by whoever offers them, while they are offered', () => {
    const done: string[] = [];
    expect(act('play')).toBe(false);
    const take = offer({ play: () => done.push('first'), marks: () => done.push('marks') });
    expect(act('play')).toBe(true);
    // A part of the page that comes later takes an action over, and going leaves the first one's offer alone.
    const other = offer({ play: () => done.push('second') });
    expect(act('play')).toBe(true);
    take();
    expect(act('play')).toBe(true);
    expect(act('marks')).toBe(false);
    other();
    expect(act('play')).toBe(false);
    expect(done).toEqual(['first', 'second', 'second']);
  });
});
