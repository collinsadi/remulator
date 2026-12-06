import { describe, expect, it } from 'vitest';
import {
  bits,
  chance,
  exponential,
  fillNoise,
  fillNormal,
  normal,
  stream,
  STREAM,
  threefry2x32,
  uniform,
  uniformOpen
} from '../src/core/rng.ts';

describe('the generator', () => {
  // The published known answers for Threefry 2x32 with 20 rounds (the Random123 test vectors).
  it('gives the known answers', () => {
    expect(threefry2x32(0, 0, 0, 0)).toEqual([0x6b200159, 0x99ba4efe]);
    expect(threefry2x32(0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff)).toEqual([0x1cb996fc, 0xbb002be7]);
    expect(threefry2x32(0x13198a2e, 0x03707344, 0x243f6a88, 0x85a308d3)).toEqual([0xc4923a9c, 0x483df7a0]);
  });
});

describe('a stream', () => {
  const s = stream(7, STREAM.test);

  it('gives the same number at the same place, whatever was read before', () => {
    const first = uniform(s, 1000, 3);
    for (let i = 0; i < 50; i += 1) uniform(s, i);
    expect(uniform(s, 1000, 3)).toBe(first);
    expect(uniform(stream(7, STREAM.test), 1000, 3)).toBe(first);
  });

  it('differs by seed, by name, by copy and by place', () => {
    const here = bits(s, 5);
    expect(bits(stream(8, STREAM.test), 5)).not.toBe(here);
    expect(bits(stream(7, STREAM.test + 1), 5)).not.toBe(here);
    expect(bits(stream(7, STREAM.test, 1), 5)).not.toBe(here);
    expect(bits(stream(7, STREAM.test, 0, 1), 5)).not.toBe(here);
    expect(bits(s, 6)).not.toBe(here);
    expect(bits(s, 5, 1)).not.toBe(here);
  });

  it('gives uniform numbers in range, evenly spread', () => {
    let sum = 0;
    let low = 1;
    let high = 0;
    const n = 200_000;
    for (let i = 0; i < n; i += 1) {
      const u = uniform(s, i);
      sum += u;
      if (u < low) low = u;
      if (u > high) high = u;
    }
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThan(1);
    expect(sum / n).toBeCloseTo(0.5, 2);
    expect(uniformOpen(s, 0)).toBeGreaterThan(0);
  });

  it('gives normal numbers with mean 0, variance 1 and the right tails', () => {
    const n = 200_000;
    let sum = 0;
    let squares = 0;
    let beyondTwo = 0;
    for (let i = 0; i < n; i += 1) {
      const z = normal(s, i, 9);
      sum += z;
      squares += z * z;
      if (Math.abs(z) > 1.959963984540054) beyondTwo += 1;
    }
    expect(sum / n).toBeCloseTo(0, 2);
    expect(squares / n).toBeCloseTo(1, 1);
    expect(beyondTwo / n).toBeCloseTo(0.05, 2);
  });

  it('gives exponential numbers with the mean asked for, and chances at the rate asked for', () => {
    const n = 100_000;
    let sum = 0;
    let hits = 0;
    for (let i = 0; i < n; i += 1) {
      sum += exponential(s, 4, i, 2);
      if (chance(s, 0.3, i, 4)) hits += 1;
    }
    expect(sum / n).toBeCloseTo(4, 1);
    expect(hits / n).toBeCloseTo(0.3, 2);
  });
});

describe('white noise on a grid', () => {
  const s = stream(7, STREAM.test, 2);

  it('agrees with itself wherever a stretch starts and ends', () => {
    const whole = new Float32Array(4096);
    fillNormal(s, -1000, whole);
    for (const [first, count] of [
      [-1000, 1],
      [-999, 2],
      [-513, 1027],
      [0, 3],
      [1, 3],
      [2000, 1096]
    ] as const) {
      const part = new Float32Array(count);
      fillNormal(s, first, part);
      expect(Array.from(part)).toEqual(Array.from(whole.subarray(first + 1000, first + 1000 + count)));
    }
  });

  it('is white: mean 0, variance 1, no correlation from one sample to the next', () => {
    const x = new Float64Array(200_000);
    fillNormal(s, 0, x);
    let sum = 0;
    let squares = 0;
    let lagged = 0;
    for (let i = 0; i < x.length; i += 1) {
      sum += x[i]!;
      squares += x[i]! * x[i]!;
      if (i > 0) lagged += x[i]! * x[i - 1]!;
    }
    expect(sum / x.length).toBeCloseTo(0, 2);
    expect(squares / x.length).toBeCloseTo(1, 1);
    expect(lagged / x.length).toBeCloseTo(0, 2);
  });

  it('writes only where it is told to', () => {
    const out = new Float32Array(8).fill(99);
    fillNormal(s, 10, out, 2, 3);
    expect([out[0], out[1], out[5], out[6], out[7]]).toEqual([99, 99, 99, 99, 99]);
    expect(out[2]).not.toBe(99);
  });
});

describe('white noise for sums', () => {
  const s = stream(7, STREAM.test, 3);

  it('agrees with itself wherever a stretch starts and ends', () => {
    const whole = new Float32Array(4096);
    fillNoise(s, -1000, whole);
    for (const [first, count] of [
      [-1000, 1],
      [-999, 2],
      [-998, 3],
      [-997, 9],
      [-513, 1027],
      [0, 3],
      [1, 3],
      [2, 2],
      [3, 1],
      [2000, 1096]
    ] as const) {
      const part = new Float32Array(count);
      fillNoise(s, first, part);
      expect(Array.from(part)).toEqual(Array.from(whole.subarray(first + 1000, first + 1000 + count)));
    }
  });

  it('is white: mean 0, variance 1, no correlation between neighbours, even over its range', () => {
    const x = new Float64Array(400_000);
    fillNoise(s, 0, x);
    let sum = 0;
    let squares = 0;
    let fourth = 0;
    const lagged = [0, 0, 0, 0];
    for (let i = 0; i < x.length; i += 1) {
      sum += x[i]!;
      squares += x[i]! * x[i]!;
      fourth += x[i]! ** 4;
      for (let lag = 1; lag <= 4; lag += 1) if (i >= lag) lagged[lag - 1]! += x[i]! * x[i - lag]!;
    }
    expect(sum / x.length).toBeCloseTo(0, 2);
    expect(squares / x.length).toBeCloseTo(1, 2);
    for (const value of lagged) expect(value / x.length).toBeCloseTo(0, 2);
    // A value even over its range has a fourth moment of 9/5; a bell-shaped one has 3.
    expect(fourth / x.length).toBeCloseTo(1.8, 1);
    expect(Math.max(...x.subarray(0, 50_000))).toBeLessThan(1.7321);
  });

  it('writes only where it is told to', () => {
    const out = new Float32Array(12).fill(99);
    fillNoise(s, 10, out, 2, 7);
    expect([out[0], out[1], out[9], out[10], out[11]]).toEqual([99, 99, 99, 99, 99]);
    for (let i = 2; i < 9; i += 1) expect(out[i]).not.toBe(99);
  });

  it('has nothing to do with the bell-shaped noise of the same stream', () => {
    const even = new Float64Array(20_000);
    const bell = new Float64Array(20_000);
    fillNoise(s, 0, even);
    fillNormal(s, 0, bell);
    let both = 0;
    for (let i = 0; i < even.length; i += 1) both += even[i]! * bell[i]!;
    expect(both / even.length).toBeCloseTo(0, 1);
  });
});
