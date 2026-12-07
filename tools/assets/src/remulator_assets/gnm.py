"""GNM Head, read and worked out with NumPy.

GNM is a parametric model of the human head, learned from scans and published by Google under the
Apache License 2.0. Its file holds a template mesh of 17,821 vertices in quads; 253 directions that
tell one head from another (the head, the eyeballs, the teeth); 383 directions of expression, in
blocks (each eye's region, the lower face, the tongue, the pupils); four joints (neck, head, left
eye, right eye); and the weights that tie every vertex to those joints.

A head is the template plus a weighted sum of identity directions. A face is that plus a weighted
sum of expression directions. A pose turns the result about the joints.

Units are metres. Y is up and the face looks down +Z, which is also how glTF and the stage have
it: nothing is turned on the way.

The sampler is a small network, also Google's, that turns a random draw and a few weights into the
253 numbers of a believable head, or into the 383 of a named expression. Its weights are read from
the copy that the genome add-on for Blender carries, converted to NumPy.

A head is drawn from a seed and from nothing else. The weights that steer the sampler toward one
kind of head or another are drawn from the seed too, used once and thrown away: they are never
chosen here, never named and never kept, and a head is known only by its numbers and its seed.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

# The parts a head is drawn in, each with its own material. They follow the model's own division
# of its texture space.
PARTS = ("skin", "eye", "cornea", "teeth", "tongue")
_PART_GROUPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("skin", ("skin",)),
    ("eye", ("eyes", "&eye_interiors")),
    ("cornea", ("eyes", "&eye_exteriors")),
    ("teeth", ("upper_teeth_and_gums", "lower_teeth_and_gums")),
    ("tongue", ("tongue",)),
)
# A vertex belongs to a group from this weight up.
_IN_GROUP = 1e-4

# The sampler is steered by sets of weights, and the weights of each set add up to one.
_STEERED_BY = (2, 4)
# How a seed's steering weights are spread within a set. Below one, a draw leans toward one weight
# of the set, and a head that lies between two is the rarer case.
_LEAN = 0.35

# The named expressions the sampler knows, in its own order.
EXPRESSIONS = (
    "surprise",
    "disgust",
    "suck",
    "compress_face",
    "stretch_face",
    "happy",
    "squint",
    "platysma",
    "blow",
    "funneler",
    "smile_wide",
    "corners_down",
    "pucker",
    "wink_left",
    "wink_right",
    "mouth_left",
    "mouth_right",
    "lips_roll_in",
    "snarl",
    "tongue_center",
)


class NotAModel(ValueError):
    """The file is not a GNM head, or not the version this was written for."""


@dataclass(frozen=True)
class Head:
    """The model, as read from its file."""

    version: str
    vertices: np.ndarray  # (V, 3) the template
    joints: np.ndarray  # (J, 3)
    joint_names: tuple[str, ...]
    joint_parents: tuple[int, ...]
    weights: np.ndarray  # (J, V) how much of each joint moves each vertex
    identity_basis: np.ndarray  # (I, V, 3)
    joint_identity_basis: np.ndarray  # (I, J, 3)
    identity_names: tuple[str, ...]
    expression_basis: np.ndarray  # (E, V, 3)
    expression_names: tuple[str, ...]
    quads: np.ndarray  # (Q, 4) vertex indices
    quad_uvs: np.ndarray  # (Q, 4, 2) each part in its own unit square
    group_names: tuple[str, ...]
    groups: np.ndarray  # (G, V)
    mirror: np.ndarray  # (V,) the vertex across the midline from each

    # ---------------------------------------------------------------- shape

    def shape(self, identity: Sequence[float] | np.ndarray | None = None, expression: Sequence[float] | np.ndarray | None = None) -> np.ndarray:
        """The (V, 3) vertices of a head at rest: no joint turned."""
        return self.vertices + self.identity_offsets(identity) + self.expression_offsets(expression)

    def identity_offsets(self, identity: Sequence[float] | np.ndarray | None) -> np.ndarray:
        if identity is None:
            return np.zeros_like(self.vertices)
        return np.tensordot(_numbers(identity, len(self.identity_names), "identity"), self.identity_basis, axes=1)

    def expression_offsets(self, expression: Sequence[float] | np.ndarray | None) -> np.ndarray:
        if expression is None:
            return np.zeros_like(self.vertices)
        return np.tensordot(_numbers(expression, len(self.expression_names), "expression"), self.expression_basis, axes=1)

    def joints_of(self, identity: Sequence[float] | np.ndarray | None = None) -> np.ndarray:
        """Where the (J, 3) joints of a head sit."""
        if identity is None:
            return self.joints.copy()
        return self.joints + np.tensordot(_numbers(identity, len(self.identity_names), "identity"), self.joint_identity_basis, axes=1)

    def posed(self, vertices: np.ndarray, joints: np.ndarray, turns: np.ndarray) -> np.ndarray:
        """Vertices at rest, turned about the joints. `turns` is (J, 3): each joint's turn as an axis times an angle in radians."""
        world: list[np.ndarray] = []
        for j, parent in enumerate(self.joint_parents):
            local = np.eye(4)
            local[:3, :3] = rotation(turns[j])
            local[:3, 3] = joints[j] if parent < 0 else joints[j] - joints[parent]
            world.append(local if parent < 0 else world[parent] @ local)
        turned = np.stack([matrix[:3, :3] for matrix in world])
        moved = np.stack([matrix[:3, 3] for matrix in world]) - np.einsum("jmn,jn->jm", turned, joints)
        each = np.einsum("jv,jmn->vmn", self.weights, turned)
        return (np.einsum("vmn,vn->vm", each, vertices) + self.weights.T @ moved).astype(np.float32)

    # ---------------------------------------------------------------- parts and blocks

    def group(self, name: str) -> np.ndarray:
        """The (V,) weights of a named group of vertices."""
        return self.groups[self.group_names.index(name)]

    def within(self, *names: str) -> np.ndarray:
        """A (V,) mask from groups: a name adds its vertices, `&name` keeps only those also in it, `-name` takes its away."""
        mask = np.zeros(len(self.vertices), dtype=bool)
        for name in names:
            sign, name = (name[0], name[1:]) if name[0] in "&-" else ("|", name)
            inside = self.group(name) > _IN_GROUP
            mask = mask | inside if sign == "|" else mask & inside if sign == "&" else mask & ~inside
        return mask

    def quad_parts(self) -> np.ndarray:
        """The part each quad belongs to, as a place in PARTS. Every quad is in exactly one."""
        parts = np.full(len(self.quads), -1, dtype=np.int32)
        for place, (_, names) in enumerate(_PART_GROUPS):
            inside = np.all(self.within(*names)[self.quads], axis=1)
            if np.any(parts[inside] >= 0):
                raise NotAModel(f"some quads lie in {PARTS[place]} and in another part")
            parts[inside] = place
        if np.any(parts < 0):
            raise NotAModel("some quads lie in no part")
        return parts

    def block(self, name: str, of: str = "expression") -> slice:
        """The run of expression (or identity) directions whose names begin with `name`: 'left_eye_region', 'lower_face_region', 'head'."""
        names = self.expression_names if of == "expression" else self.identity_names
        places = [i for i, one in enumerate(names) if one.rsplit("_", 1)[0] == name]
        if not places or places != list(range(places[0], places[-1] + 1)):
            raise KeyError(f"no run of {of} directions is called {name}")
        return slice(places[0], places[-1] + 1)


