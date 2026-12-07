"""MakeHuman's rig, read from its files: the joints of a body, and what ties each vertex to them.

Two files of MakeHuman's data make a rig. One names the bones, each with the bone above it and a
rule for where it begins on a figure of any shape: at the middle of one of the small cubes the
base mesh carries, at a vertex, or half-way between vertices. The other gives, for every bone,
the vertices it moves and by how much.

Only where a bone begins is used here. A joint is a point, and a joint at rest has no turn of its
own: to pose a body is to turn its joints in the figure's own axes, each carrying the joints below
it. MakeHuman's files are CC0. They are read here by this project's own code.
"""

import json
from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .gnm import rotation
from .makehuman import Figure, NotAFigure

# How many joints a vertex may be tied to in a file the web loads.
TIES = 4


@dataclass(frozen=True)
class Rig:
    """The joints of a figure, each after the joint above it, and what ties every vertex to them."""

    names: tuple[str, ...]
    parents: tuple[int, ...]  # the place of the joint above each, or -1 for the first
    found_at: tuple[np.ndarray, ...]  # for each joint, the vertices of the figure whose middle it is
    weights: np.ndarray  # (V, J): how much of each joint's move a vertex takes. Each row adds up to one.

    def joints_of(self, vertices: np.ndarray) -> np.ndarray:
        """Where the joints are on a figure of this shape. (J, 3)."""
        return np.stack([vertices[found].mean(axis=0) for found in self.found_at])

    def folded(self, keep: Collection[str]) -> "Rig":
        """The rig with only the joints named: what was tied to any other is tied to the nearest kept joint above it."""
        unknown = set(keep) - set(self.names)
        if unknown:
            raise KeyError(f"the rig has no joint named {sorted(unknown)}")
        into: list[int] = []
        for place, name in enumerate(self.names):
            at = place
            while at >= 0 and self.names[at] not in keep:
                at = self.parents[at]
            if at < 0:
                raise ValueError(f"nothing kept lies above the joint {name}")
            into.append(at)
        kept = [place for place, name in enumerate(self.names) if name in keep]
        new = {old: place for place, old in enumerate(kept)}
        weights = np.zeros((len(self.weights), len(kept)))
        for place, target in enumerate(into):
            weights[:, new[target]] += self.weights[:, place]
        parents = tuple(-1 if self.parents[old] < 0 else new[into[self.parents[old]]] for old in kept)
        return Rig(tuple(self.names[old] for old in kept), parents, tuple(self.found_at[old] for old in kept), weights)


def load(figure: Figure, name: str = "default") -> Rig:
    """Read one of MakeHuman's rigs for its figure, by name."""
    folder = figure.folder / "rigs" / "standard"
    try:
        bones = json.loads((folder / f"rig.{name}.json").read_text(encoding="utf-8"))
        tied = json.loads((folder / f"weights.{name}.json").read_text(encoding="utf-8"))["weights"]
    except (OSError, KeyError, json.JSONDecodeError) as error:
        raise NotAFigure(f"the figure has no rig '{name}' that can be read: {error}") from error

    # Each joint after the one above it, and the joints under one in the order of their names.
    under: dict[str, list[str]] = {}
    for bone, told in bones.items():
        under.setdefault(told.get("parent", ""), []).append(bone)
    if len(under.get("", [])) != 1:
        raise NotAFigure(f"the rig '{name}' has {len(under.get('', []))} first joints, not one")
    names: list[str] = []
    parents: list[int] = []
    waiting = [(under[""][0], -1)]
    while waiting:
        bone, parent = waiting.pop()
        names.append(bone)
        parents.append(parent)
        waiting += [(child, len(names) - 1) for child in sorted(under.get(bone, []), reverse=True)]
    if len(names) != len(bones):
        raise NotAFigure(f"the rig '{name}' has joints that hang from nothing")

    count = len(figure.vertices)
    found_at: list[np.ndarray] = []
    for bone in names:
        begins = bones[bone]["head"]
        how = begins.get("strategy")
        if how == "CUBE" and begins.get("cube_name") in figure.groups:
            found = figure.vertices_of(begins["cube_name"])
        elif how == "VERTEX":
            found = np.array([begins["vertex_index"]], dtype=np.int64)
        elif how == "MEAN":
            found = np.array(begins["vertex_indices"], dtype=np.int64)
        else:
            raise NotAFigure(f"the joint {bone} begins by a rule that is not understood: {how}")
        if not len(found) or found.min() < 0 or found.max() >= count:
            raise NotAFigure(f"the joint {bone} begins at a vertex the figure does not have")
        found_at.append(found)

    if set(tied) - set(names):
        raise NotAFigure(f"the rig '{name}' ties vertices to joints it does not have")
    weights = np.zeros((count, len(names)))
    for place, bone in enumerate(names):
        pairs = np.array(tied.get(bone, []), dtype=np.float64).reshape(-1, 2)
        if len(pairs):
            weights[pairs[:, 0].astype(np.int64), place] = pairs[:, 1]
    total = weights.sum(axis=1)
    if total.min() <= 0.0:
        raise NotAFigure(f"the rig '{name}' leaves {int((total <= 0.0).sum())} vertices tied to nothing")
    return Rig(tuple(names), tuple(parents), tuple(found_at), weights / total[:, None])


def at_most(weights: np.ndarray, ties: int = TIES) -> np.ndarray:
    """Weights with no vertex tied to more than so many joints: the strongest ties are kept, and made to add up to one again."""
    if weights.shape[1] <= ties:
        return weights / weights.sum(axis=1, keepdims=True)
    weakest = np.argsort(weights, axis=1)[:, : weights.shape[1] - ties]
    kept = weights.copy()
    np.put_along_axis(kept, weakest, 0.0, axis=1)
    return kept / kept.sum(axis=1, keepdims=True)


def turned(joints: np.ndarray, parents: tuple[int, ...], turns: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Where a pose puts each joint's own space: for each joint a turn (J, 3, 3) and a move (J, 3).

    `turns` is (J, 3): each joint's turn as an axis times an angle in radians, in the figure's
    axes as they stand once the joints above it have turned. A point p that goes wholly with
    joint j ends at turn[j] @ p + move[j].
    """
    turn = np.empty((len(joints), 3, 3))
    at = np.empty((len(joints), 3))
    for place, parent in enumerate(parents):
        own = rotation(turns[place])
        if parent < 0:
            turn[place], at[place] = own, joints[place]
        else:
            turn[place] = turn[parent] @ own
            at[place] = at[parent] + turn[parent] @ (joints[place] - joints[parent])
    return turn, at - np.einsum("jmn,jn->jm", turn, joints)


def posed(vertices: np.ndarray, weights: np.ndarray, joints: np.ndarray, parents: tuple[int, ...], turns: np.ndarray) -> np.ndarray:
    """Vertices at rest, moved by a pose: each goes with its joints, as much with each as it is tied to it. (V, 3)."""
    turn, move = turned(joints, parents, turns)
    each = np.einsum("vj,jmn->vmn", weights, turn)
    return np.einsum("vmn,vn->vm", each, vertices) + weights @ move
