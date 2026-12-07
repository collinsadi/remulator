"""Materials in Blender, as glTF can carry them: one plain colour, or pictures."""

from pathlib import Path

import bpy

# The name by which Blender's glTF exporter knows the node that carries what a material says beyond
# the shader's own inputs. A node group of this name with an input called Occlusion is what it reads.
_BEYOND = "glTF Material Output"


def plain(name: str, colour: tuple[float, float, float], dull: float) -> bpy.types.Material:
    """A material of one colour, given as what it reflects of red, green and blue in linear light."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*colour, 1.0)
    shader.inputs["Roughness"].default_value = dull
    return material


def pictured(material: bpy.types.Material, colour: Path, three: Path) -> None:
    """Give a material its pictures.

    `colour` is what the surface reflects. `three` is one picture of three things, as glTF keeps
    them: its red says how open each texel is to the light about it, its green how dull the
    surface is there, and its blue how much of a metal it is.
    """
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes.get("Principled BSDF")
    painted = nodes.new("ShaderNodeTexImage")
    painted.image = bpy.data.images.load(str(colour))
    links.new(painted.outputs["Color"], shader.inputs["Base Color"])

    numbers = nodes.new("ShaderNodeTexImage")
    numbers.image = bpy.data.images.load(str(three))
    # Numbers, not a colour: they are not to be read the way a screen shows colour.
    numbers.image.colorspace_settings.name = "Non-Color"
    apart = nodes.new("ShaderNodeSeparateColor")
    links.new(numbers.outputs["Color"], apart.inputs["Color"])
    links.new(apart.outputs["Green"], shader.inputs["Roughness"])
    links.new(apart.outputs["Blue"], shader.inputs["Metallic"])
    group = bpy.data.node_groups.get(_BEYOND)
    if group is None:
        group = bpy.data.node_groups.new(_BEYOND, "ShaderNodeTree")
        group.interface.new_socket("Occlusion", socket_type="NodeSocketFloat", in_out="INPUT")
    beyond = nodes.new("ShaderNodeGroup")
    beyond.node_tree = group
    links.new(apart.outputs["Red"], beyond.inputs["Occlusion"])