def rotation(turn: np.ndarray) -> np.ndarray:
    """The (3, 3) rotation of a turn given as an axis times an angle in radians."""
    turn = np.asarray(turn, dtype=np.float64)
    angle = float(np.linalg.norm(turn))
    if angle < 1e-12:
        return np.eye(3)
    x, y, z = turn / angle
    cross = np.array([[0.0, -z, y], [z, 0.0, -x], [-y, x, 0.0]])
    return np.eye(3) + np.sin(angle) * cross + (1.0 - np.cos(angle)) * (cross @ cross)


def _numbers(values: Sequence[float] | np.ndarray, count: int, what: str) -> np.ndarray:
    numbers = np.asarray(values, dtype=np.float32).reshape(-1)
    if numbers.shape != (count,):
        raise ValueError(f"an {what} is {count} numbers, not {numbers.size}")
    return numbers


_FIELDS = (
    "template_vertex_positions",
    "template_joint_positions",
    "vertex_identity_basis",
    "joint_identity_basis",
    "expression_basis",
    "identity_names",
    "expression_names",
    "joint_names",
    "joint_parent_indices",
    "skinning_weights",
    "quads",
    "quad_uvs",
    "vertex_group_names",
    "vertex_groups",
    "mirror_indices",
)


def load_head(path: Path) -> Head:
    """Read the model's file. Nothing in it is run: it is arrays of numbers and of names."""
    with np.load(path, allow_pickle=False) as data:
        missing = [field for field in _FIELDS if field not in data.files]
        if missing:
            raise NotAModel(f"{path} is not a GNM head: it has no {', '.join(missing)}")
        vertices = data["template_vertex_positions"].astype(np.float32)
        count = len(vertices)
        head = Head(
            version=str(data["version"]) if "version" in data.files else "?",
            vertices=vertices,
            joints=data["template_joint_positions"].astype(np.float32),
            joint_names=tuple(str(name) for name in data["joint_names"]),
            joint_parents=tuple(int(parent) for parent in data["joint_parent_indices"]),
            weights=data["skinning_weights"].astype(np.float32),
            identity_basis=data["vertex_identity_basis"].astype(np.float32).reshape(-1, count, 3),
            joint_identity_basis=data["joint_identity_basis"].astype(np.float32),
            identity_names=tuple(str(name) for name in data["identity_names"]),
            expression_basis=data["expression_basis"].astype(np.float32).reshape(-1, count, 3),
            expression_names=tuple(str(name) for name in data["expression_names"]),
            quads=data["quads"].astype(np.int32),
            quad_uvs=data["quad_uvs"].astype(np.float32),
            group_names=tuple(str(name) for name in data["vertex_group_names"]),
            groups=data["vertex_groups"].astype(np.float32),
            mirror=data["mirror_indices"].astype(np.int64),
        )
    if head.joint_names != ("neck", "head", "left_eye", "right_eye"):
        raise NotAModel(f"{path} has joints {head.joint_names}: this was written for neck, head and the two eyes")
    return head


