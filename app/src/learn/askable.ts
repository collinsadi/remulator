// Everything on the page that can be asked about, and what is said of each: a kind of event, a
// stage, a channel, an electrode's contact, a device, a unit, a control; and on a rat's bench, its
// stages, its implant's channels, what is marked over its traces and its controls, in its own words.
//
// An answer has two parts. What the thing is: fixed words, for someone who has never read a
// sleep recording, with the laboratory's term beside the plain one. And what is true of this one,
// here: numbers from the engine's own account of the night, never from the words.
//
// A thing on the page says what it is with a short text, `data-ask`, which `askedOf` reads.

import {
  DEVICES,
  PEOPLE,
  stageNames,
  type Channel,
  type ContactState,
  type Device,
  type ElectrodeContact,
  type EventKind,
  type SleepEvent,
  type Stage
} from '@remulator/engine';
import { ACTIONS, type ActionId } from '../actions/actions';
import { ELECTRODES } from '../explain/electrodes';
import { EVENT_NOTES, STAGE_NOTES, type MadeKind } from '../explain/notes';
import { PLAIN_STAGES } from '../explain/plain';
import {
  RAT_CHANNEL_NOTES,
  RAT_CONTROLS,
  RAT_MARK_KINDS,
  RAT_MARK_NOTES,
  RAT_STAGE_NOTES,
  RAT_STAGES,
  RAT_WHY,
  lengthOf,
  type RatControl,
  type RatMarkKind,
  type RatStage
} from './rat';
import { placeInWords, regionOf, type Region } from './sites';

/** The units the page writes a number in. */
export const UNITS = ['uV', 'mV', 'Hz', 's', 'kohm', 'dB', 'percent', 'cmH2O', 'degrees', 'mm', 'a-minute', 'times'] as const;
export type Unit = (typeof UNITS)[number];

/** What is asked about. */
export type Asked =
  | { about: 'event'; kind: EventKind; id?: number }
  | { about: 'stage'; stage: Stage }
  | { about: 'channel'; device: string; label: string }
  | { about: 'contact'; state: ContactState; place?: string }
  | { about: 'device'; id: string }
  | { about: 'unit'; unit: Unit }
  | { about: 'control'; id: ActionId }
  | { about: 'rat-stage'; stage: RatStage }
  | { about: 'rat-channel'; implant: string; label: string }
  // A mark of a rat's day: its kind alone, or one of them, by when it starts and how long it lasts, in seconds.
  | { about: 'rat-mark'; kind: RatMarkKind; start?: number; duration?: number }
  | { about: 'rat-control'; id: RatControl };

export interface Answer {
  /** What it is called, in plain words. */
  title: string;
  /** What a sleep laboratory calls it, where that is another word. */
  term?: string;
  /** What it is, in a sentence or two. It holds no number of this night's. */
  what: string;
  /** What is true of this one, at this moment, in the engine's own numbers. */
  here?: string;
}

/** What an answer may be told about the moment it is asked at. */
export interface AskedAt {
  /** The event asked about, when it is one of the night's own. */
  event?: SleepEvent;
  /** How the electrode asked about touches the head. */
  contact?: ElectrodeContact;
  /** How the electrodes of the channel asked about touch the head. */
  contacts?: readonly ElectrodeContact[];
  /** How a second of a rat's day is written as a time of day, for one of its marks. */
  clock?: (second: number) => string;
}

// ---------------------------------------------------------------- how a thing says what it is

const STAGES: readonly Stage[] = stageNames(PEOPLE.stages);
const CONTACTS: readonly ContactState[] = ['good', 'fair', 'poor', 'off'];

