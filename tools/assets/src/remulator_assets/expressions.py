"""The faces a sleeper's head can make, each as an offset from rest for every vertex.

The model has 383 directions for the face, learned from scans, in blocks: the region of each eye,
the lower face, the tongue, the pupils. It names twenty faces, and none is the face of someone
asleep. There is no "eyes closed", and its winks squeeze an eye shut with the cheek and the brow.

So the faces a sleeper needs are made here from the model's own directions. Each is asked for by
what it must do (the edges of the lids are to meet) and what it must leave alone (the brow, the
cheek), and the numbers that come nearest are found by least squares within one block. Where the
directions cannot quite reach what is asked, the little that is missing is added to the vertices
themselves, smoothly, so that lids that are to meet do meet.

Lengths are metres, in the model's axes.
"""

from dataclasses import dataclass

import numpy as np

from . import gnm

# Where closed lids meet, as a share of the way from the lower lid's edge up to the upper's.
MEET = 0.2
# A lid may lie this far inside the eye's surface, as the edges of the model's lids do at rest.
TOUCH = 0.0003
# How far from a lid's edge the last of a correction reaches into the lid.
REACH = 0.004
# A lid is a layer of even thickness on the eye: where the cornea stands out under it, it stands out
# by as much. These say how gently it leaves the cornea's rim, and what counts as lid: skin up to
# LID outside the eye's ball goes with the cornea in full, skin BROW outside it or further not at
# all. Where a head is drawn the same three numbers move the swell to where the eye points.
SOFT = 0.0004
LID = 0.006
BROW = 0.010
# The lids follow the eye when it looks up or down. These faces are for a look of this many degrees,
# and each edge goes this share of the way with the eye: the upper lid nearly all of it.
LOOK = 30.0
FOLLOW_UP = (0.7, 0.3)
FOLLOW_DOWN = (0.9, 0.5)
# A jaw that hangs open turns about a level axis. The model's own open-mouthed faces turn the
# lower teeth about one that crosses the middle of the head here (up, forward), below and in
# front of the joint itself, as a jaw does when it opens. Metres, on the model's middle head.
HINGE = (0.2465, 0.0565)
# How far a jaw fallen wide open in sleep has turned, in degrees.
JAW_OPEN = 12.0
# How much of the model's tightest face the brows take when they are tense.
TENSE = 0.7
# How far the cheek muscle stands out over the angle of the jaw when the teeth are clenched.
CLENCH = 0.0016
# How much of the model's sideways pull of the mouth a twitch is.
TWITCH = 0.3


@dataclass(frozen=True)
class Eye:
    """One eye of a head: its joint, the edges of its lids, and the surfaces about it."""

    side: str
    joint: int  # its place among the model's joints
    block: slice  # the model's directions for the region of this eye
    upper: np.ndarray  # the vertices of the upper lid's edge, from the inner corner outward
    lower: np.ndarray  # those of the lower lid's edge, in the same order
    inner: int  # the corner by the nose
    outer: int
    ball: np.ndarray  # (T, 3) the eye's own outer surface, as triangles
    lids: np.ndarray  # the outer skin of the lids
    lining: np.ndarray  # the skin that turns in behind the lids' edges
    around: np.ndarray  # the outer skin about the eye that a closing lid should leave alone


