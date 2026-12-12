// A model reached through the chat format most servers speak: OpenRouter, or a server on the
// visitor's own computer. A small client of its own, over the page's fetch.
//
// The stream is read line by line: comments and the closing mark are passed over, a tool call's
// input is put together from its pieces and read once it is whole, the last piece says what was
// used, and a piece that carries an error is a failure even when the answer began as a success.

import type { Usage } from '../budget.ts';
import { fromChat, retryAfterOf } from '../errors.ts';
import {
  CopilotError,
  type EndReason,
  type KeyCheck,
  type Message,
  type Provider,
  type ToolCall,
  type TurnEvent,
  type TurnRequest
} from './types.ts';

export const OPENROUTER = 'https://openrouter.ai/api/v1';

export interface ChatOptions {
  provider: 'openrouter' | 'local';
  /** Where the server answers, without a closing stroke: "https://openrouter.ai/api/v1", "http://localhost:11434/v1". */
  base: string;
  /** The key, read when a call is made. A server on this computer may need none. */
  key: () => string | null;
  /** False for a model on this computer that cannot call tools: it is then sent none. */
  tools?: boolean;
}

const STOPS: Record<string, EndReason> = { stop: 'done', tool_calls: 'tool_calls', length: 'length', content_filter: 'declined' };

/** The conversation in the chat form. */
export function chatMessages(request: TurnRequest, provider: 'openrouter' | 'local'): Record<string, unknown>[] {
  const system =
    provider === 'openrouter'
      ? {
          role: 'system',
          // OpenRouter keeps a part marked like this in the provider's cache, for Claude as Anthropic does.
          content: request.system.map((part) =>
            part.cached
              ? { type: 'text', text: part.text, cache_control: { type: 'ephemeral', ttl: '1h' } }
              : { type: 'text', text: part.text }
          )
        }
      : { role: 'system', content: request.system.map((part) => part.text).join('\n\n') };
  const out: Record<string, unknown>[] = [system];
  for (const message of request.messages as Message[]) {
    if (message.role === 'user') out.push({ role: 'user', content: message.text });
    else if (message.role === 'tool')
      for (const result of message.results) out.push({ role: 'tool', tool_call_id: result.id, content: result.content });
    else
      out.push({
        role: 'assistant',
        content: message.text || null,
        ...(message.calls.length
          ? {
              tool_calls: message.calls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: JSON.stringify(call.input ?? {}) }
              }))
            }
          : {})
      });
  }
  return out;
}

/** Everything a request carries, and nothing else. */
export function chatRequest(request: TurnRequest, options: ChatOptions, session: string): Record<string, unknown> {
  const withTools = options.tools !== false && request.tools.length > 0;
  return {
    model: request.model,
    messages: chatMessages(request, options.provider),
    ...(withTools
      ? {
          tools: request.tools.map((tool) => ({
            type: 'function',
            function: { name: tool.name, description: tool.description, parameters: tool.input, strict: true }
          }))
        }
      : {}),
    max_tokens: request.maxOutputTokens,
    stream: true,
    ...(options.provider === 'openrouter'
      ? // How hard the model works, and a name for the conversation so its requests go where the cache is.
        { reasoning: { effort: request.effort }, session_id: session }
      : { stream_options: { include_usage: true } })
  };
}

interface Piece {
  error?: { code?: number | string; message?: string; metadata?: Record<string, unknown> };
  choices?: {
    delta?: {
      content?: string | null;
      reasoning?: string | null;
      tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    cost?: number;
  };
}

function usageOf(usage: NonNullable<Piece['usage']>, provider: 'openrouter' | 'local'): Usage {
  const read = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const written = usage.prompt_tokens_details?.cache_write_tokens ?? 0;
  return {
    input: Math.max(0, (usage.prompt_tokens ?? 0) - read - written),
    cacheWrite5m: 0,
    cacheWrite1h: written,
    cacheRead: read,
    output: usage.completion_tokens ?? 0,
    ...(provider === 'openrouter' && typeof usage.cost === 'number' ? { reportedUsd: usage.cost } : {})
  };
}

/** The lines of a stream of server-sent events, each event's data as one text. */
async function* eventsOf(body: ReadableStream<Uint8Array>, signal: AbortSignal): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let held = '';
  let data: string[] = [];
  try {
    while (true) {
      if (signal.aborted) throw new DOMException('Stopped by the visitor.', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      held += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = held.indexOf('\n')) !== -1) {
        const line = held.slice(0, end).replace(/\r$/, '');
        held = held.slice(end + 1);
        if (line === '') {
          if (data.length) yield data.join('\n');
          data = [];
        } else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
        // A line that begins with a colon is a comment, sent to keep the connection open.
      }
    }
    if (data.length) yield data.join('\n');
  } finally {
    reader.releaseLock();
  }
}

