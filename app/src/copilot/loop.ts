// A conversation with a model: each thing the visitor says, the calls to the model it takes, and the
// tools the model asks for, until the model has answered or something stops it.
//
// The loop is written out by hand, not left to a provider's library, because a tool's answer may
// have to wait for a person: a change to the night is a proposal, and the visitor decides. While
// they read, no request is open and nothing is spent. Their decision is the tool's answer, and the
// conversation goes on from there.

import { createTokenGuess, promptOf, type Budget, type Usage } from './budget.ts';
import type { Model } from './models.ts';
import { CopilotError, type Message, type Provider, type SystemPart, type ToolCall, type ToolSpec } from './providers/types.ts';

/** What a proposal holds for the interface: whatever the tool made of the model's input, checked. */
export interface Proposal {
  id: string;
  tool: string;
  /** The change, checked and in the engine's terms. The card is drawn from this and from nothing the model wrote. */
  change: unknown;
}

export type ToolOutcome =
  | { kind: 'result'; content: string }
  /** The input was refused: the reason names the field and what it may be, so the model can put it right. */
  | { kind: 'invalid'; reason: string }
  | { kind: 'proposal'; change: unknown };

export interface ToolHandler {
  spec: ToolSpec;
  /** True for a tool that only reads: such tools may be called together. */
  reads: boolean;
  run(input: unknown): ToolOutcome | Promise<ToolOutcome>;
}

export type Ending = 'done' | 'waiting' | 'stopped' | 'cap' | 'declined' | 'length' | 'limit' | 'tool_failed' | 'failed';

export type LoopEvent =
  | { type: 'working' }
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; outcome: 'result' | 'invalid' | 'proposal' }
  | { type: 'proposal'; proposal: Proposal }
  | { type: 'usage'; usage: Usage; usd: number | null }
  | { type: 'end'; ending: Ending; error?: CopilotError };

/** How much one thing the visitor says may set going. */
export const LIMITS = { calls: 6, toolCalls: 8, failedInputs: 2 } as const;

export interface ConversationOptions {
  provider: Provider;
  /** The model's entry in models.ts, or nothing for a model on this computer, which has no prices. */
  model: Model | undefined;
  /** The name the provider knows the model by. */
  modelName: string;
  system: SystemPart[];
  tools: ToolHandler[];
  budget: Budget;
  maxOutputTokens: number;
  /** Where a provider's word to wait comes to; a test hands one that does not wait. */
  wait?: (seconds: number) => Promise<void>;
}

export interface Conversation {
  messages(): readonly Message[];
  /** The proposal the visitor has yet to decide on, if any. */
  pending(): Proposal | null;
  /** Says the visitor's words, and runs the turn they set going. */
  ask(text: string, signal: AbortSignal): AsyncGenerator<LoopEvent>;
  /** Gives the visitor's decision on the pending proposal, or what came of a plan they took, and runs on from it. */
  decide(decision: 'accepted' | 'declined' | 'stale' | { said: string }, signal: AbortSignal): AsyncGenerator<LoopEvent>;
  /** Drops a proposal left undecided, answering it so the conversation stays whole. */
  cancel(): void;
}

const ANSWERS = {
  accepted: 'The visitor accepted the proposal, and it was applied to the night.',
  declined: 'The visitor declined the proposal. Nothing was changed.',
  stale: 'The visitor changed the settings by hand before deciding, so this proposal could not be applied. Nothing was changed by it.',
  cancelled: 'Stopped by the visitor before this was answered.',
  second: 'Only one proposal can be shown at a time. This one was not shown.',
  unknown: 'There is no tool by that name.'
} as const;

/** The characters of everything a request carries, for the guess at its tokens. */
function sizeOf(system: SystemPart[], tools: ToolSpec[], messages: readonly Message[]): number {
  return JSON.stringify(system).length + JSON.stringify(tools).length + JSON.stringify(messages).length;
}

