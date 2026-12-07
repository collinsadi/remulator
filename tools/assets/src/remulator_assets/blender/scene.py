"""An empty Blender file to build in, and the turn from the model's axes to Blender's and back."""

import bpy
import numpy as np


def empty() -> None:
    """Start from nothing: no cube, no lamp, no settings of the user's."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_blender(points: np.ndarray) -> np.ndarray:
    """(..., 3) points or offsets from the model's axes (Y up, face toward +Z) to Blender's (Z up, face toward -Y)."""
    points = np.asarray(points)
    return np.stack([points[..., 0], -points[..., 2], points[..., 1]], axis=-1)


def from_blender(points: np.ndarray) -> np.ndarray:
    """(..., 3) points or offsets from Blender's axes back to the model's."""
    points = np.asarray(points)
    return np.stack([points[..., 0], points[..., 2], -points[..., 1]], axis=-1)


def select_only(*objects: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for one in objects:
        one.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
