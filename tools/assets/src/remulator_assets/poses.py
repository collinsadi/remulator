"""The poses a sleeper is seen in.

The engine says how a sleeper lies: on the back, on the left side, on the right, on the front, or
sitting upright. Each is a pose here: a turn for some of the sleeper's joints, and the move that
then sets the sleeper down.

A pose is written in the body's own axes as it stands at rest: X to the sleeper's left, Y toward
the head, Z the way the chest faces. A joint that is named is told one or more of these:

  aim     the way the limb below the joint is to point, in those axes, however the joints above
          it have turned. The joint takes the shortest turn that gets it there.
  facing  the way the palm of the hand below the joint is to face, as nearly as a twist about
          the limb's own length can bring it.
  twist   degrees about the limb's own length.
  curl    degrees a finger bends toward the palm.
  steps   turns about X, Y or Z in degrees, each made in the axes the one before it has left.

The first joint's steps lay the whole sleeper down, and an aim is still in the body's axes after
that: a pose says where the limbs lie on the body, and then which way up the body is.

A name that ends in `_*` is both sides at once, the right as the left's mirror image.

A pose also says what each hand rests on: the bed, the pillow, the top or the trousers. Bodies differ, and a
hand aimed by numbers alone would hang over a thin sleeper's belly and sink into a stout one's. So
the aim only brings a hand near. It is then laid level and lowered, or raised, until it lies on
what is under it: see `settled`.
"""

from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np

from .gnm import rotation

# The joint each limb runs to from the joint that turns it.
_RUNS_TO = {
    "spine05": "spine04",
    "spine04": "spine03",
    "spine03": "spine02",
    "spine02": "spine01",
    "spine01": "neck",
    "neck": "head",
    "clavicle": "upperarm01",
    "upperarm01": "lowerarm01",
    "upperarm02": "lowerarm01",
    "lowerarm01": "wrist",
    "lowerarm02": "wrist",
    "wrist": "finger3-1",
    "upperleg01": "lowerleg01",
    "upperleg02": "lowerleg01",
    "lowerleg01": "foot",
    "lowerleg02": "foot",
}
_AXES = {"x": 0, "y": 1, "z": 2}


@dataclass(frozen=True)
class Turn:
    """What a pose tells one joint."""

    aim: tuple[float, float, float] | None = None
    twist: float = 0.0
    curl: float = 0.0
    steps: tuple[tuple[str, float], ...] = ()
    facing: tuple[float, float, float] | None = None

    def mirrored(self) -> "Turn":
        """The same for the joint on the other side of the body."""
        aim = None if self.aim is None else (-self.aim[0], self.aim[1], self.aim[2])
        facing = None if self.facing is None else (-self.facing[0], self.facing[1], self.facing[2])
        return Turn(aim, -self.twist, self.curl, tuple((axis, angle if axis == "x" else -angle) for axis, angle in self.steps), facing)


# What a hand may rest on.
RESTS_ON = ("bed", "pillow", "top", "trousers")
# How far a hand sinks into a pillow it rests on, in metres.
SINKS = 0.01
# How far above what is under it a hand is left, in metres, and how far round about a point of
# the hand cloth counts as being under it.
ABOVE = 0.004
UNDER = 0.035


@dataclass(frozen=True)
class Pose:
    about: str
    rests_by: str  # the joint that is set over the middle of what the sleeper rests on
    hands: Mapping[str, str]  # for the left hand ("L") and the right ("R"): what it rests on
    turns: Mapping[str, Turn]

    def mirrored(self, about: str) -> "Pose":
        """The pose with left and right changed over."""
        other = {"_L": "_R", "_R": "_L"}
        # What is told to both sides at once is its own mirror image, and stays as it is.
        turns = {
            (name[:-2] + other[name[-2:]] if name[-2:] in other else name): (turn if name.endswith("_*") else turn.mirrored())
            for name, turn in self.turns.items()
        }
        return Pose(about, self.rests_by, {"L": self.hands["R"], "R": self.hands["L"]}, turns)


def aim(x: float, y: float, z: float, twist: float = 0.0) -> Turn:
    return Turn(aim=(x, y, z), twist=twist)


def facing(x: float, y: float, z: float) -> Turn:
    return Turn(facing=(x, y, z))


def steps(*made: tuple[str, float]) -> Turn:
    return Turn(steps=made)


def _fingers(first: float, second: float, third: float, thumb: float) -> dict[str, Turn]:
    """Every finger of both hands bent toward the palm, so many degrees at each of its three joints, and the thumb a little."""
    bent = {f"finger{finger}-{joint}_*": Turn(curl=degrees) for finger in (2, 3, 4, 5) for joint, degrees in ((1, first), (2, second), (3, third))}
    return {**bent, "finger1-2_*": Turn(curl=thumb), "finger1-3_*": Turn(curl=thumb)}


