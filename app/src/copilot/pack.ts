// The reference the Copilot is given with every conversation: the app's own words on the stages,
// the rules that scored each page, each kind of event, each device, each condition and thing
// taken, and what a visitor can do and where on the page it is done. It is built from the same
// tables the interface shows and the palette lists, in a fixed order, so it is the same
// text, byte for byte, for every visit to one build of the site: a provider then keeps it in its
// cache, and later calls read it for a tenth of the price.

import { CATALOGUE, REASONS, fitFor } from '@remulator/engine';
import { ACTIONS, keyName, type ActionInfo } from '../actions/actions.ts';
import { ELECTRODES } from '../explain/electrodes.ts';
import { EVENT_NOTES, STAGE_NOTES } from '../explain/notes.ts';
import { plainReason } from '../explain/plain.ts';
import { CONDITION_WORDS, NOT_A_DIAGNOSIS, SUBSTANCE_WORDS } from '../sheets/given.ts';
import { deviceFacts } from './tools/device.ts';
import { STAGES } from './tools/shape.ts';

export const PACK_NAME = 'The simulator’s reference';

function section(title: string, lines: readonly string[]): string {
  return `## ${title}\n\n${lines.join('\n')}\n`;
}

/** How everything the visitor can do is reached by typing. */
const PALETTE =
  'Every one of these is also found by typing a few of its words in the palette, which Cmd K or Ctrl K opens, or the button at the top that finds an action by typing. Some are offered only at some moments: with a night on show, or while a stretch is scored by hand.';

/** Where on the page each action is done at a press, as the reference says it. */
export const AT: Record<ActionInfo['where'], string> = {
  dock: 'the dock along the foot of the page',
  transport: 'the transport under the traces',
  plus: 'the plus at the end of the transport, at the moment the playhead is at',
  deck: 'the tools over the traces',
  top: 'the buttons at the top of the page',
  settings: 'Settings, the last of the buttons at the top',
  night: 'the Night sheet, from the dock',
  band: 'the Band sheet, from the dock',
  files: 'the Files sheet, from the Night sheet',
  steps: 'the fitting room, at its step: who sleeps, the band, then the checks and good night'
};

/** The reference, as one text. */
export function referencePack(): string {
  const head = 56;
  const parts = [
    `# ${PACK_NAME}\n\n${NOT_A_DIAGNOSIS}\n`,
    section(
      'The stages of sleep',
      STAGES.map((stage) => {
        const { name, what, shows } = STAGE_NOTES[stage];
        return `- ${name}${name.startsWith(stage) ? '' : ` (${stage})`}: ${what} ${shows}`;
      })
    ),
    section(
      'The rules that scored each page, as a scorer writes them and in plain words',
      REASONS.map((reason) => `- ${reason}. In plain words: ${plainReason(reason, 30)}`)
    ),
    section(
      'The events of a night',
      Object.entries(EVENT_NOTES)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([kind, note]) => `- ${kind}, ${note.name}: ${note.what}`)
    ),
    section(
      'The devices',
      CATALOGUE.flatMap((device) => {
        const facts = deviceFacts(device, fitFor(head), fitFor(head).size) as {
          brain_channels: string[];
          also_records: string[];
          cannot_tell: string[];
        };
        return [
          `### ${device.name} (${device.id})`,
          '',
          device.about,
          `- Electrodes: ${ELECTRODES[device.electrode]}`,
          `- Channels on the head: ${facts.brain_channels.join(', ')}.`,
          ...(facts.also_records.length ? [`- Also records: ${facts.also_records.join('; ')}.`] : []),
          ...(facts.cannot_tell.length ? [`- Cannot tell: ${facts.cannot_tell.join('; ')}.`] : []),
          ...device.facts.map((fact) => `- ${fact.about}: ${fact.says}`),
          ''
        ];
      })
    ),
    section(
      'Conditions the simulator can give a sleeper',
      CONDITION_WORDS.map((words) => `- ${words.name}: ${words.does}`)
    ),
    section(
      'What a sleeper can take before the night',
      SUBSTANCE_WORDS.map((words) => `- ${words.name}: ${words.does}`)
    ),
    section('A laboratory rat', [
      '- The Studio also shows a laboratory rat’s day, on a bench of its own: the card set apart below the six people on the Sleeper sheet. Its day runs 24 hours from lights-on, 12 of light and 12 of dark, scored in epochs of four seconds as wake, NREM or REM, and recorded through a tethered implant (a screw over the frontal cortex, one over the parietal, and the neck) or a telemetered one (one channel between two screws, and the neck). The Copilot is not offered on the rat’s bench.'
    ]),
    section('What a visitor can do, and where', [
      `- ${PALETTE}`,
      ...ACTIONS.map(
        (action) =>
          `- ${action.title}: ${AT[action.where]}${'key' in action ? `; the key ${keyName(action.key)}` : ''}${'scoring' in action ? '; only while a stretch is scored by hand' : ''}.`
      )
    ])
  ];
  return parts.join('\n');
}
