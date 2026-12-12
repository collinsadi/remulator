// A scenario: what makes a night again, and how it was recorded, as a file to keep or send. The
// Studio writes it, and the night command reads it back. Its form has a number of its own, and it
// names the model that made it: a scenario of another form, or of another model, is refused
// rather than read as well as it can be, since it would not make the same night.

import type { Lens, NightConfig } from '../types.ts';
import { MODEL_VERSION } from '../version.ts';

/** The number of the scenario's own form. */
export const SCENARIO_SCHEMA = 1;

/** What a scenario holds that makes its night and its recording. What else it holds is for people. */
export interface Scenario {
  readonly config: NightConfig;
  readonly lens: Lens;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads a scenario from its text. What is wrong with one is said in a sentence, as a RangeError. */
export function readScenario(text: string): Scenario {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch (error) {
    throw new RangeError(`It is not JSON (${error instanceof Error ? error.message : String(error)}).`, { cause: error });
  }
  if (!isRecord(read)) throw new RangeError('It holds no scenario.');
  if (read.schema !== SCENARIO_SCHEMA) {
    throw new RangeError(`It is a scenario of form ${String(read.schema)}, and only form ${SCENARIO_SCHEMA} is read.`);
  }
  if (read.model !== MODEL_VERSION) {
    throw new RangeError(
      `It was made by model ${String(read.model)}, and this engine is model ${MODEL_VERSION}: it would make another night.`
    );
  }
  const { config, lens } = read;
  if (!isRecord(config) || !isRecord(lens) || typeof lens.device !== 'string') {
    throw new RangeError('It holds no night: a scenario holds the configuration of its night and the lens it was recorded through.');
  }
  return { config: config as unknown as NightConfig, lens: lens as unknown as Lens };
}
