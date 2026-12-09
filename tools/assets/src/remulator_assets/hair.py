"""Where hair grows on a head: the scalp inside its hairline, and the brows. Made by rule, as a picture.

How long a sleeper's hair is, how thick and of what kind is the sleeper's own, and can be changed
by whoever is looking. Where hair can grow at all is the head's, and is worked out here once for
each head: a picture on the skin's square of texture whose red says how much of a full head of
hair grows at each texel, and whose green says the same of the brows.

The hairline is drawn through the head's own electrode sites, as seen from the middle of the
head: so far round from the front, so far above the ring of sites. The engine holds some sites to
be on bare skin in everyone (the forehead, in front of the ears and behind them), some to be at
the hairline, and the rest to be under hair. The line is laid so that this is true of the head
that is drawn.

Numbers here were set by eye against pictures of the head, within what the sites allow.
"""

from dataclasses import dataclass

import numpy as np

from . import gnm, noise
from .sites import Frame
from .uvspace import Layout

# The hairline of the left side, from the middle of the forehead round to the nape: at each point
# a site, how many degrees further round from the front than the site, and how many degrees
# higher. The right side is its mirror image.
LINE: tuple[tuple[str, float, float], ...] = (
    ("AFz", 0.0, -2.0),  # the middle of the forehead: just under the site
    ("AF3", 0.0, -2.0),
    ("AF7", 2.0, 12.5),  # over the temple, well above the site
    ("F7", 0.0, 0.0),  # and down through it, in front of the ear
    ("F9", 12.0, 7.5),
    ("FT9", 5.5, 2.5),  # the foot of the sideburn, just above the bare site there
    ("T9", -5.5, 7.0),
    ("T9", 2.5, 17.0),  # up in front of the ear and over its top
    ("TP7", -10.0, -4.7),
    ("TP9", -7.5, 12.0),
    ("TP9", 0.0, 6.0),  # behind the ear, above the bare site on the bone there
    ("P9", 0.0, -5.7),  # then steeply down the neck
    ("P9", 17.0, -11.7),
    ("Iz", 0.0, -24.3),  # the nape
)
# Over how many degrees the hair comes in at its line, and how far the line wanders, in degrees and in metres along it.
SOFT = 2.5
WANDER = 1.6
WANDER_EVERY = 0.012
# A brow, from the eye's joint: how far toward the nose it begins and how far out it ends, how high
# it lies at its start, its top and its end, and how thick it is at its start and its end. Metres.
BROW_FROM, BROW_TO = -0.023, 0.026
BROW_HIGH = (0.0165, 0.0215, 0.0155)
BROW_THICK = (0.0055, 0.0028)
# How thick a brow is by the sleeper's sex, against the thickest: a woman's is the finer.
BROW_FULL = {"female": 0.68, "male": 1.0}


