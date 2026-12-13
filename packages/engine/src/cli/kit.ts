// The command line for the scoring kit: a folder that someone who scores sleep can open without
// the app. Three nights as EDF+, with nothing scored in them; a printable set of epochs from them to
// score blind; the answers, apart; and a page of instructions.

import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { deviceById } from '../devices.ts';
import {
  KIT_NIGHTS,
  SHOWN,
  annotationsCsv,
  blindEpochs,
  epochSvg,
  epochsCsv,
  epochsHtml,
  instructions,
  kitConfig,
  nightsCsv,
  stagesCsv,
  type PageChannel
} from '../export/kit.ts';
import { recordNight } from '../export/recording.ts';
import { truthOf } from '../export/truth.ts';
import { fitFor } from '../lens/fit.ts';
import { createNight, type EngineNight } from '../night.ts';
import { EPOCH } from '../score/labels.ts';
import type { Lens } from '../types.ts';
import type { RecordingJob } from './record-thread.ts';
import { writeRecording } from './write.ts';

const USAGE = `Usage: npm run kit -- --out <folder>

Writes a scoring kit to a folder that is new or empty: three simulated nights as a sleep
laboratory records them, as EDF+ with nothing scored in them (nights/); a printable set of
epochs from them to score blind (epochs/epochs.html); the answers, apart (answers/); and a page
that says what is where (instructions.txt). The same command writes the same files.

  --out <folder>     where the kit goes
  --threads <n>      how many threads make each recording (default: one a core, up to eight)`;

/** How tall each channel of a page of the blind set is drawn: microvolts for a unit of the drawing, and the scale bar. */
const DRAWN: Record<string, { scale: number; bar: number }> = {
  'F4-M1': { scale: 2, bar: 50 },
  'C4-M1': { scale: 2, bar: 50 },
  'O2-M1': { scale: 2, bar: 50 },
  'E1-M2': { scale: 2, bar: 50 },
  'E2-M2': { scale: 2, bar: 50 },
  Chin: { scale: 1, bar: 20 }
};

try {
  const { values } = parseArgs({ options: { out: { type: 'string' }, threads: { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help) {
    console.log(USAGE);
  } else {
    const out = values.out;
    if (!out) throw new RangeError(`--out is needed: the folder the kit goes in.\n\n${USAGE}`);
    if (existsSync(out) && (!statSync(out).isDirectory() || readdirSync(out).length > 0))
      throw new RangeError(`${out} is not an empty folder. The kit goes in a folder that is new or empty.`);
    const threads = values.threads === undefined ? undefined : Number(values.threads);
    if (threads !== undefined && (!Number.isInteger(threads) || threads < 1))
      throw new RangeError(`--threads must be a whole number from 1, not "${values.threads}".`);
    const began = performance.now();
    for (const folder of ['nights', 'epochs', 'answers']) mkdirSync(join(out, folder), { recursive: true });

    const lab = deviceById('psg');
    const made: { night: EngineNight; lens: Lens }[] = [];
    for (const entry of KIT_NIGHTS) {
      const config = kitConfig(entry);
      const night = createNight(config);
      const lens: Lens = { device: lab.id, fit: fitFor(config.sleeper.headCircumferenceCm), room: config.night.room };
      // The recording holds nothing a scorer would write, but the lights: the answers are apart.
      const job: RecordingJob = { config, lens, options: { format: 'edf', blind: true } };
      const recording = recordNight(night, lens, job.options);
      await writeRecording(join(out, 'nights', `${entry.file}.edf`), recording, job, threads);
      writeFileSync(join(out, 'answers', `${entry.file}.stages.csv`), stagesCsv(night));
      writeFileSync(join(out, 'answers', `${entry.file}.annotations.csv`), annotationsCsv(night));
      writeFileSync(join(out, 'answers', `${entry.file}.truth.json`), `${JSON.stringify(truthOf(night))}\n`);
      console.log(`nights/${entry.file}.edf: ${recording.channels.length} channels, ${(recording.bytes / 1048576).toFixed(1)} MB.`);
      made.push({ night, lens });
    }

    // The blind set, drawn from the nights as the laboratory recorded them, by the night's own clock.
    const chosen = blindEpochs(made.map(({ night }) => night.score.labels));
    const pages = chosen.map((one, at) => {
      const { night, lens } = made[one.night]!;
      const block = night.signals(lens, { from: one.epoch * EPOCH, to: (one.epoch + 1) * EPOCH });
      const channels: PageChannel[] = SHOWN.map((label) => {
        const stream = block.streams.find((each) => each.channels.includes(label));
        if (!stream) throw new Error(`The laboratory has no channel called ${label}.`);
        return { label, rate: stream.rate, data: stream.data[stream.channels.indexOf(label)]!, ...DRAWN[label]! };
      });
      return epochSvg(at + 1, chosen.length, channels);
    });
    writeFileSync(join(out, 'epochs', 'epochs.html'), epochsHtml(pages));
    writeFileSync(join(out, 'answers', 'epochs.csv'), epochsCsv(chosen));
    writeFileSync(join(out, 'answers', 'nights.csv'), nightsCsv());
    writeFileSync(
      join(out, 'instructions.txt'),
      instructions(
        lab.channels.map((channel) => channel.fileLabel),
        'npm run kit -- --out <folder>'
      )
    );
    console.log(`epochs/epochs.html: ${chosen.length} epochs to score blind. answers/: the key.`);
    console.log(`${out}: the kit, in ${((performance.now() - began) / 1000).toFixed(1)} s. Start with instructions.txt.`);
  }
} catch (error) {
  if (error instanceof RangeError || (error instanceof Error && 'code' in error && error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION')) {
    console.error(error.message);
    process.exitCode = 2;
  } else throw error;
}
