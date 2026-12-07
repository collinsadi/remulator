"""The standard electrode sites on a built head, measured over its own scalp.

The 10-20 system and its 10-10 extension place electrodes by fractions of arcs over the head,
measured from four landmarks: the nasion (the dip between forehead and nose), the inion (the bump
low on the back of the skull) and the two points just in front of the ears. The engine does that
construction on a sphere. Here it is done on a head as built, with each arc cut from the scalp by
a plane, so that a site lands where a technician with a tape measure would mark it on this head.

  The midline arc, from the nasion over the top to the inion, in tenths:
  Nz, Fpz, AFz, Fz, FCz, Cz, CPz, Pz, POz, Oz, Iz.

  The coronal arc, from the left point in front of the ear over Cz to the right one, in tenths:
  LPA, T7, C5, C3, C1, Cz, C2, C4, C6, T8, RPA.

  The ring through Fpz, T7, Oz and T8. From Fpz round the left side to Oz, in tenths of that half:
  Fpz, Fp1, AF7, F7, FT7, T7, TP7, P7, PO7, O1, Oz. The right side is its mirror.

  The rows between. Each is the arc through a ring site, the midline site of its row and the ring
  site on the other side, and its sites divide each half of that arc equally: F7, F5, F3, F1, Fz.

  An arc that runs through a site placed before it (the coronal arc through Cz, the ring through
  T7, a row through its midline site) is divided on each side of that site by itself, so that the
  site is half-way along it whatever the shape of the head.

  Below the ring: F9, FT9, TP9 and P9 lie under F7, FT7, TP7 and P7, each a quarter as far again
  from Cz along the line that runs down through the site above it. T9 and T10 lie a tenth of the
  coronal arc under T7 and T8, which is where that arc begins: they are the ear points themselves.

  M1 and M2, the mastoid electrodes of a sleep recording, lie further down the line of TP9 and
  TP10: behind the lobe of the ear.

  Clear of the ears. On most heads the fractions put TP9, TP10, M1 and M2 in the crease where the
  ear joins the head, or under the ear itself, where no electrode can sit. Each of the four is
  moved straight back, level, until it is clear of the ear: onto the mastoid bone, where a
  technician puts it.

Every head the model makes has the same mesh, so the four landmarks are fixed vertices, chosen
once. Positions are in metres, in the head's own axes: +X toward the sleeper's left ear, +Y up,
+Z forward.
"""

from collections.abc import Iterator, Mapping
from dataclasses import dataclass

import numpy as np

from . import gnm

# The landmarks, as vertices of the model's mesh.
LANDMARKS: Mapping[str, int] = {
    "Nz": 12318,  # the deepest point of the midline between the brow and the bridge of the nose
    "Iz": 12442,  # low on the back of the skull, on the midline, where it turns in toward the neck
    "LPA": 4880,  # just in front of the left ear, level with the notch above the tragus
    "RPA": 11008,  # its mirror
}

# Every site, in the order the engine lists them.
NAMES = (
    *("Nz", "Fpz", "AFz", "Fz", "FCz", "Cz", "CPz", "Pz", "POz", "Oz", "Iz"),
    *("Fp1", "Fp2", "AF7", "AF3", "AF4", "AF8"),
    *("F7", "F5", "F3", "F1", "F2", "F4", "F6", "F8"),
    *("FT7", "FC5", "FC3", "FC1", "FC2", "FC4", "FC6", "FT8"),
    *("T7", "C5", "C3", "C1", "C2", "C4", "C6", "T8"),
    *("TP7", "CP5", "CP3", "CP1", "CP2", "CP4", "CP6", "TP8"),
    *("P7", "P5", "P3", "P1", "P2", "P4", "P6", "P8"),
    *("PO7", "PO3", "PO4", "PO8", "O1", "O2"),
    *("F9", "F10", "FT9", "FT10", "T9", "T10", "TP9", "TP10", "P9", "P10"),
    *("LPA", "RPA", "M1", "M2"),
)