/** The text a thing on the page carries to say what it is: "stage:N2", "event:spindle:41", "channel:forehead-4:AF7". */
export function askText(asked: Asked): string {
  switch (asked.about) {
    case 'event':
      return asked.id === undefined ? `event:${asked.kind}` : `event:${asked.kind}:${asked.id}`;
    case 'stage':
      return `stage:${asked.stage}`;
    case 'channel':
      return `channel:${asked.device}:${asked.label}`;
    case 'contact':
      return asked.place === undefined ? `contact:${asked.state}` : `contact:${asked.state}:${asked.place}`;
    case 'device':
      return `device:${asked.id}`;
    case 'unit':
      return `unit:${asked.unit}`;
    case 'control':
      return `control:${asked.id}`;
    case 'rat-stage':
      return `rat-stage:${asked.stage}`;
    case 'rat-channel':
      return `rat-channel:${asked.implant}:${asked.label}`;
    case 'rat-mark':
      return asked.start === undefined || asked.duration === undefined
        ? `rat-mark:${asked.kind}`
        : `rat-mark:${asked.kind}:${asked.start}:${asked.duration}`;
    case 'rat-control':
      return `rat-control:${asked.id}`;
  }
}

/** What a thing's text asks about. Nothing, if it is not one of the things that can be asked about. */
export function askedOf(text: string): Asked | null {
  const at = text.indexOf(':');
  if (at < 0) return null;
  const [about, rest] = [text.slice(0, at), text.slice(at + 1)];
  switch (about) {
    case 'event': {
      const [kind, id] = rest.split(':');
      if (!kind || !(kind in EVENTS)) return null;
      const number = id === undefined ? undefined : Number(id);
      if (number !== undefined && !Number.isInteger(number)) return null;
      return number === undefined ? { about, kind: kind as EventKind } : { about, kind: kind as EventKind, id: number };
    }
    case 'stage':
      return STAGES.includes(rest as Stage) ? { about, stage: rest as Stage } : null;
    case 'channel': {
      // A channel's label may itself hold a colon; a device's name does not.
      const cut = rest.indexOf(':');
      const [device, label] = [rest.slice(0, cut), rest.slice(cut + 1)];
      return cut > 0 && channelOf(device, label) ? { about, device, label } : null;
    }
    case 'contact': {
      const [state, place] = rest.split(':');
      if (!CONTACTS.includes(state as ContactState)) return null;
      return place === undefined ? { about, state: state as ContactState } : { about, state: state as ContactState, place };
    }
    case 'device':
      return Object.hasOwn(DEVICES, rest) ? { about, id: rest } : null;
    case 'unit':
      return UNITS.includes(rest as Unit) ? { about, unit: rest as Unit } : null;
    case 'control':
      return ACTIONS.some((action) => action.id === rest) ? { about, id: rest as ActionId } : null;
    case 'rat-stage':
      return RAT_STAGES.includes(rest as RatStage) ? { about, stage: rest as RatStage } : null;
    case 'rat-channel': {
      // An implant's id holds no colon; a channel's label might.
      const cut = rest.indexOf(':');
      const [implant, label] = [rest.slice(0, cut), rest.slice(cut + 1)];
      return cut > 0 && RAT_CHANNEL_NOTES[implant]?.[label] !== undefined ? { about, implant, label } : null;
    }
    case 'rat-mark': {
      const [kind, ...numbers] = rest.split(':');
      if (!RAT_MARK_KINDS.includes(kind as RatMarkKind)) return null;
      if (numbers.length === 0) return { about, kind: kind as RatMarkKind };
      const [start, duration] = numbers.map(Number);
      if (numbers.length !== 2 || !(start! >= 0) || !(duration! >= 0)) return null;
      return { about, kind: kind as RatMarkKind, start: start!, duration: duration! };
    }
    case 'rat-control':
      return RAT_CONTROLS.includes(rest as RatControl) ? { about, id: rest as RatControl } : null;
    default:
      return null;
  }
}

function channelOf(device: string, label: string): Channel | undefined {
  return DEVICES[device]?.channels.find((channel) => channel.label === label);
}

// ---------------------------------------------------------------- kinds of event

interface Kind {
  name: string;
  what: string;
}

/** The kinds the engine names and lists no event of: what they are is said all the same. */
const TO_COME: Readonly<Record<Exclude<EventKind, MadeKind>, Kind>> = {
  alpha: {
    name: 'Alpha rhythm',
    what: 'A steady rhythm of 8 to 13 waves a second at the back of the head, when the eyes are closed and the mind is at rest. It fades as sleep comes.'
  }
};