def eyes(head: gnm.Head) -> tuple[Eye, Eye]:
    """The left eye and the right, found on the model's mesh."""
    outer_skin = head.within("skin_exterior")
    quads = head.quads[np.all(outer_skin[head.quads], axis=1)]
    # The edge of a lid is where the outer skin ends at the eye: an edge that only one of its quads has.
    pairs = np.sort(np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]]), axis=1)
    edges, counts = np.unique(pairs, axis=0, return_counts=True)
    rim: dict[int, list[int]] = {}
    for a, b in edges[counts == 1].tolist():
        rim.setdefault(a, []).append(b)
        rim.setdefault(b, []).append(a)
    loops: list[np.ndarray] = []
    seen: set[int] = set()
    for first in rim:
        if first in seen:
            continue
        loop = [first]
        seen.add(first)
        while onward := [other for other in rim[loop[-1]] if other not in seen]:
            loop.append(onward[0])
            seen.add(onward[0])
        loops.append(np.array(loop))

    template = head.vertices.astype(np.float64)
    lining = head.within("eye_sockets")
    found = []
    for side, joint in (("left", head.joint_names.index("left_eye")), ("right", head.joint_names.index("right_eye"))):
        loop = min(loops, key=lambda one: float(np.linalg.norm(template[one].mean(axis=0) - head.joints[joint])))
        places = template[loop]
        inner = int(loop[np.argmin(np.abs(places[:, 0]))])
        outer = int(loop[np.argmax(np.abs(places[:, 0]))])
        # The line through the two corners parts the upper edge from the lower.
        along = (places[:, 0] - template[inner, 0]) / (template[outer, 0] - template[inner, 0])
        height = places[:, 1] - (template[inner, 1] + along * (template[outer, 1] - template[inner, 1]))
        upper, lower = loop[height > 1e-5], loop[height < -1e-5]
        order = np.abs(template[:, 0])
        ball = head.within(f"{side}_eye", "&eye_exteriors")
        ball_quads = head.quads[np.all(ball[head.quads], axis=1)]
        block = head.block(f"{side}_eye_region")
        reached = np.abs(head.expression_basis[block]).max(axis=(0, 2)) > 1e-7
        orbit = head.within(f"{side}_orbital_region")
        found.append(
            Eye(
                side=side,
                joint=joint,
                block=block,
                upper=upper[np.argsort(order[upper])],
                lower=lower[np.argsort(order[lower])],
                inner=inner,
                outer=outer,
                ball=np.concatenate([ball_quads[:, [0, 1, 2]], ball_quads[:, [0, 2, 3]]]),
                lids=np.flatnonzero(orbit & outer_skin & ~lining),
                lining=np.flatnonzero(lining & reached),
                around=np.flatnonzero(reached & outer_skin & ~orbit & ~lining),
            )
        )
    return found[0], found[1]


def _out_to(surface: tuple[np.ndarray, np.ndarray, np.ndarray], centre: np.ndarray, direction: np.ndarray) -> float:
    """How far from a centre a surface of triangles lies along a direction of length one. NaN if it is not that way."""
    a, b, c = surface
    side_one, side_two = b - a, c - a
    across = np.cross(direction, side_two)
    det = (side_one * across).sum(1)
    ok = np.abs(det) > 1e-18
    inverse = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
    from_a = centre - a
    u = (from_a * across).sum(1) * inverse
    other = np.cross(from_a, side_one)
    v = (other * direction).sum(1) * inverse
    far = (side_two * other).sum(1) * inverse
    hit = ok & (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9) & (far > 0)
    return float(far[hit].max()) if hit.any() else float("nan")


def _along(points: np.ndarray) -> np.ndarray:
    """How far along a line of points each lies, from 0 at the first to 1 at the last."""
    lengths = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    return lengths / lengths[-1]


def _nearest_on(line: np.ndarray, point: np.ndarray) -> np.ndarray:
    """The point of a line of points nearest to a point."""
    best, where = np.inf, line[0]
    for first, second in zip(line[:-1], line[1:], strict=True):
        span = second - first
        share = float(np.clip((point - first) @ span / max(span @ span, 1e-18), 0.0, 1.0))
        at = first + share * span
        apart = float(np.linalg.norm(at - point))
        if apart < best:
            best, where = apart, at
    return where


def lid_gap(vertices: np.ndarray, eye: Eye) -> np.ndarray:
    """How far each vertex of the upper lid's edge is from the lower lid's edge."""
    lower = vertices[np.concatenate([[eye.inner], eye.lower, [eye.outer]])]
    return np.array([np.linalg.norm(_nearest_on(lower, vertices[index]) - vertices[index]) for index in eye.upper])


