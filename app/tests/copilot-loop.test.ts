import { describe, expect, it } from 'vitest';
import { createBudget } from '../src/copilot/budget.ts';
import { LIMITS, createConversation, type LoopEvent, type ToolHandler } from '../src/copilot/loop.ts';
import { modelById } from '../src/copilot/models.ts';
import { call, end, fail, say, scripted, used, type Step } from './scripted-provider.ts';

const SONNET = modelById('claude-sonnet-5-5')!;

/** A tool that only reads, answering with what it was asked. */
const echo: ToolHandler = {
  spec: {
    name: 'get_overview',
    description: 'The night in numbers.',
    input: { type: 'object', properties: {}, required: [], additionalProperties: false }
  },
  reads: true,
  run: (input) => ({ kind: 'result', content: JSON.stringify({ asked: input }) })
};

/** A tool that refuses a negative time and proposes anything else. */
const propose: ToolHandler = {
  spec: {
    name: 'propose_changes',
    description: 'A change to the night.',
    input: { type: 'object', properties: {}, required: [], additionalProperties: false }
  },
  reads: false,
  run: (input) => {
    const at = (input as { at?: number }).at ?? 0;
    return at < 0 ? { kind: 'invalid', reason: 'at must be 0 or more seconds into the night' } : { kind: 'proposal', change: { at } };
  }
};

function conversation(turns: Step[][], change: { cap?: number } = {}) {
  const provider = scripted(turns);
  const budget = createBudget(change.cap ?? 1);
  const talk = createConversation({
    provider,
    model: SONNET,
    modelName: SONNET.id,
    system: [{ text: 'Instructions.' }, { text: 'The reference pack.', cached: true }],
    tools: [propose, echo],
    budget,
    maxOutputTokens: 1500,
    wait: async () => {}
  });
  return { provider, budget, talk };
}

async function all(events: AsyncGenerator<LoopEvent>): Promise<LoopEvent[]> {
  const seen: LoopEvent[] = [];
  for await (const event of events) seen.push(event);
  return seen;
}

const texts = (events: LoopEvent[]) => events.flatMap((event) => (event.type === 'text' ? [event.delta] : [])).join('');
const ending = (events: LoopEvent[]) => events.at(-1);