/** Every kind of event the engine names, with what it is. */
export const EVENTS: Readonly<Record<EventKind, Kind>> = { ...EVENT_NOTES, ...TO_COME };

// ---------------------------------------------------------------- channels

/** What each part of the head has to show. */
const SHOWS: Readonly<Record<Region, string>> = {
  front: 'Slow waves and K-complexes are largest at the front of the head, and the eyes are close: a blink or a glance swings this trace.',
  centre: 'Spindles, vertex sharp waves and sawtooth waves are largest over the centre of the head.',
  back: 'The alpha rhythm of closed eyes is largest at the back of the head.',
  side: 'It lies near the muscles of the jaw and the neck: clenching and chewing show here.',
  eye: 'It is placed to catch the eyes. The front of an eye is charged against its back, so a turn of the eyes swings this trace; when the eyes move together, the two eye channels swing opposite ways.'
};
/** A part of the head, as the place a channel is measured against. */
const AGAINST: Readonly<Record<Region, string>> = {
  front: 'the forehead',
  centre: 'the centre of the head',
  back: 'the back of the head',
  side: 'the bone behind the ear',
  eye: 'the eye'
};

/** What a channel that is not on the head measures. */
function offTheHead(channel: Channel): string {
  switch (channel.kind) {
    case 'muscle':
      return channel.muscle === 'chin'
        ? 'The muscle under the chin, between two electrodes. It is tense when awake, slackens in sleep, and is at its slackest in REM sleep, when the body is held still.'
        : `The muscle at the front of the ${channel.muscle === 'left-leg' ? 'left' : 'right'} shin. A leg that twitches in sleep shows here.`;
    case 'heart':
      return 'The heart, between two electrodes on the chest: one sharp spike for each beat. It beats slowest in deep sleep and quickens with every arousal.';
    case 'airflow':
      return 'Air at the nose and mouth, felt by its warmth. The trace rises and falls with each breath, and goes flat when breathing stops.';
    case 'nasal-pressure':
      return 'Air at the nose, felt by its pressure. It shows a shallow breath more plainly than warmth does.';
    case 'effort':
      return `A belt round the ${channel.belt === 'abdomen' ? 'abdomen' : 'chest'} that stretches with each breath. It shows the work of breathing, whether or not any air moves.`;
    case 'oximetry':
      return 'Oxygen in the blood, read by light through a fingertip. It falls some seconds after breathing fails, and climbs back when breathing is restored.';
    case 'snore':
      return 'A microphone, or a sensor of vibration, at the throat.';
    case 'position':
      return 'Which way the body lies: on the back, on a side, on the front, or sitting up.';
    default:
      return 'A channel of the recording.';
  }
}

function channelAnswer(channel: Channel): Answer {
  if (channel.kind !== 'head' || !channel.plus || !channel.minus) return { title: channel.label, what: offTheHead(channel) };
  const [here, there] = [regionOf(channel.plus), regionOf(channel.minus)];
  const between = `One channel is the difference between two places. This one: ${placeInWords(channel.plus)} (${channel.plus}), measured against ${placeInWords(channel.minus)} (${channel.minus}).`;
  // What both places share is cancelled; what only the second has shows too, the other way up.
  const other =
    there === 'side'
      ? 'Little of the brain’s own rhythm reaches the bone behind the ear, which is why it is measured against.'
      : there !== here
        ? `Whatever ${AGAINST[there]} makes shows here as well, the other way up.`
        : 'What the two places share is cancelled: only what differs between them is drawn.';
  return { title: channel.label, what: `${between} ${SHOWS[here]} ${other}` };
}

// ---------------------------------------------------------------- contact

const CONTACT: Readonly<Record<ContactState, Kind>> = {
  good: {
    name: 'Good contact',
    what: 'The electrode touches the skin well. Little of the signal is lost where they meet, and the trace is what the head makes.'
  },
  fair: {
    name: 'Fair contact',
    what: 'More of the signal is lost where the electrode meets the skin. The trace is noisier and picks up some hum from the mains, and can still be read.'
  },
  poor: {
    name: 'Poor contact',
    what: 'The electrode barely touches. Its trace is noisy, hums with the mains and wanders, and what it shows of the brain is not to be trusted.'
  },
  off: {
    name: 'No contact',
    what: 'The electrode has lifted off the skin. Its trace is flat, or pinned at the edge of what the amplifier can take, until it touches again.'
  }
};

