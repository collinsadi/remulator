import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { AS_DESIGNED, deviceById, landings, scalpRadiusOf, siteDirections } from '@remulator/engine';
import { placer } from '../src/stage/band.ts';
import { buildCable } from '../src/stage/cable.ts';
import { headMap } from '../src/stage/headmap.ts';
import type { Vec3 } from '../src/stage/headmap.ts';
import { CANNULA, KIT, cannulaOn, kitOn } from '../src/stage/kit.ts';
import { OXIMETER, buildOximeter } from '../src/stage/oximeter.ts';
import { CENTRE, HALF, egg, long, skinAlong, unit } from './egg.ts';

const mesh = egg();
const head = headMap(mesh.positions, mesh.index, mesh.uvs, CENTRE);
const directions = siteDirections();
const sites: Record<string, Vec3> = {};
for (const [name, way] of Object.entries(directions)) {
  const far = skinAlong(way);
  sites[name] = [CENTRE[0] + way[0] * far, CENTRE[1] + way[1] * far, CENTRE[2] + way[2] * far];
}
const place = placer(sites, directions, CENTRE);
const RADIUS = scalpRadiusOf(0.57);
const laboratory = landings(deviceById('psg'), AS_DESIGNED, RADIUS);
const glued = (hair: (uv: readonly [number, number]) => number = () => 0, breath = false) =>
  kitOn({ head, place, electrodes: laboratory, hair, breath });