TENTHS = tuple(tenth / 10 for tenth in range(11))
MIDLINE = ("Nz", "Fpz", "AFz", "Fz", "FCz", "Cz", "CPz", "Pz", "POz", "Oz", "Iz")
CORONAL = ("LPA", "T7", "C5", "C3", "C1", "Cz", "C2", "C4", "C6", "T8", "RPA")
RING_LEFT = ("Fpz", "Fp1", "AF7", "F7", "FT7", "T7", "TP7", "P7", "PO7", "O1", "Oz")
RING_RIGHT = ("Fpz", "Fp2", "AF8", "F8", "FT8", "T8", "TP8", "P8", "PO8", "O2", "Oz")
# Each row: the ring site on the left, what lies between it and the midline, the midline site, and the same on the right.
ROWS = (
    ("AF7", (None, "AF3", None), "AFz", (None, "AF4", None), "AF8"),
    ("F7", ("F5", "F3", "F1"), "Fz", ("F2", "F4", "F6"), "F8"),
    ("FT7", ("FC5", "FC3", "FC1"), "FCz", ("FC2", "FC4", "FC6"), "FT8"),
    ("TP7", ("CP5", "CP3", "CP1"), "CPz", ("CP2", "CP4", "CP6"), "TP8"),
    ("P7", ("P5", "P3", "P1"), "Pz", ("P2", "P4", "P6"), "P8"),
    ("PO7", (None, "PO3", None), "POz", (None, "PO4", None), "PO8"),
)
LOWER_LEFT = {3: "F9", 4: "FT9", 6: "TP9", 7: "P9"}
LOWER_RIGHT = {3: "F10", 4: "FT10", 6: "TP10", 7: "P10"}
# How far down from Cz the lower sites and the mastoids lie, against the ring site above them. On
# the engine's sphere the ring is 90 degrees from Cz, the lower sites 112.5 and the mastoids 125.
LOWER_TIMES = 112.5 / 90
MASTOID_TIMES = 125 / 90
# The sites behind the ears, and how far behind the edge of an ear's place each must be, in
# metres: about half the width of an electrode.
BEHIND_EARS = ("TP9", "TP10", "M1", "M2")
CLEAR = 0.004
# A line is taken to pass a point if it comes this near to it, in metres.
NEAR = 0.01


class NoArc(ValueError):
    """The scalp could not be cut from one point to another as asked."""


@dataclass(frozen=True)
class Arc:
    """A line over the scalp from one point to another, as the points where a plane cuts the mesh."""

    points: np.ndarray  # (N, 3), in order
    lengths: np.ndarray  # (N,) the distance along the line to each point

    @classmethod
    def through(cls, points: np.ndarray) -> "Arc":
        return cls(points, np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]))

    @property
    def length(self) -> float:
        return float(self.lengths[-1])

    def at(self, share: float) -> np.ndarray:
        """The point a share of the way along, from 0 at the start to 1 at the end."""
        wanted = min(max(share, 0.0), 1.0) * self.length
        place = int(np.searchsorted(self.lengths, wanted, side="right")) - 1
        place = min(max(place, 0), len(self.points) - 2)
        span = self.lengths[place + 1] - self.lengths[place]
        part = 0.0 if span <= 0 else (wanted - self.lengths[place]) / span
        return self.points[place] + part * (self.points[place + 1] - self.points[place])

    def share_of(self, point: np.ndarray) -> float:
        """How far along the arc the point of it nearest to `point` lies, from 0 to 1."""
        best, where = np.inf, 0.0
        for place in range(len(self.points) - 1):
            a, b = self.points[place], self.points[place + 1]
            span = b - a
            part = float(np.clip((point - a) @ span / max(span @ span, 1e-18), 0.0, 1.0))
            apart = float(np.linalg.norm(a + part * span - point))
            if apart < best:
                best, where = apart, (self.lengths[place] + part * np.linalg.norm(span)) / self.length
        return where


@dataclass(frozen=True)
class Line:
    """One line that a plane cuts in the scalp."""

    points: np.ndarray  # (N, 3), in order
    patched: np.ndarray  # (N,) true where the point lies on the patch over an ear's place
    closed: bool  # true if the last point joins the first


