// The fitting room before anyone is in it: a dark, plain studio with one soft light, and a
// stool to sit on. The lamps and the wall they light are on one frame that goes round the sitter
// with the camera, as a photographer walks round a sitter with the lamp: from whichever side the
// head is looked at, it is lit as it is from in front.
import * as THREE from 'three/webgpu';
import { softEdged } from './shade';
import { buildStool } from './stool';

/** How long the lens stays open in the fitting room. */
const EXPOSURE = 1;
/**
 * How strong each lamp is, in candelas. The first is some four and a half metres from the
 * sitter's head: at this strength a face is lit as a portrait is, and a navy cloth stays navy.
 */
const LAMPS = { key: 84, board: 7.5, edge: 30, wash: 150 };
export interface Studio {
  /** What to add to a scene. */
  readonly group: THREE.Group;
  /** What is seen where nothing is. */
  readonly background: THREE.Color;
  /** How long the lens is to stay open for the room's light. */
  readonly exposure: number;
  /** Moves what moves to where it is at `seconds`. */
  advance(seconds: number): void;
  /** Sets a stool in the middle of the room, its top so high above the floor, or takes it away. */
  setSeat(height: number | null): void;
  /** Carries the lamps so many degrees round the middle of the room, toward the right of a camera that stands in front of the sitter. */
  setRound(degrees: number): void;
  dispose(): void;
}

export function buildStudio(): Studio {
  const group = new THREE.Group();
  group.name = 'studio';

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    // Dark, as a studio's floor is, and not black: the lamp's pool of light on it is what gives the room a floor.
    new THREE.MeshStandardNodeMaterial({ color: 0x3a3a3e, roughness: 0.92, metalness: 0 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const stool = buildStool();
  stool.group.visible = false;

  // A curved wall with no corner, so the light falls away instead of meeting an edge.
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 9, 96, 1, true, Math.PI * 0.5, Math.PI),
    new THREE.MeshStandardNodeMaterial({ color: 0x17171a, roughness: 1, metalness: 0, side: THREE.BackSide })
  );
  wall.position.set(0, 4.5, 1.2);

  // One soft lamp from the upper left, where a sitter's face will be turned to it. It is as
  // strong as lights a face, and no stronger: under more, skin burns out and a dark cloth turns pale.
  const key = new THREE.SpotLight(0xfff0e2, LAMPS.key, 0, 0.6, 0.95, 2);
  key.position.set(-2.4, 3.6, 2.8);
  key.target.position.set(0.1, 0.3, -1.1);
  // What stands in the lamp's way throws a shadow: a sitter on the floor, a nose on a cheek.
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.004;
  // The shadows are worked out for the middle of the lamp's light, where the sitter is, and so
  // more finely: a cell of their picture is under two millimetres at the head.
  key.shadow.focus = 0.62;
  // The lamp is a soft one: the edge of a nose's shadow on a cheek is some millimetres wide.
  softEdged(key, 4);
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
  edge.position.set(2.3, 3.0, -2.7);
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
  group.add(floor, stool.group, rig, fill);

  return {
    group,
    background: new THREE.Color(0x060607),
    exposure: EXPOSURE,
    advance(seconds) {
      // The light drifts a little, as a lamp on a long arm would.
      key.position.x = -2.4 + Math.sin(seconds * 0.5) * 0.9;
      key.position.z = 2.8 + Math.cos(seconds * 0.37) * 0.5;
    },
    setSeat(height) {
      stool.group.visible = height !== null && stool.setHeight(height);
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
      key.dispose();
      board.dispose();
      edge.dispose();
      wash.dispose();
      fill.dispose();
    }
  };
}
