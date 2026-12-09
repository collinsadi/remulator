// The look page: one built asset in the real renderer, under a plain light, as the address says.
// It is for judging what the asset build makes, and is not part of the site.
import * as THREE from 'three/webgpu';
import './look.css';
import { CAST, CORTEX_PATCHES, DEVICES, emptyBrain, fitFor, landings, scalpRadiusOf } from '@remulator/engine';
import { buildBedroom } from '../stage/bedroom';
import { brainOn } from '../stage/brain';
import { daylightAt, openedFor } from '../stage/daylight';
import { LIMITS, TURNED, bedside, eyesOn, faceOn, held, longer, overShoulder, portrait, roomOf, sideOn, turned } from '../stage/framing';
import type { Framing } from '../stage/framing';
import { picturesFor } from '../stage/files';
import { loadSleeper } from '../stage/sleeper';
import { buildStool } from '../stage/stool';
import { buildStudio } from '../stage/studio';
import { buildHeadBox } from '../stage/lab';
import { buildOximeter } from '../stage/oximeter';
import { buildPump } from '../stage/pump';
import { wearerOf } from '../stage/worn';
import { frameOf, label, marksOf } from '../stage/sites';
import { shotOf } from './shot';

const RADIANS = Math.PI / 180;
const canvas = document.querySelector<HTMLCanvasElement>('#look')!;
const shot = shotOf(location.search);

const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: shot.webgl || !('gpu' in navigator) });
await renderer.init();
picturesFor(renderer);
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
  dawn: { lamp: [0xffc9a8, 2.2, -0.9, 0.22, 0.45], around: [0x9db4d6, 0x2a2622, 0.8], exposure: 1.1, fill: 0.3 },
  // The fitting room brings its own lamps. Where there is no sitter to put in it, the plain lamp serves.
  room: { lamp: [0xfff1e4, 3.2, -0.6, 0.7, 0.9], around: [0x8a8782, 0x1a1918, 0.55], exposure: 1, fill: 1 }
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
const plainLight = [key, fill, rim, new THREE.HemisphereLight(lit.around[0], lit.around[1], lit.around[2])];
scene.add(...plainLight);

// A long lens, or no perspective at all where a shot asks for a flat picture.
const FIELD_OF_VIEW = 26;
const camera = shot.flat ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50) : new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 10);

// What is shown: a head, a whole sleeper, or a sheet of heads to choose from. A sleeper is told
// what the shot asks of it: its faces, its pose, how its head and its eyes are turned, its hair.
const sleeper = await loadSleeper(`/pack/${shot.asset}`, { lids: shot.lids });
scene.add(sleeper.scene);
sleeper.setFaces(shot.faces);

// The sites the file carries are where they lie on the head at rest. Marked while the head is
// still at rest and handed to its joint, they go where the head goes.
const frame = shot.sites ? frameOf(sleeper.scene) : null;
if (frame) {
  const marks = marksOf(frame);
  scene.add(marks);
  sleeper.joints.get('head')?.attach(marks);
}

// The hair is the sleeper's: the cast's for the sleeper the file is of, or what the shot asks for.
if (shot.hair !== 'none') {
  const cast = CAST.find((one) => shot.asset.includes(`/${one.id}/`));
  sleeper.setHair(shot.hair === 'cast' ? (cast?.profile.hair ?? null) : shot.hair);
}

