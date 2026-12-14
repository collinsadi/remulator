// The Copilot for one visit: what was said and answered, the proposals and what became of them,
// what it has cost, and the way to stop it. It holds no screen: the panel draws it, and the tests
// drive it with a scripted provider.
//
// Each thing the visitor asks is a job, and the job is decided by where it was asked, not guessed
// from the words: a question typed in the panel goes to the main model; "explain this" and a dream
// to be told go to the quick one. Every answer passes the check on numbers a sentence at a time,
// and while something is still for the visitor to find, the scan for what would give it away. An
// answer that fails either is set aside, and the simulator's own words are shown in its place.

import { createBudget, type Budget } from './budget.ts';
import {
  NAMES,
  allowedBy,
  disclosed,
  inViewText,
  placeText,
  recorded,
  settingsText,
  systemParts,
  turnText,
  type Disclosure,
  type Place
} from './context.ts';
import { ENDING_WORDS, GIVEN_AWAY, failureWords, setAsideFor, type SetAside } from './errors.ts';
import { createConversation, type Conversation, type Ending, type LoopEvent, type ToolHandler } from './loop.ts';
import type { Model } from './models.ts';
import { createGate, type Gate } from './numbers.ts';
import { isPlan, ranText, runPlan, undoKey, undoStep, type Hands, type Plan, type StepState } from './plans.ts';
import { accepted, type Change } from './proposals.ts';
import { CopilotError, type Provider, type ProviderId } from './providers/types.ts';
import { givenAway, sightOf, type StillHidden, type World } from './tutor.ts';
import type { Level } from '../session/levels.ts';

/** Where a request comes from, and so which model answers it and how it is checked. */
export type Job = 'ask' | 'explain' | 'dream';

export type Entry =
  | { kind: 'asked'; id: number; words: string; job: Job }
  | {
      kind: 'answer';
      id: number;
      /** What may be shown of it: only what has passed its checks. */
      text: string;
      state: 'streaming' | 'done' | 'set-aside' | 'stopped' | 'ended' | 'failed';
      /** For an answer that ended early, or was set aside, or failed: why, in a sentence. */
      note: string | null;
      /** For an answer set aside: the rule it broke, for a question mark beside the note. */
      more?: string;
      /** The simulator's own words, shown where the answer was set aside. */
      builtIn: string | null;
      /** A dream told in the sleeper's voice: always shown as an invented story. */
      story: boolean;
      tokens: number;
      /** What it cost, in US dollars; null for a model that has no price. */
      usd: number | null;
      /** The request as it left, for "See what was sent". */
      sent: Disclosure | null;
    }
  | { kind: 'proposal'; id: number; change: Change; state: 'waiting' | 'accepted' | 'declined' | 'stale' }
  /** A plan: waiting to be decided on, being carried out, carried out as far as it went, or declined. */
  | { kind: 'plan'; id: number; plan: Plan; state: 'waiting' | 'running' | 'ran' | 'declined'; steps: readonly PlanStep[] };

/** A step of a plan as the card shows it: how far it is, why it could not be done or taken back, and whether it can be now. */
export interface PlanStep {
  state: StepState;
  why: string | null;
  undoable: boolean;
}

export interface CopilotState {
  entries: readonly Entry[];
  busy: boolean;
  /** What this visit has cost, and the most it may. */
  spent: number;
  cap: number;
}

/** A model as a provider serves it: by the name the provider knows it by, with its prices where they are known. */
export interface Served {
  name: string;
  model: Model | undefined;
}

export interface CopilotOptions {
  world: World;
  /** The provider for the main model and the quick one: the same provider, two models. A server on this computer has one. */
  provider: Provider;
  providerName: string;
  main: Served;
  quick: Served;
  cap: number;
  /** What the visit has spent, where it is counted across more than one conversation. */
  budget?: Budget;
  level(): Level;
  /** What the visitor selected of the traces, if anything. */
  selection(): { from: number; to: number } | null;
  /** The device the night is listened to with. */
  device(): string;
  /** Where the visitor is in the app: the room, the camera's place, the sheet open, and a lesson or scoring under way. */
  place(): Place;
  /** The simulator's own words: of what is in view, of the dream last told, and the hint for the page being scored. */
  builtIn(job: Job): string;
  /** What is still to be found, for the scan: the page in view if it is unscored, with the marks on it, and a mystery. */
  stillHidden(): StillHidden;
  /** Takes the visitor's yes to a change: to the night proposed, or a what-if night beside it. */
  apply(change: { kind: 'go'; setup: Change['to'] } | { kind: 'beside'; name: string; setup: Change['to'] }): void;
  /** The page's hands, as a plan the visitor accepted is carried out with them. */
  hands: Omit<Hands, 'world' | 'apply'>;
  tools: ToolHandler[];
}

