import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { failureWords } from '../src/copilot/errors.ts';
import { NEVER_SENT } from '../src/copilot/models.ts';
import { anthropicProvider } from '../src/copilot/providers/anthropic.ts';
import { CopilotError, type Message, type TurnEvent, type TurnRequest } from '../src/copilot/providers/types.ts';
import { anthropicStream, standIn, type StandIn } from './stand-in-server.ts';

const KEY = 'sk-ant-api03-' + 'StandIn0'.repeat(10);

let server: StandIn;
beforeAll(async () => {
  server = await standIn();
});
afterAll(() => server.close());

const provider = () => anthropicProvider({ key: () => KEY, baseURL: server.url });

function request(messages: Message[], change: Partial<TurnRequest> = {}): TurnRequest {
  return {
    model: 'claude-sonnet-5-5',
    system: [{ text: 'You explain a simulated night.' }, { text: 'The reference pack.', cached: true }],
    tools: [
      {
        name: 'get_overview',
        description: 'The night in numbers.',
        input: { type: 'object', properties: {}, required: [], additionalProperties: false }
      }
    ],
    messages,
    maxOutputTokens: 1200,
    effort: 'medium',
    signal: new AbortController().signal,
    ...change
  };
}

async function take(events: AsyncIterable<TurnEvent>): Promise<TurnEvent[]> {
  const seen: TurnEvent[] = [];
  for await (const event of events) seen.push(event);
  return seen;
}

async function failureOf(events: AsyncIterable<TurnEvent>): Promise<CopilotError> {
  try {
    await take(events);
  } catch (error) {
    if (error instanceof CopilotError) return error;
    throw error;
  }
  throw new Error('No failure came.');
}

