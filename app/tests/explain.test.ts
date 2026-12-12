import { castMember, createNight, EVENT_KINDS, type NightConfig, type SleepEvent, type Stage } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { EVENT_NOTES, marksOn, pageSummary, STAGE_NOTES, type MadeKind } from '../src/explain/notes.ts';
import { stageInWords } from '../src/explain/plain.ts';
import { CAPTIONS, VIEW_OF, guidedMoments } from '../src/explain/tour.ts';

const STAGES: Stage[] = ['W', 'N1', 'N2', 'N3', 'R'];
const event = (kind: MadeKind, duration: number, values: Record<string, number>): SleepEvent => ({
  id: 1,
  kind,
  start: 100,
  duration,
  values
});
/** A text with the names of the stages taken out, which hold digits of their own. */
const withoutStageNames = (text: string): string => text.replace(/\bN[123]\b/g, '');

describe('the built-in explanations', () => {
  it('have an entry for every stage and for every kind of event a night holds', () => {
    expect(Object.keys(STAGE_NOTES).sort()).toEqual([...STAGES].sort());
    expect(Object.keys(EVENT_NOTES).sort()).toEqual([...EVENT_KINDS].sort());
  });

  it('hold no number of their own: the fixed words have no digit in them', () => {
    for (const note of Object.values(STAGE_NOTES)) expect(withoutStageNames(`${note.name} ${note.what} ${note.shows}`)).not.toMatch(/\d/);
    for (const note of Object.values(EVENT_NOTES)) expect(`${note.name} ${note.what}`).not.toMatch(/\d/);
  });

  it('say an event in its own numbers', () => {
    expect(EVENT_NOTES.spindle.says(event('spindle', 0.94, { frequency: 13.24, amplitude: 41.3, fast: 1 }))).toBe(
      '13.2 Hz for 0.9 s, 41 µV at its largest. The faster kind, largest over the centre of the head.'
    );
    expect(EVENT_NOTES['k-complex'].says(event('k-complex', 1.12, { amplitude: 142.6, travel: 0, evoked: 1 }))).toBe(
      '143 µV from trough to peak at the front of the head, over 1.1 s. A sound in the room called it up.'
    );
    expect(EVENT_NOTES['eye-movement'].says(event('eye-movement', 0.08, { dx: -12.2, dy: 3.6, kind: 0 }))).toBe(
      'A quick turn: 12° to the left and 4° up, in 0.1 s.'
    );
    expect(EVENT_NOTES['position-change'].says(event('position-change', 4.2, { from: 0, to: 2 }))).toBe(
      'From the back onto the right side, in 4.2 s.'
    );
    expect(EVENT_NOTES.heartbeat.says(event('heartbeat', 0, { rr: 1.1 }))).toBe('55 beats a minute at this beat.');
    expect(EVENT_NOTES.cue.says(event('cue', 0, { at: 3600, loudness: 65, outcome: 1 }))).toBe(
      '65 dB. The sleeper answered with a K-complex and slept on.'
    );
    expect(EVENT_NOTES.awakening.says(event('awakening', 252, { full: 1 }))).toBe('Awake for 4 minutes.');
    // Every kind says something of every event it is given, and never a number that is not one.
    for (const kind of EVENT_KINDS) {
      const said = EVENT_NOTES[kind as MadeKind].says(event(kind as MadeKind, 1.5, {}));
      expect(said.length).toBeGreaterThan(5);
      expect(said).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('put a page of traces into words', () => {
    const events = [
      event('spindle', 1, {}),
      event('spindle', 1, {}),
      event('k-complex', 1, {}),
      event('heartbeat', 0, {}),
      event('breath', 4, {})
    ];
    expect(pageSummary(['N2'], events)).toBe('N2, light sleep. On it: 2 spindles, 1 K-complex.');
    expect(pageSummary(['N1', 'N1', 'W'], [])).toBe('N1, the lightest sleep, then Wake. Nothing is marked on it.');
    // A stage is called what the level calls it: in words with its letter after, or by its letter alone.
    expect(pageSummary(['N1', 'N1', 'W'], [], stageInWords)).toBe('Light sleep (N1), then Awake (W). Nothing is marked on it.');
    expect(pageSummary(['N3', 'N2'], [], (stage) => stage)).toBe('N3, then N2. Nothing is marked on it.');
    // What is marked, alone, for words that name the stage their own way.
    expect(marksOn(events)).toBe('On it: 2 spindles, 1 K-complex.');
    expect(marksOn([])).toBe('Nothing is marked on it.');
  });
});

describe('the guided night', () => {
  const sam = castMember('sam').profile;
  const config: NightConfig = {
    seed: 7,
    sleeper: sam,
    night: {
      bedtime: '23:00',
      alarm: '07:00',
      sleepDebtHours: 0,
      startingPosition: 'back',
      room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
    },
    conditions: [],
    substances: [],
    events: []
  };
  const night = createNight(config);
  const moments = guidedMoments(night);
  const stages = night.timeline().stages;
  const stageAt = (time: number): Stage => stages[Math.min(stages.length - 1, Math.floor(time / 30))]!;

  it('stops at up to eight moments, in the order they come', () => {
    expect(moments.length).toBeGreaterThanOrEqual(5);
    expect(moments.length).toBeLessThanOrEqual(8);
    expect(moments.map((moment) => moment.time)).toEqual([...moments.map((moment) => moment.time)].sort((a, b) => a - b));
    expect(moments[0]!.id).toBe('lights-out');
    expect(moments.at(-1)!.id).toBe('morning');
    for (const moment of moments) {
      expect(moment.time).toBeGreaterThanOrEqual(0);
      expect(moment.time).toBeLessThan(night.duration);
      expect(`${moment.title} ${moment.text} ${moment.detail ?? ''}`).not.toMatch(/NaN|undefined/);
    }
  });

  it('looks at each moment from where what it speaks of can be seen', () => {
    for (const moment of moments) expect(moment.view).toBe(VIEW_OF[moment.id]);
    // The eyes are seen from the face, a turn and the room from the bed.
    expect([VIEW_OF.rem, VIEW_OF.sleep, VIEW_OF.turn, VIEW_OF['lights-out'], VIEW_OF.morning]).toEqual([
      'face',
      'face',
      'bed',
      'bed',
      'bed'
    ]);
    // And every one of the camera's places is used.
    expect(new Set(Object.values(VIEW_OF))).toEqual(new Set(['bed', 'face', 'shoulder']));
  });

  it('says each moment in about a dozen words, and keeps its numbers apart', () => {
    const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;
    const all = [...Object.values(CAPTIONS).flatMap((one) => (typeof one === 'string' ? [one] : Object.values(one)))];
    for (const caption of all) {
      expect(words(caption)).toBeLessThanOrEqual(16);
      expect(caption.replace(/\bN[123]\b/g, '')).not.toMatch(/\d/);
    }
    for (const moment of moments) {
      expect(all).toContain(moment.text);
      expect(moment.title).not.toMatch(/\d/);
    }
    // A whole number of hours is said as that.
    expect(moments.at(-1)!.detail).toMatch(/^Asleep for \d+ h( \d+ min)? of 8 h in bed\.$/);
  });

  it('stops only at what the night holds', () => {
    const byId = new Map(moments.map((moment) => [moment.id, moment]));
    for (const kind of ['k-complex', 'spindle'] as const) {
      const moment = byId.get(kind)!;
      const found = night.events({ from: moment.time, to: moment.time + 6 }, [kind]);
      expect(found.length).toBeGreaterThan(0);
      // Under the caption are that event's own numbers.
      expect(moment.detail).toBe(EVENT_NOTES[kind].says(found[0]!));
    }
    expect(stageAt(byId.get('deep')!.time)).toBe('N3');
    expect(stageAt(byId.get('rem')!.time + 5)).toBe('R');
    expect(stageAt(byId.get('sleep')!.time + 5)).not.toBe('W');
    expect(night.events({ from: byId.get('turn')!.time, to: byId.get('turn')!.time + 6 }, ['position-change'])).toHaveLength(1);
  });

  it('leaves out what a night does not have', () => {
    // An old sleeper's night may hold no deep sleep at all: the guide has no moment for it then.
    for (const seed of [1, 2, 3, 4]) {
      const old = createNight({ ...config, seed, sleeper: castMember('kai').profile });
      const ids = guidedMoments(old).map((moment) => moment.id);
      expect(ids.includes('deep')).toBe(old.timeline().stages.includes('N3'));
      expect(ids.includes('rem')).toBe(old.timeline().stages.includes('R'));
    }
  });
});