@dataclass(frozen=True)
class Scalp:
    """The skin of a head as triangles, with the ears taken off and the places they grew from closed over: what a tape measure lies on."""

    points: np.ndarray  # (V, 3)
    triangles: np.ndarray  # (T, 3)
    patches: int = 0  # how many of the last points are the middles of patches over the ears' places

    @classmethod
    def of(cls, head: gnm.Head, vertices: np.ndarray) -> "Scalp":
        """The scalp of a head: its outer skin, without the ears."""
        outside = head.within("skin_exterior")
        quads = head.quads[np.all(outside[head.quads], axis=1)]
        triangles = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
        return cls.without(np.asarray(vertices, dtype=np.float64), triangles, head.within("ears")[triangles].any(axis=1))

    @classmethod
    def without(cls, points: np.ndarray, triangles: np.ndarray, taken: np.ndarray) -> "Scalp":
        """A surface with some of its triangles taken off, and each hole they leave closed over.

        The rim of a hole is the edges where a triangle that is kept met one that is not. Each
        rim is closed with a fan about its middle, so that a line over the scalp passes under an
        ear as it would over the bone.
        """
        kept = triangles[~taken]
        rim: dict[int, list[int]] = {}
        for a, b in _edges(kept) & _edges(triangles[taken]):
            rim.setdefault(a, []).append(b)
            rim.setdefault(b, []).append(a)
        if any(len(joined) != 2 for joined in rim.values()):
            raise ValueError("the edge of what was taken off is not a closed line")
        middles: list[np.ndarray] = []
        fans: list[tuple[int, int, int]] = []
        seen: set[int] = set()
        for first in rim:
            if first in seen:
                continue
            loop = [first]
            seen.add(first)
            while onward := [other for other in rim[loop[-1]] if other not in seen]:
                loop.append(onward[0])
                seen.add(onward[0])
            middle = len(points) + len(middles)
            middles.append(points[loop].mean(axis=0))
            fans += [(loop[place], loop[(place + 1) % len(loop)], middle) for place in range(len(loop))]
        if not fans:
            return cls(points, kept)
        return cls(np.concatenate([points, middles]), np.concatenate([kept, np.array(fans, dtype=kept.dtype)]), len(middles))

    def arc(self, start: np.ndarray, via: np.ndarray, end: np.ndarray) -> Arc:
        """The line the plane through three points cuts in the scalp, from `start` through `via` to `end`."""
        start, via, end = (np.asarray(point, dtype=np.float64) for point in (start, via, end))
        best: tuple[float, np.ndarray] | None = None
        for line in self._cut(start, via, end):
            where = line.points
            at = [int(np.argmin(np.linalg.norm(where - point, axis=1))) for point in (start, via, end)]
            apart = max(float(np.linalg.norm(where[place] - point)) for place, point in zip(at, (start, via, end), strict=True))
            if best is not None and apart >= best[0]:
                continue
            order = _order(at[0], at[1], at[2], len(where), line.closed)
            if order is not None and len(order) >= 2:
                best = (apart, where[order])
        if best is None or best[0] > NEAR:
            raise NoArc("no line over the scalp joins the three points")
        return Arc.through(np.array([start, *best[1][1:-1], end]))

    def beyond(self, start: np.ndarray, via: np.ndarray, anchor: np.ndarray, times: float) -> np.ndarray:
        """The point reached by going from `start` through `via` and on, `times` as far as `via` is.

        The way is the line that the plane through the two points and `anchor` cuts in the scalp.
        """
        start, via, anchor = (np.asarray(point, dtype=np.float64) for point in (start, via, anchor))
        best: tuple[float, Arc, float] | None = None
        for line in self._cut(start, via, anchor):
            where = line.points
            first = int(np.argmin(np.linalg.norm(where - start, axis=1)))
            middle = int(np.argmin(np.linalg.norm(where - via, axis=1)))
            apart = max(float(np.linalg.norm(where[first] - start)), float(np.linalg.norm(where[middle] - via)))
            if first == middle or (best is not None and apart >= best[0]):
                continue
            count = len(where)
            if line.closed:
                # Round the way that reaches the middle point sooner, and on round from there.
                step = 1 if (middle - first) % count <= (first - middle) % count else -1
                order = [(first + step * k) % count for k in range(count)]
            else:
                order = list(range(first, count)) if middle > first else list(range(first, -1, -1))
            way = Arc.through(np.array([start, *where[order][1:]]))
            best = (apart, way, way.share_of(via) * way.length)
        if best is None or best[0] > NEAR:
            raise NoArc("no line over the scalp passes the two points")
        _, way, reach = best
        if times * reach > way.length:
            raise NoArc("the line over the scalp ends before the point asked for")
        return way.at(times * reach / way.length)

    def behind(self, point: np.ndarray, back: np.ndarray, level: np.ndarray, by: float) -> np.ndarray:
        """A point, moved back until it is clear of an ear.

        A point that lies on the patch over an ear's place, or less than `by` metres behind one,
        is moved along the scalp until it is `by` behind the patch's edge. The way is the line
        that the plane through the point square to `level` cuts in the scalp, taken in the
        direction of `back`. A point that is clear already is returned as it is.
        """
        point, back, level = (np.asarray(one, dtype=np.float64) for one in (point, back, level))
        along = back - level * (back @ level) / (level @ level)
        nearest: tuple[float, Line, int] | None = None
        for line in self._cut(point, point + along, point + np.cross(level, along)):
            place = int(np.argmin(np.linalg.norm(line.points - point, axis=1)))
            apart = float(np.linalg.norm(line.points[place] - point))
            if nearest is None or apart < nearest[0]:
                nearest = (apart, line, place)
        if nearest is None or nearest[0] > NEAR:
            raise NoArc("no line over the scalp passes the point")
        _, line, place = nearest
        count = len(line.points)
        # A line that closes is opened on its far side, so that the point is in the middle of it.
        order = [(place + count // 2 + step) % count for step in range(count + 1)] if line.closed else list(range(count))
        here = order.index(place)
        if (line.points[order[min(here + 1, len(order) - 1)]] - line.points[order[max(here - 1, 0)]]) @ back < 0:
            order.reverse()
        way = Arc.through(line.points[order])
        at = way.share_of(point) * way.length
        # A stretch between two cut points lies in one triangle, and that triangle is part of a
        # patch if either of the two is on one. The patch that matters is the one the point is
        # on, or is less than `by` behind.
        on_patch = line.patched[order]
        covered = on_patch[:-1] | on_patch[1:]
        edge: float | None = None
        start = 0
        while start < len(covered):
            if not covered[start]:
                start += 1
                continue
            stop = start
            while stop + 1 < len(covered) and covered[stop + 1]:
                stop += 1
            if way.lengths[start] <= at < way.lengths[stop + 1] + by:
                edge = float(way.lengths[stop + 1])
            start = stop + 1
        if edge is None:
            return point
        if edge + by > way.length:
            raise NoArc("the line over the scalp ends before it is clear of the ear")
        return way.at((edge + by) / way.length)

    def _cut(self, a: np.ndarray, b: np.ndarray, c: np.ndarray) -> list[Line]:
        """The lines the plane through three points cuts in the scalp."""
        normal = np.cross(b - a, c - a)
        size = np.linalg.norm(normal)
        if size < 1e-12:
            raise NoArc("the three points lie on one line")
        normal /= size
        side = (self.points - a) @ normal
        # A vertex that lies in the plane is taken to be just to one side of it, so that every cut goes through an edge.
        side = np.where(side == 0.0, 1e-12, side)

        # Each triangle the plane crosses is cut along a short line between two of its edges.
        below = side[self.triangles] < 0
        crossed = self.triangles[below.any(axis=1) & ~below.all(axis=1)]
        ends: dict[tuple[int, int], np.ndarray] = {}
        links: dict[tuple[int, int], list[tuple[int, int]]] = {}
        for triangle in crossed:
            cut = []
            for p, q in ((triangle[0], triangle[1]), (triangle[1], triangle[2]), (triangle[2], triangle[0])):
                if (side[p] < 0) != (side[q] < 0):
                    key = (int(min(p, q)), int(max(p, q)))
                    if key not in ends:
                        share = side[p] / (side[p] - side[q])
                        ends[key] = self.points[p] + share * (self.points[q] - self.points[p])
                    cut.append(key)
            if len(cut) == 2:
                links.setdefault(cut[0], []).append(cut[1])
                links.setdefault(cut[1], []).append(cut[0])
        if not ends:
            raise NoArc("the plane does not cut the scalp")
        # The cut is one or more lines: closed where it goes all the way round, open where it meets
        # an opening in the skin (an eye, the mouth, the foot of the neck). A point of it is on a
        # patch if the edge it lies on runs to the middle of one.
        own = len(self.points) - self.patches
        return [
            Line(np.array([ends[key] for key in line]), np.array([key[1] >= own for key in line]), closed)
            for line, closed in _lines(links)
        ]


def _edges(triangles: np.ndarray) -> set[tuple[int, int]]:
    """Every edge of some triangles, each as its two vertices with the lower first."""
    pairs = np.sort(np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]]), axis=1)
    return set(map(tuple, pairs.tolist()))