def _solve(basis: np.ndarray, asked: list[tuple[np.ndarray, np.ndarray, float]], ridge: float) -> np.ndarray:
    """The numbers for a block of directions that come nearest to what is asked.

    `basis` is (N, V, 3). Each thing asked is some vertices, the offsets wanted of them, and how
    much it weighs. `ridge` keeps the numbers small where they buy little.
    """
    rows = [weight * basis[:, vertices, :].transpose(1, 2, 0).reshape(-1, len(basis)) for vertices, _, weight in asked]
    wanted = [weight * np.asarray(offsets, dtype=np.float64).reshape(-1) for _, offsets, weight in asked]
    matrix, column = np.concatenate(rows), np.concatenate(wanted)
    return np.linalg.solve(matrix.T @ matrix + ridge * np.eye(len(basis)), matrix.T @ column)


def _depth(surface: tuple[np.ndarray, np.ndarray, np.ndarray], centre: np.ndarray, point: np.ndarray) -> tuple[float, np.ndarray, float]:
    """How far outside an eye's surface a point lies, the direction to it from the eye's centre, and how far the surface is that way."""
    away = point - centre
    far = float(np.linalg.norm(away))
    out = _out_to(surface, centre, away / far)
    return far - out, away / far, out


def _move_lids(head: gnm.Head, vertices: np.ndarray, centre: np.ndarray, eye: Eye, edge: np.ndarray, to: np.ndarray) -> np.ndarray:
    """The (V, 3) offsets, from the model's directions for one eye, that carry vertices of the lids' edges to given places.

    The corners of the eye and the skin about it are asked to stay, and lid skin that the answer
    would carry into the eye, further than it lay at rest, is asked back out.
    """
    basis = head.expression_basis[eye.block].astype(np.float64)
    surface = tuple(vertices[eye.ball[:, corner]] for corner in range(3))
    corners = np.array([eye.inner, eye.outer])
    asked = [
        (edge, to - vertices[edge], 30.0),
        (corners, np.zeros((2, 3)), 30.0),
        (eye.around, np.zeros((len(eye.around), 3)), 1.0),
    ]
    at_rest = {int(index): min(_depth(surface, centre, vertices[index])[0], 0.0) for index in eye.lids}
    pushed: dict[int, np.ndarray] = {}
    while True:
        extra = [(np.array(list(pushed)), np.array(list(pushed.values())) - vertices[list(pushed)], 10.0)] if pushed else []
        offsets = np.tensordot(_solve(basis, asked + extra, 1e-4), basis, axes=1)
        before = len(pushed)
        for index in eye.lids:
            inside, direction, out = _depth(surface, centre, vertices[index] + offsets[index])
            if np.isfinite(inside) and inside < at_rest[int(index)] - 0.0001 and int(index) not in pushed:
                pushed[int(index)] = centre + direction * (out + max(at_rest[int(index)], -TOUCH) + 0.0002)
        if len(pushed) == before or len(pushed) > len(eye.lids) // 2:
            return offsets


def _on_the_eye(vertices: np.ndarray, centre: np.ndarray, eye: Eye, points: np.ndarray) -> np.ndarray:
    """Points brought onto the eye, as far outside its surface as the edges of the lids lie at rest."""
    surface = tuple(vertices[eye.ball[:, corner]] for corner in range(3))
    lie = float(np.nanmedian([_depth(surface, centre, vertices[index])[0] for index in np.concatenate([eye.upper, eye.lower])]))
    placed = []
    for point in points:
        _, direction, out = _depth(surface, centre, point)
        # Past the rim of the eye there is no surface to lie on: the point is left where it was asked for.
        placed.append(centre + direction * (out + lie) if np.isfinite(out) else point)
    return np.array(placed)


