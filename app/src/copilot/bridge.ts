// What the workbench gives the Copilot: the night as it is on show, what the visitor has still to
// find in it, the simulator's own words for what is in view, and the way a change the visitor has
// accepted is made. Each is read from the workbench at the moment it is asked, through `live`.

import { PEOPLE } from '@remulator/engine';
import { act, offers } from '../actions/handlers.ts';
import type { Place } from './context.ts';
import { selectorOf, type Part, type Step } from './plans.ts';
import type { Bridge, Job } from './session.ts';
import type { Phase, StillHidden, World } from './tutor.ts';
import type { EngineClient, OpenNight } from '../engine/client.ts';
import { STAGE_NOTES, marksOn } from '../explain/notes.ts';
import { PLAIN_STAGES, plainReason } from '../explain/plain.ts';
import { reportWords } from '../explain/report.ts';
import type { Grade } from '../score/grade.ts';
import { hintFor } from '../score/hints.ts';
import { pastGrades, type Stretch } from '../score/kept.ts';
import { MARKABLE } from '../score/marks.ts';
import type { Level } from '../session/levels.ts';
import type { Setup } from '../session/setup.ts';
import type { Orbit, View } from '../stage/framing.ts';

const EPOCH = PEOPLE.epoch;

/** How the Copilot, or a live stream, moves the night on show: the deck does it, or says why it does not. */
export interface Steer {
  /** How fast the night plays now, and whether it plays. */
  speedNow: number;
  playing: boolean;
  seek(seconds: number): string | void;
  speed(speed: number): string | void;
  play(): string | void;
}

/** The workbench as it is at the moment the Copilot asks. */
export interface Live {
  night: OpenNight | null;
  client: EngineClient | null;
  /** The setup of the night on show. */
  setup: Setup;
  /** Where the playhead is, in seconds from lights out. */
  at: number;
  steer: Steer | null;
  /** The stretch being scored by hand, while one is. */
  scoring: Stretch | null;
  /** A mystery sleeper is on show, and not yet named. */
  solving: boolean;
  /** The grade of the stretch being scored, once it is graded. */
  graded: Grade | null;
  level: Level;
  device: string;
  /** Where the visitor is in the app: the room, the camera's place, the sheet open, and a lesson or scoring under way. */
  place: Place;
  /** Where the visitor is on the way to the night, or at it. */
  phase: Phase;
  /** Puts the camera at a place of the room on show and turns it from there, while someone is there to be looked at. */
  frame: ((view: View, by: Orbit) => void) | null;
  apply: Bridge['apply'];
  /** The night on show is not yet the one for the setup: a newer one is being made. */
  making: boolean;
  /** The engine could not make the night. */
  failed: boolean;
  /** What the page shows now, kept to put a part of it back after a step of a plan. */
  snapshot(): unknown;
  restore(kept: unknown, part: Part): string | void;
}

const NOT_ON_SHOW = 'The night is not on show yet: wait for it to be made, then ask again.';
const NO_ONE = 'No one is on show to be looked at yet: the camera is free once the sleeper is chosen.';
/**
 * How long a step of a plan waits for the night to be made again, how long its control is seen lit first, and how
 * often a control not on show yet is looked for.
 */
const MAKING_MS = 60_000;
const LIT_MS = 450;
const LOOK_MS = 50;

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * Lights the control a step of a plan uses, where it is on show and not a line of the palette; gives back how to put it
 * out. A control that comes a moment late, as the page shows what the step before did, is lit when it comes.
 */
export function light(step: Step): () => void {
  let control: HTMLElement | undefined;
  const find = (): boolean => {
    control = [...document.querySelectorAll<HTMLElement>(selectorOf(step))].find(
      (element) => !element.closest('[data-palette]') && element.getClientRects().length > 0
    );
    control?.setAttribute('data-lit', '');
    return control !== undefined;
  };
  const looking = find() ? undefined : window.setInterval(() => find() && window.clearInterval(looking), LOOK_MS);
  return () => {
    window.clearInterval(looking);
    control?.removeAttribute('data-lit');
  };
}

/** The pages whose stage and events the Copilot is not told: all of a mystery's, and those of a stretch being scored. */
export function hiddenOf({ night, scoring, solving }: Live): ReadonlySet<number> {
  if (!night) return new Set();
  const pages = night.view.timeline().stages.length;
  if (solving) return new Set(Array.from({ length: pages }, (_, page) => page));
  if (scoring)
    return new Set(Array.from({ length: Math.max(0, Math.min(scoring.to, pages) - scoring.from) }, (_, page) => scoring.from + page));
  return new Set();
}

