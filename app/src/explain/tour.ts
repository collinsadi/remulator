// The guided night: up to eight moments of a night worth stopping at, found by searching the
// night's own score. Each has one caption of about a dozen words, which holds no number, and
// under it what the engine says of that moment in its own numbers. Nothing here is written for a
// particular night: a night that has no deep sleep has no moment for it.

import type { NightView, Stage } from '@remulator/engine';
import type { View } from '../stage/framing';
import { EVENT_NOTES, type MadeKind } from './notes';

export interface Moment {
  /** What the moment is, for the test and the page to tell them apart. */
  id: 'lights-out' | 'sleep' | 'k-complex' | 'spindle' | 'deep' | 'turn' | 'rem' | 'morning';
  /** The second of the night to be at. */
  time: number;
  title: string;
  /** The caption: what is on the page, in about a dozen words. */
  text: string;
  /** This moment in its own numbers, where it has any. */
  detail?: string;
  /** Where the camera stands for it: what the caption speaks of is what is looked at. */
  view: View;
}

/**
 * Where the camera stands at each moment. A moment that speaks of the eyes or of a sleeper
 * falling still is seen from the face, one that speaks of the whole sleeper from the bed.
 */
export const VIEW_OF: Record<Moment['id'], View> = {
  'lights-out': 'bed',
  sleep: 'face',
  'k-complex': 'shoulder',
  spindle: 'face',
  deep: 'shoulder',
  turn: 'bed',
  rem: 'face',
  morning: 'bed'
};

/** The captions. Fixed words, a dozen or so each, and no number among them. */
export const CAPTIONS = {
  'lights-out': 'Awake, eyes closed. Most sleepers show the alpha rhythm at the back of the head.',
  // Sleep begins in N1 for nearly everyone; a very sleepy sleeper can go straight to N2.
  sleep: {
    N1: 'The alpha rhythm fades and the eyes roll slowly: the lightest sleep.',
    N2: 'Light sleep, straight away: a quiet trace with K-complexes and spindles.',
    N3: 'Deep sleep, straight away: large slow waves fill the trace.',
    R: 'REM sleep, straight away: the eyes dart and the chin is slack.',
    W: 'Still awake.'
  } satisfies Record<Stage, string>,
  'k-complex': 'One large slow wave, standing alone in light sleep.',
  spindle: 'A short burst of a faster rhythm: the mark of light sleep.',
  deep: 'Large slow waves fill the trace, biggest at the front of the head.',
  turn: 'The sleeper turns over. Every electrode is knocked, and the trace swings.',
  rem: 'The trace looks nearly awake, the eyes dart, and the chin is slack.',
  morning: 'Every trace, stage and mark on this page came from the same night.'
} as const;

/** Seconds of the night shown before a moment's event, so that it is seen to arrive. */
const LEAD = 4;

const minutes = (seconds: number): string => {
  const whole = Math.round(seconds / 60);
  if (whole < 60) return `${whole} min`;
  return whole % 60 === 0 ? `${whole / 60} h` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
};

/** The moments of a night, in the order they come. */
export function guidedMoments(view: NightView): Moment[] {
  const { stages } = view.timeline();
  const end = view.duration;
  const firstEpoch = (stage: string, from = 0): number => stages.findIndex((s, i) => i >= from && s === stage);
  const firstEvent = (kind: MadeKind, from: number) => view.events({ from, to: end }, [kind])[0];
  const moments: Moment[] = [];
  const told = (kind: MadeKind, event: NonNullable<ReturnType<typeof firstEvent>>): string => EVENT_NOTES[kind].says(event);

  moments.push({ id: 'lights-out', view: VIEW_OF['lights-out'], time: 20, title: 'Lights out', text: CAPTIONS['lights-out'] });

  const asleep = stages.findIndex((stage) => stage !== 'W');
  if (asleep >= 0) {
    const stage = stages[asleep]!;
    moments.push({
      id: 'sleep',
      view: VIEW_OF['sleep'],
      time: Math.max(0, asleep * 30 - LEAD),
      title: 'Sleep begins',
      text: CAPTIONS.sleep[stage],
      detail: `${minutes(asleep * 30)} after lights out.`
    });
  }

  const light = firstEpoch('N2');
  if (light >= 0) {
    const complex = firstEvent('k-complex', light * 30);
    if (complex)
      moments.push({
        id: 'k-complex',
        view: VIEW_OF['k-complex'],
        time: Math.max(0, complex.start - LEAD),
        title: 'A K-complex',
        text: CAPTIONS['k-complex'],
        detail: told('k-complex', complex)
      });
    const spindle = firstEvent('spindle', Math.max(light * 30, (complex?.start ?? 0) + 20));
    if (spindle)
      moments.push({
        id: 'spindle',
        view: VIEW_OF['spindle'],
        time: Math.max(0, spindle.start - LEAD),
        title: 'A spindle',
        text: CAPTIONS.spindle,
        detail: told('spindle', spindle)
      });
  }

  const deep = firstEpoch('N3');
  if (deep >= 0) {
    moments.push({
      id: 'deep',
      view: VIEW_OF['deep'],
      time: deep * 30 + 30,
      title: 'Deep sleep',
      text: CAPTIONS.deep,
      detail: `${minutes((deep - Math.max(0, asleep)) * 30)} after sleep began.`
    });
    const turn = firstEvent('position-change', deep * 30 + 600);
    if (turn)
      moments.push({
        id: 'turn',
        view: VIEW_OF['turn'],
        time: Math.max(0, turn.start - LEAD),
        title: 'Turning over',
        text: CAPTIONS.turn,
        detail: told('position-change', turn)
      });
  }

  const dreaming = firstEpoch('R');
  if (dreaming >= 0) {
    // Where the eyes first dart, a little into the stretch.
    const dart = view.events({ from: dreaming * 30, to: end }, ['eye-movement']).find((event) => event.values.kind === 0);
    moments.push({
      id: 'rem',
      view: VIEW_OF['rem'],
      time: Math.max(dreaming * 30, (dart?.start ?? dreaming * 30 + 30) - LEAD),
      title: 'REM sleep',
      text: CAPTIONS.rem,
      detail: `${minutes(dreaming * 30 - Math.max(0, asleep) * 30)} after sleep began.`
    });
  }

  const slept = stages.filter((stage) => stage !== 'W').length * 30;
  let last = stages.length - 1;
  while (last > 0 && stages[last] === 'W') last -= 1;
  moments.push({
    id: 'morning',
    view: VIEW_OF['morning'],
    time: Math.min(end - 30, (last + 1) * 30 - LEAD),
    title: 'Morning',
    text: CAPTIONS.morning,
    detail: `Asleep for ${minutes(slept)} of ${minutes(end)} in bed.`
  });

  return moments.sort((a, b) => a.time - b.time);
}
