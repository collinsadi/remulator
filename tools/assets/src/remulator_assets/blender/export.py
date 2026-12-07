"""From Blender to glTF: one binary file, Y up, with its morph targets, its skin and whatever was noted on its objects."""

from pathlib import Path

import bpy

from .scene import select_only


def gltf(path: Path, *objects: bpy.types.Object) -> Path:
    """Write the objects given as one .glb file."""
    # Blender's own modules can be imported only once Blender itself has been.
    import addon_utils

    addon_utils.enable("io_scene_gltf2", default_set=False)
    path.parent.mkdir(parents=True, exist_ok=True)
    select_only(*objects)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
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
