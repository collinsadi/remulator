"""A head in Blender, made from the model's arrays: a mesh in five parts, its joints, and a shape key for each face it can make.

Or the mesh alone, set down at a place, for looking at many heads side by side.
"""

from collections.abc import Mapping, Sequence
from pathlib import Path

import bpy
import numpy as np

from .. import gnm, mouth
from ..lashes import Fringe
from .material import pictured
from .rig import joints_of, tie
from .scene import to_blender

# A plain colour for each part until it has a material of its own: enough to tell them apart.
_PLAIN = {
    "lashes": (0.02, 0.015, 0.012, 1.0),
    "skin": (0.55, 0.42, 0.36, 1.0),
    "eye": (0.85, 0.85, 0.82, 1.0),
    "cornea": (0.0, 0.0, 0.0, 0.12),
    # The teeth, the gums and the tongue are coloured at their vertices: see `mouth.py`.
    "teeth": (1.0, 1.0, 1.0, 1.0),
    "tongue": (1.0, 1.0, 1.0, 1.0),
}
# Inside the eye the iris and the pupil are told from the white by a colour on their vertices,
# until the eye has a texture: it is what shows which way an eye looks.
_TINTS = (("irises", (0.22, 0.13, 0.08, 1.0)), ("pupils", (0.01, 0.01, 0.01, 1.0)))


# The lashes are not a part of the model: they are grown on it here, and drawn after its own parts.
LASHES = "lashes"


def _mesh(head: gnm.Head, vertices: np.ndarray, name: str, fringe: Fringe | None = None) -> bpy.types.Mesh:
    """The mesh of a head at rest: its quads, its texture squares, a material for each part and a tint for the iris and the pupil.

    With a `fringe`, the lashes are part of the mesh: their vertices come after the model's own.
    """
    mesh = bpy.data.meshes.new(name)
    everything, quads, uvs = to_blender(vertices), head.quads, head.quad_uvs.reshape(-1)
    if fringe is not None:
        everything = np.concatenate([everything, to_blender(fringe.vertices)])
        quads = np.concatenate([quads, fringe.quads + len(vertices)])
        uvs = np.concatenate([uvs, fringe.uvs[fringe.quads].reshape(-1)])
    mesh.from_pydata(everything.tolist(), [], quads.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(quads), dtype=bool))

    # Each part in its own unit square of the texture, as the model lays it out.
    layer = mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", uvs)

    # One material for each part, shared by every head in the file.
    for part in (*gnm.PARTS, LASHES) if fringe is not None else gnm.PARTS:
        material = bpy.data.materials.get(part)
        if material is None:
            material = bpy.data.materials.new(part)
            material.use_nodes = True
            shader = material.node_tree.nodes.get("Principled BSDF")
            shader.inputs["Base Color"].default_value = _PLAIN[part]
            shader.inputs["Alpha"].default_value = _PLAIN[part][3]
            shader.inputs["Roughness"].default_value = 0.05 if part == "cornea" else mouth.DULL.get(part, 0.5)
            if _PLAIN[part][3] < 1:
                # The cornea is clear and has no colour of its own: what shows of it is the light it throws back.
                material.surface_render_method = "BLENDED"
            # A band of lashes is seen from both of its sides.
            material.use_backface_culling = part != LASHES
        mesh.materials.append(material)
    parts = head.quad_parts()
    if fringe is not None:
        parts = np.concatenate([parts, np.full(len(fringe.quads), len(gnm.PARTS), dtype=parts.dtype)])
    mesh.polygons.foreach_set("material_index", parts)

    tints = np.ones((len(everything), 4), dtype=np.float32)
    tints[: len(vertices)] = mouth.tints(head)
    for group, tint in _TINTS:
        tints[: len(vertices)][head.within(group)] = tint
    colours = mesh.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
    colours.data.foreach_set("color", tints.reshape(-1))
    mesh.color_attributes.active_color = colours
    mesh.color_attributes.render_color_index = 0
    mesh.update()
    return mesh


