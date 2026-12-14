// A plan the Copilot proposes: several steps taken in one tap, each named in the app's own words and in nothing of the
// model's. Done, each step lights the control a visitor would use for it, is done through the page's own hands, and is
// waited on until the page shows it. Each can then be taken back. The model is told what was done, and where it
// stopped. Without a key, the same plans are proposed for what would begin the night, and done and taken back alike.

import { ACTIONS, type ActionId } from '../actions/actions.ts';
import { nextSeed, withEvent, withSeed, type Setup } from '../session/setup.ts';
import { UNTURNED, roomOf, type View } from '../stage/framing.ts';
import { eventOf, happeningsAt } from '../transport/happenings.ts';
import { applied, type Changed } from './changes.ts';
import { LOOKING } from './context.ts';
import { HAPPENINGS, PROPOSED } from './tools/act.ts';
import { SCORING_WHY } from './tools/change.ts';
import type { World } from './tutor.ts';

export type Step =
  | { kind: 'action'; id: ActionId; title: string }
  | { kind: 'camera'; view: View; title: string }
  | { kind: 'go'; at_s: number; title: string }
  | { kind: 'change'; changes: readonly { path: string; value: string }[]; rows: readonly Changed[]; title: string };

export interface Plan {
  kind: 'plan';
  steps: readonly Step[];
}

export const isPlan = (change: unknown): change is Plan =>
  typeof change === 'object' && change !== null && (change as { kind?: unknown }).kind === 'plan';

/** The titles of the steps, as the card shows them and the model is told them. */
export const actionTitle = (id: ActionId): string => ACTIONS.find((action) => action.id === id)!.title;
export const cameraTitle = (view: View): string => `Look ${LOOKING[view]}`;
export const changeTitle = (rows: readonly Changed[]): string => rows.map((row) => `${row.label} becomes ${row.after}`).join('; ');

/** What a step changes, and so what taking it back puts as it was. */
export type Part = 'setup' | 'at' | 'view' | 'sheet' | 'speed' | 'phase' | 'level';

/** How a step is taken back: a part of the page put as it was, or an action done (again, or its opposite). */
export type Undo = { put: Part } | { again: ActionId } | null;

const SHEETS: ReadonlySet<ActionId> = new Set<ActionId>([
  'sleeper',
  'band',
  'night',
  'neurons',
  'dreams',
  'learn',
  'score',
  'settings',
  'beside',
  'files',
  'stream'
]);
/** What turns something on or off: done again, it is as it was. */
const TOGGLES: ReadonlySet<ActionId> = new Set<ActionId>([
  'play',
  'marks',
  'polarity',
  'why',
  'tools',
  'page',
  'compare',
  'sites',
  'inside',
  'listen'
]);
const OPPOSITES: Partial<Record<ActionId, ActionId>> = { larger: 'smaller', smaller: 'larger' };
const PUTS: Partial<Record<ActionId, Part>> = {
  speed: 'speed',
  'next-rem': 'at',
  back: 'at',
  forward: 'at',
  look: 'view',
  'fitting-room': 'phase',
  'go-on': 'phase',
  'back-to-sleepers': 'phase',
  fit: 'phase',
  'good-night': 'phase',
  'level-beginner': 'level',
  'level-expert': 'level'
};

export function undoOf(step: Step): Undo {
  if (step.kind === 'camera') return { put: 'view' };
  if (step.kind === 'go') return { put: 'at' };
  if (step.kind === 'change') return { put: 'setup' };
  const { id } = step;
  if (SHEETS.has(id)) return { put: 'sheet' };
  const part = PUTS[id];
  if (part) return { put: part };
  if (PROPOSED.has(id)) return { put: 'setup' };
  if (TOGGLES.has(id)) return { again: id };
  const opposite = OPPOSITES[id];
  return opposite ? { again: opposite } : null;
}

/** What taking a step back puts as it was: of two steps done with the same, only the later can be taken back. */
export function undoKey(step: Step): string | null {
  const undo = undoOf(step);
  if (!undo) return null;
  if ('put' in undo) return undo.put;
  return undo.again === 'larger' || undo.again === 'smaller' ? 'size' : undo.again;
}

