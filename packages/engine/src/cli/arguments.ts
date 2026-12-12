import { parseArgs } from 'node:util';
import { CONDITION_IDS, SUBSTANCE_IDS } from '../model/causes.ts';
import { GROUP_IDS } from '../model/mechanisms.ts';
import { BRIDGE_ADDRESS } from '../stream/protocol.ts';
import type { Condition, ConditionId, FitState, GroupId, Levels, Room, Substance, SubstanceId } from '../types.ts';

export interface NightArguments {
  seed: number;
  /** A device's id, or `all` for every device a visitor can choose. Empty when the device comes from a file. */
  device: string;
  /** A file that describes a device of the caller's own. */
  deviceFile?: string;
  /** A file for one device; a folder for all of them. */
  out: string;
  /** The form the recording is written in. */
  format: 'edf' | 'bdf';
  /** One of the six sleepers by name. Left out, an average sleeper of the age and sex given. */
  sleeper?: string;
  /** The sleeper's age in years. */
  age: number;
  sex: 'female' | 'male';
  /** Lights out and the alarm, as times of day. */
  bedtime: string;
  alarm: string;
  /** How the device is worn, where that is not as it was designed to sit. */
  fit: Partial<FitState>;
  /** The channels to write, by label. Left out, all of the device's. */
  channels?: string[];
  /** True to write the device's other sensors after its channels. */
  sensors?: boolean;
  /** False to write only the truth beside where the file would be. */
  signals: boolean;
  /** True to write, beside the truth, what the scoring rules read of the night. */
  evidence: boolean;
  /** Sounds in the sleeper's room: when each comes, in seconds from lights-out, and how loud it is. */
  sounds: { at: number; loudnessDb: number }[];
  /** What the sleeper has, each with how severe it is. */
  conditions: Condition[];
  /** What the sleeper took, each with how much and when. */
  substances: Substance[];
  /** The levels of the groups of neurons that are not a healthy sleeper's. */
  levels: Levels;
  /** The room, where it is not quiet, dark and cool. */
  room: Partial<Room>;
  /** Hours in bed on the night before, where the night is to be the one after such a night. */
  after?: number;
  /** When a mask that holds the throat open is put on, in seconds from lights-out. Left out, none is worn. */
  cpap?: number;
  /** How readily the sleeper's dreams turn lucid, 0 to 1, where it is not the sleeper's own. */
  lucid?: number;
  /** True if the sleeper was asked to signal a lucid dream with the eyes. */
  signal?: boolean;
  /** How many threads make the recording. Left out, one for each core of the machine, up to eight. */
  threads?: number;
  /**
   * A scenario saved from the Studio, which holds the night and how it was recorded there. With one,
   * what makes a night is the scenario's: the fields above that make one stand as they are when left out.
   */
  scenario?: string;
  /** For a stream in place of a file: where the bridge is, and what to stream. */
  stream?: StreamArguments;
}

export interface StreamArguments {
  /** The bridge's address. */
  bridge: string;
  /** The pairing code the bridge printed. Left out, it is asked for. */
  code?: string;
  /** Where in the night the stream starts: a time of day on the night's clock, as "01:30", or seconds from lights-out. */
  from: string;
  /** How many seconds to stream. Left out, until the night ends. */
  seconds?: number;
}

