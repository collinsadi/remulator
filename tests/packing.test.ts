import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { packed } from '../scripts/packing/meshes.ts';

/** A small mesh as a glTF description with one buffer: positions, the order of its corners, and a view whose rows are six bytes wide. */
function mesh() {
  const positions = new Float32Array(300).map((_, at) => Math.sin(at * 0.37) * 0.123456789 + at * 1e-4);
  const corners = new Uint16Array(180).map((_, at) => (at * 7) % 100);
  const odd = new Uint16Array(300).map((_, at) => (at * 31) % 65536);
  const bytes = new Uint8Array(positions.byteLength + corners.byteLength + odd.byteLength);
  bytes.set(new Uint8Array(positions.buffer), 0);
  bytes.set(new Uint8Array(corners.buffer), positions.byteLength);
  bytes.set(new Uint8Array(odd.buffer), positions.byteLength + corners.byteLength);
  const description = {
    asset: { version: '2.0' },
    buffers: [{ uri: 'mesh.bin', byteLength: bytes.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: corners.byteLength, target: 34963 },
      { buffer: 0, byteOffset: positions.byteLength + corners.byteLength, byteLength: odd.byteLength }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 100, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 180, type: 'SCALAR' },
      { bufferView: 2, componentType: 5123, count: 100, type: 'VEC3' }
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, _ODD: 2 }, indices: 1 }] }]
  };
  return { description, bytes };
}

describe('a mesh packed for the site', () => {
  it('comes back bit for bit: nothing is rounded and nothing is left out', async () => {
    const { description, bytes } = mesh();
    const made = await packed(description, bytes);
    await MeshoptDecoder.ready;
    for (const [place, view] of made.description.bufferViews.entries()) {
      const was = description.bufferViews[place]!;
      const before = bytes.subarray(was.byteOffset, was.byteOffset + was.byteLength);
      const told = (
        view.extensions as
          Record<string, { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string }> | undefined
      )?.EXT_meshopt_compression;
      if (!told) {
        const from = view.byteOffset ?? 0;
        expect([...made.bytes.subarray(from, from + view.byteLength)]).toEqual([...before]);
        continue;
      }
      const back = new Uint8Array(told.count * told.byteStride);
      MeshoptDecoder.decodeGltfBuffer(
        back,
        told.count,
        told.byteStride,
        made.bytes.subarray(told.byteOffset, told.byteOffset + told.byteLength),
        told.mode
      );
      expect([...back]).toEqual([...before]);
    }
  });

  it('packs rows of a fixed width and the order of corners, each in its own way, and copies what it cannot pack', async () => {
    const { description, bytes } = mesh();
    const made = await packed(description, bytes);
    const told = made.description.bufferViews.map(
      (view) => (view.extensions as Record<string, { mode: string; byteStride: number }> | undefined)?.EXT_meshopt_compression
    );
    expect(told[0]).toMatchObject({ mode: 'ATTRIBUTES', byteStride: 12 });
    // The order of the corners is kept exactly: a triangle is not turned about to pack better.
    expect(told[1]).toMatchObject({ mode: 'INDICES', byteStride: 2 });
    // Rows six bytes wide cannot be packed: they are in the file as they were.
    expect(told[2]).toBeUndefined();
    expect(made.kept).toBe(600);
    expect(made.shrunk).toBeGreaterThan(0);
  });

  it('says in the description that a reader must know the packing, and where the unpacked bytes would be', async () => {
    const { description, bytes } = mesh();
    const made = await packed(description, bytes);
    expect(made.description.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(made.description.extensionsRequired).toContain('EXT_meshopt_compression');
    // The file is the first buffer. The second is the room the unpacked bytes take, and is nowhere.
    expect(made.description.buffers).toHaveLength(2);
    expect(made.description.buffers[0]).toEqual({ uri: 'mesh.bin', byteLength: made.bytes.byteLength });
    expect(made.description.buffers[1]).toEqual({
      byteLength: bytes.byteLength,
      extensions: { EXT_meshopt_compression: { fallback: true } }
    });
    // A packed view says where its bytes are when they are unpacked, as before, and one that is not packed says where it is in the file.
    expect(made.description.bufferViews[0]).toMatchObject({ buffer: 1, byteOffset: 0, byteLength: 1200, target: 34962 });
    expect(made.description.bufferViews[2]).toMatchObject({ buffer: 0, byteLength: 600 });
    // Nothing of the description but its buffers and its views is touched.
    expect(made.description.accessors).toEqual(description.accessors);
    expect(made.description.meshes).toEqual(description.meshes);
  });

  it('is the same file each time it is packed', async () => {
    const [one, other] = [await packed(mesh().description, mesh().bytes), await packed(mesh().description, mesh().bytes)];
    expect([...one.bytes]).toEqual([...other.bytes]);
    expect(one.description).toEqual(other.description);
  });

  it('refuses a description that keeps its data in more than one file', async () => {
    const { description, bytes } = mesh();
    await expect(packed({ ...description, buffers: [...description.buffers, { uri: 'more.bin', byteLength: 4 }] }, bytes)).rejects.toThrow(
      /one buffer/
    );
  });
});
