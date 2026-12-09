import { describe, expect, it } from 'vitest';
import { DEVICES, EVENT_KINDS, SITE_NAMES, createNight, type ContactState, type EventKind, type Stage } from '@remulator/engine';
import { ACTIONS } from '../src/actions/actions.ts';
import { EVENTS, UNITS, answerTo, askText, askedOf, everything, resistance, type Asked } from '../src/learn/askable.ts';
import { SAID_SITES, placeInWords, regionOf } from '../src/learn/sites.ts';
import { configOf, firstSetup, lensOf } from '../src/session/setup.ts';

describe('what can be asked about', () => {
  it('is every kind of event the engine makes, and those it names for nights to come', () => {
    for (const kind of EVENT_KINDS) expect(EVENTS[kind], kind).toBeDefined();
    for (const kind of ['alpha', 'apnea', 'hypopnea'] as EventKind[]) expect(EVENTS[kind], kind).toBeDefined();
    for (const [kind, { name, what }] of Object.entries(EVENTS)) {
      expect(name.length, kind).toBeGreaterThan(3);
      expect(what.length, kind).toBeGreaterThan(40);
    }
  });

  it('has an answer for everything: each kind, stage, channel, contact, device, unit and control', () => {
    const all = everything();
    // Every channel of every device, every action of the page, every unit.
    const channels = Object.values(DEVICES).reduce((count, device) => count + device.channels.length, 0);
    expect(all.filter((asked) => asked.about === 'channel')).toHaveLength(channels);
    expect(all.filter((asked) => asked.about === 'control')).toHaveLength(ACTIONS.length);
    expect(all.filter((asked) => asked.about === 'unit')).toHaveLength(UNITS.length);
    expect(all.filter((asked) => asked.about === 'stage')).toHaveLength(5);
    expect(all.filter((asked) => asked.about === 'contact')).toHaveLength(4);
    for (const asked of all) {
      const { title, what, here } = answerTo(asked);
      const name = askText(asked);
      expect(title.length, name).toBeGreaterThan(0);
      expect(what.length, name).toBeGreaterThan(20);
      // With no moment to speak of, nothing is said of one.
      expect(here, name).toBeUndefined();
      // What it is ends as a sentence does, and names no single cell. A group of neurons is not one: that phrase
      // is let through, and no other use of the word.
      expect(what, name).toMatch(/[.:]$/);
      expect(`${title} ${what}`.replace(/\bgroups? of neurons\b/gi, ''), name).not.toMatch(/\bneurons?\b|\bfiring\b|\bfires?\b/i);
    }
  });

  it('says what it is in a text that is read back as the same thing', () => {
    for (const asked of everything()) expect(askedOf(askText(asked)), askText(asked)).toEqual(asked);
    const one: Asked = { about: 'event', kind: 'spindle', id: 41 };
    expect(askText(one)).toBe('event:spindle:41');
    expect(askedOf('event:spindle:41')).toEqual(one);
    expect(askedOf('contact:fair:AF7')).toEqual({ about: 'contact', state: 'fair', place: 'AF7' });
    expect(askedOf('channel:psg:F4-M1')).toEqual({ about: 'channel', device: 'psg', label: 'F4-M1' });
    // What is not on the list is not asked about.
    for (const text of [
      '',
      'stage',
      'stage:N4',
      'event:yawn',
      'event:spindle:x',
      'channel:psg:Fz-Cz',
      'channel:nothing:AF7',
      'unit:furlong',
      'control:fly',
      'device:none',
      'contact:loose'
    ])
      expect(askedOf(text), text).toBeNull();
  });

  it('gives a stage both of its names, and what it looks like', () => {
    const names: Record<Stage, [string, string]> = {
      W: ['Awake', 'W'],
      N1: ['Light sleep', 'N1'],
      N2: ['Settled sleep', 'N2'],
      N3: ['Deep sleep', 'N3'],
      R: ['REM sleep', 'R']
    };
    for (const [stage, [title, term]] of Object.entries(names) as [Stage, [string, string]][]) {
      const answer = answerTo({ about: 'stage', stage });
      expect([answer.title, answer.term]).toEqual([title, term]);
    }
    expect(answerTo({ about: 'stage', stage: 'N2' }).what).toMatch(/spindle/i);
  });

  it('says of one event what the engine made of it, in that event’s own numbers', () => {
    const setup = firstSetup();
    const night = createNight(configOf(setup));
    const spindles = night.events({ from: 0, to: night.duration }, ['spindle']);
    expect(spindles.length).toBeGreaterThan(50);
    const [first, second] = spindles as [(typeof spindles)[number], (typeof spindles)[number]];
    const said = answerTo({ about: 'event', kind: 'spindle', id: first.id }, { event: first });
    expect(said.title).toBe('Spindle');
    expect(said.here).toMatch(/^\d+\.\d Hz for \d\.\d s, \d+ µV at its largest\. /);
    expect(said.here).toContain(`${(Math.round(first.values.frequency! * 10) / 10).toFixed(1)} Hz`);
    // Another spindle is said in its own numbers; what a spindle is does not change.
    const other = answerTo({ about: 'event', kind: 'spindle', id: second.id }, { event: second });
    expect(other.what).toBe(said.what);
    expect(lensOf(setup).device).toBe('forehead-4');
  });

  it('says of an electrode how it touches, in kilohms or megohms', () => {
    expect(resistance(438)).toBe('438 kΩ');
    expect(resistance(1250)).toBe('1.3 MΩ');
    const said = answerTo({ about: 'contact', state: 'fair', place: 'AF7' }, { contact: { place: 'AF7', kohm: 438, state: 'fair' } });
    expect(said.title).toBe('Fair contact');
    expect(said.here).toBe('AF7: 438 kΩ at this moment. The lower, the better.');
    for (const state of ['good', 'fair', 'poor', 'off'] as ContactState[])
      expect(answerTo({ about: 'contact', state }).what).toMatch(/electrode/);
  });

  it('says of a channel how its two electrodes touch the head, its own first', () => {
    const said = answerTo(
      { about: 'channel', device: 'forehead-4', label: 'AF7' },
      {
        contacts: [
          { place: 'Fpz', kohm: 303, state: 'fair' },
          { place: 'AF7', kohm: 1384, state: 'poor' }
        ]
      }
    );
    expect(said.here).toBe('At this moment AF7 touches poorly (1.4 MΩ), and Fpz touches fairly (303 kΩ).');
    const off = answerTo(
      { about: 'channel', device: 'forehead-4', label: 'TP9' },
      { contacts: [{ place: 'TP9', kohm: 20000, state: 'off' }] }
    );
    expect(off.here).toBe('At this moment TP9 is off (20.0 MΩ).');
  });

  it('says where each of a channel’s two places is, and what that part of the head shows', () => {
    const af7 = answerTo({ about: 'channel', device: 'forehead-4', label: 'AF7' }).what;
    expect(af7).toContain('the left of the forehead, toward the temple (AF7)');
    expect(af7).toContain('measured against the middle of the forehead (Fpz)');
    expect(af7).toMatch(/Slow waves and K-complexes are largest at the front/);
    // A channel behind the ear that is measured against the forehead shows the forehead too.
    const tp9 = answerTo({ about: 'channel', device: 'forehead-4', label: 'TP9' }).what;
    expect(tp9).toMatch(/behind the left ear/);
    expect(tp9).toMatch(/Whatever the forehead makes shows here as well, the other way up\./);
    // The laboratory's channels: the centre for spindles, the back for alpha, the eyes, and the chin.
    expect(answerTo({ about: 'channel', device: 'psg', label: 'C4-M1' }).what).toMatch(/Spindles.*centre of the head/);
    expect(answerTo({ about: 'channel', device: 'psg', label: 'O2-M1' }).what).toMatch(/alpha rhythm/);
    expect(answerTo({ about: 'channel', device: 'psg', label: 'E1-M2' }).what).toMatch(/beside the left eye.*swing opposite ways/s);
    expect(answerTo({ about: 'channel', device: 'psg', label: 'Chin' }).what).toMatch(/slackest in REM sleep/);
    expect(answerTo({ about: 'channel', device: 'psg', label: 'SpO2' }).what).toMatch(/Oxygen in the blood/);
    expect(answerTo({ about: 'channel', device: 'psg', label: 'Leg L' }).what).toMatch(/left shin/);
    expect(answerTo({ about: 'channel', device: 'psg', label: 'Abdomen' }).what).toMatch(/round the abdomen/);
  });

  it('has words for where every site is: by hand for those a device listens at, by rule for the rest', () => {
    const used = new Set<string>();
    for (const device of Object.values(DEVICES))
      for (const channel of device.channels) for (const place of [channel.plus, channel.minus]) if (place) used.add(place);
    expect(used.size).toBeGreaterThan(20);
    for (const place of used) expect(SAID_SITES, place).toContain(place);
    // Left is odd and right is even, as the names have it.
    for (const place of SAID_SITES) {
      const number = Number(/\d+$/.exec(place)?.[0]);
      if (Number.isNaN(number)) expect(placeInWords(place), place).not.toMatch(/\b(left|right)\b/);
      else expect(placeInWords(place), place).toMatch(number % 2 === 1 ? /\bleft\b/ : /\bright\b/);
    }
    for (const place of SITE_NAMES) {
      const said = placeInWords(place);
      expect(said, place).not.toBe('a place on the head');
      const number = Number(/\d+$/.exec(place)?.[0]);
      if (!Number.isNaN(number)) expect(said, place).toMatch(number % 2 === 1 ? /\bleft\b/ : /\bright\b/);
    }
    expect(placeInWords('F5')).toBe('the front of the head, well to the left');
    expect(placeInWords('CPz')).toBe('just behind the top of the head, on the middle line');
    expect([regionOf('AF7'), regionOf('FC5'), regionOf('Cz'), regionOf('O2'), regionOf('TP9'), regionOf('M2'), regionOf('E1')]).toEqual([
      'front',
      'centre',
      'centre',
      'back',
      'side',
      'side',
      'eye'
    ]);
  });

  it('says of a device what it is and what its electrodes are', () => {
    for (const device of Object.values(DEVICES)) {
      const said = answerTo({ about: 'device', id: device.id });
      expect(said.title).toBe(device.name);
      expect(said.what.startsWith(device.about), device.id).toBe(true);
    }
    expect(answerTo({ about: 'device', id: 'forehead-4' }).what).toMatch(/Dry fabric, with no gel/);
    expect(answerTo({ about: 'device', id: 'psg' }).what).toMatch(/Cups of gel, glued on by a technologist/);
  });
});
