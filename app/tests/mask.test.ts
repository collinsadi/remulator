import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { headMap } from '../src/stage/headmap.ts';
import type { Vec3 } from '../src/stage/headmap.ts';
import { CANNULA, cannulaOn } from '../src/stage/kit.ts';
import { MASK, maskOn } from '../src/stage/mask.ts';
import { PUMP, buildMask, buildPump } from '../src/stage/pump.ts';
import { CENTRE, HALF, egg, long, skinAlong, unit } from './egg.ts';

const mesh = egg();
const head = headMap(mesh.positions, mesh.index, mesh.uvs, CENTRE);
const from = (point: Vec3): Vec3 => [point[0] - CENTRE[0], point[1] - CENTRE[1], point[2] - CENTRE[2]];
/** How far a point is off the head itself: the egg, and not the ear that stands off it. */
const offSkin = (point: Vec3): number => long(from(point)) - skinAlong(unit(from(point)));
const degreesUp = (point: Vec3): number => Math.asin(unit(from(point))[1]) * (180 / Math.PI);
const degreesRound = (point: Vec3): number => Math.atan2(from(point)[0], from(point)[2]) * (180 / Math.PI);

describe('a mask on a head', () => {
  const mask = maskOn({ head, hair: () => 0 });
  // The egg has no nose: the foremost skin down the middle of its face is at the level of its middle.
  const under = -MASK.cushion.under;

  it('has its cushion under the nose: as wide as it is made, on the skin and not in it', () => {
    const [first, last] = [from(mask.cushion[0]!), from(mask.cushion[mask.cushion.length - 1]!)];
    expect(degreesUp(mask.cushion[0]!)).toBeCloseTo(under, 0);
    expect(Math.abs(first[0] - last[0])).toBeCloseTo(2 * MASK.cushion.half, 2);
    // From the sleeper's right to their left.
    expect(first[0]).toBeLessThan(0);
    expect(last[0]).toBeGreaterThan(0);
    for (const point of mask.cushion) {
      expect(point[2] - CENTRE[2]).toBeGreaterThan(HALF[2] * 0.9);
      expect(offSkin(point)).toBeGreaterThan(MASK.cushion.radius);
      expect(offSkin(point)).toBeLessThan(MASK.cushion.radius + 0.002);
    }
    // It lies where a cannula would: the two are found from the same nose.
    const cannula = cannulaOn(head, () => 0);
    expect(Math.abs(degreesUp(cannula.bar[6]!) - degreesUp(mask.cushion[6]!))).toBeLessThan(
      Math.abs(CANNULA.under - MASK.cushion.under) + 1
    );
  });

  it('has a frame from each end of the cushion, in front of the ear and up the side of the head, to one swivel at the top', () => {
    expect(mask.frame).toHaveLength(2);
    mask.frame.forEach((side, which) => {
      const sign = which === 0 ? 1 : -1;
      const end = mask.cushion[which === 0 ? mask.cushion.length - 1 : 0]!;
      expect(long([side[0]![0] - end[0], side[0]![1] - end[1], side[0]![2] - end[2]])).toBeLessThan(0.004);
      // It keeps to its own side of the head, on the skin, and climbs: it ends far above where it began.
      for (const point of side.slice(0, -1)) {
        expect(sign * from(point)[0]).toBeGreaterThan(0);
        expect(offSkin(point)).toBeGreaterThan(MASK.tube * 0.9);
        expect(offSkin(point)).toBeLessThan(MASK.tube + 0.003);
      }
      expect(degreesUp(side[side.length - 2]!)).toBeGreaterThan(50);
      // It passes in front of the ear: where it crosses the ear's height it is not as far round as the ear is.
      const beside = side.filter((point) => degreesUp(point) > -34 && degreesUp(point) < -2);
      expect(beside.length).toBeGreaterThan(2);
      for (const point of beside) expect(Math.abs(degreesRound(point))).toBeLessThan(78);
      // No two points of it are far apart: it is a line, and can be drawn as one.
      for (let i = 1; i < side.length; i += 1)
        expect(long([side[i]![0] - side[i - 1]![0], side[i]![1] - side[i - 1]![1], side[i]![2] - side[i - 1]![2]])).toBeLessThan(0.03);
    });
    // Both sides end at the one place.
    expect(mask.frame[0]!.at(-1)).toEqual(mask.frame[1]!.at(-1));
    expect(degreesUp(mask.swivel.at)).toBeGreaterThan(75);
    expect(from(mask.swivel.at)[2]).toBeGreaterThan(0);
    // The hose leaves upward and a little toward the face: away from what the head lies on.
    expect(long(mask.swivel.out)).toBeCloseTo(1, 6);
    expect(mask.swivel.out[1]).toBeGreaterThan(0.8);
    expect(mask.swivel.out[2]).toBeGreaterThan(0.1);
  });

  it('has a strap round the back of the head, from one side of the frame to the other, above where a band lies', () => {
    const [first, last] = [mask.strap[0]!, mask.strap[mask.strap.length - 1]!];
    expect(from(first)[0]).toBeGreaterThan(0);
    expect(from(last)[0]).toBeLessThan(0);
    // Each end is on the frame of its side.
    for (const [end, side] of [
      [first, mask.frame[0]!],
      [last, mask.frame[1]!]
    ] as const) {
      const nearest = Math.min(...side.map((point) => long([point[0] - end[0], point[1] - end[1], point[2] - end[2]])));
      expect(nearest).toBeLessThan(0.006);
    }
    const middle = mask.strap[(mask.strap.length - 1) / 2]!;
    expect(from(middle)[2]).toBeLessThan(0);
    expect(Math.abs(from(middle)[0])).toBeLessThan(0.004);
    expect(degreesUp(middle)).toBeCloseTo(MASK.strap.back, 0);
    for (const point of mask.strap) {
      expect(degreesUp(point)).toBeGreaterThan(12);
      expect(offSkin(point)).toBeGreaterThan(0);
    }
  });

  it('lies on a little hair, presses deep hair down, and goes over a band where it crosses one', () => {
    const haired = maskOn({ head, hair: () => 0.03 });
    const lifted = haired.frame[0]!.map((point, which) => offSkin(point) - offSkin(mask.frame[0]![which]!));
    for (const more of lifted.slice(0, -1)) expect(more).toBeCloseTo(MASK.most, 4);
    // A band that stands six millimetres off the skin, about the level of the head's middle.
    const banded = maskOn({ head, hair: () => 0, over: (at) => (Math.abs(at[1] - CENTRE[1]) < 0.01 ? 0.006 : 0) });
    const raised = banded.frame[0]!.map((point, which) => offSkin(point) - offSkin(mask.frame[0]![which]!));
    expect(Math.max(...raised)).toBeCloseTo(0.006, 4);
    // Only where the band is: at the cheek and at the top it lies as it did.
    expect(raised[0]).toBeCloseTo(0, 6);
    expect(raised.at(-2)).toBeCloseTo(0, 6);
    expect(raised.at(-1)).toBeCloseTo(0, 6);
    expect(banded.cushion).toEqual(mask.cushion);
    // Where the box of a band's workings sits at the top of the head, the swivel is further forward, clear of it.
    const boxed = maskOn({ head, hair: () => 0, clear: [{ at: mask.swivel.at, radius: 0.03 }] });
    expect(
      long([boxed.swivel.at[0] - mask.swivel.at[0], boxed.swivel.at[1] - mask.swivel.at[1], boxed.swivel.at[2] - mask.swivel.at[2]])
    ).toBeGreaterThan(0.028);
    expect(from(boxed.swivel.at)[2]).toBeGreaterThan(from(mask.swivel.at)[2]);
    expect(boxed.frame[0]!.at(-1)).toEqual(boxed.frame[1]!.at(-1));
  });
});

