// Real or Remulator: pages of 30 seconds in pairs, each pair of one stage. One page was recorded in a
// sleep laboratory; the engine made the other, through its copy of the same laboratory. Which is real
// is said once the visitor has chosen. What was chosen is counted in this browser, and nowhere else.

import { AS_DESIGNED, castMember, PEOPLE, stageNames, type Lens, type NightConfig, type Stage } from '@remulator/engine';

export const STAGES: readonly Stage[] = stageNames(PEOPLE.stages);

/** The real pages as the site is sent them: what they are, where they come from, and the samples of each. */
export interface Excerpts {
  source: { name: string; accession: string; version: string; doi: string; url: string; licence: string };
  /** Whose night it was, as the dataset says. */
  night: { id: string; age: number; sex: string };
  rate: number;
  seconds: number;
  channels: readonly string[];
  /** The filters each channel was taken through, in words. */
  filters: string;
  epochs: readonly { stage: Stage; epoch: number }[];
  /** For each epoch, the samples of each channel in microvolts, in the order of `channels`. */
  samples: readonly (readonly Float32Array[])[];
}

const text = (value: unknown, what: string): string => {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError(`The real pages say nothing of ${what}.`);
  return value;
};

/** The real pages from their two files: the description and the samples. Anything else is refused. */
export function excerptsOf(described: unknown, bytes: ArrayBuffer): Excerpts {
  if (typeof described !== 'object' || described === null) throw new TypeError('The real pages are not described.');
  const kept = described as Record<string, unknown>;
  const source = kept.source as Record<string, unknown> | undefined;
  const night = kept.night as Record<string, unknown> | undefined;
  if (!source || !night) throw new TypeError('The real pages do not say where they come from.');
  if (!Number.isInteger(night.age)) throw new TypeError('The real pages do not say how old their sleeper was.');
  const rate = kept.rate;
  const seconds = kept.seconds;
  const step = kept.microvoltsPerStep;
  const channels = kept.channels;
  const epochs = kept.epochs;
  if (!Number.isInteger(rate) || !Number.isInteger(seconds) || typeof step !== 'number' || !(step > 0))
    throw new TypeError('The real pages do not say how they were sampled.');
  if (!Array.isArray(channels) || channels.length === 0 || !channels.every((one) => typeof one === 'string'))
    throw new TypeError('The real pages do not name their channels.');
  if (!Array.isArray(epochs) || epochs.length === 0) throw new TypeError('The real pages hold no epochs.');
  const listed = epochs.map((one: unknown) => {
    const { stage, epoch } = (one ?? {}) as Record<string, unknown>;
    if (!STAGES.includes(stage as Stage) || !Number.isInteger(epoch)) throw new TypeError('A real page has no stage.');
    return { stage: stage as Stage, epoch: epoch as number };
  });
  const perChannel = (rate as number) * (seconds as number);
  if (bytes.byteLength !== listed.length * channels.length * perChannel * 2)
    throw new TypeError('The real pages hold another number of samples than they say.');
  const view = new DataView(bytes);
  const samples = listed.map((_, row) =>
    channels.map((__, column) => {
      const out = new Float32Array(perChannel);
      const at = (row * channels.length + column) * perChannel * 2;
      for (let i = 0; i < perChannel; i += 1) out[i] = view.getInt16(at + i * 2, true) * (step as number);
      return out;
    })
  );
  return {
    source: {
      name: text(source.name, 'the dataset'),
      accession: text(source.accession, 'the dataset'),
      version: text(source.version, 'the version'),
      doi: text(source.doi, 'the DOI'),
      url: text(source.url, 'the address'),
      licence: text(source.licence, 'the licence')
    },
    night: { id: text(night.id, 'the night'), age: night.age as number, sex: text(night.sex, 'the sleeper') },
    rate: rate as number,
    seconds: seconds as number,
    channels: channels as string[],
    filters: text(kept.filters, 'the filters'),
    epochs: listed,
    samples
  };
}

/** Fetches the real pages, which lie beside the page itself. */
export async function fetchExcerpts(url = new URL('epochs.json', document.baseURI).href): Promise<Excerpts> {
  const first = await fetch(url);
  if (!first.ok) throw new Error('The real pages could not be fetched.');
  const described = (await first.json()) as Record<string, unknown>;
  const answer = await fetch(new URL(text(described.file, 'the file of samples'), url));
  if (!answer.ok) throw new Error('The real pages could not be fetched.');
  return excerptsOf(described, await answer.arrayBuffer());
}

/** The engine's sleeper: of the real one's age and sex. */
export const MADE_SLEEPER = 'maya';
export const MADE_SEED = 7;
/** The engine's copy of the laboratory the real night was recorded in. */
export const MADE_DEVICE = 'psg-m1';

