"""From Blender to glTF: Y up, with its morph targets, its skin and whatever was noted on its objects.

A path ending in .glb gives one binary file. A path ending in .gltf gives a description, its data
in a .bin file beside it, and each picture as a file of its own in the same folder: a page whose
policy lets it ask only its own origin for things can load those, where pictures packed inside
one file reach it as addresses of another kind.
"""

from pathlib import Path

import bpy

from .scene import select_only


def gltf(path: Path, *objects: bpy.types.Object) -> Path:
    """Write the objects given as glTF: one .glb file, or a .gltf file with its data and pictures beside it."""
    # Blender's own modules can be imported only once Blender itself has been.
    import addon_utils

    addon_utils.enable("io_scene_gltf2", default_set=False)
    path.parent.mkdir(parents=True, exist_ok=True)
    select_only(*objects)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLTF_SEPARATE" if path.suffix == ".gltf" else "GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
        export_skins=True,
        export_morph=True,
        export_morph_normal=True,
        export_animations=False,
        export_extras=True,
    )
    return path