const from = (point: Vec3): Vec3 => [point[0] - CENTRE[0], point[1] - CENTRE[1], point[2] - CENTRE[2]];
/** How far a point is off the head itself: the egg, and not the ear that stands off it. */
const offSkin = (point: Vec3): number => long(from(point)) - skinAlong(unit(from(point)));
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe("a laboratory's kit on a head", () => {
  const kit = glued();

  it('has a cup where the engine has each electrode, on the skin', () => {
    expect(kit.cups.map((cup) => cup.place)).toEqual(laboratory.map((electrode) => electrode.place));
    expect(kit.electrodes.map((seat) => seat.place)).toEqual(kit.cups.map((cup) => cup.place));
    for (const cup of kit.cups) {
      const electrode = laboratory.find((one) => one.place === cup.place)!;
      const way = unit(place(electrode.at));
      // Its foot is on the skin where the engine listens, and the top of what covers it a few millimetres out.
      expect(dot(unit(from(cup.foot)), way)).toBeGreaterThan(0.9995);
      expect(offSkin(cup.foot)).toBeGreaterThan(0);
      expect(offSkin(cup.foot)).toBeLessThan(0.002);
      expect(cup.off).toBeGreaterThan(KIT.cup.high);
      expect(cup.off).toBeLessThan(KIT.cup.high + 0.002);
      expect(offSkin(cup.at)).toBeGreaterThan(KIT.cup.high * 0.8);
      // It faces the way the skin does: on an egg, nearly the way out from the middle.
      expect(dot(cup.out, way)).toBeGreaterThan(0.9);
      expect(Math.abs(dot(cup.out, cup.along))).toBeLessThan(1e-6);
    }
    expect(kit.clearance).toBeGreaterThan(0);
  });

  it('holds a cup on with gauze where there is scalp and with tape on the face and behind the ears', () => {
    const under = Object.fromEntries(kit.cups.map((cup) => [cup.place, cup.under]));
    for (const scalp of ['F3', 'F4', 'C3', 'C4', 'O1', 'O2']) expect(under[scalp]).toBe('gauze');
    for (const bare of ['E1', 'E2', 'M1', 'M2']) expect(under[bare]).toBe('tape');
  });

  it('lays what covers a cup over the cup and over the skin about it, no part of it inside the skin', () => {
    for (const cup of kit.cups) {
      const points: Vec3[] = [];
      for (let at = 0; at < cup.cover.positions.length; at += 3)
        points.push([cup.cover.positions[at]!, cup.cover.positions[at + 1]!, cup.cover.positions[at + 2]!]);
      const [columns, rows] = KIT.draped[cup.under];
      expect(points).toHaveLength(columns * rows);
      for (const point of points) expect(offSkin(point)).toBeGreaterThan(0);
      // Its middle is over the cup, and its corners are down on the skin.
      const middle = points[Math.floor(rows / 2) * columns + Math.floor(columns / 2)]!;
      expect(offSkin(middle)).toBeGreaterThan(KIT.cup.high * 0.8);
      expect(offSkin(points[0]!)).toBeLessThan(0.0015);
      // Gauze is a square, and tape a strip that is narrower than its cup and lies across the lead.
      const wide = long(from(points[columns - 1]!).map((value, axis) => value - from(points[0]!)[axis]!) as unknown as Vec3);
      const tall = long(from(points[(rows - 1) * columns]!).map((value, axis) => value - from(points[0]!)[axis]!) as unknown as Vec3);
      if (cup.under === 'gauze') {
        expect(wide).toBeCloseTo(KIT.gauze.wide, 2);
        expect(tall).toBeCloseTo(KIT.gauze.wide, 2);
      } else {
        expect(wide).toBeLessThan(2 * KIT.cup.radius);
        expect(tall).toBeGreaterThan(2 * KIT.cup.radius);
      }
    }
  });

  it('lies on the hair that is there: gauze over it, and tape on the skin whatever grows', () => {
    const deep = 0.006;
    const haired = glued(() => deep);
    for (const cup of haired.cups) {
      const bare = kit.cups.find((one) => one.place === cup.place)!;
      expect(cup.off - bare.off).toBeCloseTo(cup.under === 'gauze' ? deep : 0, 6);
    }
    // Hair deeper than gauze can lie on is parted under it.
    const thick = glued(() => 0.05);
    for (const cup of thick.cups) if (cup.under === 'gauze') expect(cup.off).toBeLessThan(KIT.gauze.most + KIT.cup.high + 0.002);
  });

  it('has a lead from every cup the short way over the head to where the leads are gathered', () => {
    expect(kit.leads).toHaveLength(kit.cups.length);
    // They are gathered behind the top of the head, in the middle.
    const gathered = from(kit.gathered.at);
    expect(gathered[1]).toBeGreaterThan(HALF[1] * 0.8);
    expect(gathered[2]).toBeLessThan(0);
    expect(Math.abs(gathered[0])).toBeLessThan(0.004);
    kit.leads.forEach((lead, which) => {
      const cup = kit.cups[which]!;
      expect(lead).toHaveLength(KIT.lead.points + 1);
      expect(long(from(lead[0]!).map((value, axis) => value - from(cup.foot)[axis]!) as unknown as Vec3)).toBeLessThan(0.002);
      expect(lead[lead.length - 1]).toEqual(kit.gathered.at);
      let run = 0;
      lead.forEach((point, at) => {
        expect(offSkin(point)).toBeGreaterThan(0);
        expect(offSkin(point)).toBeLessThan(0.006);
        if (at > 0) run += long(from(point).map((value, axis) => value - from(lead[at - 1]!)[axis]!) as unknown as Vec3);
      });
      // The short way: not much longer than the straight line over a head that is nowhere flat.
      const straight = long(from(kit.gathered.at).map((value, axis) => value - from(cup.foot)[axis]!) as unknown as Vec3);
      expect(run).toBeGreaterThan(straight);
      expect(run).toBeLessThan(straight * 1.6);
    });
  });

  it('has a cannula only when it listens to the breath', () => {
    expect(kit.cannula).toBeNull();
    expect(glued(() => 0, true).cannula).not.toBeNull();
  });
});

