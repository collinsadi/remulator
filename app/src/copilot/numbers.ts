// Every number in an answer must be one the simulator gave the model.
//
// The numbers sent are read out of everything that went: the instructions and the reference pack,
// the settings, the facts, the tools' answers, and the visitor's own words. To each the forms the
// app itself would write are added: fewer decimals, seconds as minutes or as hours and minutes, a
// time of the night as a clock time. Nothing else is worked out. An answer that brings a number of
// its own is set aside whole, for the built-in explanation.
//
// Two kinds of answer need a rule of their own. A dream is a story: a number in it is part of the
// story, so it is read instead for what would pass it off as a measurement. Starter code holds
// numbers by nature: inside a code block a number must have been sent, or be one of a few that any
// program uses.

/** The numbers and clock times an answer may use. */
export interface Allowed {
  numbers: Set<string>;
  clocks: Set<string>;
}

export const emptyAllowed = (): Allowed => ({ numbers: new Set(), clocks: new Set() });

/** A number as one key: 12.30 and 12.3 are the same number. */
const keyOf = (value: number): string => String(Math.abs(Number(value.toPrecision(12))));

/** Names that hold digits and are not numbers: stages, places on the head, channels, models. */
const BASE_NAMES = ['N1', 'N2', 'N3', 'SpO2', 'CO2', '3D', '2D', '10-20', '10–20', 'Sonnet 5.5', 'Haiku 5.5', 'Opus 5.5', 'Fable 5.2'];

const WORDS: Record<string, number> = {
  zero: 0,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  thousand: 1000,
  dozen: 12
};
// "One" and "two" are left out: in plain English they are as often a pronoun or a manner of
// speaking ("one of them", "a thing or two") as a figure, and reading them would set aside answers
// that claim nothing.
const UNITS = ['one', 'two', ...Object.keys(WORDS).filter((word) => WORDS[word]! < 10 && WORDS[word]! > 0)];

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Takes out the names that hold digits, so their digits are not read as numbers. */
function withoutNames(text: string, names: readonly string[]): string {
  const all = [...new Set([...BASE_NAMES, ...names])].filter((name) => /\d/.test(name)).sort((a, b) => b.length - a.length);
  if (all.length === 0) return text;
  const pattern = new RegExp(`(?<![A-Za-z0-9])(?:${all.map(escape).join('|')})(?![A-Za-z0-9])`, 'g');
  return text.replace(pattern, ' ');
}

export interface Found {
  numbers: number[];
  clocks: string[];
}

/**
 * The numbers and clock times in a text, as a reader would take them: figures, and number words from
 * three up. Ordinals ("2nd", "third"), list markers at the start of a line, and names that hold
 * digits are not numbers.
 */
export function numbersIn(text: string, names: readonly string[] = []): Found {
  let rest = withoutNames(text, names);
  const clocks: string[] = [];
  rest = rest.replace(/(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])/g, (_, hours: string, minutes: string, seconds?: string) => {
    clocks.push(`${hours.padStart(2, '0')}:${minutes}${seconds ? `:${seconds}` : ''}`);
    return ' ';
  });
  // A list marker at the start of a line, "1." or "2)", numbers a list and says nothing.
  rest = rest.replace(/^\s*\d+[.)]\s/gm, ' ');
  const numbers: number[] = [];
  // A unit may be written on the number ("16Hz", "30s"); an ordinal's ending ("2nd") makes it no number.
  rest = rest.replace(
    /(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?([A-Za-zµμ]{1,4})?(?![\w])/g,
    (_, whole: string, fraction?: string, after?: string) => {
      if (!after || !/^(st|nd|rd|th)$/.test(after)) numbers.push(Number(`${whole.replace(/,/g, '')}${fraction ? `.${fraction}` : ''}`));
      return ' ';
    }
  );
  const word = new RegExp(`\\b(?:(${Object.keys(WORDS).join('|')})(?:[- ](${UNITS.join('|')}))?)\\b`, 'gi');
  for (const match of rest.matchAll(word)) {
    const tens = WORDS[match[1]!.toLowerCase()]!;
    const unit = match[2]
      ? match[2].toLowerCase() === 'one'
        ? 1
        : match[2].toLowerCase() === 'two'
          ? 2
          : WORDS[match[2].toLowerCase()]!
      : 0;
    numbers.push(tens >= 20 && tens < 100 ? tens + unit : tens);
  }
  return { numbers, clocks };
}

/** A number, and the forms the app would write it in with fewer decimals. */
function addNumber(allowed: Allowed, value: number): void {
  if (!Number.isFinite(value)) return;
  for (const form of [value, Math.round(value), Math.round(value * 10) / 10, Math.round(value * 100) / 100, Math.floor(value)])
    allowed.numbers.add(keyOf(form));
}

function addClock(allowed: Allowed, clock: string): void {
  const [hours, minutes, seconds] = clock.split(':');
  const padded = `${hours!.padStart(2, '0')}:${minutes}`;
  allowed.clocks.add(padded);
  if (seconds) allowed.clocks.add(`${padded}:${seconds}`);
}

/** Seconds, and the same as minutes, and as hours and minutes, as the app writes a length of time. */
function addSeconds(allowed: Allowed, seconds: number): void {
  addNumber(allowed, seconds);
  addMinutes(allowed, seconds / 60);
}

function addMinutes(allowed: Allowed, minutes: number): void {
  addNumber(allowed, minutes);
  const whole = Math.round(minutes);
  addNumber(allowed, Math.floor(whole / 60));
  addNumber(allowed, whole % 60);
  addNumber(allowed, minutes / 60);
}

