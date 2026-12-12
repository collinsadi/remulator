// A kit for someone who scores sleep: a few nights as a sleep laboratory records them, with nothing
// scored in them; a printable set of epochs from those nights to score blind; the answers, apart;
// and a page that says what is where. What is here makes the words, tables and pictures. The
// command writes them out.

import { clockHours } from '../core/time.ts';
import { castMember } from '../model/cast.ts';
import type { EngineNight } from '../night.ts';
import { REASONS, STAGE_NAMES } from '../score/labels.ts';
import type { Condition, NightConfig } from '../types.ts';
import { MODEL_VERSION } from '../version.ts';
import { annotationsOf } from './recording.ts';

/** The nights of the kit: an ordinary night of a young sleeper, and two older sleepers with something the matter. */
export const KIT_NIGHTS: readonly { file: string; sleeper: string; seed: number; condition: Condition | null }[] = [
  { file: 'night-1', sleeper: 'maya', seed: 7, condition: null },
  { file: 'night-2', sleeper: 'leo', seed: 19, condition: { id: 'obstructive-apnea', severity: 1 } },
  { file: 'night-3', sleeper: 'kai', seed: 75, condition: { id: 'periodic-limb-movements', severity: 2 / 3 } }
];

/** What each condition of the kit is called in its answers. */
const CONDITION_NAMES: Record<string, string> = {
  'obstructive-apnea': 'Obstructive sleep apnea',
  'periodic-limb-movements': 'Periodic limb movements'
};

/** The line that goes wherever the kit names a condition, and at the head of every page of it. */
export const SIMULATED =
  'Every signal in this kit is simulated, and the sleepers are not real people. It is for learning and research: it is not a diagnostic tool, and it gives no medical advice.';

/** The laboratory's channels a page of the blind set shows: the montage a scorer stages from. */
export const SHOWN = ['F4-M1', 'C4-M1', 'O2-M1', 'E1-M2', 'E2-M2', 'Chin'] as const;

/** How many epochs of each stage the blind set holds. */
export const PER_STAGE = 8;

/** A night of the kit as the engine is asked for it: an ordinary night in bed from 23:00 to 07:00, in a quiet, dark room. */
export function kitConfig(entry: (typeof KIT_NIGHTS)[number]): NightConfig {
  return {
    seed: entry.seed,
    sleeper: castMember(entry.sleeper).profile,
    night: {
      bedtime: '23:00',
      alarm: '07:00',
      sleepDebtHours: 0,
      startingPosition: 'back',
      room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
    },
    conditions: entry.condition ? [entry.condition] : [],
    substances: [],
    events: []
  };
}

/**
 * The rules a scorer can apply to an epoch seen on its own. An epoch scored by what came before it
 * (N2 that continues, REM that continues, the epochs after an arousal) is left out of the blind
 * set: on a page of its own it could not be scored as the rules score it.
 */
const ON_ITS_OWN: ReadonlySet<number> = new Set([0, 1, 3, 6, 7, 10, 12, 13]);

/** An epoch of the blind set: which night it is from, where in it, and its stage and the rule that decided it. */
export interface BlindEpoch {
  /** The place of its night in KIT_NIGHTS. */
  night: number;
  epoch: number;
  stage: (typeof STAGE_NAMES)[number];
  rule: number;
}

/** A whole number that says nothing of where an epoch comes from, to put the set in an order of its own. */
function mixed(night: number, epoch: number): number {
  let hash = 0x811c9dc5;
  for (const value of [night, epoch, epoch >>> 8]) hash = Math.imul(hash ^ (value & 0xff), 0x01000193) >>> 0;
  return Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d) >>> 0;
}

/**
 * The blind set: as many epochs of each stage, each scored by a rule that needs no other epoch,
 * spread evenly over the nights, then put in an order that says nothing of their stage or night.
 * The first and last two epochs of a night are never taken.
 */
export function blindEpochs(
  nights: readonly { stages: ArrayLike<number>; reasons: ArrayLike<number> }[],
  perStage: number = PER_STAGE
): BlindEpoch[] {
  const chosen: BlindEpoch[] = [];
  STAGE_NAMES.forEach((stage, code) => {
    const found: BlindEpoch[] = [];
    nights.forEach(({ stages, reasons }, night) => {
      for (let epoch = 2; epoch < stages.length - 2; epoch += 1)
        if (stages[epoch] === code && ON_ITS_OWN.has(reasons[epoch]!)) found.push({ night, epoch, stage, rule: reasons[epoch]! });
    });
    if (found.length < perStage) throw new RangeError(`The nights hold ${found.length} epochs of ${stage} that can be scored alone.`);
    for (let k = 0; k < perStage; k += 1) chosen.push(found[Math.floor(((k + 0.5) * found.length) / perStage)]!);
  });
  return chosen.sort((a, b) => mixed(a.night, a.epoch) - mixed(b.night, b.epoch) || a.night - b.night || a.epoch - b.epoch);
}

