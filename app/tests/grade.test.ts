import { describe, expect, it } from 'vitest';
import { createNight, type Stage } from '@remulator/engine';
import { STAGES, grade, kappaWords, ruleWords } from '../src/score/grade.ts';
import { configOf, firstSetup } from '../src/session/setup.ts';

const night = createNight(configOf(firstSetup()));
const { stages, rules } = night.timeline();
const every = (say: (truth: Stage, epoch: number) => Stage): Map<number, Stage> =>
  new Map(stages.map((truth, epoch) => [epoch, say(truth, epoch)]));

/** A generator of numbers from 0 to 1 that gives the same numbers every time it is made. */
function draws(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('grading a night scored by hand', () => {
  it('gives a scorer who agrees on every page a kappa of 1, and misses nothing', () => {
    const graded = grade(
      stages,
      rules,
      every((truth) => truth)
    );
    expect(graded.scored).toBe(stages.length);
    expect(graded.agreement).toBe(1);
    expect(graded.kappa).toBe(1);
    expect(graded.missed).toEqual([]);
    for (const stage of STAGES) expect(graded.byStage[stage]).toBe(1);
  });

  it('gives a scorer who picks at random a kappa near 0', () => {
    const next = draws(7);
    const graded = grade(
      stages,
      rules,
      every(() => STAGES[Math.floor(next() * STAGES.length)]!)
    );
    expect(Math.abs(graded.kappa)).toBeLessThan(0.05);
    expect(graded.agreement).toBeGreaterThan(0.1);
    expect(graded.agreement).toBeLessThan(0.3);
  });

  it('gives a scorer who says the same stage of every page a kappa of 0, however often it is right', () => {
    const graded = grade(
      stages,
      rules,
      every(() => 'N2')
    );
    expect(graded.kappa).toBe(0);
    expect(graded.agreement).toBeCloseTo(stages.filter((stage) => stage === 'N2').length / stages.length, 10);
  });

  it('counts what was said for what, and names the rule of each page missed', () => {
    // N1 said as N2 throughout, everything else right.
    const graded = grade(
      stages,
      rules,
      every((truth) => (truth === 'N1' ? 'N2' : truth))
    );
    const n1 = stages.filter((stage) => stage === 'N1').length;
    expect(graded.confusion[STAGES.indexOf('N1')]![STAGES.indexOf('N2')]).toBe(n1);
    expect(graded.missed).toHaveLength(n1);
    expect(graded.byStage.N1).toBe(0);
    for (const miss of graded.missed) {
      expect(miss.truth).toBe('N1');
      expect(miss.said).toBe('N2');
      expect(miss.rule).toBe(rules[miss.epoch]);
      expect(miss.rule).toMatch(/^N1: /);
    }
    expect(graded.kappa).toBeGreaterThan(0.8);
    expect(graded.kappa).toBeLessThan(1);
  });

  it('grades only the pages scored, and says nothing of a stretch with none', () => {
    const some = new Map<number, Stage>([
      [10, stages[10]!],
      [11, stages[11] === 'W' ? 'R' : 'W']
    ]);
    const graded = grade(stages, rules, some);
    expect(graded.scored).toBe(2);
    expect(graded.agreement).toBe(0.5);
    expect(graded.missed.map((miss) => miss.epoch)).toEqual([11]);
    const none = grade(stages, rules, new Map());
    expect(none.scored).toBe(0);
    expect(Number.isNaN(none.kappa)).toBe(true);
    expect(kappaWords(none.kappa)).toBe('nothing scored yet');
  });

  it('says a kappa in the words it is commonly read in', () => {
    expect([0.1, 0.3, 0.5, 0.7, 0.9, -0.1].map(kappaWords)).toEqual([
      'slight',
      'fair',
      'moderate',
      'substantial',
      'almost perfect',
      'less than chance'
    ]);
  });

  it('gives each rule without the stage it begins with, to follow the stage it scored', () => {
    for (const rule of new Set(rules)) {
      const words = ruleWords(rule);
      expect(words, rule).toMatch(/^[a-z]/);
      expect(rule.endsWith(words), rule).toBe(true);
    }
    expect(ruleWords('Something else')).toBe('Something else');
  });
});
