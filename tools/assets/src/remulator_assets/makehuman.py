"""MakeHuman's figure, read from its files and worked out with NumPy.

MakeHuman is a model of the human body, made by the MakeHuman team and given to everyone (CC0).
Its files come with MPFB, the add-on that carries MakeHuman into Blender. MPFB's code is under the
GPL, and none of it is run or copied here: only its data is read, as what it is.

  3dobjs/base.obj           the base mesh: 19,158 vertices in quads, in named groups. One group is
                            the body. The others are helpers (the shapes that clothes are fitted
                            to, the eyes, the teeth) and small cubes, each of which marks a joint
                            by its middle.
  targets/**/*.target.gz    shapes: each a list of vertices and how far each one moves.

A figure is the base mesh plus a weighted sum of shapes. The shapes used here are the broad ones: a
woman's body or a man's, a young adult's or an old one's, more or less muscle, more or less weight,
shorter or taller. MakeHuman's own heaviest body is not a heavy one (a man's has a body mass index
of about 23), so past it weight is added by the shapes MakeHuman has for fat on each part of the
body, all together and in fixed measure.

MakeHuman works in decimetres. Y is up, the face looks down +Z and the figure's left is at +X,
which is how the head model, glTF and the stage have it: only the unit changes on the way in.

MakeHuman keeps its shapes of sex and age in sets, each named for a group of people, and by
default mixes the sets in equal parts. Here they are always mixed in equal parts: every set the
folder holds, found by the pattern of its file names. None is chosen and none is named, so a body
is known by its sex, its age and its build and by nothing else.
"""

import gzip
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

# MakeHuman's unit, in metres.
DECIMETRE = 0.1
# The ages at which MakeHuman has a shape, in years. Between two of them a figure is a mix of both.
YOUNG, OLD = 25.0, 90.0
# What a body weighs for each cubic metre of its outward shape, in kilograms: about what water
# does, since the air in the chest makes up for flesh being a little denser. A rule of thumb.
DENSITY = 1000.0

# The shapes that put fat on a body, and how much of each makes one measure of it. Going further
# along MakeHuman's own shape of weight instead was tried and gives a lumpy body: see the decisions.
FAT: tuple[tuple[str, float], ...] = (
    ("torso/measure-waist-circ-incr", 1.0),
    ("torso/measure-hips-circ-incr", 1.0),
    ("torso/measure-bust-circ-incr", 1.0),
    ("stomach/stomach-pregnant-incr", 0.5),
    ("buttocks/buttocks-volume-incr", 1.0),
    ("neck/measure-neck-circ-incr", 1.0),
    ("arms/l-upperarm-fat-incr", 1.0),
    ("arms/r-upperarm-fat-incr", 1.0),
    ("arms/l-lowerarm-fat-incr", 1.0),
    ("arms/r-lowerarm-fat-incr", 1.0),
    ("legs/l-upperleg-fat-incr", 1.0),
    ("legs/r-upperleg-fat-incr", 1.0),
    ("legs/l-lowerleg-fat-incr", 1.0),
    ("legs/r-lowerleg-fat-incr", 1.0),
)
# The most fat that still gives a smooth body, in those measures.
MOST_FAT = 1.25

_BROAD = "macrodetails"
# A shape of sex and age from one of the sets: any first word but the one that marks the shapes of build.
_OF_A_SET = re.compile(r"(?!universal-)[a-z]+-(female|male)-(young|old)\.target\.gz")
_SUFFIX = ".target.gz"


class NotAFigure(ValueError):
    """The folder does not hold MakeHuman's figure, or not the one this was written for."""


@dataclass(frozen=True)
class Build:
    """What tells one body from another."""

    sex: float  # 0 a woman's body, 1 a man's
    age: float  # in years: a grown body, so a young adult's shape up to 25
    muscle: float = 0.5  # from 0 to 1, with the usual amount at the middle
    weight: float = 0.5  # from 0 to 1 likewise, which is MakeHuman's own range; past 1, so many measures of fat more
    height: float = 0.5  # from 0 to 1, with the usual height at the middle

    def __post_init__(self) -> None:
        for name, most in (("sex", 1.0), ("muscle", 1.0), ("weight", 1.0 + MOST_FAT), ("height", 1.0)):
            if not 0.0 <= getattr(self, name) <= most:
                raise ValueError(f"a build's {name} lies from 0 to {most:g}, not {getattr(self, name)}")
        if not 18.0 <= self.age <= 100.0:
            raise ValueError(f"a body here is a grown one, 18 to 100 years old, not {self.age}")


@dataclass(frozen=True)
class Shape:
    """A shape: the vertices it moves and how far it moves each, in metres."""

    vertices: np.ndarray  # (N,) indices
    offsets: np.ndarray  # (N, 3)


