import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEVER_SENT } from '../src/copilot/models.ts';
import { chatProvider } from '../src/copilot/providers/chat.ts';
import { CopilotError, type TurnEvent, type TurnRequest } from '../src/copilot/providers/types.ts';
import { standIn, type Reply, type StandIn } from './stand-in-server.ts';

const KEY = 'sk-or-v1-' + 'ab'.repeat(32);

let server: StandIn;
beforeAll(async () => {
  server = await standIn();
});
afterAll(() => server.close());

const openRouter = () => chatProvider({ provider: 'openrouter', base: `${server.url}/api/v1`, key: () => KEY });
const local = (tools = true) => chatProvider({ provider: 'local', base: `${server.url}/v1`, key: () => null, tools });

function request(change: Partial<TurnRequest> = {}): TurnRequest {
  return {
    model: 'anthropic/claude-sonnet-5.5',
    system: [{ text: 'You explain a simulated night.' }, { text: 'The reference pack.', cached: true }],
    tools: [
      {
        name: 'get_overview',
        description: 'The night in numbers.',
        input: { type: 'object', properties: {}, required: [], additionalProperties: false }
      }
    ],
    messages: [{ role: 'user', text: 'How was the night?' }],
    maxOutputTokens: 1200,
    effort: 'medium',
    signal: new AbortController().signal,
    ...change
  };
}

/** A chat stream: comment lines, pieces of an answer, the end, what was used, and the closing mark. */
function chatStream(
  pieces: unknown[],
  ending: unknown = { choices: [{ delta: {}, finish_reason: 'stop' }] },
  usage: unknown = null
): Reply {
  return {
    kind: 'stream',
    events: [
      ': OPENROUTER PROCESSING\n\n',
      ...pieces.map((data) => ({ data })),
      { data: ending },
      ...(usage ? [{ data: { choices: [], usage } }] : []),
      'data: [DONE]\n\n'
    ]
  };
}

const text = (content: string) => ({ choices: [{ delta: { content }, finish_reason: null }] });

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

