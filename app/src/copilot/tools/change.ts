// The tools that change the night: a change to its settings, an event dropped on it, and a
// what-if night put beside it. None of them changes anything itself. Each checks what the model
// asked for by the limits the sheets keep to, and makes of it a proposal the visitor sees, before
// and after, and decides on; the model is told what they decided.

import { configOf, withEvent, type Setup } from '../../session/setup.ts';
import { clockText } from '../../traces/layout.ts';
import { eventOf, happeningsAt, type Happening } from '../../transport/happenings.ts';
import { SETTINGS, PATHS, applied } from '../changes.ts';
import type { ToolHandler, ToolOutcome } from '../loop.ts';
import type { Change } from '../proposals.ts';
import type { World } from '../tutor.ts';
import { closed, isRecord, refuse } from './shape.ts';

export const MOST_CHANGES = 12;
export const MOST_EVENTS = 6;
/** What can be dropped on a night, as the transport's plus offers it. */
const KINDS = ['sound', 'awakening', 'apnea', 'leg-kick', 'teeth-grinding', 'sleep-talking', 'roll-over', 'cpap-on', 'cpap-off'] as const;

export const SCORING = refuse('The night cannot be changed while the visitor scores it: their scoring would be lost.');

const changesShape = {
  type: 'array',
  items: closed({
    path: { type: 'string', enum: PATHS, description: 'The setting.' },
    value: { type: 'string', description: 'Its new value, as text: a number, one of its choices, a time as HH:MM, or yes or no.' }
  }),
  description: `The changes, applied in order: at most ${MOST_CHANGES}. What each setting may be: ${SETTINGS.map((setting) => `${setting.path} (${setting.label}): ${setting.may}`).join('; ')}.`
};
const eventShape = closed({
  kind: { type: 'string', enum: KINDS, description: 'What happens.' },
  t_s: { type: 'number', description: 'When, in seconds after lights out: from 0 to the night’s length.' }
});

/** A list of changes as the model gave it, or why it is not one. */
function changesOf(input: unknown, least: number): { path: string; value: string }[] | string {
  if (!Array.isArray(input) || input.length < least || input.length > MOST_CHANGES)
    return `changes must list ${least ? 'from 1' : 'up'} to ${MOST_CHANGES} changes.`;
  if (!input.every((one) => isRecord(one) && typeof one.path === 'string' && typeof one.value === 'string'))
    return 'Each change must be an object with a path and a value, both text.';
  return input as { path: string; value: string }[];
}

/** Events dropped on a setup in order, each one the transport offers at its moment, or why one cannot be. */
function dropped(setup: Setup, input: unknown, duration: number): { setup: Setup; events: Change['events'] } | string {
  if (!Array.isArray(input) || input.length > MOST_EVENTS) return `events must list at most ${MOST_EVENTS} events.`;
  let at = setup;
  const events: Change['events'] = [];
  for (const one of input) {
    if (!isRecord(one) || typeof one.kind !== 'string' || typeof one.t_s !== 'number' || !Number.isFinite(one.t_s))
      return 'Each event must be an object with a kind and a t_s.';
    if (one.t_s < 0 || one.t_s > duration) return `t_s must be from 0 to ${duration} seconds: the night is ${duration} seconds long.`;
    const offered: readonly Happening[] = happeningsAt(at.events, one.t_s);
    const happening = offered.find((happening) => happening.kind === one.kind);
    if (!happening) {
      if (one.kind === 'cpap-on' || one.kind === 'cpap-off')
        return `The mask is ${one.kind === 'cpap-on' ? 'on' : 'off'} already at that moment.`;
      return `kind must be one of ${KINDS.join(', ')}.`;
    }
    at = withEvent(at, eventOf(happening, one.t_s));
    events.push({ kind: happening.kind, name: happening.name, at: '', at_s: one.t_s });
  }
  return { setup: at, events };
}