def _lines(links: Mapping[tuple[int, int], list[tuple[int, int]]]) -> Iterator[tuple[list[tuple[int, int]], bool]]:
    """The cut as lines: each a list of cut points in order, and whether it closes on itself."""
    seen: set[tuple[int, int]] = set()

    def follow(first: tuple[int, int]) -> list[tuple[int, int]]:
        line = [first]
        seen.add(first)
        while onward := [key for key in links.get(line[-1], []) if key not in seen]:
            line.append(onward[0])
            seen.add(onward[0])
        return line

    # Open lines first, each from one of its ends. What is left closes on itself.
    for key, joined in links.items():
        if len(joined) == 1 and key not in seen:
            yield follow(key), False
    for key in links:
        if key not in seen:
            yield follow(key), True


def _order(first: int, middle: int, last: int, count: int, closed: bool) -> list[int] | None:
    """The places of a line from `first` to `last` by way of `middle`, or None if they do not lie that way."""
    if closed:
        forward = [(first + step) % count for step in range((last - first) % count + 1)]
        backward = [(first - step) % count for step in range((first - last) % count + 1)]
        return forward if middle in forward else backward
    if first <= middle <= last:
        return list(range(first, last + 1))
    if first >= middle >= last:
        return list(range(first, last - 1, -1))
    return None