describe('a cannula on a head', () => {
  const cannula = cannulaOn(head, () => 0);
  // The egg has no nose: the foremost skin down the middle of its face is at the level of its middle.
  const under = -CANNULA.under;

  it('lies under the nose: so far below its tip, as wide as it is made, with a prong up into each nostril', () => {
    const [first, last] = [from(cannula.bar[0]!), from(cannula.bar[cannula.bar.length - 1]!)];
    expect(Math.asin(unit(first)[1]) * (180 / Math.PI)).toBeCloseTo(under, 0);
    expect(Math.abs(first[0] - last[0])).toBeCloseTo(2 * CANNULA.half, 2);
    expect(first[2]).toBeGreaterThan(HALF[2] * 0.9);
    for (const point of cannula.bar) expect(offSkin(point)).toBeGreaterThan(0);
    expect(cannula.prongs).toHaveLength(2);
    for (const prong of cannula.prongs) {
      expect(prong[prong.length - 1]![1] - prong[0]![1]).toBeCloseTo(CANNULA.prong.up, 3);
      expect(Math.abs(from(prong[0]!)[0])).toBeLessThan(CANNULA.half);
    }
    expect(from(cannula.prongs[0]![0]!)[0] * from(cannula.prongs[1]![0]!)[0]).toBeLessThan(0);
  });

  it('has a tube from each end of that piece, over the ear on its side and round to the back of the neck', () => {
    expect(cannula.tubes).toHaveLength(2);
    cannula.tubes.forEach((tube, which) => {
      const side = which === 0 ? 1 : -1;
      // It begins at the end of the piece under the nose, and ends where the two are drawn together.
      const end = from(cannula.bar[which === 0 ? cannula.bar.length - 1 : 0]!);
      expect(long(from(tube[0]!).map((value, axis) => value - end[axis]!) as unknown as Vec3)).toBeLessThan(0.002);
      expect(tube[tube.length - 1]).toEqual(cannula.slide);
      // It keeps to its own side, on the head itself and not on the ear, and no part of it is inside the skin.
      for (const point of tube) {
        expect(from(point)[0] * side).toBeGreaterThan(-0.004);
        expect(offSkin(point)).toBeGreaterThan(0);
        expect(offSkin(point)).toBeLessThan(0.004);
      }
      // It goes over the ear: where it is as far round as the ear, before it comes down behind, it is above the ear's top.
      const ear = { front: 81, back: 117, top: (Math.asin(-0.03 / 0.085) * 180) / Math.PI };
      const angles = tube.map((point) => {
        const way = unit(from(point));
        return [(Math.atan2(way[0] * side, way[2]) * 180) / Math.PI, (Math.asin(way[1]) * 180) / Math.PI] as const;
      });
      const over = angles.filter(([round]) => round > ear.front && round < (ear.front + ear.back) / 2);
      expect(over.length).toBeGreaterThan(0);
      for (const [, up] of over) expect(up).toBeGreaterThan(ear.top);
      // And comes down behind it, to below where it began.
      const behind = angles.filter(([round]) => round > ear.back);
      expect(Math.min(...behind.map(([, up]) => up))).toBeLessThan(under);
    });
    // The two meet at the back of the neck, in the middle, and one tube goes on down from there.
    const slide = unit(from(cannula.slide));
    expect(Math.abs(slide[0])).toBeLessThan(0.02);
    expect(slide[2]).toBeLessThan(0);
    expect((Math.asin(slide[1]) * 180) / Math.PI).toBeCloseTo(CANNULA.nape, 0);
    expect(cannula.tail[cannula.tail.length - 1]![1]).toBeLessThan(cannula.tail[0]![1]);
  });
});

describe('a cable between two things', () => {
  const material = new THREE.MeshBasicMaterial();
  const [along, round, radius] = [12, 6, 0.002];
  const cable = buildCable(radius, along, round, material);
  const positions = cable.mesh.geometry.attributes.position as THREE.BufferAttribute;
  const middleOf = (ring: number): THREE.Vector3 => {
    const middle = new THREE.Vector3();
    for (let about = 0; about < round; about += 1) middle.add(new THREE.Vector3().fromBufferAttribute(positions, ring * round + about));
    return middle.divideScalar(round);
  };
  const [start, end] = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.3, 0.1, 0)];
  const [up, down] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0)];

  it('runs from the one to the other, leaving each the way it is told to, and is as thick as it is made', () => {
    cable.draw(start, up, end, down, 0.4);
    expect(middleOf(0).distanceTo(start)).toBeLessThan(1e-6);
    expect(middleOf(along).distanceTo(end)).toBeLessThan(1e-6);
    // It sets out upward, and comes to its end from below.
    expect(middleOf(1).y).toBeGreaterThan(start.y);
    expect(middleOf(along - 1).y).toBeLessThan(end.y);
    for (let at = 0; at < positions.count; at += 1) {
      const point = new THREE.Vector3().fromBufferAttribute(positions, at);
      expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
      expect(point.distanceTo(middleOf(Math.floor(at / round)))).toBeCloseTo(radius, 6);
    }
  });

  it('is drawn again only when an end has moved', () => {
    cable.draw(start, up, end, down, 0.4);
    const drawn = positions.version;
    cable.draw(start.clone(), up.clone(), end.clone(), down.clone(), 0.4);
    expect(positions.version).toBe(drawn);
    cable.draw(start, up, end.clone().setY(0.2), down, 0.4);
    expect(positions.version).toBeGreaterThan(drawn);
    expect(middleOf(along).y).toBeCloseTo(0.2, 6);
  });
});

