// Writes the page of the engine's parameters: every number that shapes a signal, what it does,
// and where it came from. Printed as Markdown on standard output:
//
//   node packages/engine/src/cli/parameters.ts > docs/science/parameters.md

import { parameters, type Parameter } from '../params/index.ts';
// A rat's numbers are named only where a rat is made: the page names them all.
import '../params/rat.ts';

const AREAS: Readonly<Record<string, string>> = {
  pressure: 'Sleep pressure',
  clock: 'The body clock',
  onset: 'Falling asleep',
  nrem: 'NREM episodes',
  rem: 'REM periods',
  arousal: 'Arousals',
  awakening: 'Awakenings',
  sound: 'Sounds in the night',
  position: 'Body position',
  slow_wave: 'Slow waves and K-complexes',
  spindle: 'Sleep spindles',
  vertex: 'Vertex sharp waves',
  sawtooth: 'Sawtooth waves',
  eyes: 'Eye movements',
  muscle: 'Muscle tone',
  pickup: 'What the head picks up of the body',
  heart: 'The heart',
  blood: 'Oxygen in the blood',
  breath: 'Breathing',
  alpha: 'The alpha rhythm',
  where: 'Where events show on the head',
  background: 'The background of the cortex',
  topography: 'Where the background is largest',
  head: 'The head',
  limb: 'Limb movements',
  periodic: 'Leg movements in runs',
  partial: 'Arousals out of deep sleep',
  acts: 'What the body is asked to do',
  grinding: 'Teeth grinding',
  talking: 'Sleep talking',
  apnea: 'Breathing that stops or grows shallow',
  snore: 'Snoring',
  condition: 'Conditions',
  substance: 'What was taken',
  room: 'The room',
  mechanism: 'Groups of neurons',
  contact: 'How an electrode touches the head',
  fit: 'How a band is worn',
  hair: 'Hair under an electrode',
  motion: 'How the head lies and moves, as a sensor of motion reads it',
  optics: 'The light at the forehead',
  rat: 'A laboratory rat'
};

const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const valueOf = (parameter: Parameter): string =>
  typeof parameter.value === 'number' ? String(parameter.value) : `${parameter.value[0]} to ${parameter.value[1]}`;

function sourceOf(parameter: Parameter): string {
  const { citation, where, url, read } = parameter.source;
  if (citation.startsWith('Set by tuning')) return cell(citation);
  const link = url ? ` [link](${url})` : '';
  return cell(`${citation}. ${where}.${link} ${read ? 'Read.' : 'Not read: unverified.'}`);
}

const groups = new Map<string, Parameter[]>();
for (const parameter of parameters) {
  const area = parameter.id.split('.')[0]!;
  if (!groups.has(area)) groups.set(area, []);
  groups.get(area)!.push(parameter);
}

const lines: string[] = [
  '# The parameters of the engine',
  '',
  'Every number that shapes a simulated night, with what it does and where it came from. This page is written from the',
  "engine's own register (`packages/engine/src/params/`) by `npm run parameters`, so it cannot fall behind the code.",
  '',
  'A source marked "Read" was opened and the number found in it. One marked "Not read: unverified" is known from an abstract,',
  'from another paper that cites it, or from common use, and should be checked before it is relied on. A number "set by tuning"',
  'has no source of its own: it was set so that a measured quantity comes out as it does in real nights, and the validation row',
  'that holds it is named.',
  '',
  `There are ${parameters.length} parameters.`,
  ''
];
for (const [area, list] of groups) {
  lines.push(`## ${AREAS[area] ?? area}`, '', '| Parameter | Value | Unit | What it does | Source |', '| --- | --- | --- | --- | --- |');
  for (const parameter of list) {
    lines.push(
      `| \`${parameter.id}\` | ${valueOf(parameter)} | ${cell(parameter.unit)} | ${cell(parameter.does)} | ${sourceOf(parameter)} |`
    );
  }
  lines.push('');
}
console.log(lines.join('\n'));
