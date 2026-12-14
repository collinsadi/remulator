import {
  AS_DESIGNED,
  bodyAt,
  castMember,
  debtAfter,
  deviceById,
  emptyBrain,
  landings,
  MODEL_VERSION,
  PEOPLE,
  scalpRadiusOf,
  sizeFor,
  type ConditionId,
  type ContactState,
  type Lens,
  type Place,
  type Stage,
  type UserEvent,
  type UserEventKind
} from '@remulator/engine';
import {
  ArrowUpDown,
  Brain,
  Camera,
  CloudMoon,
  Ellipsis,
  GraduationCap,
  Headphones,
  Layers2,
  Link2,
  ListChecks,
  MessagesSquare,
  Minus,
  Moon,
  Plus,
  ScanFace,
  Search,
  Settings,
  Tag,
  UserRound,
  Waypoints,
  X
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import type { EngineClient, OpenNight } from '@/engine/client';
import { SceneGlassButton } from '@/glass/SceneGlass';
import { ACTIONS } from '@/actions/actions';
import { act, useActions } from '@/actions/handlers';
import { doneWords } from '@/explain/done';
import { pageSummary } from '@/explain/notes';
import { plainReason, stageInWords } from '@/explain/plain';
import { lessonLink, lessonLinked } from '@/learn/address';
import { AskLayer } from '@/learn/AskLayer';
import type { Asked, AskedAt } from '@/learn/askable';
import { lacking, lessonById, ownNightOf, type Lesson, type StepSetting } from '@/learn/lessons';
import {
  hasBeenGuided,
  hasVisited,
  keepNight,
  keepSingleKeysAsTheyWere,
  lastNight,
  markGuided,
  markLearned,
  markVisited,
  singleKeysOn
} from '@/lib/visited';
import { grade, ruleWords, type Grade } from '@/score/grade';
import { GradedSheet, type MysteryGrading } from '@/score/GradedSheet';
import { hintFor } from '@/score/hints';
import { MarkForm } from '@/score/MarkForm';
import { MARKABLE, MARK_NAMES, countedOf, gradeMarks, type Mark, type MarksGraded } from '@/score/marks';
import {
  keepGrade,
  keepMystery,
  keepNamed,
  keepStretch,
  keptMystery,
  keptStretch,
  namedMysteries,
  nightName,
  pastGrades,
  type Stretch
} from '@/score/kept';
import { HISTORIES, caseById, nextCase, setupOf, signsOf, whoOf, type MysteryCase } from '@/score/mystery';
import { ScoreBar } from '@/score/ScoreBar';
import { createRoomSound, type RoomSound } from '@/sound/room';
import { createClock } from '@/session/clock';
import { keptLevel, setLevel, useFirst, type Level } from '@/session/levels';
import { linkOf, openLink } from '@/session/link';
import { SPEEDS } from '@/session/clock';
import { besideOf, type BesideId } from '@/session/beside';
import {
  configOf,
  firstSetup,
  hoursInBed,
  withEvent,
  withFit,
  withNight,
  withSeed,
  nextSeed,
  withSleeper,
  WORN_AS,
  type Setup
} from '@/session/setup';
import { BandSheet } from '@/sheets/BandSheet';
import { BesideSheet } from '@/sheets/BesideSheet';
import { DreamsSheet } from '@/sheets/DreamsSheet';
import { FilesSheet } from '@/sheets/FilesSheet';
import { LearnSheet } from '@/sheets/LearnSheet';
import { NeuronsSheet } from '@/sheets/NeuronsSheet';
import { NightSheet } from '@/sheets/NightSheet';
import { AN_HOUR, ScoreSheet } from '@/sheets/ScoreSheet';
import { SettingsSheet } from '@/sheets/SettingsSheet';
import { SleeperSheet } from '@/sheets/SleeperSheet';
import { StreamSheet } from '@/sheets/StreamSheet';
import { clockSeconds, clockText, HEAD_HALF_RANGE, pageStart, roundSize, type TraceChannel } from '@/traces/layout';
import { MARKED, TraceDeck, type TraceMark } from '@/traces/TraceDeck';
import {
  askFor,
  lookFrom,
  onBandPulled,
  seeInside,
  seeThrough,
  showBody,
  showBrain,
  showClock,
  tellContact,
  turnBy,
  wearBand
} from '@/stage/asked';
import { UNTURNED, VIEWS, roomOf, type Orbit, type Room, type View } from '@/stage/framing';
import { WaitingFor, WaitingPlace } from '@/stage/WaitingLine';
import { nextStart } from '@/transport/ribbon';
import { eventOf, happeningsAt } from '@/transport/happenings';
import { Transport } from '@/transport/Transport';
import { Dock, type DockItem } from '@/ui/Dock';
import { Palette } from '@/ui/Palette';
import { radioKeys } from '@/ui/radio-keys';
import type { Live, Steer } from '@/copilot/bridge';
import type { Part } from '@/copilot/plans';
import type { Phase } from '@/copilot/tutor';
import { PANEL_PLACE, PANEL_ROOM } from '@/copilot/place';
import { DeckSkeleton, ErrorBox } from '@/ui/States';
import { Arriving } from './Arriving';
import { CHECKS, Checks, HowComfortable, PutOnBand, WhoSleeps } from './FirstNight';
import { Guide } from './Guide';
import { StandingNote } from './StandingNote';
import { DECK, deckOpensAt } from './deck-size';
import { useCovered } from './useCovered';
import { useNarrow } from './useNarrow';
import { useNight } from './useNight';
import { useWindowHeight } from './useWindowHeight';

/** The seconds of an epoch: what a page is while the night is scored. */
const EPOCH = PEOPLE.epoch;
/** The lengths of a page of traces: thirty seconds to stage by, ten to look closely. */
const PAGES = [30, 10] as const;
/** How many times taller than usual the head's channels can be drawn. */
const GAINS = [0.5, 1, 2, 4] as const;
/** A button that draws the traces smaller or larger. At its limit it says it is unavailable and keeps the focus. */
const HEIGHT_BUTTON =
  'grid size-11 place-items-center rounded-full text-fg hover:bg-track-raised aria-disabled:cursor-default aria-disabled:bg-transparent aria-disabled:opacity-40 sm:size-10';

type SheetId = 'sleeper' | 'band' | 'night' | 'neurons' | 'dreams' | 'learn' | 'score' | 'settings' | 'beside' | 'files' | 'stream';
/** What the page showed before a step of a plan the Copilot carried out: what taking the step back puts as it was. */
interface Kept {
  setup: Setup;
  at: number;
  places: Record<Room, View>;
  sheet: SheetId | null;
  level: Level;
  speed: number | null;
  phase: Phase;
  /** Where the night was left for the fitting room, and whether the night is a first one, running by itself. */
  left: number | null;
  first: boolean;
}
/** The Copilot's panel, fetched with the rest of the Copilot the first time it is opened. */
const CopilotPanel = lazy(() => import('@/copilot/Panel'));
/** What the button that moves the camera says it will do, by where the camera will then stand. */
const LOOKS: Record<View, string> = {
  seated: 'Look at the head and shoulders',
  eyes: 'Look at the eyes',
  side: 'Look at the side of the head',
  bed: 'Look at the whole bed',
  face: 'Look at the face',
  shoulder: 'Look over the shoulder'
};
const DOCK: readonly DockItem<SheetId>[] = [
  { id: 'sleeper', label: 'Sleeper', icon: UserRound },
  { id: 'band', label: 'Band', icon: Headphones },
  { id: 'night', label: 'Night', icon: Moon },
  { id: 'neurons', label: 'Neurons', icon: Waypoints, wide: true },
  { id: 'dreams', label: 'Dreams', icon: CloudMoon, wide: true },
  { id: 'learn', label: 'Learn', icon: GraduationCap },
  { id: 'score', label: 'Score', icon: ListChecks, wide: true }
];
/** Each sheet by the title it shows, for the Copilot to be told which is open. */
const SHEET_TITLES: Record<SheetId, string> = {
  sleeper: 'Sleeper',
  band: 'Band',
  night: 'Night',
  neurons: 'Neurons',
  dreams: 'Dreams',
  learn: 'Learn',
  score: 'Score',
  settings: 'Settings',
  beside: 'Side by side',
  files: 'Files',
  stream: 'Live stream'
};
const NONE: readonly SheetId[] = [];
/** While a lesson is taken the night is the lesson's: who sleeps, what with and when, and scoring it, wait until it is left. */
const HELD_IN_A_LESSON: readonly SheetId[] = ['sleeper', 'band', 'night', 'neurons', 'dreams', 'score'];
/** While the night is scored it is not changed, and a lesson waits. */
const HELD_WHILE_SCORING: readonly SheetId[] = ['sleeper', 'band', 'night', 'neurons', 'dreams', 'learn'];

/** A stage said of a page, with what the page had been given before; or an event marked. */
type Taken = { epoch: number; before: Stage | undefined } | { mark: Mark };
/** The page of what was done last, to go back to as it is taken back. */
const pageOfTaken = (one: Taken | undefined): number | null =>
  one === undefined ? null : 'mark' in one ? Math.floor(one.mark.start / EPOCH) : one.epoch;

/** A stretch being scored by hand, under the name of the night it is of, with what was said in the order it was said. */
interface Scored {
  name: string;
  stretch: Stretch;
  /** Each stage said, with what its page had been given before, and each event marked: the way back. */
  taken: readonly Taken[];
  /** The page the deck goes to as scoring begins: a new one each time it does. */
  start: { epoch: number };
}
/** The lesson that is the guide of a first night. */
const GUIDE = 'a-night';

/**
 * The laboratory's channels that a band is compared with: the front, the centre and the back of
 * the head, and the two eyes and the chin, which the rule that scores an epoch reads as well.
 */
const REFERENCE_DEVICE = 'psg';
const REFERENCE_CHANNELS = ['F4-M1', 'C4-M1', 'O2-M1', 'E1-M2', 'E2-M2', 'Chin'];
/** How many tools the row over the traces has in all: the length of a page, the height of the traces, the marks, and which way is up. */
const ALL_TOOLS = 4;

/** How fast a first night starts running, in seconds of the night for each second. */
const FIRST_SPEED = 30;
/** Milliseconds the playhead takes along the ribbon from one moment of the guide to the next. */
const CARRY_MS = 1400;

/** The workbench: the night's setup, its ribbon and a page of its traces, over the scene. */
interface WorkbenchProps {
  /** The sleeper to begin with, chosen on the rat's bench: the night as it was left, with them in it. */
  sleeper?: string | undefined;
  /** Puts a laboratory rat's day on show in place of the night. */
  onRat?: (() => void) | undefined;
}

export default function Workbench({ sleeper, onRat }: WorkbenchProps = {}) {
  // A link to a night opens that night, and skips the steps of a first visit. Without one, a
  // visitor who has been here before finds the night as they left it.
  const [opened] = useState(() => openLink(location.hash) ?? (hasVisited() ? openLink(lastNight() ?? '') : null));
  const [own, setSetup] = useState<Setup>(() => {
    const start = opened?.setup ?? firstSetup();
    return sleeper === undefined || sleeper === start.sleeperId ? start : withSleeper(start, sleeper);
  });
  // A lesson that is being taken. Its steps are found in the night on show or, where that night lacks what the
  // lesson shows, in a night of the lesson's own. A link to a lesson opens it in that night, as does a lesson
  // whose thing no ordinary night holds. The visitor's own night is kept, and is back when the lesson is left.
  const [linked] = useState(() => lessonLinked(location.hash));
  const [lesson, setLesson] = useState<Lesson | null>(linked);
  const [lessonNight, setLessonNight] = useState(linked !== null);
  // What the step on show sets the page to: another band, another way of wearing it, the laboratory beside it.
  const [lessonWith, setLessonWith] = useState<StepSetting | null>(null);
  // Told by the deck as each step comes on show. A step that sets what the last one did changes nothing.
  const applyStep = useCallback(
    (setting: StepSetting | null): void => setLessonWith((now) => (JSON.stringify(now) === JSON.stringify(setting) ? now : setting)),
    []
  );
  // A mystery sleeper being met: their night is on show in place of the visitor's own, with what they have out of
  // sight, until it is named. Then it is the visitor's own night.
  const [mystery, setMystery] = useState<{ met: MysteryCase; setup: Setup; named: ConditionId | null } | null>(null);
  const solving = mystery !== null && mystery.named === null;
  const setup = useMemo(
    () => (mystery && mystery.named === null ? mystery.setup : lessonNight ? ownNightOf(lesson, own) : own),
    [mystery, lessonNight, lesson, own]
  );
  // The stage is asked for whoever sleeps tonight, with their hair as it now is.
  const { type: hairType, style: hairStyle, density: hairDensity, lengthCm: hairLength } = setup.profile.hair;
  useEffect(() => {
    askFor({ id: setup.sleeperId, hair: { type: hairType, style: hairStyle, density: hairDensity, lengthCm: hairLength } });
  }, [setup.sleeperId, hairType, hairStyle, hairDensity, hairLength]);
  const [phase, setPhase] = useState<Phase>(() => {
    const level = keptLevel();
    if (level === null) return 'level';
    if (opened || linked || hasVisited()) return 'night';
    // Whoever comes for the first time goes through the steps, at either level.
    return 'sleeper';
  });
  const guideFirst = useFirst('guide');
  // The level is set, here as in Settings: it is not asked for a second time. It says what is shown first, and
  // nothing of where a first visit is: the steps are the same at either level.
  const changeLevel = (level: Level): void => setLevel(level);
  // Whether anyone has been chosen to sleep yet: until then there is no head to fit, to look through or into.
  const chosen = phase !== 'level' && phase !== 'sleeper';
  // The one question of a first visit is answered. Whoever was here before goes on to their night; anyone else to
  // the first step, at either level: who sleeps tonight.
  const answer = (level: Level): void => {
    if (hasVisited()) keepSingleKeysAsTheyWere();
    setLevel(level);
    setPhase(opened || linked || hasVisited() ? 'night' : 'sleeper');
  };
  // What the top of the page has to say: that a link was copied, or that the one opened may not give the night it was made from.
  const [word, setWord] = useState<string | null>(() =>
    opened?.otherModel ? 'This link was made with another version of the model. The night may not be the one that was shared.' : null
  );
  // What the awake sleeper has been asked to do in the fitting room, and whether this is the night that followed it.
  const [asked, setAsked] = useState<readonly UserEvent[]>([]);
  const [first, setFirst] = useState(false);
  // A first night is guided, once: the guide is the first of the lessons. Any night can be, from Settings.
  const guided = lesson !== null;
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [palette, setPalette] = useState(false);
  // The Copilot's panel lies beside the night, which goes on under it. It shows the conversation, or how it is set up.
  const [copilotOpen, setCopilotOpen] = useState(false);
  // Opened from Settings, the panel shows first how the Copilot is set up: each opening from there draws it afresh.
  const [copilotOpening, setCopilotOpening] = useState({ setup: false, count: 0 });
  const openCopilot = (setup: boolean): void => {
    setCopilotOpening((now) => ({ setup, count: setup ? now.count + 1 : now.count }));
    setCopilotOpen(true);
  };
  const closeCopilot = (): void => {
    setCopilotOpen(false);
    // Focus goes back to the button that opens the panel, where the row shows it.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-action="copilot"]')?.focus());
  };
  // How the Copilot moves the night on show: the deck fills it in.
  const steer = useRef<Steer | null>(null);
  // The grade of a stretch scored by hand, with the stretch it is of: the Copilot may talk it over while that stretch is on.
  const lastGrade = useRef<{ grade: Grade; from: number; to: number } | null>(null);
  // A stretch of the visitor's own night, while it is scored by hand. It is kept in this browser under the name of the
  // night it is of, to be gone on with.
  const [scored, setScored] = useState<Scored | null>(null);
  const scoring = scored !== null;
  useEffect(() => {
    if (scored) keepStretch(scored.name, scored.stretch);
  }, [scored]);
  // The moment the night was at when a sheet was opened: the Band sheet tells how the band touched the head then.
  const [sheetAt, setSheetAt] = useState(0);
  // The share of the window's height a hand has given the traces. Until one has, they open as tall as their rows need.
  const [given, setDeck] = useState<number | null>(null);
  const tall = useWindowHeight();
  const narrow = useNarrow();
  const [compare, setCompare] = useState(() => opened?.view.compare ?? false);
  // The moment a link opens on, and the moment being looked at, as the deck last told it: a link to the night carries it.
  const [startAt, setStartAt] = useState(() => opened?.view.time ?? 0);
  const moment = useRef(startAt);
  // The moment the night is at, for a sheet that reads it while it is open.
  const readMoment = useCallback(() => moment.current, []);
  // The moment the fitting room is at: its clock is its own.
  const sat = useRef(0);
  // The night's configuration stays the same object until the night itself changes: a device only listens.
  const { profile, night, seed, conditions, substances, mask, groups, events, signal, loop, wakeEvery } = setup;
  // While a lesson's step asks for a band, or for it to be worn some way, that is what the night is listened to
  // with. The visitor's own band, and how they wear it, are as they left them.
  const deviceId = lessonWith?.device ?? setup.deviceId;
  const wornAs = lessonWith?.worn;
  const fit = useMemo(
    () => (wornAs ? { size: sizeFor(profile.headCircumferenceCm), ...WORN_AS[wornAs] } : setup.fit),
    [wornAs, profile.headCircumferenceCm, setup.fit]
  );
  const fitting = phase === 'fitting';
  const config = useMemo(
    () =>
      // In the fitting room the same sleeper sits awake, and what they are asked to do is all that happens.
      // What the sleeper has and took is of the night: awake in the chair, none of it shows.
      fitting
        ? configOf({ profile, night: { ...night, awake: true }, seed, events: asked })
        : configOf({ profile, night, seed, conditions, substances, mask, groups, events, signal, loop, wakeEvery }),
    [fitting, asked, profile, night, seed, conditions, substances, mask, groups, events, signal, loop, wakeEvery]
  );
  const state = useNight(config);
  const lens = useMemo<Lens>(() => ({ device: deviceId, fit, room: night.room }), [deviceId, fit, night.room]);
  const comparable = deviceId !== REFERENCE_DEVICE;
  // From the moment it is fitted the band is on the sleeper's head, worn as it is set to be: its
  // electrodes are drawn where the engine listens. A laboratory's cups are glued on where it listens, and are no band.
  const headCm = profile.headCircumferenceCm;
  // How far up the head the sleeper's turns have carried the band by the moment on show, in millimetres: it is drawn there.
  const [ridden, setRidden] = useState(0);
  useEffect(() => {
    const device = deviceById(deviceId);
    const radius = scalpRadiusOf(headCm / 100);
    const on = phase === 'fitting' || phase === 'night';
    const worn = ridden === 0 ? fit : { ...fit, heightMm: fit.heightMm + ridden };
    // A device that listens to the breath at the nose has a cannula there, and one that reads the blood's oxygen a clip on a finger.
    const breath = device.channels.some(({ kind }) => kind === 'nasal-pressure' || kind === 'airflow');
    const pulse = device.channels.some(({ kind }) => kind === 'oximetry');
    // A band that can shine a light on the closed eyes, for a cue, has the windows it shines from.
    const light = device.cues.includes('light');
    wearBand(
      on
        ? { kind: device.electrode, fit: worn, scalpRadius: radius, electrodes: landings(device, worn, radius), breath, pulse, light }
        : null
    );
  }, [phase, deviceId, fit, headCm, ridden]);
  // In the fitting room an expert has the laboratory's rows beside the band's from the first: the back of the head is
  // where closing the eyes shows. A beginner has the band's own, and the laboratory's once they are asked for.
  // Either can be said otherwise there, and what is said holds for the room.
  const besideInFitting = useFirst('beside');
  const [besideFit, setBesideFit] = useState<boolean | null>(null);
  // While a night is scored the laboratory's rows are on show, under any band's: they are what a scorer reads.
  const beside = fitting ? (besideFit ?? (besideInFitting || compare)) : scoring || (lessonWith?.compare ?? compare);
  const setBeside = (on: boolean): void => (fitting ? setBesideFit(on) : setCompare(on));
  // The buttons along the top that the level shows first: the rest are a search away.
  const bar: readonly string[] = useFirst('bar');
  // One it does not show joins the row once what it does has been asked for another way: what is on can then be
  // turned off where it is seen.
  const [called, setCalled] = useState<readonly string[]>([]);
  const inBar = (name: string): boolean => bar.includes(name) || called.includes(name);
  const call = (name: string): void => setCalled((now) => (now.includes(name) ? now : [...now, name]));
  const reference = useMemo<Lens | null>(
    // The laboratory's electrodes are glued on: how a band is worn means nothing to them.
    () => (beside && comparable ? { device: REFERENCE_DEVICE, fit: AS_DESIGNED, room: night.room } : null),
    [beside, comparable, night.room]
  );
  // How many rows of traces there are to read: the device's own, and the laboratory's beside them where they are shown.
  const rows =
    deviceById(deviceId).channels.length +
    (reference ? deviceById(reference.device).channels.filter((channel) => REFERENCE_CHANNELS.includes(channel.label)).length : 0);
  const deck = given ?? deckOpensAt(tall, rows);
  const lastAsked = asked.at(-1);

  // The night on show is kept for the next visit, with the place it is at when the page is left.
  const kept = useRef(() => undefined as void);
  useEffect(() => {
    kept.current = () => {
      // A lesson's night is not the visitor's, nor is a mystery's: theirs is kept as it was when either began.
      if (phase === 'night' && !lesson && !solving) keepNight(linkOf(own, { time: moment.current, compare: compare && comparable }));
    };
    kept.current();
  }, [own, lesson, solving, compare, comparable, phase]);
  useEffect(() => {
    const keep = (): void => kept.current();
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', keep);
    return () => {
      window.removeEventListener('pagehide', keep);
      document.removeEventListener('visibilitychange', keep);
    };
  }, []);

  /** Another setup. What was said about the last one no longer holds. */
  const change = (next: Setup): void => {
    setSetup(next);
    setWord(null);
    setStartAt(0);
  };

  /** Puts the night's link in the address bar and, where the browser allows, on the clipboard. */
  const share = (): void => {
    const link = linkOf(setup, { time: moment.current, compare: compare && comparable });
    history.replaceState(null, '', link);
    const address = location.origin + location.pathname + link;
    setWord('The link to this night is in the address bar.');
    navigator.clipboard?.writeText(address).then(
      () => setWord('A link to this night was copied.'),
      () => undefined
    );
  };
  const openSheet = (id: SheetId): void => {
    setSheetAt(phase === 'fitting' ? sat.current : moment.current);
    setSheet(id);
  };
  const atNight = phase === 'night';
  // The fitting room can be gone back to from a night: the same sleeper sits up, awake, with the band on, and is
  // asked what a laboratory asks before every study. The night waits where it was left.
  const [left, setLeft] = useState<number | null>(null);
  const fittingRoom =
    atNight && state.status === 'ready' && !guided && !scoring
      ? () => {
          kept.current();
          setLeft(moment.current);
          setSheet(null);
          setAsked([]);
          setPhase('fitting');
        }
      : undefined;
  /**
   * Begins a lesson over the night on show, or in its own night where no ordinary night holds what it shows. One
   * that is begun from the list has its address in the address bar, to be linked to.
   */
  const take = (next: Lesson, linkable = true): void => {
    setSheet(null);
    setLesson(next);
    setLessonNight(next.night !== undefined);
    setLessonWith(null);
    if (linkable) history.replaceState(null, '', lessonLink(next));
  };
  /** Leaves the lesson: the visitor's own night, band and way of wearing it are back. One taken to its end is remembered as taken. */
  const leave = (taken: boolean): void => {
    if (lesson?.id === GUIDE) markGuided();
    if (lesson && taken) markLearned(lesson.id);
    setLesson(null);
    setLessonNight(false);
    setLessonWith(null);
    if (lessonLinked(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  };
  const guide = atNight && state.status === 'ready' && !guided && !scoring ? () => take(lessonById(GUIDE)!, false) : undefined;
  /** Good night, said in the fitting room: whoever came here from a night goes back to it; anyone else begins one. */
  const goodNight = (): void => {
    markVisited();
    setAsked([]);
    if (left !== null) {
      // The night is where it was left, and at rest.
      setStartAt(left);
      setLeft(null);
      setFirst(false);
    } else {
      // A first night is guided, once, for whoever a guide is for. After that a first night runs by itself, fast.
      if (guideFirst && !hasBeenGuided()) setLesson(lessonById(GUIDE)!);
      setFirst(hasBeenGuided());
    }
    setPhase('night');
  };
  // Where the camera stands in each room, and where it goes next in the room on show when it is asked to move.
  const [places, setPlaces] = useState<Record<Room, View>>({ studio: VIEWS.studio[0], bedroom: VIEWS.bedroom[0] });
  const setPlace = useCallback((view: View): void => setPlaces((now) => ({ ...now, [roomOf(view)]: view })), []);
  useEffect(() => lookFrom(places.studio), [places.studio]);
  useEffect(() => lookFrom(places.bedroom), [places.bedroom]);
  // The camera put at a place as the place frames it, whatever a hand had done, and turned from there: the turn is
  // asked once the place is, since a new place undoes any turn.
  const turnAsked = useRef<Orbit | null>(null);
  const [framed, setFramed] = useState(0);
  const frame = (view: View, by: Orbit): void => {
    setPlace(view);
    turnAsked.current = by;
    setFramed((count) => count + 1);
  };
  useEffect(() => {
    const by = turnAsked.current;
    if (!by) return;
    turnAsked.current = null;
    turnBy(null);
    if (by.round !== 0 || by.high !== 0 || by.near !== 1) turnBy(by);
  }, [framed]);
  // A step of a plan the Copilot carried out, taken back: the part of the page it changed, put as it was before it.
  const restore = (before: Kept, part: Part): string | void => {
    if (part === 'setup') {
      change(before.setup);
      setStartAt(before.at);
    } else if (part === 'at') steer.current?.seek(before.at);
    else if (part === 'view') {
      setPlaces(before.places);
      turnAsked.current = UNTURNED;
      setFramed((count) => count + 1);
    } else if (part === 'sheet') {
      if (before.sheet) openSheet(before.sheet);
      else setSheet(null);
    } else if (part === 'speed') {
      if (before.speed !== null) steer.current?.speed(before.speed);
    } else if (part === 'phase') {
      if (before.phase === phase) return;
      // Back to the night left for the fitting room, where it was left.
      if (before.phase === 'night') return phase === 'fitting' ? goodNight() : 'The night is gone back to from the fitting room.';
      if (phase === 'night') {
        // Back to the fitting room from the night that good night began, or went back to.
        if (lesson) return 'The guided night has begun: the fitting room is gone back to once it is left.';
        kept.current();
        setLeft(before.left === null ? null : moment.current);
        setFirst(before.first);
      }
      setSheet(null);
      setPhase(before.phase);
    } else changeLevel(before.level);
  };
  // One who sits is in the fitting room: the sleeper of a night lies in the bedroom.
  const room: Room = phase === 'night' ? 'bedroom' : 'studio';
  const place = places[room];
  const around: readonly View[] = VIEWS[room];
  const nextPlace = around[(around.indexOf(place) + 1) % around.length]!;
  // The band can be taken hold of on the head and moved: up and down the head, and round it. A
  // pull is counted from how the band was worn when it was taken hold of, and the band goes in
  // whole millimetres and whole degrees, as far as a band can. A double press on it puts it back
  // where it was designed to sit, as tight as it was.
  const fitNow = useRef(fit);
  useEffect(() => {
    fitNow.current = fit;
  }, [fit]);
  useEffect(() => {
    let pulled: { from: typeof fit; heightMm: number; turnDeg: number } | null = null;
    return onBandPulled((pull) => {
      if (pull === 'let go') {
        pulled = null;
        return;
      }
      if (pull === 'put back') {
        pulled = null;
        setSetup((now) => withFit(now, { heightMm: 0, tiltDeg: 0, turnDeg: 0 }));
        return;
      }
      pulled ??= { from: fitNow.current, heightMm: 0, turnDeg: 0 };
      pulled.heightMm += pull.heightMm;
      pulled.turnDeg += pull.turnDeg;
      const [heightMm, turnDeg] = [Math.round(pulled.from.heightMm + pulled.heightMm), Math.round(pulled.from.turnDeg + pulled.turnDeg)];
      setSetup((now) => {
        const next = withFit(now, { heightMm, turnDeg });
        return next.fit.heightMm === now.fit.heightMm && next.fit.turnDeg === now.fit.turnDeg ? now : next;
      });
    });
  }, []);
  // Whether the sleeper's head is looked through, to see the standard sites and where the band's electrodes fall among them.
  const [through, setThrough] = useState(false);
  const lookedThrough = lessonWith?.through ?? through;
  useEffect(() => seeThrough(lookedThrough && chosen), [lookedThrough, chosen]);
  // Whether the head is looked into: the cortex is there, each of its patches tinted by what it is making.
  const [inside, setInside] = useState(false);
  // It shows what the cortex is making, which is what a scorer is to find: while a night is scored it is not looked into.
  const lookedInside = inside && chosen && !scoring;
  useEffect(() => seeInside(lookedInside), [lookedInside]);
  // Whether the night can be set up now: not while a lesson has set it, nor while it is scored.
  const setUp = atNight && !lesson && !scoring;
  // The Copilot is there wherever someone has been chosen to sleep: in the fitting room's steps as at night. Not in a
  // lesson, which is taken without it.
  const copilotHere = phase !== 'level' && !lesson;
  // What can be done here, for the palette and the keyboard as for the buttons.
  useActions({
    sites: chosen
      ? () => {
          setThrough(!through);
          call('sites');
        }
      : undefined,
    inside: chosen && !scoring ? () => setInside(!inside) : undefined,
    // While a lesson is taken the night is the lesson's to set: who sleeps, what with and when are for before and after.
    // While it is scored it stays as it is.
    sleeper: setUp ? () => openSheet('sleeper') : undefined,
    // In the fitting room the band can be changed too: it is where a band is tried on.
    band: setUp || phase === 'fitting' ? () => openSheet('band') : undefined,
    night: setUp ? () => openSheet('night') : undefined,
    neurons: setUp ? () => openSheet('neurons') : undefined,
    dreams: setUp ? () => openSheet('dreams') : undefined,
    another: setUp ? () => change(withSeed(own, freshSeed())) : undefined,
    beside: setUp ? () => openBeside() : undefined,
    // Not while a mystery sleeper is met: the scenario would name them, and what they have.
    files: setUp && !solving ? () => openSheet('files') : undefined,
    // Not while a mystery sleeper is met either: the streams would carry who they are.
    stream: setUp && !solving ? () => openSheet('stream') : undefined,
    learn: atNight && !scoring ? () => openSheet('learn') : undefined,
    score: atNight && !lesson ? () => openSheet('score') : undefined,
    compare:
      (atNight || fitting) && comparable && !scoring
        ? () => {
            setBeside(!beside);
            call('compare');
          }
        : undefined,
    'fitting-room': fittingRoom,
    // The fitting room's steps, as their own buttons take them.
    'go-on': phase === 'sleeper' ? () => setPhase('band') : undefined,
    'back-to-sleepers': phase === 'band' ? () => setPhase('sleeper') : undefined,
    fit: phase === 'band' ? () => setPhase('fitting') : undefined,
    'good-night': fitting && state.status === 'ready' ? goodNight : undefined,
    look: chosen ? () => setPlace(nextPlace) : undefined,
    link: atNight && !lesson && !solving ? share : undefined,
    copilot: copilotHere ? () => (copilotOpen ? closeCopilot() : openCopilot(false)) : undefined,
    settings: () => openSheet('settings'),
    guide,
    // Before the first question has been answered there is no level to change.
    'level-beginner': phase !== 'level' ? () => changeLevel('beginner') : undefined,
    'level-expert': phase !== 'level' ? () => changeLevel('expert') : undefined
  });
  // Cmd-K or Ctrl-K opens the palette; a key of its own does an action from anywhere on the page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if ((event.metaKey || event.ctrlKey) && key === 'k') {
        event.preventDefault();
        setPalette(true);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      // A key typed into a field is text, and a key pressed in a sheet is the sheet's.
      if (target?.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]')) return;
      // Space and Enter press whatever has the focus; the arrows move a slider or a choice that has it.
      if (
        (key === ' ' || key === 'Enter') &&
        target?.closest('button, a, [role="slider"], [role="radio"], [role="switch"], [role="separator"]')
      )
        return;
      if (key.startsWith('Arrow') && target?.closest('[role="slider"], [role="radio"], [role="radiogroup"], [role="separator"]')) return;
      // A letter or a sign does something only while the visitor lets single keys do things.
      if (key.length === 1 && key !== ' ' && !singleKeysOn()) return;
      // Two actions share a key only where they are never offered together: whichever is offered does it.
      const wanted = key === '=' ? '+' : key;
      if (ACTIONS.some((one) => 'key' in one && one.key === wanted && act(one.id))) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const freshSeed = (): number => nextSeed(setup.seed);
  // The visitor's own night as the engine made it, once it is made: not a lesson's night, and not the sleeper sat in the fitting room.
  const made = atNight && !lessonNight && state.status === 'ready' && state.settled ? state.night : null;
  // The night that follows it: the same sleeper and settings, the next number, and the sleep this night leaves owing.
  const after = useMemo(
    () =>
      made ? withNight(withSeed(own, nextSeed(own.seed)), { sleepDebtHours: Math.round(debtAfter(made.score) * 10) / 10 }) : undefined,
    [made, own]
  );
  // The night's name, under which what is scored of it is kept: the version of the model and all that makes the night.
  const scoreName = useMemo(() => nightName(`${MODEL_VERSION} ${JSON.stringify(config)}`), [config]);
  /** Scoring begins, on a stretch and at one of its pages: the night stands still there, and the sheets that set it up are held. */
  const beginScoring = (stretch: Stretch, epoch: number): void => {
    setSheet(null);
    setScored({ name: scoreName, stretch, taken: [], start: { epoch } });
  };
  // A stretch of an hour from the page on show, or up to the end of the night where less than an hour is left.
  const startScoring = made
    ? (): void => {
        const pages = made.view.timeline().stages.length;
        const first = Math.min(Math.floor(moment.current / EPOCH), Math.max(0, pages - AN_HOUR));
        beginScoring({ from: first, to: Math.min(pages, first + AN_HOUR), said: {} }, first);
      }
    : undefined;
  // A stretch of this night left half done is gone on with at its first page not yet scored.
  const goOnScoring = (): void => {
    const kept = keptStretch(scoreName);
    if (!kept) return;
    let epoch = kept.from;
    while (epoch < kept.to - 1 && kept.said[epoch] !== undefined) epoch += 1;
    beginScoring(kept, epoch);
  };
  // A lesson that ends by scoring its pages leaves the night on show to be scored. Where that was the lesson's own
  // night, it becomes the visitor's: the pages are of the night they were shown in.
  const scoreLesson = (stretch: { from: number; to: number }): void => {
    if (lessonNight) change(setup);
    leave(true);
    beginScoring({ ...stretch, said: {} }, stretch.from);
  };
  const stopScoring = (): void => {
    setSheet(null);
    setScored(null);
    // A mystery not yet named is left, to be gone on with: the visitor's own night is back.
    setMystery(null);
  };
  // A mystery sleeper is met: their night is made in place of the visitor's own, and scored whole, from lights out to
  // the alarm, from its first page not yet scored. One left unnamed is gone on with as it was left. The sheet stays
  // open, to say who they are and what they say.
  const meet = (): void => {
    const met = caseById(keptMystery() ?? '') ?? nextCase(namedMysteries().map((one) => one.id));
    const theirs = setupOf(met);
    const name = nightName(`${MODEL_VERSION} ${JSON.stringify(configOf(theirs))}`);
    const stretch = keptStretch(name) ?? { from: 0, to: Math.round(hoursInBed(theirs.night) * 120), said: {} };
    let epoch = stretch.from;
    while (epoch < stretch.to - 1 && stretch.said[epoch] !== undefined) epoch += 1;
    keepMystery(met.id);
    setMystery({ met, setup: theirs, named: null });
    setScored({ name, stretch, taken: [], start: { epoch } });
  };
  // Once what they have is named it is told, and their night is the visitor's own: the same night, not made again.
  const nameMystery = (id: ConditionId): void => {
    if (!mystery) return;
    keepNamed({ at: Date.now(), id: mystery.met.id, said: id });
    keepMystery(null);
    setSetup(mystery.setup);
    setMystery({ ...mystery, named: id });
  };
  // What a mystery's grading tells once it is named: what they have, what their account fits, and where it shows.
  const told = useMemo(
    () =>
      mystery?.named && made
        ? {
            said: mystery.named,
            truth: mystery.met.condition,
            severity: mystery.met.severity,
            fits: HISTORIES[mystery.met.condition].fits,
            signs: signsOf(mystery.met, made.view)
          }
        : null,
    [mystery, made]
  );
  const grading: MysteryGrading | undefined = mystery ? { who: whoOf(mystery.met.sleeper), onName: nameMystery, told } : undefined;
  // A mystery left unnamed is offered again in the Score sheet.
  const unnamed = sheet === 'score' && !mystery ? caseById(keptMystery() ?? '') : undefined;
  const sayOf = (epoch: number, stage: Stage): void =>
    setScored(
      (now) =>
        now && {
          ...now,
          stretch: { ...now.stretch, said: { ...now.stretch.said, [epoch]: stage } },
          taken: [...now.taken, { epoch, before: now.stretch.said[epoch] }]
        }
    );
  const markOn = (mark: Mark): void =>
    setScored(
      (now) =>
        now && {
          ...now,
          stretch: { ...now.stretch, marks: [...(now.stretch.marks ?? []), mark] },
          taken: [...now.taken, { mark }]
        }
    );
  // A mark taken off in the form goes, and so does the way back to it.
  const markOff = (mark: Mark): void =>
    setScored(
      (now) =>
        now && {
          ...now,
          stretch: { ...now.stretch, marks: (now.stretch.marks ?? []).filter((one) => one !== mark) },
          taken: now.taken.filter((one) => !('mark' in one) || one.mark !== mark)
        }
    );
  const takeBack = (): void =>
    setScored((now) => {
      const last = now?.taken.at(-1);
      if (!now || !last) return now;
      if ('mark' in last)
        return {
          ...now,
          stretch: { ...now.stretch, marks: (now.stretch.marks ?? []).filter((one) => one !== last.mark) },
          taken: now.taken.slice(0, -1)
        };
      const said: Record<number, Stage> = Object.fromEntries(
        Object.entries(now.stretch.said).filter(([page]) => Number(page) !== last.epoch)
      );
      if (last.before !== undefined) said[last.epoch] = last.before;
      return { ...now, stretch: { ...now.stretch, said }, taken: now.taken.slice(0, -1) };
    });
  // Each grade is listed in the Score sheet, with who slept and which of their nights it was. The same stretch graded
  // again with nothing changed is listed once.
  const keepGraded = (graded: Grade): void => {
    if (scored) lastGrade.current = { grade: graded, from: scored.stretch.from, to: scored.stretch.to };
    if (graded.scored === 0) return;
    const words = `${castMember(setup.sleeperId).name}, ${mystery ? 'a mystery' : `night ${setup.seed}`}`;
    const [latest] = pastGrades();
    if (latest?.night === words && latest.pages === graded.scored && latest.agreement === graded.agreement && latest.kappa === graded.kappa)
      return;
    keepGrade({ at: Date.now(), night: words, pages: graded.scored, agreement: graded.agreement, kappa: graded.kappa });
  };
  // What the Score sheet offers: to stop the stretch being scored, or to go on with one of this night left half done.
  const halfDone = sheet === 'score' && !scored ? keptStretch(scoreName) : null;
  const going = scored ?? (halfDone ? { stretch: halfDone } : null);
  // What this night can be put beside, and which of them the sheet opens on where it was asked for by name.
  // A night the Copilot proposed, which the visitor accepted to see beside their own.
  const [whatIf, setWhatIf] = useState<{ name: string; setup: Setup } | null>(null);
  const others = useMemo(() => besideOf(own, after, whatIf ?? undefined), [own, after, whatIf]);
  const [besidePicked, setBesidePicked] = useState<BesideId | null>(null);
  const openBeside = (first?: BesideId): void => {
    setBesidePicked(first ?? null);
    openSheet('beside');
  };
  const shown = useMemo(() => (made ? { stages: made.view.timeline().stages, score: made.score } : null), [made]);
  // What the Copilot reads of the workbench, as it is at the moment it asks: the night on show, where the playhead is,
  // what is being scored, where the visitor is in the app, and how a change it proposed is made once it is accepted.
  const live = useRef<Live | null>(null);
  useEffect(() => {
    const stretch = scored?.stretch ?? null;
    live.current = {
      // Outside the night there is none to read or move: the fitting room's few minutes awake are not one.
      night: state.status === 'ready' && atNight ? state.night : null,
      client: state.status === 'ready' && atNight ? state.client : null,
      setup,
      get at() {
        return moment.current;
      },
      get steer() {
        return atNight ? steer.current : null;
      },
      scoring: stretch,
      solving,
      get graded() {
        const kept = lastGrade.current;
        return stretch && kept && kept.from === stretch.from && kept.to === stretch.to ? kept.grade : null;
      },
      get level() {
        return keptLevel() ?? 'beginner';
      },
      device: deviceId,
      place: {
        room: room === 'bedroom' ? 'bedroom' : 'fitting room',
        step:
          phase === 'sleeper'
            ? 'choosing who sleeps'
            : phase === 'band'
              ? 'putting a band on the sleeper'
              : phase === 'fitting'
                ? left === null
                  ? 'at the checks before the night'
                  : 'at the checks, with the night waiting where it was left'
                : null,
        view: place,
        sheet: sheet ? SHEET_TITLES[sheet] : null,
        lesson: lesson?.title ?? null,
        scoring: stretch !== null
      },
      // The camera moves as the look button moves it: once someone is there to be looked at.
      frame: chosen ? frame : null,
      apply: (accepted) => {
        if (accepted.kind === 'go') change(accepted.setup);
        else {
          setWhatIf({ name: accepted.name, setup: accepted.setup });
          openBeside('what-if');
        }
      },
      phase,
      making: state.status === 'loading' || (state.status === 'ready' && (!state.settled || state.config !== config)),
      failed: state.status === 'failed',
      snapshot: (): Kept => ({
        setup,
        at: moment.current,
        places,
        sheet,
        level: keptLevel() ?? 'beginner',
        speed: steer.current?.speedNow ?? null,
        phase,
        left,
        first
      }),
      restore: (kept, part) => restore(kept as Kept, part)
    };
  });
  const readLive = useCallback((): Live => live.current!, []);

  return (
    <>
      {/* What the row holds takes a press; the room about it is the scene's, which a hand can turn. */}
      <div
        className="pointer-events-none absolute top-0 right-0 z-10 flex max-w-full flex-wrap items-center justify-end gap-2.5 p-5 *:pointer-events-auto"
        data-bar=""
      >
        <Arriving />
        {/* In a window as narrow as a phone the note would lie over the head it is about: there it stands over the traces. */}
        {lookedInside && !narrow && <InsideNote />}
        {/* On a narrow screen the word goes under the buttons, where it does not cover the name of the page. */}
        {word && (
          <p
            role="status"
            className="order-last flex max-w-[340px] items-center gap-1 rounded-tile bg-night py-1 pr-1 pl-3.5 text-label text-fg-soft sm:order-none"
            data-word=""
          >
            {word}
            <button
              type="button"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={() => setWord(null)}
              className="grid size-9 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
            >
              <Icon as={X} size={14} />
            </button>
          </p>
        )}
        {comparable && (atNight || fitting) && inBar('compare') && !scoring && (
          <SceneGlassButton
            aria-label="Compare with the sleep laboratory"
            title="Compare with the sleep laboratory"
            data-action="compare"
            aria-pressed={beside}
            onClick={() => setBeside(!beside)}
            // A phone is a viewer: its row has room for five, and the rest are a search away.
            className="max-sm:hidden"
          >
            <Icon as={Layers2} />
          </SceneGlassButton>
        )}
        {chosen && (
          <SceneGlassButton
            aria-label={LOOKS[nextPlace]}
            title={LOOKS[nextPlace]}
            data-action="look"
            data-looking={place}
            onClick={() => setPlace(nextPlace)}
          >
            <Icon as={Camera} />
          </SceneGlassButton>
        )}
        {chosen && inBar('sites') && (
          <SceneGlassButton
            aria-label="See the standard sites through the head"
            title="See the standard sites through the head"
            data-action="sites"
            aria-pressed={lookedThrough}
            onClick={() => setThrough(!lookedThrough)}
            className={phase === 'night' ? 'max-sm:hidden' : undefined}
          >
            <Icon as={ScanFace} />
          </SceneGlassButton>
        )}
        {chosen && !scoring && (
          <SceneGlassButton
            aria-label="See inside the head"
            title="See inside the head"
            data-action="inside"
            aria-pressed={inside}
            onClick={() => setInside(!inside)}
          >
            <Icon as={Brain} />
          </SceneGlassButton>
        )}
        {phase === 'night' && !lesson && !solving && bar.includes('link') && (
          <SceneGlassButton aria-label="Copy a link to this night" title="Copy a link to this night" data-action="link" onClick={share}>
            <Icon as={Link2} />
          </SceneGlassButton>
        )}
        {copilotHere && (
          <SceneGlassButton
            aria-label="Copilot"
            title="Copilot"
            data-action="copilot"
            aria-expanded={copilotOpen}
            onClick={() => (copilotOpen ? closeCopilot() : openCopilot(false))}
            // A phone is a viewer: the panel is a search away.
            className="max-sm:hidden"
          >
            <Icon as={MessagesSquare} />
          </SceneGlassButton>
        )}
        <SceneGlassButton
          aria-label="Find an action, by typing"
          title="Find an action, by typing"
          data-palette-button=""
          onClick={() => setPalette(true)}
        >
          <Icon as={Search} />
        </SceneGlassButton>
        <SceneGlassButton
          aria-label="Settings"
          title="Settings"
          data-action="settings"
          aria-haspopup="dialog"
          aria-expanded={sheet === 'settings'}
          onClick={() => openSheet('settings')}
        >
          <Icon as={Settings} />
        </SceneGlassButton>
      </div>

      {/* What the page is, for whoever reads it by its headings: whose night, once someone is chosen to sleep. */}
      <h1 className="sr-only">
        {phase === 'level' || phase === 'sleeper' ? 'A first night' : `${castMember(setup.sleeperId).name}’s night`}
      </h1>

      <section
        aria-label="The night"
        // On a phone held upright the bottom of the screen belongs to the system: the dock stays clear of it.
        // What it holds takes a press; the room it leaves about them is the scene's, which a hand can turn.
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] *:pointer-events-auto ${PANEL_ROOM}`}
        data-copilot-open={copilotOpen && copilotHere ? '' : undefined}
        data-workbench=""
        data-sleeper={setup.sleeperId}
        data-age={setup.profile.age}
        data-seed={setup.seed}
        data-device={deviceId}
        data-phase={phase}
        data-nights={state.status === 'ready' ? state.made : 0}
      >
        {/* What the page is waiting for is said here: over the scene, above whatever this column holds. */}
        <WaitingPlace />
        {/* A night that is made again after a change is on show, dimmed, until the new one is here. */}
        {state.status === 'ready' && !state.settled && chosen && phase !== 'band' && <WaitingFor id="night" what="Making the night" />}
        {lookedInside && narrow && <InsideNote className="self-start" />}
        {phase === 'level' ? (
          <HowComfortable onAnswer={answer} />
        ) : phase === 'sleeper' ? (
          <WhoSleeps
            chosen={setup.sleeperId}
            // Whoever is chosen is asked of the stage, and is seated when they have come: the one before them sits until then.
            onChoose={(id) => setSetup((now) => (now.sleeperId === id ? now : withSleeper(now, id)))}
            onGoOn={() => setPhase('band')}
          />
        ) : phase === 'band' ? (
          <PutOnBand
            setup={setup}
            onFit={() => setPhase('fitting')}
            onOtherBand={() => setSheet('band')}
            onBack={() => setPhase('sleeper')}
          />
        ) : state.status === 'ready' ? (
          <NightDeck
            // The fitting room and the night each start their own clock, as does a night of another length.
            key={`${phase} ${state.night.view.duration}`}
            night={state.night}
            client={state.client}
            lens={lens}
            reference={reference}
            settled={state.settled}
            height={deck}
            onResize={setDeck}
            onEvent={(event) => setSetup((now) => withEvent(now, event))}
            last={setup.events.at(-1)}
            onRide={setRidden}
            onBeside={lesson ? undefined : () => openBeside('before')}
            autoplay={fitting ? 1 : first ? FIRST_SPEED : undefined}
            // A lesson waits for the night it is to go through: until then the one from before is still on show.
            lesson={!fitting && state.settled && state.config === config ? lesson : null}
            onLessonEnd={leave}
            onStep={applyStep}
            onOwnNight={lessonNight ? undefined : () => setLessonNight(true)}
            onScoreLesson={scoreLesson}
            onLook={setPlace}
            inside={lookedInside}
            // Scoring waits for the night it is of: until it is made, the one from before is still on show.
            score={
              scored && atNight && state.settled && state.config === config
                ? {
                    stretch: scored.stretch,
                    start: scored.start,
                    last: pageOfTaken(scored.taken.at(-1)),
                    onSay: sayOf,
                    onMark: markOn,
                    onUnmark: markOff,
                    onUndo: takeBack,
                    onGraded: keepGraded,
                    onStop: stopScoring,
                    mystery: grading
                  }
                : null
            }
            startAt={fitting ? 0 : startAt}
            steer={steer}
            onTime={(time) => {
              if (fitting) sat.current = time;
              else moment.current = time;
            }}
            fitting={
              fitting
                ? {
                    name: castMember(setup.sleeperId).name,
                    last: lastAsked ? { kind: lastAsked.kind, at: lastAsked.at } : null,
                    onAsk: (kind, at) => setAsked((now) => [...now, { kind, at }]),
                    // Whoever came here from a night goes back to it; whoever is on the way to a first one says good night.
                    back: left !== null,
                    onGoodNight: goodNight
                  }
                : null
            }
          />
        ) : state.status === 'loading' ? (
          <>
            {/* The outline says it to a reader that speaks; the line over the scene says it to the eye. */}
            <WaitingFor id="night" what="Making the night" quiet />
            <DeckSkeleton height={`${deck * 100}dvh`} rows={deviceById(deviceId).channels.length > 8 ? 8 : 5} label="Making the night." />
          </>
        ) : (
          <ErrorBox
            title="The night could not be made."
            // What the engine itself said, where it said more than that it stopped.
            detail={state.message === 'The engine stopped.' ? undefined : state.message}
            action={{ label: 'Start the engine again', run: state.restart }}
            height={`${deck * 100}dvh`}
          >
            The engine that works out the night stopped. Nothing is lost: the night is made again from its number.
          </ErrorBox>
        )}
        {phase === 'night' && (
          <div className="flex justify-center">
            {/* While a lesson is taken, who sleeps, what with and when are not to be changed: the lesson has set them. */}
            <Dock<SheetId>
              items={DOCK}
              open={sheet === 'settings' || sheet === 'beside' ? null : sheet}
              onOpen={openSheet}
              held={lesson ? HELD_IN_A_LESSON : scoring ? HELD_WHILE_SCORING : NONE}
              why={
                lesson ? 'Leave the lesson to set up the night, or to score it' : 'Stop scoring to set up the night, or to take a lesson'
              }
            />
          </div>
        )}
      </section>

      <SleeperSheet open={sheet === 'sleeper'} onClose={() => setSheet(null)} setup={own} onChange={change} onRat={onRat} />
      <BandSheet
        open={sheet === 'band'}
        onClose={() => setSheet(null)}
        setup={own}
        onChange={change}
        onFittingRoom={fittingRoom}
        contact={
          state.status === 'ready' && sheet === 'band'
            ? { at: clockText(night.bedtime, sheetAt), electrodes: state.night.view.contact(lens, sheetAt) }
            : null
        }
      />
      <NightSheet
        open={sheet === 'night'}
        onClose={() => setSheet(null)}
        setup={own}
        onChange={change}
        freshSeed={freshSeed}
        after={after}
        onBeside={() => openBeside()}
        onNeurons={() => openSheet('neurons')}
        onDreams={() => openSheet('dreams')}
        onScore={() => openSheet('score')}
        onFiles={solving ? undefined : () => openSheet('files')}
      />
      <NeuronsSheet open={sheet === 'neurons'} onClose={() => setSheet(null)} setup={own} onChange={change} own={shown} />
      <DreamsSheet
        open={sheet === 'dreams'}
        onClose={() => setSheet(null)}
        setup={own}
        onChange={change}
        night={state.status === 'ready' ? { view: state.night.view, client: state.client } : null}
        lens={lens}
        moment={readMoment}
        onEvent={(event) => setSetup((now) => withEvent(now, event))}
        clock={(second) => clockText(night.bedtime, second)}
      />
      <BesideSheet
        open={sheet === 'beside'}
        onClose={() => setSheet(null)}
        setup={own}
        own={shown}
        others={others}
        picked={besidePicked}
        onPick={setBesidePicked}
        onGo={change}
      />
      <FilesSheet open={sheet === 'files'} onClose={() => setSheet(null)} setup={own} onStream={() => openSheet('stream')} />
      <StreamSheet
        open={sheet === 'stream'}
        onClose={() => setSheet(null)}
        setup={own}
        moment={readMoment}
        clock={(second) => clockText(own.night.bedtime, second)}
        onFollow={(second) => {
          // The night on show plays from where the stream begins, at its real pace: the two go on in step.
          steer.current?.seek(second);
          steer.current?.speed(1);
          steer.current?.play();
        }}
        // A cue the stream played is added to the night on show while that is still the night being streamed.
        onCue={(streamed, event) => setSetup((now) => (JSON.stringify(now) === JSON.stringify(streamed) ? withEvent(now, event) : now))}
      />
      <LearnSheet open={sheet === 'learn'} onClose={() => setSheet(null)} onTake={take} taking={lesson?.id ?? null} />
      <ScoreSheet
        open={sheet === 'score'}
        onClose={() => setSheet(null)}
        going={
          going && {
            scored: Object.keys(going.stretch.said).length,
            pages: going.stretch.to - going.stretch.from,
            on: scoring
          }
        }
        onStart={startScoring}
        onGoOn={goOnScoring}
        onStop={stopScoring}
        mystery={mystery && { who: whoOf(mystery.met.sleeper), says: HISTORIES[mystery.met.condition].says, named: mystery.named !== null }}
        ready={made !== null}
        onMeet={meet}
        left={unnamed ? whoOf(unnamed.sleeper) : null}
      />
      <SettingsSheet
        open={sheet === 'settings'}
        onClose={() => setSheet(null)}
        fingerprint={state.status === 'ready' ? state.client.fingerprint : undefined}
        onGuide={guide}
        onLevel={changeLevel}
        onCopilot={
          copilotHere
            ? () => {
                setSheet(null);
                openCopilot(true);
              }
            : undefined
        }
      />
      <Palette open={palette} onClose={() => setPalette(false)} />
      {copilotOpen && copilotHere && (
        <Suspense fallback={<CopilotWaiting />}>
          <CopilotPanel key={copilotOpening.count} live={readLive} onClose={closeCopilot} setupFirst={copilotOpening.setup} />
        </Suspense>
      )}
    </>
  );
}

/** The Copilot's panel while it is fetched: in its place, saying what is coming. */
function CopilotWaiting() {
  return (
    <aside aria-label="Copilot" aria-busy="true" className={`${PANEL_PLACE} px-5 pt-4`}>
      <h2 className="text-title font-medium">Copilot</h2>
      <p className="text-small text-fg-2">Loading the Copilot.</p>
    </aside>
  );
}

/**
 * What is seen inside the head is a model, and says so: for as long as it is looked at, or until
 * the visitor closes it. Closed, it is one press away.
 */
function InsideNote({ className }: { className?: string }) {
  return (
    <StandingNote note="inside" data-inside-note="" className={className}>
      A model of fifteen patches of cortex, each tinted by what it is making: a slow wave dark and then pale, a spindle green, the alpha
      rhythm amber, a sharp wave sand, and at the back, clay, the mark a dream leaves. It is not a picture of single cells.
    </StandingNote>
  );
}

/** A stretch of the night being scored by hand, as the deck is told of it. */
interface Scoring {
  stretch: Stretch;
  /** The page to go to as scoring begins: a new one each time it does. */
  start: { epoch: number };
  /** The page the last stage was said of, or the last event marked on, where there is one to take back. */
  last: number | null;
  onSay(epoch: number, stage: Stage): void;
  /** Marks an event, or takes a mark off. */
  onMark(mark: Mark): void;
  onUnmark(mark: Mark): void;
  onUndo(): void;
  /** Told of each grade, to keep it. */
  onGraded(graded: Grade): void;
  onStop(): void;
  /** A mystery sleeper's night: what they have is asked before anything is graded, and told once named. */
  mystery?: MysteryGrading | undefined;
}

interface NightDeckProps {
  night: OpenNight;
  client: EngineClient;
  lens: Lens;
  /** The laboratory's view of the same night, when the band is being compared with it. */
  reference: Lens | null;
  /** False while a newer night is being made and this one is still on show. */
  settled: boolean;
  /** The share of the window's height the traces take. */
  height: number;
  onResize(height: number): void;
  /** Does something to the night: a sound in the room, a breath that stops, the mask. The night from that moment on is made again. */
  onEvent(event: UserEvent): void;
  /** The last thing that was done to the night, in the order the visitor did things: the night keeps them by the clock. */
  last: UserEvent | undefined;
  /** Told how far up the head the band has ridden by the moment on show, in millimetres, whenever that changes. */
  onRide(millimetres: number): void;
  /** Puts the night beside the one before the last thing was done to it. Left out where that is not offered. */
  onBeside?: (() => void) | undefined;
  /** Starts the clock running as the deck appears, at this many seconds of the night for each second. */
  autoplay?: number | undefined;
  /** The moment the deck opens on, and where it is told of every moment it moves to. */
  startAt: number;
  onTime(time: number): void;
  /** The lesson that is being taken over the night: the deck stops at its moments, each with a caption. */
  lesson: Lesson | null;
  /** Leaves the lesson. `taken` says that it was taken to its end. */
  onLessonEnd(taken: boolean): void;
  /** Tells what the step on show sets the page to, and that there is no step on show. */
  onStep(setting: StepSetting | null): void;
  /** Takes the lesson to a night that has all it shows. Left out where the night on show is that night. */
  onOwnNight?: (() => void) | undefined;
  /** Leaves a lesson that ends by scoring pages of the night, and begins scoring them. */
  onScoreLesson(stretch: { from: number; to: number }): void;
  /** Asks for the camera to stand at one of its places in the bedroom: the guide puts it where each moment is best seen. */
  onLook(view: View): void;
  /** True while the head is looked into: the cortex is told what it is making at each moment. */
  inside: boolean;
  /** While the night is scored by hand: the stretch and what has been said of it, and what the bar does. */
  score: Scoring | null;
  /** Filled in with how the Copilot moves the night: to a moment, and at a speed. */
  steer?: { current: Steer | null } | undefined;
  /** In the fitting room: who sits there, what they were last asked, and how to ask and to say good night. */
  fitting: {
    name: string;
    last: { kind: UserEventKind; at: number } | null;
    onAsk(kind: UserEventKind, at: number): void;
    onGoodNight(): void;
    /** True when the fitting room was come to from a night, which is gone back to. */
    back: boolean;
  } | null;
}

function NightDeck({
  night,
  client,
  lens,
  reference,
  settled,
  height,
  onResize,
  onEvent,
  last,
  onRide,
  onBeside,
  autoplay,
  startAt,
  onTime,
  lesson,
  onLessonEnd,
  onStep,
  onOwnNight,
  onScoreLesson,
  onLook,
  inside,
  score,
  fitting,
  steer
}: NightDeckProps) {
  const { view } = night;
  const clock = useRef(createClock(view.duration, Math.min(startAt, view.duration)));
  const [time, setTime] = useState(clock.current.time);
  useEffect(() => onTime(time));
  // The body is the signal: the sleeper on the stage does what the engine says the body is doing at the moment the traces show.
  // While the night on show is still the one from before (the fitting room's as a night begins, a
  // night's as the fitting room is entered), it is not this deck's to show: the sleeper waits, at rest.
  const own = Boolean(view.config.night.awake) === Boolean(fitting);
  const body = useMemo(() => (own ? bodyAt(night.score, time) : null), [own, night.score, time]);
  useEffect(() => showBody(body), [body]);
  useEffect(() => () => showBody(null), []);
  // And, while the head is looked into, what each patch of the cortex is making at that moment: from the same score as the traces.
  const making = useRef(emptyBrain());
  useEffect(() => showBrain(own && inside ? view.brain(time, making.current) : null), [own, inside, view, time]);
  useEffect(() => () => showBrain(null), []);
  // And where the band has ridden to by then: a worn band shifts a little each time the sleeper turns over.
  const ridden = own && !fitting ? view.wornAt(lens, time).heightMm - lens.fit.heightMm : 0;
  useEffect(() => onRide(ridden), [ridden, onRide]);
  useEffect(() => () => onRide(0), [onRide]);
  // And what time it is then: the bedroom is lit by the clock.
  const lightsOut = view.config.night.bedtime;
  useEffect(() => showClock(own ? { hour: clockSeconds(lightsOut, time) / 3600, since: time } : null), [own, lightsOut, time]);
  useEffect(() => () => showClock(null), []);
  // The deck covers the lower part of the window: the stage is told what is left above it, to keep the sleeper there.
  const deck = useRef<HTMLDivElement>(null);
  useCovered(deck);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // How the page is looked at: its length, how tall the traces are, and whether what happened is marked.
  const [pageSeconds, setPageSeconds] = useState<(typeof PAGES)[number]>(30);
  const [gain, setGain] = useState<number>(1);
  const [marked, setMarked] = useState(true);
  const [positiveUp, setPositiveUp] = useState(false);

  // In the fitting room time runs as it does on the wall, from the moment the band is on; and a
  // first night starts running by itself.
  useEffect(() => {
    if (autoplay === undefined) return;
    clock.current.setSpeed(autoplay);
    clock.current.play();
    setSpeed(autoplay);
    setPlaying(true);
  }, [autoplay]);

  // While the night plays, the clock is told how much real time has passed, once a frame. At rest
  // nothing runs.
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      clock.current.advance(now - last);
      last = now;
      setTime(clock.current.time);
      if (clock.current.playing) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // A lesson: its steps as they are found in this night, the one on show, and the playhead as the ribbon shows it
  // while the night is carried from one moment to the next.
  const steps = useMemo(() => (lesson ? lesson.steps(view, lens) : []), [lesson, view, lens]);
  const found = useRef(steps);
  useEffect(() => {
    found.current = steps;
  }, [steps]);
  const [step, setStep] = useState(0);
  // Whether the last step has been left: what to try, the words to know and the questions are then on show.
  const [ending, setEnding] = useState(false);
  const [carry, setCarry] = useState<{ from: number; to: number } | null>(null);
  const [carried, setCarried] = useState<number | null>(null);
  const goTo = useCallback((index: number): void => {
    const target = found.current[index];
    if (!target) return;
    const from = clock.current.time;
    clock.current.pause();
    clock.current.setSpeed(1);
    clock.current.seek(target.time);
    setSpeed(1);
    setPlaying(false);
    setTime(clock.current.time);
    setStep(index);
    setEnding(false);
    setCarry({ from, to: clock.current.time });
  }, []);
  // A lesson begins at its first step, in the night it is taken over. (Its steps are found again when the band
  // is changed for one of them, and it stays where it is.)
  const taking = lesson?.id ?? null;
  useEffect(() => {
    if (taking === null) return;
    found.current = lesson!.steps(view, lens);
    goTo(0);
    // The lesson and the night are what it begins for: not the band, which a step may change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taking, view, goTo]);
  // The playhead sweeps along the ribbon to the moment, and the night plays on from there.
  useEffect(() => {
    if (!carry) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const began = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const share = still ? 1 : Math.min(1, (now - began) / CARRY_MS);
      setCarried(carry.from + (carry.to - carry.from) * share * share * (3 - 2 * share));
      if (share < 1) {
        frame = requestAnimationFrame(tick);
        return;
      }
      setCarried(null);
      setCarry(null);
      clock.current.play();
      setPlaying(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [carry]);
  /** Stops the playhead's sweep where the night already is: whoever takes the night in hand has it at once. */
  const settle = (): void => {
    setCarry(null);
    setCarried(null);
  };
  const leaveGuide = (taken = false): void => {
    settle();
    setEnding(false);
    onLessonEnd(taken);
  };
  /** The lesson's own way out: the night plays on from where it stands. */
  const skipGuide = (taken: boolean): void => {
    leaveGuide(taken);
    clock.current.play();
    setPlaying(true);
  };
  // The lesson waits at each moment until it is told to go on: nothing leaves the page by itself.
  const shown = lesson ? steps[step] : undefined;
  // What the step sets the page to is told to whoever keeps the band and the laboratory's rows; none, once it is left.
  const setting = JSON.stringify(shown?.with ?? null);
  useEffect(() => {
    onStep(JSON.parse(setting) as StepSetting | null);
  }, [setting, onStep]);
  useEffect(() => () => onStep(null), [onStep]);
  // The pages a lesson ends by asking to be scored, in the night it is taken over.
  const toScore = useMemo(() => lesson?.score?.(view) ?? null, [lesson, view]);
  // The lesson's questions are answered from the night as it is when the last step is left.
  const questions = useMemo(() => (lesson && ending ? lesson.check(view, lens) : []), [lesson, ending, view, lens]);
  // At each moment the camera stands where what the caption speaks of can be seen, and the guide
  // gives it back as it leaves.
  const looking = shown?.view;
  useEffect(() => {
    if (!looking) return;
    onLook(looking);
    return () => onLook('bed');
  }, [looking, onLook]);

  const timeline = useMemo(() => view.timeline(), [view]);
  // Played fast, a page of thirty seconds would flick past: the page then holds minutes, drawn
  // close, and goes back to its own length as soon as the night is paused.
  // A step of a lesson may ask for a page of its own length: ten seconds, to see the shape of a wave.
  const pageLength = score ? EPOCH : (shown?.with?.pageSeconds ?? pageSeconds);
  const shownSeconds = !playing || speed < 30 ? pageLength : speed < 120 ? 120 : speed < 600 ? 600 : 1800;
  const from = pageStart(Math.min(time, view.duration - 1e-3), shownSeconds);
  const device = deviceById(lens.device);
  // Each channel with the contact of the worse of its two electrodes, as the page begins.
  const channels = useMemo<TraceChannel[]>(() => {
    const order: ContactState[] = ['good', 'fair', 'poor', 'off'];
    const touching = new Map(view.contact(lens, from).map((one) => [one.place, one.state]));
    return device.channels.map(({ label, kind, unit, rate, plus, minus }) => {
      const channel: TraceChannel = { label, kind, unit, rate };
      if (kind === 'head' && plus && minus) {
        const [a, b] = [touching.get(plus) ?? 'good', touching.get(minus) ?? 'good'];
        channel.contact = order.indexOf(a) > order.indexOf(b) ? a : b;
      }
      return channel;
    });
  }, [device, view, lens, from]);
  // The band on the sleeper's head is marked the same way: each electrode by how it touches the head as the page begins.
  useEffect(() => {
    if (own) tellContact(Object.fromEntries(view.contact(lens, from).map((one) => [one.place, one.state])));
  }, [own, view, lens, from]);
  useEffect(() => () => tellContact(null), []);
  const beside = useMemo(
    () =>
      reference && {
        lens: reference,
        channels: deviceById(reference.device)
          .channels.filter((channel) => REFERENCE_CHANNELS.includes(channel.label))
          .map(({ label, kind, unit, rate }): TraceChannel => ({ label, kind, unit, rate, reference: true }))
      },
    [reference]
  );
  // The channels by name, each with how its electrodes touch the head where that is known: what the canvas draws beside each row.
  const drawn = channels.map((channel) => (channel.contact ? `${channel.label} (contact ${channel.contact})` : channel.label)).join(', ');
  const bedtime = view.config.night.bedtime;
  // The seconds of the night at which a clock hour falls, for the ribbon.
  const hours = useMemo(() => {
    const past = Number(bedtime.split(':')[1] ?? 0);
    const marks: number[] = [];
    for (let second = ((60 - past) % 60) * 60; second < view.duration; second += 3600) if (second > 0) marks.push(second);
    return marks;
  }, [bedtime, view.duration]);
  // The time of day at a second of the night, for the ruler under the traces.
  const clockAt = useCallback((second: number): string => clockText(bedtime, second), [bedtime]);
  const epoch = Math.min(timeline.stages.length - 1, Math.floor(time / EPOCH));
  const stage = timeline.stages[epoch] ?? 'W';
  const nextRem = nextStart(timeline.stages, 'R', time);

  // What happened on the page, by the engine's own account, and what the last sound did.
  const marks = useMemo<TraceMark[]>(
    () =>
      view
        .events({ from, to: from + shownSeconds }, [...MARKED])
        .map(({ id, kind, start, duration }) => ({ id, kind: kind as TraceMark['kind'], start, duration })),
    [view, from, shownSeconds]
  );
  // The page in words, for anyone who cannot see it: its stage, and a count of what happened on it.
  // A stage is named there as it is everywhere at this level: in words with its letter after, or by its letter.
  const stagesInWords = useFirst('stages') === 'words';
  const told = useMemo(
    () =>
      pageSummary(
        timeline.stages.slice(Math.floor(from / EPOCH), Math.ceil((from + shownSeconds) / EPOCH)),
        view.events({ from, to: from + shownSeconds }),
        stagesInWords ? stageInWords : (stage) => stage
      ),
    [view, timeline, from, shownSeconds, stagesInWords]
  );
  const sounds = useMemo(() => view.events({ from: 0, to: view.duration }, ['cue']), [view]);
  // What the visitor has done to this night, each marked on the ribbon at its moment; and what came of the last of them,
  // as the night itself tells it.
  const done = view.config.events;
  const ticks = useMemo(() => done.map(({ at }) => ({ time: at })), [done]);
  // Nothing is said of the last of them until the night on show is the night that holds it.
  const held = !fitting && last !== undefined && done.some((one) => JSON.stringify(one) === JSON.stringify(last));
  const lastDone = useMemo(() => (held && last ? doneWords(last, view, clockAt) : ''), [held, last, view, clockAt]);
  // What can be made to happen at the playhead: the mask goes on where it is off, and comes off where it is on.
  const happenings = useMemo(() => happeningsAt(done, time), [done, time]);
  const happen = (id: (typeof happenings)[number]['id']): void => {
    const happening = happenings.find((one) => one.id === id);
    if (happening) onEvent(eventOf(happening, time));
  };
  // What the room sounds like, for whoever asks to hear it: made from the same body the stage shows, and from the sounds
  // that were made in the room. Nothing of it exists until the loudspeaker is pressed.
  const room = useRef<RoomSound | null>(null);
  const [listening, setListening] = useState(false);
  const listen = (): void => {
    room.current ??= createRoomSound();
    if (listening) room.current.turnOff();
    else room.current.turnOn();
    setListening(!listening);
  };
  useEffect(() => {
    room.current?.follow({
      time,
      playing,
      speed,
      body,
      cues: (from, to) =>
        sounds
          .filter((sound) => sound.values.at! > from && sound.values.at! <= to)
          .map((sound) => ({ at: sound.values.at!, loudnessDb: sound.values.loudness! }))
    });
  }, [time, playing, speed, body, sounds]);
  useEffect(() => () => room.current?.dispose(), []);

  // While the night is scored by hand it stands still, a page of thirty seconds at a time, inside the stretch. It goes
  // to the page asked for as scoring begins. What it was graded on, and how much of a hint has been given, are its own.
  const stretch = score?.stretch;
  const start = score?.start;
  const [graded, setGraded] = useState<Grade | null>(null);
  const [marksGraded, setMarksGraded] = useState<MarksGraded | null>(null);
  const [grading, setGrading] = useState(false);
  const [hint, setHint] = useState({ epoch: -1, steps: 0 });
  // Where an event is being marked: the stretch dragged over, or the one first offered. Null while none is.
  const [marking, setMarking] = useState<{ start: number; end: number } | null>(null);
  useEffect(() => {
    if (!start) return;
    setCarry(null);
    setCarried(null);
    clock.current.pause();
    clock.current.setSpeed(1);
    clock.current.seek(start.epoch * EPOCH);
    setSpeed(1);
    setPlaying(false);
    setTime(clock.current.time);
    setGraded(null);
    setMarksGraded(null);
    setGrading(false);
    setHint({ epoch: -1, steps: 0 });
    setMarking(null);
  }, [start]);
  const pages = stretch ? stretch.to - stretch.from : 0;
  const at = stretch ? Math.min(pages - 1, Math.max(0, epoch - stretch.from)) : 0;
  const said = useMemo(
    () => (stretch ? Array.from({ length: stretch.to - stretch.from }, (_, page) => stretch.said[stretch.from + page] ?? '') : []),
    [stretch]
  );
  const scoredPages = said.filter(Boolean).length;
  // The events marked on the page on show: any part of them on it.
  const pageMarks = useMemo(
    () => (score?.stretch.marks ?? []).filter((mark) => mark.start < from + EPOCH && mark.end > from),
    [score?.stretch.marks, from]
  );
  /** Opens the form that marks an event on the page on show: over its middle ten seconds, until it is told otherwise. */
  const markHere = score ? (): void => setMarking({ start: from + 10, end: from + 20 }) : undefined;
  /** Goes to a page of the stretch, counted from its first. */
  const toPage = (page: number): void => {
    if (!stretch) return;
    settle();
    clock.current.pause();
    clock.current.seek((stretch.from + Math.min(pages - 1, Math.max(0, page))) * EPOCH);
    setPlaying(false);
    setTime(clock.current.time);
  };
  // A stage said of the page goes on to the next.
  const sayStage = (stage: Stage): void => {
    score?.onSay(epoch, stage);
    if (at < pages - 1) toPage(at + 1);
  };
  const undo =
    score && score.last !== null
      ? (): void => {
          const back = score.last!;
          score.onUndo();
          toPage(back - score.stretch.from);
        }
      : undefined;
  const hinted = hint.epoch === epoch ? hint.steps : 0;
  const hintMore = score && hinted < 3 ? (): void => setHint({ epoch, steps: hinted + 1 }) : undefined;
  const gradeNow =
    score && (scoredPages > 0 || score.mystery)
      ? (): void => {
          const result = grade(
            timeline.stages,
            timeline.rules,
            new Map(Object.entries(score.stretch.said).map(([page, stage]) => [Number(page), stage]))
          );
          setGraded(result);
          // The events marked are graded against those the engine counts on the pages scored.
          const range = { from: score.stretch.from * EPOCH, to: score.stretch.to * EPOCH };
          const onScored = countedOf(view.events(range, [...MARKABLE])).filter(
            (event) => score.stretch.said[Math.floor(event.start / EPOCH)] !== undefined
          );
          const marks = score.stretch.marks ?? [];
          setMarksGraded(marks.length > 0 ? gradeMarks(onScored, marks) : null);
          setGrading(true);
          score.onGraded(result);
        }
      : undefined;
  // Until the stretch is graded nothing on the page says what the engine scored: not the stage, the rule or the marks.
  // A mystery's night stays so until what they have is named.
  const blind = score !== null && (graded === null || score.mystery?.told === null);
  const scoreLine = useMemo(() => {
    if (!stretch) return '';
    const truth = timeline.stages[epoch] ?? 'W';
    const rule = ruleWords(timeline.rules[epoch] ?? '');
    const mine = said[at];
    if (graded && !blind)
      return !mine
        ? `Not scored. The engine scored it ${truth}: ${rule}.`
        : mine === truth
          ? `You said ${mine}, as the engine did: ${rule}.`
          : `You said ${mine}. The engine scored it ${truth}: ${rule}.`;
    if (hinted > 0)
      return hintFor(timeline.rules[epoch] ?? '')
        .slice(0, hinted)
        .join(' ');
    return 'Which stage is this page? Say it on the bar below.';
  }, [stretch, timeline, epoch, said, at, graded, blind, hinted]);

  // Taking the night in hand ends the guide: it would only pull the playhead back.
  const seek = (to: number): void => {
    if (shown) leaveGuide();
    clock.current.seek(to);
    setTime(clock.current.time);
  };

  // What is known, at this moment of the night, of a thing that is asked about: the event itself, in the engine's
  // own numbers; how a channel's two electrodes touch the head.
  const moment = useRef({ time, seek });
  useEffect(() => {
    moment.current = { time, seek };
  });
  const askedAt = useCallback(
    (asked: Asked): AskedAt => {
      if (asked.about === 'event' && asked.id !== undefined) {
        const event = view.events({ from: 0, to: view.duration }, [asked.kind]).find((one) => one.id === asked.id);
        return event ? { event } : {};
      }
      if (asked.about === 'channel' && asked.device === lens.device) {
        const channel = device.channels.find((one) => one.label === asked.label);
        const places = [channel?.plus, channel?.minus];
        return { contacts: view.contact(lens, moment.current.time).filter((one) => places.includes(one.place as Place)) };
      }
      return {};
    },
    [view, lens, device]
  );
  // Another of the same kind: the next one in the night, or the first again after the last. The night goes to it.
  const anotherOf = useCallback(
    (asked: Asked): Asked | null => {
      if (asked.about !== 'event' || asked.id === undefined) return null;
      const all = view.events({ from: 0, to: view.duration }, [asked.kind]);
      const next = all[(all.findIndex((one) => one.id === asked.id) + 1) % all.length];
      if (!next || next.id === asked.id) return null;
      moment.current.seek(next.start);
      return { about: 'event', kind: asked.kind, id: next.id };
    },
    [view]
  );

  const play = (): void => {
    settle();
    clock.current.play();
    setTime(clock.current.time);
    setPlaying(true);
  };
  const pause = (): void => {
    settle();
    clock.current.pause();
    setPlaying(false);
  };
  const faster = (next: number): void => {
    if (shown) leaveGuide();
    clock.current.setSpeed(next);
    setSpeed(next);
  };
  const gainAt = GAINS.indexOf(gain as (typeof GAINS)[number]);
  // The line over the traces: what is happening in plain words, or the scoring rule. The level says which is shown first, and a press shows the other.
  const [otherWords, setOtherWords] = useState(false);
  // The tools in the row over the traces: those the level shows first, and all of them once "More" is pressed.
  const tools: readonly string[] = useFirst('tools');
  const [allTools, setAllTools] = useState(false);
  const tool = (name: string): boolean => allTools || tools.includes(name);
  const inPlainWords = (useFirst('line') === 'plain') !== otherWords;
  // What can be done to the night and to its traces, for the palette and the keyboard as for the buttons.
  // While the night is scored it is not played, nothing is done to it, and nothing says what the engine scored.
  const still = fitting !== null || score !== null;
  // How the Copilot moves the night: as a hand would, except where a hand would not.
  useEffect(() => {
    if (!steer) return;
    steer.current = {
      speedNow: speed,
      playing,
      seek: (to) => {
        if (fitting) return 'The night has not begun: the band is being tried on.';
        if (score) return 'While a stretch is scored by hand, its pages are turned by hand.';
        seek(Math.max(0, Math.min(view.duration - 1, to)));
      },
      speed: (next) => {
        if (still) return 'The night does not play while the band is tried on, or while a stretch is scored by hand.';
        faster(next);
      },
      play: () => {
        if (still) return 'The night does not play while the band is tried on, or while a stretch is scored by hand.';
        play();
      }
    };
    return () => {
      steer.current = null;
    };
  });
  useActions({
    play: still ? undefined : playing ? pause : play,
    speed: still ? undefined : () => faster(SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!),
    'next-rem': still || nextRem === null ? undefined : () => seek(nextRem),
    sound: still ? undefined : () => happen('sound'),
    wake: still ? undefined : () => happen('wake'),
    'stop-breath': still ? undefined : () => happen('stop-breath'),
    kick: still ? undefined : () => happen('kick'),
    grind: still ? undefined : () => happen('grind'),
    talk: still ? undefined : () => happen('talk'),
    roll: still ? undefined : () => happen('roll'),
    mask: still ? undefined : () => happen('mask'),
    listen: still ? undefined : listen,
    back: fitting ? undefined : score ? () => toPage(at - 1) : () => seek(Math.max(0, from - pageLength)),
    forward: fitting ? undefined : score ? () => toPage(at + 1) : () => seek(Math.min(view.duration - 1, from + pageLength)),
    page: score ? undefined : () => setPageSeconds(pageSeconds === 30 ? 10 : 30),
    why: score ? undefined : () => setOtherWords(!otherWords),
    // Where the level shows every tool, there are no more to show.
    tools: tools.length < ALL_TOOLS ? () => setAllTools(!allTools) : undefined,
    larger: gainAt < GAINS.length - 1 ? () => setGain(GAINS[gainAt + 1]!) : undefined,
    smaller: gainAt > 0 ? () => setGain(GAINS[gainAt - 1]!) : undefined,
    marks: blind ? undefined : () => setMarked(!marked),
    polarity: () => setPositiveUp(!positiveUp),
    'say-w': score ? () => sayStage('W') : undefined,
    'say-n1': score ? () => sayStage('N1') : undefined,
    'say-n2': score ? () => sayStage('N2') : undefined,
    'say-n3': score ? () => sayStage('N3') : undefined,
    'say-r': score ? () => sayStage('R') : undefined,
    hint: hintMore,
    'mark-event': markHere,
    undo,
    grade: gradeNow,
    'stop-scoring': score?.onStop,
    // In the fitting room, what the awake sleeper is asked to do, at the moment the room is at.
    'ask-eyes-closed': fitting ? () => fitting.onAsk('eyes-closed', time) : undefined,
    'ask-eyes-open': fitting ? () => fitting.onAsk('eyes-open', time) : undefined,
    'ask-look-left': fitting ? () => fitting.onAsk('look-left', time) : undefined,
    'ask-look-right': fitting ? () => fitting.onAsk('look-right', time) : undefined,
    'ask-blink': fitting ? () => fitting.onAsk('blink', time) : undefined,
    'ask-clench': fitting ? () => fitting.onAsk('clench', time) : undefined
  });
  // A recording ends when the device's battery does.
  const batteryEnds = device.batteryHours === undefined ? Infinity : device.batteryHours * 3600;

  // The edge between the scene and the traces can be dragged, or moved with the arrow keys.
  const resizeTo = (share: number): void => onResize(Math.min(DECK.most, Math.max(DECK.least, share)));

  return (
    <>
      {lesson && (
        <Guide
          lesson={lesson}
          steps={steps}
          index={step}
          onGo={goTo}
          onEnd={skipGuide}
          ending={ending}
          onEnding={(next) => {
            // The night stands still while what follows the last step is read.
            if (next) pause();
            setEnding(next);
          }}
          questions={questions}
          onOwnNight={onOwnNight && lacking(lesson, steps).length > 0 ? onOwnNight : undefined}
          scoring={
            toScore
              ? {
                  pages: toScore.to - toScore.from,
                  onScore: () => {
                    settle();
                    setEnding(false);
                    onScoreLesson(toScore);
                  }
                }
              : undefined
          }
        />
      )}
      {/* What the page is, in words, and the page itself: both on the deck's own opaque ground. */}
      <div
        className={`flex flex-col overflow-hidden rounded-[22px] border border-line bg-night transition-opacity duration-200 ${settled ? '' : 'opacity-60'}`}
        style={{ height: `${height * 100}dvh` }}
        aria-busy={!settled}
        data-deck=""
        ref={deck}
      >
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Height of the traces"
          aria-valuemin={Math.round(DECK.least * 100)}
          aria-valuemax={Math.round(DECK.most * 100)}
          aria-valuenow={Math.round(height * 100)}
          tabIndex={0}
          // A handle for a pointer. On a narrow screen the traces keep their share of the page.
          className="group hidden h-3 shrink-0 cursor-row-resize touch-none items-center justify-center sm:flex"
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (event.buttons === 1) resizeTo(1 - event.clientY / window.innerHeight - 0.14);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') resizeTo(height + DECK.step);
            else if (event.key === 'ArrowDown') resizeTo(height - DECK.step);
            else return;
            event.preventDefault();
          }}
        >
          <span className="h-1 w-10 rounded-full bg-track group-hover:bg-line-strong" />
        </div>
        {/* What the last request or the last sound did, for a reader that does not see it land beside the rule. */}
        <p className="sr-only" role="status" data-answer="">
          {fitting?.last ? `${fitting.name} ${CHECKS.find((check) => check.kind === fitting.last!.kind)?.done}.` : score ? '' : lastDone}
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle px-3 pb-1.5">
          {score ? (
            // While the night is scored the line says the page, and what is asked of it: a hint, once one is asked for;
            // once the stretch is graded, what was said of it and what the engine scored.
            <p className="min-w-[240px] flex-1 py-2.5 text-label text-fg-2" data-score-line="" data-epoch={epoch} aria-live="polite">
              <span className="font-medium text-fg tabular-nums">Epoch {epoch + 1}</span> · {scoreLine}
              {time >= batteryEnds && (
                <span data-battery-note="">
                  {' '}
                  · The battery ran out at {clockText(bedtime, batteryEnds)}. Nothing was recorded after that.
                </span>
              )}
            </p>
          ) : (
            <p className="min-w-[240px] flex-1 text-label text-fg-2" data-epoch-rule="" data-said={inPlainWords ? 'plain' : 'rule'}>
              {inPlainWords ? (
                plainReason(timeline.rules[epoch] ?? '', timeline.epochSeconds)
              ) : (
                <>
                  <span className="font-medium text-fg tabular-nums">Epoch {epoch + 1}</span> · {timeline.rules[epoch]}
                </>
              )}{' '}
              {/* The other way of saying it is a press away: the rule for whoever was told in plain words, and the plain words for whoever was given the rule. */}
              <button
                type="button"
                data-action="why"
                onClick={() => setOtherWords(!otherWords)}
                className="inline-flex h-11 items-center rounded-full px-1.5 align-middle font-medium text-fg-soft underline decoration-line-strong underline-offset-4 hover:text-fg sm:h-10"
              >
                {inPlainWords ? 'Why this stage?' : 'In plain words'}
              </button>
              {fitting?.last && (
                <span data-last-asked="">
                  {' '}
                  · Asked at {clockText(bedtime, fitting.last.at)}: {fitting.name}{' '}
                  {CHECKS.find((check) => check.kind === fitting.last!.kind)?.done}.
                </span>
              )}
              {shownSeconds !== pageLength && (
                <span data-page-note=""> · {shownSeconds / 60} minutes to a page while the night plays this fast.</span>
              )}
              {time >= batteryEnds && (
                <span data-battery-note="">
                  {' '}
                  · The battery ran out at {clockText(bedtime, batteryEnds)}. Nothing was recorded after that.
                </span>
              )}
              {last && lastDone && (
                <span data-last-done={last.kind} {...(last.kind === 'sound' ? { 'data-last-sound': '' } : {})}>
                  {' '}
                  · {lastDone} {/* What it changed is a press away: the night with it, beside the night without. */}
                  {onBeside && (
                    <button
                      type="button"
                      data-action="beside"
                      onClick={onBeside}
                      className="inline-flex h-11 items-center rounded-full px-1.5 align-middle font-medium text-fg-soft underline decoration-line-strong underline-offset-4 hover:text-fg sm:h-10"
                    >
                      Side by side
                    </button>
                  )}
                </span>
              )}
            </p>
          )}
          <div className="flex shrink-0 items-center gap-1.5 text-label" data-deck-tools="">
            <div
              hidden={!tool('page') || score !== null}
              role="radiogroup"
              aria-label="Length of a page"
              data-action="page"
              className="flex rounded-full bg-track p-0.5 [&[hidden]]:hidden"
              onKeyDown={radioKeys}
            >
              {PAGES.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  role="radio"
                  aria-checked={pageLength === seconds}
                  tabIndex={pageLength === seconds ? 0 : -1}
                  onClick={() => setPageSeconds(seconds)}
                  className={`h-11 rounded-full px-3 font-medium tabular-nums sm:h-10 ${pageLength === seconds ? 'bg-tab-active text-fg' : 'text-fg-2 hover:text-fg'}`}
                >
                  {seconds} s
                </button>
              ))}
            </div>
            <div role="group" aria-label="Height of the traces" className="flex items-center rounded-full bg-track p-0.5">
              <button
                type="button"
                aria-label="Draw the traces smaller"
                title="Draw the traces smaller"
                data-action="smaller"
                aria-disabled={gainAt <= 0 || undefined}
                onClick={() => gainAt > 0 && setGain(GAINS[gainAt - 1]!)}
                className={HEIGHT_BUTTON}
              >
                <Icon as={Minus} size={16} />
              </button>
              {/* What the scale bar beside the first trace stands for: it halves as the traces are drawn twice as large. */}
              {/* Pressed, the number says what its unit is. */}
              <button
                type="button"
                data-ask="unit:uV"
                data-asks=""
                data-scale=""
                aria-label={`${roundSize(HEAD_HALF_RANGE / gain)} µV: say what a microvolt is`}
                className="h-11 w-12 rounded-full text-center font-medium text-fg-soft tabular-nums hover:text-fg sm:h-10"
              >
                {roundSize(HEAD_HALF_RANGE / gain)} µV
              </button>
              <span className="sr-only" aria-live="polite">
                The scale bar stands for {roundSize(HEAD_HALF_RANGE / gain)} µV
              </span>
              <button
                type="button"
                aria-label="Draw the traces larger"
                title="Draw the traces larger"
                data-action="larger"
                aria-disabled={gainAt >= GAINS.length - 1 || undefined}
                onClick={() => gainAt < GAINS.length - 1 && setGain(GAINS[gainAt + 1]!)}
                className={HEIGHT_BUTTON}
              >
                <Icon as={Plus} size={16} />
              </button>
            </div>
            <button
              type="button"
              hidden={blind}
              aria-pressed={marked}
              data-action="marks"
              aria-label="Mark what happened: spindles, K-complexes, arousals, sounds, the breath and the body"
              title="Mark what happened: spindles, K-complexes, arousals, sounds, the breath and the body"
              onClick={() => setMarked(!marked)}
              className={`grid size-11 shrink-0 place-items-center rounded-full sm:size-10 ${marked ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
            >
              <Icon as={Tag} size={16} />
            </button>
            <button
              type="button"
              hidden={!tool('polarity')}
              aria-pressed={positiveUp}
              data-action="polarity"
              aria-label="Draw positive up. On a sleep record negative is up"
              title="Draw positive up. On a sleep record negative is up"
              onClick={() => setPositiveUp(!positiveUp)}
              className={`grid size-11 shrink-0 place-items-center rounded-full sm:size-10 ${positiveUp ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
            >
              <Icon as={ArrowUpDown} size={16} />
            </button>
            {/* Where the level shows only some of the tools, the rest are behind this, and stay out once it is pressed. */}
            {tools.length < ALL_TOOLS && (
              <button
                type="button"
                aria-expanded={allTools}
                data-action="tools"
                aria-label={allTools ? 'Fewer tools' : 'More tools: the length of a page, and which way is up'}
                title={allTools ? 'Fewer tools' : 'More tools: the length of a page, and which way is up'}
                onClick={() => setAllTools(!allTools)}
                className={`grid size-11 shrink-0 place-items-center rounded-full sm:size-10 ${allTools ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
              >
                <Icon as={Ellipsis} size={16} />
              </button>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <TraceDeck
            client={client}
            lens={lens}
            channels={channels}
            reference={beside}
            from={from}
            seconds={shownSeconds}
            time={time}
            clock={clockAt}
            positiveUp={positiveUp}
            night={night}
            marks={marked && !blind ? marks : []}
            marking={
              score
                ? {
                    marks: pageMarks.map((mark) => ({ name: MARK_NAMES[mark.kind], start: mark.start, end: mark.end })),
                    onDrag: (start, end) => setMarking({ start, end })
                  }
                : undefined
            }
            live={fitting !== null}
            gain={gain}
            summary={`Traces of the ${channels.length} channels of the device (${device.name}): ${drawn}${beside ? `. Under them for comparison, ${beside.channels.length} channels of a sleep laboratory: ${beside.channels.map((channel) => channel.label).join(', ')}` : ''}. From ${clockText(bedtime, from)} for ${shownSeconds} seconds, ${positiveUp ? 'positive' : 'negative'} up, the scale bar ${roundSize(HEAD_HALF_RANGE / gain)} microvolts. ${blind ? `Epoch ${epoch + 1}, to be scored.` : `${stagesInWords ? 'On this page' : `Epoch ${epoch + 1}`}: ${told}`}`}
          />
        </div>
      </div>
      <AskLayer at={askedAt} another={still ? undefined : anotherOf} />
      {score && (
        <GradedSheet
          open={grading}
          onClose={() => setGrading(false)}
          graded={graded}
          marks={marksGraded}
          mystery={score.mystery}
          clockOf={(page) => clockAt(page * EPOCH)}
          onGoTo={(page) => {
            setGrading(false);
            toPage(page - score.stretch.from);
          }}
        />
      )}
      {score && (
        <MarkForm
          open={marking !== null}
          onClose={() => setMarking(null)}
          page={from}
          span={marking ?? { start: from + 10, end: from + 20 }}
          marks={pageMarks}
          onMark={(mark) => {
            score.onMark(mark);
            setMarking(null);
          }}
          onUnmark={score.onUnmark}
        />
      )}
      {fitting ? (
        <Checks name={fitting.name} onAsk={(kind) => fitting.onAsk(kind, time)} onGoodNight={fitting.onGoodNight} back={fitting.back} />
      ) : score ? (
        <ScoreBar
          said={said}
          at={at}
          clock={clockAt(from)}
          onSay={sayStage}
          onGo={toPage}
          onHint={hintMore}
          hinted={hinted}
          onMark={markHere!}
          marked={pageMarks.length}
          onUndo={undo}
          onGrade={gradeNow}
          onStop={score.onStop}
        />
      ) : (
        <Transport
          stages={timeline.stages}
          ticks={ticks}
          hours={hours}
          duration={view.duration}
          time={carried ?? time}
          playing={playing}
          speed={speed}
          clock={clockText(bedtime, carried ?? time)}
          stage={stage}
          onPlay={play}
          onPause={pause}
          onSpeed={faster}
          onSeek={seek}
          onNextRem={nextRem === null ? undefined : () => seek(nextRem)}
          onSound={() => happen('sound')}
          happenings={happenings}
          onHappen={(happening) => onEvent(eventOf(happening, time))}
          listening={listening}
          onListen={listen}
        />
      )}
    </>
  );
}
