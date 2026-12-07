// The guided night: up to eight moments of a night worth stopping at, found by searching the
// night's own score, each with a caption built from the explanations. Nothing here is written
// for a particular night: a night that has no deep sleep has no moment for it.

import type { NightView } from '@remulator/engine';
import { EVENT_NOTES, STAGE_NOTES, type MadeKind } from './notes';

export interface Moment {
  /** What the moment is, for the test and the page to tell them apart. */
  id: 'lights-out' | 'sleep' | 'k-complex' | 'spindle' | 'deep' | 'turn' | 'rem' | 'morning';
  /** The second of the night to be at. */
  time: number;
  title: string;
  text: string;
}

/** A sentence as it reads after a colon. */
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Seconds of the night shown before a moment's event, so that it is seen to arrive. */
const LEAD = 4;

const minutes = (seconds: number): string => {
  const whole = Math.round(seconds / 60);
  return whole >= 60 ? `${Math.floor(whole / 60)} h ${whole % 60} min` : `${whole} min`;
};

/** The moments of a night, in the order they come. */
export function guidedMoments(view: NightView): Moment[] {
  const { stages } = view.timeline();
  const end = view.duration;
  const firstEpoch = (stage: string, from = 0): number => stages.findIndex((s, i) => i >= from && s === stage);
  const firstEvent = (kind: MadeKind, from: number) => view.events({ from, to: end }, [kind])[0];
  const moments: Moment[] = [];
  const told = (kind: MadeKind, event: NonNullable<ReturnType<typeof firstEvent>>): string =>
    `${EVENT_NOTES[kind].what} This one: ${lower(EVENT_NOTES[kind].says(event))}`;

  moments.push({
    id: 'lights-out',
    time: 20,
    title: 'Lights out',
    text: `${STAGE_NOTES.W.what.replace(', or awake again for a while in the night', '')} ${STAGE_NOTES.W.shows}`
  });

  const asleep = stages.findIndex((stage) => stage !== 'W');
  if (asleep >= 0) {
    const stage = stages[asleep]!;
    moments.push({
      id: 'sleep',
      time: Math.max(0, asleep * 30 - LEAD),
      title: `Sleep begins, ${minutes(asleep * 30)} after lights out`,
      text: `${STAGE_NOTES[stage].what} ${STAGE_NOTES[stage].shows}`
    });
  }

  const light = firstEpoch('N2');
  if (light >= 0) {
    const complex = firstEvent('k-complex', light * 30);
    if (complex)
      moments.push({ id: 'k-complex', time: Math.max(0, complex.start - LEAD), title: 'A K-complex', text: told('k-complex', complex) });
    const spindle = firstEvent('spindle', Math.max(light * 30, (complex?.start ?? 0) + 20));
    if (spindle)
      moments.push({ id: 'spindle', time: Math.max(0, spindle.start - LEAD), title: 'A spindle', text: told('spindle', spindle) });
  }

  const deep = firstEpoch('N3');
  if (deep >= 0) {
    moments.push({ id: 'deep', time: deep * 30 + 30, title: 'Deep sleep', text: `${STAGE_NOTES.N3.what} ${STAGE_NOTES.N3.shows}` });
    const turn = firstEvent('position-change', deep * 30 + 600);
    if (turn)
      moments.push({ id: 'turn', time: Math.max(0, turn.start - LEAD), title: 'Turning over', text: told('position-change', turn) });
  }

  const dreaming = firstEpoch('R');
  if (dreaming >= 0) {
    // Where the eyes first dart, a little into the stretch.
    const dart = view.events({ from: dreaming * 30, to: end }, ['eye-movement']).find((event) => event.values.kind === 0);
    moments.push({
      id: 'rem',
      time: Math.max(dreaming * 30, (dart?.start ?? dreaming * 30 + 30) - LEAD),
      title: `REM sleep, ${minutes(dreaming * 30 - Math.max(0, asleep) * 30)} after sleep began`,
      text: `${STAGE_NOTES.R.what} ${STAGE_NOTES.R.shows}`
    });
  }

  const slept = stages.filter((stage) => stage !== 'W').length * 30;
  let last = stages.length - 1;
  while (last > 0 && stages[last] === 'W') last -= 1;
  moments.push({
    id: 'morning',
    time: Math.min(end - 30, (last + 1) * 30 - LEAD),
    title: 'Morning',
    text: `Asleep for ${minutes(slept)} of ${minutes(end)} in bed. Everything on this page was worked out from the same night: the traces, the stages and every mark.`
  });

  return moments.sort((a, b) => a.time - b.time);
}
