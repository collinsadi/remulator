"""A laboratory rat's body: the rat of DeepMind's dm_control, made into a sleeper the stage draws.

The rat comes as two files. One is a skeleton of 65 bodies, written as MuJoCo's MJCF: which body
hangs from which, and the joints between them, each a hinge with the point it turns about, its
axis and how far it turns. The other is a skin, in MuJoCo's own binary form: points, the faces
between them, how much each body holds each point, and where each body stood when the skin was
bound to it.

The skin was bound to a skeleton of its own, larger than the MJCF's and set out a little
differently. Its bodies' places are the joints here, each moved to the point its first hinge turns
about. From the MJCF come only which body hangs from which, and the hinges. Points that stand in
one place are made one, a face written twice is kept once, and each point is held by the four
bodies that hold it most.

MuJoCo's axes put x forward, y to the rat's left and z up. A glTF file's put y up: the rat faces
+z, with its left at +x. Both are right-handed, and the one is the other's axes taken in turn.
"""

import json
import xml.etree.ElementTree as ET
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .gnm import rotation
from .poses import as_vector
from .rig import TIES, at_most, posed, turned

# Points of the skin closer than this are taken to stand in one place: a millionth of a metre.
SAME_PLACE = 1e-6


class NotARat(ValueError):
    """A file is not the rat this reads, or a pose asks a hinge for more than it turns."""


@dataclass(frozen=True)
class Hinge:
    """A joint that turns about one axis, in MuJoCo's axes and the body's own space."""

    name: str
    axis: tuple[float, float, float]  # a unit vector
    about: tuple[float, float, float]  # the point it turns about
    least: float  # how far it turns, in radians, one way and the other
    most: float


@dataclass(frozen=True)
class Body:
    """One body of the skeleton, as the MJCF file sets it out."""

    name: str
    parent: str | None
    at: tuple[float, float, float]  # where it stands in its parent's space, at rest
    hinges: tuple[Hinge, ...]


@dataclass(frozen=True)
class Skin:
    """A skin as MuJoCo keeps it, in MuJoCo's axes."""

    points: np.ndarray  # (V, 3)
    faces: np.ndarray  # (F, 3)
    bones: tuple[str, ...]
    bound: np.ndarray  # (B, 3): where each bone stood when the skin was bound to it
    turned: np.ndarray  # (B, 4): how each was turned then, as a quaternion w, x, y, z
    holds: np.ndarray  # (V, B): how much each bone holds each point


@dataclass(frozen=True)
class Rat:
    """The rat at rest, in glTF's axes, its joints each at the point it turns about."""

    points: np.ndarray  # (V, 3)
    faces: np.ndarray  # (F, 3)
    normals: np.ndarray  # (V, 3)
    joints: tuple[str, ...]  # each after the joint it hangs from
    parents: tuple[int, ...]  # -1 for the first
    at: np.ndarray  # (J, 3)
    hinges: tuple[tuple[Hinge, ...], ...]  # each joint's, as the MJCF gives them
    bound: np.ndarray  # (J, 3, 3): how each joint was turned when the skin was bound, from its hinges at rest
    holds: np.ndarray  # (V, J): at most four to a point, adding up to one

    def joint(self, name: str) -> int:
        try:
            return self.joints.index(name)
        except ValueError:
            raise NotARat(f"the rat has no joint '{name}'") from None


def gl(vector) -> np.ndarray:
    """A point or a direction in MuJoCo's axes, in glTF's."""
    x, y, z = np.moveaxis(np.asarray(vector, dtype=np.float64), -1, 0)
    return np.stack([y, z, x], axis=-1)


def _numbers(text: str | None, count: int, what: str) -> tuple[float, ...]:
    try:
        values = tuple(float(part) for part in (text or "").split())
    except ValueError:
        raise NotARat(f"{what} is not {count} numbers: '{text}'") from None
    if len(values) != count:
        raise NotARat(f"{what} is not {count} numbers: '{text}'")
    return values