describe('a clip on a finger', () => {
  /** A hand, as a sleeper's file has one: every joint turned the same way, and placed from the one before it. */
  const hand = (): Map<string, THREE.Object3D> => {
    const joints = new Map<string, THREE.Object3D>();
    const joint = (name: string, parent: THREE.Object3D | null, at: Vec3): THREE.Object3D => {
      const one = new THREE.Object3D();
      one.name = name;
      one.position.set(...at);
      parent?.add(one);
      joints.set(name, one);
      return one;
    };
    const arm = joint('lowerarm02_L', null, [0.3, 1, 0]);
    const wrist = joint('wrist_L', arm, [0.06, -0.07, 0.1]);
    const bones = [1, 2, 3].map((which) => joint(`metacarpal${which}_L`, wrist, [0.01 * which, -0.005, 0.02]));
    const first = joint('finger2-1_L', bones[0]!, [0.01, -0.02, 0.06]);
    const second = joint('finger2-2_L', first, [0, -0.016, 0.024]);
    joint('finger2-3_L', second, [0, -0.017, 0.019]);
    joint('finger3-1_L', bones[1]!, [0.02, -0.03, 0.05]);
    joint('finger4-1_L', bones[2]!, [0.03, -0.025, 0.045]);
    arm.updateMatrixWorld(true);
    return joints;
  };

  it('is nothing for a body with no such hand', () => {
    expect(buildOximeter(new Map())).toBeNull();
    const some = hand();
    some.delete('finger2-3_L');
    expect(buildOximeter(some)).toBeNull();
  });

  it('sits over the end of the forefinger, along its last bone, and goes with that bone', () => {
    const joints = hand();
    const oximeter = buildOximeter(joints)!;
    const last = joints.get('finger2-3_L')!;
    const clip = last.children.find((child) => child.name === 'oximeter')!;
    expect(clip).toBeDefined();
    // Its own Z runs the way the bone before the last one does, and its middle is that way from the joint.
    const along = last.position.clone().normalize();
    const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    clip.matrix.extractBasis(x, y, z);
    expect(z.distanceTo(along)).toBeLessThan(1e-6);
    expect(new THREE.Vector3().setFromMatrixPosition(clip.matrix).distanceTo(along.clone().multiplyScalar(OXIMETER.beyond))).toBeLessThan(
      1e-9
    );
    for (const axis of [x, y, z]) expect(axis.length()).toBeCloseTo(1, 6);
    expect(Math.abs(x.dot(y)) + Math.abs(y.dot(z)) + Math.abs(x.dot(z))).toBeLessThan(1e-6);
    // The clip is long enough to cover the joint and the end of the finger.
    expect(OXIMETER.clip.long / 2).toBeGreaterThan(OXIMETER.beyond);
    oximeter.dispose();
    expect(last.children).toHaveLength(0);
  });

  it('has a lead from the clip to the back of the wrist, drawn again when the finger bends', () => {
    const joints = hand();
    const oximeter = buildOximeter(joints)!;
    const wrist = joints.get('wrist_L')!;
    const lead = wrist.children.find((child) => child instanceof THREE.Mesh) as THREE.Mesh;
    wrist.parent!.updateMatrixWorld(true);
    oximeter.beforeFrame();
    const positions = lead.geometry.attributes.position as THREE.BufferAttribute;
    const { along, round } = OXIMETER.lead;
    const middleOf = (ring: number): THREE.Vector3 => {
      const middle = new THREE.Vector3();
      for (let about = 0; about < round; about += 1) middle.add(new THREE.Vector3().fromBufferAttribute(positions, ring * round + about));
      return middle.divideScalar(round);
    };
    // Its far end is at the wrist: no further from the wrist's middle than the back of a wrist is.
    expect(middleOf(along).length()).toBeLessThan(0.03);
    // Its near end is at the clip: as far from the wrist as the finger is long.
    expect(middleOf(0).length()).toBeGreaterThan(0.09);
    const drawn = positions.version;
    oximeter.beforeFrame();
    expect(positions.version).toBe(drawn);
    joints.get('finger2-1_L')!.rotation.x = 0.6;
    wrist.parent!.updateMatrixWorld(true);
    oximeter.beforeFrame();
    expect(positions.version).toBeGreaterThan(drawn);
    oximeter.show(0);
    expect(lead.visible).toBe(false);
    oximeter.dispose();
  });
});
