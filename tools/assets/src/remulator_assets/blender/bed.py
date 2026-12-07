"""A sleeper's bed in Blender: a mattress, and a pillow and a duvet that each have a shape for every way of lying."""

from collections.abc import Mapping

import bpy
import numpy as np

from ..bedding import DEEP, MATTRESS, Sheet
from .material import plain
from .scene import select_only, to_blender

# How round a mattress's edges are: the radius, in metres.
ROUND = 0.035
# What the bed's cloth reflects of red, green and blue in linear light.
# A sheet and a pillowcase of undyed cotton, and a duvet the colour of oatmeal.
LINEN = {"mattress": (0.58, 0.57, 0.55), "pillow": (0.68, 0.67, 0.64), "duvet": (0.46, 0.41, 0.35)}


def _object(name: str, vertices: np.ndarray, quads: np.ndarray, places: np.ndarray, shade: str) -> bpy.types.Object:
    """A smooth mesh of one material.

    `places` is where each vertex is on its picture, across and down from 0 to 1, and `shade`
    the name of that picture, beside the file: how open each point is to the light from all
    round. The name is kept on the object as a note.
    """
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(vertices).tolist(), [], quads.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(quads), dtype=bool))
    layer = mesh.uv_layers.new(name="UVMap")
    # Blender counts up a picture from its foot. The file that is written counts down from its head.
    layer.data.foreach_set("uv", (places * [1.0, -1.0] + [0.0, 1.0])[quads].reshape(-1))
    mesh.materials.append(plain(name, LINEN[name], 0.92))
    mesh.update()
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    made["shade"] = shade
    return made


def laid(name: str, sheets: Mapping[str, Sheet], shade: str) -> bpy.types.Object:
    """A sheet of the bed that has a shape for each way of lying: the first is how it is built, the rest are shapes it can take."""
    names = list(sheets)
    first = sheets[names[0]]
    made = _object(name, first.vertices(), first.quads(), first.places(), shade)
    made.shape_key_add(name="Basis", from_mix=False)
    for other in names[1:]:
        key = made.shape_key_add(name=other, from_mix=False)
        key.data.foreach_set("co", to_blender(sheets[other].vertices()).astype(np.float32).reshape(-1))
        # Blender makes a shape at its full weight. A sheet is written as it is built: at none.
        key.value = 0.0
    return made


def mattress(shade: str) -> bpy.types.Object:
    """The mattress: a block with rounded edges, whose top is the level a lying sleeper is set down on.

    Its picture is of its top, and is read by where a point is on the mattress: its own corners
    are given the corners of the picture.
    """
    left, right, head, foot = MATTRESS
    corners = np.array([[x, y, z] for y in (0.0, -DEEP) for x, z in ((left, head), (right, head), (right, foot), (left, foot))])
    quads = np.array([[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])
    places = (corners[:, [0, 2]] - [left, head]) / [right - left, foot - head]
    made = _object("mattress", corners, quads, places, shade)
    rounded = made.modifiers.new("rounded", "BEVEL")
    rounded.width = ROUND
    rounded.segments = 5
    select_only(made)
    bpy.ops.object.modifier_apply(modifier=rounded.name)
    made.data.polygons.foreach_set("use_smooth", np.ones(len(made.data.polygons), dtype=bool))
    return made
