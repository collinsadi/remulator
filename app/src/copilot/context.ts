// The one place that builds what is sent to a model, and what the visitor is told was sent. A
// request holds: the instructions and the reference, the same for every call of a visit; each thing
// the visitor said, with the settings, where they were in the app and the facts of the stretch in
// view as they were when they said it; the answers; and the tools' results. Nothing else: no name, no identifier, nothing of
// the visitor's own but their words. "See what was sent" is drawn from the request itself.

import { CATALOGUE, deviceById } from '@remulator/engine';
import type { Level } from '../session/levels.ts';
import type { Setup } from '../session/setup.ts';
import type { View } from '../stage/framing.ts';
import { clockText } from '../traces/layout.ts';
import { SETTINGS } from './changes.ts';
import { INSTRUCTIONS } from './instructions.ts';
import { allowFacts, allowText, emptyAllowed, type Allowed } from './numbers.ts';
import { PACK_NAME, referencePack } from './pack.ts';
import type { Message, Provider, SystemPart, TurnRequest } from './providers/types.ts';
import { EPOCH, SEARCHABLE } from './tools/shape.ts';
import type { Sight } from './tutor.ts';

/** What goes with each thing the visitor says. */
export interface Turn {
  words: string;
  settings: string;
  inView: string;
}

/** The parts of a request the interface names: "your words, the current settings, where you are in the app, and the facts for the stretch in view". */
export const SENT_LINE = (provider: string): string =>
  `Sent to ${provider}: your words, the current settings, where you are in the app, and the facts for the stretch in view.`;

/** Where the visitor is in the app as they ask: the room, where the camera stands in it, the sheet open, and a lesson or scoring under way. */
/** The steps of the fitting room, as its own words name them. */
export type Step =
  | 'choosing who sleeps'
  | 'putting a band on the sleeper'
  | 'at the checks before the night'
  | 'at the checks, with the night waiting where it was left';

export interface Place {
  room: 'fitting room' | 'bedroom';
  /** In the fitting room, the step the visitor is at. */
  step: Step | null;
  view: View;
  /** The sheet open, by its title, if one is. */
  sheet: string | null;
  /** The lesson being taken, by its title, if one is. */
  lesson: string | null;
  /** True while a stretch of the night is scored by hand. */
  scoring: boolean;
}

/** What the camera looks at from each of its places. */
export const LOOKING: Readonly<Record<View, string>> = {
  seated: 'at the head and shoulders',
  eyes: 'at the eyes',
  side: 'at the side of the head',
  bed: 'at the whole bed',
  face: 'at the face',
  shoulder: 'over the shoulder'
};

/** Where the visitor is, in a line: from it and the reference's list of what is done where, "how do I" is answered with the way by hand. */
export function placeText(place: Place): string {
  const parts = [
    `in the ${place.room}`,
    ...(place.step ? [place.step] : []),
    `the camera looking ${LOOKING[place.view]}`,
    place.sheet ? `the ${place.sheet} sheet open` : 'no sheet open'
  ];
  if (place.lesson) parts.push(`taking the lesson “${place.lesson}”`);
  if (place.scoring) parts.push('scoring a stretch of the night by hand');
  return `where the visitor is: ${parts.join(', ')}`;
}

/** The instructions, then the reference: one prefix for every call of a visit, kept in the provider's cache. */
export function systemParts(): SystemPart[] {
  return [{ text: INSTRUCTIONS }, { text: referencePack(), cached: true }];
}

/** The settings now, a line each. Conditions and what was taken are listed where there are some, and never for a mystery sleeper. */
export function settingsText(setup: Setup, mystery: boolean): string {
  const glued = deviceById(setup.deviceId).electrode === 'gel-cup';
  const lines = SETTINGS.filter((setting) => {
    const [group, id] = setting.path.split('.');
    if (group === 'condition' || group === 'taken') {
      if (mystery) return false;
      return group === 'condition' ? setting.read(setup) !== 'none' : setup.substances.some((one) => one.id === id);
    }
    return !(glued && group === 'band' && id !== 'device');
  }).map((setting) => `${setting.path} (${setting.label}): ${setting.read(setup)}`);
  if (mystery) lines.push('conditions and what was taken: a mystery sleeper’s, unsaid until the visitor names what the matter is');
  else if (!setup.conditions.length && !setup.substances.length) lines.push('conditions and what was taken: none');
  return lines.join('\n');
}

