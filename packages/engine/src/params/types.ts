// Every number that shapes a signal is a parameter, kept in this folder and nowhere else.
// Each says what it is, where it came from, and whether that source was read.

export interface ParameterSource {
  /** The paper, table or page. */
  citation: string;
  /** Where in it: a table, a figure, a page. */
  where: string;
  url: string;
  /** True only if the source itself was opened and the number found in it. */
  read: boolean;
}

export interface Parameter {
  /** A stable name, as "spindle.density.n2". */
  id: string;
  /** The value, or the low and high ends of a range that is simulated across sleepers. */
  value: number | readonly [number, number];
  unit: string;
  /** What it does to the night, in one sentence. */
  does: string;
  source: ParameterSource;
}