# A hand at rest is not flat, even where it lies on something: its fingers are a little bent.
_AT_EASE = _fingers(11, 15, 8, 7)


def _draped() -> dict[str, Turn]:
    """A hand that lies on a thigh: its fingers follow the thigh down, the little finger most and the first finger least."""
    more = {2: 0.8, 3: 1.0, 4: 1.15, 5: 1.3}
    bent = {
        f"finger{finger}-{joint}_*": Turn(curl=degrees * more[finger])
        for finger in (2, 3, 4, 5)
        for joint, degrees in ((1, 18.0), (2, 28.0), (3, 16.0))
    }
    return {**bent, "finger1-2_*": Turn(curl=14.0), "finger1-3_*": Turn(curl=12.0)}

# How far one who lies on the front has the head turned to the right, in degrees: no one lies with the face
# straight down. The engine's contact model has the same number, and by it the electrodes of the left of the
# head are the ones that are lain on.
PRONE_TURN = 62

_BACK = Pose(
    "Lying on the back: the legs a little apart, the left hand on the belly, the right arm by the side.",
    "head",
    {"L": "top", "R": "bed"},
    {
        "root": steps(("x", -90)),
        "upperleg01_*": aim(0.10, -1.0, 0.0, twist=18),
        "lowerleg01_*": aim(0.06, -1.0, -0.06),
        "foot_*": steps(("x", 28)),
        "upperarm01_L": aim(0.30, -1.0, -0.30),
        "lowerarm01_L": aim(-0.80, -0.20, 0.55),
        "lowerarm02_L": facing(0.0, -0.3, -1.0),
        "upperarm01_R": aim(-0.30, -1.0, -0.32),
        "lowerarm01_R": aim(-0.16, -1.0, -0.08),
        "lowerarm02_R": facing(0.3, 0.0, -1.0),
        "head": steps(("x", 9)),
        **_AT_EASE,
    },
)

_LEFT = Pose(
    "Lying on the left side: the knees drawn up, the upper leg in front of the lower, one hand on the pillow by the face, the other in front of the chest.",
    "head",
    {"L": "pillow", "R": "bed"},
    {
        # Laid on the side, and then tipped a little so that the hip comes down to the bed as the shoulder does.
        "root": steps(("x", -90), ("y", 90), ("z", 7)),
        "spine04": steps(("x", 8)),
        "spine02": steps(("x", 8)),
        "upperleg01_L": aim(-0.10, -0.85, 0.52),
        "lowerleg01_L": aim(-0.08, -0.93, -0.36),
        "upperleg01_R": aim(0.22, -0.62, 0.76),
        "lowerleg01_R": aim(0.06, -0.90, -0.42),
        "foot_*": steps(("x", 22)),
        "upperarm01_L": aim(0.0, -0.50, 0.86),
        "lowerarm01_L": aim(0.04, 0.94, 0.33),
        "lowerarm02_L": facing(-1.0, 0.0, 0.2),
        "upperarm01_R": aim(0.42, -0.62, 0.66),
        "lowerarm01_R": aim(0.74, -0.05, 0.67),
        "lowerarm02_R": facing(1.0, 0.0, 0.0),
        # The shoulder under the sleeper holds the neck well above the bed: the head comes down to the pillow.
        "neck": steps(("z", -12)),
        "head": steps(("x", 10), ("z", -16)),
        **_AT_EASE,
    },
)

_FRONT = Pose(
    "Lying on the front: the head turned to the right, the arms up on either side of it.",
    "head",
    {"L": "bed", "R": "bed"},
    {
        "root": steps(("x", -90), ("y", 180)),
        "upperleg01_*": aim(0.10, -1.0, 0.0, twist=-10),
        "lowerleg01_*": aim(0.07, -1.0, 0.09),
        "foot_*": steps(("x", 48)),
        "clavicle_*": steps(("z", 12)),
        "upperarm01_L": aim(0.86, 0.48, 0.28),
        "lowerarm01_L": aim(0.10, 1.0, 0.05),
        "upperarm01_R": aim(-0.80, 0.56, 0.28),
        "lowerarm01_R": aim(-0.05, 1.0, 0.05),
        "lowerarm02_*": facing(0.0, 0.0, 1.0),
        # The pillow holds the head up off the bed: the neck bends back to it.
        "spine01": steps(("x", -6)),
        "neck": steps(("x", -12)),
        "head": steps(("y", -PRONE_TURN), ("x", -8)),
        **_AT_EASE,
    },
)

