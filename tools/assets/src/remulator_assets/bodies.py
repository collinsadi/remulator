"""A sleeper's body: MakeHuman's figure laid under the sleeper's head, dressed, and tied to one set of joints.

The head is the head model's and stays as it is: its axes are the sleeper's. The body is
MakeHuman's, shaped for the sleeper's sex, age and weight, and then:

  laid under the head   made larger or smaller, evenly, and moved, until its own head and neck lie
                        as nearly as they can where the sleeper's are. MakeHuman's head is then
                        left undrawn: the sleeper's stands in its place.
  brought to meet it    the head model ends below in a bib of chest and shoulder. Where the bib
                        and the body disagree the body gives way, by a move that fades out over a
                        hand's breadth, so that cloth cut for the body lies over the bib as well.
  dressed               a top and trousers hang from the body and follow it. What they cover is
                        left undrawn, and what is left to see of the body is its hands and feet.
  tied to one set of    the body's joints, without those of MakeHuman's face, and after them the
  joints                head model's own for the head and the two eyes. Whatever of the head
                        model went with its first joint goes with the body under it instead.
"""

from dataclasses import dataclass

import numpy as np

from . import gnm
from .clothes import Garment
from .expressions import normals
from .makehuman import Figure
from .rig import Rig, at_most

# What every sleeper wears, by the name of its folder among MakeHuman's clothes: a top with long sleeves, and trousers.
SUIT = "male_casualsuit02"
# How MakeHuman's figure has the two sexes the engine's cast names.
SEXES = {"female": 0.0, "male": 1.0}

# Joints of MakeHuman's that a sleeper has no use for: those of its face, which the head model
# replaces, and those of single toes. What they held goes to the joint above them.
_FACE = ("levator", "oris", "special", "temporalis", "oculi", "orbicularis", "risorius", "tongue", "eye", "jaw")
_LEFT_OUT = (*_FACE, "toe", "breast")
# The joints of MakeHuman's neck and head are one joint here, where its neck begins: the head
# model turns the head by a joint of its own, half-way up the neck.
_NECK = ("neck01", "neck02", "neck03", "head")
# The joints the hands and the feet go with.
_SEEN = ("wrist", "metacarpal", "finger", "lowerarm", "foot", "lowerleg")

# Laying the body under the head: how many points of the head are matched, how many times over,
# and what share of them is trusted each time (two heads never agree at the ears or the nose).
POINTS = 1500
STEPS = 20
TRUSTED = 90
# How far below the base of its neck the figure's surface is still matched against the head model's, in metres.
BELOW = 0.12
# Bringing the body to meet the bib: the move is the smooth mean of what is asked within about
# this distance, and has faded to nothing this far from the bib. Both in metres.
SOFT = 0.012
REACH = 0.10
# How many of the body's vertices a vertex of the head model takes its ties from.
NEIGHBOURS = 3
# Cloth is left no nearer the head model's skin than this, in metres, wherever it lies within NEAR of it.
CLEAR = 0.003
NEAR = 0.02


@dataclass(frozen=True)
class Cloth:
    """One piece of what a sleeper wears, as it lies on the body at rest."""

    name: str
    vertices: np.ndarray  # (N, 3)
    quads: np.ndarray  # (F, 4)
    uvs: np.ndarray  # (T, 2)
    quad_uvs: np.ndarray  # (F, 4)
    ties: np.ndarray  # (N, J)


@dataclass(frozen=True)
class Body:
    """A body under a head, at rest, in the head's axes."""

    scale: float  # how much larger than MakeHuman made it the figure stands
    move: np.ndarray  # (3,) and where it was moved to
    vertices: np.ndarray  # (V, 3) every vertex of MakeHuman's figure, as laid under the head
    ties: np.ndarray  # (V, J) what ties each of them to the joints
    drawn: np.ndarray  # (F,) which of the figure's quads are drawn: the hands and the feet
    joint_names: tuple[str, ...]
    joint_parents: tuple[int, ...]
    joints: np.ndarray  # (J, 3)
    head_ties: np.ndarray  # (head's V, J) what ties the head model's vertices to the same joints
    clothes: tuple[Cloth, ...]


