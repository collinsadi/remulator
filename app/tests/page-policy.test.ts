import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from '../policy.ts';

const read = (path: string): string => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

describe('the UI library under the page policy', () => {
  it('is told there is no nonce, on each page that runs it, so its styles come as constructed sheets', () => {
    for (const page of ['studio/index.html', 'bench.html']) expect(read(page), page).toContain('<meta property="csp-nonce" />');
  });

  it('has its layer named first in the page’s stylesheet, so its styles stay under the page’s own', () => {
    const css = read('src/styles/app.css');
    const named = css.indexOf('@layer ui-sdk;');
    expect(named).toBeGreaterThanOrEqual(0);
    expect(named).toBeLessThan(css.indexOf("@import 'tailwindcss';"));
  });

  it('allows no inline style but the glass kit’s, by hash', () => {
    const styles = contentSecurityPolicy('page')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('style-src '));
    expect(styles).toBeDefined();
    expect(styles).not.toContain('unsafe-inline');
  });
});
