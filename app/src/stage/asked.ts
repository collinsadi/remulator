// What the stage is asked to show. The workbench says it, and the stage hears it when it is
// there: the two load apart from the page and from each other, so neither can hand it to the other.
import type { BodyState, BrainState } from '@remulator/engine';
import { VIEWS, roomOf } from './framing';
import type { Free, Orbit, Room, View } from './framing';
import type { Hair } from './hair';
import { SITE } from '../lib/site';
import type { StageClock } from './stage';
import type { AskedBand, Touching } from './worn';

/** A sleeper as the stage is asked for one: who, by the name the cast knows them by, and their hair as it now is. */
export interface AskedSleeper {
  id: string;
  hair: Hair | null;
}

let asked: AskedSleeper | null = null;
const hearers = new Set<(sleeper: AskedSleeper | null) => void>();

/** Asks the stage for a sleeper, or for an empty room. */
export function askFor(sleeper: AskedSleeper | null): void {
  asked = sleeper;
  for (const hearer of hearers) hearer(sleeper);
}

/** Hears what is asked for, beginning with what was asked last. Gives back how to stop hearing. */
export function onAsked(hearer: (sleeper: AskedSleeper | null) => void): () => void {
  hearers.add(hearer);
  hearer(asked);
  return () => hearers.delete(hearer);
}

/**
 * The sleepers of the cast who have been built, and so can be seated, in the order they were
 * built. For one who has not been, the room is empty.
 */
export const BUILT: readonly string[] = ['sam', 'kai', 'maya', 'noa', 'leo', 'ada'];

/** Where a sleeper's file is, beside the page. Nothing for a sleeper who has not been built: no file is asked for that is not there. */
export function fileOf(id: string): string | null {
  return BUILT.includes(id) ? `${SITE}pack/sleepers/${id}/sleeper.gltf` : null;
}

/**
 * How a sleeper's files are arriving: coming, with how many bytes of them are here and how many
 * there are in all, or stopped by the visitor before all were here. Nothing, when none are on
 * their way: they are here, or none were asked for.
 */
export type Arrival = { state: 'coming'; come: number; all: number } | { state: 'stopped' } | null;

let arrival: Arrival = null;
const awaiting = new Set<(arrival: Arrival) => void>();

/** Says how the sleeper's files are arriving. The stage says it. */
export function tellArrival(next: Arrival): void {
  arrival = next;
  for (const one of awaiting) one(next);
}

/** Hears how the sleeper's files are arriving, beginning with what was said last. Gives back how to stop hearing. */
export function onArrival(hearer: (arrival: Arrival) => void): () => void {
  awaiting.add(hearer);
  hearer(arrival);
  return () => awaiting.delete(hearer);
}

const fetchers = new Set<(go: boolean) => void>();

/** Asks the stage to give up the files that are still coming (false), or to fetch them after all (true). */
export function letArrive(go: boolean): void {
  for (const fetcher of fetchers) fetcher(go);
}

/** Hears whether the files are to come. Gives back how to stop hearing. */
export function onLetArrive(fetcher: (go: boolean) => void): () => void {
  fetchers.add(fetcher);
  return () => fetchers.delete(fetcher);
}

let body: BodyState | null = null;
const watchers = new Set<(body: BodyState | null) => void>();

/** Tells the stage what the sleeper's body is doing at the moment the traces show, or that no night is open. */
export function showBody(next: BodyState | null): void {
  body = next;
  for (const watcher of watchers) watcher(next);
}

/** Hears what the body is doing, beginning with what was said last. Gives back how to stop hearing. */
export function onBody(watcher: (body: BodyState | null) => void): () => void {
  watchers.add(watcher);
  watcher(body);
  return () => watchers.delete(watcher);
}

let free: Free | null = null;
const framers = new Set<(free: Free | null) => void>();

/** Tells the stage which part of the window nothing covers, or that all of it is free. */
export function leaveFree(next: Free | null): void {
  free = next;
  for (const framer of framers) framer(next);
}

/** Hears which part of the window is free, beginning with what was said last. Gives back how to stop hearing. */
export function onFree(framer: (free: Free | null) => void): () => void {
  framers.add(framer);
  framer(free);
  return () => framers.delete(framer);
}

let clock: StageClock | null = null;
const timers = new Set<(clock: StageClock | null) => void>();

/** Tells the stage what time it is at the moment the traces show, or that no night is open: the bedroom is lit by it. */
export function showClock(next: StageClock | null): void {
  clock = next;
  for (const timer of timers) timer(next);
}

/** Hears what time it is, beginning with what was said last. Gives back how to stop hearing. */
export function onClock(timer: (clock: StageClock | null) => void): () => void {
  timers.add(timer);
  timer(clock);
  return () => timers.delete(timer);
}

