// The night in plain words, for a visitor who has not read a sleep recording: the stages by what
// they are, and each scoring rule as what is happening. The laboratory's own words are a press
// away, and are what an expert is shown first.
import { REASONS, type Stage } from '@remulator/engine';

/** A stage in plain words. Its letter is written after it. */
export const PLAIN_STAGES: Readonly<Record<Stage, string>> = {
  W: 'Awake',
  N1: 'Light sleep',
  N2: 'Settled sleep',
  N3: 'Deep sleep',
  R: 'REM sleep'
};

/** A stage as a beginner is shown it: "Deep sleep (N3)". */
export const stageInWords = (stage: Stage): string => `${PLAIN_STAGES[stage]} (${stage})`;

/**
 * Each of the engine's reasons for a stage, in the engine's order, as what is happening. `{epoch}`
 * stands for how long an epoch is: "these 30 seconds".
 */
const PLAIN: readonly string[] = [
  'Awake. The relaxed rhythm of closed eyes, or eyes that blink and look about, fills most of {epoch}.',
  'Drifting off. Wakefulness has faded from most of {epoch}, and the marks of settled sleep have not come yet.',
  'Light sleep again. Something stirred the sleeper, and sleep has not yet settled back.',
  'Settled sleep begins. Its first mark has appeared: a single large wave, or a short burst of faster ones.',
  'Settled sleep goes on. Nothing has stirred the sleeper since its last mark.',
  'Settled sleep. Deep sleep has thinned out: its large slow waves fill less than a fifth of {epoch}.',
  'Deep sleep. Large slow waves fill a fifth or more of {epoch}.',
  'REM sleep. The eyes dart under closed lids, the chin is slack, and the brain looks nearly awake.',
  'REM sleep goes on. The chin is still slack, and nothing has ended it.',
  'REM sleep is beginning. The chin has gone slack, and the marks of settled sleep have stopped.',
  'Settled sleep. One of its marks came while the eyes were still: REM sleep is over for now.',
  'Light sleep. REM sleep was broken off: the chin tensed again, or the eyes began to roll slowly.',
  'Settled sleep. More of {epoch} carries its marks than the darting eyes of REM.',
  'REM sleep. The eyes dart and the chin is slack, with a few marks of settled sleep still among them.'
];

/** The engine's reason for an epoch's stage, as what is happening. A reason it does not know is given back as it is. */
export function plainReason(reason: string, epochSeconds: number): string {
  const said = PLAIN[(REASONS as readonly string[]).indexOf(reason)];
  return said ? said.replace('{epoch}', `these ${epochSeconds} seconds`) : reason;
}

/** How many reasons have plain words: as many as the engine has reasons, or a test fails. */
export const PLAIN_REASONS = PLAIN.length;
