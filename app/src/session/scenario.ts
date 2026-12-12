// The night as a scenario: what makes the same night again, as a file to keep or send. It holds
// what a share link holds, written out to be read: the setup as the Studio keeps it, the
// configuration the engine makes the night from, the lens the band records it through, and the
// link itself. The night command makes it again from the file.

import { MODEL_VERSION, SCENARIO_SCHEMA } from '@remulator/engine';
import { linkOf } from './link';
import { configOf, lensOf, type Setup } from './setup';

/** `page` is the address of the Studio, without its fragment: the link is made from it. */
export function scenarioOf(setup: Setup, page: string): string {
  const scenario = {
    schema: SCENARIO_SCHEMA,
    model: MODEL_VERSION,
    link: page + linkOf(setup),
    setup,
    config: configOf(setup),
    lens: lensOf(setup)
  };
  return `${JSON.stringify(scenario, null, 2)}\n`;
}

/** The start of each file's name: the sleeper and the night's number, as the Studio names them. */
export const fileNameOf = (setup: Pick<Setup, 'sleeperId' | 'seed'>, what: string): string =>
  `remulator-${setup.sleeperId}-${setup.seed}-${what}`;
