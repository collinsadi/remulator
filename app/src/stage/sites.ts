// Marks for the electrode sites a head's file carries: a dot on each and its name beside it. They
// are seen where a head is looked through, to show where a band's electrodes fall among the
// standard sites, and where the asset build's placing of them is judged. And the words a file
// asks to have read beside one of its nodes.
import * as THREE from 'three/webgpu';

/** What the asset build notes on a head: where each site is, in the head's own axes in metres, and three lengths. */
export interface Frame {
  sites: Readonly<Record<string, readonly [number, number, number]>>;
  circumference: number;
  nasionToInion: number;
  earToEar: number;
}

/** The frame a file carries, if it carries one: the first found on any of its nodes. */
export function frameOf(root: THREE.Object3D): Frame | null {
  let found: Frame | null = null;
  root.traverse((node) => {
    const frame = (node.userData as { frame?: Frame }).frame;
    if (!found && frame?.sites) found = frame;
  });
  return found;
}

// The four points the sites are measured from.
const LANDMARKS = new Set(['Nz', 'Iz', 'LPA', 'RPA']);
const DOT = 0.0018;
const LETTER = 0.0052;
const PLAIN = '#f4f4f5';
const MARKED = '#ffb648';

/** A few words on a dark ground, facing the camera, with letters `tall` metres high. */
export function label(name: string, colour: string = PLAIN, tall: number = LETTER): THREE.Sprite {
  const size = 44;
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d')!;
  pen.font = `600 ${size}px system-ui, sans-serif`;
  canvas.width = Math.ceil(pen.measureText(name).width) + 20;
  canvas.height = size + 16;
  // A canvas forgets its font when it is given a new size.
  pen.font = `600 ${size}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  pen.fillStyle = 'rgba(12, 12, 13, 0.7)';
  pen.beginPath();
  pen.roundRect(0, 0, canvas.width, canvas.height, 14);
  pen.fill();
  pen.fillStyle = colour;
  pen.fillText(name, 10, canvas.height / 2 + 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  const high = tall * (canvas.height / size);
  sprite.scale.set((high * canvas.width) / canvas.height, high, 1);
  return sprite;
}

/** A dot on every site of a frame, and its name just off the skin beside it. */
export function marksOf(frame: Pick<Frame, 'sites'>): THREE.Group {
  const marks = new THREE.Group();
  const ball = new THREE.SphereGeometry(DOT, 16, 12);
  const plain = new THREE.MeshBasicMaterial({ color: PLAIN, toneMapped: false });
  const marked = new THREE.MeshBasicMaterial({ color: MARKED, toneMapped: false });
  // Outward is away from the middle of the ring of sites that runs round the head.
  const middle = new THREE.Vector3();
  for (const name of ['Fpz', 'Oz', 'T7', 'T8']) middle.add(new THREE.Vector3(...(frame.sites[name] ?? [0, 0, 0])));
  middle.multiplyScalar(0.25);

  for (const [name, place] of Object.entries(frame.sites)) {
    const landmark = LANDMARKS.has(name);
    const at = new THREE.Vector3(...place);
    const dot = new THREE.Mesh(ball, landmark ? marked : plain);
    dot.position.copy(at);
    if (landmark) dot.scale.setScalar(1.5);
    const outward = at.clone().sub(middle).normalize();
    const text = label(name, landmark ? MARKED : PLAIN);
    // A landmark's name hangs under its dot and a site's sits over it: T9 and T10 lie on the ear points.
    text.position.copy(at).addScaledVector(outward, 0.006);
    text.position.y += landmark ? -0.006 : 0.005;
    marks.add(dot, text);
  }
  return marks;
}
