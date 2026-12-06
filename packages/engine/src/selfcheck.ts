// The engine's self-check: a handful of checksums that must come out the same on every machine and
// in every JavaScript engine. If one differs, nights made there would differ too.

import { checksumOf } from './core/checksum.ts';
import { fft, fftPlan } from './core/fft.ts';
import { atan, atan2, cos, exp, log, normalQuantile, pow, sin, tanh } from './core/maths.ts';
import { fillNormal, stream, STREAM, uniform } from './core/rng.ts';

export function selfCheck(): Record<string, string> {
  const s = stream(11, STREAM.test, 3);
  const between = (index: number, low: number, high: number) => low + (high - low) * uniform(s, index);

  const maths = new Float64Array(9 * 4000);
  for (let i = 0; i < 4000; i += 1) {
    const x = between(i, -40, 40);
    const y = between(i + 4000, -6, 6);
    maths[9 * i] = exp(x);
    maths[9 * i + 1] = log((x < 0 ? -x : x) + 1e-9);
    maths[9 * i + 2] = sin(x * 30);
    maths[9 * i + 3] = cos(x * 30);
    maths[9 * i + 4] = atan(x);
    maths[9 * i + 5] = normalQuantile(uniform(s, i, 1) * 0.999998 + 0.000001);
    maths[9 * i + 6] = tanh(y);
    maths[9 * i + 7] = pow((y < 0 ? -y : y) + 0.1, 1.7);
    maths[9 * i + 8] = atan2(y, between(i + 8000, -3, 3));
  }

  const noise = new Float32Array(8192);
  fillNormal(stream(5, STREAM.test, 1), -100, noise);

  const re = new Float64Array(4096);
  const im = new Float64Array(4096);
  fillNormal(stream(5, STREAM.test, 2), 0, re);
  fft(fftPlan(4096), re, im);

  return {
    maths: checksumOf(maths),
    noise: checksumOf(noise),
    transform: checksumOf(re) + checksumOf(im)
  };
}