export function createConversation(options: ConversationOptions): Conversation {
  const { provider, model, budget } = options;
  const specs = [...options.tools].map((tool) => tool.spec).sort((a, b) => (a.name < b.name ? -1 : 1));
  const handlers = new Map(options.tools.map((tool) => [tool.spec.name, tool]));
  const guess = createTokenGuess();
  const wait = options.wait ?? ((seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000)));
  const messages: Message[] = [];
  let next = 1;
  /** A proposal waiting on the visitor, and the answers to the other calls of the same reply. */
  let waiting: { proposal: Proposal; call: ToolCall; answered: { id: string; content: string; failed?: boolean }[] } | null = null;

  function answerWaiting(content: string): void {
    if (!waiting) return;
    messages.push({ role: 'tool', results: [...waiting.answered, { id: waiting.call.id, content }] });
    waiting = null;
  }

  /** Runs model calls and tools until the model has answered, or something ends the turn. */
  async function* run(signal: AbortSignal): AsyncGenerator<LoopEvent> {
    let calls = 0;
    let toolCalls = 0;
    const failedInputs = new Map<string, number>();
    while (true) {
      if (signal.aborted) return yield* stopped();
      if (calls >= LIMITS.calls) return yield { type: 'end', ending: 'limit' };
      const size = sizeOf(options.system, specs, messages);
      if (!budget.allows(model, guess.tokens(size), options.maxOutputTokens)) return yield { type: 'end', ending: 'cap' };
      calls += 1;

      let text = '';
      let raw: unknown = undefined;
      const made: ToolCall[] = [];
      let ending: 'done' | 'tool_calls' | 'length' | 'declined' | 'stopped' = 'done';
      let heard = false;
      for (let attempt = 1; ; attempt += 1) {
        try {
          for await (const event of provider.turn({
            model: options.modelName,
            system: options.system,
            tools: specs,
            messages: [...messages],
            maxOutputTokens: options.maxOutputTokens,
            effort: model?.effort ?? 'medium',
            signal
          })) {
            if (event.type === 'working') yield event;
            else if (event.type === 'text') {
              heard = true;
              text += event.delta;
              yield event;
            } else if (event.type === 'tool_call') {
              heard = true;
              made.push(event.call);
            } else if (event.type === 'reply') raw = event.raw;
            else if (event.type === 'usage') {
              const usd = budget.add(model, event.usage);
              guess.learn(size, promptOf(event.usage));
              yield { type: 'usage', usage: event.usage, usd };
            } else ending = event.reason;
          }
          break;
        } catch (error) {
          if (signal.aborted) {
            ending = 'stopped';
            break;
          }
          const failure = error instanceof CopilotError ? error : new CopilotError('app_fault', String(error));
          // One more try, and only for trouble on the provider's side, and only if nothing has come yet.
          const again =
            attempt === 1 && !heard && (failure.kind === 'overloaded' || failure.kind === 'network' || failure.kind === 'rate_limited');
          if (!again || (failure.retryAfter ?? 0) > 20) {
            if (text) messages.push({ role: 'assistant', text, calls: [] });
            return yield { type: 'end', ending: 'failed', error: failure };
          }
          await wait(failure.retryAfter ?? 1);
          if (signal.aborted) return yield* stopped();
        }
      }

      if (ending === 'stopped' || signal.aborted) {
        // What was said before the stop is kept; calls that were not answered are not.
        if (text) messages.push({ role: 'assistant', text, calls: [] });
        return yield* stopped();
      }
      if (ending === 'declined' || ending === 'length') {
        if (text) messages.push({ role: 'assistant', text, calls: [] });
        return yield { type: 'end', ending };
      }
      messages.push(raw === undefined ? { role: 'assistant', text, calls: made } : { role: 'assistant', text, calls: made, raw });
      if (made.length === 0) return yield { type: 'end', ending: 'done' };

      // The tools the model asked for. Reading tools run; one proposal at most waits on the visitor.
      const answered: { id: string; content: string; failed?: boolean }[] = [];
      let proposed: { proposal: Proposal; call: ToolCall } | null = null;
      for (const call of made) {
        toolCalls += 1;
        const handler = handlers.get(call.name);
        if (toolCalls > LIMITS.toolCalls) {
          answered.push({ id: call.id, content: 'Too many tools were asked for in one turn. This one was not run.', failed: true });
          continue;
        }
        if (!handler) {
          answered.push({ id: call.id, content: ANSWERS.unknown, failed: true });
          continue;
        }
        let outcome: ToolOutcome;
        try {
          outcome = await handler.run(call.input);
        } catch (error) {
          outcome = { kind: 'invalid', reason: `The tool could not be run: ${error instanceof Error ? error.message : String(error)}` };
        }
        yield { type: 'tool', name: call.name, outcome: outcome.kind };
        if (outcome.kind === 'result') answered.push({ id: call.id, content: outcome.content });
        else if (outcome.kind === 'invalid') {
          const failed = (failedInputs.get(call.name) ?? 0) + 1;
          failedInputs.set(call.name, failed);
          answered.push({ id: call.id, content: outcome.reason, failed: true });
        } else if (proposed) answered.push({ id: call.id, content: ANSWERS.second, failed: true });
        else proposed = { proposal: { id: `proposal-${next++}`, tool: call.name, change: outcome.change }, call };
      }
      if (proposed) {
        waiting = { ...proposed, answered };
        yield { type: 'proposal', proposal: proposed.proposal };
        return yield { type: 'end', ending: 'waiting' };
      }
      messages.push({ role: 'tool', results: answered });
      if ([...failedInputs.values()].some((count) => count >= LIMITS.failedInputs)) return yield { type: 'end', ending: 'tool_failed' };
    }
  }

  async function* stopped(): AsyncGenerator<LoopEvent> {
    yield { type: 'end', ending: 'stopped' };
  }

  return {
    messages: () => messages,
    pending: () => waiting?.proposal ?? null,
    async *ask(text, signal) {
      // A proposal left undecided is let go: the visitor has moved on.
      answerWaiting(ANSWERS.cancelled);
      messages.push({ role: 'user', text });
      yield* run(signal);
    },
    async *decide(decision, signal) {
      if (!waiting) return;
      answerWaiting(typeof decision === 'string' ? ANSWERS[decision] : decision.said);
      yield* run(signal);
    },
    cancel() {
      answerWaiting(ANSWERS.cancelled);
    }
  };
}
