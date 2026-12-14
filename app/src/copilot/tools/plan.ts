// One proposal of several steps, for what the visitor asks to have done in more than one move: a sleeper set up, the
// night begun, its first REM period gone to, and the face looked at. Each step is checked here, in the order it is to
// be done, against the page as the steps before it will leave it: the room, and the setup. The visitor sees the steps
// in the app's own words, and takes them all in one tap, or none.

import { ACTIONS, type ActionId } from '../../actions/actions.ts';
import { nextSeed, withSeed } from '../../session/setup.ts';
import { VIEWS, roomOf, type Room, type View } from '../../stage/framing.ts';
import { clockText } from '../../traces/layout.ts';
import { applied } from '../changes.ts';
import type { ToolHandler } from '../loop.ts';
import { actionTitle, cameraTitle, changeTitle, type Plan, type Step } from '../plans.ts';
import type { World } from '../tutor.ts';
import { NOT_DONE, PROPOSED } from './act.ts';
import { SCORING_WHY, changesOf, changesShape } from './change.ts';
import { closed, isRecord, refuse } from './shape.ts';

export const MOST_STEPS = 8;
const KINDS = ['action', 'camera', 'go', 'change'] as const;
/** The actions a plan may hold: all but the visitor's own scoring, a lesson, and the Copilot itself. */
const IDS: readonly ActionId[] = ACTIONS.map((action) => action.id).filter((id) => !NOT_DONE.has(id));
const PLACES: readonly View[] = [...VIEWS.studio, ...VIEWS.bedroom];
const ROOMS: Readonly<Record<Room, string>> = { studio: 'fitting room', bedroom: 'bedroom' };

const stepShape = closed({
  do: {
    type: 'string',
    enum: KINDS,
    description:
      'What the step is: an action of the page, as do_action does it; the camera put at a place, as move_camera puts it, unturned; the playhead taken to a moment, as jump_to takes it; or settings changed, as propose_changes changes them.'
  },
  action: { type: 'string', enum: [...IDS, 'none'], description: 'For an action, its id. Otherwise none.' },
  place: {
    type: 'string',
    enum: [...PLACES, 'none'],
    description: 'For the camera, a place of the room on show when the step comes. Otherwise none.'
  },
  t_s: { type: 'number', description: 'For go, seconds after lights out. Otherwise 0.' },
  changes: { ...changesShape, description: 'For change, the settings, as propose_changes takes them. Otherwise empty.' }
});

export function planTool(world: World): ToolHandler {
  return {
    reads: false,
    spec: {
      name: 'propose_plan',
      description: `Proposes several steps to be done one after the other, for a wish that takes more than one: settings changed, actions of the page, the camera put at a place, the playhead taken to a moment. The visitor sees every step in the app's words and takes them all in one tap; each is then done as a visitor would do it, its control lit, and each can be taken back. The answer says what was done, and where it stopped if a step could not be done. From 2 to ${MOST_STEPS} steps; for one, use its own tool.`,
      input: closed({ steps: { type: 'array', items: stepShape, description: `The steps, in the order they are to be done.` } })
    },
    run(input) {
      const raw = isRecord(input) ? input.steps : undefined;
      if (!Array.isArray(raw) || raw.length < 2 || raw.length > MOST_STEPS)
        return refuse(`steps must list from 2 to ${MOST_STEPS} steps. For one, use its own tool.`);
      const scoring = world.hidden().size > 0;
      // The page as the steps before each will leave it.
      let setup = world.setup();
      let room: Room = world.camera().room;
      let night = world.night() !== null && room === 'bedroom';
      const steps: Step[] = [];
      for (const [index, one] of raw.entries()) {
        const at = `Step ${index + 1}: `;
        if (!isRecord(one) || !(KINDS as readonly unknown[]).includes(one.do)) return refuse(`${at}do must be one of ${KINDS.join(', ')}.`);
        if (one.do === 'action') {
          if (typeof one.action !== 'string' || !(IDS as readonly string[]).includes(one.action))
            return refuse(
              `${at}action must be the id of an action a plan may hold, as do_action lists them; not scoring, the guide or the Copilot.`
            );
          const id = one.action as ActionId;
          if (PROPOSED.has(id)) {
            if (scoring) return refuse(`${at}${SCORING_WHY}`);
            if (!night) return refuse(`${at}no night is on show when this step comes.`);
            if (id === 'another') setup = withSeed(setup, nextSeed(setup.seed));
          }
          if (id === 'fitting-room') {
            room = 'studio';
            night = false;
          }
          steps.push({ kind: 'action', id, title: actionTitle(id) });
        } else if (one.do === 'camera') {
          if (typeof one.place !== 'string' || !(PLACES as readonly string[]).includes(one.place))
            return refuse(`${at}place must be one of ${PLACES.join(', ')}.`);
          const view = one.place as View;
          if (roomOf(view) !== room)
            return refuse(
              `${at}${view} is a place in the ${ROOMS[roomOf(view)]}, and the ${ROOMS[room]} is on show when this step comes. Its places: ${VIEWS[room].join(', ')}.`
            );
          steps.push({ kind: 'camera', view, title: cameraTitle(view) });
        } else if (one.do === 'go') {
          if (typeof one.t_s !== 'number' || !Number.isFinite(one.t_s) || one.t_s < 0)
            return refuse(`${at}t_s must be a number of seconds after lights out, from 0.`);
          if (!night) return refuse(`${at}no night is on show when this step comes, so there is no playhead to move.`);
          const length = world.night()?.view.duration ?? 0;
          if (one.t_s > length) return refuse(`${at}t_s must be from 0 to ${length} seconds: the night is ${length} seconds long.`);
          steps.push({ kind: 'go', at_s: one.t_s, title: `Go to ${clockText(setup.night.bedtime, one.t_s)}` });
        } else {
          if (scoring) return refuse(`${at}${SCORING_WHY}`);
          const changes = changesOf(one.changes, 1);
          if (typeof changes === 'string') return refuse(`${at}${changes}`);
          const made = applied(setup, changes);
          if (typeof made === 'string') return refuse(`${at}${made}`);
          setup = made.setup;
          steps.push({ kind: 'change', changes, rows: made.changed, title: changeTitle(made.changed) });
        }
      }
      const plan: Plan = { kind: 'plan', steps };
      return { kind: 'proposal', change: plan };
    }
  };
}
