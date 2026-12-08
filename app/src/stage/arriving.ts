// A sleeper's files, as they arrive. The pack says first what is to come and how large each
// file is (contents.json, beside the sleeper's own file). Each is then fetched here and not by
// the loaders that read it: so that how much has come can be told while it comes, and so that
// what has not yet come can be given up. What has arrived is handed to the loaders under
// addresses that are made up in the browser and stand for the bytes it holds.
import * as THREE from 'three/webgpu';

/** How much of a sleeper's files has come, and how much there is in all. Bytes. */
export interface Arriving {
  come: number;
  all: number;
}

/** A sleeper's files, all of them here. */
export interface Arrived {
  /** For the loaders that read the files: it turns the address of each into where its bytes are kept. */
  readonly manager: THREE.LoadingManager;
  /** Where a file's bytes are kept, by the address it would be asked for at. A file that was not listed keeps its address. */
  kept(address: string): string;
  /** Lets the bytes go, once what reads them has read them. */
  dispose(): void;
}

/** How many times the share that has come is told, at most, while it comes. */
const TOLD = 200;

const whole = (address: string): string => new URL(address, globalThis.location?.href ?? 'http://localhost/').href;

/**
 * Fetches the files of the sleeper whose own file is at `address`, telling how much has come as
 * it comes. It gives back nothing where there is no list of them, or where the list is of
 * another file's needs: such a file is read as files are read without one. `signal` gives up what
 * has not yet come: the fetch then fails as a fetch that is given up does.
 */
export async function arrive(address: string, tell: (now: Arriving) => void, signal?: AbortSignal): Promise<Arrived | null> {
  const [folder, own] = [address.replace(/[^/]+$/, ''), address.replace(/^.*\//, '')];
  let files: { name: string; bytes: number }[];
  try {
    const answer = await fetch(`${folder}contents.json`, { signal });
    if (!answer.ok) return null;
    files = ((await answer.json()) as { files: { name: string; bytes: number }[] }).files;
  } catch (failed) {
    if (signal?.aborted) throw failed;
    return null;
  }
  if (!Array.isArray(files) || !files.some((file) => file.name === own)) return null;

  const all = files.reduce((sum, file) => sum + file.bytes, 0);
  const kept = new Map<string, string>();
  const dispose = (): void => {
    for (const made of kept.values()) URL.revokeObjectURL(made);
    kept.clear();
  };
  let [come, told] = [0, 0];
  const came = (bytes: number): void => {
    come += bytes;
    if (come - told < all / TOLD) return;
    told = come;
    // A list that is older than its files may name less than comes: no more than all of it is told.
    tell({ come: Math.min(come, all), all });
  };
  tell({ come: 0, all });
  try {
    await Promise.all(
      files.map(async ({ name }) => {
        const answer = await fetch(`${folder}${name}`, { signal });
        if (!answer.ok) throw new Error(`${name} did not come`);
        const parts: BlobPart[] = [];
        const reader = answer.body?.getReader();
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
            came(value.byteLength);
          }
        } else {
          const bytes = await answer.arrayBuffer();
          parts.push(bytes);
          came(bytes.byteLength);
        }
        kept.set(whole(`${folder}${name}`), URL.createObjectURL(new Blob(parts, { type: answer.headers.get('content-type') ?? '' })));
      })
    );
  } catch (failed) {
    dispose();
    throw failed;
  }
  tell({ come: all, all });

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((asked) => kept.get(whole(asked)) ?? asked);
  return { manager, kept: (asked) => kept.get(whole(asked)) ?? asked, dispose };
}