def landmarks_of(vertices: np.ndarray) -> dict[str, np.ndarray]:
    """Where the four landmarks are on a head, from its vertices."""
    return {name: np.asarray(vertices[index], dtype=np.float64) for name, index in LANDMARKS.items()}


def place_sites(scalp: Scalp, landmarks: Mapping[str, np.ndarray]) -> dict[str, np.ndarray]:
    """Every standard site of a head, by name, from its four landmarks."""
    nz, iz, lpa, rpa = (np.asarray(landmarks[name], dtype=np.float64) for name in ("Nz", "Iz", "LPA", "RPA"))
    sites: dict[str, np.ndarray] = {"Nz": nz, "Iz": iz, "LPA": lpa, "RPA": rpa, "T9": lpa, "T10": rpa}

    # The midline: cut by the plane through the nasion and the inion that lies as squarely across
    # the line between the ears as a plane through those two can.
    midline = scalp.arc(nz, _top(scalp, nz, iz, lpa - rpa), iz)
    for name, share in zip(MIDLINE, TENTHS, strict=True):
        sites[name] = midline.at(share)

    coronal = scalp.arc(lpa, sites["Cz"], rpa)
    for name, place in zip(CORONAL, _divide(coronal, sites["Cz"], TENTHS), strict=True):
        sites.setdefault(name, place)

    for names, side in ((RING_LEFT, "T7"), (RING_RIGHT, "T8")):
        ring = scalp.arc(sites["Fpz"], sites[side], sites["Oz"])
        for name, place in zip(names, _divide(ring, sites[side], TENTHS), strict=True):
            sites.setdefault(name, place)

    for left, left_between, middle, right_between, right in ROWS:
        row = scalp.arc(sites[left], sites[middle], sites[right])
        quarters = (1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8)
        for name, place in zip((*left_between, *right_between), _divide(row, sites[middle], quarters), strict=True):
            if name:
                sites[name] = place

    # Below the ring: on down the line that comes from Cz through each ring site, a quarter as
    # far again. On a sphere that is the ring through the nasion, the ear points and the inion.
    centre = (sites["Fpz"] + sites["Oz"] + sites["T7"] + sites["T8"]) / 4
    for names, ring_names in ((LOWER_LEFT, RING_LEFT), (LOWER_RIGHT, RING_RIGHT)):
        for tenth, name in names.items():
            sites[name] = scalp.beyond(sites["Cz"], sites[ring_names[tenth]], centre, LOWER_TIMES)
    # The mastoids: further down the same line as TP9 and TP10, behind the lobe of the ear.
    sites["M1"] = scalp.beyond(sites["Cz"], sites["TP7"], centre, MASTOID_TIMES)
    sites["M2"] = scalp.beyond(sites["Cz"], sites["TP8"], centre, MASTOID_TIMES)

    # Clear of the ears: straight back, level with the ear points and the inion.
    back = iz - (lpa + rpa) / 2
    level = np.cross(rpa - lpa, iz - lpa)
    for name in BEHIND_EARS:
        sites[name] = scalp.behind(sites[name], back, level, CLEAR)
    return {name: sites[name] for name in NAMES}


