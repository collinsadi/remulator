import { MODEL_VERSION } from '@remulator/engine/rat';
import { describe, expect, it } from 'vitest';
import { openLink } from '../src/session/link.ts';
import { dayLinkOf, FIRST_DAY, isDayLink, openDayLink } from '../src/rat/link.ts';
import { toLinkText } from '../src/lib/link-text.ts';

const linkWith = (packed: object): string => `#day=1.${toLinkText(packed)}`;

describe('a rat’s day as a link', () => {
  it('reopens the same day at the same moment', () => {
    const setup = { seed: 42, implant: 'rat-telemetered', lightsOn: '06:30' };
    const link = dayLinkOf(setup, 4000.6);
    expect(isDayLink(link)).toBe(true);
    expect(openDayLink(link)).toEqual({ setup, time: 4001, otherModel: false });
  });

  it('holds only what is not as a first day has it', () => {
    expect(openDayLink(dayLinkOf(FIRST_DAY))).toEqual({ setup: FIRST_DAY, time: 0, otherModel: false });
    expect(dayLinkOf(FIRST_DAY).length).toBeLessThan(40);
  });

  it('is read by its own reader: a person’s link is not a day, and a day is not a person’s night', () => {
    expect(openLink(dayLinkOf(FIRST_DAY))).toBeNull();
    expect(openDayLink('#night=1.eyJtIjowfQ')).toBeNull();
    expect(isDayLink('#night=1.eyJtIjowfQ')).toBe(false);
  });

  it('drops what a stranger put in it that makes no day, and keeps the rest', () => {
    expect(openDayLink(linkWith({ m: MODEL_VERSION, s: 'rat', k: -3 }))).toBeNull();
    expect(openDayLink(linkWith({ m: MODEL_VERSION, s: 'person', k: 3 }))).toBeNull();
    expect(openDayLink('#day=1.not-a-link')).toBeNull();
    expect(openDayLink(linkWith({ m: MODEL_VERSION, s: 'rat', k: 3, i: 'rat-wireless', l: '25:00', t: -5 }))).toEqual({
      setup: { seed: 3, implant: FIRST_DAY.implant, lightsOn: FIRST_DAY.lightsOn },
      time: 0,
      otherModel: false
    });
    expect(openDayLink(linkWith({ m: MODEL_VERSION, s: 'rat', k: 3, i: 'toString' }))?.setup.implant).toBe(FIRST_DAY.implant);
  });

  it('says when another version of the model made it', () => {
    expect(openDayLink(linkWith({ m: MODEL_VERSION + 1, s: 'rat', k: 3 }))?.otherModel).toBe(true);
  });
});