/** A field of a CSV file: quoted where it holds a comma, a quote or a line break. */
function field(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const csv = (rows: readonly (readonly (string | number)[])[]): string => `${rows.map((row) => row.map(field).join(',')).join('\n')}\n`;

/** A time of day from seconds after lights out, for a night that began at a time of day: "23:41:30". */
export function clockAt(bedtime: string, seconds: number): string {
  const whole = Math.round(clockHours(bedtime) * 3600 + seconds) % 86400;
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${two(Math.floor(whole / 3600))}:${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`;
}

/** Who slept each night of the kit, and what they had. */
export function nightsCsv(): string {
  return csv([
    ['file', 'sleeper', 'age', 'sex', 'condition', 'severity', 'seed', 'model'],
    ...KIT_NIGHTS.map((entry) => {
      const { name, profile } = castMember(entry.sleeper);
      const { condition } = entry;
      return [
        entry.file,
        name,
        profile.age,
        profile.sex,
        condition ? CONDITION_NAMES[condition.id]! : 'none',
        condition ? (condition.severity >= 1 ? 'severe' : 'moderate') : '',
        entry.seed,
        MODEL_VERSION
      ];
    })
  ]);
}

/** The stage of every epoch of a night, with its start, its time of day and the rule that decided it. */
export function stagesCsv(night: EngineNight): string {
  const { stages, reasons } = night.score.labels;
  const bedtime = night.config.night.bedtime;
  return csv([
    ['epoch', 'start_s', 'clock', 'stage', 'rule'],
    ...Array.from(stages, (code, epoch) => [
      epoch + 1,
      epoch * 30,
      clockAt(bedtime, epoch * 30),
      STAGE_NAMES[code]!,
      REASONS[reasons[epoch]!]!
    ])
  ]);
}

/** What a scorer would write beside the traces of a night, as its recording would carry it: stages, arousals, positions, lights. */
export function annotationsCsv(night: EngineNight): string {
  return csv([
    ['onset_s', 'duration_s', 'text'],
    ...annotationsOf(night).map((note) => [Math.round(note.onset * 1000) / 1000, note.duration ?? '', note.text])
  ]);
}

/** The answers to the blind set: each epoch's number on its page, where it is from, and its stage and rule. */
export function epochsCsv(chosen: readonly BlindEpoch[]): string {
  return csv([
    ['number', 'file', 'epoch', 'start_s', 'clock', 'stage', 'rule'],
    ...chosen.map((one, at) => [
      at + 1,
      KIT_NIGHTS[one.night]!.file,
      one.epoch + 1,
      one.epoch * 30,
      clockAt('23:00', one.epoch * 30),
      one.stage,
      REASONS[one.rule]!
    ])
  ]);
}

/** A channel of a page of the blind set: its samples over the epoch, and how many microvolts a unit of the drawing is. */
export interface PageChannel {
  label: string;
  rate: number;
  data: ArrayLike<number>;
  /** Microvolts for each unit of the drawing's height. */
  scale: number;
  /** The height of the scale bar drawn beside it, in microvolts. */
  bar: number;
}

const WIDTH = 1000;
const LEFT = 78;
const RIGHT = 990;
/** Where the first channel's row begins: room above it for the title, and for a large wave of that channel. */
const TOP = 60;
const ROW = 80;
/** The time an epoch spans, in seconds. */
const SPAN = 30;

/** A number for an SVG attribute: to one decimal, with no "-0". */
const at = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  return (rounded === 0 ? 0 : rounded).toFixed(1).replace(/\.0$/, '');
};

/**
 * One channel's samples as a line across the page: for each column of the drawing, the lowest and
 * the highest sample in it, in the order they came. Negative is drawn up, as EEG is read. A large
 * wave runs into the rows beside it, as slow waves do on any screen that is scored from, and is cut
 * only past the height of a row.
 */
function trace(channel: PageChannel, middle: number): string {
  const columns = RIGHT - LEFT;
  const count = Math.min(channel.data.length, channel.rate * SPAN);
  const reach = ROW;
  const y = (value: number): string => at(middle + Math.max(-reach, Math.min(reach, value / channel.scale)));
  const points: string[] = [];
  for (let column = 0; column < columns; column += 1) {
    const from = Math.floor((column * count) / columns);
    const to = Math.max(from + 1, Math.floor(((column + 1) * count) / columns));
    let [low, high, lowAt, highAt] = [Infinity, -Infinity, from, from];
    for (let index = from; index < to && index < count; index += 1) {
      const value = channel.data[index]!;
      if (value < low) [low, lowAt] = [value, index];
      if (value > high) [high, highAt] = [value, index];
    }
    if (!Number.isFinite(low)) continue;
    const x = at(LEFT + column + 0.5);
    if (lowAt === highAt) points.push(`${x},${y(low)}`);
    else if (lowAt < highAt) points.push(`${x},${y(low)}`, `${x},${y(high)}`);
    else points.push(`${x},${y(high)}`, `${x},${y(low)}`);
  }
  return `<polyline fill="none" stroke="#111" stroke-width="0.7" stroke-linejoin="round" points="${points.join(' ')}"/>`;
}

/** One epoch of the blind set, drawn: its channels, a line each second, a scale bar for each channel, and its number. */
export function epochSvg(number: number, of: number, channels: readonly PageChannel[]): string {
  const height = TOP + channels.length * ROW + 30;
  const perSecond = (RIGHT - LEFT) / SPAN;
  const parts: string[] = [];
  for (let second = 0; second <= SPAN; second += 1) {
    const x = at(LEFT + second * perSecond);
    const strong = second % 5 === 0;
    parts.push(
      `<line x1="${x}" y1="${TOP}" x2="${x}" y2="${TOP + channels.length * ROW}" stroke="${strong ? '#9a9a9a' : '#d6d6d6'}" stroke-width="${strong ? 0.8 : 0.5}"/>`
    );
    const anchor = second === SPAN ? 'end' : 'middle';
    if (strong) parts.push(`<text x="${x}" y="${TOP + channels.length * ROW + 18}" text-anchor="${anchor}">${second} s</text>`);
  }
  channels.forEach((channel, row) => {
    const middle = TOP + row * ROW + ROW / 2;
    const half = channel.bar / channel.scale / 2;
    parts.push(
      `<text x="6" y="${at(middle + 5)}" font-weight="600">${channel.label}</text>`,
      `<line x1="64" y1="${at(middle - half)}" x2="64" y2="${at(middle + half)}" stroke="#111" stroke-width="1.2"/>`,
      `<text x="60" y="${at(middle + half + 12)}" text-anchor="end" font-size="10">${channel.bar} µV</text>`,
      trace(channel, middle)
    );
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" font-family="system-ui, sans-serif" font-size="13" role="img" aria-label="Epoch ${number} of ${of}: thirty seconds of ${channels.map((channel) => channel.label).join(', ')}">`,
    `<text x="6" y="20" font-size="16" font-weight="600">Epoch ${number} of ${of}</text>`,
    `<text x="${RIGHT}" y="20" text-anchor="end" font-size="12">30 s, a line each second · negative up · bar beside each channel</text>`,
    ...parts,
    '</svg>'
  ].join('\n');
}

/** The printable blind set: a first page of what to do, a page for each epoch, and a sheet to write the stages on. */
export function epochsHtml(pages: readonly string[]): string {
  // The sheet in two halves side by side, so that forty epochs fit on one page.
  const half = Math.ceil(pages.length / 2);
  const table = (from: number, to: number): string =>
    [
      '<table>',
      '<thead><tr><th>Epoch</th><th colspan="5">Stage</th></tr></thead>',
      '<tbody>',
      ...pages.slice(from, to).map((_, at) => `<tr><td>${from + at + 1}</td><td>W</td><td>N1</td><td>N2</td><td>N3</td><td>R</td></tr>`),
      '</tbody>',
      '</table>'
    ].join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Remulator: ${pages.length} epochs to score blind</title>
<style>
@page { size: A4 landscape; margin: 10mm; }
body { margin: 0 auto; max-width: 1100px; font: 11pt/1.45 system-ui, sans-serif; color: #111; background: #fff; }
section { break-after: page; padding: 6mm 4mm; }
svg { display: block; width: 100%; height: auto; }
table { border-collapse: collapse; }
th, td { border: 1px solid #888; padding: 0.6mm 4.5mm; text-align: center; font-size: 10pt; }
.halves { display: flex; gap: 14mm; align-items: flex-start; }
p, li { max-width: 46em; }
</style>
</head>
<body>
<section>
<h1>${pages.length} epochs to score blind</h1>
<p>Each page is an epoch of 30 seconds from one of the three nights of this kit, recorded as a sleep laboratory records a night. The pages are in no order: neither the night, nor the time, nor the stage can be read from where an epoch stands.</p>
<p>Score each as W, N1, N2, N3 or R, by the rules you score by, and mark your answer on the sheet on the last page. Every epoch here was scored by a rule that needs nothing from the epochs before or after it.</p>
<p>The channels are those a scorer stages from: three of the EEG, against the opposite mastoid; the two eyes; and the chin. Each is drawn as it was recorded, through the filters its header names, with negative up and a scale bar beside it.</p>
<p>The answers are in <code>answers/epochs.csv</code>, apart from this page: each epoch's stage, the rule that decided it, and where in which night it comes from.</p>
<p>${SIMULATED}</p>
</section>
${pages.map((page, at) => `<section data-epoch="${at + 1}">\n${page}\n</section>`).join('\n')}
<section data-sheet="">
<h2>Score sheet</h2>
<p>Circle one stage for each epoch.</p>
<div class="halves">
${table(0, half)}
${table(half, pages.length)}
</div>
</section>
</body>
</html>
`;
}

/** A list, with commas and a full stop, as lines of no more than `width` characters, each after `indent`. An item is never split. */
function listed(items: readonly string[], indent: string, width = 100): string {
  const lines: string[] = [];
  let line = '';
  items.forEach((item, at) => {
    const piece = `${item}${at === items.length - 1 ? '.' : ','}`;
    if (line && indent.length + line.length + 1 + piece.length > width) {
      lines.push(line);
      line = piece;
    } else line = line ? `${line} ${piece}` : piece;
  });
  if (line) lines.push(line);
  return lines.map((each) => indent + each).join('\n');
}

/** Words as lines of no more than `width` characters. A word is never split. */
function wrapped(text: string, width = 100): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

/** The page that says what is in the kit, how to open it, and how its answers were made. */
export function instructions(channels: readonly string[], command: string): string {
  return `REMULATOR: A SCORING KIT

${wrapped(SIMULATED)}

What this is
  Three whole nights, recorded as a sleep laboratory records a night, from Remulator, a simulator
  of sleep and of the EEG of sleep. A set of ${PER_STAGE * STAGE_NAMES.length} epochs from those nights to score blind, on paper
  or on screen. And the answers, apart, to score against.

What is in the folder
  nights/      ${KIT_NIGHTS.map((entry) => `${entry.file}.edf`).join(', ')}
               Each is a night from lights out at 23:00 to lights on at 07:00, as EDF+, with these
               channels:
${listed(channels, '                 ')}
               The files hold no stage and no scored event: only "Lights off" and "Lights on".
  epochs/      epochs.html: the blind set. Open it in a browser and print it, landscape: a page
               of what to do, one epoch to a page, and a sheet to mark the stages on.
  answers/     The answer key. Leave it closed until you have scored.
               nights.csv          who slept each night, and what they had
               night-N.stages.csv  the stage of each epoch, and the rule that decided it
               night-N.annotations.csv
                                   what a scorer would write: stages, arousals, positions
               night-N.truth.json  everything the engine made: every event, with its numbers
               epochs.csv          the stage of each epoch of the blind set, and where it is from

How to open the nights
  Any reader of EDF+ opens them, such as EDFbrowser or Polyman. In Python:
      import mne
      raw = mne.io.read_raw_edf("nights/night-1.edf")
  Each channel's header names the filters it was recorded through. The montage is that of a
  routine polysomnogram: EEG against the opposite mastoid, the two eyes, the chin, the heart,
  airflow at the nose and mouth, two effort belts, the oxygen in the blood, snoring, both legs and
  the body's position.

How the answers were made
  The engine makes a night as sources in the head and body, then records them through the
  laboratory's electrodes and filters. It scores each epoch of 30 seconds by the rules of the AASM
  scoring manual, applied as code to what it made: the stage is the one a scorer measuring the
  traces would give, and each epoch keeps the rule that decided it. The answers are the engine's,
  as one scorer's would be, and two scorers agree on most epochs, not all: count the epochs that
  differ, then look at each.

How to compare
  For the blind set, the share of epochs that agree and Cohen's kappa against epochs.csv say how
  close your stages are. For a night, the same against night-N.stages.csv.

Made by
  ${command}
  Model version ${MODEL_VERSION}. The same command makes the same files, byte for byte.
`;
}