/** How an electrode that is on touches the head, after "touches". */
const TOUCHES: Readonly<Record<Exclude<ContactState, 'off'>, string>> = { good: 'well', fair: 'fairly', poor: 'poorly' };

/** A resistance as it is written beside an electrode. */
export const resistance = (kohm: number): string => (kohm >= 1000 ? `${(kohm / 1000).toFixed(1)} MΩ` : `${Math.round(kohm)} kΩ`);

// ---------------------------------------------------------------- units

const UNIT: Readonly<Record<Unit, Kind>> = {
  uV: {
    name: 'Microvolt (µV)',
    what: 'A millionth of a volt. What the brain makes reaches the scalp as some tens of microvolts; a slow wave of deep sleep is 75 or more. A torch battery gives one and a half million.'
  },
  mV: { name: 'Millivolt (mV)', what: 'A thousandth of a volt: a thousand microvolts. A beat of the heart, at the chest, is about one.' },
  Hz: {
    name: 'Hertz (Hz)',
    what: 'Waves a second. The alpha rhythm of closed eyes is 8 to 13; a sleep spindle 11 to 16; the slow waves of deep sleep 2 at most.'
  },
  s: {
    name: 'Seconds',
    what: 'A sleep record is read thirty seconds at a time. Each such stretch is an epoch, and is given one stage.'
  },
  kohm: {
    name: 'Kilohm (kΩ)',
    what: 'A thousand ohms; a megohm (MΩ) is a thousand kilohms. It says how much the join between an electrode and the skin resists the signal: the lower, the better the contact.'
  },
  dB: {
    name: 'Decibel (dB)',
    what: 'How loud a sound is. A whisper is about 30, talk across a table about 60, a door slammed nearby about 80.'
  },
  percent: {
    name: 'Per cent',
    what: 'Of the blood’s carriers of oxygen, how many in a hundred are carrying it. Awake and well, 95 or more.'
  },
  cmH2O: { name: 'Centimetres of water', what: 'A small pressure: what a breath makes at the nose.' },
  degrees: {
    name: 'Degrees',
    what: 'An angle. For the eyes, how far they turn from straight ahead. For a band, how far it is turned or tilted from where it was designed to sit.'
  },
  mm: { name: 'Millimetres', what: 'For a band, how far up the head it sits from where it was designed to.' },
  'a-minute': {
    name: 'A minute',
    what: 'Breaths or heartbeats, counted over a minute. Asleep, about 12 to 18 breaths and 50 to 70 beats.'
  },
  times: {
    name: 'Times',
    what: 'How many times faster than a clock the night is played. At 30 times, a minute of the night passes in two seconds.'
  }
};

// ---------------------------------------------------------------- controls