def nearest(points: np.ndarray, among: np.ndarray, count: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """For each point, the places in `among` of the `count` nearest to it and how far each is. (N, count) each."""
    places = np.empty((len(points), count), dtype=np.int64)
    far = np.empty((len(points), count))
    among = np.asarray(among, dtype=np.float64)
    # So many points at a time that the table of how far each is from each stays small.
    step = max(16, 16_000_000 // max(len(among), 1))
    lengths = (among**2).sum(axis=1)
    for start in range(0, len(points), step):
        chunk = np.asarray(points[start : start + step], dtype=np.float64)
        # The square of how far apart two points are, from their lengths and what they have in common.
        square = np.maximum((chunk**2).sum(axis=1)[:, None] + lengths[None, :] - 2.0 * chunk @ among.T, 0.0)
        found = np.argpartition(square, count - 1, axis=1)[:, :count] if count < square.shape[1] else np.argsort(square, axis=1)
        order = np.take_along_axis(square, found, axis=1).argsort(axis=1)
        found = np.take_along_axis(found, order, axis=1)
        places[start : start + step] = found
        far[start : start + step] = np.sqrt(np.take_along_axis(square, found, axis=1))
    return places, far


def surface(figure: Figure, vertices: np.ndarray, quads: np.ndarray) -> np.ndarray:
    """Points all over some of the figure's quads: their corners, the middles of their edges and their own middles."""
    corners = vertices[figure.quads[quads]]
    points = np.concatenate([corners.reshape(-1, 3), corners.mean(axis=1), ((corners + np.roll(corners, -1, axis=1)) / 2).reshape(-1, 3)])
    return np.unique(np.round(points, 7), axis=0)


def lay_under(points: np.ndarray, onto: np.ndarray, start: np.ndarray) -> tuple[float, np.ndarray]:
    """The scale and the move that bring a surface, given as points, as near as may be to the points of a head.

    `onto` is the surface as MakeHuman has it, `points` the head it is to lie under, and `start`
    a first move, good to within a few centimetres. Each time over, every point of the head
    finds the point of the surface nearest it, and the scale and move that best bring those
    together are taken, leaving out the pairs that lie furthest apart.
    """
    scale, move = 1.0, np.asarray(start, dtype=np.float64)
    for _ in range(STEPS):
        places, far = nearest(points, onto * scale + move)
        trusted = far[:, 0] <= np.percentile(far[:, 0], TRUSTED)
        theirs, ours = onto[places[trusted, 0]], points[trusted]
        middle_theirs, middle_ours = theirs.mean(axis=0), ours.mean(axis=0)
        scale = float(((theirs - middle_theirs) * (ours - middle_ours)).sum() / ((theirs - middle_theirs) ** 2).sum())
        move = middle_ours - scale * middle_theirs
    return scale, move


def carried(at: np.ndarray, anchors: np.ndarray, moves: np.ndarray, soft: float = SOFT, reach: float = REACH) -> np.ndarray:
    """How far points are carried by a move that is known at some anchors. (N, 3).

    Near the anchors a point takes the smooth mean of their moves, the nearer ones counting for
    more. `reach` away from every anchor it is not moved at all, and in between less and less.
    """
    out = np.zeros_like(at, dtype=np.float64)
    # Nothing outside the box about the anchors, grown by the reach, is moved.
    near = np.flatnonzero(((at >= anchors.min(axis=0) - reach) & (at <= anchors.max(axis=0) + reach)).all(axis=1))
    for start in range(0, len(near), 1024):
        chunk = near[start : start + 1024]
        square = ((at[chunk][:, None, :] - anchors[None, :, :]) ** 2).sum(axis=2)
        closest = square.min(axis=1)
        counts = np.exp(-(square - closest[:, None]) / (2 * soft**2))
        mean = counts @ moves / counts.sum(axis=1, keepdims=True)
        left = np.clip(1.0 - np.sqrt(closest) / reach, 0.0, 1.0)
        out[chunk] = mean * (left * left * (3 - 2 * left))[:, None]
    return out


def cleared(cloth: np.ndarray, skin: np.ndarray, outward: np.ndarray, by: float = CLEAR, near: float = NEAR) -> np.ndarray:
    """Cloth moved off skin wherever it lies too near it or under it. (N, 3).

    `skin` is points of the skin and `outward` the direction out of it at each. A vertex of the
    cloth within `near` of the skin is moved straight out until it stands `by` clear of it.
    """
    places, far = nearest(cloth, skin)
    out = outward[places[:, 0]]
    stands = np.einsum("nd,nd->n", cloth - skin[places[:, 0]], out)
    short = (far[:, 0] < near) & (stands < by)
    moved = cloth.copy()
    moved[short] += (by - stands[short])[:, None] * out[short]
    return moved


def held_together(quads: np.ndarray) -> np.ndarray:
    """For each quad, a number that quads sharing a vertex, however far along, have in common. (F,)."""
    label = np.arange(int(quads.max()) + 1)
    while True:
        lowest = label[quads].min(axis=1)
        before = label.copy()
        np.minimum.at(label, quads.reshape(-1), np.repeat(lowest, quads.shape[1]))
        label = label[label]
        if np.array_equal(label, before):
            return label[quads[:, 0]]


def _upper(figure: Figure, shape: np.ndarray) -> np.ndarray:
    """Which quads of the figure's body are of its head, its neck and its shoulders: what is matched against the head model. (F,)."""
    return figure.quads_of("body") & (shape[figure.quads][:, :, 1].min(axis=1) > figure.joints_of(shape)["neck"][1] - BELOW)


def laid(head: gnm.Head, rest: np.ndarray, head_joints: np.ndarray, figure: Figure, shape: np.ndarray) -> tuple[float, np.ndarray]:
    """The scale and the move that lay a figure, as MakeHuman has it, under a sleeper's head."""
    theirs = figure.joints_of(shape)
    points = np.asarray(rest, dtype=np.float64)[head.within("skin_exterior", "-ears")]
    points = points[:: max(1, len(points) // POINTS)]
    eyes = (head_joints[head.joint_names.index("left_eye")] + head_joints[head.joint_names.index("right_eye")]) / 2
    return lay_under(points, surface(figure, shape, _upper(figure, shape)), eyes - (theirs["l-eye"] + theirs["r-eye"]) / 2)


def under(head: gnm.Head, rest: np.ndarray, head_joints: np.ndarray, figure: Figure, shape: np.ndarray, whole: Rig, suit: Garment) -> Body:
    """The body of a sleeper, under its head.

    `rest` and `head_joints` are the sleeper's head at rest, at its size. `shape` is MakeHuman's
    figure shaped for the sleeper, as MakeHuman has it, `whole` its rig, and `suit` what the
    sleeper wears.
    """
    rest = np.asarray(rest, dtype=np.float64)
    head_joints = np.asarray(head_joints, dtype=np.float64)
    skin = head.within("skin")
    of_body = figure.quads_of("body")

    # Laid under the head. The figure's own head, neck and shoulders are what is matched.
    upper = _upper(figure, shape)
    scale, move = laid(head, rest, head_joints, figure, shape)
    vertices = shape * scale + move

    # Brought to meet the bib: the part of the head model that goes more with its first joint than with the head.
    first = np.asarray(head.weights[0], dtype=np.float64)
    bib = np.flatnonzero(skin & (first >= 0.5))
    onto = surface(figure, vertices, upper)
    places, _ = nearest(rest[bib], onto)
    anchors = onto[places[:, 0]]
    vertices = vertices + carried(vertices, anchors, rest[bib] - anchors)

    # One set of joints: the body's, then the head model's own for the head and the eyes.
    kept = {name for name in whole.names if not name.startswith(_LEFT_OUT) and name not in _NECK[1:]}
    folded = whole.folded(kept)
    names = ["neck" if name == _NECK[0] else name.replace(".", "_") for name in folded.names]
    parents = list(folded.parents)
    joints = folded.joints_of(vertices)
    neck = names.index("neck")
    names += ["head", "left_eye", "right_eye"]
    parents += [neck, len(names) - 3, len(names) - 3]
    joints = np.concatenate([joints, head_joints[[head.joint_names.index(name) for name in ("head", "left_eye", "right_eye")]]])
    of_the_body = len(folded.names)

    def widened(ties: np.ndarray) -> np.ndarray:
        return at_most(np.concatenate([ties, np.zeros((len(ties), 3))], axis=1))

    # The head model's ties: to its own head and eyes as before, and for the rest to what the body nearest it is tied to.
    body_vertices = np.unique(figure.quads[upper])
    found, far = nearest(rest, vertices[body_vertices], NEIGHBOURS)
    counts = 1.0 / (far + 1e-4)
    counts /= counts.sum(axis=1, keepdims=True)
    borrowed = np.einsum("vk,vkj->vj", counts, folded.weights[body_vertices[found]])
    head_ties = np.zeros((len(rest), len(names)))
    head_ties[:, :of_the_body] = borrowed * first[:, None]
    for name in ("head", "left_eye", "right_eye"):
        head_ties[:, names.index(name)] = head.weights[head.joint_names.index(name)]

    # Dressed. What the suit covers is not drawn, and of what is left only the hands and the feet are the body's to show.
    free = of_body & ~suit.covers[figure.quads].any(axis=1)
    piece = held_together(figure.quads[free])
    seen = np.array([name.startswith(_SEEN) for name in folded.names])
    drawn = np.zeros(len(figure.quads), dtype=bool)
    for one in np.unique(piece):
        quads = np.flatnonzero(free)[piece == one]
        if folded.weights[np.unique(figure.quads[quads])][:, seen].sum(axis=1).mean() > 0.5:
            drawn[quads] = True

    cloth = cleared(suit.fitted(vertices), rest[bib], normals(head, rest)[bib])
    cloth_ties = widened(suit.weights(folded.weights))
    pieces = sorted(suit.pieces(), key=lambda quads: cloth[suit.quads[quads]][..., 1].mean())
    if len(pieces) != 2:
        raise ValueError(f"the suit {suit.name} is sewn from {len(pieces)} pieces, not a top and trousers")
    clothes = []
    for name, quads in zip(("trousers", "top"), pieces, strict=True):
        used, compact = np.unique(suit.quads[quads], return_inverse=True)
        used_uvs, compact_uvs = np.unique(suit.quad_uvs[quads], return_inverse=True)
        clothes.append(Cloth(name, cloth[used], compact.reshape(-1, 4), suit.uvs[used_uvs], compact_uvs.reshape(-1, 4), cloth_ties[used]))

    return Body(
        scale=scale,
        move=move,
        vertices=vertices,
        ties=widened(folded.weights),
        drawn=drawn,
        joint_names=tuple(names),
        joint_parents=tuple(parents),
        joints=joints,
        head_ties=at_most(head_ties),
        clothes=tuple(clothes),
    )
