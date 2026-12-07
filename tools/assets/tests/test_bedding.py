"""A sleeper's bed things: the duvet over the sleeper and the pillow under the head, for each way of lying."""

import numpy as np
import pytest

from remulator_assets import bedding
from remulator_assets.bedding import CELL, EDGE, FLAT, FLOOR, FULL, LIP, LONG, MATTRESS, PLUMP, SEAM, SEEN_CELL, SQUARE, THIN, TUCK, UNDER, WIDE, Field

LEFT, RIGHT, HEAD, FOOT = MATTRESS
# A cloth's points across the bed and along it, and how many of them make one stitched square.
COLUMNS = int(round(WIDE / CELL)) + 1
ROWS = int(round(LONG / CELL)) + 1
TO_A_SQUARE = int(round(SQUARE / CELL))


def flat(rows: int = 3) -> Field:
    """A cloth's field over a bed with no one in it."""
    across = bedding._grid(LEFT, RIGHT, CELL)
    return Field(across, EDGE + CELL * np.arange(rows), np.full((rows, len(across)), THIN))


def length_of(row: np.ndarray) -> float:
    return float(np.linalg.norm(np.diff(row, axis=0), axis=1).sum())


def test_points_are_spread_all_over_a_quad_with_its_corners_among_them():
    corners = np.array([[0.0, 0.0, 0.0], [2.0, 0.0, 0.0], [2.0, 1.0, 4.0], [0.0, 1.0, 4.0]])
    points = bedding.spread(corners, np.array([[0, 1, 2, 3]]), 3)
    assert points.shape == (9, 3)
    for corner in (*corners, [1.0, 0.5, 2.0]):
        assert np.abs(points - corner).sum(axis=1).min() < 1e-12
    assert bedding.spread(corners, np.array([[0, 1, 2, 3], [3, 2, 1, 0]]), 6).shape == (72, 3)


def test_a_field_says_how_high_it_is_between_its_points_and_nothing_off_it():
    field = Field(np.array([0.0, 1.0, 2.0]), np.array([0.0, 2.0]), np.array([[0.0, 1.0, 2.0], [4.0, 5.0, 6.0]]))
    high = field.at(np.array([[0.0, 9.0, 0.0], [0.5, 9.0, 0.0], [2.0, 9.0, 2.0], [1.5, 9.0, 1.0], [2.1, 9.0, 1.0], [1.0, 9.0, -0.1]]))
    assert np.allclose(high[:4], [0.0, 0.5, 6.0, 3.5]) and np.isnan(high[4:]).all()