def dress(body: bpy.types.Object, pictures: Mapping[str, Path], head: gnm.Head) -> None:
    """Give the skin and the eyes of a head their pictures.

    `colour` is what the skin reflects. `orm` is one picture of three things, as glTF keeps them:
    its red says how open each texel is to the light about it, its green how dull the skin is
    there, and its blue how much of a metal it is, which is not at all. `eye` is the colour of
    the eye: its pupil, its iris and its white.
    """
    eye = body.data.materials[gnm.PARTS.index("eye")]
    painted = eye.node_tree.nodes.new("ShaderNodeTexImage")
    painted.image = bpy.data.images.load(str(pictures["eye"]))
    eye.node_tree.links.new(painted.outputs["Color"], eye.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    # The eye is wet. And the tints that stood in for its picture are taken off: the picture has the iris in it.
    eye.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.3
    tints = body.data.color_attributes.get("tint")
    held = np.empty(len(tints.data) * 4, dtype=np.float32)
    tints.data.foreach_get("color", held)
    held = held.reshape(-1, 4)
    held[: len(head.vertices)][head.within(*(group for group, _ in _TINTS))] = 1.0
    tints.data.foreach_set("color", held.reshape(-1))
    pictured(body.data.materials[gnm.PARTS.index("skin")], pictures["colour"], pictures["orm"])


def plain(
    head: gnm.Head,
    vertices: np.ndarray,
    name: str,
    at: tuple[float, float, float] = (0.0, 0.0, 0.0),
    notes: Mapping[str, object] | None = None,
) -> bpy.types.Object:
    """A head with nothing to move it: the mesh alone, set down at a place given in the model's axes."""
    body = bpy.data.objects.new(name, _mesh(head, vertices, name))
    bpy.context.scene.collection.objects.link(body)
    body.location = to_blender(np.asarray(at, dtype=np.float64)).tolist()
    for key, value in (notes or {}).items():
        body[key] = value
    return body


def build(
    head: gnm.Head,
    vertices: np.ndarray,
    joints: np.ndarray,
    faces: Mapping[str, np.ndarray],
    name: str,
    notes: Mapping[str, object] | None = None,
    fringe: Fringe | None = None,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Build a head and its rig. Returns the mesh and the armature.

    `vertices` and `joints` are the head at rest, in the model's axes. `faces` maps the name of each
    face the head can make to its (V, 3) offsets from rest. `notes` is kept on the mesh as it is
    given, and goes into the file with it: plain numbers, names, and lists and tables of them, in
    the model's axes. `fringe` is the head's lashes.
    """
    rig = joints_of(f"{name}-rig", head.joint_names, head.joint_parents, joints)
    return on_joints(head, vertices, faces, name, rig, head.joint_names, head.weights.T, notes, fringe), rig


def on_joints(
    head: gnm.Head,
    vertices: np.ndarray,
    faces: Mapping[str, np.ndarray],
    name: str,
    rig: bpy.types.Object,
    joint_names: Sequence[str],
    ties: np.ndarray,
    notes: Mapping[str, object] | None = None,
    fringe: Fringe | None = None,
) -> bpy.types.Object:
    """Build a head on joints that are already there: the head model's own, or those of a whole sleeper.

    `ties` is (V, joints): how much of each joint's move a vertex takes. A lash is tied as the
    vertex of the lid it grows from is, and each face moves it as the fringe says.
    """
    body = bpy.data.objects.new(name, _mesh(head, vertices, name, fringe))
    bpy.context.scene.collection.objects.link(body)
    for key, value in (notes or {}).items():
        body[key] = value
    rest = to_blender(vertices)
    if fringe is not None:
        ties = np.concatenate([ties, ties[fringe.grows_from]])
        rest = np.concatenate([rest, to_blender(fringe.vertices)])
    tie(body, rig, joint_names, ties)

    body.shape_key_add(name="Basis", from_mix=False)
    for face, offsets in faces.items():
        moved = to_blender(offsets) if fringe is None else np.concatenate([to_blender(offsets), to_blender(fringe.faces[face])])
        key = body.shape_key_add(name=face, from_mix=False)
        key.data.foreach_set("co", (rest + moved).astype(np.float32).reshape(-1))
        # Blender makes a new shape key at its full strength. A head at rest makes no face: neither
        # where it is baked nor in the file that is written of it.
        key.value = 0.0
    return body
