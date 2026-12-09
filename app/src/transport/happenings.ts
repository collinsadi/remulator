// What a visitor can make happen in the night, at the moment the playhead is at. Each is an event
// the engine takes: the night from that moment on is made again with it, and nothing before the
// moment changes. The transport's plus lists them; the palette reaches each by typing.

import type { UserEvent, UserEventKind } from '@remulator/engine';
import type { ActionId } from '../actions/actions';

export interface Happening {
  /** The action of the page that does it. */
  id: Extract<ActionId, 'sound' | 'wake' | 'stop-breath' | 'kick' | 'grind' | 'talk' | 'roll' | 'mask'>;
  kind: UserEventKind;
  /** What it is called in the list. */
  name: string;
  /** One line: what it is. */
  does: string;
}

/** How loud the sound is that the page makes: a door shut in the next room. */
export const SOUND_DB = 65;

const ALWAYS: readonly Happening[] = [
  { id: 'sound', kind: 'sound', name: 'A sound in the room', does: `A door is shut in the next room, at ${SOUND_DB} dB.` },
  { id: 'wake', kind: 'awakening', name: 'Wake the sleeper', does: 'They are called until they wake.' },
  { id: 'stop-breath', kind: 'apnea', name: 'A breath that stops', does: 'The throat closes until an arousal opens it.' },
  { id: 'kick', kind: 'leg-kick', name: 'A leg kick', does: 'A leg jerks under the covers.' },
  { id: 'grind', kind: 'teeth-grinding', name: 'Teeth grinding', does: 'The jaw grinds for some seconds.' },
  { id: 'talk', kind: 'sleep-talking', name: 'Sleep talking', does: 'The sleeper mutters for a few seconds.' },
  { id: 'roll', kind: 'roll-over', name: 'Roll over', does: 'The sleeper turns onto another side.' }
];
const MASK_ON: Happening = {
  id: 'mask',
  kind: 'cpap-on',
  name: 'Put the mask on',
  does: 'Air under pressure holds the throat open from here on.'
};
const MASK_OFF: Happening = {
  id: 'mask',
  kind: 'cpap-off',
  name: 'Take the mask off',
  does: 'From here on nothing holds the throat open.'
};

/**
 * Whether the sleeper wears the mask at a moment of the night: it is worn from the second it is
 * put on to the second it is taken off. Put on and taken off at one instant, it is on, wherever
 * each stands in the log: as the engine has it.
 */
export function maskWorn(events: readonly UserEvent[], at: number): boolean {
  let worn = false;
  let last = -Infinity;
  for (const event of events) {
    if ((event.kind !== 'cpap-on' && event.kind !== 'cpap-off') || event.at > at || event.at < last) continue;
    worn = event.kind === 'cpap-on' || (event.at === last && worn);
    last = event.at;
  }
  return worn;
}

/** What can be made to happen at a moment of a night: the mask is put on where it is off, and taken off where it is on. */
export function happeningsAt(events: readonly UserEvent[], at: number): readonly Happening[] {
  return [...ALWAYS, maskWorn(events, at) ? MASK_OFF : MASK_ON];
}

/** The event that a happening is, at a moment of the night. */
export function eventOf(happening: Happening, at: number): UserEvent {
  return happening.kind === 'sound' ? { kind: 'sound', at, loudnessDb: SOUND_DB } : { kind: happening.kind, at };
}