/** Adds what a text says: its numbers and clock times, as they are. */
export function allowText(allowed: Allowed, text: string, names: readonly string[] = []): void {
  const found = numbersIn(text, names);
  for (const value of found.numbers) addNumber(allowed, value);
  for (const clock of found.clocks) addClock(allowed, clock);
}

/**
 * Adds what a tool's answer or a set of facts holds. The unit is in the field's name: a field
 * ending in _s holds seconds, one ending in _min minutes; a text field is read as text.
 */
export function allowFacts(allowed: Allowed, facts: unknown, names: readonly string[] = [], field = ''): void {
  if (typeof facts === 'number') {
    if (/(^|_)s$/.test(field)) addSeconds(allowed, facts);
    else if (/(^|_)min$/.test(field)) addMinutes(allowed, facts);
    else addNumber(allowed, facts);
  } else if (typeof facts === 'string') allowText(allowed, facts, names);
  else if (Array.isArray(facts)) for (const item of facts) allowFacts(allowed, item, names, field);
  else if (facts && typeof facts === 'object')
    for (const [key, value] of Object.entries(facts as Record<string, unknown>)) allowFacts(allowed, value, names, key);
}

/** What in a text was not sent: numbers and clock times, as they were written. Empty, for a text that passes. */
export function strangers(text: string, allowed: Allowed, names: readonly string[] = []): string[] {
  const found = numbersIn(text, names);
  return [
    ...found.numbers.filter((value) => !allowed.numbers.has(keyOf(value))).map(String),
    ...found.clocks.filter((clock) => !allowed.clocks.has(clock))
  ];
}

/** Numbers any program may use without having been told them. */
const ANY_PROGRAM = [0, 0.5, 1, 2, 10, 100, 1000, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

/** What in a block of code was not sent and is not one of the numbers any program uses. */
export function strangersInCode(code: string, allowed: Allowed): string[] {
  const found: string[] = [];
  for (const match of code.matchAll(/(?<![\w$.])(\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?![\w$])/gi)) {
    const value = Number(match[1]);
    if (ANY_PROGRAM.includes(value) || allowed.numbers.has(keyOf(value))) continue;
    found.push(match[1]!);
  }
  return found;
}

const STAGE_WORDS = /\b(N1|N2|N3|REM|NREM|non-REM|stage [1-4WR])\b/i;
const QUANTITY = /\d\s*(µV|uV|μV|Hz|%|percent|bpm|mmHg|breaths? a minute|beats? a minute)/i;

/** What in a dream would pass it off as a measurement: a clock time, a stage of sleep, a quantity of the body. */
export function measuresInStory(story: string): string[] {
  const found: string[] = [];
  const clock = /(?<!\d)\d{1,2}:\d{2}(?!\d)/.exec(story);
  if (clock) found.push(clock[0]);
  const stage = STAGE_WORDS.exec(story);
  if (stage) found.push(stage[0]);
  const quantity = QUANTITY.exec(story);
  if (quantity) found.push(quantity[0]);
  return found;
}

export type Rule = 'facts' | 'story';

export interface Gate {
  /** Takes the next piece of an answer, and gives back what may now be shown. */
  push(delta: string): { show: string; strangers: string[] };
  /** The answer is complete: what is left is checked and given back. */
  finish(): { show: string; strangers: string[] };
}

/**
 * Whether the full stop at a place closes a list's marker, "7." at the start of a line: it ends no
 * sentence, and the marker goes with its item, where it is read as a marker and not as a number.
 */
const markerEndsAt = (text: string, at: number): boolean =>
  text[at] === '.' && /^\s*\d+$/.test(text.slice(text.lastIndexOf('\n', at - 1) + 1, at));

/**
 * Lets an answer through one whole sentence, or one whole block of code, at a time, each once it
 * has passed. The first that fails ends it: what has been shown stays shown, and the caller sets the
 * whole answer aside.
 */
export function createGate(allowed: Allowed, rule: Rule = 'facts', names: readonly string[] = []): Gate {
  let held = '';
  let failed = false;
  const check = (piece: string): string[] => {
    if (rule === 'story') return measuresInStory(piece);
    const blocks = piece.split(/(```[\s\S]*?```)/);
    return blocks.flatMap((block) =>
      block.startsWith('```') ? strangersInCode(block.replace(/^```[^\n]*\n?/, ''), allowed) : strangers(block, allowed, names)
    );
  };
  /** The end of the last whole piece in what is held: a sentence, a line, or a closed block of code. */
  const wholeUpTo = (text: string): number => {
    let end = 0;
    let inCode = false;
    for (let i = 0; i < text.length; i += 1) {
      if (text.startsWith('```', i)) {
        inCode = !inCode;
        i += 2;
        if (!inCode) {
          const line = text.indexOf('\n', i);
          if (line === -1) return end;
          end = line + 1;
          i = line;
        }
        continue;
      }
      if (inCode) continue;
      const char = text[i]!;
      if (char === '\n') end = i + 1;
      else if ('.!?'.includes(char) && i + 1 < text.length && /\s/.test(text[i + 1]!) && !markerEndsAt(text, i)) end = i + 1;
    }
    return end;
  };
  const release = (upTo: number) => {
    const piece = held.slice(0, upTo);
    held = held.slice(upTo);
    const found = check(piece);
    if (found.length) failed = true;
    return { show: found.length ? '' : piece, strangers: found };
  };
  return {
    push(delta) {
      if (failed) return { show: '', strangers: [] };
      held += delta;
      return release(wholeUpTo(held));
    },
    finish() {
      if (failed) return { show: '', strangers: [] };
      return release(held.length);
    }
  };
}