/** What the app gives the Copilot: the night, the visitor's level and selection, its own words, and the way to make a change. */
export type Bridge = Pick<
  CopilotOptions,
  'world' | 'level' | 'selection' | 'device' | 'place' | 'builtIn' | 'stillHidden' | 'apply' | 'hands'
>;

export interface Copilot {
  state(): CopilotState;
  subscribe(listener: () => void): () => void;
  /** Asks, as a job; nothing is sent while another answer is on its way, or a proposal waits. */
  ask(words: string, job: Job): Promise<void>;
  /** Stops the answer on its way. What was shown of it stays, marked as stopped. */
  stop(): void;
  /** The visitor's decision on the proposal that waits: a plan accepted is carried out before the model is told. */
  decide(id: number, yes: boolean): Promise<void>;
  /** Takes back a step of a plan carried out: the part of the page it changed is put as it was before it. */
  undo(id: number, index: number): void;
  setCap(cap: number): void;
}

const MAX_OUTPUT = { ask: 4000, explain: 1200, dream: 1200 } as const;

export function createCopilot(options: CopilotOptions): Copilot {
  const provider = recorded(options.provider);
  const budget: Budget = options.budget ?? createBudget(options.cap);
  budget.setCap(options.cap);
  const listeners = new Set<() => void>();
  let entries: Entry[] = [];
  let busy = false;
  let next = 1;
  let running: AbortController | null = null;
  const system = systemParts();
  // One conversation for what is asked, and one for the quick jobs: the quick ones do not carry the talk, and each keeps its cache.
  const talks = new Map<'main' | 'quick', Conversation>();
  const talkFor = (job: Job): Conversation => {
    const which = job === 'ask' ? 'main' : 'quick';
    let talk = talks.get(which);
    if (!talk) {
      const served = options[which];
      talk = createConversation({
        provider,
        model: served.model,
        modelName: served.name,
        system,
        tools: options.tools,
        budget,
        maxOutputTokens: MAX_OUTPUT[job]
      });
      talks.set(which, talk);
    }
    return talk;
  };
  let waiting: { talk: Conversation; answer: number; job: Job } | null = null;

  // What a screen reads: one object, made again only when something has changed, so that a store
  // read in a render is the same object until it is told otherwise.
  let snapshot: CopilotState = { entries, busy, spent: budget.spent().usd, cap: budget.cap() };
  const emit = (): void => {
    snapshot = { entries, busy, spent: budget.spent().usd, cap: budget.cap() };
    for (const listener of listeners) listener();
  };
  const update = (id: number, change: (entry: Entry) => Entry): void => {
    entries = entries.map((entry) => (entry.id === id ? change(entry) : entry));
    emit();
  };
  const answerUpdate = (id: number, change: Partial<Extract<Entry, { kind: 'answer' }>>): void =>
    update(id, (entry) => (entry.kind === 'answer' ? { ...entry, ...change } : entry));

  /** Plays one stretch of a conversation into an answer: the first ask, or what follows a decision. */
  async function play(
    talk: Conversation,
    events: AsyncGenerator<LoopEvent>,
    answer: number,
    job: Job,
    controller: AbortController
  ): Promise<void> {
    const allowed = allowedBy(talk.messages(), NAMES);
    const gate: Gate = createGate(allowed, job === 'dream' ? 'story' : 'facts', NAMES);
    const before = entries.find((entry) => entry.id === answer) as Extract<Entry, { kind: 'answer' }>;
    let shown = before.text;
    let tokens = before.tokens;
    let usd = before.usd;
    const setAside = (why: SetAside): void => {
      controller.abort();
      answerUpdate(answer, { state: 'set-aside', note: why.line, more: why.more, builtIn: options.builtIn(job) });
    };
    const pass = (piece: { show: string; strangers: string[] }): boolean => {
      if (piece.strangers.length) {
        setAside(setAsideFor(job === 'dream' ? 'story' : 'facts'));
        return false;
      }
      if (!piece.show) return true;
      const away = givenAway(piece.show, options.stillHidden());
      if (away.length) {
        setAside(GIVEN_AWAY);
        return false;
      }
      shown += piece.show;
      answerUpdate(answer, { text: shown });
      return true;
    };
    let ending: Ending = 'failed';
    let failure: CopilotError | null = null;
    try {
      for await (const event of events) {
        if (event.type === 'text') {
          if (!pass(gate.push(event.delta))) return;
        } else if (event.type === 'tool') {
          // What the tools answered may be spoken of: its numbers are let through from here on.
          const fresh = allowedBy(talk.messages(), NAMES);
          for (const number of fresh.numbers) allowed.numbers.add(number);
          for (const clock of fresh.clocks) allowed.clocks.add(clock);
        } else if (event.type === 'usage') {
          const { input, cacheWrite5m, cacheWrite1h, cacheRead, output } = event.usage;
          tokens += input + cacheWrite5m + cacheWrite1h + cacheRead + output;
          usd = event.usd === null ? usd : (usd ?? 0) + event.usd;
          answerUpdate(answer, { usd, tokens });
        } else if (event.type === 'proposal') {
          const id = next++;
          const change = event.proposal.change;
          entries = [
            ...entries,
            isPlan(change)
              ? {
                  kind: 'plan',
                  id,
                  plan: change,
                  state: 'waiting',
                  steps: change.steps.map(() => ({ state: 'to do', why: null, undoable: false }))
                }
              : { kind: 'proposal', id, change: change as Change, state: 'waiting' }
          ];
          waiting = { talk, answer, job };
          emit();
        } else if (event.type === 'end') {
          ending = event.ending;
          failure = event.error ?? null;
        }
      }
    } catch (error) {
      failure = error instanceof CopilotError ? error : new CopilotError('app_fault', String(error), null);
    }
    if (!pass(gate.finish())) return;
    const last = provider.last();
    const sent = last ? disclosed(options.providerName, last) : null;
    if (ending === 'stopped') answerUpdate(answer, { state: 'stopped', note: 'Stopped.', sent });
    else if (ending === 'done' || ending === 'waiting') answerUpdate(answer, { state: 'done', sent });
    else if (ending === 'failed')
      answerUpdate(answer, {
        state: 'failed',
        note: failure ? failureWords(failure.kind, provider.id as ProviderId) : null,
        sent,
        builtIn: options.builtIn(job)
      });
    else answerUpdate(answer, { state: 'ended', note: ENDING_WORDS[ending] ?? null, sent, builtIn: options.builtIn(job) });
  }

  async function run(talk: Conversation, start: (signal: AbortSignal) => AsyncGenerator<LoopEvent>, job: Job): Promise<void> {
    const answer = next++;
    entries = [
      ...entries,
      {
        kind: 'answer',
        id: answer,
        text: '',
        state: 'streaming',
        note: null,
        builtIn: null,
        story: job === 'dream',
        tokens: 0,
        usd: null,
        sent: null
      }
    ];
    busy = true;
    emit();
    const controller = new AbortController();
    running = controller;
    try {
      await play(talk, start(controller.signal), answer, job, controller);
    } finally {
      running = null;
      busy = false;
      emit();
    }
  }

  // What each step of a plan carried out changed, kept to take it back: by plan, then by step.
  const befores = new Map<number, Map<number, unknown>>();
  // The steps the visitor took back since the model last heard: it is told them with the next question.
  let takenBack: string[] = [];
  const hands = (): Hands => ({ ...options.hands, world: options.world, apply: (setup) => options.apply({ kind: 'go', setup }) });
  type PlanEntry = Extract<Entry, { kind: 'plan' }>;
  const planUpdate = (id: number, change: (entry: PlanEntry) => Partial<PlanEntry>): void =>
    update(id, (entry) => (entry.kind === 'plan' ? { ...entry, ...change(entry) } : entry));
  /** Which steps can be taken back: each one done, whose part of the page no step done after it has changed since. */
  const withUndoable = (plan: Plan, steps: readonly PlanStep[]): PlanStep[] =>
    steps.map((step, index) => {
      const key = undoKey(plan.steps[index]!);
      const since = steps.some((one, after) => after > index && one.state === 'done' && undoKey(plan.steps[after]!) === key);
      return { ...step, undoable: step.state === 'done' && key !== null && !since };
    });
  /** Carries out a plan the visitor accepted, each step shown as it goes; gives what the model is to be told of it. */
  async function carryOut(id: number, plan: Plan): Promise<string> {
    busy = true;
    // Stop stops it between steps, as it stops an answer.
    const controller = new AbortController();
    running = controller;
    planUpdate(id, () => ({ state: 'running' }));
    const ran = await runPlan(
      plan,
      hands(),
      (index, state, why) =>
        planUpdate(id, (entry) => ({ steps: entry.steps.map((step, at) => (at === index ? { ...step, state, why: why ?? null } : step)) })),
      controller.signal
    );
    running = null;
    befores.set(id, new Map(ran.done.map(({ index, before }) => [index, before])));
    planUpdate(id, (entry) => ({ state: 'ran', steps: withUndoable(plan, entry.steps) }));
    return ranText(plan, ran);
  }

  return {
    state: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async ask(words, job) {
      const said = words.trim();
      if (!said || busy || waiting) return;
      const sight = sightOf(options.world);
      const setup = options.world.setup();
      const back = takenBack.length ? `\ntaken back by the visitor since the last answer: ${takenBack.join('; ')}` : '';
      takenBack = [];
      const where = `${placeText(options.place())}${back}`;
      const inView = sight
        ? `${where}\n${inViewText(sight, {
            playhead: options.world.playhead(),
            selection: options.selection(),
            lightsOut: options.world.lightsOut(),
            level: options.level(),
            device: options.device()
          })}`
        : `${where}\nno night is on show`;
      entries = [...entries, { kind: 'asked', id: next++, words: said, job }];
      const talk = talkFor(job);
      const text = turnText({ words: said, settings: settingsText(setup, options.world.mystery()), inView });
      await run(talk, (signal) => talk.ask(text, signal), job);
    },
    stop() {
      running?.abort();
    },
    async decide(id, yes) {
      const entry = entries.find((one) => one.id === id);
      if (!entry || (entry.kind !== 'proposal' && entry.kind !== 'plan') || entry.state !== 'waiting' || !waiting) return;
      const { talk, job } = waiting;
      waiting = null;
      if (entry.kind === 'plan') {
        if (!yes) planUpdate(id, () => ({ state: 'declined' }));
        const said = yes ? await carryOut(id, entry.plan) : null;
        await run(talk, (signal) => talk.decide(said === null ? 'declined' : { said }, signal), job);
        return;
      }
      let outcome: 'accepted' | 'declined' | 'stale' = yes ? 'accepted' : 'declined';
      if (yes) {
        const made = accepted(entry.change, options.world.setup());
        if (made.kind === 'stale') outcome = 'stale';
        else options.apply(made);
      }
      update(id, (one) => (one.kind === 'proposal' ? { ...one, state: outcome } : one));
      await run(talk, (signal) => talk.decide(outcome, signal), job);
    },
    undo(id, index) {
      const entry = entries.find((one) => one.id === id);
      if (!entry || entry.kind !== 'plan' || entry.state !== 'ran' || !entry.steps[index]?.undoable) return;
      const step = entry.plan.steps[index]!;
      const why = undoStep(step, befores.get(id)?.get(index), hands());
      if (!why) takenBack.push(step.title);
      planUpdate(id, (now) => ({
        steps: withUndoable(
          now.plan,
          now.steps.map((one, at) => (at !== index ? one : why ? { ...one, why } : { ...one, state: 'undone', why: null }))
        )
      }));
    },
    setCap(cap) {
      budget.setCap(cap);
      emit();
    }
  };
}
