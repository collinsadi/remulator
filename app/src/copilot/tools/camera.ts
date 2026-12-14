// The camera, as a visitor moves it: put at one of the places of the room on show, as that place frames it, and turned
// from there as a hand on the scene turns it, within the limits of its place. It only changes how the night is seen, so
// it is done at once.

import { VIEWS, roomOf, type Room, type View } from '../../stage/framing.ts';
import { LOOKING } from '../context.ts';
import type { ToolHandler } from '../loop.ts';
import type { World } from '../tutor.ts';
import { closed, isRecord, refuse, result } from './shape.ts';

/** How far one call may ask the camera to turn; the place's own limits then hold it nearer still. */
export const TURN = { round: 180, up: 90, nearer: [0.25, 4] } as const;

const ROOMS: Readonly<Record<Room, string>> = { studio: 'fitting room', bedroom: 'bedroom' };
const ALL: readonly View[] = [...VIEWS.studio, ...VIEWS.bedroom];
const placesOf = (room: Room): string => VIEWS[room].map((view) => `${view} (${LOOKING[view]})`).join(', ');
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function cameraTool(world: World): ToolHandler {
  return {
    reads: false,
    spec: {
      name: 'move_camera',
      description: `Moves the camera as a visitor can, at once: to one of the places of the room on show, as that place frames it, and from there, if asked, turned as a hand on the scene turns it. It stops at the limits of its place, so a large turn may go less far. The places in the fitting room: ${placesOf('studio')}. In the bedroom: ${placesOf('bedroom')}.`,
      input: closed({
        place: { type: 'string', enum: ALL, description: 'Where it stands: a place of the room on show.' },
        round_deg: {
          type: 'number',
          description: `Degrees round what it looks at, toward the camera's right, or toward its left below 0: from -${TURN.round} to ${TURN.round}. 0 leaves it where the place puts it.`
        },
        up_deg: {
          type: 'number',
          description: `Degrees up over what it looks at, or down below 0: from -${TURN.up} to ${TURN.up}. 0 leaves it.`
        },
        nearer: {
          type: 'number',
          description: `How many times nearer: above 1 nearer, below 1 further, from ${TURN.nearer[0]} to ${TURN.nearer[1]}. 1 leaves it.`
        }
      })
    },
    run(input) {
      if (!isRecord(input)) return refuse('The input must be an object with place, round_deg, up_deg and nearer.');
      const { place, round_deg: round, up_deg: up, nearer } = input;
      if (typeof place !== 'string' || !(ALL as readonly string[]).includes(place))
        return refuse(`place must be one of ${ALL.join(', ')}.`);
      const view = place as View;
      const { room } = world.camera();
      if (roomOf(view) !== room)
        return refuse(
          `${view} is a place in the ${ROOMS[roomOf(view)]}, and the ${ROOMS[room]} is on show. Its places: ${placesOf(room)}.`
        );
      if (!finite(round) || Math.abs(round) > TURN.round) return refuse(`round_deg must be a number from -${TURN.round} to ${TURN.round}.`);
      if (!finite(up) || Math.abs(up) > TURN.up) return refuse(`up_deg must be a number from -${TURN.up} to ${TURN.up}.`);
      if (!finite(nearer) || nearer < TURN.nearer[0] || nearer > TURN.nearer[1])
        return refuse(`nearer must be a number from ${TURN.nearer[0]} to ${TURN.nearer[1]}.`);
      const why = world.frame(view, { round, high: up, near: nearer });
      if (why) return result({ place: view, done: false, why });
      const turned = round !== 0 || up !== 0 || nearer !== 1;
      return result({
        place: view,
        looking: LOOKING[view],
        done: true,
        ...(turned && {
          turned: { round_deg: round, up_deg: up, nearer },
          limits: 'It stops at the limits of its place: a turn past them goes only as far as they allow.'
        })
      });
    }
  };
}
