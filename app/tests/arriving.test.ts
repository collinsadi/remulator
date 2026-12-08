import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrive, type Arriving } from '../src/stage/arriving';

/** A site that holds these files, each sent in pieces of `piece` bytes. */
const site = (files: Record<string, Uint8Array | string>, piece = 4): typeof fetch =>
  (async (asked: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal?.aborted) throw new DOMException('given up', 'AbortError');
    const name = String(asked).replace(/^.*\//, '');
    const held = files[name];
    if (held === undefined) return new Response(null, { status: 404 });
    const bytes = typeof held === 'string' ? new TextEncoder().encode(held) : held;
    let sent = 0;
    return new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent >= bytes.length) return controller.close();
          controller.enqueue(bytes.slice(sent, sent + piece));
          sent += piece;
        }
      })
    );
  }) as typeof fetch;

const listed = (files: Record<string, number>): string =>
  JSON.stringify({ files: Object.entries(files).map(([name, bytes]) => ({ name, bytes })) });

afterEach(() => vi.unstubAllGlobals());

describe('a sleeper’s files, arriving', () => {
  const at = 'http://site.test/pack/sleepers/one/sleeper.gltf';

  it('are read as files always were where the pack has no list of them', async () => {
    vi.stubGlobal('fetch', site({ 'sleeper.gltf': '{}' }));
    const told: Arriving[] = [];
    expect(await arrive(at, (now) => told.push(now))).toBeNull();
    expect(told).toEqual([]);
  });

  it('are read as files always were where the list is of another file’s needs', async () => {
    vi.stubGlobal('fetch', site({ 'contents.json': listed({ 'sleeper.gltf': 2 }), 'head.gltf': '{}' }));
    expect(await arrive('http://site.test/pack/sleepers/one/head.gltf', () => undefined)).toBeNull();
  });

  it('tell how much has come, from none of it to all of it, and never more than all', async () => {
    const data = new Uint8Array(4000).fill(7);
    vi.stubGlobal(
      'fetch',
      site({ 'contents.json': listed({ 'sleeper.gltf': 2, 'sleeper.bin': 4000 }), 'sleeper.gltf': '{}', 'sleeper.bin': data }, 64)
    );
    const told: Arriving[] = [];
    const arrived = await arrive(at, (now) => told.push(now));
    expect(arrived).not.toBeNull();
    expect(told[0]).toEqual({ come: 0, all: 4002 });
    expect(told.at(-1)).toEqual({ come: 4002, all: 4002 });
    for (const [place, now] of told.entries()) {
      expect(now.all).toBe(4002);
      expect(now.come).toBeLessThanOrEqual(4002);
      if (place > 0) expect(now.come).toBeGreaterThanOrEqual(told[place - 1]!.come);
    }
    // It is told as it comes, and not only at its end; and not once for every piece.
    expect(told.length).toBeGreaterThan(10);
    expect(told.length).toBeLessThan(250);
    arrived!.dispose();
  });

  it('are kept under addresses of the page’s own, which the loaders are given in place of theirs', async () => {
    vi.stubGlobal(
      'fetch',
      site({ 'contents.json': listed({ 'sleeper.gltf': 2, 'skin.png': 3 }), 'sleeper.gltf': '{}', 'skin.png': 'png' })
    );
    const arrived = (await arrive(at, () => undefined))!;
    const kept = arrived.kept('http://site.test/pack/sleepers/one/skin.png');
    expect(kept).toMatch(/^blob:/);
    expect(arrived.manager.resolveURL('http://site.test/pack/sleepers/one/skin.png')).toBe(kept);
    expect(await (await import('node:buffer')).resolveObjectURL(kept)?.text()).toBe('png');
    // A file that was not listed keeps its address: it is asked for where it is.
    expect(arrived.manager.resolveURL('http://site.test/pack/sleepers/one/other.png')).toBe('http://site.test/pack/sleepers/one/other.png');
    // Once what reads them has read them, the bytes are let go.
    arrived.dispose();
    expect(arrived.kept('http://site.test/pack/sleepers/one/skin.png')).toBe('http://site.test/pack/sleepers/one/skin.png');
  });

  it('do not arrive if one of them does not', async () => {
    vi.stubGlobal('fetch', site({ 'contents.json': listed({ 'sleeper.gltf': 2, 'sleeper.bin': 9 }), 'sleeper.gltf': '{}' }));
    await expect(arrive(at, () => undefined)).rejects.toThrow('sleeper.bin did not come');
  });

  it('can be given up', async () => {
    vi.stubGlobal('fetch', site({ 'contents.json': listed({ 'sleeper.gltf': 2 }), 'sleeper.gltf': '{}' }));
    const stop = new AbortController();
    stop.abort();
    await expect(arrive(at, () => undefined, stop.signal)).rejects.toThrow('given up');
  });
});