def test_a_cloth_measured_out_on_an_empty_bed_hangs_down_both_sides_alike():
    cloth = bedding.measured(flat())
    assert cloth.shape == (3, COLUMNS, 3)
    assert np.allclose(cloth[:, :, 2], (EDGE + CELL * np.arange(3))[:, None])
    row = cloth[1]
    # Its middle is on the middle of the bed, and it is the same on both sides.
    assert np.allclose(row[COLUMNS // 2], [0.0, THIN, EDGE + CELL], atol=1e-12)
    assert np.allclose(row[::-1] * [-1, 1, 1], row, atol=1e-9)
    # On the bed its points are as far apart as the field's. Round the edge they cut the corner a little.
    apart = np.linalg.norm(np.diff(row, axis=0), axis=1)
    assert apart.max() < CELL + 1e-9 and apart.min() > 0.85 * CELL
    # Past the mattress's edge it turns down close by it, and hangs with what is left of its width.
    assert np.isclose(row[-1][0], RIGHT + THIN, atol=1e-9)
    hangs = WIDE / 2 - RIGHT - np.pi / 2 * THIN
    assert abs(row[-1][1] + hangs) < 0.003
    assert abs(length_of(row) - WIDE) < 0.01


def test_a_cloth_held_up_in_the_middle_is_drawn_up_at_its_edges():
    field = flat()
    lifted = np.maximum(field.heights, 0.3 - 1.5 * np.abs(field.across)[None, :])
    cloth = bedding.measured(Field(field.across, field.along, lifted))
    level = bedding.measured(field)
    # A ridge 0.3 high and 0.4 wide takes up as much more cloth as its two slopes are longer than its foot.
    more = 2 * np.hypot(0.2 - THIN / 1.5, 0.3 - THIN) - 2 * (0.2 - THIN / 1.5)
    assert abs((cloth[1, -1, 1] - level[1, -1, 1]) - more / 2) < 0.01
    assert abs((cloth[1, 0, 1] - level[1, 0, 1]) - more / 2) < 0.01
    assert abs(length_of(cloth[1]) - WIDE) < 0.02
    # A narrow cloth does not reach the edge at all: it ends on the bed.
    short = bedding.measured(field, wide=1.0)
    assert short.shape == (3, int(round(1.0 / CELL)) + 1, 3) and np.allclose(short[:, :, 1], THIN) and np.isclose(short[1, -1, 0], 0.5)


def test_quilting_fills_each_square_and_leaves_the_stitching_where_it_was():
    x, z = np.meshgrid(CELL * np.arange(4 * TO_A_SQUARE + 1), CELL * np.arange(3 * TO_A_SQUARE + 1))
    cloth = np.stack([x, np.zeros_like(x), z], axis=-1)
    filled = bedding.quilted(cloth, seed=5)
    stitched = np.zeros(x.shape, dtype=bool)
    stitched[::TO_A_SQUARE, :] = True
    stitched[:, ::TO_A_SQUARE] = True
    assert np.allclose(filled[stitched], cloth[stitched], atol=1e-12)
    # A flat cloth is filled straight up, most at the middle of a square, and no two squares alike.
    assert np.allclose(filled[:, :, [0, 2]], cloth[:, :, [0, 2]], atol=1e-12) and (filled[~stitched][:, 1] > 0).all()
    middles = filled[TO_A_SQUARE // 2 :: TO_A_SQUARE, TO_A_SQUARE // 2 :: TO_A_SQUARE, 1]
    assert middles.shape == (3, 4) and (middles > 0.6 * FULL).all() and (middles < 1.4 * FULL).all()
    assert np.isclose(filled[:, :, 1].max(), middles.max()) and middles.std() > 0.0005
    assert np.array_equal(bedding.quilted(cloth, seed=5), filled) and not np.array_equal(bedding.quilted(cloth, seed=6), filled)


def test_a_hem_goes_half_way_round_and_ends_under_the_cloth_s_edge():
    x, z = np.meshgrid(CELL * np.arange(9), CELL * np.arange(6))
    cloth = np.stack([x, np.zeros_like(x), z], axis=-1)
    sheet = bedding.hemmed(cloth, np.stack([x, z], axis=-1))
    assert sheet.points.shape == (6 + 2 * LIP, 9 + 2 * LIP, 3) and sheet.uvs.shape == (6 + 2 * LIP, 9 + 2 * LIP, 2)
    assert np.allclose(sheet.points[LIP:-LIP, LIP:-LIP], cloth)
    # The last point of the hem lies under the edge, as far under as the cloth is thick. Between, the hem stands out by half of that.
    assert np.allclose(sheet.points[LIP:-LIP, 0], cloth[:, 0] - [0.0, THIN, 0.0], atol=1e-12)
    assert np.allclose(sheet.points[LIP:-LIP, -1], cloth[:, -1] - [0.0, THIN, 0.0], atol=1e-12)
    # (Next to a corner the hem of one edge leans a little toward the hem of the other.)
    assert np.allclose(sheet.points[0, LIP + 1 : -LIP - 1], cloth[0, 1:-1] - [0.0, THIN, 0.0], atol=1e-12)
    out = THIN / 2 * np.sin(np.pi * np.arange(1, LIP + 1) / LIP).max()
    assert np.isclose(sheet.points[:, :, 0].min(), -out, atol=1e-9) and np.isclose(sheet.points[:, :, 2].max(), 5 * CELL + out, atol=1e-9)
    # On the cloth itself the hem goes on outward, as far as half-way round is.
    assert np.allclose(sheet.uvs[LIP:-LIP, 0], np.stack([x[:, 0] - np.pi * THIN / 2, z[:, 0]], axis=-1))
    assert len(np.unique(np.round(sheet.vertices(), 7), axis=0)) == sheet.points.shape[0] * sheet.points.shape[1]
    # Every quad of a flat sheet faces up.
    corners = cloth.reshape(-1, 3)[bedding.Sheet(cloth, np.stack([x, z], axis=-1)).quads()]
    assert (np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])[:, 1] > 0).all()


def test_with_nothing_on_it_a_pillow_stands_plump():
    at_x, at_z = bedding.PILLOW_AT
    assert np.isclose(bedding.stands(at_x, at_z), PLUMP, atol=0.002)
    # At its seam it is as thin as the seam, and off it there is none.
    seam = at_x + bedding.PILLOW_SIZE[0] / 2
    assert np.allclose(bedding.stands(np.array([seam - 1e-9, seam + 0.001]), np.array([at_z, at_z])), [SEAM, 0.0], atol=1e-6)
    top = bedding.pressed(np.zeros((0, 3)))
    assert np.allclose(top.heights, bedding.stands(top.across[None, :], top.along[:, None]), atol=1e-12)
    # Its cover rounds it off: nowhere higher than its filling would hold it, and lower only near the seam.
    filled = bedding._filled(top.across[None, :], top.along[:, None])
    assert (top.heights <= filled + 1e-12).all() and np.isclose(top.heights.min(), SEAM)
    inner = (np.abs(top.across[None, :] - at_x) < 0.25) & (np.abs(top.along[:, None] - at_z) < 0.12)
    assert np.allclose(top.heights[inner], filled[inner]) and (top.heights < filled - 0.005).any()
    # From the seam inward it only rises.
    assert (np.diff(top.heights[len(top.along) // 2, : len(top.across) // 2]) >= -1e-12).all()


def test_a_pillow_gives_way_under_what_lies_on_it_and_rises_again_beside_it():
    # A ball as heavy as a head, resting a third of the way into the pillow.
    around = np.random.default_rng(3).normal(size=(4000, 3))
    ball = np.array([0.0, PLUMP * 2 / 3 + 0.09, bedding.PILLOW_AT[1]]) + 0.09 * around / np.linalg.norm(around, axis=1, keepdims=True)
    top = bedding.pressed(ball)
    under = top.at(ball)
    assert (ball[:, 1] - under).min() > UNDER - 1e-9 and (ball[:, 1] - under).min() < UNDER + 0.004
    # Under the ball it is pressed down. Outward from there it rises all the way, by degrees and not at once, and far off it is as it was.
    out = np.linspace(0.0, 0.3, 31)
    line = np.stack([out, np.zeros_like(out), np.full_like(out, bedding.PILLOW_AT[1])], axis=1)
    high, stood = top.at(line), bedding.stands(line[:, 0], line[:, 2])
    dent = stood - high
    # (The pillow is settled to within a few thousandths of a millimetre, and no closer.)
    assert high[0] < PLUMP * 2 / 3 + 1e-9 and dent[0] > 0.04 and (np.diff(dent) < 1e-5).all()
    # Past where the ball touches it the cover is still drawn down, for a few centimetres.
    assert 0.004 < dent[10] < dent[0] - 0.02
    assert np.allclose(dent[15:], 0.0, atol=1e-5)
    assert top.heights.min() >= FLAT - 1e-12


@pytest.fixture(scope="module")
def lain(sam) -> dict[str, dict[str, np.ndarray]]:
    """Sam as he lies in each way of lying: his parts, and points all over him."""
    from remulator_assets import sleepers

    _, one, body = sam
    told = sleepers.poses_of(one, body)
    out = {}
    for name in sleepers.LYING:
        parts = sleepers.lying(one, body, told, name)
        out[name] = {**parts, "all": sleepers.all_over(body, parts)}
    return out


def test_points_all_over_a_sleeper_are_a_few_millimetres_apart(lain):
    for parts in lain.values():
        points = parts["all"]
        assert len(points) > 100_000 and np.isfinite(points).all()
        # The cloth's vertices lie centimetres apart: between them there are points too.
        some = parts["top"][::40]
        nearest = np.sort(np.linalg.norm(points[None, ::3, :] - some[:, None, :], axis=2), axis=1)[:, 1]
        assert np.median(nearest) < 0.012


def test_the_duvet_lies_over_the_sleeper_and_never_lets_one_through(lain, sam):
    recipe, _, _ = sam
    shapes = set()
    for name, parts in lain.items():
        points = parts["all"]
        field = bedding.draped(points)
        assert field.heights.shape == (ROWS, len(bedding._grid(LEFT, RIGHT, CELL)))
        # Over every point of the sleeper that is under it, the cloth is at least as far as it is thick at its stitching.
        over = field.at(points)
        under_it = ~np.isnan(over)
        assert under_it.sum() > 50_000 and (over[under_it] - points[under_it][:, 1]).min() > THIN - 1e-9
        # Away from the sleeper it lies on the mattress, and over the sleeper it shows where the sleeper is.
        assert np.isclose(field.heights.min(), THIN) and field.heights.max() > 0.25
        cover = bedding.duvet(points, recipe.seed)
        shapes.add(cover.points.shape)
        assert np.isfinite(cover.points).all() and np.isfinite(cover.uvs).all()
        # The cloth itself, without its hem, is nowhere under where it was laid: its filling only adds to it.
        cloth = cover.points[LIP:-LIP, LIP:-LIP].reshape(-1, 3)
        laid = field.at(cloth)
        on_bed = ~np.isnan(laid)
        assert (cloth[on_bed][:, 1] - laid[on_bed]).min() > -1e-9 and (cloth[on_bed][:, 1] - laid[on_bed]).max() < 0.08
        assert len(np.unique(np.round(cover.vertices(), 6), axis=0)) == len(cover.vertices())
    # One sheet for every way of lying: a way can be eased into another point by point.
    assert shapes == {(ROWS + 2 * LIP, COLUMNS + 2 * LIP, 3)}


def test_a_sleeper_who_lies_high_takes_up_cloth_and_less_hangs_down_the_side(lain, sam):
    recipe, _, _ = sam
    hangs = WIDE / 2 - RIGHT - np.pi / 2 * THIN
    edges = {}
    for name, parts in lain.items():
        cloth = bedding.duvet(parts["all"], recipe.seed).points[LIP:-LIP, LIP:-LIP]
        edges[name] = cloth[:, [0, -1], 1]
        # At the foot, past the feet, the cloth hangs as on an empty bed. It never hangs further.
        assert np.allclose(edges[name][-1], -hangs, atol=0.004) and edges[name].min() > -hangs - 0.004
        # Every row is the cloth's own width, to within what its corners cut off.
        lengths = np.array([length_of(row) for row in bedding.measured(bedding.draped(parts["all"]))])
        assert np.abs(lengths - WIDE).max() < 0.05
    # On a side the shoulder stands half a metre off the bed: there the edge is drawn up, on both sides.
    for name in ("left", "right"):
        assert (edges[name][:10].mean(axis=0) > -hangs + 0.12).all()
    # On the back the hand on the belly draws up the edge on its own side more than the other.
    assert edges["back"][8:14, 1].mean() > edges["back"][8:14, 0].mean() + 0.05


def test_the_pillow_holds_the_head_in_every_way_of_lying(lain):
    shapes = set()
    for name, parts in lain.items():
        points = parts["all"]
        top = bedding.pressed(points)
        # It is under everything that lies over it and is not down on the mattress itself.
        over = top.at(points)
        on_it = ~np.isnan(over) & (points[:, 1] > FLAT + UNDER)
        assert on_it.sum() > 5000 and (points[on_it][:, 1] - over[on_it]).min() > UNDER - 1e-9, name
        # The skull, above the neck, rests on it: it is touched, and pressed in.
        skull = parts["head"][parts["head"][:, 2] < -0.02]
        gap = skull[:, 1] - top.at(skull)
        assert np.nanmin(gap) < UNDER + 0.002, name
        assert (gap < 0.006).sum() > 40, name
        lowest = skull[np.nanargmin(gap)]
        assert bedding.stands(lowest[0], lowest[2]) - top.at(lowest[None])[0] > 0.008, name
        # Beside the head it stands nearly as high as with nothing on it, and nowhere is it pressed flat.
        assert top.heights.max() > PLUMP - 0.02 and top.heights.min() >= FLAT - 1e-12
        sheet = bedding.pillow(points)
        shapes.add(sheet.points.shape)
        # Round it, its side goes down to the mattress, turned in under the seam.
        ring = np.ones(sheet.points.shape[:2], dtype=bool)
        ring[1:-1, 1:-1] = False
        assert np.allclose(sheet.points[ring][:, 1], 0.0) and np.allclose(sheet.points[1:-1, 1:-1, 1], top.heights)
        assert np.isclose(sheet.points[ring][:, 0].min(), top.across[0] + TUCK) and np.isclose(sheet.points[ring][:, 2].max(), top.along[-1] - TUCK)
        assert len(np.unique(np.round(sheet.vertices(), 6), axis=0)) == len(sheet.vertices())
    assert len(shapes) == 1


def test_a_bed_has_a_pillow_and_a_duvet_for_each_way_of_lying(sam):
    from remulator_assets import sleepers

    recipe, one, body = sam
    bed = sleepers.bed_of(recipe.seed, one, body, sleepers.poses_of(one, body))
    assert list(bed) == ["pillow", "duvet"]
    for by_pose in bed.values():
        assert tuple(by_pose) == sleepers.LYING
        assert len({sheet.points.shape for sheet in by_pose.values()}) == 1
        # Lying another way changes the sheet.
        assert np.abs(by_pose["left"].points - by_pose["back"].points).max() > 0.02
    # The mattress is long enough for the sleeper and wide enough for either side.
    assert HEAD < -0.37 and FOOT > EDGE + LONG and LEFT < -0.6 and RIGHT > 0.6


UP = np.array([0.0, 1.0, 0.0])


def test_the_bed_is_seen_from_above_as_the_top_of_everything_on_it():
    bare = bedding.seen_from_above()
    assert bare.at(np.array([[0.0, 9.0, 1.0]]))[0] == 0.0
    # Beside the mattress there is the floor, half a metre down.
    assert bare.at(np.array([[RIGHT + 0.1, 9.0, 1.0], [0.0, 9.0, HEAD - 0.1]])).tolist() == [-FLOOR, -FLOOR]
    # A sleeper is as high as their highest point, there and a cell round about, and nowhere else.
    box = np.array([[0.2, 0.3, 0.5], [0.2, 0.1, 0.5], [0.23, 0.25, 0.5]])
    top = bedding.seen_from_above(box)
    assert np.isclose(top.at(np.array([[0.2, 0.0, 0.5]]))[0], 0.3)
    assert np.isclose(top.at(np.array([[0.2 + SEEN_CELL, 0.0, 0.5 - SEEN_CELL]]))[0], 0.3)
    assert top.at(np.array([[0.2, 0.0, 0.6]]))[0] == 0.0
    assert top.heights.shape == bare.heights.shape
    # A sheet is as high as its points, and only where they are.
    sheet = bedding.seen_from_above(None, box)
    assert np.isclose(sheet.at(np.array([[0.2, 0.0, 0.5]]))[0], 0.3)
    assert sheet.at(np.array([[0.2 + SEEN_CELL, 0.0, 0.5 - SEEN_CELL]]))[0] == 0.0


def test_a_point_with_nothing_round_it_is_open_and_one_under_something_is_not():
    bare = bedding.seen_from_above()
    middle = np.array([[0.0, 0.0, 0.7]])
    assert np.isclose(bedding.open_to(bare, middle, UP[None])[0], 1.0)
    # A wall 30 cm high, 3 cm away along one side: about half the sky is gone, and more the nearer the wall.
    wall = np.stack(np.meshgrid(np.array([0.03]), np.linspace(0.0, 0.3, 31), np.linspace(-0.3, 1.7, 201)), axis=-1).reshape(-1, 3)
    top = bedding.seen_from_above(wall)
    near, further, far = bedding.open_to(top, np.array([[0.0, 0.0, 0.7], [-0.1, 0.0, 0.7], [-0.6, 0.0, 0.7]]), np.tile(UP, (3, 1)))
    assert 0.45 < near < 0.6 and near < further < far and np.isclose(far, 1.0)
    # Under the wall itself, nothing.
    assert bedding.open_to(top, np.array([[0.03, 0.0, 0.7]]), UP[None])[0] == 0.0
    # On top of it, everything.
    assert np.isclose(bedding.open_to(top, np.array([[0.03, 0.3, 0.7]]), UP[None])[0], 1.0)


def test_a_slope_is_not_in_its_own_way():
    # A ramp that rises 1 in 2 toward +X, and a point half-way up it: seen from above the ramp is higher on one side.
    x, z = np.meshgrid(np.linspace(-0.6, 0.6, 121), np.linspace(0.2, 1.4, 121))
    ramp = np.stack([x, 0.3 + 0.5 * x, z], axis=-1).reshape(-1, 3)
    top = bedding.seen_from_above(ramp)
    point = np.array([[0.0, 0.3 + SEEN_CELL * 0.5, 0.8]])
    leaning = np.array([[-0.5, 1.0, 0.0]]) / np.hypot(0.5, 1.0)
    assert bedding.open_to(top, point, leaning)[0] > 0.97
    # Taken for level, the same point would lose the sky on its uphill side.
    assert bedding.open_to(top, point, UP[None])[0] < 0.95


def test_the_bed_s_pictures_show_the_dark_where_things_meet(lain, sam):
    from remulator_assets import sleepers

    recipe, one, body = sam
    sheets = sleepers.bed_of(recipe.seed, one, body, sleepers.poses_of(one, body))
    pictures = bedding.shades({pose: parts["all"] for pose, parts in lain.items()}, sheets)
    assert list(pictures) == ["mattress", "pillow", "duvet"]
    poses = list(lain)
    for name, picture in pictures.items():
        assert picture.dtype == np.uint8 and picture.ndim == 2 and picture.shape[0] % len(poses) == 0
    # One tile for each way of lying, one under another, a pixel to each point of a sheet.
    pillow = pictures["pillow"].reshape(len(poses), *sheets["pillow"]["back"].points.shape[:2]) / 255
    duvet = pictures["duvet"].reshape(len(poses), *sheets["duvet"]["back"].points.shape[:2]) / 255
    mattress = pictures["mattress"].reshape(len(poses), -1, pictures["mattress"].shape[1]) / 255
    assert mattress.shape[1:] == (len(bedding._grid(HEAD, FOOT, SEEN_CELL)), len(bedding._grid(LEFT, RIGHT, SEEN_CELL)))
    for tile, pose in enumerate(poses):
        # Under the head the pillow is covered. Out at a far corner it is open, and between it is neither.
        top = sheets["pillow"][pose].points[1:-1, 1:-1]
        skull = lain[pose]["head"][lain[pose]["head"][:, 2] < -0.02]
        lowest = skull[skull[:, 1].argmin()]
        under = np.unravel_index(np.argmin(np.abs(top[:, :, 0] - lowest[0]) + np.abs(top[:, :, 2] - lowest[2])), top.shape[:2])
        inner = pillow[tile, 1:-1, 1:-1]
        assert inner[under] < 0.05, pose
        assert inner[4:9, 4:9].mean() > 0.75, pose
        assert 0.15 < np.quantile(inner, 0.5) < 0.95, pose
        # Under the pillow and under the duvet the mattress is covered; where it shows by the pillow's side, it is partly open.
        rows, columns = mattress.shape[1:]
        assert mattress[tile, rows // 2, columns // 2] == 0.0, pose
        assert mattress[tile, 12, columns // 2] == 0.0, pose
        beside_pillow = mattress[tile, 20, 4:9]
        assert 0.2 < beside_pillow.mean() < 1.0, pose
        # The duvet is darker along its stitching than in the middle of its squares.
        cloth = duvet[tile, LIP:-LIP, LIP:-LIP]
        stitched = np.zeros(cloth.shape, dtype=bool)
        stitched[::TO_A_SQUARE, :] = True
        stitched[:, ::TO_A_SQUARE] = True
        middles = cloth[TO_A_SQUARE // 2 :: TO_A_SQUARE, TO_A_SQUARE // 2 :: TO_A_SQUARE]
        assert cloth[stitched].mean() < middles.mean() - 0.03, pose
        assert middles.mean() > 0.8, pose
    # Lying another way moves the shade.
    assert np.abs(pillow[0] - pillow[1]).max() > 0.5 and np.abs(duvet[0] - duvet[1]).max() > 0.3
    # A sheet's points are told where they are on such a picture: at the middle of their own pixel.
    places = sheets["duvet"]["back"].places().reshape(*sheets["duvet"]["back"].points.shape[:2], 2)
    rows, columns = places.shape[:2]
    assert np.allclose(places[0, 0], [0.5 / columns, 0.5 / rows]) and np.allclose(places[-1, -1], [1 - 0.5 / columns, 1 - 0.5 / rows])

