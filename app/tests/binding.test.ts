import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { breathFullness } from '@remulator/engine';
import type { BodyState } from '@remulator/engine';
import { AWAKE, DRAWN_IN, LOOK, OPEN_LIDS, sameShown, shownFor } from '../src/stage/binding.ts';

const awake: BodyState = {
  stage: 'W',
  eyesOpen: 1,
  gaze: { left: [0, 0], right: [0, 0] },
  chest: { phase: 0, depth: 0.5, full: 0 },
  abdomen: { phase: 0, depth: 0.5, full: 0 },
  airflow: 0,
  mouthOpen: 0,
  snoring: 0,
  jawClench: 0,
  browTension: 0.15,
  facialTwitch: 0,
  limbMovement: 0,
  skinFlush: 0,
  cueLight: 0,
  mask: false,
  position: 'upright',
  head: [0, 0, 0]
};

describe('what a sleeper is told for what the body is doing', () => {
  it('closes the eyes as far as the engine has them closed, and makes each face the engine names', () => {
    expect(shownFor(awake).faces).toEqual({
      eyes_closed: 0,
      lids_up: OPEN_LIDS,
      lids_down: 0,
      mouth_open: 0,
      brow_tension: 0.15,
      jaw_clench: 0,
      twitch: 0
    });
    const asleep = shownFor({ ...awake, eyesOpen: 0, mouthOpen: 0.4, browTension: 0, jawClench: 1, facialTwitch: 0.5 });
    expect(asleep.faces).toMatchObject({ eyes_closed: 1, mouth_open: 0.4, jaw_clench: 1, twitch: 0.5 });
    // Half-way through a blink the lids are half-way down.
    expect(shownFor({ ...awake, eyesOpen: 0.5 }).faces.eyes_closed).toBe(0.5);
    // Nothing is made further than it can be.
    const beyond = shownFor({ ...awake, eyesOpen: 1.4, mouthOpen: 3, jawClench: -1 }).faces;
    expect([beyond.eyes_closed, beyond.mouth_open, beyond.jaw_clench]).toEqual([0, 1, 0]);
  });

  it("turns the eyes where the engine has them, which names the sleeper's right and this names the left", () => {
    const looking = shownFor({ ...awake, gaze: { left: [20, 6], right: [20, 6] } });
    expect(looking.gaze).toEqual([-20, 6]);
    // The two eyes are told as one.
    expect(shownFor({ ...awake, gaze: { left: [10, 0], right: [20, 4] } }).gaze).toEqual([-15, 2]);
  });

  it('lets an open lid follow the eye up and down, and a closed one stay where it is', () => {
    // An eye that looks straight ahead has its lid lifted clear of the iris: from there the lid goes up with the eye, all the way.
    const up = shownFor({ ...awake, gaze: { left: [0, 15], right: [0, 15] } }).faces;
    expect(up.lids_up).toBeCloseTo(OPEN_LIDS + (1 - OPEN_LIDS) / 2);
    expect(up.lids_down).toBe(0);
    expect(shownFor({ ...awake, gaze: { left: [0, 60], right: [0, 60] } }).faces.lids_up).toBe(1);
    // And down with it: half way down the lift is half undone, and all the way down it is the look-down face alone.
    const lower = shownFor({ ...awake, gaze: { left: [0, -15], right: [0, -15] } }).faces;
    expect(lower.lids_up).toBeCloseTo(OPEN_LIDS / 2);
    expect(lower.lids_down).toBe(0.5);
    const down = shownFor({ ...awake, gaze: { left: [0, -45], right: [0, -45] } }).faces;
    expect([down.lids_up, down.lids_down]).toEqual([0, 1]);
    const closed = shownFor({ ...awake, eyesOpen: 0, gaze: { left: [0, 30], right: [0, 30] } }).faces;
    expect([closed.lids_up, closed.lids_down, closed.eyes_closed]).toEqual([0, 0, 1]);
    // Half way through a blink the lift is half undone as well: the lid comes down from where it was.
    expect(shownFor({ ...awake, eyesOpen: 0.5 }).faces.lids_up).toBeCloseTo(OPEN_LIDS / 2);
    // With nothing said of the body the sleeper sits awake, with the eyes as open as the engine's own awake sitter has them.
    expect(AWAKE.faces).toEqual({ lids_up: shownFor(awake).faces.lids_up });
    expect([AWAKE.pose, AWAKE.breath, AWAKE.belly, AWAKE.flush, AWAKE.gaze, AWAKE.turn]).toEqual(['upright', 0, 0, 0, [0, 0], [0, 0, 0]]);
    // The look a lid follows all the way is the one its faces were built for.
    const build = readFileSync(join(import.meta.dirname, '../../tools/assets/src/remulator_assets/expressions.py'), 'utf8');
    expect(Number(/^LOOK = ([\d.]+)$/m.exec(build)?.[1])).toBe(LOOK);
  });

  it('turns the head as the engine has it, and knows when two moments ask the same', () => {
    expect(shownFor({ ...awake, head: [25, 10, 0] }).turn).toEqual([25, -10, 0]);
    // Its tilt toward the left shoulder is told as it is.
    expect(shownFor({ ...awake, head: [0, 0, 12] }).turn).toEqual([0, -0, 12]);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, head: [0, 0, 1] }))).toBe(false);
    // A face flushes as far as the engine has it flushed, and no further than all the way.
    expect([shownFor(awake).flush, shownFor({ ...awake, skinFlush: 0.4 }).flush, shownFor({ ...awake, skinFlush: 3 }).flush]).toEqual([
      0, 0.4, 1
    ]);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, skinFlush: 0.1 }))).toBe(false);
    // The band's light shines as brightly as the engine has it shining, and a moment it changes is drawn again.
    expect([shownFor(awake).light, shownFor({ ...awake, cueLight: 0.5 }).light, shownFor({ ...awake, cueLight: 1 }).light]).toEqual([
      0, 0.5, 1
    ]);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, cueLight: 0.2 }))).toBe(false);
    // A limb moves as far as the engine has it moving.
    expect([shownFor(awake).limb, shownFor({ ...awake, limbMovement: 1 }).limb]).toEqual([0, 1]);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, limbMovement: 0.5 }))).toBe(false);
    // What the stage of sleep is called asks nothing of the sleeper.
    expect(sameShown(shownFor(awake), shownFor({ ...awake, stage: 'N2' }))).toBe(true);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, eyesOpen: 0.99 }))).toBe(false);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, gaze: { left: [0.5, 0], right: [0.5, 0] } }))).toBe(false);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, head: [1, 0, 0] }))).toBe(false);
  });

  it('puts the sleeper as the engine has them lying, or sitting', () => {
    expect(shownFor(awake).pose).toBe('upright');
    for (const position of ['back', 'left', 'right', 'front'] as const) {
      const lying = shownFor({ ...awake, position });
      expect(lying.pose).toBe(position);
      expect(sameShown(lying, shownFor(awake))).toBe(false);
    }
  });

  it('has the chest as full as the engine says it is: never more than full, and drawn in no further than a chest is', () => {
    const lying = { ...awake, position: 'back' } as const;
    const at = (full: number): number => shownFor({ ...lying, chest: { phase: 0.3, depth: 1, full } }).breath;
    expect(at(0)).toBe(0);
    expect(at(0.4)).toBe(0.4);
    expect(at(1)).toBe(1);
    expect(at(3)).toBe(1);
    // Against a closed throat the chest is pulled in as the belly goes out: under its rest, by so much and no more.
    expect(at(-0.2)).toBe(-0.2);
    expect(at(-3)).toBe(DRAWN_IN);
    expect(shownFor({ ...lying, abdomen: { phase: 0.3, depth: 1, full: -0.5 } }).belly).toBe(0);
    // It is the fullness that is drawn, whatever the phase and the depth beside it say.
    expect(shownFor({ ...lying, chest: { phase: 0.9, depth: 0.2, full: 0.7 } }).breath).toBe(0.7);
    expect(sameShown(shownFor(lying), shownFor({ ...lying, chest: { phase: 0.2, depth: 1, full: 0.6 } }))).toBe(false);
    // One who sits breathes as one who lies does: it is seen under what they wear.
    expect(shownFor({ ...awake, chest: { phase: 0.4, depth: 1, full: 1 } }).breath).toBe(1);
    expect(sameShown(shownFor(awake), shownFor({ ...awake, chest: { phase: 0.7, depth: 1, full: 0.3 } }))).toBe(false);
  });

  it('draws a breath as the engine shapes it: a night’s chest is as full as its belt reads', () => {
    // Drawn in as a smooth swell over the breath's own share, and let out quickly at first: at the
    // middle of breathing out, most of the breath has gone.
    expect(breathFullness(0, 0.4)).toBe(0);
    expect(breathFullness(0.4, 0.4)).toBeCloseTo(1);
    expect(breathFullness(1, 0.4)).toBeCloseTo(0);
    expect(breathFullness(0.2, 0.4)).toBeCloseTo(0.5);
    expect(breathFullness(0.7, 0.4)).toBeLessThan(0.3);
    // A breath with a shorter share of breathing in is full sooner.
    expect(breathFullness(0.3, 0.3)).toBeCloseTo(1);
    expect(breathFullness(0.3, 0.5)).toBeLessThan(0.7);
    const rising = Array.from({ length: 9 }, (_, step) => breathFullness((step / 8) * 0.4, 0.4));
    const falling = Array.from({ length: 9 }, (_, step) => breathFullness(0.4 + (step / 8) * 0.6, 0.4));
    expect(rising.every((full, step) => step === 0 || full > rising[step - 1]!)).toBe(true);
    expect(falling.every((full, step) => step === 0 || full < falling[step - 1]!)).toBe(true);
  });

  it('fills the abdomen from its own part of the record, with the chest or against it', () => {
    const lying = { ...awake, position: 'back' } as const;
    // A quiet breath: the two rise together.
    const quiet = shownFor({ ...lying, chest: { phase: 0.4, depth: 0.5, full: 0.5 }, abdomen: { phase: 0.4, depth: 0.5, full: 0.5 } });
    expect([quiet.breath, quiet.belly]).toEqual([0.5, 0.5]);
    // A struggle for one: the abdomen is full as the chest is empty, and the other way about.
    const struggle = shownFor({ ...lying, chest: { phase: 0, depth: 1, full: 0 }, abdomen: { phase: 0.4, depth: 1, full: 1 } });
    expect([struggle.breath, struggle.belly]).toEqual([0, 1]);
    // A pause: neither moves.
    const pause = shownFor({ ...lying, chest: { phase: 0.4, depth: 0, full: 0 }, abdomen: { phase: 0.4, depth: 0, full: 0 } });
    expect([pause.breath, pause.belly]).toEqual([0, 0]);
    expect(
      sameShown(quiet, shownFor({ ...lying, chest: { phase: 0.4, depth: 0.5, full: 0.5 }, abdomen: { phase: 0.4, depth: 0.6, full: 0.6 } }))
    ).toBe(false);
  });
});