/** A proposal, once the engine has taken the setup it makes. */
export function proposal(world: World, change: Change): ToolOutcome {
  try {
    configOf(change.to);
  } catch {
    return refuse('The engine cannot make that night. Change less at once.');
  }
  const lightsOut = world.lightsOut();
  return {
    kind: 'proposal',
    change: { ...change, events: change.events.map((event) => ({ ...event, at: clockText(lightsOut, event.at_s) })) }
  };
}

export function changeTools(world: World): ToolHandler[] {
  const duration = (): number | null => world.night()?.view.duration ?? null;

  const propose: ToolHandler = {
    reads: false,
    spec: {
      name: 'propose_changes',
      description:
        'Proposes a change to the night’s settings: the sleeper, the night, a condition, what was taken, how they are studied, or the device and its fit. The visitor sees each setting before and after, and decides; the answer says what they decided. Nothing changes until they accept.',
      input: closed({ changes: changesShape })
    },
    run(input) {
      if (world.hidden().size > 0) return SCORING;
      const changes = changesOf(isRecord(input) ? input.changes : undefined, 1);
      if (typeof changes === 'string') return refuse(changes);
      const from = world.setup();
      const made = applied(from, changes);
      if (typeof made === 'string') return refuse(made);
      return proposal(world, { tool: 'propose_changes', from, to: made.setup, changed: made.changed, events: [], branch: null });
    }
  };

  const add: ToolHandler = {
    reads: false,
    spec: {
      name: 'add_event',
      description:
        'Proposes something that happens at a moment of the night, as the transport’s plus offers it: a sound, the sleeper woken, a breath that stops, a leg kick, teeth grinding, sleep talking, rolling over, or the mask put on or taken off. The night from that moment on is made again with it. The visitor decides.',
      input: eventShape
    },
    run(input) {
      if (world.hidden().size > 0) return SCORING;
      const length = duration();
      if (length === null) return refuse('No night is open yet. Wait for the night to be made, then ask again.');
      const from = world.setup();
      const made = dropped(from, [input], length);
      if (typeof made === 'string') return refuse(made);
      return proposal(world, { tool: 'add_event', from, to: made.setup, changed: [], events: made.events, branch: null });
    }
  };

  const branch: ToolHandler = {
    reads: false,
    spec: {
      name: 'branch_night',
      description: `Proposes a what-if night: this night with some settings changed and some events dropped on it, put beside it to compare. The night on show stays as it is. The visitor decides.`,
      input: closed({
        changes: { ...changesShape, description: `As for propose_changes, and may be empty: at most ${MOST_CHANGES}.` },
        events: {
          type: 'array',
          items: eventShape,
          description: `As for add_event, applied after the changes, and may be empty: at most ${MOST_EVENTS}.`
        }
      })
    },
    run(input) {
      if (world.hidden().size > 0) return SCORING;
      const length = duration();
      if (length === null) return refuse('No night is open yet. Wait for the night to be made, then ask again.');
      if (!isRecord(input)) return refuse('The input must be an object with changes and events.');
      const changes = changesOf(input.changes, 0);
      if (typeof changes === 'string') return refuse(changes);
      const from = world.setup();
      const made = applied(from, changes);
      if (typeof made === 'string') return refuse(made);
      const events = dropped(made.setup, input.events, length);
      if (typeof events === 'string') return refuse(events);
      if (made.changed.length === 0 && events.events.length === 0) return refuse('A what-if night needs at least one change or one event.');
      // The what-if night is named by the app from what it changes: no model text is ever shown on a proposal or beside a night.
      const name = [...made.changed.map((one) => `${one.label}: ${one.after}`), ...events.events.map((one) => one.name)].join(', ');
      return proposal(world, {
        tool: 'branch_night',
        from,
        to: events.setup,
        changed: made.changed,
        events: events.events,
        branch: `What if: ${name}`
      });
    }
  };

  return [propose, add, branch];
}
