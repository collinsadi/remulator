"""Pictures worked out by Blender's path tracer on the graphics card, for one part of a mesh, on that part's square of texture."""

import bpy
import numpy as np

from .scene import select_only

# The largest part of the sky a texel may be shut off from and still count as fully open, and how
# far a ray goes looking for something in its way, in metres: folds and hollows, not the whole head.
REACH = 0.025
SAMPLES = 96
MARGIN = 8


def gpu() -> bool:
    """Turn on the graphics card for the path tracer. False if there is none it can use."""
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.refresh_devices()
        if any(one.type == kind for one in preferences.devices):
            for one in preferences.devices:
                one.use = one.type == kind
            return True
    return False


def open_to_the_sky(body: bpy.types.Object, part: str, size: int, reach: float = REACH) -> np.ndarray:
    """How open each texel of one part of a mesh is to the light about it: (size, size), 1 in the open, 0 shut in.

    `part` is the name of the material whose square of texture is drawn. Only what lies within
    `reach` of a point can shut it in, so this finds the folds and the hollows (the inside of a
    nostril, the crease of a lid, the bowl of an ear) and not the shade of the head as a whole.
    Row 0 is the top row.
    """
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU" if gpu() else "CPU"
    scene.cycles.samples = SAMPLES
    if scene.world is None:
        scene.world = bpy.data.worlds.new("open")
    scene.world.light_settings.distance = reach

    # Every material is baked at once, each into the picture its tree points at. Only one is wanted.
    wanted = bpy.data.images.new(f"{part}-open", size, size, float_buffer=True, is_data=True)
    unwanted = bpy.data.images.new("unwanted", 8, 8, is_data=True)
    added = []
    for material in body.data.materials:
        nodes = material.node_tree.nodes
        node = nodes.new("ShaderNodeTexImage")
        node.image = wanted if material.name == part else unwanted
        before = nodes.active
        nodes.active = node
        added.append((nodes, node, before))
    try:
        select_only(body)
        bpy.ops.object.bake(type="AO", margin=MARGIN, use_clear=True)
        pixels = np.empty(size * size * 4, dtype=np.float32)
        wanted.pixels.foreach_get(pixels)
    finally:
        for nodes, node, before in added:
            nodes.remove(node)
            nodes.active = before
        bpy.data.images.remove(wanted)
        bpy.data.images.remove(unwanted)
    # Blender's rows run from the bottom up.
    return pixels.reshape(size, size, 4)[::-1, :, 0].copy()
