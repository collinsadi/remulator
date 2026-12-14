// What is typed in the Copilot's panel without a key, found among what the page does: the camera's
// places and the player by their own words, and everything else by the palette's own matcher, once
// the words that only make a sentence of it are set aside. Nothing is guessed past that: what is not
// found is said to be not found. A question is answered only where it asks how a thing is done, with
// where it is done by hand; what is in view and the last dream are told in the simulator's own words.

import { ACTIONS, matching, type ActionId, type ActionInfo } from '../actions/actions.ts';
import { SPEEDS } from '../session/clock.ts';
import type { Room, View } from '../stage/framing.ts';
import { AT } from './pack.ts';
import { NOT_DONE, PROPOSED } from './tools/act.ts';
import type { Phase } from './tutor.ts';

/** How the night plays, where one is on show to be played. */
export interface Player {
  playing: boolean;
  /** Seconds of the night for each second of watching. */
  speed: number;
}

/** Where the visitor is, as far as a command needs it. */
export interface Here {
  phase: Phase;
  room: Room;
  offers(id: ActionId): boolean;
  player: Player | null;
}

export type Command =
  /** Done at once, by the function the palette uses. */
  | { kind: 'act'; id: ActionId }
  /** Changes the night, or begins it: proposed, for the visitor's yes. */
  | { kind: 'propose'; id: ActionId }
  | { kind: 'camera'; view: View }
  | { kind: 'play'; on: boolean }
  | { kind: 'speed'; speed: number }
  /** The simulator's own words: of what is in view, or of the dream last told. */
  | { kind: 'built-in'; job: 'explain' | 'dream' }
  /** Nothing to do: a line to say. */
  | { kind: 'say'; said: string };

export const HELP =
  'Without a key, the Copilot does what the palette does. Try “show the face”, “faster”, “next REM” or “another night”; “how do I score” says where a thing is done by hand.';
export const NOT_FOUND = `Nothing on the page answers to that. ${HELP}`;
export const QUESTIONS =
  'Without a key, questions are not answered here. “Explain what’s in view” says what the page in view shows, and “how do I …” says where a thing is done by hand.';
export const NO_ONE = 'The camera is free once you go on with the sleeper chosen.';
export const NO_PLAYER = 'No night is on show to be played.';

/** Where a thing is done by hand, in a line. */
export const byHand = (info: ActionInfo): string => `By hand: ${AT[info.where]}.`;
export const notOffered = (info: ActionInfo): string => `${info.title} is not offered at this moment. ${byHand(info)}`;
export const infoOf = (id: ActionId): ActionInfo => ACTIONS.find((action) => action.id === id)!;

/** What only makes a sentence of a command. */
const FILLER = new Set(
  'please kindly can could would will you your i me my we us our let lets want need like to onto the a an her his their them him it its this that these those now just properly some'.split(
    ' '
  )
);
/** Words that open a question. */
const ASKS = new Set('what whats why who whose when which is are does do did was were should shall has have how'.split(' '));
/** What a question of how a thing is done opens with: it is answered with where it is done by hand. */
const HOW =
  /^(how (do|can|could|should|would|does) (i|we|you|one|someone)|how to|where (is|are|do i|can i|do you|does one)|where's|wheres)\s+/;
/** Words that say only what is to be done with a thing: set aside where the rest names it in a title. */
const LOOSE = new Set('change choose open pick select switch set show see make turn take bring get sheet panel on off'.split(' '));

/** The camera's places by the words for them, in each room: the face, where the sleeper sits up, is the eyes' place. */
const PLACES: Readonly<Record<string, Readonly<Record<Room, View>>>> = {
  face: { studio: 'eyes', bedroom: 'face' },
  eyes: { studio: 'eyes', bedroom: 'face' },
  eye: { studio: 'eyes', bedroom: 'face' },
  forehead: { studio: 'eyes', bedroom: 'face' },
  head: { studio: 'seated', bedroom: 'face' },
  band: { studio: 'side', bedroom: 'face' },
  side: { studio: 'side', bedroom: 'shoulder' },
  shoulder: { studio: 'side', bedroom: 'shoulder' },
  bed: { studio: 'seated', bedroom: 'bed' },
  room: { studio: 'seated', bedroom: 'bed' },
  body: { studio: 'seated', bedroom: 'bed' },
  seated: { studio: 'seated', bedroom: 'bed' },
  sitting: { studio: 'seated', bedroom: 'bed' }
};
/** What may go with a place's word in a command to look at it. */
const LOOK = new Set(
  'show see look looking view camera move go take frame closer from over at on of into back sleeper whole better clearly'.split(' ')
);

const PLAY = new Set(['play', 'start', 'resume', 'unpause', 'continue', 'go']);
const PAUSE = new Set(['pause', 'stop', 'hold', 'freeze', 'halt', 'wait']);
/** What may go with playing or pausing in a command to do it. */
const PLAYED = new Set(['playing', 'night', 'again', 'recording', 'sleep']);
/** What may go with "fast" or "slow" in a command to change the speed. */
const PACE = new Set(['fast', 'slow', 'play', 'playing', 'night', 'go', 'more', 'much', 'bit', 'little', 'lot', 'very']);

/** What was typed, in lower case, without its marks or the courtesy it opens with. */
function plain(typed: string): string {
  return typed
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^((please|kindly) )?((can|could|would|will) you )?((please|kindly) )?/, '');
}

