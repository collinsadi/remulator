// The fitting room before anyone is in it: a dark, plain studio with one soft light.
import * as THREE from 'three/webgpu';

/** How long the lens stays open in the fitting room. */
const EXPOSURE = 1;

export interface Studio {
  /** What to add to a scene. */
  readonly group: THREE.Group;
  /** What is seen where nothing is. */
  readonly background: THREE.Color;
  /** How long the lens is to stay open for the room's light. */
  readonly exposure: number;
  /** Moves what moves to where it is at `seconds`. */
  advance(seconds: number): void;
  /** Sets a seat in the middle of the room, its top so high above the floor, or takes it away. */
  setSeat(height: number | null): void;
  dispose(): void;
}

export function buildStudio(): Studio {
  const group = new THREE.Group();
  group.name = 'studio';

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardNodeMaterial({ color: 0x1d1d20, roughness: 0.92, metalness: 0 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  // A plain block to sit on, as dark as the room.
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 1, 0.42),
    new THREE.MeshStandardNodeMaterial({ color: 0x141416, roughness: 0.85, metalness: 0 })
  );
  seat.castShadow = true;
  seat.receiveShadow = true;
  seat.visible = false;

  // A curved wall with no corner, so the light falls away instead of meeting an edge.
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 9, 96, 1, true, Math.PI * 0.5, Math.PI),
    new THREE.MeshStandardNodeMaterial({ color: 0x17171a, roughness: 1, metalness: 0, side: THREE.BackSide })
  );
  wall.position.set(0, 4.5, 1.2);

  // One soft lamp from the upper left, where a sitter's face will be turned to it.
  const key = new THREE.SpotLight(0xfff0e2, 300, 0, 0.6, 0.95, 2);
  key.position.set(-2.4, 3.6, 2.8);
  key.target.position.set(0.1, 0.3, -1.1);
  // What stands in the lamp's way throws a shadow: a sitter on the floor, a nose on a cheek.
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.004;
  // The lamp is a soft one: the edge of a nose's shadow on a cheek is a few millimetres wide.
  key.shadow.radius = 3;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 12;

  // A wide, weak wash on the wall, so the room has a far side. It is as warm as the lamp, and
  // the fill below a little warm too: the room's greys lean cool, and under a cool light the
  // glass over them brightens to violet when it is pressed.
  const wash = new THREE.SpotLight(0xfff3e8, 150, 0, 0.95, 1, 2);
  wash.position.set(1.5, 6.5, 0.5);
  wash.target.position.set(0, 1.6, -5.8);

  const fill = new THREE.HemisphereLight(0x34322f, 0x0b0b0c, 0.7);

  group.add(floor, wall, seat, key, key.target, wash, wash.target, fill);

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
      seat.visible = height !== null && height > 0;
      if (seat.visible) {
        seat.scale.y = height!;
        seat.position.y = height! / 2;
      }
    },
    dispose() {
      for (const mesh of [floor, wall, seat]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      key.dispose();
      wash.dispose();
      fill.dispose();
    }
  };
}