export function chatProvider(options: ChatOptions): Provider {
  const session = crypto.randomUUID();
  const headers = (): Record<string, string> => {
    const key = options.key();
    if (!key && options.provider === 'openrouter') throw new CopilotError('bad_key', 'No key is held.');
    return { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) };
  };
  const failed = async (response: Response): Promise<CopilotError> => {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // A failure with no body that can be read: the status says enough.
    }
    return fromChat(options.provider, response.status, body, retryAfterOf(response.headers.get('retry-after')));
  };
  const reach = async (url: string, init: RequestInit): Promise<Response> => {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw fromChat(options.provider, undefined, null);
    }
  };

  return {
    id: options.provider,
    async check(signal) {
      if (options.provider === 'openrouter') {
        // What the key may spend and what is left, which costs nothing to ask.
        const response = await reach(`${options.base}/key`, { headers: headers(), ...(signal ? { signal } : {}) });
        if (!response.ok) throw await failed(response);
        const { data } = (await response.json()) as { data?: { limit?: number | null; limit_remaining?: number | null } };
        return { ok: true, limit: data?.limit ?? null, remaining: data?.limit_remaining ?? null } satisfies KeyCheck;
      }
      const response = await reach(`${options.base}/models`, { headers: headers(), ...(signal ? { signal } : {}) });
      if (!response.ok) throw await failed(response);
      const { data } = (await response.json()) as { data?: { id?: string }[] };
      return { ok: true, models: (data ?? []).flatMap((model) => (model.id ? [model.id] : [])) } satisfies KeyCheck;
    },
    async *turn(request): AsyncGenerator<TurnEvent> {
      const response = await reach(`${options.base}/chat/completions`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify(chatRequest(request, options, session)),
        signal: request.signal
      });
      if (!response.ok || !response.body) throw await failed(response);
      const calls = new Map<number, { id: string; name: string; text: string }>();
      let reason: EndReason = 'done';
      for await (const data of eventsOf(response.body, request.signal)) {
        if (data === '[DONE]') break;
        let piece: Piece;
        try {
          piece = JSON.parse(data) as Piece;
        } catch {
          continue;
        }
        if (piece.error) {
          const code = Number(piece.error.code);
          throw fromChat(options.provider, Number.isFinite(code) && code >= 400 ? code : 502, { error: piece.error });
        }
        const choice = piece.choices?.[0];
        if (choice?.delta?.content) yield { type: 'text', delta: choice.delta.content };
        else if (choice?.delta?.reasoning) yield { type: 'working' };
        for (const part of choice?.delta?.tool_calls ?? []) {
          const call = calls.get(part.index) ?? { id: '', name: '', text: '' };
          if (part.id) call.id = part.id;
          if (part.function?.name) call.name += part.function.name;
          if (part.function?.arguments) call.text += part.function.arguments;
          calls.set(part.index, call);
        }
        if (choice?.finish_reason) {
          if (choice.finish_reason === 'error') throw new CopilotError('overloaded', 'The stream ended in an error.');
          reason = STOPS[choice.finish_reason] ?? 'done';
        }
        if (piece.usage) yield { type: 'usage', usage: usageOf(piece.usage, options.provider) };
      }
      for (const [index, call] of [...calls.entries()].sort((a, b) => a[0] - b[0])) {
        let input: unknown;
        try {
          input = call.text ? JSON.parse(call.text) : {};
        } catch {
          // Input that cannot be read goes to the tool as it is, which refuses it and says why.
          input = call.text;
        }
        const whole: ToolCall = { id: call.id || `call-${index}`, name: call.name, input };
        yield { type: 'tool_call', call: whole };
      }
      if (calls.size && reason === 'done') reason = 'tool_calls';
      yield { type: 'end', reason };
    }
  };
}
