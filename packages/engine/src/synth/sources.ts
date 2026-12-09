// Everything in the head and body that makes a signal, over one block of the night: the patches
// of cortex with their events, the direction of the eyes, the muscles, the heart, the breath.
// A device is a way of listening to these. Nothing here knows which device is listening.

import { cos, sin, TAU } from '../core/maths.ts';
import { createHead, type Head } from '../head/sphere.ts';
import { head as hp } from '../params/head.ts';
import type { Score } from '../score/score.ts';
import { BLOCK, FS } from './background.ts';
import { breathingBlock, gazeBlock, heartBlock, muscleBlock, MUSCLES, snoreBlock } from './body-sources.ts';
import { addCortexEvents, type EventWeights } from './cortex-events.ts';
import { createCortex } from './cortex.ts';
import { eventWeights, PATCHES } from './patches.ts';

export interface SourceBlock {
  /** Each patch of cortex, in microvolts as an electrode straight above it would read it. */
  cortex: Float32Array[];
  /**
   * How far the direction of the eyes is from straight ahead, as the three parts of that change:
   * toward the sleeper's left, upward and forward. A blink counts as a turn upward. Null while the
   * eyes are still and looking ahead.
   */
  gaze: { left: Float32Array; up: Float32Array; forward: Float32Array } | null;
  /** Each muscle, in microvolts at an electrode over it. See MUSCLE for which is which. */
  muscles: Float32Array[];
  /** The heart's electrical cycle, in millivolts at the chest. */
  heart: Float32Array;
  /** Air moving in (positive) and out, in usual breaths a second. At the slow rate. */
  flow: Float32Array;
  /** How far the belly is out above its resting level, as a share of a usual breath. At the slow rate. */
  volume: Float32Array;
  /** How far the chest is out, by the same measure: with the belly, but against a closed throat. At the slow rate. */
  chest: Float32Array;
  /** The sound of snoring, where 1 is snoring at its loudest. Null while the sleeper makes none. */
  snore: Float32Array | null;
}

export interface Sources {
  readonly score: Score;
  readonly head: Head;
  /** How strongly each kind of event shows over each patch. The brain view reads the same weights. */
  readonly weights: EventWeights;
  /** The number of blocks that cover the night. */
  readonly blocks: number;
  /** The sources over block `index`. Any block can be asked for at any time. */
  block(index: number): SourceBlock;
}

const RADIANS = TAU / 360;
/** Blocks kept ready: a little over three minutes of the night. */
const KEPT = 48;

/**
 * The sources of a night. `shared` names the sources of a night this one branched from, and the
 * second from which the two may differ: a block that ends well before that second is the same in
 * both, and is asked of the first night, which keeps it for both.
 */
export function createSources(score: Score, shared?: { from: Sources; before: number }): Sources {
  const head = createHead(score.config.sleeper.headCircumferenceCm / 100);
  const weights = eventWeights(head);
  const cortex = createCortex(score, PATCHES);
  const kept = new Map<number, SourceBlock>();

  function make(index: number): SourceBlock {
    const patches = cortex.block(index);
    addCortexEvents(score, PATCHES, weights, index, patches);

    let gaze: SourceBlock['gaze'] = null;
    const eyes = gazeBlock(score, index);
    if (eyes) {
      const left = new Float32Array(BLOCK);
      const up = new Float32Array(BLOCK);
      const forward = new Float32Array(BLOCK);
      for (let n = 0; n < BLOCK; n += 1) {
        const sideways = eyes.h[n]! * RADIANS;
        const upward = (eyes.v[n]! + hp.blinkDegrees * eyes.blink[n]!) * RADIANS;
        const level = cos(upward);
        // To the sleeper's right is positive in the score; in the head, +X is toward the left ear.
        left[n] = -sin(sideways) * level;
        up[n] = sin(upward);
        forward[n] = cos(sideways) * level - 1;
      }
      gaze = { left, up, forward };
    }

    const muscles: Float32Array[] = [];
    for (let which = 0; which < MUSCLES; which += 1) muscles.push(muscleBlock(score, which, index));
    const breathing = breathingBlock(score, index);
    return {
      cortex: patches,
      gaze,
      muscles,
      heart: heartBlock(score, index),
      flow: breathing.flow,
      volume: breathing.volume,
      chest: breathing.chest,
      snore: snoreBlock(score, index)
    };
  }

  // The last block the two nights have in common, with a block's width to spare.
  const common = shared ? Math.floor((shared.before * FS) / BLOCK) - 2 : -1;

  function block(index: number): SourceBlock {
    if (shared && index <= common) return shared.from.block(index);
    let found = kept.get(index);
    if (found) {
      // Asked for again: it becomes the last to be dropped.
      kept.delete(index);
    } else {
      found = make(index);
      if (kept.size >= KEPT) kept.delete(kept.keys().next().value!);
    }
    kept.set(index, found);
    return found;
  }

  return { score, head, weights, blocks: Math.ceil((score.seconds * FS) / BLOCK), block };
}
