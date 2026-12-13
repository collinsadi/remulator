import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BEDDING, RECEIVER, TUB, beddingAt, buildCage, withinFloor } from '../src/stage/cage.ts';
import { CAGE_LIMITS, cageOn } from '../src/stage/cage-stage.ts';
import { held, seenAt, turned } from '../src/stage/framing.ts';
import type { Free } from '../src/stage/framing.ts';

const FOV = 26;
/** The corners of what the camera has to keep in the picture: the tub with its lip, from the shelf to the top of the bottle. */
const OUT = TUB.flare + TUB.lip;
const CORNERS = [-1, 1].flatMap((x) =>
  [-1, 1].flatMap((z) => [0, 0.34].map((y) => [(x * TUB.long) / 2 + x * OUT, y, (z * TUB.wide) / 2 + z * OUT] as const))
);

/** Where each corner is seen in the window, as shares of its width and height, once the picture is moved by the framing's shift. */
function seen(free: Free, aspect: number): [number, number][] {
  const framing = cageOn(free, FOV, aspect);
  return CORNERS.map((corner) => {
    const [across, down] = seenAt(corner, framing.from, framing.aim, FOV, aspect);
    return [across, down + framing.shift];
  });
}

describe("the rat's cage", () => {
  it('has bedding that lies on the floor, a little deeper along the walls', () => {
    for (let x = -0.22; x <= 0.22; x += 0.01)
      for (let z = -0.14; z <= 0.14; z += 0.01) {
        expect(beddingAt(x, z)).toBeGreaterThan(BEDDING.deep - 0.0035);
        expect(beddingAt(x, z)).toBeLessThan(BEDDING.deep + 0.012 + 0.0035);
      }
    expect(beddingAt(0.22, 0.14)).toBeGreaterThan(beddingAt(0, 0));
  });

  it('keeps what lies on its floor inside the rounded corners of the tub', () => {
    expect(withinFloor(0.05, -0.03, BEDDING.inset)).toEqual([0.05, -0.03]);
    const middle = [TUB.long / 2 - TUB.corner, TUB.wide / 2 - TUB.corner] as const;
    for (const [x, z] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1]
    ] as const) {
      const [atX, atZ] = withinFloor((x * TUB.long) / 2, (z * TUB.wide) / 2, BEDDING.inset);
      expect(Math.sign(atX)).toBe(x);
      expect(Math.sign(atZ)).toBe(z);
      expect(Math.hypot(Math.abs(atX) - middle[0], Math.abs(atZ) - middle[1])).toBeCloseTo(TUB.corner - BEDDING.inset, 9);
    }
  });

  it("turns the faces of the tub's walls and of the bedding's edge out, as their normals do: the bedding is seen as a layer through the walls", () => {
    const cage = buildCage();
    for (const name of ['tub', 'bedding edge']) {
      const part = cage.group.getObjectByName(name) as THREE.Mesh;
      const at = part.geometry.getAttribute('position');
      const normal = part.geometry.getAttribute('normal');
      const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
      for (let first = 0; first < at.count; first += 3) {
        a.fromBufferAttribute(at, first);
        b.fromBufferAttribute(at, first + 1).sub(a);
        c.fromBufferAttribute(at, first + 2).sub(a);
        n.fromBufferAttribute(normal, first);
        expect(b.cross(c).dot(n), `${name}, face ${first / 3}`).toBeGreaterThan(0);
      }
    }
    cage.dispose();
  });

  it('hangs a cable over itself for a tethered implant, and stands on a receiver for a telemetered one', () => {
    const cage = buildCage();
    const [tether, receiver, held] = ['tether', 'receiver', 'held'].map((name) => cage.group.getObjectByName(name)!);
    expect(tether.visible).toBe(true);
    expect(receiver.visible).toBe(false);
    expect(held.position.y).toBe(0);
    cage.setTethered(false);
    expect(tether.visible).toBe(false);
    expect(receiver.visible).toBe(true);
    expect(held.position.y).toBe(RECEIVER.thick);
    cage.dispose();
  });

  it("puts out the room's lamps and lights the red one as the lights go off, and opens the lens for it", () => {
    const cage = buildCage();
    const lamp = (name: string): THREE.Light => cage.group.getObjectByName(name) as THREE.Light;
    cage.setLight(1);
    expect(lamp('red').intensity).toBe(0);
    expect(lamp('key').intensity).toBeGreaterThan(0);
    expect(cage.exposure).toBe(1);
    expect(cage.givesBack).toBeGreaterThan(0);
    cage.setLight(0);
    for (const name of ['key', 'edge', 'wash', 'fill']) expect(lamp(name).intensity).toBe(0);
    expect(lamp('red').intensity).toBeGreaterThan(0);
    expect(cage.exposure).toBeGreaterThan(1);
    expect(cage.givesBack).toBe(0);
    // Halfway, as the light changes over a moment.
    cage.setLight(0.5);
    expect(lamp('red').intensity).toBeGreaterThan(0);
    expect(lamp('key').intensity).toBeGreaterThan(0);
    cage.dispose();
  });
});

