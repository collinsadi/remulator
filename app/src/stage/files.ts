// Reading a sleeper's files as the site is sent them. Their meshes are packed, with nothing rounded
// and nothing left out, and are unpacked here by the same library that packed them. Some of
// their pictures are KTX2, which a graphics card keeps as it is sent: those are unpacked by the
// 3D library's own reader, in a worker.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import * as THREE from 'three/webgpu';
import { SITE } from '../lib/site';

/** Where the site keeps what unpacks KTX2 pictures: the worker, and the transcoder it runs. */
const UNPACKER = { worker: `${SITE}ktx2/worker.js`, transcoder: `${SITE}ktx2/basis_transcoder.wasm` };

/**
 * The 3D library's reader of KTX2 pictures, with its worker taken from a file of the site's own.
 * The library would make the worker from text the page holds, and the page's policy allows no
 * such worker. The file is that same text, written out when the site is built.
 */
class Pictures extends KTX2Loader {
  override init(): Promise<void> {
    this.transcoderPending ??= fetch(UNPACKER.transcoder)
      .then((answer) => {
        if (!answer.ok) throw new Error('What unpacks KTX2 pictures did not come.');
        return answer.arrayBuffer();
      })
      .then((transcoder) => {
        this.transcoderBinary = transcoder;
        this.workerPool.setWorkerCreator(() => {
          const worker = new Worker(UNPACKER.worker);
          // Each worker is given a copy of the transcoder of its own.
          const copy = transcoder.slice(0);
          worker.postMessage({ type: 'init', config: this.workerConfig, transcoderBinary: copy }, [copy]);
          return worker;
        });
      });
    return this.transcoderPending;
  }
}

let pictures: Pictures | null = null;

/**
 * Says which renderer the pictures are for: what a graphics card can keep packed decides what a
 * KTX2 picture is unpacked to. To be said once, after the renderer has started, and before a
 * sleeper whose pictures are KTX2 is read.
 */
export function picturesFor(renderer: THREE.WebGPURenderer): void {
  pictures ??= new Pictures().detectSupport(renderer);
}

/** A reader of glTF descriptions, packed or not. It asks for the files a description names through `manager`, where it is given one. */
export function descriptionReader(manager?: THREE.LoadingManager): GLTFLoader {
  const reader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  if (pictures) {
    // The one reader of KTX2 pictures asks for files as the description's reader does.
    pictures.manager = manager ?? THREE.DefaultLoadingManager;
    reader.setKTX2Loader(pictures);
  }
  return reader;
}

/** A picture that stands beside a description and is named in it: a PNG, or a KTX2 picture where the renderer has been said. */
export function pictureOf(address: string, manager?: THREE.LoadingManager): Promise<THREE.Texture> {
  if (!/\.ktx2$/.test(address)) return new THREE.TextureLoader(manager).loadAsync(address);
  if (!pictures) return Promise.reject(new Error('A KTX2 picture cannot be read before the renderer is said.'));
  pictures.manager = manager ?? THREE.DefaultLoadingManager;
  return pictures.loadAsync(address);
}
