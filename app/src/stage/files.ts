// Reading a sleeper's files as the site is sent them. Their meshes are packed, with nothing rounded
// and nothing left out, and are unpacked here by the same library that packed them.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type * as THREE from 'three/webgpu';

/** A reader of glTF descriptions, packed or not. It asks for the files a description names through `manager`, where it is given one. */
export function descriptionReader(manager?: THREE.LoadingManager): GLTFLoader {
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
}