def read_bodies(text: str) -> tuple[Body, ...]:
    """The bodies of an MJCF file, each after the body it hangs from, with their hinges as the file's classes complete them."""
    try:
        root = ET.fromstring(text)
    except ET.ParseError as error:
        raise NotARat(f"the skeleton is not XML: {error}") from error
    world = root.find("worldbody")
    if root.tag != "mujoco" or world is None:
        raise NotARat("the skeleton is not an MJCF file with a world body")
    if any(compiler.get("angle", "degree") != "radian" for compiler in root.findall("compiler") if "angle" in compiler.attrib):
        raise NotARat("the skeleton's angles are not in radians")
    # Each class of defaults, as what a joint of that class is given: its own and those of the classes it sits in.
    classes: dict[str, dict[str, str]] = {}

    def defaults(node: ET.Element, above: Mapping[str, str]) -> None:
        own = node.find("joint")
        joint = {**above, **(own.attrib if own is not None else {})}
        classes[node.get("class", "main")] = joint
        for inner in node.findall("default"):
            defaults(inner, joint)

    for top in root.findall("default"):
        defaults(top, {})
    bodies: list[Body] = []

    def walk(node: ET.Element, parent: str | None, kind: str) -> None:
        name = node.get("name")
        if not name:
            raise NotARat("a body of the skeleton has no name")
        hinges = []
        for joint in node.findall("joint"):
            told = {**classes.get(joint.get("class", kind), {}), **joint.attrib}
            label = f"the joint '{told.get('name', '?')}' of '{name}'"
            if told.get("type", "hinge") != "hinge" or "name" not in told:
                raise NotARat(f"{label} is not a named hinge")
            if told.get("limited") != "true" or "range" not in told:
                raise NotARat(f"{label} has no range")
            axis = np.array(_numbers(told.get("axis", "0 0 1"), 3, f"the axis of {label}"))
            least, most = _numbers(told["range"], 2, f"the range of {label}")
            hinges.append(
                Hinge(
                    name=told["name"],
                    axis=tuple(float(value) for value in axis / np.linalg.norm(axis)),
                    about=_numbers(told.get("pos", "0 0 0"), 3, f"the place of {label}"),
                    least=least,
                    most=most,
                )
            )
        bodies.append(Body(name, parent, _numbers(node.get("pos", "0 0 0"), 3, f"the place of '{name}'"), tuple(hinges)))
        for inner in node.findall("body"):
            walk(inner, name, inner.get("childclass", kind))

    for top in world.findall("body"):
        walk(top, None, top.get("childclass", "main"))
    if not bodies or sum(body.parent is None for body in bodies) != 1:
        raise NotARat("the skeleton is not one tree of bodies")
    return tuple(bodies)


def read_skin(data: bytes) -> Skin:
    """A skin in MuJoCo's binary form: counts, points, the places of a picture's corners, faces, then each bone."""
    at = 0

    def take(count: int, kind: str) -> np.ndarray:
        nonlocal at
        if count < 0 or at + 4 * count > len(data):
            raise NotARat("the skin ends before what it says it holds")
        values = np.frombuffer(data, kind, count, at)
        at += 4 * count
        return values

    points, corners, faces, bones = (int(value) for value in take(4, "<i4"))
    place = take(3 * points, "<f4").reshape(-1, 3).astype(np.float64)
    take(2 * corners, "<f4")
    face = take(3 * faces, "<i4").reshape(-1, 3).astype(np.int64)
    if face.size and (face.min() < 0 or face.max() >= points):
        raise NotARat("a face of the skin names a point it does not have")
    names: list[str] = []
    bound = np.empty((bones, 3))
    turned = np.empty((bones, 4))
    holds = np.zeros((points, bones))
    for bone in range(bones):
        if at + 40 > len(data):
            raise NotARat("the skin ends before what it says it holds")
        names.append(data[at : at + 40].split(b"\0", 1)[0].decode("ascii"))
        at += 40
        bound[bone] = take(3, "<f4")
        turned[bone] = take(4, "<f4")
        count = int(take(1, "<i4")[0])
        which = take(count, "<i4")
        if count and (which.min() < 0 or which.max() >= points):
            raise NotARat(f"the bone '{names[-1]}' holds a point the skin does not have")
        np.add.at(holds[:, bone], which, take(count, "<f4"))
    if at != len(data):
        raise NotARat("the skin goes on past its last bone")
    total = holds.sum(axis=1)
    if points and (np.abs(total - 1.0).max() > 1e-4):
        raise NotARat("the skin's points are not each held wholly")
    return Skin(place, face, tuple(names), bound, turned, holds)


def joined(skin: Skin, within: float = SAME_PLACE) -> Skin:
    """The skin with the points that stand in one place made one, and a face written twice kept once."""
    keys = np.round(skin.points / within).astype(np.int64)
    _, first, which = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    # Kept in the order the skin first has them.
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    which = rank[which.reshape(-1)]
    first = first[order]
    if np.abs(skin.holds - skin.holds[first][which]).max(initial=0.0) > 1e-6:
        raise NotARat("points of the skin that stand in one place are not held alike")
    faces = which[skin.faces]
    whole = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
    faces = faces[whole]
    _, once = np.unique(np.sort(faces, axis=1), axis=0, return_index=True)
    return Skin(skin.points[first], faces[np.sort(once)], skin.bones, skin.bound, skin.turned, skin.holds[first])


def normals_of(points: np.ndarray, faces: np.ndarray) -> np.ndarray:
    """Each point's way out: the faces about it, each counted by its size."""
    corner = points[faces]
    across = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    normals = np.zeros_like(points)
    for side in range(3):
        np.add.at(normals, faces[:, side], across)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    return normals / np.where(length > 0.0, length, 1.0)


