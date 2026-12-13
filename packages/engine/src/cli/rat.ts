// The command line for a rat's day: a laboratory rat on 12 hours of light and 12 of dark, as its
// stages in epochs of four seconds, and as an implant records it.

import { closeSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  createRatSignals,
  ratDay,
  ratEvidence,
  ratEvidenceJson,
  ratFile,
  ratImplantById,
  ratImplantFromFile,
  ratScoredCsv,
  ratStagesCsv,
  ratTruthCsv,
  recordRat,
  scoreRat,
  type RatImplant
} from '../rat/index.ts';

const USAGE = `Usage: npm run rat -- --seed <n> [--hypnogram <file.csv>] [--edf <file.edf>] [--scored <file.csv>]

Makes a simulated laboratory rat's day, from lights-on. Its stages go in a CSV file: one row for
each epoch of four seconds, wake (W), NREM or REM, with the time of day, whether the epoch is in a
long wake (over five minutes) or in the intermediate stage before REM, and whether the lights are
on. Its recording goes in an EDF+ file, as an implant records it: the frontal and the parietal EEG
and the neck's EMG through a tethered implant, unless another is given. The day can also be scored
as a laboratory's rules score it, from what a scorer sees in the recording. The same seed gives
the same day.

  --seed <n>           which rat's day (a whole number)
  --hypnogram <file>   where the stages go, as CSV
  --edf <file>         where the recording goes, as EDF+
  --truth <file>       also, what no scorer sees: the sleep pressure and how deep NREM was, by epoch
  --scored <file>      the day as the scoring rules score it, by epoch, with the rule that decided each
  --evidence <file>    what the rules read of the day, a second at a time, with the stages they gave (JSON)
  --lights-on <hh:mm>  the time of day the lights come on (default 07:00)
  --hours <h>          how long a stretch, from lights-on (default 24)
  --implant <id>       the implant that records the day: rat-tethered (the default) or rat-telemetered
  --implant-file <f>   records through an implant of your own, described in a file (as JSON)`;

try {
  const { values } = parseArgs({
    options: {
      seed: { type: 'string' },
      hypnogram: { type: 'string' },
      edf: { type: 'string' },
      truth: { type: 'string' },
      scored: { type: 'string' },
      evidence: { type: 'string' },
      'lights-on': { type: 'string', default: '07:00' },
      hours: { type: 'string', default: '24' },
      implant: { type: 'string' },
      'implant-file': { type: 'string' },
      help: { type: 'boolean' }
    }
  });
  if (values.help) {
    console.log(USAGE);
  } else {
    const seed = Number(values.seed);
    if (values.seed === undefined || !Number.isInteger(seed)) throw new RangeError(`--seed is needed: a whole number.\n\n${USAGE}`);
    if (!values.hypnogram && !values.edf && !values.scored && !values.evidence) {
      throw new RangeError(`--hypnogram, --edf, --scored or --evidence is needed: a file to write.\n\n${USAGE}`);
    }
    const lightsOn = values['lights-on'];
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(lightsOn)) throw new RangeError(`--lights-on is a time of day, as 07:00.`);
    const hours = Number(values.hours);
    if (!(hours > 0 && hours <= 72)) throw new RangeError(`--hours is from above 0 up to 72.`);
    // An implant the engine knows, by its id, or one of the caller's own, read from its file and
    // checked before the day is made.
    if (values.implant !== undefined && values['implant-file'] !== undefined)
      throw new RangeError('Give --implant or --implant-file, not both.');
    let implant: RatImplant | undefined = values.implant === undefined ? undefined : ratImplantById(values.implant);
    if (values['implant-file'] !== undefined) {
      let data: unknown;
      try {
        data = JSON.parse(readFileSync(values['implant-file'], 'utf8'));
      } catch (error) {
        throw new RangeError(
          `--implant-file: ${values['implant-file']} could not be read as JSON (${error instanceof Error ? error.message : String(error)}).`,
          { cause: error }
        );
      }
      implant = ratImplantFromFile(data);
    }
    const day = ratDay(seed, { hours });
    if (values.hypnogram) {
      writeFileSync(values.hypnogram, ratStagesCsv(day, lightsOn));
      console.log(`${values.hypnogram}: a rat's ${hours} hours from lights-on at ${lightsOn}, in epochs of 4 s.`);
    }
    if (values.truth) writeFileSync(values.truth, ratTruthCsv(day));
    if (values.scored || values.evidence) {
      const evidence = ratEvidence(createRatSignals(day));
      const score = scoreRat(evidence);
      if (values.scored) writeFileSync(values.scored, ratScoredCsv(score));
      if (values.evidence) writeFileSync(values.evidence, ratEvidenceJson(evidence, score));
    }
    if (values.edf) {
      const [hh, mm] = lightsOn.split(':').map(Number) as [number, number];
      const file = ratFile(recordRat(createRatSignals(day), implant), { lightsOn: hh * 60 + mm });
      const out = openSync(values.edf, 'w');
      try {
        writeSync(out, file.header);
        // A minute of records at a time.
        for (let first = 0; first < file.records; first += 60) {
          const parts: Uint8Array[] = [];
          for (let r = first; r < Math.min(file.records, first + 60); r += 1) parts.push(file.record(r));
          writeSync(out, Buffer.concat(parts));
        }
      } finally {
        closeSync(out);
      }
      const through = implant ? `the implant ${implant.id}` : 'a tethered implant';
      console.log(`${values.edf}: the rat's ${hours} hours as ${through} records them, ${(file.bytes / 1e6).toFixed(1)} MB.`);
    }
  }
} catch (error) {
  if (error instanceof RangeError || (error instanceof Error && 'code' in error && error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION')) {
    console.error(error.message);
    process.exitCode = 2;
  } else throw error;
}