_UPRIGHT = Pose(
    "Sitting upright on a seat: the feet on the floor, the hands on the thighs.",
    "root",
    {"L": "trousers", "R": "trousers"},
    {
        "spine04": steps(("x", 4)),
        "spine02": steps(("x", 5)),
        "upperleg01_*": aim(0.10, -0.06, 1.0),
        "lowerleg01_*": aim(0.03, -1.0, 0.06),
        "upperarm01_*": aim(0.16, -1.0, 0.02),
        "lowerarm01_*": aim(-0.16, -0.56, 0.82),
        "lowerarm02_*": facing(0.0, -1.0, 0.0),
        "wrist_*": aim(-0.10, -0.22, 0.97),
        **_draped(),
    },
)

# By the names the engine has for how a sleeper lies.
POSES: dict[str, Pose] = {
    "back": _BACK,
    "left": _LEFT,
    "right": _LEFT.mirrored("Lying on the right side: as on the left, the other way round."),
    "front": _FRONT,
    "upright": _UPRIGHT,
}


def _about(axis: np.ndarray, degrees: float) -> np.ndarray:
    return rotation(axis / np.linalg.norm(axis) * np.radians(degrees))


def _arc(start: np.ndarray, end: np.ndarray) -> np.ndarray:
    """The shortest turn that takes one direction to another. Both are of length one."""
    axis = np.cross(start, end)
    sine, cosine = float(np.linalg.norm(axis)), float(start @ end)
    if sine < 1e-12:
        if cosine > 0:
            return np.eye(3)
        # Straight back: half a turn about anything square to it.
        square = np.cross(start, [1.0, 0.0, 0.0] if abs(start[0]) < 0.9 else [0.0, 1.0, 0.0])
        return rotation(square / np.linalg.norm(square) * np.pi)
    return rotation(axis / sine * np.arctan2(sine, cosine))


def as_vector(turn: np.ndarray) -> np.ndarray:
    """A turn given as a matrix, as an axis times an angle in radians."""
    # By way of a quaternion, which is steady at no turn and at half a turn alike.
    w = np.sqrt(max(0.0, 1.0 + turn[0, 0] + turn[1, 1] + turn[2, 2])) / 2
    if w > 1e-6:
        axis = np.array([turn[2, 1] - turn[1, 2], turn[0, 2] - turn[2, 0], turn[1, 0] - turn[0, 1]]) / (4 * w)
    else:
        # Half a turn: the axis is the direction that stays as it was.
        values, vectors = np.linalg.eigh((turn + turn.T) / 2)
        axis = vectors[:, int(values.argmax())]
    sine = float(np.linalg.norm(axis))
    if sine < 1e-12:
        return np.zeros(3)
    return axis / sine * 2 * np.arctan2(sine, w)


def turns_of(pose: Pose, names: tuple[str, ...], parents: tuple[int, ...], joints: np.ndarray) -> np.ndarray:
    """What a pose turns each joint by, on a sleeper whose joints are these. (J, 3): an axis times an angle in radians."""
    told: dict[str, Turn] = {}
    for name, turn in pose.turns.items():
        if name.endswith("_*"):
            told[f"{name[:-2]}_L"], told[f"{name[:-2]}_R"] = turn, turn.mirrored()
        else:
            told[name] = turn
    unknown = sorted(set(told) - set(names))
    if unknown:
        raise KeyError(f"a pose names joints the sleeper does not have: {unknown}")

    def along(name: str) -> np.ndarray:
        """The way a joint's limb runs at rest, of length one."""
        part, side = (name[:-2], name[-2:]) if name[-2:] in ("_L", "_R") else (name, "")
        if part.startswith("finger"):
            # A finger's joint runs to the next one, and its last joint the way the one before it does.
            finger, joint = part.split("-")
            first, last = (f"{finger}-{joint}", f"{finger}-{int(joint) + 1}") if joint != "3" else (f"{finger}-2", f"{finger}-3")
            run = joints[names.index(f"{last}{side}")] - joints[names.index(f"{first}{side}")]
        elif part in _RUNS_TO:
            run = joints[names.index(f"{_RUNS_TO[part]}{side if f'{_RUNS_TO[part]}{side}' in names else ''}")] - joints[names.index(name)]
        else:
            raise KeyError(f"the joint {name} has no limb to aim, twist or curl")
        return run / np.linalg.norm(run)

    def palm(side: str) -> np.ndarray:
        """The way the palm of a hand faces at rest, of length one."""
        wrist, first, last = (joints[names.index(f"{part}{side}")] for part in ("wrist", "finger2-1", "finger5-1"))
        # From the wrist, the first finger and the last span the palm. Which side of them is the palm depends on the hand.
        out = np.cross(last - wrist, first - wrist) * (1.0 if side == "_L" else -1.0)
        return out / np.linalg.norm(out)

    world: list[np.ndarray] = []
    laid = np.eye(3)
    out = np.zeros((len(names), 3))
    for place, name in enumerate(names):
        above = world[parents[place]] if parents[place] >= 0 else np.eye(3)
        own = np.eye(3)
        turn = told.get(name)
        if turn is not None:
            for axis, degrees in turn.steps:
                own = own @ _about(np.eye(3)[_AXES[axis]], degrees)
            if turn.curl:
                limb = along(name)
                own = _about(np.cross(limb, palm(name[-2:])), turn.curl) @ own
            if turn.twist:
                own = _about(along(name), turn.twist) @ own
            if turn.aim is not None:
                if parents[place] < 0:
                    raise ValueError("the first joint is turned by steps: it has nothing to be aimed against")
                wanted = np.asarray(turn.aim, dtype=np.float64)
                wanted = above.T @ laid @ (wanted / np.linalg.norm(wanted))
                own = _arc(own @ along(name), wanted) @ own
            if turn.facing is not None:
                # Seen along the limb, the angle from where the palm faces to where it is to face.
                limb = along(name)
                axis = above @ own @ limb
                wanted = laid @ np.asarray(turn.facing, dtype=np.float64)
                faces = above @ own @ palm(name[-2:])
                wanted, faces = wanted - (wanted @ axis) * axis, faces - (faces @ axis) * axis
                if np.linalg.norm(wanted) > 1e-9 and np.linalg.norm(faces) > 1e-9:
                    round_ = np.degrees(np.arctan2(np.cross(faces, wanted) @ axis, faces @ wanted))
                    own = own @ _about(limb, round_)
        if parents[place] < 0:
            laid = own
        world.append(above @ own)
        out[place] = as_vector(own)
    return out