def swell(points: np.ndarray, centre: np.ndarray, shape: dict[str, float]) -> np.ndarray:
    """How far each of some points on a lid stands out because the cornea is under it, the eye looking straight ahead.

    The cornea stands out of the eye's ball by a millimetre and a half where the eye points and
    by less toward its rim, and a lid lying on it stands out by as much, less gently at the rim.
    Skin further from the eye takes less of it, and the brow none.
    """
    away = points - centre
    far = np.linalg.norm(away, axis=1)
    along = away[:, 2] / far
    inside = shape["corneaRadius"] ** 2 - shape["corneaAhead"] ** 2 * (1 - along**2)
    proud = along * shape["corneaAhead"] + np.sqrt(np.maximum(inside, 0.0)) - shape["radius"]
    smooth = SOFT * np.log1p(np.exp(np.minimum(proud / SOFT, 30.0)))
    fade = np.clip((far - shape["radius"] - LID) / (BROW - LID), 0.0, 1.0)
    return smooth * (1 - fade * fade * (3 - 2 * fade))


def closed_eye(head: gnm.Head, vertices: np.ndarray, joints: np.ndarray, eye: Eye) -> np.ndarray:
    """The (V, 3) offsets that close one eye as in sleep: the lids meet low on the eye, and the brow and cheek stay."""
    vertices = np.asarray(vertices, dtype=np.float64)
    centre = np.asarray(joints[eye.joint], dtype=np.float64)
    upper_line = np.concatenate([[eye.inner], eye.upper, [eye.outer]])
    lower_line = np.concatenate([[eye.inner], eye.lower, [eye.outer]])
    along_upper, along_lower = _along(vertices[upper_line]), _along(vertices[lower_line])

    def meeting(share: float) -> np.ndarray:
        """Where the two edges meet, a share of the way from the inner corner to the outer."""
        up = np.array([np.interp(share, along_upper, vertices[upper_line][:, axis]) for axis in range(3)])
        low = np.array([np.interp(share, along_lower, vertices[lower_line][:, axis]) for axis in range(3)])
        return low + MEET * (up - low)

    edge = np.concatenate([eye.upper, eye.lower])
    meet = np.array([meeting(share) for share in np.concatenate([along_upper[1:-1], along_lower[1:-1]])])
    offsets = _move_lids(head, vertices, centre, eye, edge, _on_the_eye(vertices, centre, eye, meet))
    moved = vertices + offsets

    # What the directions could not reach: each vertex of the upper edge is brought the rest of the
    # way onto the lower edge, and the lid near it follows, less and less with distance from the edge.
    corners = np.array([eye.inner, eye.outer])
    lower_now = moved[lower_line]
    short = np.array([_nearest_on(lower_now, moved[index]) - moved[index] for index in eye.upper])
    near = np.concatenate([eye.lids, eye.lining])
    near = near[~np.isin(near, np.concatenate([eye.lower, corners]))]
    from_upper = np.linalg.norm(vertices[near][:, None, :] - vertices[eye.upper][None, :, :], axis=2)
    from_lower = np.linalg.norm(vertices[near][:, None, :] - vertices[eye.lower][None, :, :], axis=2).min(axis=1)
    nearest = from_upper.min(axis=1)
    # Only the upper lid follows: what lies nearer the lower edge is the lower lid.
    follows = (nearest < REACH) & (nearest <= from_lower)
    weights = np.exp(-((from_upper[follows] / (REACH / 3)) ** 2))
    carried = (weights @ short) / weights.sum(axis=1, keepdims=True)
    offsets[near[follows]] += carried * np.exp(-((nearest[follows] / (REACH / 2)) ** 2))[:, None]
    # The edge itself goes all the way.
    offsets[eye.upper] = moved[eye.upper] + short - vertices[eye.upper]
    # And where the upper edge cuts a corner of the lower, the lower comes up to it: a third of a millimetre at most.
    upper_now = (vertices + offsets)[upper_line]
    for index in eye.lower:
        offsets[index] += _nearest_on(upper_now, vertices[index] + offsets[index]) - (vertices[index] + offsets[index])

    # The model's closed lid is smooth where a real one rises over the cornea. So the skin of the
    # lid is raised by as much as the cornea stands out under it, the eye looking straight ahead.
    # The edges of the lids and the skin just behind them lie on the eye itself and have its shape
    # already: the nearer the eye's surface, the less is added.
    surface = tuple(vertices[eye.ball[:, corner]] for corner in range(3))
    closed = vertices[eye.lids] + offsets[eye.lids]
    above = np.array([_depth(surface, centre, point)[0] for point in closed])
    off_the_eye = np.clip((np.nan_to_num(above, nan=1.0) - 0.0005) / 0.002, 0.0, 1.0)
    away = closed - centre
    rise = swell(closed, centre, eye_shape(vertices, joints, eye)) * off_the_eye * off_the_eye * (3 - 2 * off_the_eye)
    offsets[eye.lids] += away / np.linalg.norm(away, axis=1, keepdims=True) * rise[:, None]
    return offsets.astype(np.float32)


