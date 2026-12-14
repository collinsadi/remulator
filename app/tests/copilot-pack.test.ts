import { describe, expect, it } from 'vitest';
import { CATALOGUE, REASONS } from '@remulator/engine';
import { ACTIONS } from '../src/actions/actions.ts';
import { PACK_NAME, referencePack } from '../src/copilot/pack.ts';
import { CONDITION_WORDS, NOT_A_DIAGNOSIS } from '../src/sheets/given.ts';

describe('the reference pack', () => {
  const pack = referencePack();

  it('is the same text, byte for byte, each time it is made', () => {
    expect(referencePack()).toBe(pack);
  });

  it('holds every scoring rule, every device, every condition, and says it is a simulator', () => {
    expect(pack.startsWith(`# ${PACK_NAME}\n\n${NOT_A_DIAGNOSIS}`)).toBe(true);
    for (const reason of REASONS) expect(pack).toContain(reason);
    for (const device of CATALOGUE) expect(pack).toContain(`### ${device.name} (${device.id})`);
    for (const words of CONDITION_WORDS) expect(pack).toContain(`- ${words.name}: ${words.does}`);
    // And that a rat's day is shown too, and where.
    expect(pack).toMatch(/## A laboratory rat\n\n- The Studio also shows a laboratory rat’s day, on a bench of its own/);
  });

  it('says where on the page each thing a visitor can do is done, with its key, and that the palette finds them all', () => {
    expect(pack).toContain(
      '## What a visitor can do, and where\n\n- Every one of these is also found by typing a few of its words in the palette'
    );
    for (const action of ACTIONS) expect(pack).toContain(`\n- ${action.title}: `);
    expect(pack).toContain('\n- Set up the night: the dock along the foot of the page.\n');
    expect(pack).toContain('\n- Go to the next REM period: the transport under the traces; the key R.\n');
    expect(pack).toContain('\n- Stop a breath, here: the plus at the end of the transport, at the moment the playhead is at.\n');
    expect(pack).toContain('\n- Save this night as files: the Night sheet, from the dock.\n');
    expect(pack).toContain('\n- Stream this night live to a program on this computer: the Files sheet, from the Night sheet.\n');
    expect(pack).toContain('\n- Go to the fitting room: the Band sheet, from the dock.\n');
    expect(pack).toContain(
      '\n- Score this page N2, settled sleep: the transport under the traces; the key 2; only while a stretch is scored by hand.\n'
    );
  });

  it('is long enough to be kept in a provider’s cache, and short enough to cost little', () => {
    // A cache keeps a prefix of 1,024 tokens or more; about 3.5 characters make a token.
    expect(pack.length).toBeGreaterThan(1024 * 4);
    expect(pack.length).toBeLessThan(60_000);
  });

  it('carries no address of any kind', () => {
    expect(pack).not.toMatch(/https?:|www\.|\.com\b|\.org\b/);
  });
});
