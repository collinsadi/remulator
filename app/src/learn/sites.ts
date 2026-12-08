// Where an electrode sits on the head, in words, for someone who has never seen a montage.
//
// A site's name is a short code: letters for the part of the head, a number for the side and
// how far out (odd on the left, even on the right, z on the middle line). The sites the devices
// here listen at are each said by hand. Any other site of the standard system is said by rule
// from its code, so that a device added later is never without words.

import type { Place } from '@remulator/engine';

/** The sites in use, each as the end of "it sits at …". */
const SAID: Readonly<Record<string, string>> = {
  Fpz: 'the middle of the forehead',
  Fp1: 'the forehead, above the left eye',
  Fp2: 'the forehead, above the right eye',
  AF7: 'the left of the forehead, toward the temple',
  AF8: 'the right of the forehead, toward the temple',
  AF3: 'high on the forehead, left of the middle',
  AF4: 'high on the forehead, right of the middle',
  F7: 'the left temple, at the side of the forehead',
  F8: 'the right temple, at the side of the forehead',
  F3: 'the front of the head, left of the middle',
  F4: 'the front of the head, right of the middle',
  Fz: 'the front of the head, on the middle line',
  FC5: 'the left side of the head, between the temple and the top',
  FC6: 'the right side of the head, between the temple and the top',
  C3: 'half-way from the top of the head to the left ear',
  C4: 'half-way from the top of the head to the right ear',
  Cz: 'the very top of the head',
  T7: 'just above the left ear',
  T8: 'just above the right ear',
  TP9: 'behind the left ear, on the upper part of the bone there',
  TP10: 'behind the right ear, on the upper part of the bone there',
  M1: 'low behind the left ear, on the mastoid bone',
  M2: 'low behind the right ear, on the mastoid bone',
  P3: 'the back of the top of the head, left of the middle',
  P4: 'the back of the top of the head, right of the middle',
  Pz: 'the back of the top of the head, on the middle line',
  P7: 'behind and above the left ear',
  P8: 'behind and above the right ear',
  O1: 'the back of the head, left of the middle',
  O2: 'the back of the head, right of the middle',
  Oz: 'the back of the head, on the middle line',
  E1: 'beside the left eye, a little below it',
  E2: 'beside the right eye, a little above it'
};

/** The part of the head a site's letters stand for, from the front of the head to the back. */
const PARTS: readonly [letters: string, part: string][] = [
  ['Fp', 'the forehead'],
  ['AF', 'high on the forehead'],
  ['FT', 'the temple'],
  ['FC', 'between the front and the top of the head'],
  ['F', 'the front of the head'],
  ['TP', 'behind the ear'],
  ['T', 'above the ear'],
  ['CP', 'just behind the top of the head'],
  ['C', 'the top of the head'],
  ['PO', 'the back of the head, above its lowest part'],
  ['P', 'the back of the top of the head'],
  ['O', 'the back of the head'],
  ['M', 'the bone behind the ear']
];

/** The four points of the skull that the sites are measured from. */
const LANDMARKS: Readonly<Record<string, string>> = {
  Nz: 'the bridge of the nose',
  Iz: 'the bump at the back of the skull',
  LPA: 'just in front of the left ear',
  RPA: 'just in front of the right ear'
};

/** The regions a channel on the head can be said to listen at: each has its own things to show. */
export type Region = 'front' | 'centre' | 'back' | 'side' | 'eye';

/** Which region of the head a site belongs to. */
export function regionOf(place: string): Region {
  if (/^E[12]$/.test(place)) return 'eye';
  if (/^(Fp|AF|F)(?![TC])/.test(place)) return 'front';
  if (/^(O|PO|P)/.test(place)) return 'back';
  if (/^(FT|T|TP|M)/.test(place)) return 'side';
  return 'centre';
}

/** Where a site is, in words: the end of "it sits at …". */
export function placeInWords(place: Place | string): string {
  const said = SAID[place];
  if (said) return said;
  const landmark = LANDMARKS[place];
  if (landmark) return landmark;
  const [, letters, mark] = /^([A-Za-z]+?)(z|\d+)$/.exec(place) ?? [];
  const part = PARTS.find(([known]) => known === letters)?.[1];
  if (!part || !mark) return 'a place on the head';
  if (mark === 'z') return `${part}, on the middle line`;
  const number = Number(mark);
  const side = number % 2 === 1 ? 'left' : 'right';
  // The larger the number, the further from the middle line: 1 and 2 are beside it, 7 and 8 at the side of the head, 9 and 10 below that.
  const out = Math.ceil(number / 2);
  const far =
    out <= 1 ? `just ${side} of the middle` : out <= 2 ? `${side} of the middle` : out <= 3 ? `well to the ${side}` : `on the ${side} side`;
  return `${part}, ${far}`;
}

/** The sites said by hand. */
export const SAID_SITES: readonly string[] = Object.keys(SAID);
