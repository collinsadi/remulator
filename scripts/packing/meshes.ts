// A glTF description's buffer, packed by meshoptimizer with nothing rounded and nothing left out:
// every number that goes in comes back out, bit for bit. What packs well is how a mesh's numbers
// follow one another, not the numbers themselves.
//
// Each view of the buffer is packed by what it holds: rows of a fixed width (positions, normals,
// weights, the moves of a face) as "ATTRIBUTES"; the order of a mesh's corners as "INDICES",
// which keeps that order exactly. A view that cannot be packed (rows whose width is not a
// multiple of four bytes) is copied as it is.

import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const WIDTH: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const PARTS: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const NAME = 'EXT_meshopt_compression';

/** As much of a glTF description as is read and written here. Everything else in it is passed on as it is. */
interface View {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  extensions?: Record<string, unknown>;
  [more: string]: unknown;
}
export interface Description {
  buffers: { uri?: string; byteLength: number; extensions?: Record<string, unknown> }[];
  bufferViews: View[];
  accessors: { bufferView?: number; componentType: number; type: string; sparse?: unknown }[];
  meshes?: { primitives: { indices?: number }[] }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  [more: string]: unknown;
}

/** A description and its buffer as packed, with how many bytes were left as they were and how many were saved. */
export interface Packed {
  description: Description;
  bytes: Uint8Array;
  kept: number;
  shrunk: number;
}

/**
 * Packs a description and its one buffer. Gives back the new description and the new buffer.
 * Throws if anything packed does not come back as it went in.
 */
export async function packed(description: Description, bytes: Uint8Array): Promise<Packed> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  if (description.buffers?.length !== 1) throw new Error('a description with one buffer is expected');
  const corners = new Set<number>();
  for (const mesh of description.meshes ?? [])
    for (const part of mesh.primitives) if (part.indices !== undefined) corners.add(part.indices);
  // How wide a row of each view is, and whether it holds the order of corners: said by whoever reads from it.
  const rows = new Map<number, { wide: number; corners: boolean } | null>();
  description.accessors.forEach((accessor, place) => {
    if (accessor.bufferView === undefined || accessor.sparse) return;
    const view = description.bufferViews[accessor.bufferView]!;
    const wide = view.byteStride ?? WIDTH[accessor.componentType]! * PARTS[accessor.type]!;
    const had = rows.get(accessor.bufferView);
    const now = { wide, corners: corners.has(place) };
    if (had && (had.wide !== now.wide || had.corners !== now.corners)) rows.set(accessor.bufferView, null);
    else if (!rows.has(accessor.bufferView)) rows.set(accessor.bufferView, now);
  });

  const pieces: Uint8Array[] = [];
  let length = 0;
  const put = (piece: Uint8Array): number => {
    const at = length;
    pieces.push(piece);
    length += piece.byteLength;
    // Each piece begins on a boundary of four bytes.
    const pad = (4 - (length % 4)) % 4;
    if (pad) {
      pieces.push(new Uint8Array(pad));
      length += pad;
    }
    return at;
  };
  let [kept, shrunk] = [0, 0];
  const views = description.bufferViews.map((view, place): View => {
    const source = bytes.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const row = rows.get(place);
    const fits =
      row && (row.corners ? row.wide === 2 || row.wide === 4 : row.wide % 4 === 0 && row.wide <= 256) && view.byteLength % row.wide === 0;
    if (!fits) {
      kept += view.byteLength;
      return { ...view, buffer: 0, byteOffset: put(source) };
    }
    const count = view.byteLength / row.wide;
    const mode = row.corners ? 'INDICES' : 'ATTRIBUTES';
    const small = MeshoptEncoder.encodeGltfBuffer(source, count, row.wide, mode);
    // Unpacked again, it is what went in, byte for byte.
    const back = new Uint8Array(view.byteLength);
    MeshoptDecoder.decodeGltfBuffer(back, count, row.wide, small, mode);
    for (let at = 0; at < back.length; at += 1)
      if (back[at] !== source[at]) throw new Error(`view ${place} did not come back as it went in`);
    shrunk += view.byteLength - small.byteLength;
    return {
      ...view,
      // The unpacked bytes are nowhere in the file: a reader that knows the packing makes them, and one that does not is told it must.
      buffer: 1,
      byteOffset: view.byteOffset ?? 0,
      extensions: {
        ...view.extensions,
        [NAME]: { buffer: 0, byteOffset: put(small), byteLength: small.byteLength, byteStride: row.wide, count, mode }
      }
    };
  });
  const out = new Uint8Array(length);
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.byteLength;
  }
  const names = (list: string[] | undefined): string[] => [...new Set([...(list ?? []), NAME])];
  return {
    description: {
      ...description,
      extensionsUsed: names(description.extensionsUsed),
      extensionsRequired: names(description.extensionsRequired),
      buffers: [
        { ...description.buffers[0]!, byteLength: out.byteLength },
        { byteLength: description.buffers[0]!.byteLength, extensions: { [NAME]: { fallback: true } } }
      ],
      bufferViews: views
    },
    bytes: out,
    kept,
    shrunk
  };
}
