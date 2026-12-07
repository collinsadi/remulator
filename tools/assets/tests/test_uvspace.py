"""Where the skin lies on its square of texture: first on a few triangles, then on the head itself."""

import numpy as np
import pytest

from remulator_assets import uvspace

# A square of two triangles that fills the lower left quarter of the texture, with a vertex at each corner.
SQUARE = np.array([[0, 1, 2], [0, 2, 3]])
CORNERS = np.array([[0.0, 0.0], [0.5, 0.0], [0.5, 0.5], [0.0, 0.5]])


def quarter(size: int = 16) -> uvspace.Layout:
    return uvspace.lay_out(SQUARE, CORNERS[SQUARE], size)


def test_every_texel_of_what_is_laid_out_is_covered_once_and_nothing_else_is():
    layout = quarter()
    wanted = np.zeros((16, 16), dtype=bool)
    # The lower left quarter of the picture: v is one at the top row.
    wanted[8:, :8] = True
    assert np.array_equal(layout.covered, wanted)
    assert layout.size == 16
    # No gap along the edge the two triangles share, and the weights of a texel add up to one.
    assert np.allclose(layout.weights[wanted].sum(axis=1), 1.0, atol=1e-6)
    assert (layout.weights[wanted] >= -1e-6).all()
    assert not layout.weights[~wanted].any() and not layout.corners[~wanted].any()


def test_a_texel_is_given_the_point_of_the_surface_it_shows():
    layout = quarter()
    # What is known at the vertices: where each lies in the square. At a texel that must be the texel's own middle.
    at = layout.of(CORNERS)
    rows, columns = np.nonzero(layout.covered)
    assert np.allclose(at[rows, columns, 0], (columns + 0.5) / 16, atol=1e-6)
    assert np.allclose(at[rows, columns, 1], 1 - (rows + 0.5) / 16, atol=1e-6)
    # One number to a vertex gives one number to a texel, and nothing where no surface lies.
    height = layout.of(np.array([0.0, 1.0, 1.0, 0.0]))
    assert height.shape == (16, 16) and np.allclose(height[rows, columns], (columns + 0.5) / 8, atol=1e-6)
    assert not height[~layout.covered].any()


def test_a_triangle_too_thin_to_hold_the_middle_of_a_texel_covers_none():
    sliver = np.array([[[0.1, 0.1], [0.9, 0.1001], [0.5, 0.10005]]])
    assert not uvspace.lay_out(np.array([[0, 1, 2]]), sliver, 16).covered.any()
    flat = np.array([[[0.1, 0.1], [0.5, 0.5], [0.9, 0.9]]])
    assert not uvspace.lay_out(np.array([[0, 1, 2]]), flat, 16).covered.any()
    # And one that lies partly outside the square covers what of it is inside.
    over = np.array([[[-0.5, -0.5], [1.5, -0.5], [0.5, 1.5]]])
    assert uvspace.lay_out(np.array([[0, 1, 2]]), over, 16).covered.sum() > 100


def test_a_picture_is_spread_a_little_way_past_the_edge_of_what_is_laid_out():
    layout = quarter()
    picture = np.where(layout.covered, 0.8, 0.0)
    spread = layout.spread(picture, 3)
    # What was covered is as it was. Three texels out it is filled with what lay beside it. Further out, nothing.
    assert np.allclose(spread[layout.covered], 0.8)
    assert np.allclose(spread[5:8, :8], 0.8) and np.allclose(spread[8:, 8:11], 0.8) and np.allclose(spread[5:8, 8:11], 0.8)
    assert not spread[:5].any() and not spread[:, 11:].any()
    colour = layout.spread(np.dstack([picture, picture * 0.5, picture * 0]), 2)
    assert colour.shape == (16, 16, 3) and np.allclose(colour[7, 3], [0.8, 0.4, 0.0]) and not colour[5].any()


@pytest.fixture(scope="module")
def skin(head) -> uvspace.Layout:
    return uvspace.skin_layout(head, 1024)


def test_the_skin_of_a_head_fills_most_of_its_square(head, skin):
    assert skin.size == 1024
    assert 0.8 < skin.covered.mean() < 0.92
    assert np.allclose(skin.weights[skin.covered].sum(axis=1), 1.0, atol=1e-5)
    # Nearly all of it is the outer skin. The lining of the mouth has a corner of its own.
    outer = skin.of(head.group("skin_exterior").astype(np.float64)) > 0.5
    assert 0.97 < outer[skin.covered].mean() < 1.0
    lining = skin.of(head.group("mouth_sock").astype(np.float64)) > 0.5
    rows, columns = np.nonzero(lining)
    assert rows.max() < 0.12 * 1024 and columns.min() > 0.85 * 1024


def test_the_face_is_upright_in_the_middle_of_the_picture_with_an_ear_on_each_side(head, skin):
    def middle_of(name: str) -> tuple[float, float]:
        rows, columns = np.nonzero(skin.of(head.group(name).astype(np.float64)) > 0.5)
        return rows.mean() / skin.size, columns.mean() / skin.size

    forehead, nose, chin = middle_of("forehead_region"), middle_of("nose_region"), middle_of("chin_region")
    # Forehead above nose above chin, all near the middle of the picture from side to side.
    assert forehead[0] < nose[0] < chin[0]
    assert all(abs(across - 0.5) < 0.03 for _, across in (forehead, nose, chin))
    # The sleeper's left ear and right ear lie on opposite sides, as far out as each other.
    places = skin.of(head.vertices.astype(np.float64))
    ears = skin.of(head.group("ears").astype(np.float64)) > 0.5
    left = np.nonzero(ears & (places[:, :, 0] > 0))[1].mean() / skin.size
    right = np.nonzero(ears & (places[:, :, 0] < 0))[1].mean() / skin.size
    assert abs((left - 0.5) + (right - 0.5)) < 0.02 and abs(left - right) > 0.4


def test_a_texel_of_the_head_is_a_fraction_of_a_millimetre_of_skin(head, skin):
    places = skin.of(head.vertices.astype(np.float64))
    both = skin.covered[:, :-1] & skin.covered[:, 1:]
    across = np.linalg.norm(places[:, 1:] - places[:, :-1], axis=2)[both]
    # At 1024 texels a side: half a millimetre at the median, and nowhere a jump, but where two parts touch.
    assert 0.0003 < np.median(across) < 0.0007
    assert np.percentile(across, 99) < 0.0012
    assert (across > 0.004).sum() < 10
