"""The skin of a sleeper's hands and feet: laid out on a square of their own, and painted by the head's rule."""

import numpy as np
import pytest

from remulator_assets import bodies, limbs
from remulator_assets.skin import in_light


def test_the_hands_and_feet_fill_a_square_of_their_own_at_one_scale(figure, sam):
    _, _, body = sam
    uvs, quad_uvs = limbs.laid_out_again(figure, body.drawn)
    assert quad_uvs.shape == (int(body.drawn.sum()), 4) and quad_uvs.max() == len(uvs) - 1
    assert uvs.min() >= limbs.GAP - 1e-9 and uvs.max() <= 1.0 - limbs.GAP + 1e-9
    # They are as large as fits: one way or the other they reach across the square.
    assert np.ptp(uvs, axis=0).max() > 0.9
    # Every piece keeps its shape and all are scaled alike: each edge is as long as it was, times one number.
    was = figure.uvs[figure.quad_uvs[body.drawn]]
    now = uvs[quad_uvs]
    before = np.linalg.norm(was - np.roll(was, -1, axis=1), axis=2)
    after = np.linalg.norm(now - np.roll(now, -1, axis=1), axis=2)
    by = after[before > 1e-6] / before[before > 1e-6]
    assert by.min() > 2.0 and np.ptp(by) < 1e-6 * by.mean()
    # No two pieces lie over one another.
    piece = bodies.held_together(quad_uvs)
    boxes = [(now[piece == one].reshape(-1, 2).min(axis=0), now[piece == one].reshape(-1, 2).max(axis=0)) for one in np.unique(piece)]
    assert len(boxes) == 8
    for first in range(len(boxes)):
        for second in range(first + 1, len(boxes)):
            apart = np.maximum(boxes[first][0] - boxes[second][1], boxes[second][0] - boxes[first][1])
            assert apart.max() >= limbs.GAP - 1e-9


def test_a_darker_skin_holds_more_pigment_and_bare_skin_none():
    assert limbs.pigment_in((0.7, limbs.BARE, 0.5)) == 0.0 and limbs.pigment_in((0.9, 0.8, 0.7)) == 0.0
    assert limbs.pigment_in((0.13, 0.05, 0.025)) > limbs.pigment_in((0.3, 0.2, 0.15)) > limbs.pigment_in((0.6, 0.45, 0.4)) > 0.0


def test_the_palms_the_soles_and_the_nails_are_told_from_the_rest_and_nothing_else_is(figure, sam):
    _, _, body = sam
    parts = limbs.at_vertices(figure, body, 4.0)
    names = body.joint_names
    drawn = np.unique(figure.quads[body.drawn])
    # Only the hands and the feet are shifted from plain skin.
    of_limbs = body.ties[:, [place for place, name in enumerate(names) if name.startswith(("wrist", "metacarpal", "finger", "foot"))]].sum(axis=1)
    assert np.allclose(parts[of_limbs < 0.2], 0.0)
    cubes = figure.joints_of(body.vertices)
    outward = limbs._normals(body.vertices, figure.quads[figure.quads_of("body")])
    for side in "lr":
        wrist = cubes[f"{side}-hand"]
        palm = np.cross(cubes[f"{side}-finger-5-1"] - wrist, cubes[f"{side}-finger-2-1"] - wrist) * (1 if side == "l" else -1)
        palm /= np.linalg.norm(palm)
        hand = drawn[np.linalg.norm(body.vertices[drawn] - cubes[f"{side}-finger-3-1"], axis=1) < 0.045]
        # About the knuckles of the hand there is skin that faces the palm's way and skin that faces the other: the first has lost pigment.
        side_of = (body.vertices[hand] - cubes[f"{side}-finger-3-1"]) @ palm
        assert parts[hand][side_of > 0.008][:, 1].mean() < -1.0 and abs(parts[hand][side_of < -0.008][:, 1].mean()) < 0.3
        for finger in range(1, 6):
            joint, tip = cubes[f"{side}-finger-{finger}-3"], cubes[f"{side}-finger-{finger}-4"]
            end = drawn[body.ties[drawn][:, names.index(f"finger{finger}-3_{side.upper()}")] > 0.5]
            nails = end[parts[end][:, 2] < -0.2]
            # Each finger has a nail: it shines, it lies beyond the last joint, and for a finger it faces, on the whole, away from the palm.
            assert len(nails) >= 3, (side, finger)
            assert ((body.vertices[nails] - joint) @ (tip - joint) > 0).all()
            if finger > 1:
                assert (outward[nails] @ palm).mean() < -0.2
        sole = drawn[(np.abs(body.vertices[drawn][:, 0] - cubes[f"{side}-ankle"][0]) < 0.06) & (body.vertices[drawn][:, 1] < cubes[f"{side}-ankle"][1] - 0.06)]
        low = body.vertices[sole][:, 1] < body.vertices[sole][:, 1].min() + 0.004
        assert parts[sole][low][:, 1].mean() < -1.5


