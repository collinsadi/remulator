"""The rest of a sleeper in Blender: the hands and feet of its body, and what it wears, on the sleeper's joints."""

import bpy
import numpy as np

from .. import bodies
from ..makehuman import Figure
from .rig import tie
from .scene import to_blender


def _plain(name: str, colour: tuple[float, float, float], dull: float) -> bpy.types.Material:
    """A material of one colour, given as what it reflects of red, green and blue in linear light."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*colour, 1.0)
    shader.inputs["Roughness"].default_value = dull
    return material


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


def skin(figure: Figure, body: bodies.Body, name: str, rig: bpy.types.Object, tone: tuple[float, float, float], dull: float) -> bpy.types.Object:
    """What is drawn of the body itself: its hands and its feet, of the skin's own tone until they have pictures."""
    quads = figure.quads[body.drawn]
    used, compact = np.unique(quads, return_inverse=True)
    made = _object(name, body.vertices[used], compact.reshape(-1, 4), figure.uvs, figure.quad_uvs[body.drawn], _plain("body", tone, dull))
    tie(made, rig, body.joint_names, body.ties[used])
    return made


def cloth(piece: bodies.Cloth, rig: bpy.types.Object, joint_names: tuple[str, ...], colour: tuple[float, float, float]) -> bpy.types.Object:
    """One piece of what the sleeper wears, of one colour."""
    made = _object(piece.name, piece.vertices, piece.quads, piece.uvs, piece.quad_uvs, _plain(piece.name, colour, 0.9))
    tie(made, rig, joint_names, piece.ties)
    return made
