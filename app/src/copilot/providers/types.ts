// One way of talking to a model, whichever provider is behind it. The rest of the Copilot sees only
// this: a turn goes out, and events come back as they arrive. A provider puts the turn into its own
// format, and its own answers and failures back into these words.

import type { Usage } from '../budget.ts';
import type { Effort } from '../models.ts';
import type { ProviderId } from '../key/keys.ts';

export type { ProviderId };

/** A part of the instructions. The reference pack is marked so a provider can keep it in its cache. */
export interface SystemPart {
  text: string;
  /** Kept in the provider's cache for an hour, where the provider has one. */
  cached?: boolean;
}

/** A tool as the model is shown it: a name, what it does, and the shape of what it takes. */
export interface ToolSpec {
  name: string;
  description: string;
  /** A JSON Schema of the input: every object closed, every field required, no numeric keywords. */
  input: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export type Message =
  | { role: 'user'; text: string }
  | {
      role: 'assistant';
      text: string;
      calls: ToolCall[];
      /**
       * The reply as the provider gave it, where the provider needs it back as it was: a model that
       * thought before it asked for a tool must be shown its thinking again, untouched.
       */
      raw?: unknown;
    }
  | { role: 'tool'; results: { id: string; content: string; failed?: boolean }[] };

export interface TurnRequest {
  model: string;
  system: SystemPart[];
  /** In order of name, and the same for the whole visit, so a provider's cache holds. */
  tools: ToolSpec[];
  /** The conversation so far. The last is never the model's own. */
  messages: Message[];
  /** The most the model may write, its thinking included. */
  maxOutputTokens: number;
  effort: Effort;
  signal: AbortSignal;
}

export type EndReason = 'done' | 'tool_calls' | 'length' | 'declined' | 'stopped';

export type TurnEvent =
  /** The model is at work and nothing is to be shown yet: thinking, or a sign of life. */
  | { type: 'working' }
  | { type: 'text'; delta: string }
  /** A tool call, whole and read. */
  | { type: 'tool_call'; call: ToolCall }
  /** The whole reply in the provider's own form, to be given back to it with the conversation. */
  | { type: 'reply'; raw: unknown }
  | { type: 'usage'; usage: Usage }
  | { type: 'end'; reason: EndReason };

/** What a key check found: a key that works, and what the provider says it may still spend, where it says. */
export interface KeyCheck {
  ok: true;
  /** US dollars, where the provider says. */
  limit?: number | null;
  remaining?: number | null;
  /** The models found, on a server on this computer. */
  models?: string[];
}

export interface Provider {
  id: ProviderId;
  /** Shows the key works, without spending anything. Throws CopilotError. */
  check(signal?: AbortSignal): Promise<KeyCheck>;
  /** Takes one turn. Throws CopilotError, before or during the turn. */
  turn(request: TurnRequest): AsyncIterable<TurnEvent>;
}

/** Every way a call can fail, as far as the interface needs to know. The words for each are in errors.ts. */
export type FailureKind =
  | 'bad_key'
  | 'blocked_org'
  | 'retention_required'
  | 'no_credit'
  | 'spend_limit'
  | 'no_access'
  | 'rate_limited'
  | 'model_unavailable'
  | 'too_long'
  | 'overloaded'
  | 'network'
  | 'unreachable_local'
  | 'app_fault';

export class CopilotError extends Error {
  readonly kind: FailureKind;
  /** Seconds the provider asked to be left alone for, where it said. */
  readonly retryAfter: number | null;
  constructor(kind: FailureKind, detail = '', retryAfter: number | null = null) {
    super(detail || kind);
    this.name = 'CopilotError';
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}
