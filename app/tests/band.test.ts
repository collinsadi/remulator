import { describe, expect, it } from 'vitest';
import { AS_DESIGNED, deviceById, landing, landings, scalpRadiusOf, siteDirections } from '@remulator/engine';
import type { FitState } from '@remulator/engine';
import { BAND, MAKES, bandOn, placer } from '../src/stage/band.ts';
import type { Holding, Shape } from '../src/stage/band.ts';
import { headMap } from '../src/stage/headmap.ts';
import type { Vec3 } from '../src/stage/headmap.ts';

// A head to try a band on: an egg, longer from front to back than from side to side and taller
// still, with its middle off the origin, and a block standing off each side of it for an ear.
const CENTRE: Vec3 = [0.01, 1.2, -0.02];
const HALF: Vec3 = [0.078, 0.11, 0.095];
const ROWS = 72;
const ROUND = 144;

function egg(): { positions: number[]; index: number[]; uvs: number[] } {
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= ROWS; row += 1) {
    const up = (row / ROWS - 0.5) * Math.PI;
    for (let step = 0; step <= ROUND; step += 1) {
      const round = (step / ROUND) * 2 * Math.PI;
      positions.push(
        CENTRE[0] + HALF[0] * Math.sin(round) * Math.cos(up),
        CENTRE[1] + HALF[1] * Math.sin(up),
        CENTRE[2] + HALF[2] * Math.cos(round) * Math.cos(up)
      );
      uvs.push(step / ROUND, row / ROWS);
    }
  }
  for (let row = 0; row < ROWS; row += 1)
    for (let step = 0; step < ROUND; step += 1) {
      const a = row * (ROUND + 1) + step;
      index.push(a, a + 1, a + ROUND + 1, a + 1, a + ROUND + 2, a + ROUND + 1);
    }
  // An ear on each side: a slab that stands off the head below the level of its middle, and reaches back over the place behind it.
  for (const side of [1, -1]) {
    const first = positions.length / 3;
    for (const [x, y, z] of [
      [0.079, -0.055, -0.04],
      [0.105, -0.055, -0.04],
      [0.105, -0.03, -0.04],
      [0.079, -0.03, -0.04],
      [0.079, -0.055, 0.012],
      [0.105, -0.055, 0.012],
      [0.105, -0.03, 0.012],
      [0.079, -0.03, 0.012]
    ] as const) {
      positions.push(CENTRE[0] + side * x, CENTRE[1] + y, CENTRE[2] + z);
      uvs.push(0.99, 0.01);
    }
    for (const [a, b, c, d] of [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [0, 3, 7, 4]
    ] as const)
      index.push(first + a, first + b, first + c, first + a, first + c, first + d);
  }
  return { positions, index, uvs };
}

/** How far the egg's own skin is from its middle along a way. */
const skinAlong = (way: Vec3): number => 1 / Math.hypot(way[0] / HALF[0], way[1] / HALF[1], way[2] / HALF[2]);
const long = (one: Vec3): number => Math.hypot(...one);
const unit = (one: Vec3): Vec3 => [one[0] / long(one), one[1] / long(one), one[2] / long(one)];

const mesh = egg();
const head = headMap(mesh.positions, mesh.index, mesh.uvs, CENTRE);
const directions = siteDirections();
// The head's own sites: where each of the engine's directions meets the egg.
const sites: Record<string, Vec3> = {};
for (const [name, way] of Object.entries(directions)) {
  const far = skinAlong(way);
  sites[name] = [CENTRE[0] + way[0] * far, CENTRE[1] + way[1] * far, CENTRE[2] + way[2] * far];
}
const place = placer(sites, directions, CENTRE);
const RADIUS = scalpRadiusOf(0.57);
const band = deviceById('forehead-4');
const worn = (fit: FitState, hair: (uv: readonly [number, number]) => number = () => 0) =>
  bandOn({ head, place, landed: (way) => landing(way, fit, RADIUS), electrodes: landings(band, fit, RADIUS), hair });

