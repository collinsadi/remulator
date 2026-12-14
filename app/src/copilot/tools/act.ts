// One tool for everything a visitor can do on the page, done through the same function the palette, the dock and the
// keys use, and only when the page offers it. What only changes how the night is shown (a sheet, playback, the traces,
// the camera, the head, the level, the room) is done at once. What changes the night (another night of the same
// sleeper, or something made to happen at the playhead) becomes a proposal the visitor decides on, made as
// propose_changes and add_event make theirs. Scoring a page is the visitor's own, and so is a lesson, which is taken
// without the Copilot.

import { ACTIONS, type ActionId } from '../../actions/actions.ts';
import { nextSeed, withEvent } from '../../session/setup.ts';
import { eventOf, happeningsAt } from '../../transport/happenings.ts';
import { applied } from '../changes.ts';
import type { ToolHandler, ToolOutcome } from '../loop.ts';
import type { World } from '../tutor.ts';
import type { Plan } from '../plans.ts';
import { SCORING, proposal } from './change.ts';
import { NO_NIGHT, closed, isRecord, refuse, result } from './shape.ts';

/** What the transport's plus makes happen in the night, at the moment the playhead is at. */
export const HAPPENINGS: ReadonlySet<ActionId> = new Set<ActionId>([
  'sound',
  'wake',
  'stop-breath',
  'kick',
  'grind',
  'talk',
  'roll',
  'mask'
]);

/** What changes the night, or begins it: proposed, never done at once. */
export const PROPOSED: ReadonlySet<ActionId> = new Set<ActionId>(['another', ...HAPPENINGS, 'good-night']);

/** What the Copilot does not do, and why: the visitor's own scoring, and what would close the Copilot. */
export const NOT_DONE: ReadonlyMap<ActionId, string> = new Map<ActionId, string>([
  ...(['say-w', 'say-n1', 'say-n2', 'say-n3', 'say-r', 'hint', 'mark-event', 'undo', 'grade', 'stop-scoring'] as const).map(
    (id) => [id, 'Scoring is the visitor’s own. Tutor instead: a question, then where to look, then what to look for.'] as const
  ),
  ['guide', 'The guided night is a lesson, taken without the Copilot: tell the visitor where to begin it.'],
  ['copilot', 'The Copilot is open already.']
]);

const IDS: readonly ActionId[] = ACTIONS.map((action) => action.id);
const titleOf = (id: ActionId): string => ACTIONS.find((action) => action.id === id)!.title;
const notNow = (id: ActionId): ToolOutcome => result({ action: titleOf(id), done: false, why: 'It is not offered at this moment.' });

/**
 * What changes the night, as a proposal: another night of the same sleeper, or something made to happen at the playhead;
 * or what begins it, good night said in the fitting room, as a plan of that one step. Without a key, the same.
 */
export function proposed(world: World, id: ActionId): ToolOutcome {
  if (id === 'good-night') {
    if (!world.offers(id)) return notNow(id);
    const plan: Plan = { kind: 'plan', steps: [{ kind: 'action', id, title: titleOf(id) }] };
    return { kind: 'proposal', change: plan };
  }
  if (world.hidden().size > 0) return SCORING;
  if (!world.night()) return NO_NIGHT;
  const from = world.setup();
  if (id === 'another') {
    const made = applied(from, [{ path: 'night.number', value: String(nextSeed(from.seed)) }]);
    if (typeof made === 'string') return refuse(made);
    return proposal(world, { tool: 'propose_changes', from, to: made.setup, changed: made.changed, events: [], branch: null });
  }
  // As the transport's plus offers it, at the moment the playhead is at: the mask goes on where it is off, and comes off where it is on.
  const at = world.playhead();
  const happening = happeningsAt(from.events, at).find((one) => one.id === id);
  if (!happening) return notNow(id);
  return proposal(world, {
    tool: 'add_event',
    from,
    to: withEvent(from, eventOf(happening, at)),
    changed: [],
    events: [{ kind: happening.kind, name: happening.name, at: '', at_s: at }],
    branch: null
  });
}

export function actTool(world: World): ToolHandler {
  return {
    reads: false,
    spec: {
      name: 'do_action',
      description: `Does one thing a visitor can do on the page, as the palette does it, if the page offers it at this moment. What only changes how the night is shown is done at once: a sheet opened, the night played or paused, its speed, the next REM period or page, how the traces are drawn, the camera moved to its next place, the head seen through or into, the room, the level. What changes the night (another night of the same sleeper, or something made to happen at the playhead), and good night, which begins it, are proposals the visitor decides on. Scoring a page is the visitor's own, and is not done for them. The answer says whether it was done. The ids: ${ACTIONS.map((action) => `${action.id} (${action.title})`).join('; ')}.`,
      input: closed({ action: { type: 'string', enum: IDS, description: 'Which, by its id.' } })
    },
    run(input) {
      if (!isRecord(input) || typeof input.action !== 'string' || !(IDS as readonly string[]).includes(input.action))
        return refuse('action must be one of the ids listed.');
      const id = input.action as ActionId;
      const why = NOT_DONE.get(id);
      if (why) return result({ action: titleOf(id), done: false, why });
      if (PROPOSED.has(id)) return proposed(world, id);
      return world.act(id) ? result({ action: titleOf(id), done: true }) : notNow(id);
    }
  };
}
