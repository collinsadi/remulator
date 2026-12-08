import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pixelsOf, toneOf } from '../scripts/packing/pictures.ts';

/** A PNG of eight bits a channel, written row by row with the filter each row asks for. */
function png(wide: number, tall: number, kind: 0 | 2 | 6, rows: number[][], filters: number[] = []): Uint8Array {
  const chunk = (name: string, body: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + body.length);
    new DataView(out.buffer).setUint32(0, body.length);
    out.set(
      [...name].map((letter) => letter.charCodeAt(0)),
      4
    );
    out.set(body, 8);
    // A reader that does not check the sum is what is tested: the sum is left as nothing.
    return out;
  };
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, wide);
  view.setUint32(4, tall);
  header.set([8, kind, 0, 0, 0], 8);
  const channels = { 0: 1, 2: 3, 6: 4 }[kind];
  const raw: number[] = [];
  rows.forEach((row, y) => {
    const filter = filters[y] ?? 0;
    raw.push(filter);
    row.forEach((value, x) => {
      const left = x >= channels ? row[x - channels]! : 0;
      const up = y > 0 ? rows[y - 1]![x]! : 0;
      const corner = x >= channels && y > 0 ? rows[y - 1]![x - channels]! : 0;
      const paeth = (): number => {
        const [toLeft, toUp, toCorner] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        return toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
      };
      const guess = [0, left, up, (left + up) >> 1, paeth()][filter]!;
      raw.push((value - guess) & 255);
    });
  });
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(new Uint8Array(raw))),
    chunk('IEND', new Uint8Array())
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

describe('a PNG read for packing', () => {
  it('gives back the pixels that were written, whichever way each row was packed', () => {
    const rows = [0, 1, 2, 3, 4].map((y) => Array.from({ length: 12 }, (_, x) => (x * 37 + y * 91 + ((x * y) % 7) * 13) % 256));
    const read = pixelsOf(png(4, 5, 2, rows, [0, 1, 2, 3, 4]));
    expect(read).toMatchObject({ wide: 4, tall: 5, channels: 3 });
    expect([...read.data]).toEqual(rows.flat());
  });

  it('reads a picture of one channel and one of four', () => {
    expect(pixelsOf(png(3, 1, 0, [[7, 8, 9]])).channels).toBe(1);
    expect([
      ...pixelsOf(
        png(
          1,
          2,
          6,
          [
            [1, 2, 3, 4],
            [5, 6, 7, 8]
          ],
          [0, 2]
        )
      ).data
    ]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('refuses what is not a PNG', () => {
    expect(() => pixelsOf(new Uint8Array(64))).toThrow(/not a PNG/);
  });
});

describe("the tone of a skin's picture, read when it is packed", () => {
  const flat = (red: number, green: number, blue: number, wide = 128): ReturnType<typeof pixelsOf> => ({
    wide,
    tall: wide,
    channels: 3,
    data: new Uint8Array(wide * wide * 3).map((_, at) => [red, green, blue][at % 3]!)
  });

  it('is what a surface of that colour gives back of red, green and blue light', () => {
    // A screen's 188 is half the light, and 128 a little over a fifth of it.
    const tone = toneOf(flat(188, 128, 64))!;
    expect(tone[0]).toBeCloseTo(0.5, 1);
    expect(tone[1]).toBeCloseTo(0.2158, 2);
    expect(tone[2]).toBeCloseTo(0.0513, 2);
  });

  it('is counted only where there is skin: the unused corners of a picture are black', () => {
    const half = flat(188, 128, 64);
    half.data.fill(0, 0, half.data.length / 2);
    expect(toneOf(half)![0]).toBeCloseTo(toneOf(flat(188, 128, 64))![0], 5);
    expect(toneOf(flat(0, 0, 0))).toBeNull();
    // A picture of measures has no tone.
    expect(toneOf({ wide: 64, tall: 64, channels: 1, data: new Uint8Array(64 * 64).fill(200) })).toBeNull();
  });
});
