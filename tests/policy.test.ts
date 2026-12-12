import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, hostConfiguration, securityHeaders } from '../app/policy.ts';

const root = join(import.meta.dirname, '..');

describe('the page policy', () => {
  const header = contentSecurityPolicy('header');
  const page = contentSecurityPolicy('page');

  it('never allows inline or evaluated script, or inline style by the back door', () => {
    for (const policy of [header, page]) {
      expect(policy).not.toContain("'unsafe-inline'");
      expect(policy).not.toContain("'unsafe-eval'");
      // Its own scripts, which may put WebAssembly together, and nothing else.
      expect(/script-src ([^;]+)/.exec(policy)![1]).toBe("'self' 'wasm-unsafe-eval'");
      expect(policy).toContain("object-src 'none'");
    }
  });

  it("lets the page talk to itself, to the Copilot's two providers and to this computer, the bridge among it, and nowhere else", () => {
    for (const policy of [header, page])
      expect(/connect-src ([^;]+)/.exec(policy)![1]!.split(' ')).toEqual([
        "'self'",
        'blob:',
        'https://api.anthropic.com',
        'https://openrouter.ai',
        'http://localhost:*',
        'http://127.0.0.1:*',
        'ws://127.0.0.1:*'
      ]);
  });

  it('allows a style block only by the hash of its contents', () => {
    const style = /style-src ([^;]+)/.exec(header)![1]!.split(' ');
    expect(style[0]).toBe("'self'");
    for (const source of style.slice(1)) expect(source).toMatch(/^'sha256-[A-Za-z0-9+/]{43}='$/);
  });

  it('says who may frame the page in the header, where that can be said', () => {
    expect(header).toContain("frame-ancestors 'none'");
    expect(page).not.toContain('frame-ancestors');
  });

  it('is what the host is told to send', () => {
    const written = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as unknown;
    expect(written).toEqual(hostConfiguration());
    expect(securityHeaders()['Content-Security-Policy']).toBe(header);
  });
});