def _matrix(quaternion: np.ndarray) -> np.ndarray:
    """A turn given as a quaternion w, x, y, z in MuJoCo's axes, as a matrix in glTF's."""
    w, x, y, z = quaternion / np.linalg.norm(quaternion)
    turn = np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
            [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
            [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
        ]
    )
    axes = gl(np.eye(3)).T  # its columns: each of MuJoCo's axes, in glTF's
    return axes @ turn @ axes.T


def _world(bodies: tuple[Body, ...]) -> dict[str, np.ndarray]:
    """Where each body of the MJCF stands at rest, in MuJoCo's axes."""
    at: dict[str, np.ndarray] = {}
    for body in bodies:
        at[body.name] = np.asarray(body.at) + (at[body.parent] if body.parent else 0.0)
    return at


def assembled(bodies: tuple[Body, ...], skin: Skin) -> Rat:
    """The rat at rest, from its skeleton and its skin."""
    if sorted(skin.bones) != sorted(body.name for body in bodies):
        raise NotARat("the skin's bones are not the skeleton's bodies")
    skin = joined(skin)
    names = tuple(body.name for body in bodies)
    parents = tuple(-1 if body.parent is None else names.index(body.parent) for body in bodies)
    bone = [skin.bones.index(name) for name in names]
    bound = skin.bound[bone]
    # The skin's skeleton is larger than the MJCF's: the points the hinges turn about are taken as larger by as much.
    rest = np.array([_world(bodies)[name] for name in names])
    larger = float((bound * rest).sum() / (rest * rest).sum())
    pivots = np.array([body.hinges[0].about if body.hinges else (0.0, 0.0, 0.0) for body in bodies])
    # A bone the skin was bound to turned (the jaw, a little open) is given that turn back in every pose.
    # Its hinges then say how it turns from the MJCF's rest, as for every other joint.
    turned = np.array([_matrix(skin.turned[place]) for place in bone])
    for place, turn in enumerate(turned):
        if not np.allclose(turn, np.eye(3), atol=1e-6) and place in parents:
            raise NotARat(f"the skin was bound to '{names[place]}' turned, and bodies hang from it")
    points = gl(skin.points)
    return Rat(
        points=points,
        faces=skin.faces,
        normals=normals_of(points, skin.faces),
        joints=names,
        parents=parents,
        at=gl(bound + larger * pivots),
        hinges=tuple(body.hinges for body in bodies),
        bound=turned,
        holds=at_most(skin.holds[:, bone], TIES),
    )


def turns_of(rat: Rat, angles: Mapping[str, float], root: tuple[float, float, float] = (0.0, 0.0, 0.0)) -> np.ndarray:
    """Each joint's turn, as an axis times an angle in glTF's axes, for hinges turned so far (radians).

    A hinge not named stays at rest. Each named is held to its range: a pose asks no joint for
    more than the skeleton gives it. `root` turns the whole rat, about the first joint.
    """
    known = {hinge.name for hinges in rat.hinges for hinge in hinges}
    unknown = sorted(set(angles) - known)
    if unknown:
        raise NotARat(f"the rat has no hinge {', '.join(unknown)}")
    turns = np.zeros((len(rat.joints), 3))
    for place, hinges in enumerate(rat.hinges):
        total = np.eye(3)
        for hinge in hinges:
            angle = float(angles.get(hinge.name, 0.0))
            if not hinge.least - 1e-9 <= angle <= hinge.most + 1e-9:
                raise NotARat(f"the hinge {hinge.name} turns from {hinge.least:.3f} to {hinge.most:.3f}, not {angle:.3f}")
            total = total @ rotation(gl(hinge.axis) * angle)
        turns[place] = as_vector(total @ rat.bound[place].T)
    first = rat.parents.index(-1)
    turns[first] = as_vector(rotation(np.asarray(root, dtype=np.float64)) @ rotation(turns[first]))
    return turns


def pose_points(rat: Rat, turns: np.ndarray) -> np.ndarray:
    """The skin's points, moved by a pose. (V, 3)."""
    return posed(rat.points, rat.holds, rat.at, rat.parents, turns)


def read(skeleton: bytes | str, skin: bytes) -> Rat:
    """The rat, from the text of its MJCF file and the bytes of its skin."""
    text = skeleton.decode("utf-8") if isinstance(skeleton, bytes) else skeleton
    return assembled(read_bodies(text), read_skin(skin))


