// What a provider's failure means, in plain words. Each provider answers a failure in its own way:
// a status, a type, sometimes a code, sometimes only a message. Each is read here into one of a few
// kinds, and each kind has its words. A message is matched only to choose kinder words: if a
// provider changes it, the words for the status are used instead.

import type { Ending } from './loop.ts';
import { CopilotError, type FailureKind, type ProviderId } from './providers/types.ts';

const NAMES: Record<ProviderId, string> = { anthropic: 'Anthropic', openrouter: 'OpenRouter', local: 'The server on this computer' };

/** The words for a failure, for the provider it came from. */
export function failureWords(kind: FailureKind, provider: ProviderId): string {
  const name = NAMES[provider];
  switch (kind) {
    case 'blocked_org':
      return 'Your Anthropic organization does not allow requests from a browser. A setting on the organization, for keeping or encrypting data, causes this, and nothing on this page can change it. OpenRouter, or a model on this computer, will work.';
    case 'bad_key':
      return provider === 'local'
        ? 'The server on this computer did not accept the key. Check the key it was started with.'
        : `${name} did not accept this key. Check that all of it was copied, and that it has not been revoked or expired.`;
    case 'retention_required':
      return 'Claude Fable 5.2 works only for an organization that keeps conversations for 30 days, and this one does not. Choose another model.';
    case 'no_credit':
      return provider === 'openrouter'
        ? 'This OpenRouter account is out of credit.'
        : 'Anthropic reports a billing problem on this account. Check it in the Claude Console.';
    case 'spend_limit':
      return provider === 'openrouter'
        ? 'This key’s spending limit is used up.'
        : 'This key, or its organization, has reached the spending limit set on it.';
    case 'no_access':
      return provider === 'openrouter'
        ? 'A rule on this OpenRouter account stopped the request.'
        : 'This key is not allowed to use that model.';
    case 'model_unavailable':
      return 'That model is not available with this key.';
    case 'rate_limited':
      return 'Too many requests for now. Try again in a moment.';
    case 'too_long':
      return 'The conversation has grown too long for the model. Start a new one.';
    case 'overloaded':
      return `${name} is busy. Try again shortly.`;
    case 'network':
      return provider === 'anthropic'
        ? 'Could not reach Anthropic. Check the connection. If it keeps happening, the organization may not allow requests from a browser.'
        : `Could not reach ${name}. Check the connection.`;
    case 'unreachable_local':
      return 'Could not reach the server on this computer. It may not be running; it may not allow this page; or the browser asked whether this page may reach this computer, and the answer was no.';
    case 'app_fault':
      return 'Remulator sent something the provider would not accept. The fault is the simulator’s, not the key’s.';
  }
}

/** The words for a turn that ended without a whole answer. */
export const ENDING_WORDS: Partial<Record<Ending, string>> = {
  declined: 'The model declined to answer this.',
  length: 'The answer was cut short.',
  cap: 'This visit has reached its spending cap. The built-in explanations answer from here; the cap can be raised in Settings.',
  limit: 'The Copilot stopped: that took more steps than one question is allowed.',
  tool_failed: 'The Copilot could not put its request to the simulator into a form the simulator accepts.'
};

/** The line shown in place of an answer that used a number the simulator did not give. */
/** Why an answer was set aside: a line, and the rule behind it behind a question mark. */
export interface SetAside {
  line: string;
  more: string;
}

/** An answer, or a dream, that brought something of its own. What it brought is not shown, even here. */
export function setAsideFor(rule: 'facts' | 'story'): SetAside {
  return rule === 'story'
    ? {
        line: 'Set aside for reading as a measurement.',
        more: 'A dream is an invented story. One that gives a clock time, a stage of sleep or a reading of the body would pass for a measurement, so the whole of it was set aside.'
      }
    : {
        line: 'Set aside for a number it was not given.',
        more: 'Every number in an answer must come from what the simulator sent: the settings, the facts in view, the tools’ answers or the reference. This one did not, so the whole answer was set aside, and the simulator’s own words stand in its place.'
      };
}

/** An answer that named a stage or an event of a page still to be scored. */
export const GIVEN_AWAY: SetAside = {
  line: 'Set aside for naming what is yours to find.',
  more: 'While you score, the Copilot is not told the stages and events of the pages you have yet to score, and an answer that names one is set aside whole.'
};

interface ErrorBody {
  error?: { type?: string; message?: string; details?: { error_code?: string } };
}

const BLOCKED = 'CORS requests are not allowed for this Organization';
const RETENTION = 'In order to access this model, your organization or workspace must have data retention enabled.';

/** Reads a failure from Anthropic: its status, and the body it sent, if the page could read one. */
export function fromAnthropic(status: number | undefined, body: unknown, retryAfter: number | null = null): CopilotError {
  const error = (body as ErrorBody | null)?.error;
  const message = error?.message ?? '';
  const kind = ((): FailureKind => {
    if (status === undefined) return 'network';
    if (status === 401) return message.startsWith(BLOCKED) ? 'blocked_org' : 'bad_key';
    if (status === 400) {
      if (message.startsWith(RETENTION)) return 'retention_required';
      if (/spend limit/i.test(message)) return 'spend_limit';
      if (/prompt is too long|too many tokens|context/i.test(message)) return 'too_long';
      return 'app_fault';
    }
    if (status === 402) return 'no_credit';
    if (status === 403) return 'no_access';
    if (status === 404) return 'model_unavailable';
    if (status === 413) return 'too_long';
    if (status === 429) return error?.details?.error_code === 'enforced_spend_limit_reached' ? 'spend_limit' : 'rate_limited';
    if (status >= 500) return 'overloaded';
    return 'app_fault';
  })();
  return new CopilotError(kind, `${status ?? 'no answer'} ${error?.type ?? ''} ${message}`.trim(), retryAfter);
}

interface ChatErrorBody {
  error?: { code?: number | string; message?: string; metadata?: { limit_source?: string; error_type?: string } };
}

/** Reads a failure from a server that speaks the chat format: OpenRouter, or one on this computer. */
export function fromChat(
  provider: 'openrouter' | 'local',
  status: number | undefined,
  body: unknown,
  retryAfter: number | null = null
): CopilotError {
  const error = (body as ChatErrorBody | null)?.error;
  const message = error?.message ?? '';
  const kind = ((): FailureKind => {
    if (status === undefined) return provider === 'local' ? 'unreachable_local' : 'network';
    if (status === 401) return 'bad_key';
    if (status === 402) {
      const source = error?.metadata?.limit_source;
      if (source === 'openrouter_key_limit') return 'spend_limit';
      if (source === 'openrouter_in_flight_budget') return 'rate_limited';
      return 'no_credit';
    }
    if (status === 403) return 'no_access';
    if (status === 404) return 'model_unavailable';
    if (status === 408 || status === 429) return 'rate_limited';
    if (status === 413) return 'too_long';
    if (status === 400) return /context|too long|maximum.*tokens/i.test(message) ? 'too_long' : 'app_fault';
    if (status >= 500) return 'overloaded';
    return 'app_fault';
  })();
  return new CopilotError(kind, `${status ?? 'no answer'} ${message}`.trim(), retryAfter);
}

/** Seconds from a Retry-After header, where there is one and it is a number of seconds. */
export function retryAfterOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}
