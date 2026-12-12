// The nights a night can be put beside. Each differs from it in one thing: the last thing the
// visitor did, the mask, everything it was given (a group of neurons turned down or up is given
// too), or a day. Each is a whole setup of its own, so
// it can be gone to as well as looked at.

import { ORDINARY_NIGHT, type Setup } from './setup';

export type BesideId = 'before' | 'mask' | 'plain' | 'after' | 'what-if';

export interface Beside {
  id: BesideId;
  /** What it is called beside "This night". */
  name: string;
  /** One line: how it differs. */
  about: string;
  setup: Setup;
}

/** True when a setup is given something that an ordinary night is not: a condition, something taken, a mask, a group of neurons that is not as it is, a room that is not quiet, dark and cool. */
export function isGiven(setup: Setup): boolean {
  const { noiseDb, lightLux, temperatureC } = setup.night.room;
  const room = ORDINARY_NIGHT.room;
  return (
    setup.conditions.length > 0 ||
    setup.substances.length > 0 ||
    setup.mask ||
    Object.keys(setup.groups).length > 0 ||
    noiseDb !== room.noiseDb ||
    lightLux !== room.lightLux ||
    temperatureC !== room.temperatureC
  );
}

/**
 * What a night can be put beside, the nearest first. `after` is the night that follows it, known
 * once the night itself is made. `whatIf` is a night the Copilot proposed, and the visitor accepted
 * to see beside their own: it is put first. A mask is offered to a sleeper whose breath stops, and to one
 * who wears it: on anyone else it changes nothing that could be set side by side.
 */
export function besideOf(own: Setup, after?: Setup, whatIf?: { name: string; setup: Setup }): Beside[] {
  const all: Beside[] = [];
  if (whatIf) {
    all.push({
      id: 'what-if',
      name: whatIf.name,
      about: 'A night the Copilot proposed, which you accepted to see beside this one.',
      setup: whatIf.setup
    });
  }
  if (own.events.length > 0) {
    all.push({
      id: 'before',
      name: 'Before the last thing done',
      about: 'The night as it was before the last thing that was made to happen in it.',
      setup: { ...own, events: own.events.slice(0, -1) }
    });
  }
  if (own.mask || own.conditions.some(({ id }) => id === 'obstructive-apnea' || id === 'central-apnea')) {
    all.push(
      own.mask
        ? {
            id: 'mask',
            name: 'Without the mask',
            about: 'The same night with nothing to hold the throat open.',
            setup: { ...own, mask: false }
          }
        : {
            id: 'mask',
            name: 'With a mask',
            about: 'The same night with air under gentle pressure holding the throat open, from lights-out.',
            setup: { ...own, mask: true }
          }
    );
  }
  if (isGiven(own)) {
    all.push({
      id: 'plain',
      name: 'With nothing given',
      about:
        'The same sleeper on the same night with no condition, nothing taken, no mask, every group of neurons as it is, and a quiet, dark, cool room.',
      setup: {
        ...own,
        conditions: [],
        substances: [],
        mask: false,
        groups: {},
        night: { ...own.night, room: { ...ORDINARY_NIGHT.room, mainsHz: own.night.room.mainsHz } }
      }
    });
  }
  if (after) {
    all.push({
      id: 'after',
      name: 'The night after',
      about: 'The same sleeper the night after this one, with the sleep this night leaves owing.',
      setup: after
    });
  }
  return all;
}
