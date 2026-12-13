import { describe, expect, it } from 'vitest';
import { RAT } from '@remulator/engine';
import { RAT_IMPLANTS } from '@remulator/engine/rat';
import { answerTo, askText, askedOf, everything, type Asked } from '../src/learn/askable.ts';
import { RAT_CHANNEL_NOTES, RAT_STAGES } from '../src/learn/rat.ts';

describe('what a rat’s bench can be asked about', () => {
  it('is each of its stages, by the names the rules score them with', () => {
    expect([...RAT_STAGES]).toEqual(RAT.stages.map((stage) => stage.name));
    const names = { W: ['Awake', 'W'], NREM: ['Non-REM sleep', 'NREM'], REM: ['REM sleep', undefined] } as const;
    for (const stage of RAT_STAGES) {
      const answer = answerTo({ about: 'rat-stage', stage });
      expect([answer.title, answer.term], stage).toEqual(names[stage]);
    }
    expect(answerTo({ about: 'rat-stage', stage: 'NREM' }).what).toMatch(/spindles/i);
    expect(answerTo({ about: 'rat-stage', stage: 'REM' }).what).toMatch(/theta/i);
  });

  it('is every channel of both implants, in words that name the channel’s own filters', () => {
    for (const implant of Object.values(RAT_IMPLANTS)) {
      expect(Object.keys(RAT_CHANNEL_NOTES[implant.id] ?? {}), implant.id).toEqual(implant.channels.map((channel) => channel.label));
      for (const channel of implant.channels) {
        const { title, what } = answerTo({ about: 'rat-channel', implant: implant.id, label: channel.label });
        expect(title).toBe(channel.label);
        expect(what, `${implant.id} ${channel.label}`).toContain(`from ${channel.highPassHz} to ${channel.lowPassHz} Hz`);
      }
    }
    // A screw read against another holds what differs between them; one read against the cerebellum, what is under it.
    expect(answerTo({ about: 'rat-channel', implant: 'rat-telemetered', label: 'EEG Fr-Par' }).what).toMatch(/one against the other/);
    expect(answerTo({ about: 'rat-channel', implant: 'rat-tethered', label: 'EEG Frontal' }).what).toMatch(/cerebellum/);
  });

  it('says of one mark when it is on the day’s clock and how long it lasts, and nothing of one without a moment', () => {
    const clock = (second: number): string => `${Math.floor(second / 3600)} hours in`;
    const twitch = answerTo({ about: 'rat-mark', kind: 'twitch', start: 7200.25, duration: 0.08 }, { clock });
    expect([twitch.title, twitch.here]).toEqual(['Twitch', 'At 2 hours in, 80 milliseconds long.']);
    expect(answerTo({ about: 'rat-mark', kind: 'spindle', start: 3600, duration: 1.4 }, { clock }).here).toBe(
      'At 1 hours in, 1.4 seconds long.'
    );
    expect(answerTo({ about: 'rat-mark', kind: 'tug' }, { clock }).here).toBeUndefined();
    expect(answerTo({ about: 'rat-mark', kind: 'tug', start: 60, duration: 2 }).here).toBeUndefined();
  });

  it('is said in a text that is read back as the same thing, and nothing else is taken for one', () => {
    const one: Asked = { about: 'rat-mark', kind: 'twitch', start: 51234.567, duration: 0.0625 };
    expect(askText(one)).toBe('rat-mark:twitch:51234.567:0.0625');
    expect(askedOf(askText(one))).toEqual(one);
    expect(askedOf('rat-channel:rat-tethered:EMG Neck')).toEqual({ about: 'rat-channel', implant: 'rat-tethered', label: 'EMG Neck' });
    for (const text of [
      'rat-stage:N2',
      'rat-stage:R',
      'rat-channel:rat-tethered:EEG Fr-Par',
      'rat-channel:rat-wireless:EMG Neck',
      'rat-channel:EMG Neck',
      'rat-mark:arousal',
      'rat-mark:twitch:5',
      'rat-mark:twitch:-1:0.1',
      'rat-mark:twitch:x:0.1',
      'rat-mark:twitch:5:0.1:2',
      'rat-control:fly',
      'rat-control:band'
    ])
      expect(askedOf(text), text).toBeNull();
  });

  it('speaks of a day and a rat, never of a night or a person’s head, in what it says of its stages, channels and marks', () => {
    const rat = everything().filter((asked) => ['rat-stage', 'rat-channel', 'rat-mark'].includes(asked.about));
    expect(rat).toHaveLength(3 + 5 + 3);
    for (const asked of rat) {
      const { title, what } = answerTo(asked);
      expect(`${title} ${what}`, askText(asked)).not.toMatch(/\bnight\b|\bscalp\b|\bforehead\b|\bear\b/i);
    }
  });
});