# The ways the rat lies, as the hinges are turned (degrees) and the whole rat is turned (an axis
# times an angle, degrees, glTF's axes). A hinge not named stays at the MJCF's rest. Each is
# written to the file of poses with what it is.
# The root of the tail lifted against a rounded back, so that it leaves the rat level, and the tail around to the left.
_TAIL_AROUND = {
    **{f"vertebra_C{n}_extend": 12 for n in (1, 2, 3, 4)},
    **{f"vertebra_C{n}_bend": 15 for n in (1, 2, 3, 4, 5, 6, 9, 13, 17, 21)},
    "vertebra_C25_bend": 10,
    "vertebra_C29_bend": 10,
}
_LOAF = {
    # Low on its belly: the back level, curled to the left from the haunches to the head, and twisted a little
    # along its length, as a lying rat's is.
    "vertebra_1_extend": 10,
    "vertebra_4_extend": 10,
    "vertebra_2_bend": -30,
    "vertebra_5_bend": -30,
    "vertebra_3_twist": 25,
    "vertebra_6_twist": 25,
    # The head down and round to the left, against its flank.
    "vertebra_cervical_5_extend": 6,
    "vertebra_cervical_2_extend": 4,
    "vertebra_atlant_extend": 6,
    "vertebra_cervical_4_bend": 35,
    "vertebra_cervical_1_bend": 35,
    "vertebra_cervical_3_twist": 25,
    "vertebra_axis_twist": 25,
    "atlas": 15,
    "mandible": -17,
    # The hind legs folded under the haunches: the thighs forward along the belly, the feet under them.
    "hip_L_extend": -60,
    "hip_R_extend": -60,
    "hip_L_supinate": -40,
    "hip_R_supinate": -40,
    "knee_L": 85,
    "knee_R": 85,
    "ankle_L": 70,
    "ankle_R": 70,
    # The forelegs folded under the chest, the paws turned in under it.
    "shoulder_L": 40,
    "shoulder_R": 40,
    "elbow_L": -75,
    "elbow_R": -75,
    "wrist_L": 60,
    "wrist_R": 60,
    "finger_L": 45,
    "finger_R": 45,
    **_TAIL_AROUND,
}
POSES: dict[str, dict] = {
    "awake": {
        "about": "Awake: crouched on all four feet, the back a little hunched, the head up, the tail along the floor and curving to the left.",
        "hinges": {
            "vertebra_1_extend": -10,
            "vertebra_4_extend": -10,
            "vertebra_cervical_5_extend": -12,
            "atlas": 15,
            "mandible": -17,
            "hip_L_extend": -35,
            "hip_R_extend": -35,
            "knee_L": -40,
            "knee_R": -40,
            "ankle_L": 35,
            "ankle_R": 35,
            "shoulder_L": 15,
            "shoulder_R": 15,
            "elbow_L": -25,
            "elbow_R": -25,
            "wrist_L": -5,
            "wrist_R": -5,
            "vertebra_C9_bend": 10,
            **{f"vertebra_C{n}_bend": 12 for n in (13, 17, 21, 25, 29)},
        },
        "whole": (0.0, 0.0, 0.0),
        "lays": "extend",
    },
    "curled": {
        "about": "In NREM sleep: curled low on its belly, the legs folded under it and the forepaws tucked in, the head down and round to the left against its flank, the tail around to the head.",
        "hinges": _LOAF,
        "whole": (0.0, 0.0, 0.0),
        "lays": "around",
    },
    "slack": {
        "about": "In REM sleep: as curled, but slack: sunk a little to its left side, the back flatter, the head dropped to the floor.",
        "hinges": {
            **_LOAF,
            "vertebra_1_extend": 15,
            "vertebra_4_extend": 15,
            "vertebra_cervical_5_extend": 14,
            "vertebra_cervical_2_extend": 12,
            "vertebra_atlant_extend": 14,
            "atlas": 25,
            "mandible": -12,
        },
        "whole": (0.0, 0.0, -12.0),
        "lays": "around",
    },
}


def pose_turns(rat: Rat, name: str) -> np.ndarray:
    """A pose's turns, for every joint, with its tail laid along the floor: by its hinges, or around the rat."""
    pose = POSES[name]
    angles = {hinge: float(np.radians(degrees)) for hinge, degrees in pose["hinges"].items()}
    whole = tuple(np.radians(pose["whole"]))
    if pose["lays"] == "around":
        return tail_around(rat, turns_of(rat, angles, whole))
    return turns_of(rat, laid(rat, angles, whole, pose["lays"]), whole)


def _rotation_between(one: np.ndarray, other: np.ndarray) -> np.ndarray:
    """The least turn that takes the way `one` points to the way `other` does, as a matrix."""
    one, other = one / np.linalg.norm(one), other / np.linalg.norm(other)
    axis = np.cross(one, other)
    sine, cosine = float(np.linalg.norm(axis)), float(np.dot(one, other))
    if sine < 1e-9:
        if cosine > 0:
            return np.eye(3)
        # Half a turn, about any way across.
        across = np.cross(one, [1.0, 0.0, 0.0] if abs(one[0]) < 0.9 else [0.0, 1.0, 0.0])
        return rotation(across / np.linalg.norm(across) * np.pi)
    return rotation(axis / sine * np.arctan2(sine, cosine))


