// A sleeper's pictures, packed as KTX2 by the Khronos Group's own tool: a graphics card keeps
// such a picture as it is sent, a quarter of the size a PNG is opened to, and it is unpacked off
// the page's own thread. Which pictures are packed, and how, is a table kept beside the asset
// tools: only those whose packing does not change what is seen.
//
// The tool is not installed. It is laid out inside the asset build's cache by its fetch step,
// which holds the package to the hash its lock file names.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';

/** How a picture is packed: with nearly nothing lost (UASTC), smaller and with more lost (ETC1S), or not at all. */
export type Codec = 'uastc' | 'etc1s' | 'png';

const LOCK = 'tools/assets/sources.lock.json';
const CACHE = 'tools/assets/cache';

/** Where the tool is, laid out in the cache. Throws, saying how to fetch it, if it is not there. */
export function ktxTool(): string {
  const { sources } = JSON.parse(readFileSync(LOCK, 'utf8')) as { sources: { name: string; sha256: string; version: string }[] };
  const source = sources.find((one) => one.name === 'ktx-software');
  if (!source) throw new Error(`${LOCK} names no ktx-software`);
  const laid = join(CACHE, `ktx-software-${source.sha256.slice(0, 12)}`, 'expanded');
  const part = (kind: string): string => join(laid, `KTX-Software-${source.version}-Darwin-arm64-${kind}.pkg`, 'Payload', 'usr', 'local');
  const tool = join(part('tools'), 'bin', 'ktx');
  if (!existsSync(tool)) throw new Error('The KTX2 tool is not laid out: fetch and unpack "ktx-software" with the asset tools first.');
  // The tool looks for its library beside itself: the package keeps the two apart.
  const beside = join(part('tools'), 'lib', 'libktx.4.dylib');
  if (!existsSync(beside)) {
    mkdirSync(dirname(beside), { recursive: true });
    copyFileSync(join(part('library'), 'lib', 'libktx.4.dylib'), beside);
  }
  return tool;
}

/** A PNG's pixels: eight bits a channel, one to four channels, row after row from the top. */
export interface Pixels {
  wide: number;
  tall: number;
  channels: number;
  data: Uint8Array;
}

/** Reads a PNG of eight bits a channel that is not interlaced: the kind the asset build writes. */
export function pixelsOf(png: Uint8Array): Pixels {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (view.getUint32(0) !== 0x89504e47) throw new Error('not a PNG');
  let [at, wide, tall, kind] = [8, 0, 0, -1];
  const packed: Uint8Array[] = [];
  while (at < png.length) {
    const [length, name] = [view.getUint32(at), String.fromCharCode(...png.subarray(at + 4, at + 8))];
    const body = png.subarray(at + 8, at + 8 + length);
    if (name === 'IHDR') {
      [wide, tall, kind] = [view.getUint32(at + 8), view.getUint32(at + 12), body[9]!];
      if (body[8] !== 8 || body[12] !== 0) throw new Error('only PNGs of eight bits a channel, not interlaced, are read');
    } else if (name === 'IDAT') packed.push(body);
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[kind];
  if (!channels) throw new Error('a PNG with a palette is not read');
  const raw = inflateSync(Buffer.concat(packed));
  const row = wide * channels;
  const data = new Uint8Array(row * tall);
  for (let y = 0; y < tall; y += 1) {
    const filter = raw[y * (row + 1)]!;
    const [from, to] = [y * (row + 1) + 1, y * row];
    for (let x = 0; x < row; x += 1) {
      const left = x >= channels ? data[to + x - channels]! : 0;
      const up = y > 0 ? data[to + x - row]! : 0;
      const corner = x >= channels && y > 0 ? data[to + x - row - channels]! : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const [toLeft, toUp, toCorner] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
      }
      data[to + x] = (raw[from + x]! + guess) & 255;
    }
  }
  return { wide, tall, channels, data };
}

/**
 * The colour of a skin's picture, as the stage works it out from a picture it can read: the mean
 * of what it gives back of red, green and blue light, each as a share, counted over a copy of it
 * sixty-four pixels a side and only where there is skin. A packed picture cannot be read on the
 * stage, so its tone is read here and said with it.
 */
export function toneOf(picture: Pixels): [number, number, number] | null {
  if (picture.channels < 3) return null;
  const SIDE = 64;
  const [across, down] = [picture.wide / SIDE, picture.tall / SIDE];
  const lit = (value: number): number => (value <= 10.31 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const sum = [0, 0, 0];
  let count = 0;
  for (let row = 0; row < SIDE; row += 1)
    for (let column = 0; column < SIDE; column += 1) {
      // One pixel of the small copy: the mean of the pixels it covers, as a screen's numbers.
      const small = [0, 0, 0];
      let held = 0;
      for (let y = Math.floor(row * down); y < Math.floor((row + 1) * down); y += 1)
        for (let x = Math.floor(column * across); x < Math.floor((column + 1) * across); x += 1) {
          const at = (y * picture.wide + x) * picture.channels;
          small[0]! += picture.data[at]!;
          small[1]! += picture.data[at + 1]!;
          small[2]! += picture.data[at + 2]!;
          held += 1;
        }
      const [red, green, blue] = small.map((part) => lit(Math.round(part / Math.max(1, held)))) as [number, number, number];
      if (0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.004) continue;
      sum[0]! += red;
      sum[1]! += green;
      sum[2]! += blue;
      count += 1;
    }
  return count ? [sum[0]! / count, sum[1]! / count, sum[2]! / count] : null;
}

/**
 * Writes a PNG as a KTX2 picture with every level of detail below it. `colour` says that its
 * numbers are colours as a screen shows them, and not measures.
 */
export function packPicture(
  tool: string,
  from: string,
  into: string,
  codec: Exclude<Codec, 'png'>,
  colour: boolean,
  channels: number
): void {
  const format = `${channels === 1 ? 'R8' : channels === 4 ? 'R8G8B8A8' : 'R8G8B8'}_${colour ? 'SRGB' : 'UNORM'}`;
  const how =
    codec === 'uastc'
      ? // As good as the codec does, and then packed again without loss, as hard as that is done.
        ['--encode', 'uastc', '--uastc-quality', '4', '--zstd', '20']
      : ['--encode', 'basis-lz', '--clevel', '5', '--qlevel', '255'];
  execFileSync(tool, ['create', '--format', format, '--assign-tf', colour ? 'srgb' : 'linear', ...how, '--generate-mipmap', from, into], {
    stdio: ['ignore', 'ignore', 'pipe']
  });
}
