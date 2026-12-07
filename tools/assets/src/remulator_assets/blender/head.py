"""A head in Blender, made from the model's arrays: a mesh in five parts, four bones, and a shape key for each face it can make.

Or the mesh alone, set down at a place, for looking at many heads side by side.
"""

from collections.abc import Mapping
from pathlib import Path

import bpy
import numpy as np

from .. import gnm
from .scene import select_only, to_blender

# A plain colour for each part until it has a material of its own: enough to tell them apart.
_PLAIN = {
    "skin": (0.55, 0.42, 0.36, 1.0),
    "eye": (0.85, 0.85, 0.82, 1.0),
    "cornea": (0.0, 0.0, 0.0, 0.12),
    "teeth": (0.8, 0.78, 0.7, 1.0),
    "tongue": (0.6, 0.3, 0.3, 1.0),
}
# Inside the eye the iris and the pupil are told from the white by a colour on their vertices,
# until the eye has a texture: it is what shows which way an eye looks.
_TINTS = (("irises", (0.22, 0.13, 0.08, 1.0)), ("pupils", (0.01, 0.01, 0.01, 1.0)))
_BONE_LENGTH = 0.03


def _mesh(head: gnm.Head, vertices: np.ndarray, name: str) -> bpy.types.Mesh:
    """The mesh of a head at rest: its quads, its texture squares, a material for each part and a tint for the iris and the pupil."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(vertices).tolist(), [], head.quads.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(head.quads), dtype=bool))

    # Each part in its own unit square of the texture, as the model lays it out.
    layer = mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", head.quad_uvs.reshape(-1))

    # One material for each part, shared by every head in the file.
    for part in gnm.PARTS:
        material = bpy.data.materials.get(part)
        if material is None:
            material = bpy.data.materials.new(part)
            material.use_nodes = True
            shader = material.node_tree.nodes.get("Principled BSDF")
            shader.inputs["Base Color"].default_value = _PLAIN[part]
            shader.inputs["Alpha"].default_value = _PLAIN[part][3]
            shader.inputs["Roughness"].default_value = 0.05 if part == "cornea" else 0.5
            if _PLAIN[part][3] < 1:
                # The cornea is clear and has no colour of its own: what shows of it is the light it throws back.
                material.surface_render_method = "BLENDED"
        mesh.materials.append(material)
    mesh.polygons.foreach_set("material_index", head.quad_parts())

    tints = np.ones((len(vertices), 4), dtype=np.float32)
    for group, tint in _TINTS:
        tints[head.within(group)] = tint
    colours = mesh.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
    colours.data.foreach_set("color", tints.reshape(-1))
    mesh.color_attributes.active_color = colours
    mesh.color_attributes.render_color_index = 0
    mesh.update()
    return mesh


# The name by which Blender's glTF exporter knows the node that carries what a material says beyond
# the shader's own inputs. A node group of this name with an input called Occlusion is what it reads.
_BEYOND = "glTF Material Output"


def dress(body: bpy.types.Object, pictures: Mapping[str, Path]) -> None:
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
    tints.data.foreach_set("color", np.ones(len(tints.data) * 4, dtype=np.float32))

    material = body.data.materials[gnm.PARTS.index("skin")]
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes.get("Principled BSDF")

    colour = nodes.new("ShaderNodeTexImage")
    colour.image = bpy.data.images.load(str(pictures["colour"]))
    links.new(colour.outputs["Color"], shader.inputs["Base Color"])

    three = nodes.new("ShaderNodeTexImage")
    three.image = bpy.data.images.load(str(pictures["orm"]))
    # Numbers, not a colour: they are not to be read the way a screen shows colour.
    three.image.colorspace_settings.name = "Non-Color"
    apart = nodes.new("ShaderNodeSeparateColor")
    links.new(three.outputs["Color"], apart.inputs["Color"])
    links.new(apart.outputs["Green"], shader.inputs["Roughness"])
    links.new(apart.outputs["Blue"], shader.inputs["Metallic"])
    group = bpy.data.node_groups.get(_BEYOND)
    if group is None:
        group = bpy.data.node_groups.new(_BEYOND, "ShaderNodeTree")
        group.interface.new_socket("Occlusion", socket_type="NodeSocketFloat", in_out="INPUT")
    beyond = nodes.new("ShaderNodeGroup")
    beyond.node_tree = group
    links.new(apart.outputs["Red"], beyond.inputs["Occlusion"])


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
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Build a head and its rig. Returns the mesh and the armature.

    `vertices` and `joints` are the head at rest, in the model's axes. `faces` maps the name of each
    face the head can make to its (V, 3) offsets from rest. `notes` is kept on the mesh as it is
    given, and goes into the file with it: plain numbers, names, and lists and tables of them, in
    the model's axes.
    """
    mesh = _mesh(head, vertices, name)

    body = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(body)
    for key, value in (notes or {}).items():
        body[key] = value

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