/** The words of a command, without what only makes a sentence of it. */
const wordsOf = (said: string): string[] => said.split(' ').filter((word) => word !== '' && !FILLER.has(word));

/** An action of the page, by its own id. */
type Action = (typeof ACTIONS)[number];

const titleWords = (action: ActionInfo): string[] => action.title.toLowerCase().split(/[\s,:]+/);

/**
 * The action that answers to the words, by the palette's own matcher: every word found in it; or else, with the words
 * that only say what is to be done set aside, every word left beginning a word of its title.
 */
function found(words: readonly string[], among: readonly Action[]): Action | undefined {
  if (words.length === 0) return undefined;
  const all = matching(words.join(' '), among)[0];
  if (all) return all;
  const named = words.filter((word) => !LOOSE.has(word));
  if (named.length === 0 || named.length === words.length) return undefined;
  return matching(named.join(' '), among).find((action) => named.every((word) => titleWords(action).some((part) => part.startsWith(word))));
}

/** The place a command asks the camera to, by the first place it names, where every other word of it goes with looking. */
function placeOf(words: readonly string[], room: Room): View | null {
  const named = words.find((word) => word in PLACES);
  if (!named || !words.every((word) => word in PLACES || LOOK.has(word))) return null;
  return PLACES[named]![room];
}

/** The speed a command asks for, from the speed now; or null where it asks for none. */
function paceOf(words: readonly string[], speed: number): number | 'fastest' | 'slowest' | null {
  const has = (word: string): boolean => words.includes(word);
  const only = words.every((word) => PACE.has(word));
  const up = has('faster') || has('quicker') || (has('speed') && has('up')) || (has('fast') && only);
  const down = has('slower') || (has('slow') && (has('down') || only));
  if ((has('real') && has('time')) || (has('normal') && has('speed'))) return SPEEDS[0];
  if (up === down) return null;
  const next = up ? SPEEDS.find((one) => one > speed) : [...SPEEDS].reverse().find((one) => one < speed);
  return next ?? (up ? 'fastest' : 'slowest');
}

/** What the visitor's words ask of the page, where they are. */
export function commandFor(typed: string, here: Here): Command {
  const said = plain(typed);
  const words = wordsOf(said);
  if (words.length === 0 || words.join(' ') === 'help' || /^what (can|do) (i|you) (do|say|type|ask)( here)?$/.test(said))
    return { kind: 'say', said: HELP };

  // How a thing is done: where it is done by hand, and nothing done.
  const how = said.match(HOW);
  if (how) {
    const rest = wordsOf(said.slice(how[0].length));
    const action = placeOf(rest, here.room) || rest.includes('camera') ? infoOf('look') : found(rest, ACTIONS);
    return { kind: 'say', said: action ? `${action.title}. ${byHand(action)}` : NOT_FOUND };
  }
  // What is in view, and the dream last told, in the simulator's own words; any other question is for a model.
  const asking = words.some((word) => ASKS.has(word));
  if (words.includes('explain') || (asking && words.some((word) => ['view', 'happening', 'seeing', 'stage'].includes(word))))
    return { kind: 'built-in', job: 'explain' };
  if (words.includes('dream') && (asking || words.some((word) => ['tell', 'last', 'told', 'report', 'remember'].includes(word))))
    return { kind: 'built-in', job: 'dream' };
  if (ASKS.has(words[0]!)) return { kind: 'say', said: QUESTIONS };

  // The camera, where someone is on show to be looked at.
  const view = placeOf(words, here.room);
  if (view) return here.phase === 'sleeper' || here.phase === 'level' ? { kind: 'say', said: NO_ONE } : { kind: 'camera', view };

  // The player, by how it plays now: faster and slower from the speed it plays at, and played or paused only where it is not.
  const { player } = here;
  const pace = paceOf(words, player?.speed ?? SPEEDS[0]);
  if (pace !== null) {
    if (!player) return { kind: 'say', said: NO_PLAYER };
    if (pace === 'fastest') return { kind: 'say', said: `The night plays as fast as it can already, at ${SPEEDS.at(-1)}×.` };
    if (pace === 'slowest') return { kind: 'say', said: 'The night plays as slowly as it can already, in real time.' };
    return { kind: 'speed', speed: pace };
  }
  if (here.phase === 'night' && player && words.every((word) => PLAY.has(word) || PAUSE.has(word) || PLAYED.has(word))) {
    const on = words.some((word) => PLAY.has(word));
    if (on !== words.some((word) => PAUSE.has(word))) {
      if (on === player.playing) return { kind: 'say', said: on ? 'The night is playing already.' : 'The night is paused already.' };
      return { kind: 'play', on };
    }
  }

  // Everything else, as the palette finds it: among what is offered here, or else where it is done by hand.
  const offered = found(
    words,
    ACTIONS.filter((action) => here.offers(action.id))
  );
  if (offered) {
    const id = offered.id;
    if (NOT_DONE.has(id))
      return {
        kind: 'say',
        said:
          id === 'copilot'
            ? 'The Copilot is open already.'
            : id === 'guide'
              ? `The guided night is a lesson of its own. ${byHand(offered)}`
              : `Scoring is yours to do. ${byHand(offered)}`
      };
    return PROPOSED.has(id) ? { kind: 'propose', id } : { kind: 'act', id };
  }
  const elsewhere = found(words, ACTIONS);
  return { kind: 'say', said: elsewhere ? notOffered(elsewhere) : NOT_FOUND };
}
