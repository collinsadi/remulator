"""Show that Blender runs here as a Python module, that it can render and bake on the GPU, and how much room is left."""

import platform
import sys
import time

from . import disk
from .paths import BLENDER_ENV, CACHE_DIR, OUT_DIR, TOOL_DIR, WORK_DIR

BAKE_SIZE = 64


def report() -> int:
    """Print what was found and return 0 if the asset build can run here."""
    import bpy
    import numpy

    ok = True
    print(f"Python       {platform.python_version()} on {platform.system()} {platform.machine()}")
    print(f"Blender      {bpy.app.version_string}, as the bpy module")
    print(f"numpy        {numpy.__version__}")

    device = _gpu()
    print(f"Cycles       {device or 'no GPU found: the processor would be used'}")
    try:
        seconds, lit = _bake(use_gpu=device is not None)
        print(f"Bake         {BAKE_SIZE} × {BAKE_SIZE} on the {'GPU' if device else 'processor'} in {seconds:.1f} s, {lit:.0%} of it lit")
        ok = ok and lit > 0.5
    except Exception as error:  # noqa: BLE001 (whatever stops a bake is what this command is here to show)
        print(f"Bake         failed: {type(error).__name__}: {error}")
        ok = False

    free = disk.free_bytes()
    print(f"Free space   {free / disk.GIB:.1f} GiB (a fetch or a bake stops below {disk.FLOOR_BYTES / disk.GIB:.0f})")
    # The package cache shares its files with the environment made from it, so the two are not added up.
    print(f"Blender      {disk.folder_bytes(BLENDER_ENV) / disk.GIB:.2f} GiB in {BLENDER_ENV.relative_to(TOOL_DIR)}")
    for name, folder in (("Downloads", CACHE_DIR), ("Working", WORK_DIR), ("Built", OUT_DIR)):
        print(f"{name:12s} {disk.folder_bytes(folder) / disk.GIB:.2f} GiB in {folder.relative_to(TOOL_DIR)}")
    ok = ok and free >= disk.FLOOR_BYTES
    print("The asset build can run here." if ok else "The asset build cannot run here as things stand.", file=sys.stdout if ok else sys.stderr)
    return 0 if ok else 1


def _gpu() -> str | None:
    """Turn on the GPU for Cycles and return its name, or None if there is none it can use."""
    import bpy

    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.refresh_devices()
        found = [one for one in preferences.devices if one.type == kind]
        if found:
            for one in preferences.devices:
                one.use = one.type == kind
            return f"{kind}: {', '.join(one.name for one in found)}"
    return None


def _bake(use_gpu: bool) -> tuple[float, float]:
    """Bake a lit plane to a small image. Returns the seconds it took and the share of the image that is not black."""
    import bpy
    import numpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU" if use_gpu else "CPU"
    scene.cycles.samples = 4

    bpy.ops.mesh.primitive_plane_add(size=2)
    plane = bpy.context.active_object
    material = bpy.data.materials.new("doctor")
    material.use_nodes = True
    image = bpy.data.images.new("doctor", BAKE_SIZE, BAKE_SIZE)
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    material.node_tree.nodes.active = node
    plane.data.materials.append(material)
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 3))
    bpy.context.active_object.data.energy = 3
    bpy.ops.object.select_all(action="DESELECT")
    plane.select_set(True)
    bpy.context.view_layer.objects.active = plane

    started = time.perf_counter()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT", "COLOR"})
    seconds = time.perf_counter() - started
    pixels = numpy.empty(BAKE_SIZE * BAKE_SIZE * 4, dtype=numpy.float32)
    image.pixels.foreach_get(pixels)
    lit = float((pixels.reshape(-1, 4)[:, :3].max(axis=1) > 0.05).mean())
    return seconds, lit
