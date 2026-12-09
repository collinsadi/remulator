import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAST } from '@remulator/engine';
import * as THREE from 'three/webgpu';
import {
  BENDS,
  BROWS,
  COMB,
  FULLEST,
  LASHES,
  LAYER,
  LONGEST,
  MOST_LAYERS,
  cropOf,
  grownTriangles,
  lightness,
  noLighter,
  shadeUnder,
  type Hair
} from '../src/stage/hair.ts';

const coily: Hair = { type: 'coily', style: 'short-crop', density: 0.8, lengthCm: 2 };

describe('a crop of hair', () => {
  it('is drawn for short hair, and not for a bare head or for hair worn long', () => {
    expect(cropOf(coily)).not.toBeNull();
    expect(cropOf({ ...coily, style: 'shaved', density: 0, lengthCm: 0 })).toBeNull();
    expect(cropOf({ ...coily, density: 0 })).toBeNull();
    for (const style of ['braids', 'cornrows', 'locs'] as const) expect(cropOf({ ...coily, style, lengthCm: 30 })).toBeNull();
    expect(cropOf({ ...coily, type: 'wavy', style: 'loose', lengthCm: 30 })).toBeNull();
  });

  it('is drawn for hair worn loose while it is short enough to stand, and for coily hair worn loose at any length', () => {
    expect(cropOf({ ...coily, type: 'straight', style: 'loose', lengthCm: 4 })).not.toBeNull();
    expect(cropOf({ ...coily, type: 'straight', style: 'loose', lengthCm: 5 })).toBeNull();
    // Coily hair does not hang: it stands out from the head, about half as far as it is long, and no further than shells can stand for.
    const [short, long, longest] = [5, 20, 60].map((lengthCm) => cropOf({ ...coily, style: 'loose', lengthCm })!);
    expect(short.length).toBeLessThan(long.length);
    expect(long.length).toBeGreaterThan(LONGEST);
    expect(longest.length).toBeCloseTo(0.55 * FULLEST);
    expect(longest.layers).toBe(MOST_LAYERS);
  });

  it('stands as far off the head as the hair is long, less what it loses by winding', () => {
    // Hair of a few millimetres: too short to bend over, whatever its kind.
    const short = { ...coily, lengthCm: 0.8 };
    const straight = cropOf({ ...short, type: 'straight' })!;
    const wound = cropOf(short)!;
    expect(straight.length).toBeGreaterThan(0.0072);
    expect(straight.length).toBeLessThanOrEqual(0.008);
    expect(wound.length).toBeLessThan(0.75 * straight.length);
    expect(wound.wind).toBeGreaterThan(4 * straight.wind);
    expect(wound.turns).toBeGreaterThan(4 * straight.turns);
    // Coily hair grows in locks: fewer of them across the head, each with room to wind.
    expect(wound.across).toBeLessThan(straight.across);
    // A hair and its winding stay inside the room the hair has, and its neighbour's half.
    for (const type of ['straight', 'wavy', 'curly', 'coily'] as const) {
      const crop = cropOf({ ...coily, type })!;
      expect(0.35 + crop.wind + crop.thick).toBeLessThan(1);
    }
  });

  it('bends over where it is straight or wavy and long enough to, and stands little higher for being longer', () => {
    const [two, three] = [cropOf({ ...coily, type: 'straight', lengthCm: 2 })!, cropOf({ ...coily, type: 'straight', lengthCm: 3 })!];
    // Two centimetres of straight hair lie over: what stands of them is under one.
    expect(two.length).toBeGreaterThan(0.9 * BENDS.from);
    expect(two.length).toBeLessThan(0.011);
    expect(three.length).toBeGreaterThan(two.length);
    expect(three.length - two.length).toBeLessThan(0.002);
    expect(cropOf({ ...coily, type: 'wavy', lengthCm: 3 })!.length).toBeLessThan(0.012);
    // Curly and coily hair holds itself up: it stands by its length.
    expect(cropOf({ ...coily, type: 'curly', lengthCm: 3 })!.length).toBeGreaterThan(0.015);
    // Stubble does not bend, and a hair that lies over still winds as one of its whole length does.
    expect(cropOf({ ...coily, type: 'straight', style: 'shaved', lengthCm: 0.2 })!.length).toBeLessThanOrEqual(0.002);
    expect(three.turns).toBeCloseTo(1.5 * two.turns);
  });

  it('has a layer for every millimetre or so of its length, and no more than can be afforded', () => {
    expect(cropOf(coily)!.layers).toBe(Math.round(cropOf(coily)!.length / LAYER));
    expect(cropOf({ ...coily, style: 'loose', lengthCm: 12 })!.layers).toBe(MOST_LAYERS);
    // Hair longer than shells can stand for is drawn at their limit.
    const longest = cropOf({ ...coily, type: 'straight', lengthCm: 30 })!.length;
    expect(longest).toBeLessThanOrEqual(LONGEST);
    expect(longest).toBe(cropOf({ ...coily, type: 'straight', lengthCm: LONGEST * 100 })!.length);
    // Stubble on a shaved head is a millimetre or two, in a few layers.
    const stubble = cropOf({ ...coily, style: 'shaved', lengthCm: 0.4 })!;
    expect(stubble.length).toBeLessThanOrEqual(0.002);
    expect(stubble.layers).toBe(3);
  });

  it('is thinner for a thinner head of hair, and shades the skin under it less', () => {
    const full = cropOf({ ...coily, density: 1 })!;
    const thin = cropOf({ ...coily, density: 0.2 })!;
    expect(full.density).toBe(1);
    expect(thin.density).toBeLessThan(full.density);
    expect(shadeUnder(null)).toBe(1);
    expect(shadeUnder(full)).toBeLessThan(shadeUnder(thin));
    expect(shadeUnder(full)).toBeGreaterThan(0);
    expect(shadeUnder(cropOf({ ...coily, style: 'shaved', lengthCm: 0.1 }))).toBeGreaterThan(shadeUnder(full));
  });

  it('lies, combed back, where it is straight and long enough to bend over', () => {
    const kai = CAST.find((one) => one.id === 'kai')!.profile.hair;
    const lying = cropOf(kai)!;
    // Three centimetres of straight hair: about one stands and two lie along the head.
    expect(lying.lies).toBeGreaterThan(0.015);
    expect(lying.lies! + lying.length).toBeLessThan(0.031);
    // Coily hair stands at any length, and stubble is too short to bend.
    expect(cropOf(CAST.find((one) => one.id === 'sam')!.profile.hair)!.lies).toBeUndefined();
    expect(cropOf({ ...kai, lengthCm: 0.6 })!.lies).toBeUndefined();
    expect(COMB.row).toBeLessThan(0.001);
  });

  it('shades the scalp less, and is less dark at its roots, the lighter it is', () => {
    const black = new THREE.Color().setRGB(0.012, 0.008, 0.006, THREE.LinearSRGBColorSpace);
    const brown = new THREE.Color().setRGB(0.045, 0.025, 0.015, THREE.LinearSRGBColorSpace);
    const grey = new THREE.Color().setRGB(0.46, 0.45, 0.44, THREE.LinearSRGBColorSpace);
    // Black and brown hair are dark: nothing changes for them. Grey is as light as hair gets.
    expect([lightness(black), lightness(brown), lightness(grey)]).toEqual([0, 0, 1]);
    const crop = cropOf({ type: 'straight', style: 'short-crop', density: 0.25, lengthCm: 3 })!;
    expect(shadeUnder(crop, 0)).toBe(shadeUnder(crop));
    expect(shadeUnder(crop, 1)).toBeGreaterThan(shadeUnder(crop, 0) + 0.25);
    expect(shadeUnder(crop, 1)).toBeLessThan(1);
    expect(shadeUnder(null, 1)).toBe(1);
  });

  it('gives brows and lashes no more than so much of the light, whatever the hair on the head does', () => {
    const grey = new THREE.Color().setRGB(0.46, 0.45, 0.44, THREE.LinearSRGBColorSpace);
    const dark = new THREE.Color().setRGB(0.012, 0.008, 0.006, THREE.LinearSRGBColorSpace);
    const reflects = (colour: THREE.Color): number => 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
    const brows = noLighter(grey, 0.16);
    expect(reflects(brows)).toBeCloseTo(0.16, 5);
    // The same hue, darker; and the hair's own colour is left as it was.
    expect(brows.r / brows.g).toBeCloseTo(grey.r / grey.g, 5);
    expect(reflects(grey)).toBeGreaterThan(0.4);
    // Dark hair is not made darker: it is the same colour, itself.
    expect(noLighter(dark, 0.16)).toBe(dark);
  });

  it('can be drawn for the sleepers of the cast whose hair is short', () => {
    const drawn = CAST.filter((one) => cropOf(one.profile.hair)).map((one) => one.id);
    expect(drawn).toEqual(['sam', 'kai']);
    expect(BROWS.length).toBeLessThan(0.006);
  });
});

describe('the triangles hair grows on', () => {
  it('are those with a corner where the picture says any grows', () => {
    // Four corners in a row across the square, and hair on the right half of it.
    const uvs = [0.1, 0.5, 0.4, 0.5, 0.6, 0.5, 0.9, 0.5];
    const grows = (u: number): number => (u > 0.5 ? 1 : 0);
    expect([...grownTriangles([0, 1, 1, 0, 1, 2, 1, 2, 3], uvs, grows)]).toEqual([0, 1, 2, 1, 2, 3]);
    expect(grownTriangles([0, 1, 1], uvs, grows)).toHaveLength(0);
    // A trace of hair is not hair.
    expect(grownTriangles([0, 1, 2], uvs, () => 0.02)).toHaveLength(0);
  });
});

describe('the lashes', () => {
  it("are as many across a band as the build reckoned with when it set a lid's second band half a lash along", () => {
    const build = readFileSync(join(import.meta.dirname, '../../tools/assets/src/remulator_assets/lashes.py'), 'utf8');
    expect(Number(/^ACROSS = (\d+)$/m.exec(build)?.[1])).toBe(LASHES);
  });
});
