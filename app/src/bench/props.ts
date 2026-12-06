// A busy scene to try the stage and the glass against: a few plain solids that never stop moving.
import * as THREE from 'three/webgpu';

const SOLIDS: [number, number][] = [
  [0xdb8058, 0.5],
  [0xe9e4dc, 0.7],
  [0x8e8e93, 0.4],
  [0xffc892, 0.6],
  [0x55555b, 0.8],
  [0xc9c9ce, 0.3]
];

export function busyScene(scene: THREE.Scene): (seconds: number) => void {
  const solids = SOLIDS.map(([color, roughness], index) => {
    const geometry = index % 2 ? new THREE.SphereGeometry(0.32, 48, 32) : new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardNodeMaterial({ color, roughness }));
    scene.add(mesh);
    return mesh;
  });
  return (seconds) => {
    solids.forEach((mesh, index) => {
      const turn = seconds * (0.35 + index * 0.07) + (index * Math.PI) / 3;
      mesh.position.set(Math.cos(turn) * (1.2 + index * 0.25), 0.9 + Math.sin(turn * 1.7) * 0.5, Math.sin(turn) * 1.4 - 0.6);
      mesh.rotation.set(turn * 0.8, turn * 1.1, 0);
    });
  };
}
