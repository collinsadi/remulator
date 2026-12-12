// Score's own grade of what the visitor scored, as the graded sheet gives it: how much agrees,
// Cohen's kappa in numbers and in words, a table of what was said for what, and each page scored
// otherwise, with the rule that scored it. The Copilot explains a grade; it never makes one.

import { STAGES, kappaWords, ruleWords } from '../../score/grade.ts';
import { clockText } from '../../traces/layout.ts';
import type { ToolHandler } from '../loop.ts';
import type { World } from '../tutor.ts';
import { EPOCH, closed, refuse, result } from './shape.ts';

const LISTED = 20;
/** A share as the graded sheet writes it: "87 %". */
const percent = (share: number): string => (Number.isNaN(share) ? '–' : `${Math.round(share * 100)} %`);

export function gradingTool(world: World): ToolHandler {
  return {
    reads: true,
    spec: {
      name: 'grading_summary',
      description:
        'Score’s own grade of the stretch the visitor last graded on this night: the pages scored, the share that agrees with the engine, Cohen’s kappa in numbers and words, what was said for each stage, and each page scored otherwise with the rule that scored it; and the stretches graded before.',
      input: closed({})
    },
    run() {
      const graded = world.graded();
      const past = world.past();
      if (!graded && past.length === 0) return refuse('Nothing has been graded yet: the visitor grades a stretch in Score first.');
      return result({
        ...(graded
          ? {
              pages: graded.scored,
              agree: percent(graded.agreement),
              kappa: graded.kappa.toFixed(2),
              kappa_in_words: kappaWords(graded.kappa),
              by_stage: STAGES.map((stage, k) => ({
                stage,
                pages: graded.confusion[k]!.reduce((sum, one) => sum + one, 0),
                agree: percent(graded.byStage[stage])
              })).filter((one) => one.pages > 0),
              said_for: { rows: 'the engine’s stage', columns: STAGES.join(', '), table: graded.confusion },
              otherwise: {
                count: graded.missed.length,
                listed: Math.min(LISTED, graded.missed.length),
                pages: graded.missed.slice(0, LISTED).map((miss) => ({
                  page: miss.epoch + 1,
                  at: clockText(world.lightsOut(), miss.epoch * EPOCH),
                  engine: miss.truth,
                  said: miss.said,
                  rule: ruleWords(miss.rule)
                }))
              }
            }
          : { graded_here: 'nothing on this night yet' }),
        before: {
          count: past.length,
          listed: Math.min(5, past.length),
          grades: past
            .slice(0, 5)
            .map((one) => ({ night: one.night, pages: one.pages, agree: percent(one.agreement), kappa: one.kappa.toFixed(2) }))
        }
      });
    }
  };
}
