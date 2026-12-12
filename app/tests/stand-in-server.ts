// A server on this computer that answers as a provider would, for tests of the Copilot's clients:
// streams in Anthropic's form and in the chat form, and each failure a provider can send. No model
// is called. Every request it was sent is kept, headers and body, to be looked at after.

import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Asked {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown> | null;
}

export type Reply =
  | { kind: 'json'; status: number; body: unknown; headers?: Record<string, string> }
  /** Server-sent events: each item one event, with or without a name; a string is sent as it is. */
  | { kind: 'stream'; events: ({ event?: string; data: unknown } | string)[] }
  /** The connection is closed with nothing sent. */
  | { kind: 'drop' };

export interface StandIn {
  url: string;
  asked: Asked[];
  /** Says what the next requests get, in order. */
  answer(...replies: Reply[]): void;
  close(): Promise<void>;
}

export async function standIn(): Promise<StandIn> {
  const asked: Asked[] = [];
  const queue: Reply[] = [];
  const server: Server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
    request.on('end', () => {
      asked.push({
        method: request.method ?? '',
        path: request.url ?? '',
        headers: request.headers,
        body: text ? (JSON.parse(text) as Record<string, unknown>) : null
      });
      const reply = queue.shift() ?? {
        kind: 'json',
        status: 500,
        body: { error: { type: 'api_error', message: 'The stand-in has no answer left.' } }
      };
      if (reply.kind === 'drop') return void request.socket.destroy();
      if (reply.kind === 'json') {
        response.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers });
        return void response.end(JSON.stringify(reply.body));
      }
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      for (const item of reply.events)
        response.write(
          typeof item === 'string' ? item : `${item.event ? `event: ${item.event}\n` : ''}data: ${JSON.stringify(item.data)}\n\n`
        );
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    asked,
    answer: (...replies) => void queue.push(...replies),
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

/** Anthropic's stream for a reply: its blocks, how it stopped, and what it used. */
export function anthropicStream(
  blocks: (
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: unknown }
    | { type: 'thinking'; thinking: string; signature: string }
  )[],
  stop = 'end_turn',
  usage: Record<string, unknown> = { input_tokens: 900, output_tokens: 60 }
): Reply {
  const events: { event?: string; data: unknown }[] = [
    {
      event: 'message_start',
      data: {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-sonnet-5-5',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { ...usage, output_tokens: 1 }
        }
      }
    },
    { event: 'ping', data: { type: 'ping' } }
  ];
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      events.push({
        event: 'content_block_start',
        data: { type: 'content_block_start', index, content_block: { type: 'text', text: '' } }
      });
      for (const piece of block.text.match(/.{1,12}/gs) ?? [])
        events.push({
          event: 'content_block_delta',
          data: { type: 'content_block_delta', index, delta: { type: 'text_delta', text: piece } }
        });
    } else if (block.type === 'thinking') {
      events.push({
        event: 'content_block_start',
        data: { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } }
      });
      events.push({
        event: 'content_block_delta',
        data: { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: block.thinking } }
      });
      events.push({
        event: 'content_block_delta',
        data: { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: block.signature } }
      });
    } else {
      events.push({
        event: 'content_block_start',
        data: { type: 'content_block_start', index, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } }
      });
      const json = JSON.stringify(block.input);
      for (const piece of [json.slice(0, Math.ceil(json.length / 2)), json.slice(Math.ceil(json.length / 2))])
        events.push({
          event: 'content_block_delta',
          data: { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: piece } }
        });
    }
    events.push({ event: 'content_block_stop', data: { type: 'content_block_stop', index } });
  });
  events.push({ event: 'message_delta', data: { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage } });
  events.push({ event: 'message_stop', data: { type: 'message_stop' } });
  return { kind: 'stream', events };
}
