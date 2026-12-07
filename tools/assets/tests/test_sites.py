"""The electrode sites on a head.

The construction is tried first on a ball, where the place of every site is known: it is where
the engine puts it on its sphere. Then on heads of the model, where what can be checked is that
each arc is divided as the 10-20 system divides it. Those need the model's file in the cache.
"""

import json
import re
from pathlib import Path

import numpy as np
import pytest

from remulator_assets import sites
from remulator_assets.sites import NoArc, Scalp

# A head 57.6 cm round, as a ball.
RADIUS = 0.576 / (2 * np.pi)
# On the engine's sphere the nasion, the inion and the ear points are this far from the vertex, in degrees.
NASION = 112.5
MASTOID = 125.0
ENGINE_SITES = Path(__file__).resolve().parents[3] / "packages" / "engine" / "src" / "head" / "sites.ts"


def at(polar: float, azimuth: float) -> np.ndarray:
    """A direction from two angles in degrees: from the vertex, and round from the front toward the left ear."""
    polar, azimuth = np.radians(polar), np.radians(azimuth)
    return np.array([np.sin(polar) * np.sin(azimuth), np.cos(polar), np.sin(polar) * np.cos(azimuth)])


def ball(depth: int = 5) -> tuple[np.ndarray, np.ndarray]:
    """A ball of triangles: the twenty faces of an icosahedron, each split in four `depth` times over."""
    golden = (1 + 5**0.5) / 2
    points = [(-1, golden, 0), (1, golden, 0), (-1, -golden, 0), (1, -golden, 0), (0, -1, golden), (0, 1, golden)]
    points += [(0, -1, -golden), (0, 1, -golden), (golden, 0, -1), (golden, 0, 1), (-golden, 0, -1), (-golden, 0, 1)]
    points = [np.array(point) / np.linalg.norm(point) for point in points]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8)]
    faces += [(3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(depth):
        between: dict[tuple[int, int], int] = {}

        def middle(a: int, b: int, between: dict[tuple[int, int], int] = between) -> int:
            key = (min(a, b), max(a, b))
            if key not in between:
                point = points[a] + points[b]
                points.append(point / np.linalg.norm(point))
                between[key] = len(points) - 1
            return between[key]

        split = []
        for a, b, c in faces:
            ab, bc, ca = middle(a, b), middle(b, c), middle(c, a)
            split += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        faces = split
    return RADIUS * np.array(points), np.array(faces)


@pytest.fixture(scope="module")
def whole() -> Scalp:
    return Scalp(*ball())


@pytest.fixture(scope="module")
def with_an_ear() -> Scalp:
    """The ball with a round place taken off its left side, 20 degrees across each way, and closed over."""
    points, triangles = ball()
    near = points @ at(90, 90) > RADIUS * np.cos(np.radians(20))
    return Scalp.without(points, triangles, near[triangles].all(axis=1))


def azimuth_of(point: np.ndarray) -> float:
    return float(np.degrees(np.arctan2(point[0], point[2])))


# ---------------------------------------------------------------- arcs


def test_an_arc_over_a_ball_is_as_long_as_the_angle_it_spans(whole):
    over = whole.arc(RADIUS * at(90, 0), RADIUS * at(0, 0), RADIUS * at(90, 180))
    assert over.length == pytest.approx(np.pi * RADIUS, rel=3e-4)
    assert np.linalg.norm(over.at(0.5) - RADIUS * at(0, 0)) < 5e-5
    assert np.linalg.norm(over.at(0.25) - RADIUS * at(45, 0)) < 5e-5
    assert over.share_of(RADIUS * at(45, 180)) == pytest.approx(0.75, abs=3e-4)
    # The long way round is taken when the point to pass lies that way.
    under = whole.arc(RADIUS * at(90, 0), RADIUS * at(180, 0), RADIUS * at(90, 180))
    assert under.length == pytest.approx(np.pi * RADIUS, rel=3e-4)
    assert under.at(0.5)[1] < -0.99 * RADIUS


def test_an_arc_need_not_be_part_of_a_great_circle(whole):
    # Three points at one height: the circle through them is level, and smaller than the ball.
    start, via, end = (RADIUS * at(60, azimuth) for azimuth in (20, 90, 160))
    arc = whole.arc(start, via, end)
    assert arc.length == pytest.approx(RADIUS * np.sin(np.radians(60)) * np.radians(140), rel=3e-4)
    assert np.abs(arc.points[:, 1] - RADIUS * np.cos(np.radians(60))).max() < 5e-5


def test_going_on_past_a_point_keeps_to_the_same_line(whole):
    centre = np.zeros(3)
    reached = whole.beyond(RADIUS * at(0, 0), RADIUS * at(90, 72), centre, 1.25)
    assert np.linalg.norm(reached - RADIUS * at(112.5, 72)) < 5e-5
    with pytest.raises(NoArc, match="one line"):
        whole.beyond(RADIUS * at(0, 0), centre, RADIUS * at(180, 0), 1.25)


def test_no_arc_crosses_an_opening():
    points, triangles = ball()
    top = points[:, 1] > RADIUS * np.cos(np.radians(15))
    open_topped = Scalp(points, triangles[~top[triangles].any(axis=1)])
    with pytest.raises(NoArc, match="joins"):
        open_topped.arc(RADIUS * at(90, 0), RADIUS * at(30, 0), RADIUS * at(90, 180))
    # Round the side there is nothing in the way.
    level = open_topped.arc(RADIUS * at(90, 0), RADIUS * at(90, 90), RADIUS * at(90, 180))
    assert level.length == pytest.approx(np.pi * RADIUS, rel=3e-4)
    with pytest.raises(NoArc, match="does not cut"):
        open_topped.arc(2 * RADIUS * at(10, 0), 2 * RADIUS * at(10, 120), 2 * RADIUS * at(10, 240))


# ---------------------------------------------------------------- the sites on a ball


def _along_row(side: np.ndarray, middle: np.ndarray, share: float) -> np.ndarray:
    """The point a share of the way from `side` to `middle`, on the circle through them and the mirror of `side`."""
    mirror = side * np.array([-1.0, 1.0, 1.0])
    normal = np.cross(mirror - side, middle - side)
    normal /= np.linalg.norm(normal)
    centre = normal * (normal @ side)
    from_side, from_middle = side - centre, middle - centre
    angle = np.arccos(from_side @ from_middle / (from_side @ from_side))
    point = centre + (np.sin((1 - share) * angle) * from_side + np.sin(share * angle) * from_middle) / np.sin(angle)
    return point / np.linalg.norm(point)


def engine_sites() -> dict[str, np.ndarray]:
    """Every site as a direction on a sphere, built from angles as the engine builds it."""
    tenth = NASION / 5
    found: dict[str, np.ndarray] = {}

    def pair(name: str, left: np.ndarray) -> None:
        digits = re.search(r"\d+$", name)
        other = "RPA" if name == "LPA" else name[: digits.start()] + str(int(digits.group()) + 1)
        found[name], found[other] = left, left * np.array([-1.0, 1.0, 1.0])

    midline = dict(zip(sites.MIDLINE, range(5, -6, -1), strict=True))
    for name, tenths in midline.items():
        found[name] = at(abs(tenths) * tenth, 0 if tenths >= 0 else 180)
    ring = {"Fp1": 18, "AF7": 36, "F7": 54, "FT7": 72, "T7": 90, "TP7": 108, "P7": 126, "PO7": 144, "O1": 162}
    for name, azimuth in ring.items():
        pair(name, at(4 * tenth, azimuth))
    for name, azimuth in {"F9": 54, "FT9": 72, "T9": 90, "TP9": 108, "P9": 126, "LPA": 90}.items():
        pair(name, at(NASION, azimuth))
    rows = (
        ("AF7", "AFz", (("AF3", 0.5),)),
        ("F7", "Fz", (("F5", 0.25), ("F3", 0.5), ("F1", 0.75))),
        ("FT7", "FCz", (("FC5", 0.25), ("FC3", 0.5), ("FC1", 0.75))),
        ("T7", "Cz", (("C5", 0.25), ("C3", 0.5), ("C1", 0.75))),
        ("TP7", "CPz", (("CP5", 0.25), ("CP3", 0.5), ("CP1", 0.75))),
        ("P7", "Pz", (("P5", 0.25), ("P3", 0.5), ("P1", 0.75))),
        ("PO7", "POz", (("PO3", 0.5),)),
    )
    for side, middle, between in rows:
        for name, share in between:
            pair(name, _along_row(found[side], found[middle], share))
    pair("M1", at(MASTOID, 108))
    return found


def test_the_sites_are_the_engines_name_for_name_and_in_its_order():
    listed = re.search(r"SITE_NAMES = \[(.*?)\] as const", ENGINE_SITES.read_text(encoding="utf-8"), re.DOTALL)
    assert listed is not None
    assert tuple(re.findall(r"'(\w+)'", listed.group(1))) == sites.NAMES
    assert len(set(sites.NAMES)) == len(sites.NAMES) == 77


def test_on_a_ball_every_site_is_where_the_engine_puts_it(whole):
    wanted = engine_sites()
    marks = {name: RADIUS * wanted[name] for name in ("Nz", "Iz", "LPA", "RPA")}
    placed = sites.place_sites(whole, marks)
    assert tuple(placed) == sites.NAMES
    apart = {name: float(np.linalg.norm(placed[name] - RADIUS * wanted[name])) for name in sites.NAMES}
    worst = max(apart, key=apart.get)
    # Within a fifth of a millimetre, on a ball of flat triangles a few millimetres across.
    assert apart[worst] < 2e-4, (worst, apart[worst])
    assert sites.circumference(whole, placed) == pytest.approx(2 * np.pi * RADIUS, rel=3e-4)


def test_the_landmarks_decide_the_sites_and_nothing_else_does(whole):
    wanted = engine_sites()
    marks = {name: RADIUS * wanted[name] for name in ("Nz", "Iz", "LPA", "RPA")}
    again = sites.place_sites(whole, dict(reversed(marks.items())))
    first = sites.place_sites(whole, marks)
    assert all(np.array_equal(first[name], again[name]) for name in sites.NAMES)
    # A nasion and an inion set higher bring the whole midline up with them.
    higher = {**marks, "Nz": RADIUS * at(100, 0), "Iz": RADIUS * at(100, 180)}
    assert sites.place_sites(whole, higher)["Fpz"][1] > first["Fpz"][1] + 0.005


# ---------------------------------------------------------------- clear of an ear


def test_a_place_taken_off_is_closed_over_and_a_line_passes_it(with_an_ear):
    assert with_an_ear.patches == 1
    # The middle of the patch lies under where the ball's skin was.
    assert np.linalg.norm(with_an_ear.points[-1]) < RADIUS * np.cos(np.radians(15))
    across = with_an_ear.arc(RADIUS * at(90, 0), RADIUS * at(90, 60), RADIUS * at(90, 180))
    # Straight over the patch is a little shorter than round the ball.
    assert 0.99 * np.pi * RADIUS < across.length < 0.999 * np.pi * RADIUS


def test_a_surface_must_part_cleanly_from_what_is_taken_off():
    points, triangles = ball(2)
    # Two triangles that meet only at a corner leave a rim that crosses itself there.
    corner = int(triangles[0][0])
    around = np.flatnonzero((triangles == corner).any(axis=1))
    taken = np.zeros(len(triangles), dtype=bool)
    shares_no_edge = next(t for t in around[1:] if len(set(triangles[around[0]]) & set(triangles[t])) == 1)
    taken[[around[0], shares_no_edge]] = True
    with pytest.raises(ValueError, match="closed line"):
        Scalp.without(points, triangles, taken)


def test_a_site_under_an_ear_is_moved_back_clear_of_it(with_an_ear):
    back, level, by = np.array([0.0, 0.0, -1.0]), np.array([0.0, 1.0, 0.0]), 0.004
    round_the_side = with_an_ear.arc(RADIUS * at(90, 0), RADIUS * at(90, 60), RADIUS * at(90, 180))
    under = round_the_side.at(95 / 180)
    assert np.linalg.norm(under) < RADIUS - 0.001  # on the patch, inside the ball
    moved = with_an_ear.behind(under, back, level, by)
    # Level, on the ball's own skin, and 4 mm behind an edge that lies a little inside 20 degrees.
    assert abs(moved[1]) < 1e-6
    assert np.linalg.norm(moved) > RADIUS - 5e-5
    edge = azimuth_of(moved) - np.degrees(by / RADIUS)
    assert 107 < edge <= 110.01
    # A site less than 4 mm behind the edge is moved to the same place, and one further back is left alone.
    close = RADIUS * at(90, edge + np.degrees(0.001 / RADIUS))
    assert np.linalg.norm(with_an_ear.behind(close, back, level, by) - moved) < 5e-5
    clear = RADIUS * at(90, 130)
    assert np.array_equal(with_an_ear.behind(clear, back, level, by), clear)
    # So is one in front of the ear: only what the ear covers, or crowds from the front, is moved.
    front = RADIUS * at(90, 50)
    assert np.array_equal(with_an_ear.behind(front, back, level, by), front)
    # Moved once, it stays.
    assert np.linalg.norm(with_an_ear.behind(moved, back, level, by) - moved) < 1e-6


def test_a_ball_with_no_ears_moves_nothing(whole):
    point = RADIUS * at(100, 108)
    assert np.array_equal(whole.behind(point, np.array([0.0, 0.0, -1.0]), np.array([0.0, 1.0, 0.0]), 0.004), point)


# ---------------------------------------------------------------- heads of the model


@pytest.fixture(scope="module")
def heads(head, sampler) -> list[tuple[str, np.ndarray, Scalp, dict[str, np.ndarray]]]:
    """The model's middle head and three that the sampler draws, each with its scalp and its sites."""
    steer = np.full(sampler.traits, 1 / sampler.traits)
    shapes = [("the middle head", head.shape())] + [(f"seed {seed}", head.shape(sampler.identity(seed, steer))) for seed in (1, 2, 3)]
    out = []
    for label, vertices in shapes:
        scalp = Scalp.of(head, vertices)
        out.append((label, vertices, scalp, sites.place_sites(scalp, sites.landmarks_of(vertices))))
    return out


def _split(arc: sites.Arc, middle: np.ndarray, point: np.ndarray) -> float:
    """How far along an arc a point is, counting `middle` as half-way: each side of the middle measured by itself."""
    half, share = arc.share_of(middle), arc.share_of(point)
    return share / (2 * half) if share <= half else 0.5 + (share - half) / (2 * (1 - half))


def _off(arc: sites.Arc, point: np.ndarray) -> float:
    return float(np.linalg.norm(arc.at(arc.share_of(point)) - point))


def test_the_arcs_of_a_head_are_divided_as_the_10_20_system_divides_them(heads):
    for label, _, scalp, placed in heads:
        # Nasion to inion over the top: 10, 20, 20, 20, 20 and 10 hundredths.
        midline = scalp.arc(placed["Nz"], placed["Cz"], placed["Iz"])
        for name, share in zip(("Fpz", "Fz", "Cz", "Pz", "Oz"), (0.1, 0.3, 0.5, 0.7, 0.9), strict=True):
            assert midline.share_of(placed[name]) == pytest.approx(share, abs=2e-3), (label, name)
            assert _off(midline, placed[name]) < 3e-4, (label, name)
        # Ear to ear over Cz: the same on each side of Cz.
        coronal = scalp.arc(placed["LPA"], placed["Cz"], placed["RPA"])
        for name, share in zip(("T7", "C3", "C4", "T8"), (0.1, 0.3, 0.7, 0.9), strict=True):
            assert _split(coronal, placed["Cz"], placed[name]) == pytest.approx(share, abs=2e-3), (label, name)
            assert _off(coronal, placed[name]) < 3e-4, (label, name)
        # Cz is within a hundredth of half-way from ear to ear by the tape as well.
        assert coronal.share_of(placed["Cz"]) == pytest.approx(0.5, abs=0.01), label
        # Round each side from Fpz to Oz, through T7 or T8.
        for side, names in (("T7", ("Fp1", "F7", "P7", "O1")), ("T8", ("Fp2", "F8", "P8", "O2"))):
            ring = scalp.arc(placed["Fpz"], placed[side], placed["Oz"])
            for name, share in zip(names, (0.1, 0.3, 0.7, 0.9), strict=True):
                assert _split(ring, placed[side], placed[name]) == pytest.approx(share, abs=2e-3), (label, name)
                assert _off(ring, placed[name]) < 3e-4, (label, name)
        # Between the ring and the midline: F3 half-way from F7 to Fz, and so on.
        for left, middle, right, between in (("F7", "Fz", "F8", ("F3", "F4")), ("P7", "Pz", "P8", ("P3", "P4"))):
            row = scalp.arc(placed[left], placed[middle], placed[right])
            for name, share in zip(between, (0.25, 0.75), strict=True):
                assert _split(row, placed[middle], placed[name]) == pytest.approx(share, abs=2e-3), (label, name)
                assert _off(row, placed[name]) < 3e-4, (label, name)


def test_neighbours_along_an_arc_are_evenly_spaced_by_a_ruler_too(heads):
    """Straight-line distances owe nothing to how an arc is measured: a wrong fraction would show in them."""

    def spread(placed: dict[str, np.ndarray], names: tuple[str, ...]) -> float:
        steps = [np.linalg.norm(placed[a] - placed[b]) for a, b in zip(names[:-1], names[1:], strict=True)]
        return max(steps) / min(steps)

    for label, _, _, placed in heads:
        assert spread(placed, sites.MIDLINE) < 1.06, label
        assert spread(placed, sites.CORONAL) < 1.05, label
        for ring in (sites.RING_LEFT, sites.RING_RIGHT):
            # Each quarter of the ring by itself: the quarters meet at T7 and T8, which the ears decide.
            assert spread(placed, ring[:6]) < 1.04 and spread(placed, ring[5:]) < 1.04, label
        assert spread(placed, ("F7", "F5", "F3", "F1", "Fz", "F2", "F4", "F6", "F8")) < 1.04, label
        assert spread(placed, ("P7", "P5", "P3", "P1", "Pz", "P2", "P4", "P6", "P8")) < 1.04, label


def _apart(point: np.ndarray, points: np.ndarray, triangles: np.ndarray) -> float:
    """The distance from a point to the nearest of some triangles."""
    a, b, c = (points[triangles[:, corner]] for corner in range(3))
    ab, ac, ap = b - a, c - a, point - a
    d1, d2 = (ab * ap).sum(1), (ac * ap).sum(1)
    d3, d4 = (ab * (point - b)).sum(1), (ac * (point - b)).sum(1)
    d5, d6 = (ab * (point - c)).sum(1), (ac * (point - c)).sum(1)
    va, vb, vc = d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2
    with np.errstate(divide="ignore", invalid="ignore"):
        inside = a + ab * (vb / (va + vb + vc))[:, None] + ac * (vc / (va + vb + vc))[:, None]
        on_ab = a + ab * (d1 / (d1 - d3))[:, None]
        on_ac = a + ac * (d2 / (d2 - d6))[:, None]
        on_bc = b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)))[:, None]
    nearest = inside
    for where, value in (
        ((va <= 0) & (d4 - d3 >= 0) & (d5 - d6 >= 0), on_bc),
        ((vb <= 0) & (d2 >= 0) & (d6 <= 0), on_ac),
        ((vc <= 0) & (d1 >= 0) & (d3 <= 0), on_ab),
        ((d6 >= 0) & (d5 <= d6), c),
        ((d3 >= 0) & (d4 <= d3), b),
        ((d1 <= 0) & (d2 <= 0), a),
    ):
        nearest = np.where(where[:, None], value, nearest)
    return float(np.linalg.norm(nearest - point, axis=1).min())