/** What an answer must not give away: the stage of a page in view that is being scored, the marks on it, a mystery's name. */
export function stillHiddenOf({ night, scoring, solving, at }: Live): StillHidden {
  const page = Math.floor(at / EPOCH);
  if (!night || !scoring || page < scoring.from || page >= scoring.to) return { page: null, mystery: solving };
  const marks = night.view.events({ from: page * EPOCH, to: (page + 1) * EPOCH }, [...MARKABLE]).map((event) => event.kind);
  return { page: { marks: [...new Set(marks)] }, mystery: solving };
}

/** The simulator's own words for a job, shown where the Copilot's answer is set aside or cannot be had. */
export function builtInWords(live: Live, job: Job): string {
  const { night, at } = live;
  if (!night) return NOT_ON_SHOW;
  const view = night.view;
  if (job === 'dream') {
    const told = view.reports().filter((report) => report.at <= at);
    return told.length ? reportWords(told.at(-1)!) : 'No one has been woken and asked about a dream in this night, up to this moment.';
  }
  const timeline = view.timeline();
  const page = Math.max(0, Math.min(Math.floor(at / EPOCH), timeline.stages.length - 1));
  const rule = timeline.rules[page] ?? '';
  // While the page is to be scored, the first step of the hint for it, as the deck gives it: never its stage.
  if (stillHiddenOf(live).page || hiddenOf(live).has(page))
    return hintFor(rule)[0] ?? 'Which stage is this page? Look at the front of the head first.';
  const stage = timeline.stages[page]!;
  const events = view.events({ from: page * EPOCH, to: (page + 1) * EPOCH });
  // The stage by its name, once: a reading that opens with the same stage in plain words ("Awake.") goes on from after it.
  const reading = plainReason(rule, EPOCH);
  const plain = `${PLAIN_STAGES[stage]}. `;
  return `${STAGE_NOTES[stage].name}. ${reading.startsWith(plain) ? reading.slice(plain.length) : reading} ${marksOn(events)}`;
}

/** The Copilot's view of the workbench: one object for as long as the workbench is open, reading it afresh each time. */
export function bridgeOf(live: () => Live): Bridge {
  const world: World = {
    night: () => live().night,
    setup: () => live().setup,
    lightsOut: () => live().setup.night.bedtime,
    playhead: () => live().at,
    seek: (seconds) => {
      const steer = live().steer;
      return steer ? steer.seek(seconds) : NOT_ON_SHOW;
    },
    setSpeed: (speed) => {
      const steer = live().steer;
      return steer ? steer.speed(speed) : NOT_ON_SHOW;
    },
    act: (id) => act(id),
    offers: (id) => offers(id),
    phase: () => live().phase,
    camera: () => {
      const { room, view } = live().place;
      return { room: room === 'bedroom' ? 'bedroom' : 'studio', view };
    },
    frame: (view, by) => {
      const frame = live().frame;
      if (!frame) return NO_ONE;
      frame(view, by);
    },
    hidden: () => hiddenOf(live()),
    mystery: () => live().solving,
    graded: () => live().graded,
    past: () => pastGrades(),
    signals: (lens, range) => {
      const client = live().client;
      return client ? client.signals(lens, range) : Promise.reject(new Error(NOT_ON_SHOW));
    }
  };
  return {
    world,
    level: () => live().level,
    // The traces have no selection of their own yet: what is in view is the stretch explained.
    selection: () => null,
    device: () => live().device,
    place: () => live().place,
    builtIn: (job) => builtInWords(live(), job),
    stillHidden: () => stillHiddenOf(live()),
    apply: (made) => live().apply(made),
    hands: {
      snapshot: () => live().snapshot(),
      restore: (kept, part) => live().restore(kept, part),
      light,
      // Once what was done is drawn, and read afresh through `live`: then, where the night is made again, until it is.
      settled: async () => {
        await wait(100);
        for (let waited = 0; waited < MAKING_MS; waited += 100) {
          const now = live();
          if (now.failed) return 'The night could not be made.';
          if (!now.making) return;
          await wait(100);
        }
        return 'The night took too long to make.';
      },
      pause: () => wait(LIT_MS)
    }
  };
}
