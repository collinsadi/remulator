import { describe, expect, it } from 'vitest';
import { shownFor } from '../src/stage/binding';
import type { Shown } from '../src/stage/binding';
import { ACTS, REHEARSAL_SECONDS, rehearsalAt } from './rehearsal';

/** The rehearsal as the stage is told it: sixty moments a second, each as what the sleeper is to do. */
const FRAMES = 60;
const played: { at: number; shown: Shown }[] = Array.from({ length: REHEARSAL_SECONDS * FRAMES + 1 }, (_, frame) => ({
  at: frame / FRAMES,
  shown: shownFor(rehearsalAt(frame / FRAMES))
}));
const during = ([from, to]: readonly [number, number]): Shown[] =>
  played.filter(({ at }) => at >= from && at < to).map(({ shown }) => shown);
const most = (values: number[]): number => Math.max(...values);

describe('a rehearsal of body states, played through to the sleeper', () => {
  it('asks only for what a sleeper can do, at every moment', () => {
    for (const { shown } of played) {
      for (const share of [shown.breath, shown.belly, shown.flush, shown.limb, ...Object.values(shown.faces)]) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
      expect(['back', 'left']).toContain(shown.pose);
      expect(Math.abs(shown.gaze[0])).toBeLessThanOrEqual(30);
      // Asleep throughout: the lids stay shut whatever the eyes do under them.
      expect(shown.faces.eyes_closed).toBe(1);
    }
  });

  it('breathes quietly, chest and abdomen together', () => {
    const quiet = during(ACTS.quiet);
    expect(most(quiet.map((shown) => shown.breath))).toBeCloseTo(0.35, 1);
    for (const shown of quiet) expect(shown.belly).toBe(shown.breath);
  });

  it('stops breathing, fights for a breath with chest against abdomen, and gets it with a gasp', () => {
    for (const shown of during(ACTS.pause)) expect([shown.breath, shown.belly]).toEqual([0, 0]);
    // In the struggle the one is fullest while the other is empty, and both pull harder as it goes on.
    const struggle = during(ACTS.struggle);
    const against = struggle.reduce((sum, shown) => sum + (shown.breath - 0.25) * (shown.belly - 0.25), 0);
    expect(against).toBeLessThan(0);
    const [early, late] = [struggle.slice(0, struggle.length / 2), struggle.slice(struggle.length / 2)];
    expect(most(late.map((shown) => shown.breath))).toBeGreaterThan(most(early.map((shown) => shown.breath)));
    expect(most(struggle.map((shown) => shown.faces.brow_tension!))).toBeGreaterThan(0.5);
    // The gasp: as deep a breath as there is, with the mouth open, and the face flushed by its end.
    const gasp = during(ACTS.gasp);
    expect(most(gasp.map((shown) => shown.breath))).toBeGreaterThan(0.95);
    expect(most(gasp.map((shown) => shown.faces.mouth_open!))).toBeGreaterThan(0.8);
    expect(most(gasp.map((shown) => shown.flush))).toBeGreaterThan(0.5);
    // After it the breaths settle, and the flush is gone.
    const recovery = during(ACTS.recovery);
    expect(recovery.at(-1)!.flush).toBeLessThan(0.02);
    expect(most(recovery.slice(-FRAMES * 2).map((shown) => shown.breath))).toBeLessThan(
      most(recovery.slice(0, FRAMES * 3).map((shown) => shown.breath))
    );
  });

  it('twitches, with the eyes darting under their lids', () => {
    const twitch = during(ACTS.twitch);
    expect(most(twitch.map((shown) => shown.faces.twitch!))).toBeGreaterThan(0.9);
    expect(most(twitch.map((shown) => shown.gaze[0]))).toBeGreaterThan(10);
    expect(Math.min(...twitch.map((shown) => shown.gaze[0]))).toBeLessThan(-10);
    expect(most(during(ACTS.quiet).map((shown) => Math.abs(shown.gaze[0])))).toBe(0);
  });

  it('draws a leg up and lets it down, then turns onto a side', () => {
    const leg = during(ACTS.leg);
    expect(most(leg.map((shown) => shown.limb))).toBeGreaterThan(0.95);
    expect([leg[0]!.limb, leg.at(-1)!.limb].every((moved) => moved < 0.05)).toBe(true);
    const poses = played.map(({ shown }) => shown.pose);
    expect(poses.filter((pose, frame) => frame > 0 && pose !== poses[frame - 1])).toEqual(['left']);
    expect(played.find(({ shown }) => shown.pose === 'left')!.at).toBeCloseTo(32);
  });

  it('ends on a side with the head tilted, the jaw clenched once and the mouth fallen open', () => {
    const side = during(ACTS.side);
    expect(most(side.map((shown) => shown.faces.jaw_clench!))).toBeGreaterThan(0.9);
    expect(side.at(-1)!.turn[2]).toBeCloseTo(6);
    expect(side.at(-1)!.faces.mouth_open).toBeGreaterThan(0.45);
  });

  it('never asks for a jump: from one moment to the next nothing but the pose changes by much', () => {
    for (let frame = 1; frame < played.length; frame += 1) {
      const [before, now] = [played[frame - 1]!.shown, played[frame]!.shown];
      // A breath that begins again begins empty: within a breath, and from act to act, the chest moves little in a sixtieth of a second.
      expect(Math.abs(now.breath - before.breath)).toBeLessThan(0.12);
      expect(Math.abs(now.belly - before.belly)).toBeLessThan(0.12);
      expect(Math.abs(now.limb - before.limb)).toBeLessThan(0.08);
      expect(Math.abs(now.flush - before.flush)).toBeLessThan(0.03);
      expect(Math.abs(now.gaze[0] - before.gaze[0])).toBeLessThan(4);
      for (const face of ['mouth_open', 'twitch', 'jaw_clench', 'brow_tension'])
        expect(Math.abs(now.faces[face]! - before.faces[face]!)).toBeLessThan(0.12);
    }
  });
});
