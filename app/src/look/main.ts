// The look page: one built asset in the real renderer, under a plain light, as the address says.
// It is for judging what the asset build makes, and is not part of the site.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import './look.css';
import { texture, uv } from 'three/tsl';
import { CAST } from '@remulator/engine';
import type { EyeShape } from '../stage/cornea';
import { BROWS, cropOf, cropOn, lashesOf, shadeUnder } from '../stage/hair';
import { lidsOverCorneas } from '../stage/lids';
import type { LidEye } from '../stage/lids';
import { frameOf, label, marksOf } from './marks';
import { shotOf } from './shot';

const RADIANS = Math.PI / 180;
const canvas = document.querySelector<HTMLCanvasElement>('#look')!;
const shot = shotOf(location.search);

const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: shot.webgl || !('gpu' in navigator) });
await renderer.init();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0c0d);
// How each kind of light is made: a lamp (its colour, its strength, where it stands from the
// head), the sky's and the ground's share of what comes from everywhere, and how long the lens
// stays open. The three of a night are for judging a sleeper as they will be seen: a bedside
// lamp, the moon through a window, first light.
interface Lit {
  lamp: [colour: number, strength: number, x: number, y: number, z: number];
  around: [sky: number, ground: number, strength: number];
  exposure: number;
  fill: number;
}
const side = shot.view[0] < 0 ? -1 : 1;
const LIT: Record<typeof shot.light, Lit> = {
  studio: { lamp: [0xfff1e4, 3.2, -0.6, 0.7, 0.9], around: [0x8a8782, 0x1a1918, 0.55], exposure: 1, fill: 1 },
  // Low at the camera's side: it rakes the surface, and a low swell shows.
  raking: { lamp: [0xfff1e4, 4.2, side, 0.12, 0.22], around: [0x8a8782, 0x1a1918, 0.55], exposure: 1, fill: 1 },
  lamp: { lamp: [0xffb46b, 3.4, 0.9, 0.25, 0.45], around: [0x5a4a3c, 0x120e0b, 0.35], exposure: 1.1, fill: 0.15 },
  moon: { lamp: [0xa9c4ff, 1.5, -0.7, 0.8, 0.35], around: [0x26334d, 0x07090d, 0.5], exposure: 1.5, fill: 0.1 },
  dawn: { lamp: [0xffc9a8, 2.2, -0.9, 0.22, 0.45], around: [0x9db4d6, 0x2a2622, 0.8], exposure: 1.1, fill: 0.3 }
};
const lit = LIT[shot.light];
renderer.toneMappingExposure = lit.exposure;
// What stands in the lamp's way throws a shadow: the nose on the cheek, a lid on the eye.
renderer.shadowMap.enabled = true;
const key = new THREE.DirectionalLight(lit.lamp[0], lit.lamp[1]);
key.position.set(lit.lamp[2], lit.lamp[3], lit.lamp[4]);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.0015;
const fill = new THREE.DirectionalLight(0xdfe6ff, 0.7 * lit.fill);
fill.position.set(0.9, 0.1, 0.5);
const rim = new THREE.DirectionalLight(0xffffff, 1.4 * lit.fill);
rim.position.set(0.3, 0.6, -1);
scene.add(key, fill, rim, new THREE.HemisphereLight(lit.around[0], lit.around[1], lit.around[2]));

// A long lens, or no perspective at all where a shot asks for a flat picture.
const camera = shot.flat ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50) : new THREE.PerspectiveCamera(26, 1, 0.01, 10);