export const USAGE = `Usage: npm run night -- --seed <whole number> --device <device id> --out <file.edf>
       npm run night -- --seed <whole number> --device all --out <folder>
       npm run night -- --seed <whole number> --device-file <device.json> --out <file.edf>
       npm run night -- --scenario <scenario.json> --out <file.edf>

Writes one simulated night, as one device would record it, to an EDF+ file, and beside it
<file>.truth.json: the stages, every event and the settings that make the same night again;
and <file>.device.json: how the device was worn, how well each electrode touched the head,
what its link lost, how far its clock ran off and when its battery ran out.
With --evidence it also writes <file>.evidence.json: what the scoring rules read of the night,
with nothing rounded, for anyone who wants to apply the rules again.
With --device all the same night is written through every device, one file each, to a folder.

  --seed        the night's seed: the same seed and settings always give the same file
  --device      the device to record with, for example psg for the lab reference, or all
  --device-file a file that describes a device of your own, in place of --device: see
                docs/science/devices.md and the files in packages/engine/src/devices/
  --scenario    a scenario saved from the Studio's Files sheet, in place of --seed and what
                makes a night: its night, recorded by the device it was recorded by there,
                worn as it was. With --device, by another device, worn as it was designed to
                be; with --device all, by every device
  --out         where to write the file; a name ending in .bdf gets the 24-bit form.
                With --device all: a folder, which is made if it is not there
  --bdf         with --device all: write the 24-bit form
  --sleeper     one of the six sleepers: maya, sam, noa, leo, ada or kai
  --age         the sleeper's age in years, 18 to 85 (25 if left out)
  --sex         female or male (female if left out)
  --bedtime     lights out, as a time of day (23:00 if left out)
  --alarm       the alarm, as a time of day (07:00 if left out)
  --fit         how the device is worn, as names and values separated by commas:
                size=S, M or L; tension=0 (loose) to 1 (tight); height= millimetres above its
                place; tilt= and turn= in degrees. For example tension=0.1,height=12
  --channels    the channels to write, by label and separated by commas (all if left out)
  --sensors     also write the device's other sensors after its channels: motion, light and
                battery, where it has them; BDF+ where they need more than 16 bits
  --truth-only  write the truth and no recording
  --evidence    also write what the scoring rules read of the night
  --sounds      sounds in the room, each as seconds from lights-out, a colon and decibels,
                separated by commas: 3600:65,3610:70
  --conditions  what the sleeper has, each as a name, a colon and a severity from 0 (none) to
                1 (severe), separated by commas: obstructive-apnea:0.67
  --substances  what the sleeper took, each as a name, a colon, how many (cups, drinks,
                tablets), an at sign and the time of day, separated by commas:
                caffeine:2@21:00,alcohol:3@22:00
  --levels      a teaching model: the level of a group of neurons, each as a name, a colon and
                a level from 0 (none of it) through 1 (as it is) to 2 (twice as much),
                separated by commas: orexin:0,adenosine:0.7
  --room        the room, where it is not quiet, dark and cool, as names and values separated
                by commas: noise= decibels, light= lux, temperature= degrees Celsius.
                For example noise=55,temperature=30
  --after       the night written is the one after a night of this many hours in bed
                (1 to 12), with the sleep that night left owing
  --cpap        a mask with air under pressure is worn from this second of the night on
                (0 for the whole night)
  --lucid       how readily the sleeper's dreams turn lucid, 0 to 1
  --signal      the sleeper was asked to signal a lucid dream with the eyes: left, right,
                left, right
  --threads     how many threads make the recording, 1 to 64 (one for each core, up to 8, if left out)`;

export const STREAM_USAGE = `Usage: npm run stream -- --seed <whole number> [--device <device id>] [--code <pairing code>]
       npm run stream -- --scenario <scenario.json> [--code <pairing code>]

Streams one simulated night to the bridge, as the Studio's Live stream does: at the device's
own pace, which the bridge keeps, from the moment of the night given. The bridge republishes it
to Lab Streaming Layer, and passes on each cue a program asks for: the sleeper hears it at the
first whole second not yet sent. Start the bridge first: uv run tools/bridge/bridge.py

  --bridge      the bridge's address (${BRIDGE_ADDRESS} if left out)
  --code        the pairing code the bridge printed (asked for if left out)
  --from        where in the night to start: a time of day on the night's clock, such as
                01:30, or seconds from lights-out (lights-out if left out)
  --for         how many seconds to stream (until the night ends if left out)
  --device      the device to stream (forehead-4 if left out); not all

Everything that makes a night is taken as npm run night takes it: --seed, --sleeper, --age,
--sex, --bedtime, --alarm, --fit, --sounds, --conditions, --substances, --levels, --room,
--after, --cpap, --lucid, --signal, --device-file and --scenario. See npm run night -- --help.`;

export class UsageError extends Error {}

/** What goes with a file and not with a stream, and the other way about. */
const FILE_ONLY = ['out', 'bdf', 'channels', 'sensors', 'truth-only', 'evidence', 'threads'] as const;
const STREAM_ONLY = ['bridge', 'code', 'from', 'for'] as const;

/** What a scenario holds, and so is not given beside one. */
const SCENARIO_HOLDS = [
  'seed',
  'device-file',
  'sleeper',
  'age',
  'sex',
  'bedtime',
  'alarm',
  'fit',
  'sounds',
  'conditions',
  'substances',
  'levels',
  'room',
  'after',
  'cpap',
  'lucid',
  'signal'
] as const;

