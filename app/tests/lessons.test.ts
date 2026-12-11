import { describe, expect, it } from 'vitest';
import {
  CAST,
  CONDITION_IDS,
  GROUP_IDS,
  SUBSTANCE_IDS,
  createNight,
  deviceById,
  sizeFor,
  AS_DESIGNED,
  type Lens,
  type NightView
} from '@remulator/engine';
import { askedOf } from '../src/learn/askable.ts';
import { lessonLink, lessonLinked } from '../src/learn/address.ts';
import { LESSONS, PARTS, lacking, lessonById, ownNightOf, type Lesson } from '../src/learn/lessons.ts';
import { configOf, firstSetup, hoursInBed, lensOf, withSeed, withSleeper, type Setup } from '../src/session/setup.ts';
import { NOT_A_DIAGNOSIS } from '../src/sheets/given.ts';

/**
 * The nights the lessons are tried on: the first sleeper's, with eight numbers; and every sleeper's,
 * with the first number. A lesson with a night of its own is taken in that night, and tried on it.
 */
const nights = new Map<string, { view: NightView; lens: Lens }>();
function made(key: string, setup: () => Setup): { view: NightView; lens: Lens } {
  let night = nights.get(key);
  if (!night) {
    const one = setup();
    night = { view: createNight(configOf(one)), lens: lensOf(one) };
    nights.set(key, night);
  }
  return night;
}
const nightOf = (sleeper: string, seed: number) => made(`${sleeper} ${seed}`, () => withSeed(withSleeper(firstSetup(), sleeper), seed));
const ownNight = (lesson: Lesson) => made(`own ${lesson.id}`, () => ownNightOf(lesson, firstSetup()));
/** The night a lesson is taken in, for a number: its own, whatever the number, where it has one. */
const takenIn = (lesson: Lesson, seed: number) => (lesson.night ? ownNight(lesson) : nightOf('sam', seed));
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** The lessons taken over the visitor's own night. */
const OVER_ANY = LESSONS.filter((lesson) => !lesson.night);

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

  it('each land on every one of the first sleeper’s nights, or on their own: no step that is needed is missing', () => {
    for (const seed of SEEDS) {
      const { view, lens } = nightOf('sam', seed);
      for (const lesson of OVER_ANY) expect(lacking(lesson, lesson.steps(view, lens)), `${lesson.id}, night ${seed}`).toEqual([]);
    }
    for (const lesson of LESSONS.filter((one) => one.night)) {
      const { view, lens } = ownNight(lesson);
      expect(lacking(lesson, lesson.steps(view, lens)), `${lesson.id}, its own night`).toEqual([]);
    }
  });

  it('land on the nights of every sleeper, or say what the night lacks', () => {
    const lacked: string[] = [];
    for (const member of CAST) {
      const { view, lens } = nightOf(member.id, 7);
      for (const lesson of OVER_ANY) {
        const missing = lacking(lesson, lesson.steps(view, lens));
        if (missing.length > 0) lacked.push(`${member.id}: ${lesson.id} lacks ${missing.join(', ')}`);
      }
    }
    // What a night lacks is said to the visitor, with a night that has it a press away: here it is a short list, written down.
    expect(lacked).toEqual([]);
  });

  it('go to moments of the night, in the order they come, each with words and a place for the camera', () => {
    for (const seed of [1, 7]) {
      for (const lesson of LESSONS) {
        const { view, lens } = takenIn(lesson, seed);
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
      for (const lesson of LESSONS) {
        const { view, lens } = takenIn(lesson, seed);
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

describe('the lessons on dreams', () => {
  const stageOf = (view: NightView, second: number) => view.timeline().stages[Math.floor(second / 30)];

  it('are taken in a night of their own only where an ordinary night lacks what they show: the first sleeper’s, so changed', () => {
    const visitor: Setup = { ...withSeed(withSleeper(firstSetup(), 'kai'), 3), deviceId: 'frontal-2', wakeEvery: 20, loop: 'up' };
    // The sleeper is asked to signal, and is readier than most to know a dream for what it is.
    const lucid = ownNightOf(lessonById('lucid-signal')!, visitor);
    expect(lucid.signal).toBe(true);
    expect(lucid.profile.lucidFrequency).toBeGreaterThan(firstSetup().profile.lucidFrequency);
    expect({ ...lucid, profile: { ...lucid.profile, lucidFrequency: 0 } }).toEqual({
      ...ownNightOf(null, visitor),
      profile: { ...firstSetup().profile, lucidFrequency: 0 },
      signal: true
    });
    // A soft sound every eight minutes, from three quarters of an hour after lights out until twenty minutes before the alarm.
    const cued = ownNightOf(lessonById('a-cue')!, visitor);
    const end = hoursInBed(cued.night) * 3600 - 20 * 60;
    expect(cued.events.length).toBe(Math.floor((end - 45 * 60) / 480) + 1);
    cued.events.forEach((event, index) => expect(event).toEqual({ kind: 'sound', at: 45 * 60 + index * 480, loudnessDb: 40 }));
    expect({ ...cued, events: [] }).toEqual(ownNightOf(null, visitor));
    // The lesson on where dreams are is taken over the visitor's own night.
    expect(lessonById('where-dreams-are')!.night).toBeUndefined();
  });

  it('find a dream where the engine put one, in REM sleep and in settled sleep, and none where it put none', () => {
    const lesson = lessonById('where-dreams-are')!;
    for (const seed of [1, 7]) {
      const { view, lens } = nightOf('sam', seed);
      const steps = lesson.steps(view, lens);
      const at = (id: string): number => steps.find((step) => step.id === id)!.time;
      expect([stageOf(view, at('rem-dream')), view.dream(at('rem-dream')).experience], `night ${seed}`).toEqual(['R', 'recalled']);
      expect([stageOf(view, at('nrem-dream')), view.dream(at('nrem-dream')).experience], `night ${seed}`).toEqual(['N2', 'recalled']);
      expect(view.dream(at('no-dream')).experience, `night ${seed}`).toBe('none');
      // The same dream is then seen through a band on the forehead, which has nothing at the back of the head.
      expect(steps.find((step) => step.id === 'band')).toMatchObject({ time: at('rem-dream'), with: { device: 'forehead-4' } });
    }
    // What is said of REM sleep is this night's own share.
    const { view, lens } = nightOf('sam', 7);
    expect(lesson.check(view, lens)[0]!.because).toMatch(/In this night, \d+ % of REM sleep held a dream/);
  });

  it('show the signal of a lucid dream where the engine made it, and in no ordinary night', () => {
    const lesson = lessonById('lucid-signal')!;
    const { view, lens } = ownNight(lesson);
    const steps = lesson.steps(view, lens);
    const at = (id: string): number => steps.find((step) => step.id === id)!.time;
    // The step is at the second the dream turns lucid.
    expect([view.dream(at('lucid') - 1).lucid, view.dream(at('lucid')).lucid]).toEqual([false, true]);
    // The signal is on the page of ten seconds the step opens: turns of the eyes on purpose, in the lucid dream.
    const signal = view
      .events({ from: at('signal'), to: at('signal') + 14 }, ['eye-movement'])
      .filter((event) => event.values.kind === 3 && view.dream(event.start).lucid);
    expect(signal.length).toBeGreaterThanOrEqual(4);
    expect(steps.find((step) => step.id === 'signal')!.with).toEqual({ compare: true, pageSeconds: 10 });
    // The first sleeper's ordinary night has no lucid dream to show.
    const plain = nightOf('sam', 7);
    expect(lesson.steps(plain.view, plain.lens)).toEqual([]);
  });

  it('take a sound into a dream where the engine did, and count what the night’s sounds did', () => {
    const lesson = lessonById('a-cue')!;
    const { view, lens } = ownNight(lesson);
    const steps = lesson.steps(view, lens);
    const step = (id: string) => steps.find((one) => one.id === id)!;
    const sound = (id: string) => view.events({ from: step(id).time, to: step(id).time + 30 }, ['cue'])[0]!;
    // The sound of the step in REM sleep is taken into the dream there; the one in deep sleep stirs nothing.
    expect([stageOf(view, sound('into-dream').start), view.dream(sound('into-dream').start).cued]).toEqual(['R', true]);
    expect([stageOf(view, sound('unstirred').start), sound('unstirred').values.outcome]).toEqual(['N3', 0]);
    expect(sound('k-complex').values.outcome).toBe(1);
    const all = view.events({ from: 0, to: view.duration }, ['cue']);
    expect(lesson.check(view, lens)[0]!.because).toMatch(
      new RegExp(`^How deep the sleep was, and chance besides\\. Of ${all.length} sounds, `)
    );
    expect(lesson.check(view, lens)[1]!.because).toMatch(
      /^No: only what the sleeper says on waking tells it\. In this night [1-9]\d* of the sounds came into a dream/
    );
  });
});

describe('the lessons on breathing, conditions and substances', () => {
  const given = LESSONS.filter((lesson) => lesson.part === 'given');

  it('give every condition and every thing taken a lesson, in the first sleeper’s night with that and nothing else', () => {
    const [conditions, taken] = [new Set<string>(), new Set<string>()];
    for (const lesson of given) {
      const night = ownNightOf(lesson, firstSetup());
      expect(night.substances.length, lesson.id).toBeLessThanOrEqual(1);
      // Something taken for insomnia is taken by a sleeper who has it.
      if (night.substances.length === 1) {
        taken.add(night.substances[0]!.id);
        for (const condition of night.conditions) expect(condition.id, lesson.id).toBe('insomnia');
      } else {
        expect(night.conditions, lesson.id).toHaveLength(1);
        conditions.add(night.conditions[0]!.id);
      }
      expect({ ...night, conditions: [], substances: [] }, lesson.id).toEqual(firstSetup());
    }
    expect([...conditions].sort()).toEqual([...CONDITION_IDS].sort());
    expect([...taken].sort()).toEqual([...SUBSTANCE_IDS].sort());
  });

  it('say at lights out what the night was given, and, where it names a condition, that this is no diagnosis', () => {
    for (const lesson of given) {
      const { view, lens } = ownNight(lesson);
      const [first] = lesson.steps(view, lens);
      expect(first!.id, lesson.id).toBe('lights-out');
      expect(first!.time, lesson.id).toBeLessThan(30);
      if (view.config.conditions.length > 0) expect(first!.detail, lesson.id).toContain(NOT_A_DIAGNOSIS);
    }
  });
});

describe('the lesson on scoring', () => {
  it('ends by asking for twelve pages to be scored, from four before sleep, and goes to the first, the middle and the last', () => {
    const lesson = lessonById('score-a-stretch')!;
    for (const seed of [1, 7]) {
      const { view, lens } = nightOf('sam', seed);
      const { stages } = view.timeline();
      const asleep = stages.findIndex((stage) => stage !== 'W');
      const stretch = lesson.score!(view);
      expect(stretch, `night ${seed}`).toEqual({ from: asleep - 4, to: asleep + 8 });
      // Wake and sleep are both among them.
      const scored = stages.slice(stretch.from, stretch.to);
      expect(scored.includes('W') && scored.some((stage) => stage !== 'W'), `night ${seed}`).toBe(true);
      expect(lesson.steps(view, lens).map((step) => step.time / 30)).toEqual([stretch.from, stretch.from + 6, stretch.to - 1]);
    }
    // Only it asks for pages to be scored.
    expect(LESSONS.filter((one) => one.score).map((one) => one.id)).toEqual(['score-a-stretch']);
  });
});

describe('the lessons on how sleep is switched', () => {
  it('give every group a lesson, in the first sleeper’s night with that group turned down or up and nothing else', () => {
    const turned: string[] = [];
    for (const lesson of LESSONS.filter((one) => one.part === 'switch')) {
      const night = ownNightOf(lesson, firstSetup());
      const groups = Object.entries(night.groups);
      expect(groups, lesson.id).toHaveLength(1);
      expect(groups[0]![1], lesson.id).not.toBe(1);
      turned.push(groups[0]![0]);
      expect({ ...night, groups: {} }, lesson.id).toEqual(firstSetup());
      // Its first step says where the group stands, and that the board is a teaching model.
      const { view, lens } = ownNight(lesson);
      expect(lesson.steps(view, lens)[0]!.detail, lesson.id).toMatch(/^[A-Z][^:]+: [a-z].*\. A teaching model\./);
    }
    expect(turned.sort()).toEqual([...GROUP_IDS].sort());
  });
});
