// The fitting room before anyone is in it: a dark, plain studio with one soft light, and a
// stool to sit on. The lamps and the wall they light are on one frame that goes round the sitter
// with the camera, as a photographer walks round a sitter with the lamp: from whichever side the
// head is looked at, it is lit as it is from in front.
import * as THREE from 'three/webgpu';
import { float, materialColor, mix, positionWorld, smoothstep, uniform, vec2 } from 'three/tsl';
import { softEdged } from './shade';
import { buildStool } from './stool';
import { TIERS } from './tiers';
import type { Tier } from './tiers';

/** How long the lens stays open in the fitting room. */
const EXPOSURE = 1;
/**
 * How strong each lamp is, in candelas. The first is some four and a half metres from the
 * sitter's head: at this strength a face is lit as a portrait is, and a navy cloth stays navy.
 */
const LAMPS = { key: 84, board: 7.5, edge: 110, wash: 150 };
/**
 * The dark about what stands on the floor: how near a foot it is at its darkest (half a foot's
 * width), how far beyond that it fades out, how much of the floor's light is kept off it at its
 * darkest, and the stool's foot: its radius and how far in front of the middle of the room it
 * stands. Metres, but the share of the light.
 */
const CONTACT = { foot: 0.042, soft: 0.05, dark: 0.55, stool: 0.225, forward: 0.08 };
/** The colour of the floor, and of the wall that comes up off it. */
const FLOOR = 0x3a3a3e;
/** The wall: how far it is from the middle of its curve, how high, and how wide the curve is in which it comes up off the floor. Metres. */
const WALL = { radius: 7, high: 9, cove: 1.1 };
/**
 * The pole a thing is hung on: where it stands (X to the sitter's left, Z behind the middle of the
 * room), how high it is, how thick, how wide its foot, and how far below its top the thing hangs.
 */
const STAND = { at: [0.44, -0.3] as const, high: 1.2, pole: 0.011, foot: 0.15, below: 0.06 };
export interface Studio {
  /** What to add to a scene. */
  readonly group: THREE.Group;
  /** What is seen where nothing is. */
  readonly background: THREE.Color;
  /** How long the lens is to stay open for the room's light. */
  readonly exposure: number;
  /** Moves what moves to where it is at `seconds`. */
  advance(seconds: number): void;
  /**
   * Sets a stool in the middle of the room, its top so high above the floor, or takes it away.
   * `feet` is where the sitter's feet are on the floor, each from heel to toes as X and Z: the
   * floor is darker close about them, and about the stool's foot, as a floor is about what stands on it.
   */
  setSeat(height: number | null, feet?: readonly (readonly [number, number, number, number])[]): void;
  /**
   * Stands a thing on a pole behind the sitter's left shoulder, as a laboratory hangs the box its
   * leads go to, or takes the pole away. The thing's own +Z is turned toward the front of the room.
   */
  setStand(thing: THREE.Object3D | null): void;
  /** Carries the lamps so many degrees round the middle of the room, toward the right of a camera that stands in front of the sitter. */
  setRound(degrees: number): void;
  dispose(): void;
}