/** The sheet that holds a setting, by its path: the dock's button for it is what a hand would press. */
const sheetOf = (path: string): ActionId =>
  path === 'sleeper' || path.startsWith('sleeper.')
    ? 'sleeper'
    : path.startsWith('band.')
      ? 'band'
      : path.startsWith('protocol.') && path !== 'protocol.mask'
        ? 'dreams'
        : 'night';

/**
 * Where the control a step uses is on the page: the button of its action, the look button, the place in the night, or
 * the button of the sheet that holds the setting. Before the night, who sleeps is chosen on the first step's own cards.
 */
export function selectorOf(step: Step): string {
  if (step.kind === 'action') return `[data-action="${step.id}"]`;
  if (step.kind === 'camera') return '[data-action="look"]';
  if (step.kind === 'go') return '[role="slider"][aria-label="Place in the night"]';
  const [first] = step.changes;
  const sheet = `[data-action="${sheetOf(first?.path ?? '')}"]`;
  return first?.path === 'sleeper' && /^[a-z0-9-]+$/.test(first.value)
    ? `${sheet}, [data-first-night="sleeper"] [data-sleeper="${first.value}"]`
    : sheet;
}

/** The page's own hands, as a plan is done with them. */
export interface Hands {
  world: World;
  /** Makes the night from a setup, as an accepted change does. */
  apply(setup: Setup): void;
  /** What the page shows now, kept to put back a part of it. */
  snapshot(): unknown;
  restore(snapshot: unknown, part: Part): string | void;
  /** Lights the control a step uses while it is done, as a hand on it would; gives back how to put it out. */
  light(step: Step): () => void;
  /** Waits until the page shows what was done, and the night is made again where it was changed; or says why not. */
  settled(): Promise<string | void>;
  /** A moment before each step, long enough to see its control lit. */
  pause(): Promise<void>;
}

const NOT_NOW = 'It is not offered at this moment.';

/** Does one step through the page's hands: says why not, where it cannot be done now. */
export function doStep(step: Step, hands: Hands): string | void {
  const { world } = hands;
  if (step.kind === 'camera')
    return roomOf(step.view) === world.camera().room
      ? world.frame(step.view, UNTURNED)
      : 'That place is in the other room, which is not on show.';
  if (step.kind === 'go') return world.seek(step.at_s);
  if (step.kind === 'change') {
    if (world.hidden().size > 0) return SCORING_WHY;
    const made = applied(world.setup(), step.changes);
    if (typeof made === 'string') return made;
    hands.apply(made.setup);
    return;
  }
  // Good night, and all else, is done as a hand does it; what changes the night is done as its accepted proposal would
  // be: the plan was accepted.
  if (step.id !== 'another' && !HAPPENINGS.has(step.id)) return world.act(step.id) ? undefined : NOT_NOW;
  if (world.hidden().size > 0) return SCORING_WHY;
  if (!world.night()) return 'No night is on show.';
  const setup = world.setup();
  if (step.id === 'another') return hands.apply(withSeed(setup, nextSeed(setup.seed)));
  const at = world.playhead();
  const happening = happeningsAt(setup.events, at).find((one) => one.id === step.id);
  if (!happening) return NOT_NOW;
  hands.apply(withEvent(setup, eventOf(happening, at)));
}

/** Takes a step back: the part of the page it changed, as it was before it; or says why not. */
export function undoStep(step: Step, before: unknown, hands: Hands): string | void {
  const undo = undoOf(step);
  if (!undo) return 'There is nothing to take back.';
  if ('again' in undo) return hands.world.act(undo.again) ? undefined : NOT_NOW;
  return hands.restore(before, undo.put);
}

export type StepState = 'to do' | 'doing' | 'done' | 'failed' | 'undone';

/** How a plan went: each step done, with what the page showed before it, and the step it stopped at, if it did. */
export interface Ran {
  done: { index: number; before: unknown }[];
  stopped: { index: number; why: string } | null;
}

export const STOPPED = 'Stopped by the visitor.';

/** Does the steps in order, each lit while it is done, and stops at the first that cannot be done, or where it is stopped. */
export async function runPlan(
  plan: Plan,
  hands: Hands,
  report: (index: number, state: StepState, why?: string) => void,
  signal?: AbortSignal
): Promise<Ran> {
  const done: Ran['done'] = [];
  for (const [index, step] of plan.steps.entries()) {
    if (signal?.aborted) {
      report(index, 'failed', STOPPED);
      return { done, stopped: { index, why: STOPPED } };
    }
    report(index, 'doing');
    const out = hands.light(step);
    await hands.pause();
    const before = hands.snapshot();
    let why: string | void;
    try {
      why = doStep(step, hands);
      if (!why) why = await hands.settled();
    } catch {
      why = 'The page could not do it.';
    }
    out();
    if (why) {
      report(index, 'failed', why);
      return { done, stopped: { index, why } };
    }
    done.push({ index, before });
    report(index, 'done');
  }
  return { done, stopped: null };
}