const file = await new GLTFLoader().loadAsync(`/pack/${shot.asset}`);
scene.add(file.scene);
file.scene.traverse((node) => {
  node.castShadow = true;
  node.receiveShadow = true;
  // The clear front of an eye adds the light it throws back to what lies behind it, and nothing else:
  // it has no colour of its own to lay over the iris, and it throws no shadow.
  const front = (node as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
  if (front?.name === 'cornea') {
    front.color.set(0x000000);
    front.opacity = 1;
    front.roughness = 0.04;
    front.transparent = true;
    front.depthWrite = false;
    front.blending = THREE.AdditiveBlending;
    node.castShadow = false;
  }
});

// The faces the head can make, by name, on every part of it.
const said: string[] = [];
file.scene.traverse((node) => {
  const mesh = node as THREE.Mesh;
  if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
  for (const [name, place] of Object.entries(mesh.morphTargetDictionary)) {
    mesh.morphTargetInfluences[place] = shot.faces[name] ?? 0;
    if (!said.includes(name)) said.push(name);
  }
});

// The joints, by the names the head model gives them, from the skin itself: a mesh and a joint may share a name.
const joints = new Map<string, THREE.Object3D>();
file.scene.traverse((node) => {
  const skinned = node as THREE.SkinnedMesh;
  if (skinned.isSkinnedMesh) for (const bone of skinned.skeleton.bones) joints.set(bone.name, bone);
});
// The sites the file carries are where they lie on the head at rest. Marked while the head is
// still at rest and handed to its joint, they go where the head goes.
const frame = shot.sites ? frameOf(file.scene) : null;
if (frame) {
  const marks = marksOf(frame);
  scene.add(marks);
  joints.get('head')?.attach(marks);
}

// The skin of each head is drawn by a material that can be given steps of its own: the same
// material the file gives it, as a node material. A head is a node that says how its eyes are shaped.
const headNodes: THREE.Object3D[] = [];
const skins = new Map<THREE.Object3D, THREE.SkinnedMesh>();
file.scene.traverse((node) => {
  if (!(node.userData as { eyes?: unknown }).eyes) return;
  headNodes.push(node);
  node.traverse((part) => {
    const mesh = part as THREE.SkinnedMesh;
    const plain = mesh.material as THREE.Material | undefined;
    if (!mesh.isMesh || plain?.name !== 'skin') return;
    const skin = new THREE.MeshStandardNodeMaterial();
    for (const key in plain) (skin as unknown as Record<string, unknown>)[key] = (plain as unknown as Record<string, unknown>)[key];
    mesh.material = skin;
    if (mesh.isSkinnedMesh) skins.set(node, mesh);
  });
});

// A head's file says how its eyes are shaped. With that, the skin moves the swell of each cornea,
// under the lids, to where its eye points: each eye is told of as its joint stands, before every frame.
const lidEyes: [THREE.Object3D, LidEye][] = [];
file.scene.traverse((node) => {
  const shapes = (node.userData as { eyes?: Record<string, EyeShape> }).eyes;
  if (!shapes || !shot.lids) return;
  for (const [side, shape] of Object.entries(shapes)) {
    const joint = joints.get(`${side}_eye`);
    if (joint)
      lidEyes.push([
        joint,
        { shape, centre: new THREE.Vector3(), ahead: new THREE.Vector3(0, 0, 1), straight: new THREE.Vector3(0, 0, 1) }
      ]);
  }
  node.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).name === 'skin')
      (mesh.material as THREE.MeshStandardNodeMaterial).positionNode = lidsOverCorneas(lidEyes.map(([, eye]) => eye));
  });
});

// A head's file says where hair grows on it, as a picture beside it, and what colour a hair is.
// The hair itself is the sleeper's: the cast's for the sleeper the file is of, or what the shot asks for.
interface Grown {
  grows: string;
  colour: [number, number, number];
}
for (const node of [...headNodes]) {
  const grown = (node.userData as { hair?: Grown }).hair;
  const skin = skins.get(node);
  if (!grown || !skin || shot.hair === 'none') continue;
  const sleeper = CAST.find((one) => shot.asset.includes(`/${one.id}/`));
  const hair = shot.hair === 'cast' ? sleeper?.profile.hair : shot.hair;
  const grows = await new THREE.TextureLoader().loadAsync(`/pack/${shot.asset.replace(/[^/]+$/, grown.grows)}`);
  // Numbers and not colours, laid out as the file's own pictures are.
  grows.colorSpace = THREE.NoColorSpace;
  grows.flipY = false;
  const colour = new THREE.Color().setRGB(...grown.colour, THREE.LinearSRGBColorSpace);
  const crop = hair ? cropOf(hair) : null;
  // Under hair the skin is in the hair's shade, and under a brow a little.
  const material = skin.material as THREE.MeshStandardNodeMaterial;
  const where = texture(grows, uv());
  material.colorNode = texture(material.map!, uv()).mul(
    where.r
      .mul(shadeUnder(crop) - 1)
      .add(1)
      .mul(where.g.mul(-0.6).add(1))
  );
  if (crop) skin.parent?.add(cropOn(skin, grows, 0, colour, crop));
  skin.parent?.add(cropOn(skin, grows, 1, colour, BROWS));
  // The lashes are of the hair's colour, and are there whatever the hair on the head is.
  node.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).name === 'lashes') {
      mesh.material = lashesOf(colour);
      mesh.castShadow = false;
    }
  });
}
const tellOfTheEyes = (): void => {
  for (const [joint, eye] of lidEyes) {
    joint.getWorldPosition(eye.centre);
    eye.ahead.set(0, 0, 1).transformDirection(joint.matrixWorld);
    // Straight ahead is the way the joint above the eye faces: the head's.
    eye.straight.set(0, 0, 1).transformDirection((joint.parent ?? joint).matrixWorld);
  }
};

