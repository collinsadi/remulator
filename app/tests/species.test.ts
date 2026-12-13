import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PEOPLE, SPECIES } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../src/actions/actions.ts';
import { RIBBON_ROWS } from '../src/transport/ribbon.ts';

describe('a species, as the page has it', () => {
  it('draws each stage in a colour the page has', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/styles/app.css'), 'utf8');
    for (const species of SPECIES) for (const stage of species.stages) expect(css, species.id).toContain(`--color-stage-${stage.colour}:`);
  });

  it('scores a page as each of a person’s stages by the key the species gives it, in their order', () => {
    const saying = ACTIONS.filter((action) => action.id.startsWith('say-'));
    expect(saying.map((action) => [action.id, 'key' in action ? action.key : null])).toEqual(
      PEOPLE.stages.map((stage) => [`say-${stage.name.toLowerCase()}`, stage.key])
    );
  });

  it('lays out the ribbon in the rows the species gives, wake at the top and deep sleep at the bottom', () => {
    expect(RIBBON_ROWS).toEqual(['W', 'R', 'N1', 'N2', 'N3']);
  });
});