def test_every_site_lies_on_the_skin_and_the_four_behind_the_ears_are_clear_of_them(heads):
    for label, vertices, scalp, placed in heads:
        on_patch = (scalp.triangles >= len(vertices)).any(axis=1)
        skin, patches = scalp.triangles[~on_patch], scalp.triangles[on_patch]
        for name, place in placed.items():
            assert _apart(place, scalp.points, skin) < 1e-5, (label, name)
        for name in sites.BEHIND_EARS:
            assert _apart(placed[name], scalp.points, patches) > 0.002, (label, name)
        # T9 and T10 are the ear points themselves.
        assert np.array_equal(placed["T9"], placed["LPA"]) and np.array_equal(placed["T10"], placed["RPA"]), label
        for upper, lower, ear in (("TP9", "M1", "LPA"), ("TP10", "M2", "RPA")):
            # Behind the ear point, on the mastoid: M1 about 2 cm under TP9.
            assert 0.03 < placed[ear][2] - placed[upper][2] < 0.06, (label, upper)
            assert 0.015 < placed[upper][1] - placed[lower][1] < 0.025, (label, lower)
            assert placed[lower][2] < placed[ear][2] - 0.025, (label, lower)


def test_the_landmarks_are_where_their_names_say_on_every_head(head, heads):
    ears = {"LPA": head.within("ears") & (head.vertices[:, 0] > 0), "RPA": head.within("ears") & (head.vertices[:, 0] < 0)}
    eyes = head.within("eyes")
    for label, vertices, _, placed in heads:
        nasion, inion = placed["Nz"], placed["Iz"]
        # On the midline, front and back, the nasion about level with the eyes and the inion below it.
        assert abs(nasion[0]) < 0.003 and abs(inion[0]) < 0.003, label
        assert nasion[2] > 0.08 and inion[2] < -0.04, label
        assert abs(nasion[1] - vertices[eyes][:, 1].mean()) < 0.012, label
        assert inion[1] < nasion[1], label
        for name, ear in ears.items():
            # Just in front of its ear, between the ear's top and its lobe.
            front = vertices[ear][:, 2].max()
            assert front < placed[name][2] < front + 0.01, (label, name)
            assert vertices[ear][:, 1].min() < placed[name][1] < vertices[ear][:, 1].max(), (label, name)
        assert placed["LPA"][0] > 0.05 and placed["RPA"][0] < -0.05, label