// A whole sleeper comes with its poses in a file beside its own: for each, what every joint that
// turns is turned by (an axis times an angle), and the move that sets the sleeper down on the level
// of Y = 0. A joint at rest has no turn of its own, so the turn is the joint's whole turn.
interface Pose {
  turns: Record<string, [number, number, number]>;
  move: [number, number, number];
  /** For one who sits: how high the top of the seat is above the floor. */
  seat?: number;
}
let posed: Pose | null = null;
if (shot.pose) {
  const poses = (await (await fetch(`/pack/${shot.asset.replace(/[^/]+$/, 'poses.json')}`)).json()) as Record<string, Pose>;
  const pose = poses[shot.pose];
  if (pose) {
    for (const [name, turn] of Object.entries(pose.turns)) {
      const by = new THREE.Vector3(...turn);
      const angle = by.length();
      joints.get(name)?.quaternion.setFromAxisAngle(by.normalize(), angle);
    }
    joints.get('root')?.position.add(new THREE.Vector3(...pose.move));
    posed = pose;
  }
}

// A turn asked of the head or of an eye is made on top of what the pose has done: about Y to the
// sleeper's left, about X downward, in the axes the joint is left in.
const turnTo = (name: string, [left, up]: readonly [number, number]): void => {
  joints.get(name)?.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-up * RADIANS, left * RADIANS, 0, 'YXZ')));
};
turnTo('head', shot.turn);
turnTo('left_eye', shot.gaze);
turnTo('right_eye', shot.gaze);

// A node may carry words to be read beside it, and the point it is to be turned about: a contact
// sheet names each of its heads so. Such a node is turned in place as the shot turns a head, and
// its words stay where they were.
interface Noted {
  text: string;
  at: [number, number, number];
  about: [number, number, number];
}
const noted: [THREE.Object3D, Noted][] = [];
file.scene.traverse((node) => {
  const words = (node.userData as { label?: Noted }).label;
  if (words?.text) noted.push([node, words]);
});
for (const [node, words] of noted) {
  const text = label(words.text, undefined, 0.017);
  text.position.copy(node.position).add(new THREE.Vector3(...words.at));
  node.parent?.add(text);
  const about = new THREE.Vector3(...words.about);
  node.rotation.set(-shot.turn[1] * RADIANS, shot.turn[0] * RADIANS, 0, 'YXZ');
  node.position.add(about).sub(about.clone().applyEuler(node.rotation));
}

// A posed sleeper rests on something: a level floor where the lowest of it is, and a seat under one who sits.
let lying: THREE.Box3 | null = null;
if (posed) {
  scene.updateMatrixWorld(true);
  const reach = new THREE.Box3();
  lying = reach;
  file.scene.traverse((node) => {
    const skinned = node as THREE.SkinnedMesh;
    if (!skinned.isSkinnedMesh) return;
    skinned.skeleton.update();
    skinned.computeBoundingBox();
    if (skinned.boundingBox) reach.union(skinned.boundingBox.clone().applyMatrix4(skinned.matrixWorld));
  });
  const plain = new THREE.MeshStandardMaterial({ color: 0x3b3936, roughness: 0.95 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), plain);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  if (posed.seat) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, posed.seat, 0.42), plain);
    seat.position.set(0, posed.seat / 2, 0.0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    scene.add(seat);
  }
}

// The camera looks at the middle of what is shown, from where the shot puts it.
const box = lying ?? new THREE.Box3().setFromObject(file.scene);
const middle = box.getCenter(new THREE.Vector3());
const eyes = joints.get('left_eye')?.getWorldPosition(new THREE.Vector3());
if (eyes && !lying) middle.set(0, eyes.y - 0.02, middle.z);
if (shot.aim) middle.set(...shot.aim);
const [round, above, away] = shot.view;
camera.position.set(
  middle.x + away * Math.sin(round * RADIANS) * Math.cos(above * RADIANS),
  middle.y + away * Math.sin(above * RADIANS),
  middle.z + away * Math.cos(round * RADIANS) * Math.cos(above * RADIANS)
);
camera.lookAt(middle);
// The lamp's shadows are worked out for a box about what is looked at, and no wider.
key.target.position.copy(middle);
key.position.add(middle);
scene.add(key.target);
const reach = Math.max(0.2, box.getSize(new THREE.Vector3()).length() / 2);
Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.05, far: 2 + reach });
key.shadow.camera.updateProjectionMatrix();

const draw = (): void => {
  const { clientWidth: width, clientHeight: height } = canvas;
  renderer.setSize(width, height, false);
  if (camera instanceof THREE.OrthographicCamera) {
    const half = (shot.flat ?? 1) / 2;
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * width) / height;
    camera.left = -camera.right;
  } else {
    camera.aspect = width / height;
  }
  camera.updateProjectionMatrix();
  scene.updateMatrixWorld();
  tellOfTheEyes();
  renderer.render(scene, camera);
};
new ResizeObserver(draw).observe(canvas);
draw();

// What a script that takes the picture waits for, and what it may want to write beside it.
const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
document.body.dataset.ready = backend;
document.body.dataset.faces = said.join(',');
document.body.dataset.sites = String(frame ? Object.keys(frame.sites).length : 0);