/** What the model is told of a plan the visitor accepted: what was done, and where it stopped, and why. */
export function ranText(plan: Plan, ran: Ran): string {
  const listed = (indexes: readonly number[]): string => indexes.map((index) => `${index + 1}. ${plan.steps[index]!.title}`).join('; ');
  const done = ran.done.map((one) => one.index);
  if (!ran.stopped) return `The visitor accepted the plan, and every step was done: ${listed(done)}.`;
  const { index, why } = ran.stopped;
  return `The visitor accepted the plan. ${done.length ? `Done: ${listed(done)}. ` : ''}Step ${index + 1}, ${plan.steps[index]!.title}, could not be done: ${why} Nothing after it was done.`;
}

/** A step of a plan as its card shows it: how far it is, why it could not be done or taken back, and whether it can be now. */
export interface PlanStep {
  state: StepState;
  why: string | null;
  undoable: boolean;
}

/** A plan in a conversation: waiting to be decided on, being carried out, carried out as far as it went, or declined. */
export interface PlanEntry {
  kind: 'plan';
  id: number;
  plan: Plan;
  state: 'waiting' | 'running' | 'ran' | 'declined';
  steps: readonly PlanStep[];
}

/** A plan as it is first shown: waiting, with every step still to do. */
export const planEntry = (id: number, plan: Plan): PlanEntry => ({
  kind: 'plan',
  id,
  plan,
  state: 'waiting',
  steps: plan.steps.map(() => ({ state: 'to do', why: null, undoable: false }))
});

/** Which steps can be taken back: each one done, whose part of the page no step done after it has changed since. */
function withUndoable(plan: Plan, steps: readonly PlanStep[]): PlanStep[] {
  return steps.map((step, index) => {
    const key = undoKey(plan.steps[index]!);
    const since = steps.some((one, after) => after > index && one.state === 'done' && undoKey(plan.steps[after]!) === key);
    return { ...step, undoable: step.state === 'done' && key !== null && !since };
  });
}

/** The plans of one conversation, as they are carried out and taken back. */
export interface Plans {
  /** Carries out a plan the visitor accepted, each step shown as it goes; gives what was done, as the model is told it. */
  carryOut(entry: PlanEntry, signal: AbortSignal): Promise<string>;
  /** Takes back a step carried out: the part of the page it changed is put as it was. Gives the step's title, where it was. */
  undo(entry: PlanEntry, index: number): string | null;
}

/** The plans of a conversation, done with the page's hands; `show` changes a plan where the conversation keeps it. */
export function createPlans(hands: () => Hands, show: (id: number, change: (entry: PlanEntry) => Partial<PlanEntry>) => void): Plans {
  // What each step carried out changed, kept to take it back: by plan, then by step.
  const befores = new Map<number, Map<number, unknown>>();
  return {
    async carryOut({ id, plan }, signal) {
      show(id, () => ({ state: 'running' }));
      const ran = await runPlan(
        plan,
        hands(),
        (index, state, why) =>
          show(id, (now) => ({ steps: now.steps.map((step, at) => (at === index ? { ...step, state, why: why ?? null } : step)) })),
        signal
      );
      befores.set(id, new Map(ran.done.map(({ index, before }) => [index, before])));
      show(id, (now) => ({ state: 'ran', steps: withUndoable(plan, now.steps) }));
      return ranText(plan, ran);
    },
    undo(entry, index) {
      if (entry.state !== 'ran' || !entry.steps[index]?.undoable) return null;
      const step = entry.plan.steps[index]!;
      const why = undoStep(step, befores.get(entry.id)?.get(index), hands());
      show(entry.id, (now) => ({
        steps: withUndoable(
          now.plan,
          now.steps.map((one, at) => (at !== index ? one : why ? { ...one, why } : { ...one, state: 'undone', why: null }))
        )
      }));
      return why ? null : step.title;
    }
  };
}