def test_a_head_measures_as_heads_do(head, heads):
    for label, vertices, _, _ in heads:
        frame = sites.measure(head, vertices)
        assert 0.52 < frame.circumference < 0.64, label
        for length in (frame.nasion_to_inion, frame.ear_to_ear):
            assert 0.56 < length / frame.circumference < 0.66, label


def test_the_middle_head_is_the_same_on_both_sides(heads):
    _, _, _, placed = heads[0]
    for name, place in placed.items():
        digits = re.search(r"\d+$", name)
        if name == "LPA" or (digits and int(digits.group()) % 2 == 1):
            other = "RPA" if name == "LPA" else name[: digits.start()] + str(int(digits.group()) + 1)
            assert np.linalg.norm(place * [-1, 1, 1] - placed[other]) < 5e-4, name
        elif not digits and name != "RPA":
            assert abs(place[0]) < 2e-4, name


def test_a_frame_is_written_as_plain_numbers(head):
    frame = sites.measure(head, head.shape())
    notes = json.loads(json.dumps(frame.notes()))
    assert tuple(notes["sites"]) == sites.NAMES
    assert all(len(place) == 3 for place in notes["sites"].values())
    assert notes["circumference"] == frame.circumference > notes["nasionToInion"] > 0.3
    assert notes["earToEar"] == frame.ear_to_ear
