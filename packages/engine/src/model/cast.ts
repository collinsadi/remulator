// The six sleepers a visitor can start from. Each is a profile like any other, and every trait of
// it can be changed afterwards. Their names are not tied to one country.

import type { SleeperProfile } from '../types.ts';

export interface CastMember {
  id: string;
  name: string;
  /** One line about this sleeper's sleep, for a card. */
  about: string;
  profile: SleeperProfile;
}

export const CAST: readonly CastMember[] = [
  {
    id: 'maya',
    name: 'Maya',
    about: 'An evening type, with the deep sleep of her twenties.',
    profile: {
      age: 24,
      sex: 'female',
      headCircumferenceCm: 54.5,
      hair: { type: 'wavy', style: 'loose', density: 0.6, lengthCm: 40 },
      neckCm: 31,
      bmi: 20.5,
      chronotypeHours: 1.5,
      sleepNeedHours: 8.5,
      dreamRecall: 0.8,
      lucidFrequency: 0.15,
      signature: 5
    }
  },
  {
    id: 'sam',
    name: 'Sam',
    about: 'A steady sleeper, with a strong alpha rhythm when his eyes are closed.',
    profile: {
      age: 31,
      sex: 'male',
      headCircumferenceCm: 58,
      hair: { type: 'coily', style: 'short-crop', density: 0.8, lengthCm: 2 },
      neckCm: 39,
      bmi: 24,
      chronotypeHours: 0,
      sleepNeedHours: 8,
      dreamRecall: 0.5,
      lucidFrequency: 0.05,
      signature: 3
    }
  },
  {
    id: 'noa',
    name: 'Noa',
    about: 'Shows almost no alpha rhythm, as about one sleeper in ten: her wake is read from her eyes.',
    profile: {
      age: 38,
      sex: 'female',
      headCircumferenceCm: 55.5,
      hair: { type: 'straight', style: 'loose', density: 0.5, lengthCm: 45 },
      neckCm: 33,
      bmi: 23,
      chronotypeHours: 0,
      sleepNeedHours: 7.5,
      dreamRecall: 0.5,
      lucidFrequency: 0.03,
      signature: 8
    }
  },
  {
    id: 'leo',
    name: 'Leo',
    about: 'Fifty-two and heavier: less deep sleep, and more awakenings.',
    profile: {
      age: 52,
      sex: 'male',
      headCircumferenceCm: 59,
      hair: { type: 'straight', style: 'shaved', density: 0, lengthCm: 0 },
      neckCm: 43,
      bmi: 31,
      chronotypeHours: -0.25,
      sleepNeedHours: 7.5,
      dreamRecall: 0.4,
      lucidFrequency: 0.02,
      signature: 13
    }
  },
  {
    id: 'ada',
    name: 'Ada',
    about: 'Sixty-three: lighter sleep, smaller slow waves, fewer spindles.',
    profile: {
      age: 63,
      sex: 'female',
      headCircumferenceCm: 55,
      hair: { type: 'coily', style: 'locs', density: 0.7, lengthCm: 35 },
      neckCm: 34,
      bmi: 25,
      chronotypeHours: -0.5,
      sleepNeedHours: 7,
      dreamRecall: 0.4,
      lucidFrequency: 0.02,
      signature: 2
    }
  },
  {
    id: 'kai',
    name: 'Kai',
    about: 'Seventy-four, a morning type: light, broken sleep that ends early.',
    profile: {
      age: 74,
      sex: 'male',
      headCircumferenceCm: 56.5,
      hair: { type: 'straight', style: 'short-crop', density: 0.25, lengthCm: 3 },
      neckCm: 37,
      bmi: 22,
      chronotypeHours: -1,
      sleepNeedHours: 7,
      dreamRecall: 0.3,
      lucidFrequency: 0.01,
      signature: 19
    }
  }
];

/** The sleeper of the cast with an id. Throws with the list of ids when there is none. */
export function castMember(id: string): CastMember {
  const found = CAST.find((member) => member.id === id);
  if (!found) throw new RangeError(`There is no sleeper called "${id}". Known: ${CAST.map((member) => member.id).join(', ')}.`);
  return found;
}