describe('the map of a head', () => {
  it('says how far the skin is from the middle of the head, whichever way is asked', () => {
    for (const way of [
      [0, 0, 1],
      [0, 0, -1],
      [0, 1, 0],
      [0.5, 0.5, 0.7],
      [-0.6, 0.2, -0.77],
      [0.3, -0.4, 0.86]
    ] as Vec3[]) {
      const told = head.outer(unit(way));
      expect(Math.abs(told - skinAlong(unit(way)))).toBeLessThan(0.0006);
      // Where nothing stands off the head, the nearest skin is the furthest.
      expect(head.inner(unit(way))).toBeCloseTo(told, 6);
    }
  });

  it('has the ear as the furthest skin where one stands off the head, and the head under it as the nearest', () => {
    const toEar = unit([1, -0.4, -0.1]);
    expect(head.outer(toEar)).toBeGreaterThan(0.085);
    expect(Math.abs(head.inner(toEar) - skinAlong(toEar))).toBeLessThan(0.0006);
    // Over the ear the head is all there is.
    const over = unit([1, 0.1, 0]);
    expect(head.outer(over)).toBeCloseTo(head.inner(over), 6);
  });

  it('says where on the square of the skin a way out of the head ends', () => {
    const [u, v] = head.uvAt(unit([1, 0.5, 0]));
    expect(u).toBeCloseTo(0.25, 1);
    expect(v).toBeGreaterThan(0.55);
    expect(v).toBeLessThan(0.75);
    // The furthest skin toward an ear is the ear, and its place on the square is the ear's.
    expect(head.uvAt(unit([1, -0.4, -0.1]))).toEqual([expect.closeTo(0.99, 5), expect.closeTo(0.01, 5)]);
    expect(headMap(mesh.positions, mesh.index, null, CENTRE).uvAt([0, 0, 1])).toEqual([0.5, 0.5]);
  });
});

describe('the way from the engine to a head', () => {
  it("leads from a site's direction to where the head has that site", () => {
    for (const name of ['Fpz', 'AF7', 'TP9', 'Oz', 'Cz', 'T8']) {
      const to = place(directions[name as keyof typeof directions]);
      const site = sites[name]!;
      expect([to[0] + CENTRE[0], to[1] + CENTRE[1], to[2] + CENTRE[2]]).toEqual([site[0], site[1], site[2]]);
    }
  });

  it('leads between sites to between where they are, with no jump from one to the next', () => {
    let before = unit(place([Math.sin(0), 0, Math.cos(0)]));
    for (let step = 1; step <= 720; step += 1) {
      const round = (step / 720) * 2 * Math.PI;
      const now = unit(place([Math.sin(round), 0, Math.cos(round)]));
      // Half a degree round the engine's ball is about half a degree round the head: never three times that, and never back.
      const moved = Math.acos(Math.min(1, before[0] * now[0] + before[1] * now[1] + before[2] * now[2]));
      expect(moved).toBeLessThan((1.5 * Math.PI) / 180);
      expect(moved).toBeGreaterThan(0);
      // And on this head, whose sites are where the engine's directions meet it, it is the same way.
      expect(Math.acos(Math.min(1, now[0] * Math.sin(round) + now[2] * Math.cos(round)))).toBeLessThan((2 * Math.PI) / 180);
      before = now;
    }
  });
});