/** A stretch in words: where it is, the stage of each page, and how many events of each kind began on it. */
function stretchText(sight: Sight, from: number, to: number, lightsOut: string): string {
  const first = Math.floor(from / EPOCH);
  const last = Math.max(first, Math.ceil(to / EPOCH) - 1);
  const stages = Array.from({ length: last - first + 1 }, (_, k) => sight.stage(first + k));
  const counts = new Map<string, number>();
  for (const event of sight.events({ from, to }, SEARCHABLE).filter((one) => one.start >= from))
    counts.set(event.kind, (counts.get(event.kind) ?? 0) + 1);
  const events = counts.size ? [...counts].map(([kind, count]) => `${kind} ${count}`).join(', ') : 'none';
  return `from ${clockText(lightsOut, from)} to ${clockText(lightsOut, to)}, pages ${first + 1} to ${last + 1}; stages: ${stages.join(', ')}; events that began in it: ${events}`;
}

/** The facts of what the visitor is looking at: the page at the playhead, any stretch they selected, the device, and their level. */
export function inViewText(
  sight: Sight,
  view: { playhead: number; selection: { from: number; to: number } | null; lightsOut: string; level: Level; device: string }
): string {
  const page = Math.min(Math.floor(view.playhead / EPOCH), sight.view.timeline().stages.length - 1);
  const lines = [
    `the visitor’s level: ${view.level}`,
    `the device: ${deviceById(view.device).name}`,
    `the page at the playhead: ${stretchText(sight, page * EPOCH, (page + 1) * EPOCH, view.lightsOut)}`
  ];
  if (view.selection) {
    // A selection longer than five minutes is given in short: its ends, and the pages in between.
    const to = Math.min(view.selection.to, view.selection.from + 300);
    lines.push(`the stretch the visitor selected: ${stretchText(sight, view.selection.from, to, view.lightsOut)}`);
  }
  if (sight.partial) lines.push('pages still to be scored by the visitor show as hidden');
  return lines.join('\n');
}

/** What the visitor said, with the settings and the facts in view, as the model is sent it. */
export function turnText(turn: Turn): string {
  return `${turn.words}\n\n<settings>\n${turn.settings}\n</settings>\n\n<in_view>\n${turn.inView}\n</in_view>`;
}

/** Names that hold digits, which the check on numbers reads as names: each device's, and every channel and site it records. */
export const NAMES: readonly string[] = [
  ...new Set(
    CATALOGUE.flatMap((device) => [
      device.name,
      ...device.channels.flatMap((channel) => [channel.label, channel.plus ?? '', channel.minus ?? ''])
    ])
  )
].filter((name) => /\d/.test(name));

/** Every number an answer may use: those in the instructions and the reference, in what the visitor said and was shown, and in the tools' results. */
export function allowedBy(messages: readonly Message[], names: readonly string[] = NAMES): Allowed {
  const allowed = emptyAllowed();
  allowText(allowed, INSTRUCTIONS, names);
  allowText(allowed, referencePack(), names);
  for (const message of messages) {
    if (message.role === 'user') allowText(allowed, message.text, names);
    if (message.role === 'tool')
      for (const one of message.results) {
        try {
          allowFacts(allowed, JSON.parse(one.content) as unknown, names);
        } catch {
          allowText(allowed, one.content, names);
        }
      }
  }
  return allowed;
}

/** A request as the visitor is shown it: the instructions and the messages in full, the reference by its name and length. */
export interface Disclosure {
  provider: string;
  model: string;
  instructions: string;
  pack: { name: string; characters: number };
  tools: string[];
  messages: readonly Message[];
}

export function disclosed(provider: string, request: TurnRequest): Disclosure {
  const [instructions, pack] = request.system;
  return {
    provider,
    model: request.model,
    instructions: instructions?.text ?? '',
    pack: { name: PACK_NAME, characters: pack?.text.length ?? 0 },
    tools: request.tools.map((tool) => tool.name),
    messages: request.messages
  };
}

/** A provider that keeps the last request it was given, so what the visitor is shown is what was sent. */
export function recorded(provider: Provider): Provider & { last(): TurnRequest | null } {
  let last: TurnRequest | null = null;
  return {
    id: provider.id,
    check: (signal) => provider.check(signal),
    turn(request) {
      last = request;
      return provider.turn(request);
    },
    last: () => last
  };
}