const views: Record<Room, View> = { studio: VIEWS.studio[0], bedroom: VIEWS.bedroom[0] };
const lookers = new Set<(view: View) => void>();

/** Asks the stage to look from one of the camera's places: in the fitting room or in the bedroom, whichever the place is in. */
export function lookFrom(next: View): void {
  views[roomOf(next)] = next;
  for (const looker of lookers) looker(next);
}

/** Hears where the camera is to stand in each room, beginning with what was asked last for each. Gives back how to stop hearing. */
export function onView(looker: (view: View) => void): () => void {
  lookers.add(looker);
  looker(views.studio);
  looker(views.bedroom);
  return () => lookers.delete(looker);
}

const turners = new Set<(by: Partial<Orbit> | null) => void>();

/**
 * Asks the stage to turn the camera from where it stands, as a hand on the scene does: so many degrees round and up,
 * and so many times nearer, within the limits of its place. With nothing, it goes back to where its place puts it. A
 * turn is a moment, not a state: a stage that is not there yet does not hear it.
 */
export function turnBy(by: Partial<Orbit> | null): void {
  for (const turner of turners) turner(by);
}

/** Hears each turn asked of the camera. Gives back how to stop hearing. */
export function onTurn(turner: (by: Partial<Orbit> | null) => void): () => void {
  turners.add(turner);
  return () => turners.delete(turner);
}

let band: AskedBand | null = null;
const wearers = new Set<(band: AskedBand | null) => void>();

/** Asks the stage to put a band on the sleeper's head, worn as it is said to be, or to take it off. */
export function wearBand(next: AskedBand | null): void {
  band = next;
  for (const wearer of wearers) wearer(next);
}

/** Hears what band is to be worn, beginning with what was asked last. Gives back how to stop hearing. */
export function onBand(wearer: (band: AskedBand | null) => void): () => void {
  wearers.add(wearer);
  wearer(band);
  return () => wearers.delete(wearer);
}

let through = false;
const throughs = new Set<(on: boolean) => void>();

/** Asks the stage to have the sleeper's head looked through, with the standard sites marked on it, or to stop. */
export function seeThrough(on: boolean): void {
  through = on;
  for (const looker of throughs) looker(on);
}

/** Hears whether the head is to be looked through, beginning with what was asked last. Gives back how to stop hearing. */
export function onThrough(looker: (on: boolean) => void): () => void {
  throughs.add(looker);
  looker(through);
  return () => throughs.delete(looker);
}

let inside = false;
const insides = new Set<(on: boolean) => void>();

/** Asks the stage to have the sleeper's head looked into, with the cortex there in its place, or to stop. */
export function seeInside(on: boolean): void {
  inside = on;
  for (const looker of insides) looker(on);
}

/** Hears whether the head is to be looked into, beginning with what was asked last. Gives back how to stop hearing. */
export function onInside(looker: (on: boolean) => void): () => void {
  insides.add(looker);
  looker(inside);
  return () => insides.delete(looker);
}

let brain: BrainState | null = null;
const thinkers = new Set<(brain: BrainState | null) => void>();

/** Tells the stage what each patch of the cortex is making at the moment the traces show, or that nothing is said. */
export function showBrain(next: BrainState | null): void {
  brain = next;
  for (const thinker of thinkers) thinker(next);
}

/** Hears what the cortex is making, beginning with what was said last. Gives back how to stop hearing. */
export function onBrain(thinker: (brain: BrainState | null) => void): () => void {
  thinkers.add(thinker);
  thinker(brain);
  return () => thinkers.delete(thinker);
}

/** What a pull on the band asks of how it is worn: so many millimetres up the head and so many degrees round it. */
export interface BandPull {
  heightMm: number;
  turnDeg: number;
}
const pullers = new Set<(pull: BandPull | 'let go' | 'put back') => void>();

/** Says that the band on the sleeper's head has been pulled so far since it was last said, or let go, or is to be put back as it was designed to sit. */
export function pullBand(pull: BandPull | 'let go' | 'put back'): void {
  for (const puller of pullers) puller(pull);
}

/** Hears each pull on the band, its being let go, and its being put back. Gives back how to stop hearing. */
export function onBandPulled(puller: (pull: BandPull | 'let go' | 'put back') => void): () => void {
  pullers.add(puller);
  return () => pullers.delete(puller);
}

let touching: Touching | null = null;
const touchers = new Set<(touching: Touching | null) => void>();

/** Tells the stage how each electrode of the band touches the head at the moment the traces show, by the place it listens at. */
export function tellContact(next: Touching | null): void {
  touching = next;
  for (const toucher of touchers) toucher(next);
}

/** Hears how the electrodes touch the head, beginning with what was said last. Gives back how to stop hearing. */
export function onContact(toucher: (touching: Touching | null) => void): () => void {
  touchers.add(toucher);
  toucher(touching);
  return () => touchers.delete(toucher);
}
