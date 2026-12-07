// Where a device's electrodes lie on a head. The lens listens at these places, and a picture of
// the device on the head is drawn from the same ones: there is one answer to where an electrode is.

import { eyes as eyesOf, siteDirection } from '../head/sites.ts';
import type { Vec3 } from '../head/vector.ts';
import type { FitState } from '../types.ts';
import { electrodePlaces } from './contact.ts';
import type { Device, Place } from './device.ts';
import { isWorn, landing } from './fit.ts';

/** One electrode of a device on a head: the place its channels name, where that place is, and where the electrode lies. */
export interface Landing {
  place: Place;
  /** Where the place is on the head: a direction from its centre, in the head's frame. */
  designed: Vec3;
  /** Where the electrode lies, the device being worn as it is: the same, for one worn as designed or glued on. */
  at: Vec3;
}

/**
 * Where each electrode of a device lies on a head whose scalp is `scalpRadius` metres from its
 * centre, in the order the device's channels name their places. A worn device's electrodes lie
 * where its fit has carried them; a laboratory's cups lie where they were glued.
 */
export function landings(device: Device, fit: FitState, scalpRadius: number): Landing[] {
  const eyePlaces = eyesOf(scalpRadius);
  const carried = isWorn(device);
  return electrodePlaces(device).map((place) => {
    const designed = place === 'E1' ? eyePlaces.e1 : place === 'E2' ? eyePlaces.e2 : siteDirection(place);
    return { place, designed, at: carried ? landing(designed, fit, scalpRadius) : designed };
  });
}