def tail_around(rat: Rat, turns: np.ndarray, clear: float = 0.002, down: float = 0.035) -> np.ndarray:
    """Turns with the tail laid on the floor around the rat, on its left, from the rump toward the head.

    A lying rat's tail bends further than the hinges of the skeleton allow, which are a walking
    rat's. So it is laid along a path: from its root down to the floor over the first few
    centimetres, and on round the rat's outline, clear of it, as far as it reaches. Each joint of
    the tail is turned the least way that points it along the path.
    """
    turns = np.array(turns, dtype=np.float64)
    tail = [place for place, name in enumerate(rat.joints) if name.startswith("vertebra_C")]
    owner = rat.holds.argmax(axis=1)
    points = pose_points(rat, turns)
    body = points[~np.isin(owner, tail)]
    floor = float(body[:, 1].min())
    # How thick the tail is at each joint: how far its points stand from the line to the next joint, at rest.
    thick = []
    for k, place in enumerate(tail):
        own = rat.points[owner == place]
        to = rat.at[tail[k + 1]] if k + 1 < len(tail) else rat.at[place] + (rat.at[place] - rat.at[tail[k - 1]])
        along = (to - rat.at[place]) / np.linalg.norm(to - rat.at[place])
        off = own - rat.at[place]
        across = off - np.outer(off @ along, along)
        thick.append(float(np.median(np.linalg.norm(across, axis=1))) if len(own) else (thick[-1] if thick else 0.003))
    # The rat's outline seen from above, about its middle: how far out it reaches in each direction, low down.
    middle = body[:, [0, 2]].mean(axis=0)
    low = body[body[:, 1] < floor + 0.04][:, [0, 2]] - middle
    bins = 72
    reach = np.zeros(bins)
    angle_of = np.arctan2(low[:, 0], low[:, 1])
    which = ((angle_of + np.pi) / (2 * np.pi) * bins).astype(int) % bins
    np.maximum.at(reach, which, np.linalg.norm(low, axis=1))
    # Smoothed round the circle, so that the path does not follow every toe.
    reach = np.maximum(reach, np.convolve(np.concatenate([reach[-3:], reach, reach[:3]]), np.ones(7) / 7, mode="valid"))
    reach = np.array([reach[[(b + d) % bins for d in range(-3, 4)]].max() for b in range(bins)])
    ends = np.concatenate([[reach[-1]], reach, [reach[0]]])

    def radius(theta: float) -> float:
        theta = (theta + np.pi) % (2 * np.pi) - np.pi
        return float(np.interp((theta + np.pi) / (2 * np.pi) * bins - 0.5, np.arange(-1, bins + 1), ends))

    turn, move = turned(rat.at, rat.parents, turns)
    root = turn[tail[0]] @ rat.at[tail[0]] + move[tail[0]]
    start = np.arctan2(root[0] - middle[0], root[2] - middle[1])

    def along(s: float, k: int) -> np.ndarray:
        """The point of the path so far along it, at the height of the tail's middle at joint k."""
        out = radius(start) + clear + thick[0]
        first = max(0.0, out - float(np.linalg.norm(root[[0, 2]] - middle)))
        if s < first:
            share = s / first
            flat = middle + (root[[0, 2]] - middle) * (1 + share * first / max(1e-6, float(np.linalg.norm(root[[0, 2]] - middle))))
            theta = start
        else:
            # Round toward the left: from behind the rat (an angle of half a turn) down toward its head (none).
            theta, left = start, s - first
            while left > 0:
                step = min(left, 0.002)
                r = radius(theta) + clear + thick[min(k, len(thick) - 1)]
                theta -= step / max(r, 1e-3)
                left -= step
            r = radius(theta) + clear + thick[min(k, len(thick) - 1)]
            flat = middle + r * np.array([np.sin(theta), np.cos(theta)])
        height = floor + thick[min(k, len(thick) - 1)]
        drop = min(1.0, s / down)
        y = height + (root[1] - height) * (1 - drop) ** 2
        return np.array([flat[0], y, flat[1]])

    # The joints along the path, each as far along it as the tail is long to there.
    lengths = [float(np.linalg.norm(rat.at[tail[k + 1]] - rat.at[tail[k]])) for k in range(len(tail) - 1)]
    lengths.append(lengths[-1])
    s = 0.0
    for k, place in enumerate(tail):
        parent = rat.parents[place]
        world_parent = turn[parent]
        bone = (rat.at[tail[k + 1]] - rat.at[place]) if k + 1 < len(tail) else (rat.at[place] - rat.at[tail[k - 1]])
        # From where the joint is to where the path is a bone's length on: so the tail keeps to the path.
        here = turn[place] @ rat.at[place] + move[place]
        q = _rotation_between(world_parent @ bone, along(s + lengths[k], min(k + 1, len(tail) - 1)) - here)
        turns[place] = as_vector(world_parent.T @ q @ world_parent)
        turn, move = turned(rat.at, rat.parents, turns)
        s += lengths[k]
    return turns


