// The command line for writing a night to a file. For now it reads its arguments and stops:
// the engine that makes the night is not built yet.

import { readArguments, USAGE, UsageError } from './arguments.ts';

try {
  const read = readArguments(process.argv.slice(2));
  if (read === 'help') {
    console.log(USAGE);
  } else {
    console.error(
      `Seed ${read.seed}, device "${read.device}", to ${read.out}.\n` + 'The engine cannot make a night yet, so nothing was written.'
    );
    process.exitCode = 1;
  }
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  console.error(`${error.message}\n\n${USAGE}`);
  process.exitCode = 2;
}
