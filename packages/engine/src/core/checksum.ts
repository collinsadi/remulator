// A checksum of a run of numbers, for proving that two runs are the same to the last bit.
//
// It reads 32-bit words with the byte order stated, so the same numbers give the same checksum on
// every machine. It is for telling runs apart, not for keeping secrets.

type Numbers = Float32Array | Float64Array | Int16Array | Int32Array | Uint8Array | Uint32Array;

function mix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export interface Checksum {
  /** Adds a run of numbers to what has been read so far. */
  add(values: Numbers): Checksum;
  /** Sixteen hexadecimal digits for everything read so far. */
  digest(): string;
}

export function checksum(): Checksum {
  let h1 = 0x243f6a88;
  let h2 = 0x85a308d3;
  let words = 0;

  function word(w: number): void {
    h1 = Math.imul(h1 ^ w, 0x9e3779b1);
    h1 = (h1 << 13) | (h1 >>> 19);
    h2 = (Math.imul(h2, 0x01000193) + w) | 0;
    h2 ^= h2 >>> 15;
    words += 1;
  }

  const self: Checksum = {
    add(values) {
      const view = new DataView(values.buffer, values.byteOffset, values.byteLength);
      const whole = values.byteLength - (values.byteLength % 4);
      for (let at = 0; at < whole; at += 4) word(view.getUint32(at, true));
      for (let at = whole; at < values.byteLength; at += 1) word(view.getUint8(at));
      return self;
    },
    digest() {
      const a = mix(h1 ^ words);
      const b = mix(h2 + words);
      return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
    }
  };
  return self;
}

/** The checksum of one run of numbers. */
export function checksumOf(values: Numbers): string {
  return checksum().add(values).digest();
}
