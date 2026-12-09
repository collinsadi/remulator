// The page of the groups of neurons: what each of the five is, what it changes of a night, where
// that was read and how firm it is, and what the model leaves out. Written from what the engine
// itself holds of them, so it cannot fall behind the code.

import { parameters } from '../params/index.ts';
import { mechanisms as how } from '../params/mechanisms.ts';
import type { ParameterSource } from '../params/types.ts';
import { CLAIMS, GROUPS, MISSING, NOT_SHOWN, TEACHING_MODEL, type Firmness, type Group } from './mechanisms.ts';
import type { Change } from './tuning.ts';

const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

const FIRM: Readonly<Record<Firmness, string>> = { firm: 'Firm', supported: 'Supported', unsettled: 'Unsettled' };

/** A number as the page writes it: to three figures, without a tail of noughts. */
const figure = (value: number): string => String(Number(value.toPrecision(3)));

/** A change at so much strength, as it is read: "× 0.43", "+ 6", "to 0". */
function changeOf(change: Change | undefined, strength: number): string {
  if (!change) return 'as it is';
  if (change.to !== undefined) return `to ${figure(change.to)}`;
  const parts: string[] = [];
  if (change.times !== undefined) parts.push(`× ${figure(1 + (change.times - 1) * strength)}`);
  if (change.plus !== undefined) parts.push(`${change.plus < 0 ? '−' : '+'} ${figure(Math.abs(change.plus) * strength)}`);
  return parts.join(', ');
}

/** A source as the page gives it: what it is, linked to where it was read, and what of it was read. */
const sourceOf = ({ citation, where, url }: ParameterSource): string => `[${citation}](${url}). ${where}.`;

/** A source in few words, linked to where it was read: its authors and its year. */
function shortOf({ citation, url }: ParameterSource): string {
  const [authors, year] = citation.split('. ');
  return `[${cell(`${authors}, ${year}`)}](${url})`;
}

/** What a parameter is, as the register says it. */
const whatIs = (id: string): string => parameters.find((parameter) => parameter.id === id)?.does ?? '';

function groupSection(group: Group): string[] {
  const ids = [...new Set([...group.tables.less, ...group.tables.more].map((change) => change.id))];
  const find = (table: readonly Change[], id: string): Change | undefined => table.find((change) => change.id === id);
  return [
    `### ${group.name}`,
    '',
    `- **Signals with:** ${group.transmitter}.`,
    `- **Where:** ${group.place}.`,
    `- **What it does:** ${group.does}`,
    `- **With none of it:** ${group.less}`,
    `- **With twice as much:** ${group.more}`,
    `- **How firm:** ${FIRM[group.firm]}. ${group.doubt}`,
    ...group.sources.map((source) => `- **Read:** ${sourceOf(source)}`),
    '',
    '| Parameter | What the number is | With none of it | With twice as much |',
    '| --- | --- | --- | --- |',
    // A table for less is at full strength where one unit of the group is gone: with none of the group, that many times over.
    ...ids.map(
      (id) =>
        `| \`${id}\` | ${cell(whatIs(id))} | ${changeOf(find(group.tables.less, id), 1 / group.unit)} | ${changeOf(find(group.tables.more, id), 1)} |`
    ),
    ''
  ];
}

/** The page, as Markdown. */
export function mechanismsPage(): string {
  const cup = how.adenosine.cup;
  const lines: string[] = [
    '# Groups of neurons',
    '',
    'Five groups of neurons that hold a sleeper awake or asleep, each of which a night can be played with. In the app they are a',
    `board of five strips, on the Neurons sheet. ${TEACHING_MODEL}`,
    '',
    "This page is written from the engine's own data (`packages/engine/src/model/mechanisms.ts`) by `npm run mechanisms`, so it",
    'cannot fall behind the code. Every source on it was read, and each says how much of it: an abstract, or the text of the article.',
    '',
    '## How a level reaches a night',
    '',
    'Each group has a level: none of it (0), as a healthy sleeper has it (1), or twice as much (2), and anywhere between. A level',
    'changes numbers of the engine and nothing else. Under a healthy sleeper’s level the group’s table for less is applied, as',
    'strongly as the share of the group that is gone; over it, the table for more. Between two levels a change grows in proportion.',
    '',
    'With every group at a healthy sleeper’s level no number is changed, and the night is the same night to the last sample. A',
    'night with a level set is made by the same drivers and scored by the same rules as any other: this is no second simulator.',
    '',
    'A condition and a substance can be levels too. Narcolepsy takes as much of the orexin group as it is severe, and has no table',
    `of its own. Coffee blocks a share of adenosine’s signal for as long as the caffeine lasts: ${figure(cup)} of it for a cup at its`,
    'strongest. Each takes its share of what the group is set to, so that none of a group twice over is still none of it.',
    '',
    'From the command line, `npm run night -- --levels orexin:0,adenosine:0.7` makes such a night.',
    '',
    '## The five groups',
    '',
    'For each group: what it is, what a night is like with none of it and with twice as much, how firm that is and what the doubt',
    'is, where it was read, and the numbers of the engine it changes. A change is written as what a number is multiplied by, what',
    'is added to it, or what it is brought to.',
    ''
  ];
  for (const group of GROUPS) lines.push(...groupSection(group));
  lines.push(
    '## What is settled, and what is being revised',
    '',
    '| What is said | How firm | What it rests on | Read in |',
    '| --- | --- | --- | --- |',
    ...CLAIMS.map(
      ({ claim, firm, rests, sources }) => `| ${cell(claim)} | ${FIRM[firm]} | ${cell(rests)} | ${sources.map(shortOf).join('; ')} |`
    ),
    '',
    '## What is not here',
    '',
    'A brain has more groups than these five. Those below are named in the sources that were read, and are not in the model:',
    'the five that are here make up for one another, and are made up for by these, more than a level shows.',
    '',
    ...MISSING.map(({ name, does, source }) => `- **${name}.** ${does} (${shortOf(source)}.)`),
    '',
    '## What the model cannot show',
    '',
    ...NOT_SHOWN.map(({ what, why, source }) => `- **${what}.** ${why} (${shortOf(source)}.)`),
    '',
    '## How it is held',
    '',
    '`npm run validate -- --suite mechanisms` makes nights of the same sleepers with each group turned down and up, and holds',
    'them to what was read: that every group at its healthy level changes nothing; that a night with no orexin is a night of',
    'narcolepsy at its most severe; that with the preoptic group gone about half of sleep is lost, and not all of it; that less',
    'of adenosine’s signal does what coffee does and more of it what a longer day does; that more of the wake groups holds REM',
    'sleep off; that with no clock a journey costs nothing; and that each group’s figure moves the same way at every step from',
    'none to twice. Its table is in `docs/validation/mechanisms/report.md`, and each target, with its source, in',
    '`tools/validate/targets.json`.',
    ''
  );
  return lines.join('\n');
}