/** Why each thing the page can do is there. What it does is its title, in the list of actions. */
const WHY: Readonly<Record<ActionId, string>> = {
  sleeper:
    'Six sleepers, each with an age, a head and a way of sleeping. Age changes a night more than anything else here: deep sleep thins with the years.',
  band: 'What the night is recorded with. The night stays the same; a device changes only what is picked up of it.',
  night:
    'When the sleeper goes to bed and gets up, what came before, what they have and what they took, the room, and the number that makes this night.',
  neurons:
    'Five groups of neurons that hold a sleeper awake or asleep, each a strip from none of it to twice as much. It is a teaching model: a strip changes numbers of the same engine, and the night is made again.',
  dreams:
    'What the sleeper lives through in sleep, which no recording shows outright: drawn at the rates of studies that woke sleepers to ask. A dream leaves less slow activity at the back of the head, and a lucid dreamer can signal with the eyes.',
  another:
    'The same sleeper and the same settings on a different night. No two nights are alike: the number that makes the night is all that changes.',
  beside:
    'This night beside another that differs in one thing: before the last thing you did, with or without the mask, with nothing given, or the night after. Each is a whole night made by the same engine.',
  files:
    'This night as files that another program opens: what a device recorded, as EDF+ or BDF+ with the stages and the events noted in it, the hypnogram and the events as tables, and the scenario that makes the same night again. Each is made here, in the browser.',
  stream:
    'The night, sample by sample at the device’s own pace, to the bridge: a small program on this computer that republishes it as Lab Streaming Layer, shaped like the device’s own streams, for code written for the real device. A program can send a sound back through the bridge, and the sleeper hears it.',
  learn:
    'Short lessons, each taken over a night: a lesson goes to the thing, in the night on show or in a night of its own, and says what to look at.',
  score:
    'Scoring is how a sleep record is read: each thirty seconds is given a stage by its waves, the eyes and the chin. Here an hour of the night is scored by hand, then graded against the stages the engine’s own rules gave it. A mystery sleeper’s night hides what the matter is as well, until it is named.',
  'fitting-room':
    'The sleeper sits up, awake, with the band on, and does what a laboratory asks before every study. It is where a band is seen on the head, and where closing the eyes shows at the back of the head.',
  'go-on': 'Whoever is chosen sits down to be seen. Going on puts a band on them.',
  'back-to-sleepers': 'Anyone else can still be chosen: whoever was chosen stays chosen until then.',
  fit: 'The band goes on the head as it is set to be worn, and the sleeper sits awake with it, for the checks.',
  'ask-eyes-closed': 'With the eyes closed, an awake brain shows its alpha rhythm, strongest at the back of the head.',
  'ask-eyes-open': 'Opening the eyes stops the alpha rhythm: what was there with them closed goes.',
  'ask-look-left': 'The eyes move, and the channels by them swing one way: it shows they are picked up, and which way round.',
  'ask-look-right': 'The other way: the channels by the eyes swing back the other way.',
  'ask-blink': 'A blink is a sharp wave at the front of the head: what a blink looks like here, before the night has any.',
  'ask-clench': 'Clenching the jaw is a burst of muscle: how a tensed chin shows, before sleep loosens it.',
  'good-night': 'The sleeper lies down, the lights go out, and the night begins; or the night left for the fitting room goes on.',
  play: 'The night runs like a recording: the sleeper, the traces and the clock move together.',
  speed: 'How fast the night runs: from the speed of a clock up to 600 times it. Played fast, a page of traces holds minutes.',
  'next-rem':
    'Goes to the start of the next stretch of REM sleep. The first comes about ninety minutes after sleep begins, and they lengthen toward morning.',
  sound:
    'A door is shut in the next room, at 65 dB, at this moment of the night. What follows depends on how deep the sleep is: a K-complex, an arousal, an awakening, or nothing. The night from here on is made again with it.',
  wake: 'The sleeper is called until they wake, at this moment of the night. How long they then lie awake is theirs: longer with age, and toward morning.',
  'stop-breath':
    'The throat closes at this moment: the air stops while the chest goes on working, the oxygen falls some twenty seconds later, and an arousal opens the throat. It happens only to a sleeper, and not under the mask.',
  kick: 'A leg jerks, at this moment. It shows on the leg electrodes and under the covers, and now and then it breaks sleep.',
  grind:
    'The jaw grinds for some seconds, with an arousal. The muscle is next to the electrodes at the temples and the ears, and swamps them. Awake, nobody grinds by this rule.',
  talk: 'The sleeper mutters for a few seconds. It shows on the chin, and now and then it comes with an arousal.',
  roll: 'The sleeper turns onto another side, with a brief arousal. On their back a throat closes more easily, and snoring is louder.',
  mask: 'A mask with air under gentle pressure, put on or taken off at this moment. While it is worn the throat is held open: a breath that would have stopped does not.',
  listen:
    'Plays what the sleeper’s room sounds like: the breath, a snore, the silence when a breath has stopped and the gasp after it, a door you shut. It is made here from what the body is doing, and is heard while the night plays at the speed of a clock. Nothing sounds until this is pressed.',
  back: 'Turns back a page of traces.',
  forward: 'Turns to the next page of traces.',
  'say-w':
    'Scores the page on show as wake, W: more than half of it has the waves of 8 to 12 a second at the back of the head, or eyes that blink and look about. The next page follows.',
  'say-n1':
    'Scores the page on show as N1, light sleep: those waves have given way to slower, mixed ones of 4 to 7 a second, and the eyes may roll slowly. The next page follows.',
  'say-n2':
    'Scores the page on show as N2: a K-complex or a spindle, or the sleep that has gone on from one with nothing to break it. The next page follows.',
  'say-n3':
    'Scores the page on show as N3, deep sleep: waves of 2 a second or slower, more than 75 µV from trough to peak at the front, over a fifth of the page. The next page follows.',
  'say-r':
    'Scores the page on show as R, REM sleep: low waves of mixed speeds, the chin at its slackest, and quick darts of the eyes. The next page follows.',
  hint: 'A hint for the page on show, a step at a time: a question to ask of it, then where to look, then what is there to see. It never names the stage.',
  'mark-event':
    'Marks an event on the page on show, as a scorer does: an arousal, an apnea, a hypopnea or a leg movement, from where it begins to where it ends. A drag across the traces does the same. The marks are graded with the stages, against the events the engine counts.',
  undo: 'Takes back the last stage said or event marked, and goes back to its page.',
  grade:
    'Grades the pages scored against the stages the engine’s own rules gave them: the share that agrees, Cohen’s kappa, which says how much of that is more than chance would give, and each page scored otherwise, with the rule that decided it.',
  'stop-scoring':
    'Gives the night back as it was, with its stages and its marks. What was scored is kept in this browser, to go on with later.',
  page: 'A sleep record is scored thirty seconds to a page. Ten seconds to a page spreads the waves out, to see the shape of a spindle or a K-complex.',
  larger: 'How tall a microvolt is drawn. The bar beside the first trace says what its height stands for.',
  smaller: 'How tall a microvolt is drawn. The bar beside the first trace says what its height stands for.',
  marks:
    'Marks over the traces show where the engine made a spindle, a K-complex, an arousal or a sound, where a breath stopped or grew shallow, and where the body moved, ground its teeth or talked. In a real recording nobody says: a scorer finds them by eye.',
  polarity:
    'On a sleep record negative is drawn upward: a convention as old as the pen recorders it began on. This draws positive upward, as most other plots do.',
  why: 'Each thirty seconds is given a stage by a rule. This gives the rule, or what is happening in plain words.',
  tools: 'Shows the tools that are kept back: the length of a page, and which way is up.',
  compare:
    'Puts a sleep laboratory’s channels of the same night under the band’s: the front, the centre and the back of the head, the eyes and the chin. What the band misses is there to see.',
  look: 'Moves the camera to its next place. In bed: the whole bed, the face, over the shoulder. In the fitting room: the head and shoulders, the eyes, the side of the head.',
  sites: 'Looks through the head to the standard places where electrodes go, with this band’s among them.',
  inside:
    'Looks into the head, to a model of the cortex: fifteen patches, each tinted by what it is making at this moment. It is a model, not a picture of single cells.',
  link: 'A link holds the sleeper, the band, the night and the place in it. Whoever opens it sees the same night.',
  copilot:
    'It works the simulator for you and explains it, with a model you choose and a key of your own. It is told the facts of the stretch in view, never asked to make a signal, and changes nothing until you accept.',
  settings: 'How much is shown at first, the look of the controls, the detail of the scene, the keys, and what the page keeps.',
  guide:
    'A walk through this night that stops at a few moments found in it: sleep beginning, a K-complex, a spindle, deep sleep, REM sleep.',
  'level-beginner': 'How much is shown at first. A beginner is told things in plain words, with fewer controls in view. Nothing is locked.',
  'level-expert':
    'How much is shown at first. An expert is given a sleep laboratory’s conventions, and every control at once. The plain words stay a press away.'
};