@dataclass(frozen=True)
class Figure:
    """The model, as read from its folder."""

    folder: Path
    vertices: np.ndarray  # (V, 3) the base mesh, in metres
    uvs: np.ndarray  # (T, 2) places on the square of texture, V up
    quads: np.ndarray  # (F, 4) vertex indices
    quad_uvs: np.ndarray  # (F, 4) indices into uvs
    quad_groups: np.ndarray  # (F,) which group each quad is of
    groups: tuple[str, ...]
    _read: dict[str, Shape] = field(default_factory=dict, compare=False, repr=False)

    def quads_of(self, group: str) -> np.ndarray:
        """Which quads are of a group. (F,) true or false."""
        if group not in self.groups:
            raise KeyError(f"the figure has no group '{group}'")
        return self.quad_groups == self.groups.index(group)

    def vertices_of(self, group: str) -> np.ndarray:
        """The vertices a group's quads stand on, in rising order."""
        return np.unique(self.quads[self.quads_of(group)])

    @property
    def joint_names(self) -> tuple[str, ...]:
        """The joints the figure marks with cubes, by name, without the word that marks them."""
        return tuple(name.removeprefix("joint-") for name in self.groups if name.startswith("joint-"))

    def joints_of(self, vertices: np.ndarray) -> dict[str, np.ndarray]:
        """Where each joint is on a figure of this shape: the middle of its cube."""
        return {name: vertices[self.vertices_of(f"joint-{name}")].mean(axis=0) for name in self.joint_names}

    def shape_named(self, name: str) -> Shape:
        """A shape by its place under the folder of shapes, without its suffix: 'nose/nose-base-down'."""
        if name not in self._read:
            path = self.folder / "targets" / f"{name}{_SUFFIX}"
            if not path.is_file():
                raise NotAFigure(f"the figure has no shape '{name}'")
            self._read[name] = _read_shape(path, len(self.vertices))
        return self._read[name]

    def shares(self, build: Build) -> dict[str, float]:
        """The shapes that make a body of this build, each with its share. Shares of nothing are left out."""
        sexes = {"female": 1.0 - build.sex, "male": build.sex}
        old = float(np.clip((build.age - YOUNG) / (OLD - YOUNG), 0.0, 1.0))
        ages = {"young": 1.0 - old, "old": old}
        muscles = _either_side(build.muscle, "minmuscle", "averagemuscle", "maxmuscle")
        weights = _either_side(min(build.weight, 1.0), "minweight", "averageweight", "maxweight")
        heights = _either_side(build.height, "minheight", "", "maxheight")

        out: dict[str, float] = {}
        # The shapes of sex and age: every set the folder holds, in equal parts.
        sets: dict[tuple[str, str], list[str]] = {}
        for path in sorted((self.folder / "targets" / _BROAD).iterdir()):
            found = _OF_A_SET.fullmatch(path.name)
            if found:
                sets.setdefault((found[1], found[2]), []).append(f"{_BROAD}/{path.name.removesuffix(_SUFFIX)}")
        for (sex, age), names in sets.items():
            for name in names:
                out[name] = sexes[sex] * ages[age] / len(names)
        # The shapes of build, and of height for each build.
        for sex, of_sex in sexes.items():
            for age, of_age in ages.items():
                for muscle, of_muscle in muscles.items():
                    for weight, of_weight in weights.items():
                        share = of_sex * of_age * of_muscle * of_weight
                        out[f"{_BROAD}/universal-{sex}-{age}-{muscle}-{weight}"] = share
                        for height, of_height in heights.items():
                            if height:
                                out[f"{_BROAD}/height/{sex}-{age}-{muscle}-{weight}-{height}"] = share * of_height
        # Past MakeHuman's heaviest: fat, part by part.
        for name, measure in FAT:
            out[name] = measure * max(build.weight - 1.0, 0.0)
        return {name: share for name, share in out.items() if share > 0.0}

    def shape(self, build: Build) -> np.ndarray:
        """The figure of a build: every vertex of the base mesh, moved. (V, 3) in metres."""
        vertices = self.vertices.copy()
        for name, share in self.shares(build).items():
            moved = self.shape_named(name)
            vertices[moved.vertices] += share * moved.offsets
        return vertices

    def height(self, vertices: np.ndarray) -> float:
        """How tall a figure stands, from the soles to the top of the head, in metres."""
        body = vertices[self.vertices_of("body")]
        return float(body[:, 1].max() - body[:, 1].min())

    def volume(self, vertices: np.ndarray) -> float:
        """How much room the body takes up, in cubic metres."""
        corners = vertices[self.quads[self.quads_of("body")]]
        # Each quad as two triangles, each with the origin a tetrahedron: their signed sizes add up
        # to the room inside a closed surface. The body's few small openings change it very little.
        first = np.einsum("ij,ij->i", corners[:, 0], np.cross(corners[:, 1], corners[:, 2]))
        second = np.einsum("ij,ij->i", corners[:, 0], np.cross(corners[:, 2], corners[:, 3]))
        return float(abs(first.sum() + second.sum()) / 6.0)

    def bmi(self, vertices: np.ndarray) -> float:
        """The body mass index of a figure: its weight in kilograms over the square of its height in metres."""
        return self.volume(vertices) * DENSITY / self.height(vertices) ** 2

    def build_for(self, sex: float, age: float, bmi: float, muscle: float = 0.5, height: float = 0.5) -> Build:
        """The build whose body has a given body mass index: the weight is the one thing looked for."""
        low, high = 0.0, 1.0 + MOST_FAT

        def of(weight: float) -> float:
            return self.bmi(self.shape(Build(sex, age, muscle, weight, height)))

        lightest, heaviest = of(low), of(high)
        if not lightest <= bmi <= heaviest:
            raise ValueError(f"a body of this sex and age has a body mass index from {lightest:.1f} to {heaviest:.1f}, not {bmi}")
        # The index rises with the weight: halve the stretch it lies in until it is found.
        for _ in range(24):
            middle = (low + high) / 2
            if of(middle) < bmi:
                low = middle
            else:
                high = middle
        return Build(sex, age, muscle, round((low + high) / 2, 4), height)