describe('a mask and its pump, drawn', () => {
  it('has a surface for each part of the mask, and none when it is taken off', () => {
    const drawn = buildMask();
    expect(drawn.group.children).toHaveLength(0);
    drawn.set(maskOn({ head, hair: () => 0 }));
    // The cushion and its two ends, the two sides of the frame, the strap, and the swivel's two parts.
    expect(drawn.group.children).toHaveLength(8);
    expect(drawn.group.visible).toBe(true);
    for (const part of drawn.group.children as THREE.Mesh[]) {
      const places = part.geometry.getAttribute('position');
      expect(places.count).toBeGreaterThan(20);
      for (let i = 0; i < places.count; i += 7) expect(Number.isFinite(places.getX(i) + places.getY(i) + places.getZ(i))).toBe(true);
    }
    // Looked through, it is fainter, and comes back.
    drawn.fade(1);
    const opacity = ((drawn.group.children[3] as THREE.Mesh).material as THREE.Material).opacity;
    expect(opacity).toBeLessThan(0.5);
    drawn.fade(0);
    expect(((drawn.group.children[3] as THREE.Mesh).material as THREE.Material).opacity).toBe(1);
    drawn.set(null);
    expect(drawn.group.children).toHaveLength(0);
    expect(drawn.group.visible).toBe(false);
    drawn.dispose();
  });

  it('runs a hose from the swivel to the pump, and draws it again when the head has moved', () => {
    const pump = buildPump();
    const scene = new THREE.Scene();
    pump.group.position.set(-0.9, 0.02, -0.13);
    scene.add(pump.group);
    const carried = new THREE.Group();
    carried.position.set(-0.2, 0.2, -0.3);
    scene.add(carried);
    const hose = pump.group.children.at(-1) as THREE.Mesh;
    expect(hose.visible).toBe(false);
    pump.from(carried, [0, 0.1, 0], [0, 1, 0]);
    expect(hose.visible).toBe(true);
    scene.updateMatrixWorld(true);
    pump.beforeFrame();
    const places = hose.geometry.getAttribute('position');
    const ring = (which: number): THREE.Vector3 => {
      const middle = new THREE.Vector3();
      for (let about = 0; about < PUMP.hose.round; about += 1)
        middle.add(new THREE.Vector3().fromBufferAttribute(places, which * PUMP.hose.round + about));
      return middle.divideScalar(PUMP.hose.round).applyMatrix4(pump.group.matrixWorld);
    };
    // It begins at the swivel and ends at the pump's port, on the pump's front.
    expect(ring(0).distanceTo(new THREE.Vector3(-0.2, 0.3, -0.3))).toBeLessThan(1e-6);
    const end = ring(PUMP.hose.along);
    expect(end.z).toBeGreaterThan(-0.13 + PUMP.deep / 2);
    expect(end.y).toBeGreaterThan(0.02);
    expect(end.y).toBeLessThan(0.02 + PUMP.tall);
    expect(Math.abs(end.x + 0.9)).toBeLessThan(PUMP.wide / 2);
    // It leaves the head the way the swivel points, and comes to the port from in front of the pump.
    expect(ring(2).y).toBeGreaterThan(ring(0).y);
    expect(ring(PUMP.hose.along - 2).z).toBeGreaterThan(end.z);
    // It lies low: nowhere much above the higher of its two ends.
    for (let which = 0; which <= PUMP.hose.along; which += 4) expect(ring(which).y).toBeLessThan(0.3 + 0.12);
    // The head turns: the hose follows.
    carried.position.x = -0.1;
    scene.updateMatrixWorld(true);
    pump.beforeFrame();
    expect(ring(0).x).toBeCloseTo(-0.1, 6);
    pump.from(null);
    expect(hose.visible).toBe(false);
    pump.dispose();
  });
});