def laid(rat: Rat, angles: Mapping[str, float], whole: tuple[float, float, float], kind: str, sweeps: int = 3) -> dict[str, float]:
    """The angles of a pose, with the tail's hinges of one kind ("extend" or "bend") set to lay it along the floor.

    The floor is where the rest of the rat touches it. Each hinge of that kind, from the root of the
    tail out, takes the angle within its range at which the tail beyond it goes least through the
    floor and, after that, lies lowest; the hinges are gone over so many times. A hinge the pose
    names keeps its angle: a pose can lift the root of the tail, and leave the rest to lie.
    """
    named = set(angles)
    angles = dict(angles)
    tail = [place for place, name in enumerate(rat.joints) if name.startswith("vertebra_C")]
    held = rat.holds[:, tail].sum(axis=1) > 0.5
    floor = float(pose_points(rat, turns_of(rat, angles, whole))[~held, 1].min())
    owner = rat.holds.argmax(axis=1)
    hinges = [(place, hinge) for place in tail for hinge in rat.hinges[place] if hinge.name.endswith(kind) and hinge.name not in named]
    for _ in range(sweeps):
        for place, hinge in hinges:
            beyond = np.where(np.isin(owner, [joint for joint in tail if joint >= place]))[0]
            points, holds = rat.points[beyond], rat.holds[beyond]
            best, score = angles.get(hinge.name, 0.0), np.inf
            for angle in np.linspace(hinge.least, hinge.most, 31):
                trial = {**angles, hinge.name: float(angle)}
                height = posed(points, holds, rat.at, rat.parents, turns_of(rat, trial, whole))[:, 1] - floor
                miss = 1000.0 * float((np.clip(-height, 0.0, None) ** 2).sum()) + float(np.clip(height, 0.0, None).sum()) * 1e-3
                if miss < score - 1e-12:
                    best, score = float(angle), miss
            angles[hinge.name] = best
    return angles


def set_down(rat: Rat, turns: np.ndarray) -> np.ndarray:
    """What to add to where the first joint stands for the lowest point of the posed skin to lie on Y = 0."""
    return np.array([0.0, -float(pose_points(rat, turns)[:, 1].min()), 0.0])


# How long the coat is over each body, metres: an adult rat's back is about 8 mm deep in fur, its
# legs less; its paws and tail are bare, and pink. And the way it lies: back along the body, down the legs.
_COAT = (
    (("torso", "pelvis", "vertebra_1", "vertebra_2", "vertebra_3", "vertebra_4", "vertebra_5", "vertebra_6", "scapula"), 0.008),
    (("vertebra_cervical", "vertebra_axis", "vertebra_atlant"), 0.007),
    (("upper_arm", "upper_leg"), 0.0065),
    (("lower_leg",), 0.005),
    (("skull",), 0.0045),
    (("lower_arm",), 0.003),
    (("jaw",), 0.0035),
    (("hand", "foot"), 0.0),
    (("finger", "toe"), 0.0),
    (("vertebra_C1",), 0.004),
    (("vertebra_C2",), 0.0015),
    (("vertebra_C",), 0.0002),
)
# The nose: bare for so far behind its tip, and the coat growing back over so far again, metres; and the ears,
# which are thin and all but bare.
_NOSE_BARE = 0.0025
_NOSE = 0.005
_EAR_ABOVE = 0.0995
_EAR_COAT = 0.0002
# About the eyes the coat is short, so that they stand out of it: this short, so far from an eye's middle,
# growing back over so far again. Metres.
_EYE_COAT = 0.0012
_EYE_SHORT = 0.005
_EYE_GROWS = 0.005


def _coat_of(name: str) -> float:
    for names, length in _COAT:
        if any(name == one or name.startswith(one + "_") or (one.endswith("_C") and name.startswith(one)) for one in names):
            return length
        if name.startswith("vertebra_C") and any(one == name for one in names):
            return length
    raise NotARat(f"no length of coat is set for '{name}'")


def fur_of(rat: Rat) -> np.ndarray:
    """How long the coat is at each point of the skin, metres."""
    length = rat.holds @ np.array([_coat_of(name) for name in rat.joints])
    skull = rat.holds[:, rat.joint("skull")]
    tip = rat.points[:, 2].max()
    # Bare at the nose, the coat growing back from it.
    length *= np.clip((tip - rat.points[:, 2] - _NOSE_BARE) / _NOSE, 0.0, 1.0) ** 0.5
    # The ears: what the skull holds above the crown, off the middle.
    ears = (skull > 0.5) & (rat.points[:, 1] > _EAR_ABOVE) & (np.abs(rat.points[:, 0]) > 0.004)
    length[ears] = np.minimum(length[ears], _EAR_COAT)
    # Short about the eyes.
    for at, _ in _sockets(rat):
        grown = np.clip((np.linalg.norm(rat.points - at, axis=1) - _EYE_SHORT) / _EYE_GROWS, 0.0, 1.0)
        length = np.minimum(length, _EYE_COAT + (length - _EYE_COAT).clip(0.0) * grown)
    return length


