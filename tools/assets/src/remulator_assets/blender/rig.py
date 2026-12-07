"""Joints in Blender, and meshes tied to them."""

from collections.abc import Sequence

import bpy
import numpy as np

from .scene import select_only, to_blender

_BONE_LENGTH = 0.03


def joints_of(name: str, names: Sequence[str], parents: Sequence[int], joints: np.ndarray) -> bpy.types.Object:
    """An armature with a bone for each joint, each after the one above it. `joints` is (J, 3) in the model's axes.

    Every bone stands straight up with no roll. Blender measures a bone's turn from that pose,
    and the exporter measures a joint's from the file's own axes (Y up): standing up, the two
    agree, so in the exported file a joint at rest has no turn of its own, and a turn given to
    it is a turn in the model's axes.
    """
    data = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(rig)
    select_only(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    bones = []
    for place, joint in enumerate(names):
        bone = data.edit_bones.new(joint)
        bone.head = to_blender(joints[place]).tolist()
        bone.tail = (bone.head[0], bone.head[1], bone.head[2] + _BONE_LENGTH)
        bone.roll = 0.0
        if parents[place] >= 0:
            bone.parent = bones[parents[place]]
        bones.append(bone)
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def tie(body: bpy.types.Object, rig: bpy.types.Object, names: Sequence[str], ties: np.ndarray) -> None:
    """Tie a mesh to the joints of a rig. `ties` is (V, J): how much of each joint's move a vertex takes."""
    for place, joint in enumerate(names):
        held = np.flatnonzero(ties[:, place] > 0)
        if not len(held):
            continue
        group = body.vertex_groups.new(name=joint)
        for index in held:
            group.add([int(index)], float(ties[index, place]), "REPLACE")
    # The mesh is tied to the rig by its modifier alone, and is not made its child: a skinned
    # mesh takes no move from a node above it, and a file that puts one there is warned about.
    modifier = body.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