/** Reads a room written as `noise=55,light=40,temperature=30`. */
export function readRoom(text: string): Partial<Room> {
  const room: Partial<Room> = {};
  for (const part of text
    .split(',')
    .map((piece) => piece.trim())
    .filter(Boolean)) {
    const [name, value] = part.split('=');
    const number = Number(value);
    if (name === 'noise' && number >= 0 && number <= 100) room.noiseDb = number;
    else if (name === 'light' && number >= 0 && number <= 10000) room.lightLux = number;
    else if (name === 'temperature' && number >= 0 && number <= 45) room.temperatureC = number;
    else throw new UsageError(`--room takes noise=0 to 100, light=0 to 10000 and temperature=0 to 45, not "${part}".`);
  }
  return room;
}

/** A clock time so many hours after another, as "03:00". */
export function clockAfter(start: string, hours: number): string {
  const [h, m] = start.split(':').map(Number);
  const minutes = (h! * 60 + m! + Math.round(hours * 60)) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Reads substances written as `name:dose@time`, separated by commas. */
export function readSubstances(text: string): Substance[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const found = /^([a-z-]+):([0-9.]+)@(\d{1,2}:\d{2})$/.exec(part);
      const dose = Number(found?.[2]);
      if (!found || !SUBSTANCE_IDS.includes(found[1] as SubstanceId) || !(dose >= 0 && dose <= 6)) {
        throw new UsageError(
          `--substances takes a name, how many from 0 to 6, and a time of day, such as caffeine:2@21:00, not "${part}". The names: ${SUBSTANCE_IDS.join(', ')}.`
        );
      }
      return { id: found[1] as SubstanceId, dose, takenAt: found[3]! };
    });
}

/** Reads levels written as `name:level`, separated by commas. */
export function readLevels(text: string): Levels {
  const levels: Levels = {};
  for (const part of text
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean)) {
    const [id, level] = part.split(':');
    const amount = Number(level);
    if (!GROUP_IDS.includes(id as GroupId) || !(amount >= 0 && amount <= 2) || part.split(':').length !== 2) {
      throw new UsageError(
        `--levels takes a name and a level from 0 to 2, such as orexin:0, not "${part}". The names: ${GROUP_IDS.join(', ')}.`
      );
    }
    levels[id as GroupId] = amount;
  }
  return levels;
}

/** Reads conditions written as `name:severity`, separated by commas. */
export function readConditions(text: string): Condition[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [id, severity] = part.split(':');
      const amount = Number(severity);
      if (!CONDITION_IDS.includes(id as ConditionId) || !(amount >= 0 && amount <= 1) || part.split(':').length !== 2) {
        throw new UsageError(
          `--conditions takes a name and a severity from 0 to 1, such as obstructive-apnea:0.67, not "${part}". The names: ${CONDITION_IDS.join(', ')}.`
        );
      }
      return { id: id as ConditionId, severity: amount };
    });
}

/**
 * Reads the command line of npm run night, or of npm run stream, which takes the same night and
 * streams it in place of writing it. Throws UsageError with a sentence that says what is wrong.
 */
