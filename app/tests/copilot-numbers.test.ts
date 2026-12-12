import { describe, expect, it } from 'vitest';
import {
  allowFacts,
  allowText,
  createGate,
  emptyAllowed,
  measuresInStory,
  numbersIn,
  strangers,
  strangersInCode,
  type Allowed
} from '../src/copilot/numbers.ts';

function allowed(facts: unknown, ...texts: string[]): Allowed {
  const into = emptyAllowed();
  allowFacts(into, facts);
  for (const text of texts) allowText(into, text);
  return into;
}

describe('reading numbers out of a text', () => {
  it('reads figures, decimals, thousands, units written on, and number words from three up', () => {
    expect(numbersIn('There were 14 arousals, 1,200 epochs and 0.5 to 2 Hz, or 16Hz in 30s.').numbers).toEqual([14, 1200, 0.5, 2, 16, 30]);
    expect(numbersIn('Thirty-two spindles, three doors, a dozen times, ninety nine.').numbers).toEqual([32, 3, 12, 99]);
  });

  it('leaves out ordinals, list markers, names that hold digits, and one and two', () => {
    expect(numbersIn('The 2nd and 3rd REM periods, the 21st page.').numbers).toEqual([]);
    expect(numbersIn('1. Look\n2) Then look again').numbers).toEqual([]);
    expect(numbersIn('F4-M1, C4-M1, E1-M2 and SpO2 in N3, in the 10-20 system, in 3D.').numbers).toEqual([]);
    expect(numbersIn('Claude Sonnet 5.5 says one of the two is real.').numbers).toEqual([]);
    expect(numbersIn('Band 4 of the brain', ['Band 4']).numbers).toEqual([]);
  });

  it('reads clock times whole, as the app writes them', () => {
    expect(numbersIn('From 23:36 to 5:19:30.')).toEqual({ numbers: [], clocks: ['23:36', '05:19:30'] });
  });
});

describe('an answer against what was sent', () => {
  const cases: [string, unknown, string, string[]][] = [
    ['a count that was sent', { arousals: 14 }, 'There were 14 arousals.', []],
    ['a count that was not', { arousals: 13 }, 'There were 14 arousals.', ['14']],
    ['minutes as hours and minutes', { deep_min: 72 }, 'Deep sleep took 1 h 12 min, or 1.2 hours.', []],
    ['seconds as minutes', { duration_s: 95 }, 'It lasted 95 seconds: 1.6 minutes, about 2.', []],
    ['fewer decimals', { index: 12.346 }, 'An index of 12.3, so 12.35, or 12.', []],
    ['a rounding the app would not make', { index: 12.346 }, 'An index of 12.4.', ['12.4']],
    ['a number word', { spindles: 32 }, 'Thirty-two spindles.', []],
    ['a clock time that was sent, shorter', { clock: '23:36:00' }, 'Sleep came at 23:36.', []],
    ['a clock time that was not', { clock: '23:36:00' }, 'It ended at 02:15.', ['02:15']],
    ['a number from a sentence that was sent', { note: 'Spindles run 11 to 16 Hz.' }, 'Look for 11–16Hz bursts.', []],
    ['thousands', { epochs: 1200 }, 'All 1,200 epochs.', []]
  ];
  for (const [what, facts, answer, found] of cases)
    it(`finds ${found.length ? 'a stranger' : 'nothing'} for ${what}`, () => {
      expect(strangers(answer, allowed(facts))).toEqual(found);
    });

  it('allows the visitor’s own numbers back', () => {
    expect(strangers('You asked about minute 42.', allowed({}, 'What happened at minute 42?'))).toEqual([]);
  });
});

describe('code', () => {
  it('may use numbers that were sent and the few any program uses, and nothing else', () => {
    const sent = allowed({ rate_hz: 256, channels: 4 });
    expect(strangersInCode('const rate = 256;\nfor (let i = 0; i < 4; i += 1) total += 0.5 * x[i] / 1000;', sent)).toEqual([]);
    expect(strangersInCode('const threshold = 37.5;\nconst float32 = new Float32Array(2048);', sent)).toEqual(['37.5']);
  });
});

describe('a dream', () => {
  it('may hold numbers as part of its story, but no clock time, stage or quantity of the body', () => {
    expect(measuresInStory('I was in a hallway with three doors, and 40 birds.')).toEqual([]);
    expect(measuresInStory('At 03:10 I woke.')).toEqual(['03:10']);
    expect(measuresInStory('It felt like REM sleep.')).toEqual(['REM']);
    expect(measuresInStory('My heart was at 80 bpm.')).toEqual(['0 bpm']);
  });
});

describe('the gate', () => {
  it('lets an answer through a whole sentence at a time, each once it has passed', () => {
    const gate = createGate(allowed({ deep_min: 72 }));
    expect(gate.push('Deep sleep ')).toEqual({ show: '', strangers: [] });
    expect(gate.push('took 72 min. Then ')).toEqual({ show: 'Deep sleep took 72 min.', strangers: [] });
    expect(gate.push('it ended.')).toEqual({ show: '', strangers: [] });
    expect(gate.finish()).toEqual({ show: ' Then it ended.', strangers: [] });
  });

  it('stops at the first sentence with a number of its own, and lets nothing more through', () => {
    const gate = createGate(allowed({ deep_min: 72 }));
    expect(gate.push('Deep sleep took 72 min.\nIt was 99 min in all.\n')).toEqual({ show: '', strangers: ['99'] });
    expect(gate.push('More.')).toEqual({ show: '', strangers: [] });
    expect(gate.finish()).toEqual({ show: '', strangers: [] });
  });

  it('holds a block of code until it is closed, and checks it by the rule for code', () => {
    const gate = createGate(allowed({ rate_hz: 256 }));
    expect(gate.push('Here it is:\n```python\nrate = 256\n')).toEqual({ show: 'Here it is:\n', strangers: [] });
    expect(gate.push('```\nDone.')).toEqual({ show: '```python\nrate = 256\n```\n', strangers: [] });
    expect(gate.finish()).toEqual({ show: 'Done.', strangers: [] });
    const bad = createGate(allowed({}));
    expect(bad.push('```js\nconst x = 37;\n```\n')).toEqual({ show: '', strangers: ['37'] });
  });

  it('keeps a list’s marker with its item, however long the list, and still reads the item', () => {
    // A list as an answer streams it, a few characters at a time: its markers are not numbers.
    const list = `Here is what I can do:\n\n${Array.from({ length: 12 }, (_, i) => `${i + 1}. Something more.`).join('\n')}\n`;
    const gate = createGate(allowed({}));
    let shown = '';
    for (let i = 0; i < list.length; i += 3) {
      const piece = gate.push(list.slice(i, i + 3));
      expect(piece.strangers).toEqual([]);
      shown += piece.show;
    }
    expect(shown + gate.finish().show).toBe(list);
    // A number of its own in an item is still found.
    const bad = createGate(allowed({}));
    expect(bad.push('Two things:\n')).toEqual({ show: 'Two things:\n', strangers: [] });
    expect(bad.push('7. It took 99 min.\n')).toEqual({ show: '', strangers: ['99'] });
  });

  it('reads a dream by the rule for stories', () => {
    const gate = createGate(allowed({}), 'story');
    expect(gate.push('I counted three doors. ')).toEqual({ show: 'I counted three doors.', strangers: [] });
    expect(gate.push('It was 3:10 in the dream.\n')).toEqual({ show: '', strangers: ['3:10'] });
  });
});