describe("the camera on the rat's cage", () => {
  it('looks at it from in front, a little to its right, and above: low enough to see the rat under the lid', () => {
    const framing = cageOn({ top: 0, bottom: 1 }, FOV, 1.6);
    expect(framing.from[2]).toBeGreaterThan(framing.aim[2]);
    expect(framing.from[0]).toBeGreaterThan(framing.aim[0]);
    const [across, up, back] = [0, 1, 2].map((axis) => framing.from[axis]! - framing.aim[axis]!) as [number, number, number];
    const high = (Math.atan2(up, Math.hypot(across, back)) * 180) / Math.PI;
    expect(high).toBeGreaterThan(12);
    expect(high).toBeLessThan(24);
  });

  it('keeps all of it in the part of the window the day leaves free, at the sizes of a laptop, a wide window and a phone', () => {
    for (const [free, aspect] of [
      [{ top: 0, bottom: 0.43 }, 1440 / 900],
      [{ top: 0, bottom: 0.38 }, 1280 / 720],
      [{ top: 0, bottom: 0.45 }, 2.4],
      [{ top: 0, bottom: 1 }, 1.6]
    ] as const) {
      const framing = cageOn(free, FOV, aspect);
      expect(framing.shift).toBeCloseTo((free.top + free.bottom) / 2 - 0.5, 9);
      for (const [across, down] of seen(free, aspect)) {
        expect(across).toBeGreaterThan(0);
        expect(across).toBeLessThan(1);
        expect(down).toBeGreaterThan(free.top);
        expect(down).toBeLessThan(free.bottom);
      }
    }
  });

  it('puts it below what stands along the top of a window too narrow for the cage to fit between', () => {
    const free: Free = { top: 0, bottom: 0.4, bar: { bottom: 0.1, left: 0.25, right: 0.7 } };
    const framing = cageOn(free, FOV, 390 / 844);
    expect(framing.shift).toBeCloseTo((0.1 + 0.4) / 2 - 0.5, 9);
    for (const [across, down] of seen(free, 390 / 844)) {
      expect(across).toBeGreaterThan(0);
      expect(across).toBeLessThan(1);
      expect(down).toBeGreaterThan(0.1);
      expect(down).toBeLessThan(0.4);
    }
  });

  it('can be turned round the front of the cage and over it, and never behind it, where the wall is', () => {
    const framing = cageOn({ top: 0, bottom: 0.43 }, FOV, 1.6);
    const placed = Math.atan2(framing.from[0] - framing.aim[0], framing.from[2] - framing.aim[2]) / (Math.PI / 180);
    for (const asked of [170, -170, 90, -90]) {
      const turned = held({ round: asked, high: 0, near: 1 }, framing, CAGE_LIMITS);
      expect(Math.abs(placed + turned.round)).toBeLessThanOrEqual(CAGE_LIMITS.round![1] + 1e-9);
    }
    expect(held({ round: 0, high: 90, near: 1 }, framing, CAGE_LIMITS).high).toBeLessThan(90);
    expect(held({ round: 0, high: 0, near: 99 }, framing, CAGE_LIMITS).near).toBeLessThanOrEqual(CAGE_LIMITS.near[1]);
  });

  it('looks lower as it is brought nearer: as near as it goes, at the rat lying on the bedding, and not at the lid', () => {
    const framing = cageOn({ top: 0, bottom: 0.43 }, FOV, 1.6);
    const along = (at: { from: readonly number[]; aim: readonly number[] }): number[] => {
      const line = at.aim.map((value, axis) => value - at.from[axis]!);
      const length = Math.hypot(...line);
      return line.map((value) => value / length);
    };
    const nearest = turned(framing, held({ round: 0, high: 0, near: 99 }, framing, CAGE_LIMITS), CAGE_LIMITS);
    // The middle of a rat curled up on the bedding: its back is about 8 cm over the tub's floor.
    expect(nearest.aim[1]).toBeCloseTo(0.07, 3);
    expect(nearest.aim[1]).toBeGreaterThan(BEDDING.deep);
    // It comes down with what it looks at, and looks along the same line.
    along(nearest).forEach((value, axis) => expect(value).toBeCloseTo(along(framing)[axis]!, 9));
    // Halfway nearer, it is halfway down; put back, or drawn back, it looks at the middle of the cage.
    expect(turned(framing, { round: 0, high: 0, near: 1.5 }, CAGE_LIMITS).aim[1]).toBeCloseTo(0.11, 9);
    expect(turned(framing, { round: 0, high: 0, near: 0.8 }, CAGE_LIMITS).aim).toEqual(framing.aim);
  });
});
