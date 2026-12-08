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

  it('fights for breath against a closed airway: the effort never stops, grows, and is chest against abdomen', () => {
    const apnoea = during(ACTS.apnoea);
    // It lasts well over the ten seconds that make an apnoea.
    expect(ACTS.apnoea[1] - ACTS.apnoea[0]).toBeGreaterThanOrEqual(20);
    // The effort never stops: in any stretch as long as a breath, the abdomen moves.
    for (let from = 0; from + 4 * FRAMES <= apnoea.length; from += FRAMES / 2) {
      const stretch = apnoea.slice(from, from + 4 * FRAMES).map((shown) => shown.belly);
      expect(most(stretch) - Math.min(...stretch)).toBeGreaterThan(0.2);
    }
    // It comes at about the rate of the breaths before it: an effort every three to four seconds.
    const peaks = apnoea.filter(
      (shown, frame) =>
        frame > 0 && frame + 1 < apnoea.length && shown.belly > apnoea[frame - 1]!.belly && shown.belly >= apnoea[frame + 1]!.belly
    );
    expect(peaks.length).toBeGreaterThanOrEqual(5);
    expect(peaks.length).toBeLessThanOrEqual(7);
    // Each effort is larger than the last, and the last is the largest.
    const sizes = peaks.map((shown) => shown.belly);
    expect(sizes.every((size, effort) => effort === 0 || size > sizes[effort - 1]!)).toBe(true);
    expect(sizes.at(-1)!).toBeGreaterThan(2.5 * sizes[0]!);
    // The chest goes against the abdomen: where the one is fuller than its usual, the other is emptier.
    const [chests, bellies] = [apnoea.map((shown) => shown.breath), apnoea.map((shown) => shown.belly)];
    const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
    const [chest, belly] = [mean(chests), mean(bellies)];
    expect(mean(apnoea.map((shown) => (shown.breath - chest) * (shown.belly - belly)))).toBeLessThan(0);
    // The brow is drawn by the end, and nothing shows in the skin.
    expect(apnoea.at(-1)!.faces.brow_tension).toBeGreaterThan(0.7);
    expect(most(apnoea.map((shown) => shown.flush))).toBe(0);
  });

  it('gets a breath when the airway opens: one as deep as there is, the mouth open and the head lifted, then breaths that settle', () => {
    const gasp = during(ACTS.gasp);
    expect(most(gasp.map((shown) => shown.breath))).toBeGreaterThan(0.98);
    expect(most(gasp.map((shown) => shown.belly))).toBeGreaterThan(0.98);
    expect(most(gasp.map((shown) => shown.faces.mouth_open!))).toBeGreaterThan(0.8);
    expect(most(gasp.map((shown) => shown.turn[1]))).toBeGreaterThan(4);
    expect(most(gasp.map((shown) => shown.flush))).toBe(0);
    // After it the two go together again, quick and deep at first, and less so.
    const recovery = during(ACTS.recovery);
    for (const shown of recovery) expect(shown.belly).toBe(shown.breath);
    const [first, last] = [recovery.slice(0, FRAMES * 3), recovery.slice(-FRAMES * 3)];
    expect(most(first.map((shown) => shown.breath))).toBeGreaterThan(0.75);
    expect(most(last.map((shown) => shown.breath))).toBeLessThan(0.5);
    expect(recovery.at(-1)!.faces.brow_tension).toBe(0);
  });

  it('dreams: the eyes jump and drift back, and the face twitches briefly', () => {
    const dream = played.filter(({ at }) => at >= ACTS.dream[0] && at < ACTS.dream[1]);
    for (const { at } of dream) expect(rehearsalAt(at).stage).toBe('R');
    expect(rehearsalAt(ACTS.quiet[0] + 1).stage).toBe('N2');
    // A jump is over in a few frames: the gaze moves fast for no more than a tenth of a second at a time.
    const fast = dream.map(({ shown }, frame) => frame > 0 && Math.abs(shown.gaze[0] - dream[frame - 1]!.shown.gaze[0]) > 1);
    let [jumps, longest, run] = [0, 0, 0];
    for (const moving of fast) {
      if (moving && run === 0) jumps += 1;
      run = moving ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    expect(jumps).toBeGreaterThanOrEqual(6);
    expect(longest / FRAMES).toBeLessThanOrEqual(0.12);
    // The eyes go both ways, and no further than eyes go.
    expect(most(dream.map(({ shown }) => shown.gaze[0]))).toBeGreaterThan(8);
    expect(Math.min(...dream.map(({ shown }) => shown.gaze[0]))).toBeLessThan(-8);
    // Between two jumps the gaze drifts back toward the middle.
    const [after, later] = [shownFor(rehearsalAt(43.6)).gaze[0], shownFor(rehearsalAt(44.1)).gaze[0]];
    expect(Math.abs(later)).toBeLessThan(Math.abs(after));
    // A twitch lasts a tenth of a second or three, and the face is at rest between them.
    const twitching = dream.map(({ shown }) => shown.faces.twitch! > 0.02);
    const lengths: number[] = [];
    run = 0;
    for (const on of [...twitching, false]) {
      if (!on && run > 0) lengths.push(run / FRAMES);
      run = on ? run + 1 : 0;
    }
    expect(lengths).toHaveLength(3);
    for (const seconds of lengths) {
      expect(seconds).toBeGreaterThanOrEqual(0.05);
      expect(seconds).toBeLessThanOrEqual(0.35);
    }
    expect(most(dream.map(({ shown }) => shown.faces.twitch!))).toBeGreaterThan(0.9);
    expect(most(during(ACTS.quiet).map((shown) => Math.abs(shown.gaze[0])))).toBe(0);
  });

  it('moves a limb all at once and lets it go slowly, then turns onto a side while the limbs move', () => {
    const leg = played.filter(({ at }) => at >= ACTS.leg[0] && at < ACTS.leg[1]);
    const begins = leg.find(({ shown }) => shown.limb > 0.05)!.at;
    const full = leg.find(({ shown }) => shown.limb > 0.95)!.at;
    expect(full - begins).toBeLessThan(0.2);
    const lets = leg.filter(({ shown, at }) => at > full && shown.limb < 0.95)[0]!.at;
    const gone = leg.filter(({ shown, at }) => at > lets && shown.limb < 0.05)[0]!.at;
    expect(gone - lets).toBeGreaterThan(1);
    expect([leg[0]!.shown.limb, leg.at(-1)!.shown.limb]).toEqual([0, 0]);
    const poses = played.map(({ shown }) => shown.pose);
    expect(poses.filter((pose, frame) => frame > 0 && pose !== poses[frame - 1])).toEqual(['left']);
    const turned = played.find(({ shown }) => shown.pose === 'left')!;
    expect(turned.at).toBeCloseTo(ACTS.turn[0] + 1);
    // The limbs are moving as the sleeper turns, as the engine's nights have it.
    expect(turned.shown.limb).toBe(1);
  });

  it('ends on a side with the head tilted, the jaw clenched once, a flush come and gone and the mouth fallen open', () => {
    const side = during(ACTS.side);
    expect(most(side.map((shown) => shown.faces.jaw_clench!))).toBeGreaterThan(0.9);
    expect(side.at(-1)!.turn[2]).toBeCloseTo(6);
    expect(side.at(-1)!.faces.mouth_open).toBeGreaterThan(0.45);
    expect(most(side.map((shown) => shown.flush))).toBeGreaterThan(0.5);
    expect(side.at(-1)!.flush).toBeLessThan(0.02);
    expect(most(played.filter(({ at }) => at < ACTS.side[0]).map(({ shown }) => shown.flush))).toBe(0);
  });

  it('never asks for a jump but of the eyes, a twitch and a limb: from one moment to the next the rest changes little', () => {
    for (let frame = 1; frame < played.length; frame += 1) {
      const [before, now] = [played[frame - 1]!.shown, played[frame]!.shown];
      // A breath that begins again begins empty: within a breath, and from act to act, the chest moves little in a sixtieth of a second.
      expect(Math.abs(now.breath - before.breath)).toBeLessThan(0.06);
      expect(Math.abs(now.belly - before.belly)).toBeLessThan(0.06);
      expect(Math.abs(now.flush - before.flush)).toBeLessThan(0.03);
      expect(Math.abs(now.turn[1] - before.turn[1])).toBeLessThan(0.5);
      for (const face of ['mouth_open', 'jaw_clench', 'brow_tension'])
        expect(Math.abs(now.faces[face]! - before.faces[face]!)).toBeLessThan(0.12);
      // The eyes jump, as eyes do, and no faster than they can.
      expect(Math.abs(now.gaze[0] - before.gaze[0])).toBeLessThan(10);
    }
  });
});
