import { describe, expect, it } from 'vitest';
import { browserNote, checkServer, onThisComputer } from '../src/copilot/local.ts';

const ORIGIN = 'https://example.org';
const answering =
  (status: number, body: string, seen: { url?: string; headers?: HeadersInit } = {}): typeof fetch =>
  (url, init) => {
    seen.url = String(url);
    seen.headers = init?.headers;
    return Promise.resolve(new Response(body, { status }));
  };
const unreached: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'));
const allowed = () => Promise.resolve(false);

describe('a server on this computer', () => {
  it('may be at localhost or 127.0.0.1 over http, and nowhere else', () => {
    expect(onThisComputer('http://localhost:11434/v1')).toBe(true);
    expect(onThisComputer('http://127.0.0.1:1234/v1')).toBe(true);
    // The page's policy cannot name these: a request to them would be refused by the browser.
    for (const address of [
      'https://localhost:8443/v1',
      'http://[::1]:8080/v1',
      'http://192.168.1.5:11434/v1',
      'http://example.org/v1',
      'not an address'
    ])
      expect(onThisComputer(address)).toBe(false);
    expect(onThisComputer('http://name:secret@localhost:1234/v1')).toBe(false);
  });

  it('is said to be out of reach in Safari and on an iPhone, and to need a yes in the others', () => {
    const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';
    const iphoneChrome =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1';
    const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
    const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:153.0) Gecko/20100101 Firefox/153.0';
    expect(browserNote(safari)?.more).toMatch(/^Safari.*does not let/);
    expect(browserNote(iphoneChrome)?.more).toMatch(/does not let/);
    expect(browserNote(chrome)?.more).toMatch(/needs a yes/);
    expect(browserNote(firefox)?.more).toMatch(/needs a yes/);
    expect(browserNote('curl/8.0')).toBeNull();
    // What stays in view is a line short enough for a phone, and says as much.
    for (const agent of [safari, iphoneChrome, chrome, firefox]) expect(browserNote(agent)!.line.length).toBeLessThanOrEqual(50);
    expect(browserNote(safari)?.line).toMatch(/cannot reach/);
    expect(browserNote(chrome)?.line).toMatch(/needs a yes/);
  });
});

describe('the check of a server on this computer', () => {
  it('lists the models a server offers, asking with the key where there is one', async () => {
    const seen: { url?: string; headers?: HeadersInit } = {};
    const body = JSON.stringify({ object: 'list', data: [{ id: 'llama3.2' }, { id: 'qwen3' }] });
    const found = await checkServer('http://localhost:11434/v1/', {
      key: 'local-key',
      origin: ORIGIN,
      fetcher: answering(200, body, seen),
      refused: allowed
    });
    expect(found).toEqual({ ok: true, models: ['llama3.2', 'qwen3'] });
    expect(seen.url).toBe('http://localhost:11434/v1/models');
    expect(seen.headers).toEqual({ Authorization: 'Bearer local-key' });
    await checkServer('http://localhost:11434/v1', { key: null, origin: ORIGIN, fetcher: answering(200, body, seen), refused: allowed });
    expect(seen.headers).toEqual({});
  });

  it('says why, in a sentence, wherever it fails', async () => {
    const check = (fetcher: typeof fetch, refused = allowed, address = 'http://localhost:1234/v1') =>
      checkServer(address, { key: null, origin: ORIGIN, fetcher, refused });
    const why = async (...args: Parameters<typeof check>) => {
      const found = await check(...args);
      if (found.ok) throw new Error('it did not fail');
      return found.why;
    };
    expect(await why(unreached, allowed, 'http://192.168.1.5:1234/v1')).toMatch(/must be on this computer/);
    expect(await why(unreached, () => Promise.resolve(true))).toMatch(/told not to let this site reach/);
    const nothing = await why(unreached);
    expect(nothing).toMatch(/Nothing answered/);
    expect(nothing).toContain(`OLLAMA_ORIGINS names ${ORIGIN}`);
    expect(await why(answering(401, '{}'))).toMatch(/wants a key/);
    expect(await why(answering(404, 'Not Found'))).toMatch(/end in \/v1/);
    expect(await why(answering(200, '<html></html>'))).toMatch(/end in \/v1/);
    expect(await why(answering(200, JSON.stringify({ data: [] })))).toMatch(/no model to offer/);
    for (const sentence of [nothing, await why(answering(500, ''))]) expect(sentence).not.toMatch(/\b[45]\d\d\b/);
  });
});
