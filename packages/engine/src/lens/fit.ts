// How a worn device sits on the head: where its electrodes land, and how hard it presses.
//
// A band is taken as a stiff ring. Worn as designed, its electrodes lie at the places its channels
// name. Worn higher, tilted or turned, they all move together. None of this touches the night:
// the sleeper sleeps the same, and only where the device listens changes.

import { asin, clamp, cos, PI, sin } from '../core/maths.ts';
import { offsetAlongScalp } from '../head/sites.ts';
import { unit, type Vec3 } from '../head/vector.ts';
import { fit as fp } from '../params/contact.ts';
import type { FitState } from '../types.ts';
import type { Device } from './device.ts';

/** A band of the middle size, as it was designed to sit. */
export const AS_DESIGNED: FitState = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };

/** The sizes a band comes in. */
export const SIZES = ['S', 'M', 'L'] as const;

/** The size of band made for the head nearest in size to this one. */
export function sizeFor(headCircumferenceCm: number): (typeof SIZES)[number] {
  return headCircumferenceCm < (fp.small + fp.medium) / 2 ? 'S' : headCircumferenceCm < (fp.medium + fp.large) / 2 ? 'M' : 'L';
}

/** A band of the size that fits a head, worn as it was designed to sit. */
export function fitFor(headCircumferenceCm: number): FitState {
  return { ...AS_DESIGNED, size: sizeFor(headCircumferenceCm) };
}

/**
 * True for a device that is put on, as a band or a headset is. A laboratory's cups are glued where
 * a technologist places them: nothing about how a band is worn applies to them.
 */
export function isWorn(device: Device): boolean {
  return device.electrode !== 'gel-cup';
}

/** A fit in a form to tell two apart by. */
export function fitKey(fit: FitState): string {
  return `${fit.size} ${fit.heightMm} ${fit.tiltDeg} ${fit.turnDeg} ${fit.tension}`;
}

/**
 * Where an electrode designed to lie in `direction` lands, the device being worn as `fit` says.
 * The frame is the head's: +X toward the left ear, +Y up, +Z forward.
 *
 * A turn is about the upright axis, and carries the front of the band toward the sleeper's left.
 * A tilt is about the axis through the ears, and lifts the front as it lowers the back. Height
 * slides every electrode up the scalp by the same distance.
 */
export function landing(direction: Vec3, fit: FitState, scalpRadius: number): Vec3 {
  let [x, y, z] = unit(direction);
  if (fit.turnDeg !== 0) {
    const angle = (fit.turnDeg * PI) / 180;
    [x, z] = [x * cos(angle) + z * sin(angle), z * cos(angle) - x * sin(angle)];
  }
  if (fit.tiltDeg !== 0) {
    const angle = (fit.tiltDeg * PI) / 180;
    [y, z] = [y * cos(angle) + z * sin(angle), z * cos(angle) - y * sin(angle)];
  }
  return fit.heightMm === 0 ? unit([x, y, z]) : offsetAlongScalp([x, y, z], 0, fit.heightMm, scalpRadius);
}

/** How far up the head a landing lies from the designed place, in millimetres. Down is negative. */
export function raisedMm(designed: Vec3, landed: Vec3, scalpRadius: number): number {
  return (asin(clamp(unit(landed)[1], -1, 1)) - asin(clamp(unit(designed)[1], -1, 1))) * scalpRadius * 1000;
}

/**
 * How hard a band presses, from 0 (as loose as it goes) to 1 (as tight): what the wearer set, and
 * the band's size against the head's. A band made for a smaller head sits tighter.
 */
export function pressure(fit: FitState, headCircumferenceCm: number): number {
  const madeFor = fit.size === 'S' ? fp.small : fit.size === 'L' ? fp.large : fp.medium;
  return clamp(fit.tension + fp.tightPerCm * (headCircumferenceCm - madeFor), 0, 1);
}
