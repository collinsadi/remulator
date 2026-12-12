// Claude, straight from the visitor's browser to Anthropic, through Anthropic's own library.
//
// A client is made from the key for each call and let go after it: the key stays in the key store.
// The library is told it runs in a browser, which it then says to Anthropic in a header; Anthropic
// answers a browser only on that header. It is told to try nothing twice, since the conversation
// decides that, and to write nothing to the console.
//
// What no request carries, the provider's current models refuse: sampling settings, a forced tool,
// a setting for thinking. A tool's input is held to its schema by the provider ("strict"); its
// limits are checked by the simulator. The reference pack is kept in the provider's cache for an
// hour, the conversation for five minutes.

import Anthropic, { APIConnectionError, APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import type { ContentBlockParam, MessageParam, TextBlockParam, Tool, ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { Usage } from '../budget.ts';
import { fromAnthropic, retryAfterOf } from '../errors.ts';
import { CopilotError, type EndReason, type KeyCheck, type Message, type Provider, type TurnEvent, type TurnRequest } from './types.ts';

export interface AnthropicOptions {
  /** The key, read when a call is made. */
  key: () => string | null;
  /** Another address for the API: only tests give one. */
  baseURL?: string;
}

const STOPS: Record<string, EndReason> = {
  end_turn: 'done',
  stop_sequence: 'done',
  tool_use: 'tool_calls',
  max_tokens: 'length',
  model_context_window_exceeded: 'length',
  refusal: 'declined'
};

function clientFor(options: AnthropicOptions): Anthropic {
  const key = options.key();
  if (!key) throw new CopilotError('bad_key', 'No key is held.');
  return new Anthropic({
    apiKey: key,
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    timeout: 60_000,
    logLevel: 'off',
    ...(options.baseURL ? { baseURL: options.baseURL } : {})
  });
}

/** The conversation in Anthropic's form. Answers from tools and the next words said go to the model together. */
export function anthropicMessages(messages: readonly Message[]): MessageParam[] {
  const out: MessageParam[] = [];
  const said = (blocks: ContentBlockParam[]) => {
    const last = out.at(-1);
    if (last?.role === 'user' && Array.isArray(last.content)) last.content.push(...blocks);
    else out.push({ role: 'user', content: blocks });
  };
  for (const message of messages) {
    if (message.role === 'user') said([{ type: 'text', text: message.text }]);
    else if (message.role === 'tool')
      said(
        message.results.map((result): ToolResultBlockParam => ({
          type: 'tool_result',
          tool_use_id: result.id,
          content: result.content,
          ...(result.failed ? { is_error: true } : {})
        }))
      );
    else if (Array.isArray(message.raw)) out.push({ role: 'assistant', content: message.raw as ContentBlockParam[] });
    else {
      const content: ContentBlockParam[] = [];
      if (message.text) content.push({ type: 'text', text: message.text });
      for (const call of message.calls)
        content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.input as Record<string, unknown> });
      if (content.length) out.push({ role: 'assistant', content });
    }
  }
  // The end of the conversation is kept in the cache for five minutes, so the next turn reads it back.
  const last = out.at(-1);
  if (last && Array.isArray(last.content) && last.content.length) {
    const block = last.content.at(-1) as ContentBlockParam & { cache_control?: unknown };
    last.content[last.content.length - 1] = { ...block, cache_control: { type: 'ephemeral' } } as ContentBlockParam;
  }
  return out;
}

/** Everything a request to Anthropic carries, and nothing else. */
export function anthropicRequest(request: TurnRequest) {
  const system: TextBlockParam[] = request.system.map((part) =>
    part.cached ? { type: 'text', text: part.text, cache_control: { type: 'ephemeral', ttl: '1h' } } : { type: 'text', text: part.text }
  );
  const tools: Tool[] = request.tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.input as Tool['input_schema'],
    strict: true
  }));
  return {
    model: request.model,
    max_tokens: request.maxOutputTokens,
    system,
    ...(tools.length ? { tools } : {}),
    messages: anthropicMessages(request.messages),
    output_config: { effort: request.effort }
  };
}

function usageOf(usage: Anthropic.Messages.Usage): Usage {
  const write5m = usage.cache_creation?.ephemeral_5m_input_tokens;
  const write1h = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return {
    input: usage.input_tokens,
    cacheWrite5m: write5m ?? Math.max(0, (usage.cache_creation_input_tokens ?? 0) - write1h),
    cacheWrite1h: write1h,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    output: usage.output_tokens
  };
}

/** Anthropic's failure, as one of the Copilot's own. A request stopped by the visitor is given back as it is. */
function failure(error: unknown): unknown {
  if (error instanceof APIUserAbortError) return error;
  if (error instanceof APIConnectionError) return new CopilotError('network', error.message);
  if (error instanceof APIError) {
    // A failure inside a stream has no status of its own; its type says what it was.
    if (error.status === undefined && error.type)
      return new CopilotError(error.type === 'overloaded_error' || error.type === 'api_error' ? 'overloaded' : 'app_fault', error.message);
    return fromAnthropic(error.status, error.error, retryAfterOf(error.headers?.get('retry-after')));
  }
  return error;
}

export function anthropicProvider(options: AnthropicOptions): Provider {
  return {
    id: 'anthropic',
    async check(signal) {
      try {
        // Listing the models costs nothing, and shows the key works and the browser may call.
        await clientFor(options).models.list({ limit: 1 }, { signal });
        return { ok: true } satisfies KeyCheck;
      } catch (error) {
        throw failure(error);
      }
    },
    async *turn(request): AsyncGenerator<TurnEvent> {
      const client = clientFor(options);
      try {
        const stream = client.messages.stream(anthropicRequest(request), { signal: request.signal });
        for await (const event of stream) {
          // What has arrived but not been read is not shown once the visitor has stopped.
          if (request.signal.aborted) throw new DOMException('Stopped by the visitor.', 'AbortError');
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield { type: 'text', delta: event.delta.text };
          else if (event.type === 'content_block_start' && event.content_block.type !== 'text') yield { type: 'working' };
          else if (event.type === 'content_block_delta' && event.delta.type !== 'input_json_delta') yield { type: 'working' };
        }
        const message = await stream.finalMessage();
        for (const block of message.content)
          if (block.type === 'tool_use') yield { type: 'tool_call', call: { id: block.id, name: block.name, input: block.input } };
        yield { type: 'reply', raw: message.content };
        yield { type: 'usage', usage: usageOf(message.usage) };
        yield { type: 'end', reason: STOPS[message.stop_reason ?? 'end_turn'] ?? 'done' };
      } catch (error) {
        throw failure(error);
      }
    }
  };
}
