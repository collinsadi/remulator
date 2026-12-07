// The look page: one built asset in the real renderer, under a plain light, as the address says.
// It is for judging what the asset build makes, and is not part of the site.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import './look.css';
import type { EyeShape } from '../stage/cornea';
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
// One soft lamp from the upper left of the picture, a weak one from the other side, and a little from everywhere.
// Or, where a shot asks, the lamp low at the side the camera is on: it rakes the surface, and a low swell shows.
const key = new THREE.DirectionalLight(0xfff1e4, shot.raking ? 4.2 : 3.2);
if (shot.raking) key.position.set(shot.view[0] < 0 ? -1 : 1, 0.12, 0.22);
else key.position.set(-0.6, 0.7, 0.9);
const fill = new THREE.DirectionalLight(0xdfe6ff, 0.7);
fill.position.set(0.9, 0.1, 0.5);
const rim = new THREE.DirectionalLight(0xffffff, 1.4);
rim.position.set(0.3, 0.6, -1);
scene.add(key, fill, rim, new THREE.HemisphereLight(0x8a8782, 0x1a1918, 0.55));

// A long lens, or no perspective at all where a shot asks for a flat picture.
const camera = shot.flat ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50) : new THREE.PerspectiveCamera(26, 1, 0.01, 10);

const file = await new GLTFLoader().loadAsync(`/pack/${shot.asset}`);
scene.add(file.scene);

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
    const plain = mesh.material as THREE.Material | undefined;
    if (!mesh.isMesh || plain?.name !== 'skin') return;
    // The same material as a node material, which can be given a step of its own for positions.
    const skin = new THREE.MeshStandardNodeMaterial();
    for (const key in plain) (skin as unknown as Record<string, unknown>)[key] = (plain as unknown as Record<string, unknown>)[key];
    skin.positionNode = lidsOverCorneas(lidEyes.map(([, eye]) => eye));
    mesh.material = skin;
  });
});
const tellOfTheEyes = (): void => {
  for (const [joint, eye] of lidEyes) {
    joint.getWorldPosition(eye.centre);
    eye.ahead.set(0, 0, 1).transformDirection(joint.matrixWorld);
    // Straight ahead is the way the joint above the eye faces: the head's.
    eye.straight.set(0, 0, 1).transformDirection((joint.parent ?? joint).matrixWorld);
  }
};

// A joint at rest has no turn of its own in the file, so a turn given to it is a turn in the head's
// axes: about Y to the sleeper's left, about X downward.
const turnTo = (name: string, [left, up]: readonly [number, number]): void => {
  joints.get(name)?.rotation.set(-up * RADIANS, left * RADIANS, 0, 'YXZ');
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

// The camera looks at the middle of what is shown, from where the shot puts it.
const box = new THREE.Box3().setFromObject(file.scene);
const middle = box.getCenter(new THREE.Vector3());
const eyes = joints.get('left_eye')?.getWorldPosition(new THREE.Vector3());
if (eyes) middle.set(0, eyes.y - 0.02, middle.z);
if (shot.aim) middle.set(...shot.aim);
const [round, above, away] = shot.view;
camera.position.set(
  middle.x + away * Math.sin(round * RADIANS) * Math.cos(above * RADIANS),
  middle.y + away * Math.sin(above * RADIANS),
  middle.z + away * Math.cos(round * RADIANS) * Math.cos(above * RADIANS)
);
camera.lookAt(middle);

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