def _divide(arc: Arc, middle: np.ndarray, shares: tuple[float, ...]) -> list[np.ndarray]:
    """The points at some shares of an arc, counting `middle` as half-way along it: each side of the middle is divided by itself."""
    half = arc.share_of(middle)
    return [arc.at(2 * share * half if share <= 0.5 else half + (2 * share - 1) * (1 - half)) for share in shares]


def _top(scalp: Scalp, front: np.ndarray, back: np.ndarray, across: np.ndarray) -> np.ndarray:
    """The highest point of the line that the midline plane cuts in the scalp.

    The plane passes through `front` and `back`. Of all such planes it is the one most nearly
    square to `across`, the way from one ear to the other.
    """
    along = back - front
    square = across - along * (across @ along) / (along @ along)
    up = np.cross(square, along)
    up /= np.linalg.norm(up)
    cut = np.concatenate([line.points for line in scalp._cut(front, front + up, back)])
    return cut[int(np.argmax(cut @ up))]


def circumference(scalp: Scalp, sites: Mapping[str, np.ndarray]) -> float:
    """The distance round the head through Fpz, T7, Oz and T8, in metres."""
    left = scalp.arc(sites["Fpz"], sites["T7"], sites["Oz"])
    right = scalp.arc(sites["Fpz"], sites["T8"], sites["Oz"])
    return left.length + right.length


@dataclass(frozen=True)
class Frame:
    """A head's own measure: where every site is on it, and the three lengths a technician takes with a tape. Metres."""

    sites: Mapping[str, np.ndarray]
    circumference: float  # round the head through Fpz, T7, Oz and T8
    nasion_to_inion: float  # over the top, along the midline
    ear_to_ear: float  # over the top, from one point in front of an ear to the other

    def notes(self) -> dict[str, object]:
        """The frame as plain numbers and names, to be written into the head's file."""
        return {
            "sites": {name: [float(value) for value in place] for name, place in self.sites.items()},
            "circumference": self.circumference,
            "nasionToInion": self.nasion_to_inion,
            "earToEar": self.ear_to_ear,
        }


def measure(head: gnm.Head, vertices: np.ndarray) -> Frame:
    """The frame of a head, from its vertices at rest with a neutral face."""
    scalp = Scalp.of(head, vertices)
    sites = place_sites(scalp, landmarks_of(vertices))
    return Frame(
        sites=sites,
        circumference=circumference(scalp, sites),
        nasion_to_inion=scalp.arc(sites["Nz"], sites["Cz"], sites["Iz"]).length,
        ear_to_ear=scalp.arc(sites["LPA"], sites["Cz"], sites["RPA"]).length,
    )