def settled(turns: np.ndarray, names: tuple[str, ...], parents: tuple[int, ...], joints: np.ndarray, side: str, above) -> np.ndarray:
    """A pose with one hand laid on what is under it. (J, 3).

    `above(turns)` says how far the lowest point of that hand is above what it rests on, in a
    pose. The hand is first laid level. Then the forearm is lowered a degree at a time while the
    hand stays clear, or raised a degree at a time until it is.
    """
    from .rig import turned

    turns = turns.copy()
    up = np.array([0.0, 1.0, 0.0])

    def with_turn(pose: np.ndarray, joint: str, about: np.ndarray, degrees: float) -> np.ndarray:
        """The pose with one joint turned further, about a direction of the room."""
        place = names.index(joint)
        world, _ = turned(joints, parents, pose)
        over = world[parents[place]]
        out = pose.copy()
        out[place] = as_vector(over.T @ _about(about, degrees) @ over @ rotation(pose[place]))
        return out

    def runs(pose: np.ndarray, start: str, end: str) -> np.ndarray:
        world, move = turned(joints, parents, pose)
        first, last = names.index(f"{start}_{side}"), names.index(f"{end}_{side}")
        run = (world[last] @ joints[last] + move[last]) - (world[first] @ joints[first] + move[first])
        return run / np.linalg.norm(run)

    def level(pose: np.ndarray) -> np.ndarray:
        """The pose with the hand running neither up nor down from the wrist."""
        hand = runs(pose, "wrist", "finger3-1")
        flat = hand - (hand @ up) * up
        if np.linalg.norm(flat) < 1e-6 or np.linalg.norm(np.cross(hand, flat)) < 1e-9:
            return pose
        tilt = np.degrees(np.arctan2(np.linalg.norm(np.cross(hand, flat)), hand @ flat))
        return with_turn(pose, f"wrist_{side}", np.cross(hand, flat), tilt)

    turns = level(turns)
    # About the direction that is level and square to the forearm, a turn one way raises the wrist and the other lowers it.
    forearm = runs(turns, "lowerarm01", "wrist")
    about = np.cross(forearm, up)
    if np.linalg.norm(about) < 1e-6:
        return turns
    best, clear = turns, above(turns) >= ABOVE
    for degrees in range(1, 61):
        # The hand goes with the forearm, so it is laid level again each time.
        tried = level(with_turn(turns, f"lowerarm01_{side}", about, -degrees if clear else degrees))
        if (above(tried) >= ABOVE) != clear:
            return best if clear else tried
        best = tried
    return best


def set_down(level: float, by: np.ndarray) -> np.ndarray:
    """The move that sets a posed sleeper down: what it rests on at the level of Y = 0, and one joint over the middle. (3,).

    `level` is how high the underside of the posed sleeper is, `by` where the joint it rests by has come to.
    """
    return np.array([-by[0], -level, -by[2]])
