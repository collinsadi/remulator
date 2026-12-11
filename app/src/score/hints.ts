// What a scorer is told of a page, a step at a time, and never the answer first: a question to ask
// of it, where on the page to look, and then part of the reason. Each rule the engine scores a
// page by has its three. None names a stage: the answer is the scorer's to give, and the grade's
// to show. The channels named are the laboratory's, which a page is scored on.

import { REASONS } from '@remulator/engine';

/** The steps of a hint, in the order they are given. */
export interface Hint {
  /** A question to ask of the page. */
  question: string;
  /** Where on the page to look, and for what. */
  look: string;
  /** Part of the reason: what is there, without what it makes the page. */
  partly: string;
}

/** The waves of the eyes-closed rhythm, as a scorer looks for them. */
const ALPHA = 'waves of 8 to 12 a second';
/** The two marks that begin settled sleep, as a scorer looks for them. */
const MARKS =
  'a K-complex (a sharp negative wave with a slower positive one after it, half a second or longer) or a spindle (a run of waves at 11 to 16 a second, half a second or longer)';
/** What an arousal looks like on a page. */
const AROUSAL = 'a burst of faster waves lasting 3 seconds or more, often with the chin tensing';

/** One hint for each rule, in the engine's order of its rules. */
const HINTS: readonly Hint[] = [
  {
    question: 'Is there a steady rhythm at the back of the head, or are the eyes blinking and glancing about?',
    look: `Look at O2-M1 for ${ALPHA}, and at E1-M2 and E2-M2 for blinks and quick glances.`,
    partly: 'That rhythm, or the blinks and glances, fills more than half of these 30 seconds.'
  },
  {
    question: 'How much of this page still has the rhythm at the back of the head, and what has come in its place?',
    look: `Look at O2-M1 for ${ALPHA} fading, at C4-M1 for slower waves of 4 to 7 a second, and at E1-M2 and E2-M2 for slow, rolling movements.`,
    partly: 'The rhythm fills half of these 30 seconds or less, slower waves take its place, and there is no K-complex or spindle yet.'
  },
  {
    question: 'Did something break into the sleep of the pages before, and what has come since?',
    look: `Look across the head for ${AROUSAL}, then after it for ${MARKS}.`,
    partly: 'A burst of faster waves broke into the sleep before, and no K-complex or spindle has come since.'
  },
  {
    question: 'Is there something brief in the brain’s channels that was not on the page before?',
    look: `Look at F4-M1 and C4-M1 for ${MARKS}.`,
    partly: 'A K-complex or a spindle is on this page, and no arousal comes with it.'
  },
  {
    question: 'What did the page before show, and has anything happened since to change it?',
    look: `Look back to the last K-complex or spindle, and across the head since then for ${AROUSAL}.`,
    partly: 'No arousal has come since the last K-complex or spindle: the page goes on as the one before.'
  },
  {
    question: 'How much of this page do the large, slow waves fill now?',
    look: 'Look at F4-M1 for waves slower than 2 a second and taller than 75 µV from trough to peak, and add up how long they last.',
    partly: 'They fill less than a fifth of these 30 seconds, under 6 seconds, and no arousal has come.'
  },
  {
    question: 'How much of this page do the large, slow waves fill?',
    look: 'Look at F4-M1 for waves slower than 2 a second and taller than 75 µV from trough to peak, and add up how long they last.',
    partly: 'They fill a fifth of these 30 seconds or more: 6 seconds or more.'
  },
  {
    question: 'What are the eyes doing, and how tense is the chin?',
    look: 'Look at E1-M2 and E2-M2 for sharp movements that go opposite ways in the two, at the chin for its lowest level of the night, and at F4-M1 and C4-M1 for K-complexes or spindles.',
    partly: 'The eyes move in quick, sharp jerks, the chin is at its lowest, and there is no K-complex or spindle.'
  },
  {
    question: 'What did the page before show, and has anything happened since to end it?',
    look: `Look at the chin for a rise in tone, across the head for ${AROUSAL}, at F4-M1 and C4-M1 for a K-complex or a spindle, and at the eyes for slow, rolling movements.`,
    partly: 'The chin is still at its lowest, and nothing has come to end what the page before was.'
  },
  {
    question: 'What begins on the page after this one, and is this page already like it in all but the eyes?',
    look: 'Look at the chin for its lowest level, at F4-M1 and C4-M1 for K-complexes or spindles, and at the next page’s E1-M2 and E2-M2 for quick, sharp movements.',
    partly: 'The chin is already at its lowest and there is no K-complex or spindle; the quick eye movements come on the next page.'
  },
  {
    question: 'Something ended what the pages before were. What came in the brain’s channels, and what were the eyes doing?',
    look: `Look at F4-M1 and C4-M1 for ${MARKS}, and at E1-M2 and E2-M2 for quick, sharp movements.`,
    partly: 'A K-complex or a spindle came while the eyes were still, after pages with a slack chin and quick eye movements.'
  },
  {
    question: 'What changed at the chin, or in the eyes, since the page before?',
    look: `Look at the chin for a rise in tone, and at E1-M2 and E2-M2 for slow, rolling movements after ${AROUSAL}.`,
    partly: 'The chin rose from its lowest level, or slow, rolling eye movements followed an arousal, and there is no K-complex or spindle.'
  },
  {
    question: 'This page holds two kinds of thing. Which fills more of it?',
    look: 'Look at F4-M1 and C4-M1 for K-complexes and spindles, and at E1-M2 and E2-M2 for quick, sharp movements, and see which half of the page each belongs to.',
    partly: 'More of these 30 seconds lies among K-complexes or spindles than among quick eye movements.'
  },
  {
    question: 'This page holds two kinds of thing. Which fills more of it?',
    look: 'Look at F4-M1 and C4-M1 for K-complexes and spindles, and at E1-M2 and E2-M2 for quick, sharp movements, and see which half of the page each belongs to.',
    partly: 'The quick eye movements and the slack chin fill more than half of these 30 seconds; K-complexes or spindles, less than half.'
  }
];

/** How many rules have a hint: as many as the engine has rules, or a test fails. */
export const HINTED_RULES = HINTS.length;

/** The steps of the hint for a page scored by a rule, in the order they are given: none for a rule the engine does not have. */
export function hintFor(rule: string): readonly string[] {
  const hint = HINTS[(REASONS as readonly string[]).indexOf(rule)];
  return hint ? [hint.question, hint.look, hint.partly] : [];
}