/** The engine's night: an ordinary night in bed from 23:00 to 07:00, in a quiet, dark room, as a laboratory is. */
export function madeConfig(): NightConfig {
  return {
    seed: MADE_SEED,
    sleeper: castMember(MADE_SLEEPER).profile,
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
}

/** How the engine's night is listened to: its laboratory, the electrodes glued on as they are meant to be. */
export function madeLens(config: NightConfig): Lens {
  return { device: MADE_DEVICE, fit: AS_DESIGNED, room: config.night.room };
}

/** A whole number from 0 up to, and not with, `n`. */
export type Draw = (n: number) => number;

/** The browser's own randomness: no two visitors see the pairs in one order. */
export const draw: Draw = (n) => {
  const one = new Uint32Array(1);
  crypto.getRandomValues(one);
  return one[0]! % n;
};

/** The real pages in an order of their own: each comes once before any comes again. */
export function dealt(count: number, random: Draw): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = random(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** A pair: one real page and one of the engine's, of one stage, and which is shown first. */
export interface Pair {
  stage: Stage;
  /** The real page, by its place among the excerpts. */
  real: number;
  /** The engine's page, by its place in its night, counted from 0. */
  made: number;
  /** True where the real page is the first of the two. */
  realFirst: boolean;
}

/**
 * The engine's page for a real one: of the same stage, never the night's first or last, and none shown before
 * while another is left. Null where the engine's night has none of that stage.
 */
export function pairOf(stage: Stage, real: number, stages: readonly Stage[], shown: ReadonlySet<number>, random: Draw): Pair | null {
  const all = stages.flatMap((one, page) => (one === stage && page > 0 && page < stages.length - 1 ? [page] : []));
  if (all.length === 0) return null;
  const fresh = all.filter((page) => !shown.has(page));
  const from = fresh.length > 0 ? fresh : all;
  return { stage, real, made: from[random(from.length)]!, realFirst: random(2) === 0 };
}

/** A pair once chosen, as the count keeps it. */
export interface Told {
  /** When, as the browser's clock read it: milliseconds since 1970. */
  at: number;
  stage: Stage;
  /** True where the real page was the one chosen. */
  right: boolean;
}

const TALLY_KEY = 'remulator:real';
/** How many pairs are kept: the most recent. */
const KEPT = 1000;

/** The pairs chosen so far in this browser, the most recent first. */
export function keptTold(): Told[] {
  try {
    const kept = JSON.parse(localStorage.getItem(TALLY_KEY) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.filter(
      (one): one is Told =>
        typeof one === 'object' &&
        one !== null &&
        typeof (one as Told).at === 'number' &&
        STAGES.includes((one as Told).stage) &&
        typeof (one as Told).right === 'boolean'
    );
  } catch {
    return [];
  }
}

/** Adds a pair chosen to the count. */
export function keepTold(one: Told): void {
  try {
    localStorage.setItem(TALLY_KEY, JSON.stringify([one, ...keptTold()].slice(0, KEPT)));
  } catch {
    // Nothing to keep it in: the count lasts as long as the page.
  }
}

/** Starts the count again. */
export function forgetTold(): void {
  try {
    localStorage.removeItem(TALLY_KEY);
  } catch {
    // Nothing was kept.
  }
}

export interface Tally {
  pairs: number;
  /** How many times the real page was the one chosen. */
  right: number;
  byStage: Record<Stage, { pairs: number; right: number }>;
}

export function tallyOf(told: readonly Told[]): Tally {
  const byStage = Object.fromEntries(STAGES.map((stage) => [stage, { pairs: 0, right: 0 }])) as Tally['byStage'];
  for (const one of told) {
    byStage[one.stage].pairs += 1;
    if (one.right) byStage[one.stage].right += 1;
  }
  return { pairs: told.length, right: told.filter((one) => one.right).length, byStage };
}

/** How likely a coin, tossed once a pair, is to pick the real page `right` times or more in `pairs`. */
export function atLeastByChance(right: number, pairs: number): number {
  // The binomial's upper tail at one half, summed in logarithms of the counts so that long runs stay exact enough.
  let total = 0;
  for (let k = Math.max(0, right); k <= pairs; k += 1) total += Math.exp(logChoose(pairs, k) - pairs * Math.LN2);
  return Math.min(1, total);
}

function logChoose(n: number, k: number): number {
  let sum = 0;
  for (let i = 1; i <= k; i += 1) sum += Math.log(n - k + i) - Math.log(i);
  return sum;
}

/** How few pairs make a count worth weighing against a coin. */
export const WEIGHED_FROM = 10;

/** The count, in words. */
export function tallyWords({ pairs, right }: Tally): string {
  if (pairs === 0) return 'No pairs yet.';
  const share = `The real page chosen in ${right} of ${pairs} ${pairs === 1 ? 'pair' : 'pairs'}.`;
  if (pairs < WEIGHED_FROM) return `${share} A coin would choose it about half the time.`;
  if (atLeastByChance(right, pairs) < 0.05) return `${share} More often than a coin would: something gives the engine away.`;
  if (atLeastByChance(pairs - right, pairs) < 0.05) return `${share} Less often than a coin would: the engine’s page looked the more real.`;
  return `${share} About as often as a coin would.`;
}