describe('a band on a head', () => {
  const designed = worn(AS_DESIGNED);

  it('lies round the head with no part of it inside the skin', () => {
    expect(designed.clearance).toBeGreaterThanOrEqual(BAND.lift - 1e-9);
    // Every point of the strip is outside the egg, and none is far off it.
    const { positions } = designed.strip;
    let [least, most] = [Infinity, 0];
    for (let at = 0; at < positions.length; at += 3) {
      const from: Vec3 = [positions[at]! - CENTRE[0], positions[at + 1]! - CENTRE[1], positions[at + 2]! - CENTRE[2]];
      const off = long(from) - skinAlong(unit(from));
      least = Math.min(least, off);
      most = Math.max(most, off);
    }
    expect(least).toBeGreaterThan(0);
    expect(most).toBeLessThan(BAND.thick + 0.004);
    // It goes all the way round, at the level of the head's middle.
    expect(positions.length).toBe(3 * BAND.round * 2 * BAND.across);
    // It is flat: its middle is in one flat all the way round, a little above the ring its electrodes are on.
    const { normal, height, half } = designed.under;
    expect(Math.abs(normal[1])).toBeGreaterThan(0.99);
    expect(Math.abs(height)).toBeCloseTo(BAND.above, 3);
    expect(half).toBe(BAND.wide[0] / 2);
    // The box of its workings is on its middle, over the middle of the forehead.
    expect(designed.box.at[2]).toBeGreaterThan(CENTRE[2] + 0.09);
    expect(Math.abs(designed.box.at[0] - CENTRE[0])).toBeLessThan(0.002);
    expect(Math.abs(designed.box.at[1] - CENTRE[1] - BAND.above)).toBeLessThan(0.002);
  });

  it('has each electrode on its outer face, where the engine has the electrode', () => {
    const lie = landings(band, AS_DESIGNED, RADIUS);
    expect(designed.electrodes.map((one) => one.place).sort()).toEqual(lie.map((one) => one.place).sort());
    for (const one of lie) {
      const seat = designed.electrodes.find((other) => other.place === one.place)!;
      const from: Vec3 = [seat.at[0] - CENTRE[0], seat.at[1] - CENTRE[1], seat.at[2] - CENTRE[2]];
      // The way to it from the middle of the head is the way to where the engine has the electrode.
      const way = unit(place(one.at));
      const off = Math.acos(Math.min(1, unit(from)[0] * way[0] + unit(from)[1] * way[1] + unit(from)[2] * way[2]));
      expect(off).toBeLessThan(1e-6);
      // It is outside the skin by the band's thickness and what the band is lifted by, or a little more where it is drawn tight.
      const out = long(from) - head.inner(way);
      expect(out).toBeGreaterThan(BAND.tab.thick);
      expect(out).toBeLessThan(BAND.thick + 0.004);
      expect(long(seat.out)).toBeCloseTo(1);
      expect(long(seat.along)).toBeCloseTo(1);
    }
  });

  it('has a tab behind each ear it listens behind, on the head and not on the ear', () => {
    expect(designed.tabs).toHaveLength(2);
    for (const tab of designed.tabs) {
      let [lowest, furthest] = [Infinity, 0];
      for (let at = 0; at < tab.positions.length; at += 3) {
        const from: Vec3 = [tab.positions[at]! - CENTRE[0], tab.positions[at + 1]! - CENTRE[1], tab.positions[at + 2]! - CENTRE[2]];
        expect(long(from)).toBeGreaterThan(skinAlong(unit(from)));
        lowest = Math.min(lowest, from[1]);
        furthest = Math.max(furthest, long(from) - skinAlong(unit(from)));
      }
      // It hangs from the strip to below its electrode, and lies on the head all the way.
      expect(lowest).toBeLessThan(-0.03);
      expect(furthest).toBeLessThan(BAND.tab.thick + 0.003);
    }
  });

  it('has an arm up from the strip to every electrode that lies above it, so that none is left out', () => {
    // A headset that listens over the top of the head as well as round it.
    const headset = deviceById('saline-14');
    const all = landings(headset, AS_DESIGNED, RADIUS);
    const over = bandOn({ head, place, landed: (way) => landing(way, AS_DESIGNED, RADIUS), electrodes: all, hair: () => 0 });
    // Every electrode the engine listens at has a seat: a mark can be drawn for each.
    expect(over.electrodes.map((seat) => seat.place).sort()).toEqual(all.map((electrode) => electrode.place).sort());
    const above = all.filter((electrode) => unit(electrode.designed)[1] >= 0.05);
    expect(above.length).toBeGreaterThanOrEqual(6);
    for (const electrode of above) {
      const seat = over.electrodes.find((one) => one.place === electrode.place)!;
      const from: Vec3 = [seat.at[0] - CENTRE[0], seat.at[1] - CENTRE[1], seat.at[2] - CENTRE[2]];
      // The seat is where the engine has the electrode, just off the skin.
      const way = unit(place(electrode.at));
      expect(unit(from)[0] * way[0] + unit(from)[1] * way[1] + unit(from)[2] * way[2]).toBeGreaterThan(0.999);
      const out = long(from) - head.inner(way);
      expect(out).toBeGreaterThan(BAND.tab.thick);
      expect(out).toBeLessThan(BAND.thick + 0.004);
      // And above the strip.
      expect(from[1]).toBeGreaterThan(BAND.wide[0] / 2);
    }
    // One arm or tab for each electrode that is off the ring, and none of them inside the skin.
    expect(over.tabs).toHaveLength(all.filter((electrode) => Math.abs(unit(electrode.designed)[1]) >= 0.05).length);
    expect(over.clearance).toBeGreaterThanOrEqual(BAND.lift - 1e-9);
    for (const tab of over.tabs)
      for (let at = 0; at < tab.positions.length; at += 3) {
        const from: Vec3 = [tab.positions[at]! - CENTRE[0], tab.positions[at + 1]! - CENTRE[1], tab.positions[at + 2]! - CENTRE[2]];
        expect(long(from)).toBeGreaterThan(skinAlong(unit(from)));
      }
  });

  it('goes where the fit carries it, with its electrodes, and still lies outside the skin', () => {
    const fit: FitState = { ...AS_DESIGNED, heightMm: 12, tiltDeg: 6, turnDeg: 9 };
    const moved = worn(fit);
    expect(moved.clearance).toBeGreaterThanOrEqual(BAND.lift - 1e-9);
    const [was, now] = [designed, moved].map((one) => one.electrodes.find((seat) => seat.place === 'Fpz')!);
    // Raised, and turned toward the sleeper's left: the middle of the forehead's electrode is higher and further to the left.
    expect(now.at[1]).toBeGreaterThan(was.at[1] + 0.008);
    expect(now.at[0]).toBeGreaterThan(was.at[0] + 0.008);
    for (const one of landings(band, fit, RADIUS)) {
      const seat = moved.electrodes.find((other) => other.place === one.place)!;
      const from = unit([seat.at[0] - CENTRE[0], seat.at[1] - CENTRE[1], seat.at[2] - CENTRE[2]]);
      const way = unit(place(one.at));
      expect(Math.acos(Math.min(1, from[0] * way[0] + from[1] * way[1] + from[2] * way[2]))).toBeLessThan(1e-6);
    }
  });

  it('lies over the hair that is there, pressed down by so much', () => {
    const deep = 0.01;
    const haired = worn(AS_DESIGNED, () => deep);
    expect(haired.clearance).toBeCloseTo(BAND.lift + deep * BAND.pressed, 6);
    const [bare, over] = [designed, haired].map((one) => one.electrodes.find((seat) => seat.place === 'AF7')!);
    const out = (seat: typeof bare): number => long([seat.at[0] - CENTRE[0], seat.at[1] - CENTRE[1], seat.at[2] - CENTRE[2]]);
    expect(out(over) - out(bare)).toBeCloseTo(deep * BAND.pressed, 3);
  });

  it('is drawn tight: where the head is hollow under it, it goes straight across', () => {
    // A head with a dent in its side at the level of the band: the same egg, pressed in there.
    const dented = [...mesh.positions];
    for (let at = 0; at < dented.length; at += 3) {
      const from: Vec3 = [dented[at]! - CENTRE[0], dented[at + 1]! - CENTRE[1], dented[at + 2]! - CENTRE[2]];
      const round = Math.atan2(from[0], from[2]);
      const near = Math.exp(-(((round - 1) / 0.12) ** 2)) * Math.exp(-((from[1] / 0.03) ** 2));
      for (const axis of [0, 1, 2]) dented[at + axis] = CENTRE[axis]! + from[axis]! * (1 - 0.12 * near);
    }
    const hollow = headMap(dented, mesh.index, mesh.uvs, CENTRE);
    const over = bandOn({ head: hollow, place, landed: (way) => way, electrodes: [], hair: () => 0 });
    // Over the dent the band is well clear of the skin: it has not followed it in.
    const way = unit([Math.sin(1), 0, Math.cos(1)]);
    expect(skinAlong(way) - hollow.outer(way)).toBeGreaterThan(0.006);
    let nearest = Infinity;
    for (let at = 0; at < over.strip.positions.length; at += 3) {
      const from: Vec3 = [
        over.strip.positions[at]! - CENTRE[0],
        over.strip.positions[at + 1]! - CENTRE[1],
        over.strip.positions[at + 2]! - CENTRE[2]
      ];
      const aimed = unit(from);
      if (aimed[0] * way[0] + aimed[1] * way[1] + aimed[2] * way[2] > 0.9995) nearest = Math.min(nearest, long(from) - hollow.outer(aimed));
    }
    expect(nearest).toBeGreaterThan(0.004);
    expect(over.clearance).toBeGreaterThanOrEqual(BAND.lift - 1e-9);
  });
});