def lids_following(head: gnm.Head, vertices: np.ndarray, joints: np.ndarray, eye: Eye, up: float, follow: tuple[float, float]) -> np.ndarray:
    """The (V, 3) offsets of one eye's lids when it looks `up` degrees upward (downward if negative).

    `follow` is the share of the eye's turn that the upper edge and the lower edge each make.
    """
    vertices = np.asarray(vertices, dtype=np.float64)
    centre = np.asarray(joints[eye.joint], dtype=np.float64)
    turned = []
    for edge, share in ((eye.upper, follow[0]), (eye.lower, follow[1])):
        # Looking up is a turn about the axis that runs to the sleeper's left, backward.
        turn = gnm.rotation(np.array([-np.radians(up * share), 0.0, 0.0]))
        turned.append((vertices[edge] - centre) @ turn.T + centre)
    edge = np.concatenate([eye.upper, eye.lower])
    return _move_lids(head, vertices, centre, eye, edge, _on_the_eye(vertices, centre, eye, np.concatenate(turned))).astype(np.float32)


def _turn_about_hinge(points: np.ndarray, degrees: float, scale: float) -> np.ndarray:
    """The offsets of points that turn with the jaw as it opens by so many degrees."""
    hinge = np.array([0.0, HINGE[0] * scale, HINGE[1] * scale])
    # Opening carries the chin down and back: a turn about the axis that runs to the sleeper's left.
    turn = gnm.rotation(np.array([np.radians(degrees), 0.0, 0.0]))
    return (points - hinge) @ turn.T + hinge - points


def mouth_open(head: gnm.Head, vertices: np.ndarray) -> np.ndarray:
    """The (V, 3) offsets of a jaw that has fallen open in sleep: the lower teeth turn with it, the lips hang, the rest stays."""
    vertices = np.asarray(vertices, dtype=np.float64)
    basis = head.expression_basis[head.block("lower_face_region")].astype(np.float64)
    reached = np.abs(basis).max(axis=(0, 2)) > 1e-7
    # A head larger than the model's middle one has its hinge further out, by as much.
    scale = float(np.ptp(vertices[:, 1]) / np.ptp(head.vertices[:, 1]))
    teeth = np.flatnonzero(head.within("lower_teeth_and_gums"))
    chin = np.flatnonzero(head.within("chin_region"))
    lip = np.flatnonzero(head.within("lower_lip_region", "-chin_region"))
    tongue = np.flatnonzero(head.within("tongue"))
    still = np.flatnonzero(reached & head.within("upper_lip_region", "nose_region", "left_orbital_region", "right_orbital_region", "forehead_region"))
    asked = [
        (teeth, _turn_about_hinge(vertices[teeth], JAW_OPEN, scale), 10.0),
        (chin, _turn_about_hinge(vertices[chin], JAW_OPEN, scale), 3.0),
        (lip, _turn_about_hinge(vertices[lip], JAW_OPEN, scale), 1.0),
        (tongue, _turn_about_hinge(vertices[tongue], JAW_OPEN, scale), 1.0),
        (still, np.zeros((len(still), 3)), 3.0),
    ]
    offsets = np.tensordot(_solve(basis, asked, 1e-4), basis, axes=1)
    # Teeth do not bend, and a tongue at rest lies in the floor of the mouth: both go exactly where the jaw takes them.
    for rigid in (teeth, tongue):
        offsets[rigid] = _turn_about_hinge(vertices[rigid], JAW_OPEN, scale)
    return offsets.astype(np.float32)