describe('OpenRouter', () => {
  it('streams an answer past its comment lines, with what it charged, from a request that carries nothing refused', async () => {
    server.answer(
      chatStream([text('Deep sleep '), text('came first.')], undefined, {
        prompt_tokens: 5000,
        completion_tokens: 40,
        prompt_tokens_details: { cached_tokens: 4000, cache_write_tokens: 0 },
        cost: 0.0021
      })
    );
    const events = await take(openRouter().turn(request()));
    expect(
      events
        .filter((event) => event.type === 'text')
        .map((event) => event.delta)
        .join('')
    ).toBe('Deep sleep came first.');
    expect(events.find((event) => event.type === 'usage')).toEqual({
      type: 'usage',
      usage: { input: 1000, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 4000, output: 40, reportedUsd: 0.0021 }
    });
    expect(events.at(-1)).toEqual({ type: 'end', reason: 'done' });

    const sent = server.asked.at(-1)!;
    expect(sent.path).toBe('/api/v1/chat/completions');
    expect(sent.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(sent.headers['http-referer']).toBeUndefined();
    for (const field of [...NEVER_SENT, 'user', 'metadata']) expect(sent.body).not.toHaveProperty(field);
    expect(sent.body).toMatchObject({
      model: 'anthropic/claude-sonnet-5.5',
      max_tokens: 1200,
      stream: true,
      reasoning: { effort: 'medium' }
    });
    expect(sent.body!.session_id).toMatch(/^[0-9a-f-]{36}$/);
    expect((sent.body!.messages as { content: unknown }[])[0]!.content).toEqual([
      { type: 'text', text: 'You explain a simulated night.' },
      { type: 'text', text: 'The reference pack.', cache_control: { type: 'ephemeral', ttl: '1h' } }
    ]);
    expect(sent.body!.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'get_overview',
          description: 'The night in numbers.',
          parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
          strict: true
        }
      }
    ]);
    expect(JSON.stringify(sent.body)).not.toContain(KEY);
  });

  it('puts a tool call together from its pieces, and reads it once whole', async () => {
    server.answer(
      chatStream(
        [
          {
            choices: [
              {
                delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'get_overview', arguments: '{"de' } }] },
                finish_reason: null
              }
            ]
          },
          { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'tail":"stages"}' } }] }, finish_reason: null }] },
          {
            choices: [
              {
                delta: { tool_calls: [{ index: 1, id: 'call_2', function: { name: 'get_overview', arguments: '{not json' } }] },
                finish_reason: null
              }
            ]
          }
        ],
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }
      )
    );
    const events = await take(openRouter().turn(request()));
    expect(events.filter((event) => event.type === 'tool_call')).toEqual([
      { type: 'tool_call', call: { id: 'call_1', name: 'get_overview', input: { detail: 'stages' } } },
      { type: 'tool_call', call: { id: 'call_2', name: 'get_overview', input: '{not json' } }
    ]);
    expect(events.at(-1)).toEqual({ type: 'end', reason: 'tool_calls' });
  });

  it('gives the conversation in the chat form: tool answers as tool turns, calls on the reply', async () => {
    server.answer(chatStream([text('Fine.')]));
    await take(
      openRouter().turn(
        request({
          messages: [
            { role: 'user', text: 'How was it?' },
            { role: 'assistant', text: '', calls: [{ id: 'call_1', name: 'get_overview', input: {} }] },
            { role: 'tool', results: [{ id: 'call_1', content: '{"asleep_min":412}' }] }
          ]
        })
      )
    );
    const messages = server.asked.at(-1)!.body!.messages as Record<string, unknown>[];
    expect(messages.slice(1)).toEqual([
      { role: 'user', content: 'How was it?' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_overview', arguments: '{}' } }]
      },
      { role: 'tool', tool_call_id: 'call_1', content: '{"asleep_min":412}' }
    ]);
  });

  it('treats a piece that carries an error as a failure, even after a good start, and a filtered answer as a decline', async () => {
    server.answer(
      chatStream([
        text('Half'),
        { error: { code: 502, message: 'Provider returned error' }, choices: [{ delta: {}, finish_reason: 'error' }] }
      ])
    );
    expect((await failureOf(openRouter().turn(request()))).kind).toBe('overloaded');
    server.answer(chatStream([], { choices: [{ delta: {}, finish_reason: 'content_filter' }] }));
    expect((await take(openRouter().turn(request()))).at(-1)).toEqual({ type: 'end', reason: 'declined' });
  });

  const failures: [string, number, unknown, string][] = [
    ['a key that is not accepted', 401, { error: { code: 401, message: 'No auth credentials found' } }, 'bad_key'],
    [
      'a key whose limit is spent',
      402,
      { error: { code: 402, message: 'Key limit', metadata: { limit_source: 'openrouter_key_limit' } } },
      'spend_limit'
    ],
    [
      'an account out of credit',
      402,
      { error: { code: 402, message: 'Insufficient credits', metadata: { limit_source: 'openrouter_credits' } } },
      'no_credit'
    ],
    [
      'a budget for requests in flight',
      402,
      { error: { code: 402, message: 'In flight', metadata: { limit_source: 'openrouter_in_flight_budget' } } },
      'rate_limited'
    ],
    ['a rule on the account', 403, { error: { code: 403, message: 'Blocked by a guardrail' } }, 'no_access'],
    ['too many requests', 429, { error: { code: 429, message: 'Rate limited' } }, 'rate_limited'],
    ['a provider in trouble', 503, { error: { code: 503, message: 'No provider available' } }, 'overloaded']
  ];
  for (const [what, status, body, kind] of failures)
    it(`puts ${what} into its own words`, async () => {
      server.answer({ kind: 'json', status, body });
      expect((await failureOf(openRouter().turn(request()))).kind).toBe(kind);
    });

  it('says when it cannot reach OpenRouter', async () => {
    server.answer({ kind: 'drop' });
    expect((await failureOf(openRouter().turn(request()))).kind).toBe('network');
  });

  it('checks a key by asking what it may spend, which costs nothing', async () => {
    server.answer({
      kind: 'json',
      status: 200,
      body: { data: { label: 'Remulator', limit: 5, limit_remaining: 4.2, usage: 0.8, is_free_tier: false } }
    });
    expect(await openRouter().check()).toEqual({ ok: true, limit: 5, remaining: 4.2 });
    expect(server.asked.at(-1)).toMatchObject({ method: 'GET', path: '/api/v1/key' });
    await expect(chatProvider({ provider: 'openrouter', base: server.url, key: () => null }).check()).rejects.toMatchObject({
      kind: 'bad_key'
    });
  });
});

describe('a model on this computer', () => {
  it('is sent no key unless one is given, the instructions as one text, and asked for what it used', async () => {
    server.answer(chatStream([text('Hello.')], undefined, { prompt_tokens: 300, completion_tokens: 5 }));
    const events = await take(local().turn(request({ model: 'llama3.2' })));
    expect(events.find((event) => event.type === 'usage')).toEqual({
      type: 'usage',
      usage: { input: 300, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 5 }
    });
    const sent = server.asked.at(-1)!;
    expect(sent.headers.authorization).toBeUndefined();
    expect(sent.body).toMatchObject({ model: 'llama3.2', stream_options: { include_usage: true } });
    expect(sent.body).not.toHaveProperty('reasoning');
    expect(sent.body).not.toHaveProperty('session_id');
    expect((sent.body!.messages as { content: unknown }[])[0]!.content).toBe('You explain a simulated night.\n\nThe reference pack.');
  });

  it('is sent no tools when it cannot call them', async () => {
    server.answer(chatStream([text('Hello.')]));
    await take(local(false).turn(request({ model: 'tiny' })));
    expect(server.asked.at(-1)!.body).not.toHaveProperty('tools');
  });

  it('says it cannot be reached, with the three reasons', async () => {
    const nowhere = chatProvider({ provider: 'local', base: 'http://127.0.0.1:9/v1', key: () => null });
    expect((await failureOf(nowhere.turn(request()))).kind).toBe('unreachable_local');
    await expect(nowhere.check()).rejects.toMatchObject({ kind: 'unreachable_local' });
  });

  it('lists its models when checked', async () => {
    server.answer({ kind: 'json', status: 200, body: { object: 'list', data: [{ id: 'llama3.2' }, { id: 'qwen3' }] } });
    expect(await local().check()).toEqual({ ok: true, models: ['llama3.2', 'qwen3'] });
    expect(server.asked.at(-1)).toMatchObject({ method: 'GET', path: '/v1/models' });
  });
});
