// A species the engine makes sleepers of, as a laboratory records and scores it: how long an epoch
// is; its stages in the order of their numbers, each with its name, its plain words, the key that
// scores a page as it by hand and the colour it is drawn in; the order a hypnogram draws them in;
// where the rules that give them are stated; the shortest beat of the heart a reader takes as it is;
// the frame of a recording; and what a sleeper of it can do. People are the first species and a
// laboratory rat the second. Whatever reads an epoch's length or a stage's name takes it from here.

/** One stage a species is scored in. */
export interface SpeciesStage {
  /** Its name, as files, tables and the interface give it. */
  readonly name: string;
  /** What it is, in plain words. */
  readonly plain: string;
  /** The key that scores a page as this stage, by hand. */
  readonly key: string;
  /** The colour it is drawn in: the interface's token `--color-stage-<colour>`. */
  readonly colour: string;
}

export interface Species {
  readonly id: 'people' | 'rat';
  /** Seconds in an epoch of scoring. */
  readonly epoch: number;
  /** The stages, in the order of their numbers. */
  readonly stages: readonly SpeciesStage[];
  /** The stages' names as a hypnogram's rows, from the top. */
  readonly rows: readonly string[];
  /** Where the rules that give the stages are stated: a page of the repository. */
  readonly rules: string;
  /**
   * The shortest time between two beats of the heart that a reader takes as it is, in seconds. A
   * guard, not a claim about the body: a beat read wrongly gives no rate past what the heart can do.
   */
  readonly shortestBeat: number;
  /**
   * What a recording is counted from, and how many hours it runs. People's runs from lights-out to
   * the alarm, as long as the time in bed (null); a rat's from lights-on, for a day.
   */
  readonly frame: { readonly from: 'lights-out' | 'lights-on'; readonly hours: number | null };
  /** What a sleeper of it can do: dream, and be fitted with a band. */
  readonly can: { readonly dream: boolean; readonly band: boolean };
}

export const PEOPLE = {
  id: 'people',
  epoch: 30,
  stages: [
    { name: 'W', plain: 'Awake', key: 'w', colour: 'wake' },
    { name: 'N1', plain: 'Light sleep', key: '1', colour: 'n1' },
    { name: 'N2', plain: 'Settled sleep', key: '2', colour: 'n2' },
    { name: 'N3', plain: 'Deep sleep', key: '3', colour: 'n3' },
    { name: 'R', plain: 'REM sleep', key: 'r', colour: 'rem' }
  ],
  rows: ['W', 'R', 'N1', 'N2', 'N3'],
  rules: 'docs/science/scoring-rules.md',
  shortestBeat: 0.3,
  frame: { from: 'lights-out', hours: null },
  can: { dream: true, band: true }
} as const satisfies Species;

export const RAT = {
  id: 'rat',
  epoch: 4,
  stages: [
    { name: 'W', plain: 'Awake', key: 'w', colour: 'wake' },
    { name: 'NREM', plain: 'NREM sleep', key: 'n', colour: 'n2' },
    { name: 'REM', plain: 'REM sleep', key: 'r', colour: 'rem' }
  ],
  rows: ['W', 'REM', 'NREM'],
  rules: 'docs/science/rat.md',
  shortestBeat: 0.1,
  frame: { from: 'lights-on', hours: 24 },
  can: { dream: false, band: false }
} as const satisfies Species;

export const SPECIES = [PEOPLE, RAT] as const;

/** The names of a list of stages, in its order. */
export type StageNames<T extends readonly SpeciesStage[]> = {
  readonly [K in keyof T]: T[K] extends SpeciesStage ? T[K]['name'] : never;
};

/** The names of a list of stages, in its order, typed as the list is. */
export const stageNames = <T extends readonly SpeciesStage[]>(stages: T): StageNames<T> =>
  stages.map((stage) => stage.name) as unknown as StageNames<T>;

/** Each stage's number, by its name. */
export type StageNumbers<T extends readonly SpeciesStage[]> = {
  readonly [K in keyof T & `${number}` as T[K] extends SpeciesStage ? T[K]['name'] : never]: K extends `${infer N extends number}`
    ? N
    : never;
};

/** Each stage's number, by its name: its place in the list. */
export const stageNumbers = <T extends readonly SpeciesStage[]>(stages: T): StageNumbers<T> =>
  Object.fromEntries(stages.map((stage, at) => [stage.name, at])) as unknown as StageNumbers<T>;