def _either_side(value: float, less: str, usual: str, more: str) -> dict[str, float]:
    """The shares of two neighbours for a value from 0 to 1: the usual one at the middle, the others at the ends."""
    if value <= 0.5:
        return {less: 1.0 - 2.0 * value, usual: 2.0 * value}
    return {usual: 2.0 - 2.0 * value, more: 2.0 * value - 1.0}


def _read_shape(path: Path, count: int) -> Shape:
    with gzip.open(path, "rt", encoding="utf-8") as file:
        rows = [line.split() for line in file if line.strip() and not line.startswith("#")]
    if not rows:
        return Shape(np.zeros(0, dtype=np.int64), np.zeros((0, 3)))
    if any(len(row) != 4 for row in rows):
        raise NotAFigure(f"{path.name}: a shape is a vertex and three numbers on each line")
    table = np.array(rows, dtype=np.float64)
    vertices = table[:, 0].astype(np.int64)
    if vertices.min() < 0 or vertices.max() >= count or len(np.unique(vertices)) != len(vertices):
        raise NotAFigure(f"{path.name}: a shape names each vertex once, and only vertices the figure has")
    return Shape(vertices, table[:, 1:] * DECIMETRE)


def load(folder: Path) -> Figure:
    """Read the base mesh from MakeHuman's folder of data."""
    path = folder / "3dobjs" / "base.obj"
    if not path.is_file():
        raise NotAFigure(f"{folder} holds no base mesh")
    vertices: list[list[str]] = []
    uvs: list[list[str]] = []
    quads: list[list[int]] = []
    quad_uvs: list[list[int]] = []
    quad_groups: list[int] = []
    groups: dict[str, int] = {}
    group = -1
    with path.open(encoding="utf-8") as file:
        for line in file:
            kind, _, rest = line.partition(" ")
            if kind == "v":
                vertices.append(rest.split()[:3])
            elif kind == "vt":
                uvs.append(rest.split()[:2])
            elif kind == "g":
                group = groups.setdefault(rest.strip(), len(groups))
            elif kind == "f":
                corners = [corner.split("/") for corner in rest.split()]
                if len(corners) != 4 or group < 0 or any(len(corner) < 2 or not corner[1] for corner in corners):
                    raise NotAFigure("the base mesh is quads, each in a group and with its place on the texture")
                quads.append([int(corner[0]) - 1 for corner in corners])
                quad_uvs.append([int(corner[1]) - 1 for corner in corners])
                quad_groups.append(group)
    figure = Figure(
        folder=folder,
        vertices=np.array(vertices, dtype=np.float64) * DECIMETRE,
        uvs=np.array(uvs, dtype=np.float64),
        quads=np.array(quads, dtype=np.int64),
        quad_uvs=np.array(quad_uvs, dtype=np.int64),
        quad_groups=np.array(quad_groups, dtype=np.int64),
        groups=tuple(groups),
    )
    if "body" not in figure.groups or figure.quads.max() >= len(figure.vertices) or figure.quad_uvs.max() >= len(figure.uvs):
        raise NotAFigure("the base mesh has no body, or names a vertex it does not have")
    return figure