def brow_tension(head: gnm.Head, vertices: np.ndarray, sampler: gnm.Sampler, eye: Eye) -> np.ndarray:
    """The (V, 3) offsets of one brow drawn down and in, as in a frown, with the lids and the cheek left where they are."""
    vertices = np.asarray(vertices, dtype=np.float64)
    basis = head.expression_basis[eye.block].astype(np.float64)
    reached = np.abs(basis).max(axis=(0, 2)) > 1e-7
    # The model's tightest face says where a tense brow goes. Only its brow is taken.
    tight = np.tensordot(sampler.expression("compress_face")[eye.block].astype(np.float64), basis, axes=1)
    brow = np.flatnonzero(reached & head.within(f"{eye.side}_brow_region", "middle_brow_region", "forehead_region"))
    edges = np.concatenate([eye.upper, eye.lower, [eye.inner, eye.outer]])
    below = np.flatnonzero(reached & head.within(f"{eye.side}_cheek_region", f"{eye.side}_infraorbital_region", f"{eye.side}_zygomatic_region", "nose_region"))
    asked = [
        (brow, TENSE * tight[brow], 3.0),
        (edges, np.zeros((len(edges), 3)), 30.0),
        (below, np.zeros((len(below), 3)), 1.0),
    ]
    return np.tensordot(_solve(basis, asked, 1e-4), basis, axes=1).astype(np.float32)


def normals(head: gnm.Head, vertices: np.ndarray) -> np.ndarray:
    """A (V, 3) direction of length one out of the surface at every vertex."""
    corners = vertices[head.quads]
    across = np.cross(corners[:, 2] - corners[:, 0], corners[:, 3] - corners[:, 1])
    out = np.zeros_like(vertices, dtype=np.float64)
    for corner in range(4):
        np.add.at(out, head.quads[:, corner], across)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def jaw_clench(head: gnm.Head, vertices: np.ndarray) -> np.ndarray:
    """The (V, 3) offsets of clenched teeth: the muscle of each cheek stands out over the angle of the jaw.

    The model has no such face, so this one is made on the surface itself: a low swelling, along
    the surface's own outward direction, over the lower part of the cheek in front of the ear.
    """
    vertices = np.asarray(vertices, dtype=np.float64)
    outward = normals(head, vertices)
    offsets = np.zeros_like(vertices)
    for side in ("left", "right"):
        region = np.flatnonzero(head.within(f"{side}_parotid_region"))
        places = vertices[region]
        # The belly of the muscle is in the lower half of the region.
        low = places[places[:, 1] < np.median(places[:, 1])]
        middle = low.mean(axis=0)
        wide = 0.6 * float(np.linalg.norm(low - middle, axis=1).max())
        near = np.flatnonzero(head.within("skin_exterior") & (np.linalg.norm(vertices - middle, axis=1) < 2 * wide))
        rise = np.exp(-((np.linalg.norm(vertices[near] - middle, axis=1) / wide) ** 2))
        offsets[near] += CLENCH * rise[:, None] * outward[near]
    return offsets.astype(np.float32)