/** `tier` says how fine the picture of the lamp's shadow is: the finest, where nothing is said. */
export function buildStudio(tier: Pick<Tier, 'shadows'> = TIERS.fine): Studio {
  const group = new THREE.Group();
  group.name = 'studio';

  // The floor is darker close about what stands on it: little of the room's light gets in under a
  // foot or beside the foot of a stool. Two feet, each from its heel to its toes, and the stool.
  const feet = [uniform(new THREE.Vector4(99, 99, 99, 99)), uniform(new THREE.Vector4(99, 99, 99, 99))];
  const seated = uniform(0);
  const beside = (from: THREE.Node<'vec2'>, to: THREE.Node<'vec2'>, wide: number): THREE.Node<'float'> => {
    const along = to.sub(from);
    const part = positionWorld.xz.sub(from).dot(along).div(along.dot(along).max(1e-6)).clamp(0, 1);
    return smoothstep(wide, wide + CONTACT.soft, positionWorld.xz.sub(from.add(along.mul(part))).length());
  };
  const open = feet
    .map((foot) => beside(foot.xy, foot.zw, CONTACT.foot))
    .reduce((all, one) => all.mul(one.mul(CONTACT.dark).add(1 - CONTACT.dark)), float(1))
    .mul(
      mix(
        float(1),
        smoothstep(CONTACT.stool, CONTACT.stool + CONTACT.soft * 1.5, positionWorld.xz.sub(vec2(0, CONTACT.forward)).length())
          .mul(CONTACT.dark)
          .add(1 - CONTACT.dark),
        seated
      )
    );
  const ground = new THREE.MeshStandardNodeMaterial({ color: FLOOR, roughness: 0.92, metalness: 0 });
  ground.colorNode = materialColor.mul(open);
  // Dark, as a studio's floor is, and not black: the lamp's pool of light on it is what gives the room a floor.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const stool = buildStool();
  stool.group.visible = false;
  // A pole to hang a thing on: a foot, the pole, and whatever is hung, which is not the room's to let go of.
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x2c2c30, roughness: 0.3, metalness: 0 });
  const stand = new THREE.Group();
  stand.name = 'stand';
  stand.position.set(STAND.at[0], 0, STAND.at[1]);
  stand.visible = false;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(STAND.pole, STAND.pole, STAND.high, 16), steel);
  pole.position.y = STAND.high / 2;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(STAND.foot, STAND.foot, 0.012, 40), steel);
  base.position.y = 0.006;
  for (const part of [pole, base]) {
    part.castShadow = true;
    part.receiveShadow = true;
  }
  stand.add(pole, base);
  let hung: THREE.Object3D | null = null;

  // A curved wall with no corner, so the light falls away instead of meeting an edge. It comes
  // up off the floor in a curve as well, and is of the floor's own colour: where the one becomes
  // the other is not seen, and the room has a far side.
  const sweep: THREE.Vector2[] = [];
  for (let step = 0; step <= 16; step += 1) {
    const turned = (step / 16) * (Math.PI / 2);
    sweep.push(new THREE.Vector2(WALL.radius - WALL.cove + WALL.cove * Math.sin(turned), WALL.cove - WALL.cove * Math.cos(turned)));
  }
  sweep.push(new THREE.Vector2(WALL.radius, WALL.high));
  const wall = new THREE.Mesh(
    new THREE.LatheGeometry(sweep, 96, Math.PI * 0.5, Math.PI),
    new THREE.MeshStandardNodeMaterial({ color: FLOOR, roughness: 0.95, metalness: 0, side: THREE.BackSide })
  );
  wall.position.set(0, 0.001, 1.2);
  wall.receiveShadow = true;

  // One soft lamp from the upper left, where a sitter's face will be turned to it. It is as
  // strong as lights a face, and no stronger: under more, skin burns out and a dark cloth turns pale.
  const key = new THREE.SpotLight(0xfff0e2, LAMPS.key, 0, 0.6, 0.95, 2);
  key.position.set(-2.4, 3.6, 2.8);
  key.target.position.set(0.1, 0.3, -1.1);
  // What stands in the lamp's way throws a shadow: a sitter on the floor, a nose on a cheek.
  key.castShadow = true;
  key.shadow.mapSize.set(2048 * tier.shadows, 2048 * tier.shadows);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.004;
  // The shadows are worked out for the middle of the lamp's light, where the sitter is, and so
  // more finely: a cell of their picture is under two millimetres at the head.
  key.shadow.focus = 0.62;
  // The lamp is a soft one: the edge of a nose's shadow on a cheek is some millimetres wide.
  // And wider the further its shadow falls: tight under the stool and the feet, loose where the head's shadow lies.
  // The edge is as wide on the floor whatever the picture's cells are: in a coarser picture it is fewer of them.
  softEdged(key, 4 * tier.shadows, { about: [0, 0.2], clear: 0.45, by: 1.5 });
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 12;

  // What a pale board at the sitter's other side would give back: enough to see into the lamp's
  // shadow, about a seventh of what the lamp gives.
  const board = new THREE.SpotLight(0xfff0e2, LAMPS.board, 0, 0.5, 1, 2);
  board.position.set(2.7, 1.5, 2.3);
  board.target.position.set(0, 1.15, 0);

  // A lamp behind the sitter, on the far side from the first: it draws an edge of light on dark
  // hair and a dark shoulder, which would be lost against the dark wall.
  const edge = new THREE.SpotLight(0xfff3e8, LAMPS.edge, 0, 0.36, 1, 2);
  edge.position.set(0.6, 3.1, -3.4);
  edge.target.position.set(0, 1.2, 0);

  // A wide, weak wash on the wall, so the room has a far side. It is as warm as the lamp, and
  // the fill below a little warm too: the room's greys lean cool, and under a cool light the
  // glass over them brightens to violet when it is pressed.
  const wash = new THREE.SpotLight(0xfff3e8, LAMPS.wash, 0, 0.95, 1, 2);
  wash.position.set(1.5, 6.5, 0.5);
  wash.target.position.set(0, 1.6, -5.8);

  const fill = new THREE.HemisphereLight(0x34322f, 0x0b0b0c, 0.7);

  // What goes round the sitter with the camera: the lamps, and the wall behind the sitter that one of them lights.
  const rig = new THREE.Group();
  rig.add(wall, key, key.target, board, board.target, edge, edge.target, wash, wash.target);
  group.add(floor, stool.group, stand, rig, fill);

  return {
    group,
    background: new THREE.Color(0x060607),
    exposure: EXPOSURE,
    advance(seconds) {
      // The light drifts a little, as a lamp on a long arm would.
      key.position.x = -2.4 + Math.sin(seconds * 0.5) * 0.9;
      key.position.z = 2.8 + Math.cos(seconds * 0.37) * 0.5;
    },
    setSeat(height, stands = []) {
      stool.group.visible = height !== null && stool.setHeight(height);
      seated.value = stool.group.visible ? 1 : 0;
      feet.forEach((foot, which) => {
        const [heelX, heelZ, toeX, toeZ] = stands[which] ?? [99, 99, 99, 99];
        foot.value.set(heelX, heelZ, toeX, toeZ);
      });
    },
    setStand(thing) {
      if (hung && hung !== thing) hung.removeFromParent();
      hung = thing;
      stand.visible = thing !== null;
      if (!thing) return;
      // Near the top of the pole, on the side of it that faces the front of the room.
      thing.position.set(0, STAND.high - STAND.below, STAND.pole);
      thing.rotation.set(0, 0, 0);
      stand.add(thing);
    },
    setRound(degrees) {
      rig.rotation.y = (degrees * Math.PI) / 180;
    },
    dispose() {
      for (const mesh of [floor, wall]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      stool.dispose();
      hung?.removeFromParent();
      for (const part of [pole, base]) part.geometry.dispose();
      steel.dispose();
      key.dispose();
      board.dispose();
      edge.dispose();
      wash.dispose();
      fill.dispose();
    }
  };
}
