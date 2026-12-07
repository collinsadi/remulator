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
from .scene import to_blender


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


def cloth(piece: bodies.Cloth, rig: bpy.types.Object, joint_names: tuple[str, ...], colour: tuple[float, float, float]) -> bpy.types.Object:
    """One piece of what the sleeper wears, of one colour."""
    made = _object(piece.name, piece.vertices, piece.quads, piece.uvs, piece.quad_uvs, plain(piece.name, colour, 0.9))
    tie(made, rig, joint_names, piece.ties)
    return made