@pytest.fixture(scope="module")
def painted(figure, sam):
    recipe, _, body = sam
    return limbs.skin_of(figure, body, recipe.skin, recipe.seed, 512)


def test_the_picture_is_the_skins_tone_with_paler_palms(figure, sam, painted):
    recipe, _, body = sam
    assert painted.colour.shape == (512, 512, 3) and painted.colour.dtype == np.uint8 and painted.roughness.shape == (512, 512)
    quads = figure.quads[body.drawn]
    triangles = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    corners = painted.uvs[painted.quad_uvs]
    layout = limbs.lay_out(triangles, np.concatenate([corners[:, [0, 1, 2]], corners[:, [0, 2, 3]]]), 512)
    assert 0.35 < layout.covered.mean() < 0.65
    shift = layout.of(limbs.at_vertices(figure, body, limbs.pigment_in(recipe.skin)))
    light = in_light(painted.colour)
    plain = layout.covered & (np.abs(shift).sum(axis=2) < 0.02)
    palms = layout.covered & (shift[:, :, 1] < -1.5) & (shift[:, :, 2] > 0)
    # Plain skin is the tone itself, give or take its mottling. A palm is several times lighter, and less so in red than in blue.
    assert np.allclose(np.median(light[plain], axis=0), recipe.skin, rtol=0.2)
    lighter = np.median(light[palms], axis=0) / np.median(light[plain], axis=0)
    assert 1.8 < lighter[0] < lighter[1] < lighter[2] < 6.0
    # Nails shine more than skin does.
    nails = layout.covered & (shift[:, :, 2] < -0.25)
    assert nails.sum() > 200 and np.median(painted.roughness[nails]) < np.median(painted.roughness[plain]) - 40


def test_a_pale_skins_palms_differ_less_and_a_seed_decides_only_the_mottling(figure, sam, painted):
    recipe, _, body = sam
    again = limbs.skin_of(figure, body, recipe.skin, recipe.seed, 512)
    assert np.array_equal(again.colour, painted.colour) and np.array_equal(again.roughness, painted.roughness)
    other = limbs.skin_of(figure, body, recipe.skin, recipe.seed + 1, 512)
    covered = painted.colour.sum(axis=2) > 0
    differ = np.abs(other.colour.astype(int) - painted.colour.astype(int))[covered]
    assert 0.5 < differ.mean() < 12 and np.array_equal(other.uvs, painted.uvs)
    pale = limbs.skin_of(figure, body, (0.55, 0.38, 0.30), recipe.seed, 512)
    spread = lambda picture: np.percentile(in_light(picture.colour)[covered][:, 1], 95) / np.percentile(in_light(picture.colour)[covered][:, 1], 20)  # noqa: E731
    assert 1.0 < spread(pale) < 0.5 * spread(painted)
