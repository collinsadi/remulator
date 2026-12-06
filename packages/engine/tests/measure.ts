// Measurements that tests make on signals. Tests may use the language's own maths: only the
// engine itself has to give the same bits everywhere.
import { fft, fftPlan } from '../src/core/fft.ts';
import type { Patch } from '../src/synth/cortex.ts';

/** The power of a signal between two frequencies, in its units squared. One Hann-windowed stretch. */
export function bandPower(signal: ArrayLike<number>, rate: number, fromHz: number, toHz: number): number {
  let size = 1;
  while (size * 2 <= signal.length) size *= 2;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let window = 0;
  for (let i = 0; i < size; i += 1) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    re[i] = signal[i]! * w;
    window += w * w;
  }
  fft(fftPlan(size), re, im);
  let power = 0;
  for (let m = Math.ceil((fromHz * size) / rate); m < (toHz * size) / rate; m += 1) power += re[m]! * re[m]! + im[m]! * im[m]!;
  return (2 * power) / (window * size);
}

export function variance(signal: ArrayLike<number>): number {
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < signal.length; i += 1) {
    sum += signal[i]!;
    squares += signal[i]! * signal[i]!;
  }
  return squares / signal.length - (sum / signal.length) ** 2;
}

export function correlation(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i += 1) {
    ab += a[i]! * b[i]!;
    aa += a[i]! * a[i]!;
    bb += b[i]! * b[i]!;
  }
  return ab / Math.sqrt(aa * bb);
}

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

/** Thirteen patches of cortex at roughly the places of the usual sites. X is to the left, Y up, Z forward. */
export const ROUGH_PATCHES: Patch[] = [
  { name: 'F3', region: 0, side: -1, direction: unit(0.55, 0.67, 0.5) },
  { name: 'F4', region: 0, side: 1, direction: unit(-0.55, 0.67, 0.5) },
  { name: 'Fz', region: 0, side: 0, direction: unit(0, 0.707, 0.707) },
  { name: 'C3', region: 1, side: -1, direction: unit(0.707, 0.707, 0) },
  { name: 'C4', region: 1, side: 1, direction: unit(-0.707, 0.707, 0) },
  { name: 'Cz', region: 1, side: 0, direction: unit(0, 1, 0) },
  { name: 'P3', region: 2, side: -1, direction: unit(0.55, 0.67, -0.5) },
  { name: 'P4', region: 2, side: 1, direction: unit(-0.55, 0.67, -0.5) },
  { name: 'Pz', region: 2, side: 0, direction: unit(0, 0.707, -0.707) },
  { name: 'O1', region: 3, side: -1, direction: unit(0.31, 0, -0.95) },
  { name: 'O2', region: 3, side: 1, direction: unit(-0.31, 0, -0.95) },
  { name: 'T7', region: 4, side: -1, direction: unit(1, 0, 0) },
  { name: 'T8', region: 4, side: 1, direction: unit(-1, 0, 0) }
];
