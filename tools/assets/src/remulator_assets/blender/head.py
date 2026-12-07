"""A head in Blender, made from the model's arrays: a mesh in five parts, four bones, and a shape key for each face it can make."""

from collections.abc import Mapping

import bpy
import numpy as np

from .. import gnm
from .scene import select_only, to_blender

# A plain colour for each part until it has a material of its own: enough to tell them apart.
_PLAIN = {
    "skin": (0.55, 0.42, 0.36, 1.0),
    "eye": (0.85, 0.85, 0.82, 1.0),
    "cornea": (0.9, 0.95, 1.0, 1.0),
    "teeth": (0.8, 0.78, 0.7, 1.0),
    "tongue": (0.6, 0.3, 0.3, 1.0),
}
_BONE_LENGTH = 0.03


def build(
    head: gnm.Head,
    vertices: np.ndarray,
    joints: np.ndarray,
    faces: Mapping[str, np.ndarray],
    name: str,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Build a head and its rig. Returns the mesh and the armature.

    `vertices` and `joints` are the head at rest, in the model's axes. `faces` maps the name of each
    face the head can make to its (V, 3) offsets from rest.
    """
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(vertices).tolist(), [], head.quads.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(head.quads), dtype=bool))

    # Each part in its own unit square of the texture, as the model lays it out.
    layer = mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", head.quad_uvs.reshape(-1))

    for part in gnm.PARTS:
        material = bpy.data.materials.new(part)
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = _PLAIN[part]
        shader.inputs["Roughness"].default_value = 0.05 if part == "cornea" else 0.5
        mesh.materials.append(material)
    mesh.polygons.foreach_set("material_index", head.quad_parts())
    mesh.update()

    body = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(body)

    # The rig. Every bone stands straight up with no roll. Blender measures a bone's turn from
    # that pose, and the exporter measures a joint's from the file's own axes (Y up): standing
    # up, the two agree, so in the exported file a joint at rest has no turn of its own, and a
    # turn given to it is a turn in the head's axes.
    data = bpy.data.armatures.new(f"{name}-rig")
    rig = bpy.data.objects.new(f"{name}-rig", data)
    bpy.context.scene.collection.objects.link(rig)
    select_only(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    bones = []
    for place, joint in enumerate(head.joint_names):
        bone = data.edit_bones.new(joint)
        bone.head = to_blender(joints[place]).tolist()
        bone.tail = (bone.head[0], bone.head[1], bone.head[2] + _BONE_LENGTH)
        bone.roll = 0.0
        parent = head.joint_parents[place]
        if parent >= 0:
            bone.parent = bones[parent]
        bones.append(bone)
    bpy.ops.object.mode_set(mode="OBJECT")

    for place, joint in enumerate(head.joint_names):
        group = body.vertex_groups.new(name=joint)
        weights = head.weights[place]
        for index in np.flatnonzero(weights > 0):
            group.add([int(index)], float(weights[index]), "REPLACE")
    # The mesh is tied to the rig by its modifier alone, and is not made its child: a skinned
    # mesh takes no move from a node above it, and a file that puts one there is warned about.
    modifier = body.modifiers.new("rig", "ARMATURE")
    modifier.object = rig

    body.shape_key_add(name="Basis", from_mix=False)
    rest = to_blender(vertices)
    for face, offsets in faces.items():
        key = body.shape_key_add(name=face, from_mix=False)
        key.data.foreach_set("co", (rest + to_blender(offsets)).astype(np.float32).reshape(-1))
    return body, rig