def lay_of(rat: Rat) -> np.ndarray:
    """The way the coat lies at each point: along the surface, back along the body and down the legs. (V, 3), unit."""
    children: dict[int, list[int]] = {}
    for child, parent in enumerate(rat.parents):
        children.setdefault(parent, []).append(child)
    back = np.array([0.0, -0.35, -1.0]) / np.linalg.norm([0.0, -0.35, -1.0])
    ways = np.empty((len(rat.joints), 3))
    for place, name in enumerate(rat.joints):
        limb = any(part in name for part in ("arm", "hand", "finger", "leg", "foot", "toe")) or name.startswith("vertebra_C")
        if not limb:
            ways[place] = back
            continue
        below = children.get(place, [])
        way = rat.at[below[0]] - rat.at[place] if below else rat.at[place] - rat.at[rat.parents[place]]
        ways[place] = way / np.linalg.norm(way)
    lay = rat.holds @ ways
    # Along the surface: what points out of it is taken away.
    lay -= (lay * rat.normals).sum(axis=1, keepdims=True) * rat.normals
    length = np.linalg.norm(lay, axis=1, keepdims=True)
    # Where it points straight out, any way along the surface does.
    across = np.cross(rat.normals, np.array([1.0, 0.0, 0.0]))
    lay = np.where(length > 1e-6, lay / np.where(length > 1e-6, length, 1.0), across / np.linalg.norm(across, axis=1, keepdims=True).clip(1e-9))
    return lay


def _sockets(rat: Rat) -> list[tuple[np.ndarray, np.ndarray]]:
    """Where each eye sits, left then right, at rest: the middle of the deepest hollow on that side of the head,
    and the way the hollow faces."""
    held = rat.holds[:, rat.joint("skull")] > 0.3
    p, n = rat.points, rat.normals
    # How far each point lies below the middle of the points about it: a socket is hollow.
    total = np.zeros_like(p)
    count = np.zeros(len(p))
    for one, other in ((0, 1), (1, 2), (2, 0)):
        for a, b in ((one, other), (other, one)):
            np.add.at(total, rat.faces[:, a], p[rat.faces[:, b]])
            np.add.at(count, rat.faces[:, a], 1)
    hollow = ((total / count[:, None] - p) * n).sum(axis=1)
    tip = p[:, 2].max()
    sockets = []
    for side in (1.0, -1.0):
        near = np.where(held & (side * p[:, 0] > 0.006) & (p[:, 1] > 0.08) & (p[:, 2] > tip - 0.057) & (p[:, 2] < tip - 0.022))[0]
        if len(near) < 12:
            raise NotARat("the skull holds too few points where an eye would be")
        socket = near[np.argsort(hollow[near])[-12:]]
        facing = n[socket].mean(axis=0)
        sockets.append((p[socket].mean(axis=0), facing / np.linalg.norm(facing)))
    return sockets


def head_of(rat: Rat) -> dict:
    """Where on the head the stage puts the eyes, the whiskers and the cap, in the skull joint's own space at rest."""
    skull = rat.joint("skull")
    origin = rat.at[skull]
    held = rat.holds[:, skull] > 0.3
    p, n = rat.points, rat.normals
    tip = p[:, 2].max()
    eyes = [{"at": _rounded(at - origin), "facing": _rounded(facing)} for at, facing in _sockets(rat)]
    pads = []
    for side in (1.0, -1.0):
        # The pad of whiskers: the side of the snout, a little behind the nose and below its middle.
        snout = np.where(held & (side * p[:, 0] > 0.0) & (np.abs(p[:, 2] - (tip - 0.009)) < 0.003) & (p[:, 1] < p[:, 1][held].max()))[0]
        widest = snout[np.argsort(side * p[snout, 0])[-6:]]
        facing = n[widest].mean(axis=0)
        facing /= np.linalg.norm(facing)
        pads.append({"at": _rounded(p[widest].mean(axis=0) - origin), "facing": _rounded(facing)})
    # The cap: on the crown, on the middle line, between the eyes and the ears.
    crown = np.where(held & (np.abs(p[:, 0]) < 0.003) & (np.abs(p[:, 2] - (tip - 0.05)) < 0.004) & (n[:, 1] > 0.5))[0]
    if not len(crown):
        raise NotARat("the skull holds no point on the crown")
    top = crown[p[crown, 1].argmax()]
    return {
        "joint": "skull",
        "eyes": eyes,
        "whiskers": pads,
        "cap": {"at": _rounded(p[top] - origin), "facing": _rounded(n[top])},
        "nose": _rounded(p[p[:, 2].argmax()] - origin),
    }


def _rounded(vector: np.ndarray) -> list[float]:
    return [round(float(value), 6) for value in vector]


