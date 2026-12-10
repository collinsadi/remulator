// What came of a thing the visitor did to the night, in a sentence. The sentence is read off the
// night itself: what the engine made at that moment, or that it made nothing. A sleeper who lies
// awake does not talk in their sleep, and the page does not say that they did.

import { HEARD, type EventKind, type NightView, type SleepEvent, type UserEvent } from '@remulator/engine';
import { reportShape } from './report';

const HEARD_WORDS: Readonly<Record<number, string>> = {
  [HEARD.nothing]: 'the sleeper did not stir',
  [HEARD.kComplex]: 'the sleeper answered with a K-complex and slept on',
  [HEARD.arousal]: 'it caused an arousal',
  [HEARD.awakening]: 'it woke the sleeper',
  [HEARD.awake]: 'the sleeper was already awake'
};

/** The body does what it is asked a moment after the asking: what was made is looked for from the asking to this long after. */
const WITHIN = 2.5;

const seconds = (duration: number): string => {
  const whole = Math.max(1, Math.round(duration));
  return `${whole} ${whole === 1 ? 'second' : 'seconds'}`;
};

/**
 * What came of an event the visitor made, as the night has it. `clock` gives the time of day at
 * a second of the night. Nothing, for an event the night says nothing of.
 */
export function doneWords(event: UserEvent, view: NightView, clock: (second: number) => string): string {
  const at = clock(event.at);
  /** What the engine made of one of these kinds at the asking, if it made anything. */
  const made = (kinds: EventKind[]): SleepEvent | undefined =>
    view.events({ from: Math.max(0, event.at - 0.5), to: event.at + WITHIN }, kinds).find((one) => one.start >= event.at - 0.01);
  switch (event.kind) {
    case 'sound':
    case 'awakening': {
      // A sound is heard a moment after it is made: the night keeps the moment of the making with what it did.
      const heard = view.events({ from: event.at, to: view.duration }, ['cue']).findLast((one) => one.values.at === event.at);
      if (!heard) return '';
      const outcome = HEARD_WORDS[heard.values.outcome!];
      if (event.kind === 'sound') return `A sound of ${Math.round(heard.values.loudness!)} dB at ${at}: ${outcome}.`;
      // A sleeper who is called is asked what was going on.
      const told = view.reports().find((one) => Math.abs(one.at - heard.start) < 0.01);
      return `Called to wake at ${at}: ${outcome}.${told ? ` ${reportShape(told)}` : ''}`;
    }
    case 'apnea': {
      const stopped = made(['apnea', 'hypopnea']);
      if (!stopped) return `A breath was to stop at ${at}. Nothing came of it: the throat closes on a sleeper, and not under the mask.`;
      return `A breath stopped at ${at}, for ${seconds(stopped.duration)}${stopped.values.aroused ? ', until an arousal opened the throat' : ''}.`;
    }
    case 'leg-kick': {
      const kicked = made(['limb-movement']);
      return `A leg kicked at ${at}${kicked?.values.aroused ? ', with an arousal' : ''}.`;
    }
    case 'teeth-grinding': {
      const ground = made(['teeth-grinding']);
      if (!ground) return `The jaw was to grind at ${at}. Nothing came of it: the sleeper was awake.`;
      return `The jaw ground at ${at}, for ${seconds(ground.duration)}, with an arousal.`;
    }
    case 'sleep-talking': {
      const talked = made(['sleep-talking']);
      if (!talked) return `The sleeper was to talk at ${at}. Nothing came of it: they were awake.`;
      return `The sleeper talked at ${at}, for ${seconds(talked.duration)}${talked.values.aroused ? ', with an arousal' : ''}.`;
    }
    case 'roll-over':
      return `The sleeper turned over at ${at}.`;
    // Whether a cue was taken into a dream is the sleeper's to tell, when woken and asked.
    case 'light':
      return `A light shone on the closed eyes at ${at}.`;
    case 'vibration':
      return `The band vibrated at ${at}.`;
    case 'cpap-on':
      return `The mask went on at ${at}: from there on it holds the throat open.`;
    case 'cpap-off':
      return `The mask came off at ${at}.`;
    default:
      return '';
  }
}
