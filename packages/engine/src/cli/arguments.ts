import { parseArgs } from 'node:util';

export interface NightArguments {
  seed: number;
  device: string;
  out: string;
}

export const USAGE = `Usage: npm run night -- --seed <whole number> --device <device id> --out <file.edf>

Writes one simulated night, as one device would record it, to an EDF+ file.

  --seed    the night's seed: the same seed and settings always give the same file
  --device  the device to record with, for example psg for the lab reference
  --out     where to write the file`;

export class UsageError extends Error {}

/** Reads the command line. Throws UsageError with a sentence that says what is wrong. */
export function readArguments(argv: readonly string[]): NightArguments | 'help' {
  let values: { seed?: string; device?: string; out?: string; help?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        seed: { type: 'string' },
        device: { type: 'string' },
        out: { type: 'string' },
        help: { type: 'boolean', short: 'h' }
      },
      strict: true
    }));
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  if (values.help) return 'help';

  const missing = (['seed', 'device', 'out'] as const).filter((name) => values[name] === undefined);
  if (missing.length) throw new UsageError(`Missing ${missing.map((name) => `--${name}`).join(', ')}.`);

  const seed = Number(values.seed);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new UsageError(`--seed must be a whole number from 0 to 4294967295, not "${values.seed}".`);
  }
  if (!/\.(edf|bdf)$/i.test(values.out!)) throw new UsageError(`--out must end in .edf or .bdf, not "${values.out}".`);

  return { seed, device: values.device!, out: values.out! };
}
