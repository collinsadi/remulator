// What a sleeper woken by a call says, in words. The engine holds only what the report is: whether
// there was a dream, how long, how vivid, lived through or thought. The words are made up here to
// fit it, from a few short sentences, and are always said to be an invented story.

import type { DreamReport } from '@remulator/engine';

/** Said beside the words, every time. */
export const INVENTED = 'An invented story: Remulator decides only whether there was a dream, and its shape.';

const LIVED: Record<'short' | 'medium' | 'long', readonly string[]> = {
  short: ['I was in a corridor, looking for a door.', 'Someone handed me a cup, and it mattered.', 'I was on a bus as it turned a corner.'],
  medium: [
    'I was back at school, late for something, and the stairs kept going down.',
    'We were by the sea, and the water came over the road, and nobody minded.',
    'I was carrying a box across a field, and it kept getting heavier.'
  ],
  long: [
    'I was in a house I knew, but it had more rooms, and I kept finding people in them. Then it was a market, and I was paying for bread with the wrong coins.',
    'I was driving at night with a friend, and we stopped at a station that was also my old kitchen. We waited for a train that came in sideways.'
  ]
};
const THOUGHT: Record<'short' | 'medium' | 'long', readonly string[]> = {
  short: ['I was thinking about a list for tomorrow.', 'A word kept coming back.'],
  medium: [
    'I kept going over a number, trying to get it right.',
    'I was wondering whether I had locked the door, and what to say if I had not.'
  ],
  long: ['I was working something out, step by step, and every time I got to the end it started again from the beginning.']
};

/** How long, how vivid and of what kind a dream that is told is, in a few words: what the engine holds of it. */
function shapeOf(report: DreamReport): string {
  const length = report.length === 'medium' ? 'not long' : (report.length ?? 'short');
  const vivid = (report.vivid ?? 0) >= 0.6 ? 'vivid' : (report.vivid ?? 0) >= 0.35 ? 'clear enough' : 'faint';
  const lucid = report.lucid ? ', and they knew it was a dream' : '';
  const cue = report.cue ? ', with the cue in it' : '';
  return `${length}, ${vivid}, ${report.story ? 'lived through, seen and heard' : 'more thought than seen'}${lucid}${cue}`;
}

/** What the sleeper said, in one short sentence of the engine's own facts: no invented words. */
export function reportShape(report: DreamReport): string {
  switch (report.experience) {
    case 'awake':
      return 'They had been awake.';
    case 'none':
      return 'Asked, they said there had been no dream.';
    case 'unrecalled':
      return 'Asked, they said there had been a dream, and could not say what it was.';
    default:
      return `Asked, they told a dream: ${shapeOf(report)}.`;
  }
}

/** One of a few, chosen by the moment: the same awakening always gets the same words. */
const pick = (list: readonly string[], at: number): string => list[Math.floor(at) % list.length]!;

/** What the sleeper said, with words made up to fit it and said to be invented: for where there is room for them. */
export function reportWords(report: DreamReport): string {
  switch (report.experience) {
    case 'awake':
      return 'They had been awake, and said what they had been thinking about.';
    case 'none':
      return 'Asked what was going on, they said nothing: there had been no dream.';
    case 'unrecalled':
      return 'Asked what was going on, they said there had been a dream, and could not say what it was.';
    default: {
      const words = pick((report.story ? LIVED : THOUGHT)[report.length ?? 'short'], report.at);
      return `Asked what was going on, they told a dream: ${shapeOf(report)}. “${words}” ${INVENTED}`;
    }
  }
}