describe('a band for each kind of electrode', () => {
  const KINDS: readonly (readonly [Holding, string])[] = [
    ['dry-fabric', 'forehead-4'],
    ['hydrogel', 'frontal-2'],
    ['dry-pins', 'dry-headband'],
    ['saline-felt', 'saline-14']
  ];
  const laid = (kind: Holding, id: string, hair: (uv: readonly [number, number]) => number = () => 0) =>
    bandOn({
      head,
      place,
      landed: (way) => landing(way, AS_DESIGNED, RADIUS),
      electrodes: landings(deviceById(id), AS_DESIGNED, RADIUS),
      hair,
      make: MAKES[kind]
    });
  /** Every point of a shape, from the middle of the head. */
  const pointsOf = (shape: Shape): Vec3[] => {
    const points: Vec3[] = [];
    for (let at = 0; at < shape.positions.length; at += 3)
      points.push([shape.positions[at]! - CENTRE[0], shape.positions[at + 1]! - CENTRE[1], shape.positions[at + 2]! - CENTRE[2]]);
    return points;
  };
  /** From how low to how high the strip reaches, among its points that are so near a way round the head, in radians. */
  const reachAt = (strip: Shape, round: number): [low: number, high: number] => {
    const near = pointsOf(strip).filter(
      ([x, , z]) => Math.abs(Math.atan2(Math.sin(Math.atan2(x, z) - round), Math.cos(Math.atan2(x, z) - round))) < 0.04
    );
    return [Math.min(...near.map((point) => point[1])), Math.max(...near.map((point) => point[1]))];
  };

  it("is of the engine's own kinds of electrode, but for the cups a laboratory glues on", () => {
    const kinds = new Set(['forehead-4', 'frontal-2', 'dry-headband', 'saline-14', 'paired-band'].map((id) => deviceById(id).electrode));
    expect([...kinds].sort()).toEqual(Object.keys(MAKES).sort());
  });

  for (const [kind, id] of KINDS) {
    it(`${kind}: lies outside the skin, over hair and without it, with a seat for every electrode`, () => {
      const all = landings(deviceById(id), AS_DESIGNED, RADIUS);
      for (const hair of [() => 0, () => 0.006]) {
        const band = laid(kind, id, hair);
        expect(band.clearance).toBeGreaterThan(0);
        expect(band.electrodes.map((seat) => seat.place).sort()).toEqual(all.map((electrode) => electrode.place).sort());
        for (const shape of [band.strip, ...band.tabs, ...band.straps, ...(band.patch ? [band.patch] : [])])
          for (const point of pointsOf(shape)) expect(long(point)).toBeGreaterThan(skinAlong(unit(point)));
        // Each seat is off the skin under it by what lies between: the band, and the hair it lies on.
        for (const seat of band.electrodes) {
          expect(seat.off).toBeGreaterThan(MAKES[kind].reach.thick * 0.9);
          expect(seat.off).toBeLessThan(0.02);
        }
      }
    });

    it(`${kind}: the strip is let out to every electrode that lies on it`, () => {
      const band = laid(kind, id);
      for (const electrode of landings(deviceById(id), AS_DESIGNED, RADIUS)) {
        const designed = unit(electrode.designed);
        if (Math.abs(designed[1]) >= 0.05) continue;
        const seat = band.electrodes.find((one) => one.place === electrode.place)!;
        const [low, high] = reachAt(band.strip, Math.atan2(seat.at[0] - CENTRE[0], seat.at[2] - CENTRE[2]));
        // There is band below the electrode and above it: all but a millimetre of what the make asks for.
        expect(seat.at[1] - CENTRE[1] - low).toBeGreaterThan(MAKES[kind].covers - 0.0015);
        expect(high - (seat.at[1] - CENTRE[1])).toBeGreaterThan(MAKES[kind].covers - 0.0015);
      }
    });
  }

  it('has its lower edge level all the way round, however much narrower it is over the ears', () => {
    for (const [kind] of KINDS) {
      // With no electrode to be let out to, the strip is its make's own shape.
      const band = bandOn({ head, place, landed: (way) => way, electrodes: [], hair: () => 0, make: MAKES[kind] });
      const lows = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((round) => reachAt(band.strip, round)[0]);
      expect(Math.max(...lows) - Math.min(...lows)).toBeLessThan(0.002);
      const [front, side, back] = [0, Math.PI / 2, Math.PI].map((round) => reachAt(band.strip, round)).map(([low, high]) => high - low);
      for (const [measured, made] of [
        [front, MAKES[kind].wide[0]],
        [side, MAKES[kind].wide[1]],
        [back, MAKES[kind].wide[2]]
      ] as const)
        expect(Math.abs(measured! - made)).toBeLessThan(0.003);
    }
  });

  it('presses the hair under it where it lies over the ears and at the back', () => {
    for (const [kind] of KINDS) {
      const band = bandOn({ head, place, landed: (way) => way, electrodes: [], hair: () => 0, make: MAKES[kind] });
      const [low, high] = reachAt(band.strip, Math.PI);
      // The flat it presses about is the middle of the strip at the back, and it presses as far as the strip is wide there.
      expect(Math.abs(band.under.height - (low + high) / 2)).toBeLessThan(0.003);
      expect(band.under.half).toBeCloseTo(Math.max(MAKES[kind].wide[1], MAKES[kind].wide[2]) / 2, 6);
    }
  });

  it('for a patch of gel: is broad over the patch and slim round the rest, and the patch shows beyond its edges', () => {
    const band = laid('hydrogel', 'frontal-2');
    expect(band.patch).not.toBeNull();
    expect(band.straps).toHaveLength(0);
    const [stripLow, stripHigh] = reachAt(band.strip, 0);
    const [patchLow, patchHigh] = reachAt(band.patch!, 0);
    expect(stripLow - patchLow).toBeGreaterThan(0.001);
    expect(patchHigh - stripHigh).toBeGreaterThan(0.001);
    // It reaches past the outermost electrode at the front, and not round to the ears.
    const rounds = pointsOf(band.patch!).map(([x, , z]) => Math.abs(Math.atan2(x, z)));
    expect(Math.max(...rounds)).toBeGreaterThan((54 * Math.PI) / 180);
    expect(Math.max(...rounds)).toBeLessThan((80 * Math.PI) / 180);
    // It lies on the skin, thinner than the band.
    for (const point of pointsOf(band.patch!)) expect(long(point) - skinAlong(unit(point))).toBeLessThan(0.002);
    // The box of its workings is over the forehead.
    expect(band.box.at[2]).toBeGreaterThan(CENTRE[2] + 0.09);
  });

  it('for dry pins: has a strap over the top of the head, from over one ear to over the other, with the box on it', () => {
    const band = laid('dry-pins', 'dry-headband');
    expect(band.patch).toBeNull();
    expect(band.straps).toHaveLength(1);
    const strap = pointsOf(band.straps[0]!);
    expect(Math.max(...strap.map((point) => point[1]))).toBeGreaterThan(HALF[1]);
    expect(Math.max(...strap.map((point) => point[0]))).toBeGreaterThan(HALF[0] * 0.9);
    expect(Math.min(...strap.map((point) => point[0]))).toBeLessThan(-HALF[0] * 0.9);
    // It goes straight over: from side to side, and neither forward nor back.
    for (const point of strap) expect(Math.abs(point[2])).toBeLessThan(0.02);
    // The box is on top, in the middle.
    expect(band.box.at[1] - CENTRE[1]).toBeGreaterThan(HALF[1]);
    expect(Math.abs(band.box.at[0] - CENTRE[0])).toBeLessThan(0.004);
  });

  it('for wet felts: is a hoop with an arm to every place off it, and the box at the back', () => {
    const band = laid('saline-felt', 'saline-14');
    expect(band.patch).toBeNull();
    expect(band.straps).toHaveLength(0);
    const all = landings(deviceById('saline-14'), AS_DESIGNED, RADIUS);
    expect(band.tabs).toHaveLength(all.filter((electrode) => Math.abs(unit(electrode.designed)[1]) >= 0.05).length);
    expect(band.box.at[2]).toBeLessThan(CENTRE[2] - 0.09);
    expect(Math.abs(band.box.at[0] - CENTRE[0])).toBeLessThan(0.004);
  });
});
