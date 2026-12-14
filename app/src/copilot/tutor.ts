// What the Copilot may be told of a night while the visitor scores it: the night with what is
// still to be found taken out. While a page is unscored, its stage and its events are not in it,
// for a spindle or a sawtooth wave says the stage as plainly as its name. While a mystery
// sleeper's condition is unnamed, the conditions and what was taken are not in it either. The
// tools read the night only through this view, so what the visitor has yet to find is never sent,
// and a model cannot repeat what it was never sent.

import {
  PEOPLE,
  type ConditionId,
  type EventKind,
  type Lens,
  type NightView,
  type Score,
  type SignalBlock,
  type SleepEvent,
  type Stage,
  type TimeRange
} from '@remulator/engine';
import type { ActionId } from '../actions/actions.ts';
import type { PastGrade } from '../score/kept.ts';
import type { Grade } from '../score/grade.ts';
import type { Setup } from '../session/setup.ts';
import type { Orbit, Room, View } from '../stage/framing.ts';
import { CONDITION_WORDS } from '../sheets/given.ts';

const EPOCH = PEOPLE.epoch;

/**
 * Where a visit is. A first one is asked one question: how much to show at first. Then, at
 * either level, it goes through three steps: a sleeper, a band on their head (and the fitting
 * room, where they sit awake with it on), and good night. After that it is the night, which is
 * guided for a beginner and at rest for an expert.
 */
export type Phase = 'level' | 'sleeper' | 'band' | 'fitting' | 'night';

/** What the tools see of the app: the open night, where it is being looked at, and how fast it plays. */
export interface World {
  night(): { view: NightView; score: Score } | null;
  setup(): Setup;
  /** Lights out, as "23:00". */
  lightsOut(): string;
  playhead(): number;
  /** Moves the playhead there; or says why it is not moved now, as while a stretch is scored by hand. */
  seek(seconds: number): string | void;
  /** Sets how fast the night plays; or says why it is not set now. */
  setSpeed(speed: number): string | void;
  /** Does an action of the page as the palette does it, if it is offered at this moment; says whether it was. */
  act(id: ActionId): boolean;
  /** Whether an action of the page is offered at this moment. */
  offers(id: ActionId): boolean;
  /** Where the visitor is on the way to the night, or at it. */
  phase(): Phase;
  /** The room on show, and the camera's place in it. */
  camera(): { room: Room; view: View };
  /** Puts the camera at a place of the room on show, as the place frames it, and turns it from there; or says why not now. */
  frame(view: View, by: Orbit): string | void;
  /** The pages whose stage the visitor has yet to find: those not yet scored in Score, and every page of a mystery sleeper's night until it is named. */
  hidden(): ReadonlySet<number>;
  /** True while a mystery sleeper's condition is unnamed. */
  mystery(): boolean;
  /** The grade of the stretch Score last graded on this night, or null where none has been. */
  graded(): Grade | null;
  /** Stretches graded before, as Score lists them, the latest first. */
  past(): readonly PastGrade[];
  /** The recording of a stretch through a device: worked out away from the page, so it comes later. */
  signals(lens: Lens, range: TimeRange): Promise<SignalBlock>;
}

/** The night as the Copilot may see it. */
export interface Sight {
  view: NightView;
  score: Score;
  /** The stage of a page, or "hidden" while the visitor has yet to find it. */
  stage(epoch: number): Stage | 'hidden';
  /** The events of a stretch that begin on a page whose stage is not hidden. */
  events(range: TimeRange, kinds: readonly EventKind[]): SleepEvent[];
  /** True while some page is hidden: what is made from every page, a sleep report's figures, is then not given. */
  partial: boolean;
  /** True while a mystery sleeper's condition is unnamed: what the matter is, and what was taken, go unsaid. */
  mystery: boolean;
}

