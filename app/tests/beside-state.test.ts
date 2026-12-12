import { describe, expect, it } from 'vitest';
import type { OpenNight } from '../src/engine/client.ts';
import { toldOf, type HeldState } from '../src/engine/useBeside.ts';
import { configOf, firstSetup, withSeed } from '../src/session/setup.ts';

const first = configOf(firstSetup());
const next = configOf(withSeed(firstSetup(), firstSetup().seed + 1));
// The night itself is not read here: only whose it is.
const night = { stages: 'the first night' } as unknown as OpenNight;

describe('what is told of the other night', () => {
  it('is the night made, while it is the night wanted', () => {
    const held: HeldState = { status: 'ready', night, of: first };
    expect(toldOf(held, first)).toBe(held);
  });

  it('is that it is being made, from the moment another is wanted, and never the last one’s figures', () => {
    expect(toldOf({ status: 'ready', night, of: first }, next)).toEqual({ status: 'making' });
    expect(toldOf({ status: 'making', of: first }, next)).toEqual({ status: 'making' });
  });

  it('is never another night’s failure', () => {
    const failed: HeldState = { status: 'failed', message: 'The engine stopped.', again: () => undefined, of: first };
    expect(toldOf(failed, first)).toBe(failed);
    expect(toldOf(failed, next)).toEqual({ status: 'making' });
  });

  it('is nothing, while nothing is asked for', () => {
    expect(toldOf({ status: 'none' }, null)).toEqual({ status: 'none' });
    expect(toldOf({ status: 'none' }, first)).toEqual({ status: 'none' });
  });
});