describe('a conversation', () => {
  it('plays a scripted turn in order, and sends the tools sorted and the same each time', async () => {
    const { provider, talk } = conversation([[say('Deep sleep '), say('comes first.'), used({ input: 900, output: 40 }), end()]]);
    const events = await all(talk.ask('What happens first?', new AbortController().signal));
    expect(events.map((event) => event.type)).toEqual(['text', 'text', 'usage', 'end']);
    expect(texts(events)).toBe('Deep sleep comes first.');
    expect(ending(events)).toEqual({ type: 'end', ending: 'done' });
    expect(provider.requests[0]!.tools.map((tool) => tool.name)).toEqual(['get_overview', 'propose_changes']);
    expect(provider.requests[0]!.effort).toBe('medium');
    expect(talk.messages().map((message) => message.role)).toEqual(['user', 'assistant']);
  });

  it('runs the tools a reply asks for, and sends their answers back before the model goes on', async () => {
    const { provider, talk } = conversation([
      [call('a', 'get_overview', {}), call('b', 'get_overview', { more: true }), end('tool_calls')],
      [say('Two answers came back.'), end()]
    ]);
    const events = await all(talk.ask('How did the night go?', new AbortController().signal));
    expect(events.filter((event) => event.type === 'tool')).toHaveLength(2);
    expect(ending(events)).toEqual({ type: 'end', ending: 'done' });
    const second = provider.requests[1]!.messages;
    expect(second.at(-1)).toEqual({
      role: 'tool',
      results: [
        { id: 'a', content: '{"asked":{}}' },
        { id: 'b', content: '{"asked":{"more":true}}' }
      ]
    });
    // The request always ends with something said to the model, never with the model's own words.
    for (const request of provider.requests) expect(request.messages.at(-1)!.role).not.toBe('assistant');
  });

  it('stops when the visitor stops it, and keeps the conversation whole', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { talk } = conversation([
      [say('A long'), { type: 'pause', until: held }, say(' answer'), end()],
      [say('Again.'), end()]
    ]);
    const stop = new AbortController();
    const seen: LoopEvent[] = [];
    for await (const event of talk.ask('Tell me everything.', stop.signal)) {
      seen.push(event);
      if (event.type === 'text') stop.abort();
    }
    release();
    expect(texts(seen)).toBe('A long');
    expect(ending(seen)).toEqual({ type: 'end', ending: 'stopped' });
    expect(talk.messages().at(-1)).toEqual({ role: 'assistant', text: 'A long', calls: [] });
    const next = await all(talk.ask('Go on.', new AbortController().signal));
    expect(texts(next)).toBe('Again.');
  });

  it('holds to the calls and tools one message may set going', async () => {
    const asking = (n: number): Step[] => [call(`c${n}`, 'get_overview', {}), end('tool_calls')];
    const { provider, talk } = conversation(Array.from({ length: LIMITS.calls + 2 }, (_, n) => asking(n)));
    const events = await all(talk.ask('Keep looking.', new AbortController().signal));
    expect(provider.requests).toHaveLength(LIMITS.calls);
    expect(ending(events)).toEqual({ type: 'end', ending: 'limit' });

    const many = conversation([
      [...Array.from({ length: LIMITS.toolCalls + 3 }, (_, n) => call(`t${n}`, 'get_overview', {})), end('tool_calls')],
      [end()]
    ]);
    await all(many.talk.ask('Everything at once.', new AbortController().signal));
    const results = many.provider.requests[1]!.messages.at(-1);
    expect(results?.role).toBe('tool');
    const refused = results?.role === 'tool' ? results.results.filter((result) => result.failed) : [];
    expect(refused).toHaveLength(3);
  });

  it('waits on the visitor for a proposal, with no request open, and goes on from their decision', async () => {
    const { provider, talk } = conversation([
      [
        call('p', 'propose_changes', { at: 60 }),
        call('q', 'propose_changes', { at: 90 }),
        call('r', 'get_overview', {}),
        end('tool_calls')
      ],
      [say('Done as you said.'), end()]
    ]);
    const events = await all(talk.ask('Add a sound at a minute.', new AbortController().signal));
    const shown = events.filter((event) => event.type === 'proposal');
    expect(shown).toEqual([{ type: 'proposal', proposal: { id: 'proposal-1', tool: 'propose_changes', change: { at: 60 } } }]);
    expect(ending(events)).toEqual({ type: 'end', ending: 'waiting' });
    expect(talk.pending()?.id).toBe('proposal-1');
    expect(provider.requests).toHaveLength(1);

    const after = await all(talk.decide('accepted', new AbortController().signal));
    expect(texts(after)).toBe('Done as you said.');
    expect(talk.pending()).toBeNull();
    const answers = provider.requests[1]!.messages.at(-1);
    expect(answers?.role === 'tool' && answers.results.map((result) => [result.id, result.failed ?? false])).toEqual([
      ['q', true],
      ['r', false],
      ['p', false]
    ]);
    expect(answers?.role === 'tool' && answers.results.at(-1)!.content).toMatch(/accepted/);
  });

  it('answers a proposal left undecided when the visitor says something else, or stops', async () => {
    const { provider, talk } = conversation([
      [call('p', 'propose_changes', { at: 60 }), end('tool_calls')],
      [say('Fine.'), end()]
    ]);
    await all(talk.ask('Add a sound.', new AbortController().signal));
    await all(talk.ask('Never mind that.', new AbortController().signal));
    const sent = provider.requests[1]!.messages;
    expect(sent.at(-2)).toEqual({ role: 'tool', results: [{ id: 'p', content: expect.stringMatching(/Stopped/) }] });
    expect(sent.at(-1)).toEqual({ role: 'user', text: 'Never mind that.' });
  });

  it('gives a refused input back to the model, and ends the turn when the same tool is refused twice', async () => {
    const { provider, talk } = conversation([
      [call('a', 'propose_changes', { at: -5 }), end('tool_calls')],
      [call('b', 'propose_changes', { at: -1 }), end('tool_calls')],
      [say('Never reached.'), end()]
    ]);
    const events = await all(talk.ask('A sound before the night began.', new AbortController().signal));
    expect(provider.requests).toHaveLength(2);
    const first = provider.requests[1]!.messages.at(-1);
    expect(first?.role === 'tool' && first.results[0]).toEqual({
      id: 'a',
      content: 'at must be 0 or more seconds into the night',
      failed: true
    });
    expect(ending(events)).toEqual({ type: 'end', ending: 'tool_failed' });
  });

  it('tries once more when the provider is busy before anything came, and never after', async () => {
    const busy = conversation([[fail('overloaded')], [say('Here now.'), end()]]);
    expect(texts(await all(busy.talk.ask('Hello?', new AbortController().signal)))).toBe('Here now.');

    const twice = conversation([[fail('overloaded')], [fail('overloaded')]]);
    const events = await all(twice.talk.ask('Hello?', new AbortController().signal));
    expect(ending(events)).toMatchObject({ type: 'end', ending: 'failed', error: { kind: 'overloaded' } });

    const late = conversation([
      [say('Half'), fail('overloaded')],
      [say('Never.'), end()]
    ]);
    const cut = await all(late.talk.ask('Hello?', new AbortController().signal));
    expect(ending(cut)).toMatchObject({ ending: 'failed' });
    expect(late.provider.left()).toBe(1);

    const key = conversation([[fail('bad_key')], [say('Never.'), end()]]);
    expect(ending(await all(key.talk.ask('Hello?', new AbortController().signal)))).toMatchObject({ error: { kind: 'bad_key' } });
    expect(key.provider.left()).toBe(1);
  });

  it('does not send a call that could carry the visit past its cap', async () => {
    const { provider, talk, budget } = conversation(
      [
        [say('One.'), used({ input: 2000, output: 1500 }), end()],
        [say('Two.'), end()]
      ],
      { cap: 0.03 }
    );
    expect(texts(await all(talk.ask('One?', new AbortController().signal)))).toBe('One.');
    expect(budget.spent().usd).toBeCloseTo(0.019, 10);
    const events = await all(talk.ask('Two?', new AbortController().signal));
    expect(ending(events)).toEqual({ type: 'end', ending: 'cap' });
    expect(provider.requests).toHaveLength(1);
  });

  it('ends on a decline, or on an answer cut short, with what came kept', async () => {
    const declined = conversation([[say('I would rather'), end('declined')]]);
    expect(ending(await all(declined.talk.ask('Diagnose me.', new AbortController().signal)))).toEqual({ type: 'end', ending: 'declined' });
    const cut = conversation([[say('A very long'), end('length')]]);
    expect(ending(await all(cut.talk.ask('Write a book.', new AbortController().signal)))).toEqual({ type: 'end', ending: 'length' });
  });
});