export function sightOf(world: World): Sight | null {
  const night = world.night();
  if (!night) return null;
  const { view, score } = night;
  const hidden = world.hidden();
  const stages = view.timeline().stages;
  const seen = (start: number): boolean => !hidden.has(Math.floor(start / EPOCH));
  return {
    view,
    score,
    stage: (epoch) => (hidden.has(epoch) ? 'hidden' : (stages[epoch] ?? 'W')),
    events: (range, kinds) => view.events(range, [...kinds]).filter((event) => seen(event.start)),
    partial: hidden.size > 0,
    mystery: world.mystery()
  };
}

/** The words that name a stage, as a scorer writes it or as it is said. */
const STAGE_WORDS =
  /\b(N[1-4]|NREM|non-REM|REM|stage (?:[1-4]|W|R)|wake|awake|wakefulness|light sleep|settled sleep|deep sleep|slow[- ]wave sleep|drows(?:y|iness))\b/gi;

/** The words that name each kind of event a scorer marks. */
const MARK_WORDS: Readonly<Partial<Record<EventKind, RegExp>>> = {
  arousal: /\barousals?\b/gi,
  apnea: /\bapn(?:o)?eas?\b/gi,
  hypopnea: /\bhypopn(?:o)?eas?\b/gi,
  'limb-movement': /\b(?:leg|limb) (?:movements?|kicks?|jerks?)\b/gi
};

/** The names each condition goes by besides the one the Night sheet gives it: the usual longer and shorter ones, and the older ones. */
export const CONDITION_NAMES: Readonly<Record<ConditionId, readonly string[]>> = {
  'obstructive-apnea': ['obstructive sleep apnea', 'obstructive sleep apnoea', 'sleep apnea', 'sleep apnoea', 'OSA', 'OSAS'],
  'central-apnea': ['central sleep apnea', 'central sleep apnoea', 'central apnea', 'central apnoea', 'CSA', 'Cheyne-Stokes'],
  insomnia: ['insomnia'],
  narcolepsy: ['narcolepsy', 'narcoleptic'],
  'rem-behaviour-disorder': [
    'REM sleep behaviour disorder',
    'REM sleep behavior disorder',
    'REM behaviour disorder',
    'REM behavior disorder',
    'RBD'
  ],
  'periodic-limb-movements': ['periodic limb movement', 'periodic limb movements', 'PLMD', 'PLMS', 'restless legs', 'RLS'],
  bruxism: ['bruxism'],
  sleepwalking: ['sleepwalking', 'sleep walking', 'sleepwalker', 'somnambulism'],
  nightmares: ['nightmare disorder', 'nightmares'],
  depression: ['depression', 'depressive'],
  'jet-lag': ['jet lag', 'jetlag', 'jet-lag']
};

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CONDITIONS = new RegExp(
  `\\b(?:${[...CONDITION_WORDS.map((words) => words.name), ...Object.values(CONDITION_NAMES).flat()]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join('|')})\\b`,
  'gi'
);

/** What is still to be found where an answer is given. */
export interface StillHidden {
  /** The page in view is still to be scored: its stage, and the kinds of mark on it. */
  page: { marks: readonly EventKind[] } | null;
  /** A mystery sleeper's condition is still to be named. */
  mystery: boolean;
}

/**
 * The words in an answer that would give away what the visitor has yet to find: any stage named
 * while the page in view is unscored, a mark that is on it, and, for a mystery sleeper, the name of
 * any condition. An answer with one is not shown: the built-in hint for the step is shown instead.
 */
export function givenAway(text: string, hidden: StillHidden): string[] {
  const found: string[] = [];
  const add = (pattern: RegExp): void => {
    for (const match of text.matchAll(pattern)) found.push(match[0]);
  };
  if (hidden.page) {
    add(STAGE_WORDS);
    for (const kind of hidden.page.marks) {
      const words = MARK_WORDS[kind];
      if (words) add(words);
    }
  }
  if (hidden.mystery) add(CONDITIONS);
  return found;
}
