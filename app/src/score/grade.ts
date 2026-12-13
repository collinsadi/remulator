// Grading pages of a night scored by hand against the stages the engine's own rules gave them:
// how much agrees, Cohen's kappa, a table of what was said for what, and each page that differs,
// with the rule that scored it. One grading, for Score and for the lessons' checks.

import { PEOPLE, stageNames, type Stage } from '@remulator/engine';

/** The five stages, in the order a table lists them. */
export const STAGES: readonly Stage[] = stageNames(PEOPLE.stages);

/** A page scored otherwise than the engine scored it. */
export interface Miss {
  epoch: number;
  /** The stage the engine gave it. */
  truth: Stage;
  /** The stage it was given by hand. */
  said: Stage;
  /** The rule that gave it the engine's stage. */
  rule: string;
}

export interface Grade {
  /** How many pages were scored. */
  scored: number;
  /** The share of them scored as the engine scored them, from 0 to 1: NaN where none was scored. */
  agreement: number;
  /** Cohen's kappa: agreement beyond what chance gives, 1 where every page agrees and about 0 for chance. NaN where none was scored. */
  kappa: number;
  /** How many pages of each stage (rows, the engine's) were given each stage (columns, by hand), both in the order of STAGES. */
  confusion: number[][];
  /** For each stage, the share of its pages that were given it by hand: NaN where none of the pages scored was of it. */
  byStage: Record<Stage, number>;
  /** The pages that differ, in order. */
  missed: Miss[];
}

/**
 * Grades what was said of some pages against the stages of a night. `said` gives a page's stage by
 * its number; a page not in it was not scored, and is left out.
 */
export function grade(stages: readonly Stage[], rules: readonly string[], said: ReadonlyMap<number, Stage>): Grade {
  const at = (stage: Stage): number => STAGES.indexOf(stage);
  const confusion = STAGES.map(() => STAGES.map(() => 0));
  const missed: Miss[] = [];
  let agreed = 0;
  for (const [epoch, stage] of [...said].sort((a, b) => a[0] - b[0])) {
    const truth = stages[epoch];
    if (truth === undefined || at(stage) < 0) continue;
    confusion[at(truth)]![at(stage)]! += 1;
    if (truth === stage) agreed += 1;
    else missed.push({ epoch, truth, said: stage, rule: rules[epoch] ?? '' });
  }
  const scored = confusion.flat().reduce((sum, one) => sum + one, 0);
  const row = (k: number): number => confusion[k]!.reduce((sum, one) => sum + one, 0);
  const column = (k: number): number => confusion.reduce((sum, one) => sum + one[k]!, 0);
  const observed = scored > 0 ? agreed / scored : NaN;
  const chance = scored > 0 ? STAGES.reduce((sum, _, k) => sum + (row(k) / scored) * (column(k) / scored), 0) : NaN;
  // Where chance alone would agree on every page (one stage, said of every page), kappa says only whether all agree.
  const kappa = scored === 0 ? NaN : chance >= 1 ? (observed === 1 ? 1 : 0) : (observed - chance) / (1 - chance);
  const byStage = Object.fromEntries(STAGES.map((stage, k) => [stage, row(k) > 0 ? confusion[k]![k]! / row(k) : NaN])) as Record<
    Stage,
    number
  >;
  return { scored, agreement: observed, kappa, confusion, byStage, missed };
}

/** Kappa in words, as it is commonly read (Landis and Koch, 1977). */
export function kappaWords(kappa: number): string {
  if (Number.isNaN(kappa)) return 'nothing scored yet';
  if (kappa < 0) return 'less than chance';
  if (kappa <= 0.2) return 'slight';
  if (kappa <= 0.4) return 'fair';
  if (kappa <= 0.6) return 'moderate';
  if (kappa <= 0.8) return 'substantial';
  return 'almost perfect';
}

/** A rule that scored a page, without the stage it begins with: what is said after "The engine scored it N2:". */
export function ruleWords(rule: string): string {
  return rule.replace(/^(W|N1|N2|N3|R): /, '');
}
