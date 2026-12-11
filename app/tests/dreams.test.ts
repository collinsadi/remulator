import { CATALOGUE, deviceById, type Answer, type SignalBlock } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { linkOf, openLink } from '../src/session/link.ts';
import { configOf, firstSetup, scheduled, withEvent, withLoop, withSignal, withWakeEvery } from '../src/session/setup.ts';
import { answerWords, nowWords, ratioOf, readingOf, ruleWords, slowPower } from '../src/sheets/dreams.ts';

describe('the Dreams sheet', () => {
  it('says what is lived now, and nothing of a dream while the sleeper is awake', () => {
    expect(nowWords(null)).toBe('Awake: there is no dream now.');
    expect(nowWords({ experience: null, lucid: false, cued: false, trace: 0 })).toBe('Awake: there is no dream now.');
    expect(nowWords({ experience: 'none', lucid: false, cued: false, trace: 0 })).toBe('Asleep, and not dreaming.');
    expect(nowWords({ experience: 'recalled', lucid: false, cued: false, trace: 1 })).toBe(
      'Dreaming: a dream they could tell if woken now.'
    );
    expect(nowWords({ experience: 'recalled', lucid: true, cued: false, trace: 1 })).toBe('Dreaming, lucidly: they know it is a dream.');
  });

  it('reads a dream only where a band has electrodes at the back of the head', () => {
    const tells = Object.fromEntries(CATALOGUE.map((device) => [device.id, readingOf(device).back.length > 0]));
    // A laboratory, the dry headband against the back of the head, and the saline headset can; the forehead and frontal bands cannot.
    expect(tells).toEqual({ psg: true, 'forehead-4': false, 'frontal-2': false, 'dry-headband': true, 'saline-14': true });
    expect(readingOf(deviceById('psg'))).toMatchObject({ back: ['O2-M1', 'O1-M2'], front: ['F4-M1', 'F3-M2'] });
  });

  it('finds less slow power at the back over the front where the back is quieter, and says so against what is usual', () => {
    const rate = 128;
    const wave = (size: number): Float32Array =>
      Float32Array.from({ length: rate * 20 }, (_, i) => size * Math.sin((2 * Math.PI * 2 * i) / rate));
    expect(slowPower(wave(10), rate)).toBeCloseTo(4 * slowPower(wave(5), rate), 6);
    const block = (back: number): SignalBlock => ({
      t0: 0,
      streams: [{ name: 'eeg', channels: ['O2-M1', 'F4-M1'], rate, unit: 'uV', data: [wave(back), wave(10)] }]
    });
    const reading = { back: ['O2-M1'], front: ['F4-M1'] };
    expect(ratioOf(block(5), reading)).toBeCloseTo(0.25, 6);
    expect(ruleWords(0.25, 1)).toMatch(/low against the front, as when a dream is under way/);
    expect(ruleWords(2, 1)).toMatch(/high against the front, as when there is no dream/);
    expect(ruleWords(1, 1)).toMatch(/cannot tell/);
    expect(ruleWords(Number.NaN, 1)).toBe('Reading the band…');
  });

  it('says what came of a question', () => {
    const answer = (outcome: Answer['outcome'], given: number | null): Answer => ({
      at: 0,
      asked: 3,
      outcome,
      given,
      start: given ? 5 : null
    });
    expect(answerWords(answer('correct', 3))).toBe('answered 3, rightly');
    expect(answerWords(answer('incorrect', 2))).toBe('answered 2, wrongly');
    expect(answerWords(answer('unclear', null))).toBe('moved the eyes, but the answer cannot be read');
    expect(answerWords(answer('none', null))).toBe('no answer');
  });

  it('keeps in a link that the sleeper was asked to signal, and the answer of each question', () => {
    const setup = withEvent(withSignal(firstSetup(), true), { kind: 'question', at: 9000, answer: 3 });
    expect(openLink(linkOf(setup))?.setup).toEqual(setup);
    // Not asked is said by leaving it out: a setup is as it was before anyone asked.
    expect(withSignal(withSignal(firstSetup(), true), false)).toEqual(firstSetup());
    // Clicks travel too, and become the night's protocol with the signal.
    const looped = withLoop(setup, 'up');
    expect(openLink(linkOf(looped))?.setup).toEqual(looped);
    expect(configOf(looped).protocol).toEqual({ cues: [], awakenings: [], signal: true, closedLoop: 'up' });
    expect(withLoop(looped, null)).toEqual(setup);
    // A schedule of calls to wake travels too, and is the protocol's awakenings.
    const woken = withWakeEvery(setup, 40);
    expect(openLink(linkOf(woken))?.setup).toEqual(woken);
    expect(configOf(woken).protocol?.awakenings).toEqual(scheduled(woken.night, 40));
    expect(scheduled(firstSetup().night, 40)).toEqual([1800, 4200, 6600, 9000, 11400, 13800, 16200, 18600, 21000, 23400, 25800]);
    expect(withWakeEvery(woken, null)).toEqual(setup);
  });
});
