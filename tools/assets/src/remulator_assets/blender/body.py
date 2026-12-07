"""The rest of a sleeper in Blender: the hands and feet of its body, and what it wears, on the sleeper's joints."""

from collections.abc import Mapping
from pathlib import Path

import bpy
import numpy as np

from .. import bodies
from ..limbs import LimbSkin
from ..makehuman import Figure
from .material import pictured, plain
from .rig import tie
from .scene import from_blender, select_only, to_blender


def _object(name: str, vertices: np.ndarray, quads: np.ndarray, uvs: np.ndarray, quad_uvs: np.ndarray, material: bpy.types.Material) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(vertices).tolist(), [], quads.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(quads), dtype=bool))
    layer = mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", uvs[quad_uvs].reshape(-1))
    mesh.materials.append(material)
    mesh.update()
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    return made


def skin(figure: Figure, body: bodies.Body, name: str, rig: bpy.types.Object, painted: LimbSkin, pictures: Mapping[str, Path]) -> bpy.types.Object:
    """What is drawn of the body itself: its hands and its feet, on the square of texture they were painted on.

    `pictures` holds the two files the painting was written to: `colour`, and `orm` as glTF keeps it.
    """
    quads = figure.quads[body.drawn]
    used, compact = np.unique(quads, return_inverse=True)
    material = plain("body", (1.0, 1.0, 1.0), 0.5)
    pictured(material, pictures["colour"], pictures["orm"])
    made = _object(name, body.vertices[used], compact.reshape(-1, 4), painted.uvs, painted.quad_uvs, material)
    tie(made, rig, body.joint_names, body.ties[used])
    return made


# How thick the cloth is where it ends, at a collar, a cuff or a hem, in metres.
THICK = 0.003


def cloth(
    piece: bodies.Cloth,
    rig: bpy.types.Object,
    joint_names: tuple[str, ...],
    colour: tuple[float, float, float],
    skin: tuple[np.ndarray, np.ndarray],
) -> bpy.types.Object:
    """One piece of what the sleeper wears, of one colour.

    MakeHuman's cloth is coarse: a collar is a ring of two dozen straight pieces. Each quad is
    divided in four and the mesh smoothed, once, and what ties the cloth to the joints is
    divided with it. Then the cloth is given an edge: where it ends, a rim as wide as cloth is
    thick. Smoothing draws cloth in a little, so it is moved clear of the skin again: `skin` is
    points of the head model's skin under the cloth and the way out of it at each.
    """
    made = _object(piece.name, piece.vertices, piece.quads, piece.uvs, piece.quad_uvs, plain(piece.name, colour, 0.9))
    finer = made.modifiers.new("finer", "SUBSURF")
    finer.levels = 1
    edged = made.modifiers.new("edged", "SOLIDIFY")
    edged.thickness = THICK
    edged.offset = 1.0
    edged.use_rim = True
    edged.use_rim_only = True
    tie(made, rig, joint_names, piece.ties)
    select_only(made)
    for modifier in (finer, edged):
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    made.data.polygons.foreach_set("use_smooth", np.ones(len(made.data.polygons), dtype=bool))
    lies = np.empty(len(made.data.vertices) * 3, dtype=np.float32)
    made.data.vertices.foreach_get("co", lies)
    lies = to_blender(bodies.cleared(from_blender(lies.reshape(-1, 3).astype(np.float64)), *skin))
    made.data.vertices.foreach_set("co", lies.astype(np.float32).reshape(-1))
    made.data.update()
    return made
