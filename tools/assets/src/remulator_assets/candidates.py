"""A contact sheet: the heads of a run of seeds side by side in one file, each with its seed and its size beside it.

It is for choosing a sleeper's head by eye. The head that is chosen is kept as its numbers and its
seed. The sheet is thrown away.
"""

from collections.abc import Sequence

import numpy as np

from . import inputs, sites
from .paths import OUT_DIR, TOOL_DIR

# How the heads are laid out: so many to a row, and so far from one to the next, in metres.
COLUMNS = 6
ACROSS = 0.30
DOWN = 0.40
# Where a head's label is read, from the middle of its ring of sites: under the chin, in front of the neck.
LABEL_AT = np.array([0.0, -0.19, 0.11])


def place_of(index: int) -> np.ndarray:
    """Where the head at a place in the run stands on the sheet: rows from the top, each from the left of the picture."""
    column, row = index % COLUMNS, index // COLUMNS
    # The picture is taken from in front, so its left is the sheet's -X.
    return np.array([(column - (COLUMNS - 1) / 2) * ACROSS, -row * DOWN, 0.0])


def run(seeds: Sequence[int], spread: float = 1.0, name: str = "sheet") -> int:
    """Build the sheet and say how each head measures. Returns 0."""
    from .blender import export, scene
    from .blender.head import plain

    head = inputs.head()
    sampler = inputs.sampler()
    scene.empty()
    made = []
    print("  seed   round   nasion to inion   ear to ear   (cm)")
    for index, seed in enumerate(seeds):
        vertices = head.shape(sampler.identity(seed, spread))
        frame = sites.measure(head, vertices)
        # A head stands with the middle of its ring of sites at its place, and is turned about that point when looked at.
        middle = (frame.sites["Fpz"] + frame.sites["Oz"] + frame.sites["T7"] + frame.sites["T8"]) / 4
        label = {
            "text": f"{seed} · {frame.circumference * 100:.1f} cm",
            "at": [float(value) for value in middle + LABEL_AT],
            "about": [float(value) for value in middle],
        }
        made.append(plain(head, vertices, f"seed-{seed}", tuple(place_of(index) - middle), {"label": label}))
        print(f"  {seed:4d}   {frame.circumference * 100:5.1f}   {frame.nasion_to_inion * 100:15.1f}   {frame.ear_to_ear * 100:10.1f}")
    path = export.gltf(OUT_DIR / "candidates" / f"{name}.glb", *made)
    print(f"Wrote {path.relative_to(TOOL_DIR)}, {path.stat().st_size / 1e6:.1f} MB, {len(made)} heads")
    return 0


def seeds_of(text: str) -> list[int]:
    """The seeds a run names: '7', '1-18' or '3,9,40-42'."""
    seeds: list[int] = []
    for part in text.split(","):
        first, _, last = part.partition("-")
        seeds += list(range(int(first), int(last or first) + 1))
    if not seeds:
        raise ValueError(f"'{text}' names no seed")
    return seeds
