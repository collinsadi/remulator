import { describe, expect, it } from 'vitest';
import { CAST, createNight, deviceById, sizeFor, AS_DESIGNED, type Lens, type NightView } from '@remulator/engine';
import { askedOf } from '../src/learn/askable.ts';
import { lessonLink, lessonLinked } from '../src/learn/address.ts';
import { LESSONS, PARTS, lacking, lessonById, ownNightOf } from '../src/learn/lessons.ts';
import { configOf, firstSetup, lensOf, withSeed, withSleeper, type Setup } from '../src/session/setup.ts';

/** The nights the lessons are tried on: the first sleeper's, with eight numbers; and every sleeper's, with the first number. */
const nights = new Map<string, { view: NightView; lens: Lens }>();
function nightOf(sleeper: string, seed: number): { view: NightView; lens: Lens } {
  const key = `${sleeper} ${seed}`;
  let made = nights.get(key);
  if (!made) {
    const setup = withSeed(withSleeper(firstSetup(), sleeper), seed);
    made = { view: createNight(configOf(setup)), lens: lensOf(setup) };
    nights.set(key, made);
  }
  return made;
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('the lessons', () => {
  it('each have a name of their own, a place in a part, and something to be able to do, to try and to know', () => {
    const ids = LESSONS.map((lesson) => lesson.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LESSONS.map((lesson) => lesson.number)).toEqual([...LESSONS.map((lesson) => lesson.number)].sort((a, b) => a - b));
    for (const lesson of LESSONS) {
      expect(lessonById(lesson.id)).toBe(lesson);
      expect(PARTS[lesson.part], lesson.id).toBeDefined();
      expect(lesson.title.length, lesson.id).toBeGreaterThan(3);
      expect(lesson.can.length, lesson.id).toBeGreaterThanOrEqual(1);
      expect(lesson.can.length, lesson.id).toBeLessThanOrEqual(2);
      expect(lesson.try.length, lesson.id).toBeGreaterThan(40);
      expect(lesson.needs.length, lesson.id).toBeGreaterThanOrEqual(2);
      // The words to know are things that can be asked about.
      expect(lesson.words.length, lesson.id).toBeGreaterThanOrEqual(3);
      for (const word of lesson.words) expect(askedOf(word), `${lesson.id}: ${word}`).not.toBeNull();
    }
    expect(lessonById('nothing')).toBeUndefined();
  });

  it('each have an address of their own, which names that lesson and no other', () => {
    for (const lesson of LESSONS) {
      expect(lessonLink(lesson)).toBe(`#learn=${lesson.id}`);
      expect(lessonLinked(lessonLink(lesson))).toBe(lesson);
    }
    // An address that names a night, or nothing, or a lesson there is not, names no lesson.
    for (const fragment of ['', '#', '#night=1.abc', '#learn=', '#learn=nothing', 'learn=awake'])
      expect(lessonLinked(fragment), fragment).toBeNull();
  });

  it('each land on every one of the first sleeper’s nights: no step that is needed is missing', () => {
    for (const seed of SEEDS) {
      const { view, lens } = nightOf('sam', seed);
      for (const lesson of LESSONS) expect(lacking(lesson, lesson.steps(view, lens)), `${lesson.id}, night ${seed}`).toEqual([]);
    }
  });

  it('land on the nights of every sleeper, or say what the night lacks', () => {
    const lacked: string[] = [];
    for (const member of CAST) {
      const { view, lens } = nightOf(member.id, 7);
      for (const lesson of LESSONS) {
        const missing = lacking(lesson, lesson.steps(view, lens));
        if (missing.length > 0) lacked.push(`${member.id}: ${lesson.id} lacks ${missing.join(', ')}`);
      }
    }
    // What a night lacks is said to the visitor, with a night that has it a press away: here it is a short list, written down.
    expect(lacked).toEqual([]);
  });

  it('go to moments of the night, in the order they come, each with words and a place for the camera', () => {
    for (const seed of [1, 7]) {
      const { view, lens } = nightOf('sam', seed);
      for (const lesson of LESSONS) {
        const steps = lesson.steps(view, lens);
        const where = `${lesson.id}, night ${seed}`;
        expect(steps.length, where).toBeGreaterThanOrEqual(3);
        expect(steps.length, where).toBeLessThanOrEqual(8);
        expect(new Set(steps.map((step) => step.id)).size, where).toBe(steps.length);
        steps.forEach((step, index) => {
          expect(step.time, `${where}, ${step.id}`).toBeGreaterThanOrEqual(0);
          expect(step.time, `${where}, ${step.id}`).toBeLessThan(view.duration);
          if (index > 0) expect(step.time, `${where}, ${step.id}`).toBeGreaterThanOrEqual(steps[index - 1]!.time);
          expect(step.title.length, `${where}, ${step.id}`).toBeGreaterThan(2);
          expect(step.text.length, `${where}, ${step.id}`).toBeGreaterThan(30);
          expect(['bed', 'face', 'shoulder'], `${where}, ${step.id}`).toContain(step.view);
          // What a caption speaks of can be asked about; a device it sets is one of the devices.
          if (step.asks) expect(askedOf(step.asks[0]), `${where}, ${step.id}`).not.toBeNull();
          if (step.with?.device) expect(deviceById(step.with.device).id).toBe(step.with.device);
          // Nothing that is said names a single cell.
          expect(`${step.title} ${step.text} ${step.detail ?? ''}`).not.toMatch(/\bneurons?\b|\bfiring\b/i);
        });
      }
    }
  });

  it('say of a moment what the engine made of it: another night, other numbers, the same words', () => {
    const [one, other] = [nightOf('sam', 1), nightOf('sam', 7)];
    const settled = lessonById('settled-sleep')!;
    const [first, second] = [settled.steps(one.view, one.lens), settled.steps(other.view, other.lens)];
    const spindle = (steps: typeof first) => steps.find((step) => step.id === 'spindle')!;
    expect(spindle(first).text).toBe(spindle(second).text);
    expect(spindle(first).detail).toMatch(/^\d+\.\d Hz for \d\.\d s, \d+ µV at its largest\./);
    expect(spindle(first).detail).not.toBe(spindle(second).detail);
    // The step is where the engine says a spindle is: one begins within a few seconds of it.
    const found = one.view.events({ from: spindle(first).time, to: spindle(first).time + 6 }, ['spindle']);
    expect(found.length).toBeGreaterThan(0);
  });

  it('show a band worn three ways in the same minute, each with how its electrodes touch then', () => {
    const { view, lens } = nightOf('sam', 7);
    const steps = lessonById('contact')!.steps(view, lens);
    const [well, loose, badly] = ['well', 'loose', 'badly'].map((id) => steps.find((step) => step.id === id)!);
    expect(new Set([well!.time, loose!.time, badly!.time]).size).toBe(1);
    expect([well!.with?.worn, loose!.with?.worn, badly!.with?.worn]).toEqual(['well', 'loose', 'badly']);
    for (const step of [well!, loose!, badly!]) expect(step.detail).toMatch(/^TP9 (good|fair|poor|off) \(\d+(\.\d)? [kM]Ω\), /);
    // Worn badly, the electrodes resist more than worn well.
    const kohm = (way: 'well' | 'badly'): number => {
      const fit = {
        size: sizeFor(view.config.sleeper.headCircumferenceCm),
        ...(way === 'well' ? AS_DESIGNED : { heightMm: 12, tiltDeg: 8, turnDeg: 0, tension: 0.12 })
      };
      return view
        .contact({ ...lens, device: 'forehead-4', fit: { ...fit, size: sizeFor(view.config.sleeper.headCircumferenceCm) } }, well!.time)
        .reduce((sum, one) => sum + one.kohm, 0);
    };
    expect(kohm('badly')).toBeGreaterThan(kohm('well'));
  });

  it('ask two questions each, whose answers are among the choices and come with a reason', () => {
    for (const seed of [1, 7]) {
      const { view, lens } = nightOf('sam', seed);
      for (const lesson of LESSONS) {
        const questions = lesson.check(view, lens);
        expect(questions, lesson.id).toHaveLength(2);
        for (const question of questions) {
          const where = `${lesson.id}, night ${seed}: ${question.text}`;
          expect(question.text.length, where).toBeGreaterThan(15);
          expect(question.choices.length, where).toBeGreaterThanOrEqual(2);
          expect(question.choices.length, where).toBeLessThanOrEqual(3);
          expect(new Set(question.choices).size, where).toBe(question.choices.length);
          expect(question.right, where).toBeGreaterThanOrEqual(0);
          expect(question.right, where).toBeLessThan(question.choices.length);
          expect(question.because.length, where).toBeGreaterThan(30);
        }
      }
    }
  });

  it('are taken, where the night on show will not do, in the first sleeper’s ordinary night, with nothing of the visitor’s but the band', () => {
    const visitor: Setup = {
      ...withSeed(withSleeper(firstSetup(), 'kai'), 3),
      deviceId: 'frontal-2',
      wakeEvery: 20,
      signal: true,
      loop: 'up'
    };
    const first = { ...firstSetup(), deviceId: 'frontal-2', fit: visitor.fit };
    expect(ownNightOf(lessonById('rem-sleep')!, visitor)).toEqual(first);
    expect(ownNightOf(null, visitor)).toEqual(first);
  });

  it('read a night’s answers off that night', () => {
    const { view, lens } = nightOf('sam', 7);
    const { stages } = view.timeline();
    const asleep = stages.findIndex((stage) => stage !== 'W');
    const [took] = lessonById('falling-asleep')!.check(view, lens);
    expect(took!.choices[took!.right]).toBe(`${Math.round((asleep * 30) / 60)} min`);
    const [turned] = lessonById('stirring')!.check(view, lens);
    expect(turned!.choices[turned!.right]).toBe(String(view.events({ from: 0, to: view.duration }, ['position-change']).length));
    // Deep sleep comes early and REM sleep late, in this night as in most.
    const [deep, rem] = lessonById('a-night')!.check(view, lens);
    expect(deep!.choices[deep!.right]).toBe('In its first third');
    expect(rem!.choices[rem!.right]).toBe('In its last third');
  });
});