// The box a laboratory's leads go to, where the shot asks for a laboratory's kit.
let headBox: ReturnType<typeof buildHeadBox> | null = null;
let oximeter: ReturnType<typeof buildOximeter> = null;
// A device on the head, where the shot asks for one: on the sleeper the file is of, in the size that fits.
const device = shot.band !== null && Object.hasOwn(DEVICES, shot.band) ? DEVICES[shot.band] : undefined;
const began = performance.now();
const worn = device && sleeper.head ? wearerOf(sleeper.head) : null;
const looked = performance.now();
if (device && worn) {
  const round = CAST.find((one) => shot.asset.includes(`/${one.id}/`))?.profile.headCircumferenceCm ?? 57;
  const [heightMm, tiltDeg, turnDeg] = shot.fit;
  const fit = { ...fitFor(round), heightMm, tiltDeg, turnDeg };
  const radius = scalpRadiusOf(round / 100);
  const breath = device.channels.some(({ kind }) => kind === 'nasal-pressure' || kind === 'airflow');
  const laid = worn.put({ kind: device.electrode, fit, scalpRadius: radius, electrodes: landings(device, fit, radius), breath });
  // A laboratory's leads go on from the head to a box, which hangs in the room the shot is of.
  if (laid.gathered) {
    headBox = buildHeadBox();
    headBox.from(worn.worn.group, laid.gathered.at, laid.gathered.out);
  }
  // And one that reads the blood's oxygen has a clip on a finger.
  if (device.channels.some(({ kind }) => kind === 'oximetry')) oximeter = buildOximeter(sleeper.joints);
  // No night is played here to say how each electrode touches: the band is shown as it is on a head it fits, every electrode touching well.
  worn.worn.touch(Object.fromEntries(laid.electrodes.map((electrode) => [electrode.place, 'good' as const])));
  if (shot.through) worn.worn.fade(1);
  // What a script may want to write beside the picture: where the band listens, how clear of the skin it lies, and how long it took.
  const took = `the head looked at in ${(looked - began).toFixed(0)} ms, the band laid in ${(performance.now() - looked).toFixed(0)} ms`;
  document.body.dataset.band = `${laid.electrodes.map((one) => one.place).join(',')} clear by ${(laid.clearance * 1000).toFixed(2)} mm; ${took}`;
}

// A mask that gives air under pressure, where the shot asks for one: on the head, over whatever band is on it. Its
// pump stands on the bedside table of one who lies in the bedroom, with the hose between them.
let pump: ReturnType<typeof buildPump> | null = null;
const masked = shot.mask && sleeper.head ? (worn ?? wearerOf(sleeper.head)) : null;
const leaves = masked?.mask(true) ?? null;
if (masked && leaves) {
  pump = buildPump();
  pump.from(masked.worn.group, leaves.at, leaves.out);
  if (shot.through) masked.worn.fade(1);
}

if (shot.through) sleeper.setThrough(1);
// The head looked into: its skin a faint shell, its hair gone, and its cortex tinted as the shot has it making.
if (shot.inside && sleeper.head) {
  const brain = brainOn(sleeper.head, CORTEX_PATCHES);
  if (brain) {
    sleeper.head.joint.add(brain.group);
    sleeper.setThrough(1);
    sleeper.setInside(1);
    worn?.worn.fade(1);
    const state = emptyBrain();
    CORTEX_PATCHES.forEach((patch, place) => {
      // A slow wave on its way from the front of the head to the back: down at the front, up behind.
      if (shot.inside === 'slow') state.slow[place] = -90 * patch.direction[2];
      // A spindle over the middle of the head, and the alpha rhythm at the back of it.
      if (shot.inside === 'spindle') state.spindle[place] = patch.region === 'central' ? 35 : patch.region === 'parietal' ? 18 : 0;
      if (shot.inside === 'alpha') state.alpha[place] = patch.region === 'occipital' ? 1 : patch.region === 'parietal' ? 0.55 : 0;
    });
    brain.set(state);
  }
}
const posed = sleeper.setPose(shot.pose);
sleeper.setTurn(...shot.turn, shot.tilt);
sleeper.setGaze(...shot.gaze);
sleeper.setBreath(...shot.breath);
sleeper.setFlush(shot.flush);
sleeper.setLimb(shot.limb);