// ---------------------------------------------------------------- the answer

/** What is said of a thing that is asked about: what it is and, where the moment is known, what is true of this one. */
export function answerTo(asked: Asked, at: AskedAt = {}): Answer {
  switch (asked.about) {
    case 'event': {
      const kind = EVENTS[asked.kind];
      const says = at.event && asked.kind in EVENT_NOTES ? EVENT_NOTES[asked.kind as MadeKind].says(at.event) : undefined;
      return { title: kind.name, what: kind.what, ...(says ? { here: says } : {}) };
    }
    case 'stage': {
      const note = STAGE_NOTES[asked.stage];
      return { title: PLAIN_STAGES[asked.stage], term: asked.stage, what: `${note.what} ${note.shows}` };
    }
    case 'channel': {
      const channel = channelOf(asked.device, asked.label);
      const answer = channel ? channelAnswer(channel) : { title: asked.label, what: 'A channel of the recording.' };
      // The channel's own electrode first, then the one it is measured against.
      const order = [channel?.plus, channel?.minus] as (string | undefined)[];
      const touching = [...(at.contacts ?? [])]
        .sort((a, b) => order.indexOf(a.place) - order.indexOf(b.place))
        .map((one) => `${one.place} ${one.state === 'off' ? 'is off' : `touches ${TOUCHES[one.state]}`} (${resistance(one.kohm)})`);
      return touching.length > 0 ? { ...answer, here: `At this moment ${touching.join(', and ')}.` } : answer;
    }
    case 'contact': {
      const kind = CONTACT[asked.state];
      const here = at.contact ? `${at.contact.place}: ${resistance(at.contact.kohm)} at this moment. The lower, the better.` : undefined;
      return { title: kind.name, what: kind.what, ...(here ? { here } : {}) };
    }
    case 'device': {
      const device = DEVICES[asked.id] as Device;
      return { title: device.name, what: `${device.about} ${ELECTRODES[device.electrode]}` };
    }
    case 'unit':
      return { title: UNIT[asked.unit].name, what: UNIT[asked.unit].what };
    case 'control':
      return { title: ACTIONS.find((action) => action.id === asked.id)!.title, what: WHY[asked.id] };
    case 'rat-stage': {
      const note = RAT_STAGE_NOTES[asked.stage];
      return { title: note.plain, ...(note.term ? { term: note.term } : {}), what: note.what };
    }
    case 'rat-channel':
      return { title: asked.label, what: RAT_CHANNEL_NOTES[asked.implant]?.[asked.label] ?? 'A channel of a rat’s recording.' };
    case 'rat-mark': {
      const note = RAT_MARK_NOTES[asked.kind];
      // One of them is said by when it is, on the day's clock, and how long it lasts.
      const here =
        asked.start !== undefined && asked.duration !== undefined && at.clock
          ? `At ${at.clock(asked.start)}, ${lengthOf(asked.duration)} long.`
          : undefined;
      return { title: note.name, what: note.what, ...(here ? { here } : {}) };
    }
    case 'rat-control':
      return RAT_WHY[asked.id];
  }
}