@dataclass(frozen=True)
class Seen:
    """A head as seen from its middle: where that is, and which way is front, left and up."""

    centre: np.ndarray
    front: np.ndarray
    left: np.ndarray
    up: np.ndarray

    def of(self, points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """For points: degrees round from the front toward the left, and degrees above the ring of sites."""
        away = points - self.centre
        far = np.maximum(np.linalg.norm(away, axis=-1), 1e-12)
        return np.degrees(np.arctan2(away @ self.left, away @ self.front)), np.degrees(np.arcsin(np.clip(away @ self.up / far, -1.0, 1.0)))


def seen_from(frame: Frame) -> Seen:
    """The middle of a head's ring of sites, and its axes: front toward Fpz, left toward T7, up square to both."""
    at = frame.sites
    centre = (at["Fpz"] + at["Oz"] + at["T7"] + at["T8"]) / 4
    front = at["Fpz"] - at["Oz"]
    front = front / np.linalg.norm(front)
    left = at["T7"] - at["T8"]
    left = left - (left @ front) * front
    left = left / np.linalg.norm(left)
    return Seen(centre, front, left, np.cross(front, left))


def line_of(frame: Frame) -> tuple[np.ndarray, np.ndarray]:
    """The hairline of a head's left side: degrees round from the front, rising, and degrees above the ring at each."""
    seen = seen_from(frame)
    rounds, aboves = [], []
    for site, further, higher in LINE:
        round_, above = seen.of(frame.sites[site][None])
        # The middle sites are at the front or at the back, and not a hair's breadth to either side.
        rounds.append((0.0 if site == "AFz" else 180.0 if site == "Iz" else float(round_[0])) + further)
        aboves.append(float(above[0]) + higher)
    if any(later <= earlier for earlier, later in zip(rounds, rounds[1:], strict=False)):
        raise ValueError("the sites of this head do not lie in order round it: no hairline can be drawn through them")
    return np.array(rounds), np.array(aboves)


def scalp(points: np.ndarray, frame: Frame, seed: int) -> np.ndarray:
    """How much of a full head of hair grows at points of the skin: 0 below the hairline, 1 well inside it. (N,)."""
    seen = seen_from(frame)
    rounds, aboves = line_of(frame)
    round_, above = seen.of(points)
    line = np.interp(np.abs(round_), rounds, aboves)
    # The line is rounded where it turns: the mean of itself a little to either side.
    for aside in (-3.0, 3.0):
        line = line + np.interp(np.clip(np.abs(round_) + aside, 0.0, 180.0), rounds, aboves)
    line = line / 3
    # No hairline is ruled: it wanders by a degree or two, differently on each side.
    wander = WANDER * noise.fractal(points, WANDER_EVERY, seed + 40, layers=3)
    over = (above - line + wander) / SOFT
    grown = np.clip(over * 0.5 + 0.5, 0.0, 1.0)
    return grown * grown * (3 - 2 * grown)


def brows(points: np.ndarray, joints: np.ndarray, joint_names: tuple[str, ...], seed: int, full: float = 1.0) -> np.ndarray:
    """How much of a brow grows at points of the skin: 1 along the middle of each brow, 0 away from it. (N,).

    `full` is how thick the brow is against the thickest, from its lower edge to its upper.
    """
    out = np.zeros(len(points))
    for side, sign in (("left", 1.0), ("right", -1.0)):
        eye = joints[joint_names.index(f"{side}_eye")]
        across = (points[:, 0] - eye[0]) * sign
        along = np.clip((across - BROW_FROM) / (BROW_TO - BROW_FROM), 0.0, 1.0)
        # An arch: up from the nose's side to its top two thirds of the way along, then down to its end.
        high = np.where(
            along < 0.66,
            BROW_HIGH[0] + (BROW_HIGH[1] - BROW_HIGH[0]) * np.sin(along / 0.66 * np.pi / 2),
            BROW_HIGH[2] + (BROW_HIGH[1] - BROW_HIGH[2]) * np.cos((along - 0.66) / 0.34 * np.pi / 2),
        )
        thick = (BROW_THICK[0] + (BROW_THICK[1] - BROW_THICK[0]) * along) * full
        off = np.abs(points[:, 1] - eye[1] - high) / thick
        ends = np.clip((across - BROW_FROM) / 0.004, 0.0, 1.0) * np.clip((BROW_TO - across) / 0.006, 0.0, 1.0)
        # Only on the front of the head: the same heights are met again at the back of it.
        grown = np.clip(1.6 - 1.6 * off, 0.0, 1.0) * ends * (points[:, 2] > eye[2] - 0.03)
        ragged = 0.75 + 0.5 * noise.smooth(points, 0.0009, seed + 41 + (side == "right"))
        out = np.maximum(out, np.clip(grown * ragged, 0.0, 1.0))
    return out


def picture(
    head: gnm.Head, rest: np.ndarray, joints: np.ndarray, frame: Frame, layout: Layout, seed: int, brow: float = 1.0
) -> np.ndarray:
    """Where hair grows on a head, texel by texel of the skin's square: (N, N, 3) 8-bit. Row 0 is the top.

    Red is the scalp's hair and green the brows', each from none to all of it. Blue is not used.
    `brow` is how thick the brows are against the thickest.
    """
    rest = np.asarray(rest, dtype=np.float64)
    covered = layout.covered
    places = layout.of(rest)[covered]
    # Nothing grows on an ear, in a nostril, in the mouth or on a lid's lining.
    bare = np.maximum(head.group("ears"), 1.0 - head.group("skin_exterior"))
    skin = 1.0 - layout.of(bare.astype(np.float64))[covered]
    grown = np.zeros((layout.size, layout.size, 3))
    grown[covered, 0] = scalp(places, frame, seed) * skin
    grown[covered, 1] = brows(places, np.asarray(joints, dtype=np.float64), head.joint_names, seed, brow) * skin
    return np.round(np.clip(layout.spread(grown), 0.0, 1.0) * 255).astype(np.uint8)


def at_sites(frame: Frame, seed: int) -> dict[str, float]:
    """How much of a full head of hair grows at each site of a head, from 0 to 1."""
    names = list(frame.sites)
    grown = scalp(np.stack([frame.sites[name] for name in names]), frame, seed)
    return {name: round(float(one), 3) for name, one in zip(names, grown, strict=True)}