def twitch(head: gnm.Head, vertices: np.ndarray, sampler: gnm.Sampler) -> np.ndarray:
    """The (V, 3) offsets of a twitch: one corner of the mouth and its cheek pulled a little to the side, the teeth where they were."""
    vertices = np.asarray(vertices, dtype=np.float64)
    basis = head.expression_basis[head.block("lower_face_region")].astype(np.float64)
    reached = np.abs(basis).max(axis=(0, 2)) > 1e-7
    pull = np.tensordot(sampler.expression("mouth_left")[head.block("lower_face_region")].astype(np.float64), basis, axes=1)
    skin = reached & head.within("skin_exterior")
    left = np.flatnonzero(skin & (vertices[:, 0] > 0.004))
    right = np.flatnonzero(skin & (vertices[:, 0] < -0.004))
    teeth = np.flatnonzero(head.within("lower_teeth_and_gums", "tongue"))
    asked = [
        (left, TWITCH * pull[left], 1.0),
        (right, np.zeros((len(right), 3)), 1.0),
        (teeth, np.zeros((len(teeth), 3)), 10.0),
    ]
    offsets = np.tensordot(_solve(basis, asked, 1e-4), basis, axes=1)
    offsets[teeth] = 0.0
    return offsets.astype(np.float32)


def eye_shape(vertices: np.ndarray, joints: np.ndarray, eye: Eye) -> dict[str, float]:
    """An eye as two balls: the eye itself about its joint, and the cornea, a smaller ball that stands out of the front of it.

    It is what is needed, where a head is drawn, to keep a lid out of the eye wherever the eye
    points: the radius of the eye, how far ahead of the joint the middle of the cornea's ball
    lies, and that ball's radius. Metres.
    """
    centre = np.asarray(joints[eye.joint], dtype=np.float64)
    away = np.asarray(vertices, dtype=np.float64)[np.unique(eye.ball)] - centre
    far = np.linalg.norm(away, axis=1)
    # Away from the front, the surface is the eye's own ball.
    radius = float(np.median(far[away[:, 2] < 0.75 * far]))
    proud = away[far > radius + 0.0002]
    # The ball that best fits what stands out: least squares on |p - c|^2 = r^2.
    answer, *_ = np.linalg.lstsq(np.c_[2 * proud, np.ones(len(proud))], (proud**2).sum(axis=1), rcond=None)
    middle = answer[:3]
    if len(proud) < 30 or np.linalg.norm(middle[:2]) > 0.0005:
        raise gnm.NotAModel(f"the {eye.side} eye's cornea is not a ball straight ahead of its joint")
    return {"radius": radius, "corneaAhead": float(middle[2]), "corneaRadius": float(np.sqrt(answer[3] + middle @ middle))}


def faces(head: gnm.Head, vertices: np.ndarray, joints: np.ndarray, sampler: gnm.Sampler) -> dict[str, np.ndarray]:
    """Every face a sleeper's head can make, by name, as (V, 3) offsets from the head at rest.

    A face is at its full strength at a weight of one, and faces add: the eyes may be closed and
    the mouth open at once.
    """
    left, right = eyes(head)
    both = lambda make: make(left) + make(right)  # noqa: E731
    return {
        "eyes_closed": both(lambda eye: closed_eye(head, vertices, joints, eye)),
        "lids_up": both(lambda eye: lids_following(head, vertices, joints, eye, LOOK, FOLLOW_UP)),
        "lids_down": both(lambda eye: lids_following(head, vertices, joints, eye, -LOOK, FOLLOW_DOWN)),
        "mouth_open": mouth_open(head, vertices),
        "brow_tension": both(lambda eye: brow_tension(head, vertices, sampler, eye)),
        "jaw_clench": jaw_clench(head, vertices),
        "twitch": twitch(head, vertices, sampler),
    }
