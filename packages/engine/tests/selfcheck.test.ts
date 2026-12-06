import { describe, expect, it } from 'vitest';
import { checksumOf } from '../src/core/checksum.ts';
import { fingerprint, nightCheck, selfCheck } from '../src/selfcheck.ts';

// The same bits on every machine. These checksums were taken once and must never change. A
// different answer means the engine's maths, its random numbers or its transform no longer give
// the same bits everywhere, or that one of them was changed on purpose, in which case every night
// changes with it and the engine's model version has to move.
describe("the engine's self-check", () => {
  it('gives the answers it always has', () => {
    expect(selfCheck()).toEqual({
      maths: 'ba5391e29f2f3701',
      noise: '370809a91ba280cf',
      transform: '541e56359842e56c55f3dc0d02b93e50'
    });
  });

  it('checks a whole night too, and sums it all up in eight characters', () => {
    const night = nightCheck();
    expect(night.stages).toMatch(/^[0-9a-f]{16}$/);
    expect(night.signals).toMatch(/^[0-9a-f]{16}$/);
    expect(nightCheck()).toEqual(night);
    expect(fingerprint()).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint()).toBe(fingerprint());
  });

  it('tells apart runs that differ in one bit', () => {
    const a = new Float32Array([1, 2, 3, 4]);
    const b = new Float32Array([1, 2, 3, 4.000000476837158]);
    expect(checksumOf(a)).toBe(checksumOf(Float32Array.from(a)));
    expect(checksumOf(a)).not.toBe(checksumOf(b));
    expect(checksumOf(new Float32Array([1, 2]))).not.toBe(checksumOf(new Float32Array([2, 1])));
  });
});
