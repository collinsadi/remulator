"""An eye painted by rule: a black pupil, an iris of fibres, and a white that is not quite white."""

import numpy as np
import pytest

from remulator_assets import eyeball, skin, uvspace


@pytest.fixture(scope="module")
def layout(head) -> uvspace.Layout:
    return eyeball.eye_layout(head, 512)


@pytest.fixture(scope="module")
def painted(head, layout) -> np.ndarray:
    return eyeball.picture(head, head.shape(), head.joints_of(), layout, 27)


def rings(layout: uvspace.Layout) -> np.ndarray:
    """How far each texel is from the middle of the picture, in texels: the front of the eye is at the middle."""
    rows, columns = np.indices(layout.covered.shape)
    return np.hypot(rows - layout.size / 2 + 0.5, columns - layout.size / 2 + 0.5)


def test_the_eye_lies_as_a_disc_with_its_front_at_the_middle(head, layout):
    assert 0.55 < layout.covered.mean() < 0.75
    out = rings(layout)
    assert layout.covered[out < 0.42 * layout.size].all() and not layout.covered[out > 0.5 * layout.size].any()
    # The pupil's vertices are at the middle of the picture, the iris's about them, and the white beyond.
    pupil = layout.of(head.group("pupils").astype(np.float64)) > 0.5
    iris = layout.of(head.group("irises").astype(np.float64)) > 0.5
    assert out[pupil].max() < out[iris & ~pupil].max() < 0.25 * layout.size
    assert out[pupil].mean() < 0.06 * layout.size


def test_the_pupil_is_black_the_iris_its_colour_and_the_white_nearly_white(layout, painted):
    assert painted.shape == (512, 512, 3) and painted.dtype == np.uint8
    out = rings(layout)
    assert painted[out < 20].max() < 8
    # The iris, between the pupil's edge and its own: the colour asked for, give or take its fibres.
    ring = (out > 60) & (out < 80)
    seen = skin.in_light(painted[ring]).mean(axis=0)
    assert np.all(seen > 0.6 * np.array(eyeball.IRIS)) and np.all(seen < 1.9 * np.array(eyeball.IRIS))
    assert seen[0] > 1.5 * seen[1] > 1.5 * seen[2] * 1.5
    # The white: light, a little warm, and a little redder away from the front of the eye.
    near, far = painted[(out > 120) & (out < 135)].mean(axis=0), painted[(out > 195) & (out < 210) & layout.covered].mean(axis=0)
    assert near.min() > 215 and near[0] >= near[1] >= near[2]
    assert far[0] - far[2] > near[0] - near[2]


def test_the_iris_is_round_and_made_of_fibres_that_run_outward(layout, painted):
    out = rings(layout)
    rows, columns = np.indices(painted.shape[:2])
    angle = np.arctan2(rows - 255.5, columns - 255.5)
    dark = (painted.sum(axis=2) < 300) & (out < 130)
    # Its edge is as far from the middle whichever way one looks.
    edges = [out[dark & (np.abs(angle - a) < 0.05)].max() for a in np.linspace(-3, 3, 13)]
    assert np.std(edges) < 0.02 * np.mean(edges)
    # Along a circle inside it the brightness changes more than along a line from the middle: fibres, not rings.
    grey = painted.sum(axis=2).astype(float)
    circle = [grey[int(round(255.5 + 70 * np.sin(a))), int(round(255.5 + 70 * np.cos(a)))] for a in np.linspace(0, 2 * np.pi, 400, endpoint=False)]
    spoke = [grey[256, int(round(255.5 + r))] for r in np.linspace(62, 78, 40)]
    assert np.std(circle) > 1.5 * np.std(spoke)


def test_a_seed_is_one_iris_and_a_colour_is_one_colour(head, layout, painted):
    again = eyeball.picture(head, head.shape(), head.joints_of(), layout, 27)
    assert np.array_equal(again, painted)
    other = eyeball.picture(head, head.shape(), head.joints_of(), layout, 28)
    out = rings(layout)
    ring = (out > 60) & (out < 80)
    assert np.abs(other[ring].astype(int) - painted[ring].astype(int)).mean() > 3
    assert np.abs(other[out < 20].astype(int) - painted[out < 20].astype(int)).max() < 2
    blue = eyeball.picture(head, head.shape(), head.joints_of(), layout, 27, iris=(0.05, 0.11, 0.2))
    seen = skin.in_light(blue[ring]).mean(axis=0)
    assert seen[2] > seen[1] > seen[0]