def _views(parts: list[tuple[np.ndarray, int | None]]) -> tuple[bytes, list[dict]]:
    """Numbers laid end to end, each part on a boundary of four bytes: the buffer, and a view of it for each part."""
    data = bytearray()
    views = []
    for array, target in parts:
        while len(data) % 4:
            data.append(0)
        raw = np.ascontiguousarray(array).tobytes()
        view = {"buffer": 0, "byteOffset": len(data), "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        views.append(view)
        data.extend(raw)
    while len(data) % 4:
        data.append(0)
    return bytes(data), views


def describe(rat: Rat, name: str = "rat") -> tuple[dict, bytes]:
    """The rat as a glTF description and its one buffer: the skin, the joints at rest, and the head's places."""
    if len(rat.joints) > 255:
        raise NotARat("a point's joints are written as bytes, and the rat has more than 255")
    if len(rat.points) > 65535:
        raise NotARat("the corners of faces are written as 16 bits, and the rat has more points than that")
    order = np.argsort(-rat.holds, axis=1, kind="stable")[:, :TIES]
    joints = order.astype(np.uint8)
    weights = np.take_along_axis(rat.holds, order, axis=1)
    weights = (weights / weights.sum(axis=1, keepdims=True)).astype(np.float32)
    joints[weights == 0.0] = 0
    lay = np.concatenate([lay_of(rat), np.ones((len(rat.points), 1))], axis=1)
    points = rat.points.astype(np.float32)
    inverse = np.zeros((len(rat.joints), 4, 4), dtype=np.float32)
    inverse[:] = np.eye(4, dtype=np.float32)
    inverse[:, 3, :3] = -rat.at  # column-major: the move is the last column, written last
    parts = [
        (points, 34962),
        (rat.normals.astype(np.float32), 34962),
        (lay.astype(np.float32), 34962),
        (joints, 34962),
        (weights, 34962),
        (fur_of(rat).astype(np.float32), 34962),
        (rat.faces.astype(np.uint16).reshape(-1), 34963),
        (inverse, None),
    ]
    data, views = _views(parts)
    kinds = [
        (5126, "VEC3", len(points)),
        (5126, "VEC3", len(points)),
        (5126, "VEC4", len(points)),
        (5121, "VEC4", len(points)),
        (5126, "VEC4", len(points)),
        (5126, "SCALAR", len(points)),
        (5123, "SCALAR", rat.faces.size),
        (5126, "MAT4", len(rat.joints)),
    ]
    accessors = [{"bufferView": place, "componentType": kind, "count": count, "type": shape} for place, (kind, shape, count) in enumerate(kinds)]
    accessors[0]["min"] = [float(value) for value in points.min(axis=0)]
    accessors[0]["max"] = [float(value) for value in points.max(axis=0)]
    # The joints come first among the nodes, each after the one it hangs from; the skinned mesh last.
    nodes: list[dict] = []
    for place, joint in enumerate(rat.joints):
        parent = rat.parents[place]
        node: dict = {"name": joint, "translation": _rounded(rat.at[place] - (rat.at[parent] if parent >= 0 else 0.0))}
        children = [child for child, above in enumerate(rat.parents) if above == place]
        if children:
            node["children"] = children
        nodes.append(node)
    nodes.append({"name": name, "mesh": 0, "skin": 0, "extras": {"head": head_of(rat)}})
    first = rat.parents.index(-1)
    description = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [first, len(nodes) - 1]}],
        "nodes": nodes,
        "meshes": [
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TANGENT": 2, "JOINTS_0": 3, "WEIGHTS_0": 4, "_FUR": 5},
                        "indices": 6,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [{"name": "coat", "pbrMetallicRoughness": {"baseColorFactor": [0.92, 0.9, 0.88, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.8}}],
        "skins": [{"name": f"{name}-skeleton", "joints": list(range(len(rat.joints))), "inverseBindMatrices": 7, "skeleton": first}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"uri": "sleeper.bin", "byteLength": len(data)}],
    }
    return description, data


def poses_of(rat: Rat) -> dict:
    """The file of poses: for each, what it is, each joint's turn, and the move that sets the rat on the floor."""
    told = {}
    for name, pose in POSES.items():
        turns = pose_turns(rat, name)
        told[name] = {
            "about": pose["about"],
            "turns": {joint: _rounded(turn) for joint, turn in zip(rat.joints, turns, strict=True) if np.linalg.norm(turn) > 1e-9},
            "move": _rounded(set_down(rat, turns)),
        }
    return told


def build(skeleton: Path, skin: Path, folder: Path) -> list[Path]:
    """Build the rat from its two files and write it into `folder` as a sleeper: its description, its buffer and its poses."""
    rat = read(skeleton.read_text(encoding="utf-8"), skin.read_bytes())
    description, data = describe(rat)
    folder.mkdir(parents=True, exist_ok=True)
    written = [folder / "sleeper.gltf", folder / "sleeper.bin", folder / "poses.json"]
    written[0].write_text(json.dumps(description, separators=(",", ":")), encoding="utf-8")
    written[1].write_bytes(data)
    written[2].write_text(json.dumps(poses_of(rat), indent=1) + "\n", encoding="utf-8")
    return written
