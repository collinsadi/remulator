import { parseArgs } from 'node:util';

export interface NightArguments {
  seed: number;
  device: string;
  out: string;
  /** The sleeper's age in years. */
  age: number;
  sex: 'female' | 'male';
  /** The channels to write, by label. Left out, all of the device's. */
  channels?: string[];
  /** False to write only the truth beside where the file would be. */
  signals: boolean;
  /** How many threads make the recording. Left out, one for each core of the machine, up to eight. */
  threads?: number;
}

export const USAGE = `Usage: npm run night -- --seed <whole number> --device <device id> --out <file.edf>

Writes one simulated night, as one device would record it, to an EDF+ file, and beside it
<file>.truth.json: the stages, every event and the settings that make the same night again.

  --seed        the night's seed: the same seed and settings always give the same file
  --device      the device to record with, for example psg for the lab reference
  --out         where to write the file; a name ending in .bdf gets the 24-bit form
  --age         the sleeper's age in years, 18 to 85 (25 if left out)
  --sex         female or male (female if left out)
  --channels    the channels to write, by label and separated by commas (all if left out)
  --truth-only  write the truth and no recording
  --threads     how many threads make the recording, 1 to 64 (one for each core, up to 8, if left out)`;

export class UsageError extends Error {}

/** Reads the command line. Throws UsageError with a sentence that says what is wrong. */
export function readArguments(argv: readonly string[]): NightArguments | 'help' {
  let values: {
    seed?: string;
    device?: string;
    out?: string;
    age?: string;
    sex?: string;
    channels?: string;
    'truth-only'?: boolean;
    threads?: string;
    help?: boolean;
  };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        seed: { type: 'string' },
        device: { type: 'string' },
        out: { type: 'string' },
        age: { type: 'string' },
        sex: { type: 'string' },
        channels: { type: 'string' },
        'truth-only': { type: 'boolean' },
        threads: { type: 'string' },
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

  const age = values.age === undefined ? 25 : Number(values.age);
  if (!(age >= 18 && age <= 85)) throw new UsageError(`--age must be a number from 18 to 85, not "${values.age}".`);
  const sex = values.sex ?? 'female';
  if (sex !== 'female' && sex !== 'male') throw new UsageError(`--sex must be female or male, not "${values.sex}".`);

  const read: NightArguments = { seed, device: values.device!, out: values.out!, age, sex, signals: !values['truth-only'] };
  if (values.channels !== undefined) {
    read.channels = values.channels
      .split(',')
      .map((label) => label.trim())
      .filter(Boolean);
    if (read.channels.length === 0) throw new UsageError('--channels names no channel.');
  }
  if (values.threads !== undefined) {
    const threads = Number(values.threads);
    if (!Number.isInteger(threads) || threads < 1 || threads > 64) {
      throw new UsageError(`--threads must be a whole number from 1 to 64, not "${values.threads}".`);
    }
    read.threads = threads;
  }
  return read;
}