export function readArguments(argv: readonly string[], command: 'night' | 'stream' = 'night'): NightArguments | 'help' {
  let values: {
    seed?: string;
    device?: string;
    'device-file'?: string;
    out?: string;
    age?: string;
    sex?: string;
    sleeper?: string;
    bedtime?: string;
    alarm?: string;
    fit?: string;
    bdf?: boolean;
    channels?: string;
    sensors?: boolean;
    'truth-only'?: boolean;
    evidence?: boolean;
    sounds?: string;
    conditions?: string;
    substances?: string;
    levels?: string;
    room?: string;
    after?: string;
    cpap?: string;
    lucid?: string;
    signal?: boolean;
    threads?: string;
    scenario?: string;
    bridge?: string;
    code?: string;
    from?: string;
    for?: string;
    help?: boolean;
  };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        seed: { type: 'string' },
        device: { type: 'string' },
        'device-file': { type: 'string' },
        out: { type: 'string' },
        age: { type: 'string' },
        sex: { type: 'string' },
        sleeper: { type: 'string' },
        bedtime: { type: 'string' },
        alarm: { type: 'string' },
        fit: { type: 'string' },
        bdf: { type: 'boolean' },
        channels: { type: 'string' },
        sensors: { type: 'boolean' },
        'truth-only': { type: 'boolean' },
        evidence: { type: 'boolean' },
        sounds: { type: 'string' },
        conditions: { type: 'string' },
        substances: { type: 'string' },
        levels: { type: 'string' },
        room: { type: 'string' },
        after: { type: 'string' },
        cpap: { type: 'string' },
        lucid: { type: 'string' },
        signal: { type: 'boolean' },
        threads: { type: 'string' },
        scenario: { type: 'string' },
        bridge: { type: 'string' },
        code: { type: 'string' },
        from: { type: 'string' },
        for: { type: 'string' },
        help: { type: 'boolean', short: 'h' }
      },
      strict: true
    }));
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  if (values.help) return 'help';

  const stream = command === 'stream';
  // What belongs to the other command is refused, by name.
  const astray = (stream ? FILE_ONLY : STREAM_ONLY).filter((name) => values[name] !== undefined);
  if (astray.length) {
    const names = astray.map((name) => `--${name}`).join(', ');
    throw new UsageError(
      stream ? `${names}: for writing a night to files, with npm run night.` : `${names}: for streaming a night, with npm run stream.`
    );
  }
  if (stream && values.device === 'all') throw new UsageError('A stream comes from one device: --device all is for files.');

  if (values.device !== undefined && values['device-file'] !== undefined) {
    throw new UsageError('Give --device or --device-file, not both.');
  }
  // A scenario holds the night and how it was recorded: nothing that makes a night is given beside it.
  const scenario = values.scenario;
  if (scenario !== undefined) {
    const given = SCENARIO_HOLDS.filter((name) => values[name] !== undefined);
    if (given.length) {
      throw new UsageError(`--scenario holds the night and how it was recorded: leave out ${given.map((name) => `--${name}`).join(', ')}.`);
    }
  }
  if (values['device-file'] !== undefined) values.device = '';
  // A stream's device is the forehead band, or the scenario's, unless another is named.
  const needed: readonly ('seed' | 'device' | 'out')[] = stream ? ['seed'] : ['seed', 'device', 'out'];
  const missing = needed.filter((name) => (scenario === undefined || name === 'out') && values[name] === undefined);
  if (missing.length) throw new UsageError(`Missing ${missing.map((name) => `--${name}`).join(', ')}.`);

  const seed = Number(values.seed ?? 0);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new UsageError(`--seed must be a whole number from 0 to 4294967295, not "${values.seed}".`);
  }
  const everyDevice = values.device === 'all';
  if (!stream) {
    if (everyDevice && /\.(edf|bdf)$/i.test(values.out!)) throw new UsageError('With --device all, --out names a folder, not a file.');
    if (!everyDevice && !/\.(edf|bdf)$/i.test(values.out!)) throw new UsageError(`--out must end in .edf or .bdf, not "${values.out}".`);
    if (!everyDevice && values.bdf) throw new UsageError('--bdf goes with --device all. For one device, end the name of the file in .bdf.');
  }

  const clock = (name: 'bedtime' | 'alarm', otherwise: string): string => {
    const text = values[name] ?? otherwise;
    const [hours, minutes] = text.split(':').map(Number);
    if (!/^\d{1,2}:\d{2}$/.test(text) || !(hours! < 24) || !(minutes! < 60)) {
      throw new UsageError(`--${name} must be a time of day such as 23:00, not "${text}".`);
    }
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  };
  const [bedtime, alarm] = [clock('bedtime', '23:00'), clock('alarm', '07:00')];

  const fit: Partial<FitState> = {};
  for (const part of (values.fit ?? '')
    .split(',')
    .map((text) => text.trim())
    .filter(Boolean)) {
    const [name, value] = part.split('=');
    const number = Number(value);
    if (name === 'size' && (value === 'S' || value === 'M' || value === 'L')) fit.size = value;
    else if (name === 'tension' && number >= 0 && number <= 1) fit.tension = number;
    else if (name === 'height' && number >= -30 && number <= 40) fit.heightMm = number;
    else if (name === 'tilt' && number >= -30 && number <= 30) fit.tiltDeg = number;
    else if (name === 'turn' && number >= -45 && number <= 45) fit.turnDeg = number;
    else {
      throw new UsageError(
        `--fit takes size=S, M or L, tension=0 to 1, height=-30 to 40, tilt=-30 to 30 and turn=-45 to 45, not "${part}".`
      );
    }
  }

  const age = values.age === undefined ? 25 : Number(values.age);
  if (!(age >= 18 && age <= 85)) throw new UsageError(`--age must be a number from 18 to 85, not "${values.age}".`);
  const sex = values.sex ?? 'female';
  if (sex !== 'female' && sex !== 'male') throw new UsageError(`--sex must be female or male, not "${values.sex}".`);

  const sounds = (values.sounds ?? '')
    .split(',')
    .map((sound) => sound.trim())
    .filter(Boolean)
    .map((sound) => {
      const [at, loudnessDb] = sound.split(':').map(Number);
      if (!(at! >= 0) || !(loudnessDb! >= 0 && loudnessDb! <= 130) || sound.split(':').length !== 2) {
        throw new UsageError(`--sounds takes seconds:decibels, such as 3600:65, not "${sound}".`);
      }
      return { at: at!, loudnessDb: loudnessDb! };
    });

  const conditions = readConditions(values.conditions ?? '');
  const substances = readSubstances(values.substances ?? '');
  const levels = readLevels(values.levels ?? '');
  const room = readRoom(values.room ?? '');
  const after = values.after === undefined ? undefined : Number(values.after);
  if (after !== undefined && !(after >= 1 && after <= 12))
    throw new UsageError(`--after takes hours in bed from 1 to 12, not "${values.after}".`);
  const cpap = values.cpap === undefined ? undefined : Number(values.cpap);
  if (cpap !== undefined && !(cpap >= 0))
    throw new UsageError(`--cpap takes seconds from lights-out, such as 0 or 7200, not "${values.cpap}".`);

  const read: NightArguments = {
    seed,
    device: values.device ?? (stream && scenario === undefined ? 'forehead-4' : ''),
    out: values.out ?? '',
    format: (everyDevice ? values.bdf === true : /\.bdf$/i.test(values.out ?? '')) ? 'bdf' : 'edf',
    age,
    sex,
    bedtime,
    alarm,
    fit,
    signals: !values['truth-only'],
    evidence: values.evidence === true,
    ...(values.sensors ? { sensors: true } : {}),
    sounds,
    conditions,
    substances,
    levels,
    room
  };
  if (after !== undefined) read.after = after;
  if (cpap !== undefined) read.cpap = cpap;
  if (values.lucid !== undefined) {
    const lucid = Number(values.lucid);
    if (!(lucid >= 0 && lucid <= 1)) throw new UsageError(`--lucid takes a number from 0 to 1, not "${values.lucid}".`);
    read.lucid = lucid;
  }
  if (values.signal) read.signal = true;
  if (values['device-file'] !== undefined) read.deviceFile = values['device-file'];
  if (scenario !== undefined) read.scenario = scenario;
  if (values.sleeper !== undefined) {
    if (values.age !== undefined || values.sex !== undefined)
      throw new UsageError('--sleeper names a sleeper whose age and sex are their own: leave --age and --sex out.');
    read.sleeper = values.sleeper;
  }
  if (values.channels !== undefined) {
    if (everyDevice) throw new UsageError('--channels goes with one device: the devices do not share their channels.');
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
  if (stream) read.stream = streamOf(values);
  return read;
}