// A node may carry words to be read beside it, and the point it is to be turned about: a contact
// sheet names each of its heads so. Such a node is turned in place as the shot turns a head, and
// its words stay where they were.
interface Noted {
  text: string;
  at: [number, number, number];
  about: [number, number, number];
}
const noted: [THREE.Object3D, Noted][] = [];
sleeper.scene.traverse((node) => {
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

// One of the site's own places for the camera, where the shot asks for one and the sleeper is
// posed for it: where the site would put the camera with the whole picture free, and turned from
// there as the shot says a hand has turned it.
let placed: Framing | null = null;
let carried = 0;
const place = shot.place && posed && roomOf(shot.place) === (sleeper.inBed ? 'bedroom' : 'studio') ? shot.place : null;
if (place) {
  const whole = { top: 0, bottom: 1 };
  const at = (name: string): [number, number, number] => sleeper.joints.get(name)!.getWorldPosition(new THREE.Vector3()).toArray();
  const head = at('head');
  const [left, right] = [at('left_eye'), at('right_eye')];
  const mattress = sleeper.mattress;
  const composed =
    place === 'bed' && mattress
      ? bedside(
          { min: mattress.min.toArray(), max: mattress.max.toArray() },
          whole,
          FIELD_OF_VIEW,
          canvas.clientWidth / canvas.clientHeight
        )
      : place === 'face'
        ? faceOn(head, TURNED[shot.pose ?? ''] ?? 0, whole, FIELD_OF_VIEW)
        : place === 'shoulder'
          ? overShoulder(head, whole)
          : place === 'eyes'
            ? eyesOn([(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2], whole, FIELD_OF_VIEW)
            : place === 'side'
              ? sideOn(head, whole, FIELD_OF_VIEW)
              : portrait(head, whole, FIELD_OF_VIEW);
  const [round, high, near] = shot.orbit;
  const orbit = held({ round, high, near }, composed, LIMITS[place]);
  placed = turned(composed, orbit, LIMITS[place]);
  carried = orbit.round;
}

// A posed sleeper rests on something: a level floor, a seat under one who sits, and a bed under one who lies.
// A sleeper in bed, shown at an hour of the day, is in the bedroom, lit as the sky is then.
const lying = posed ? sleeper.reach() : null;
if (shot.clock !== null && sleeper.inBed && sleeper.mattress) {
  const room = buildBedroom();
  room.setBed(sleeper.mattress);
  if (headBox) room.hang(headBox.group);
  if (pump) room.stand(pump.group);
  room.setLight(daylightAt(shot.clock), shot.lamp);
  scene.remove(...plainLight);
  scene.add(room.group);
  scene.background = room.background;
  // From the face's own place the lens opens further by night, as the site's does.
  renderer.toneMappingExposure = room.exposure * (place === 'face' ? openedFor(room.exposure, sleeper.skin) : 1);
} else if (posed?.seat && shot.light === 'room') {
  // One who sits, in the fitting room as the site has it: its lamps go round with the camera.
  const room = buildStudio();
  room.setSeat(posed.seat, sleeper.stands());
  if (headBox) room.setStand(headBox.group);
  room.setRound(carried);
  scene.remove(...plainLight);
  scene.add(room.group);
  scene.background = room.background;
  renderer.toneMappingExposure = room.exposure;
  if (camera instanceof THREE.PerspectiveCamera) Object.assign(camera, { near: 0.1, far: 60 });
} else if (posed) {
  const plain = new THREE.MeshStandardMaterial({ color: 0x3b3936, roughness: 0.95 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), plain);
  floor.rotation.x = -Math.PI / 2;
  // A bed's mattress has its top where the sleeper lies: the floor is a bed's height below.
  floor.position.y = sleeper.inBed ? -0.5 : 0;
  floor.receiveShadow = true;
  scene.add(floor);
  if (posed.seat) {
    const stool = buildStool();
    if (stool.setHeight(posed.seat)) scene.add(stool.group);
  }
}

// The camera looks at the middle of what is shown, from where the shot puts it.
const box = lying ?? new THREE.Box3().setFromObject(sleeper.scene);
const middle = box.getCenter(new THREE.Vector3());
const eyes = sleeper.joints.get('left_eye')?.getWorldPosition(new THREE.Vector3());
if (eyes && !lying) middle.set(0, eyes.y - 0.02, middle.z);
if (shot.aim) middle.set(...shot.aim);
const [round, above, away] = shot.view;
camera.position.set(
  middle.x + away * Math.sin(round * RADIANS) * Math.cos(above * RADIANS),
  middle.y + away * Math.sin(above * RADIANS),
  middle.z + away * Math.cos(round * RADIANS) * Math.cos(above * RADIANS)
);
camera.lookAt(middle);
if (placed) {
  camera.position.set(...placed.from);
  camera.lookAt(...placed.aim);
  middle.set(...placed.aim);
  // A place may be looked at through a longer lens than the room's own.
  if (placed.lens && camera instanceof THREE.PerspectiveCamera) camera.fov = longer(FIELD_OF_VIEW, placed.lens);
}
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
  headBox?.beforeFrame();
  pump?.beforeFrame();
  oximeter?.beforeFrame();
  sleeper.beforeFrame();
  renderer.render(scene, camera);
};
new ResizeObserver(draw).observe(canvas);
draw();

// What a script that takes the picture waits for, and what it may want to write beside it.
const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
document.body.dataset.ready = backend;
document.body.dataset.faces = sleeper.faces.join(',');
document.body.dataset.sites = String(frame ? Object.keys(frame.sites).length : 0);