/** Everything that can be asked about without a night: every kind, stage, channel, contact, device, unit and control. */
export function everything(): Asked[] {
  return [
    ...(Object.keys(EVENTS) as EventKind[]).map((kind): Asked => ({ about: 'event', kind })),
    ...STAGES.map((stage): Asked => ({ about: 'stage', stage })),
    ...Object.values(DEVICES).flatMap((device) =>
      device.channels.map((channel): Asked => ({ about: 'channel', device: device.id, label: channel.label }))
    ),
    ...CONTACTS.map((state): Asked => ({ about: 'contact', state })),
    ...Object.values(DEVICES).map((device): Asked => ({ about: 'device', id: device.id })),
    ...UNITS.map((unit): Asked => ({ about: 'unit', unit })),
    ...ACTIONS.map((action): Asked => ({ about: 'control', id: action.id })),
    ...RAT_STAGES.map((stage): Asked => ({ about: 'rat-stage', stage })),
    ...Object.entries(RAT_CHANNEL_NOTES).flatMap(([implant, channels]) =>
      Object.keys(channels).map((label): Asked => ({ about: 'rat-channel', implant, label }))
    ),
    ...RAT_MARK_KINDS.map((kind): Asked => ({ about: 'rat-mark', kind })),
    ...RAT_CONTROLS.map((id): Asked => ({ about: 'rat-control', id }))
  ];
}