/** Reads where the bridge is, and what to stream. */
function streamOf(values: { bridge?: string; code?: string; from?: string; for?: string }): StreamArguments {
  const bridge = values.bridge ?? BRIDGE_ADDRESS;
  let address: URL | null = null;
  try {
    address = new URL(bridge);
  } catch {
    // Said below.
  }
  if (address?.protocol !== 'ws:') throw new UsageError(`--bridge must be a ws:// address such as ${BRIDGE_ADDRESS}, not "${bridge}".`);
  const from = values.from ?? '0';
  const [hours, minutes] = from.split(':').map(Number);
  const ofDay = /^\d{1,2}:\d{2}$/.test(from) && hours! < 24 && minutes! < 60;
  if (!ofDay && !/^\d+(\.\d+)?$/.test(from)) {
    throw new UsageError(`--from must be a time of day such as 01:30, or seconds from lights-out, not "${from}".`);
  }
  const read: StreamArguments = { bridge, from };
  if (values.code !== undefined) {
    if (!/^\S{1,32}$/.test(values.code)) throw new UsageError(`--code is the pairing code the bridge printed, not "${values.code}".`);
    read.code = values.code;
  }
  if (values.for !== undefined) {
    const seconds = Number(values.for);
    if (!(seconds > 0)) throw new UsageError(`--for takes a number of seconds above 0, not "${values.for}".`);
    read.seconds = seconds;
  }
  return read;
}