# ---------------------------------------------------------------- the sampler


class _Network:
    """A few layers, each a matrix and an offset, with what is below zero cut off between them."""

    def __init__(self, data: np.lib.npyio.NpzFile, name: str) -> None:
        self.layers = [(data[f"{name}_W{i}"], data[f"{name}_b{i}"]) for i in range(int(data[f"{name}_num_layers"]))]
        self.draws = int(data[f"{name}_latent_dim"])
        self.labels = int(data[f"{name}_label_dim"])

    def __call__(self, draw: np.ndarray, labels: np.ndarray) -> np.ndarray:
        draw = np.atleast_2d(np.asarray(draw, dtype=np.float32))
        labels = np.broadcast_to(np.asarray(labels, dtype=np.float32), (len(draw), self.labels))
        values = np.concatenate([draw, labels], axis=1)
        for place, (matrix, offset) in enumerate(self.layers):
            values = values @ matrix + offset
            if place < len(self.layers) - 1:
                values = np.maximum(values, 0.0)
        return values


class Sampler:
    """Turns a seed into the numbers of a head, and a name into the numbers of an expression."""

    def __init__(self, path: Path) -> None:
        with np.load(path, allow_pickle=False) as data:
            self._identity = _Network(data, "identity")
            self._expression = _Network(data, "expression")
        if self._identity.labels != sum(_STEERED_BY):
            raise NotAModel(f"{path} steers a head by {self._identity.labels} weights: this was written for {sum(_STEERED_BY)}")
        if self._expression.labels != len(EXPRESSIONS):
            raise NotAModel(f"{path} knows {self._expression.labels} expressions: this was written for {len(EXPRESSIONS)}")
        self._usual: list[float] | None = None

    def identity(self, seed: int, spread: float = 1.0) -> np.ndarray:
        """The 253 numbers of the head a seed gives.

        `spread` is how far from the middle of its kind a head may fall: 1 is as heads are, less
        is nearer the middle. Everything else comes from the seed, the steering weights included.
        """
        rng = np.random.default_rng(seed)
        steer = np.concatenate([rng.dirichlet(np.full(count, _LEAN)) for count in _STEERED_BY]).astype(np.float32)
        draw = rng.normal(size=(1, self._identity.draws)).astype(np.float32) * np.float32(spread)
        return self._identity(draw, steer)[0]

    def expression(self, name: str) -> np.ndarray:
        """The 383 numbers of a named expression at full strength: the middle one of its kind, as strong as such a face usually is."""
        place = EXPRESSIONS.index(name)
        label = np.eye(len(EXPRESSIONS), dtype=np.float32)[place]
        middle = self._expression(np.zeros((1, self._expression.draws), dtype=np.float32), label)[0]
        if self._usual is None:
            draws = np.random.default_rng(0).normal(size=(256, self._expression.draws)).astype(np.float32)
            every = np.eye(len(EXPRESSIONS), dtype=np.float32)
            self._usual = [float(np.median(np.linalg.norm(self._expression(draws, every[i]), axis=1))) for i in range(len(EXPRESSIONS))]
        return middle * (self._usual[place] / max(float(np.linalg.norm(middle)), 1e-8))