describe('Claude, direct', () => {
  it('streams an answer, its use and how it ended, from a request that carries nothing current models refuse', async () => {
    server.answer(
      anthropicStream([{ type: 'text', text: 'Deep sleep comes first in the night.' }], 'end_turn', {
        input_tokens: 900,
        output_tokens: 60,
        cache_read_input_tokens: 4000
      })
    );
    const events = await take(provider().turn(request([{ role: 'user', text: 'What comes first?' }])));
    expect(
      events
        .filter((event) => event.type === 'text')
        .map((event) => event.delta)
        .join('')
    ).toBe('Deep sleep comes first in the night.');
    expect(events.find((event) => event.type === 'usage')).toEqual({
      type: 'usage',
      usage: { input: 900, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 4000, output: 60 }
    });
    expect(events.at(-1)).toEqual({ type: 'end', reason: 'done' });

    const sent = server.asked.at(-1)!;
    expect(sent.path).toBe('/v1/messages');
    expect(sent.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(sent.headers['anthropic-version']).toBe('2026-10-21');
    for (const field of NEVER_SENT) expect(sent.body).not.toHaveProperty(field);
    expect(sent.body).toMatchObject({ model: 'claude-sonnet-5-5', max_tokens: 1200, stream: true, output_config: { effort: 'medium' } });
    expect(sent.body!.system).toEqual([
      { type: 'text', text: 'You explain a simulated night.' },
      { type: 'text', text: 'The reference pack.', cache_control: { type: 'ephemeral', ttl: '1h' } }
    ]);
    expect(sent.body!.tools).toEqual([
      {
        name: 'get_overview',
        description: 'The night in numbers.',
        input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
        strict: true
      }
    ]);
    const messages = sent.body!.messages as { role: string; content: { type: string; cache_control?: unknown }[] }[];
    expect(messages.at(-1)!.role).toBe('user');
    expect(messages.at(-1)!.content.at(-1)!.cache_control).toEqual({ type: 'ephemeral' });
    // The key goes to the provider and nowhere else: in this request, to this address.
    expect(JSON.stringify(sent.body)).not.toContain(KEY);
  });

  it('reads a tool call whole, shows thinking as work, and gives the thinking back with the tool’s answer', async () => {
    server.answer(
      anthropicStream(
        [
          { type: 'thinking', thinking: 'The overview first.', signature: 'sig-1' },
          { type: 'tool_use', id: 'toolu_1', name: 'get_overview', input: { detail: 'stages' } }
        ],
        'tool_use'
      )
    );
    const events = await take(provider().turn(request([{ role: 'user', text: 'How was the night?' }])));
    expect(events.some((event) => event.type === 'working')).toBe(true);
    expect(events.find((event) => event.type === 'tool_call')).toEqual({
      type: 'tool_call',
      call: { id: 'toolu_1', name: 'get_overview', input: { detail: 'stages' } }
    });
    expect(events.at(-1)).toEqual({ type: 'end', reason: 'tool_calls' });
    const raw = events.find((event) => event.type === 'reply');

    server.answer(anthropicStream([{ type: 'text', text: 'It was a good night.' }]));
    await take(
      provider().turn(
        request([
          { role: 'user', text: 'How was the night?' },
          {
            role: 'assistant',
            text: '',
            calls: [{ id: 'toolu_1', name: 'get_overview', input: { detail: 'stages' } }],
            raw: raw?.type === 'reply' ? raw.raw : undefined
          },
          { role: 'tool', results: [{ id: 'toolu_1', content: '{"asleep_min":412}' }] },
          { role: 'user', text: 'And deep sleep?' }
        ])
      )
    );
    const messages = server.asked.at(-1)!.body!.messages as { role: string; content: Record<string, unknown>[] }[];
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(messages[1]!.content[0]).toMatchObject({ type: 'thinking', thinking: 'The overview first.', signature: 'sig-1' });
    expect(messages[2]!.content.map((block) => block.type)).toEqual(['tool_result', 'text']);
  });

  it('says a decline and an answer cut short', async () => {
    server.answer(
      anthropicStream([{ type: 'text', text: 'I would rather' }], 'refusal'),
      anthropicStream([{ type: 'text', text: 'A long' }], 'max_tokens')
    );
    expect((await take(provider().turn(request([{ role: 'user', text: 'x' }])))).at(-1)).toEqual({ type: 'end', reason: 'declined' });
    expect((await take(provider().turn(request([{ role: 'user', text: 'x' }])))).at(-1)).toEqual({ type: 'end', reason: 'length' });
  });

  const failures: [string, number, unknown, string, Record<string, string>?][] = [
    [
      'an organization that blocks browsers',
      401,
      {
        type: 'error',
        error: {
          type: 'authentication_error',
          message: 'CORS requests are not allowed for this Organization because of custom retention settings.'
        }
      },
      'blocked_org'
    ],
    [
      'a key that is not accepted',
      401,
      { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
      'bad_key'
    ],
    [
      'Fable without retention',
      400,
      {
        type: 'error',
        error: {
          type: 'invalid_request_error',
          message: 'In order to access this model, your organization or workspace must have data retention enabled.'
        }
      },
      'retention_required'
    ],
    [
      'a request the provider will not take',
      400,
      { type: 'error', error: { type: 'invalid_request_error', message: 'messages: field required' } },
      'app_fault'
    ],
    [
      'a billing problem',
      402,
      { type: 'error', error: { type: 'billing_error', message: 'Your credit balance is too low.' } },
      'no_credit'
    ],
    ['a key without access', 403, { type: 'error', error: { type: 'permission_error', message: 'Not allowed.' } }, 'no_access'],
    [
      'a model it does not have',
      404,
      { type: 'error', error: { type: 'not_found_error', message: 'model: claude-x' } },
      'model_unavailable'
    ],
    [
      'a spend limit',
      429,
      {
        type: 'error',
        error: {
          type: 'rate_limit_error',
          message: 'You have reached your API usage limits.',
          details: { error_code: 'enforced_spend_limit_reached' }
        }
      },
      'spend_limit'
    ],
    [
      'too many requests',
      429,
      { type: 'error', error: { type: 'rate_limit_error', message: 'Slow down.' } },
      'rate_limited',
      { 'retry-after': '7' }
    ],
    ['a busy provider', 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 'overloaded']
  ];
  for (const [what, status, body, kind, headers] of failures)
    it(`puts ${what} into its own words`, async () => {
      server.answer({ kind: 'json', status, body, ...(headers ? { headers } : {}) });
      const error = await failureOf(provider().turn(request([{ role: 'user', text: 'x' }])));
      expect(error.kind).toBe(kind);
      if (headers) expect(error.retryAfter).toBe(7);
      expect(failureWords(error.kind, 'anthropic')).toMatch(/\w/);
    });

  it('puts a failure in the middle of a stream into words', async () => {
    server.answer({
      kind: 'stream',
      events: [
        {
          event: 'message_start',
          data: {
            type: 'message_start',
            message: {
              id: 'm',
              type: 'message',
              role: 'assistant',
              model: 'claude-sonnet-5-5',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 10, output_tokens: 1 }
            }
          }
        },
        { event: 'error', data: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } }
      ]
    });
    expect((await failureOf(provider().turn(request([{ role: 'user', text: 'x' }])))).kind).toBe('overloaded');
  });

  it('says when it cannot reach Anthropic at all, as when a browser sees only a failed request', async () => {
    server.answer({ kind: 'drop' });
    expect((await failureOf(provider().turn(request([{ role: 'user', text: 'x' }])))).kind).toBe('network');
    const nowhere = anthropicProvider({ key: () => KEY, baseURL: 'http://127.0.0.1:9' });
    expect((await failureOf(nowhere.turn(request([{ role: 'user', text: 'x' }])))).kind).toBe('network');
  });

  it('checks a key by listing the models, which costs nothing', async () => {
    server.answer({
      kind: 'json',
      status: 200,
      body: {
        data: [{ id: 'claude-sonnet-5-5', type: 'model' }],
        has_more: false,
        first_id: 'claude-sonnet-5-5',
        last_id: 'claude-sonnet-5-5'
      }
    });
    expect(await provider().check()).toEqual({ ok: true });
    expect(server.asked.at(-1)).toMatchObject({ method: 'GET', path: '/v1/models?limit=1' });
    await expect(anthropicProvider({ key: () => null, baseURL: server.url }).check()).rejects.toMatchObject({ kind: 'bad_key' });
  });

  it('stops when asked, in the middle of an answer', async () => {
    server.answer(anthropicStream([{ type: 'text', text: 'A very long answer that goes on and on and on.' }]));
    const stop = new AbortController();
    const seen: TurnEvent[] = [];
    await expect(
      (async () => {
        for await (const event of provider().turn(request([{ role: 'user', text: 'x' }], { signal: stop.signal }))) {
          seen.push(event);
          stop.abort();
        }
      })()
    ).rejects.toThrow();
    expect(seen).toEqual([{ type: 'text', delta: 'A very long ' }]);
  });
});
