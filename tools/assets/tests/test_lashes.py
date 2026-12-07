"""The lashes of a head: a fringe along each lid's edge that goes where the lid goes."""

import numpy as np
import pytest

from remulator_assets import expressions, lashes


@pytest.fixture(scope="module")
def made(head, sampler):
    rest = np.asarray(head.shape(sampler.identity(27)), dtype=np.float64)
    joints = np.asarray(head.joints_of(sampler.identity(27)), dtype=np.float64)
    faces = expressions.faces(head, rest, joints, sampler)
    return rest, joints, faces, lashes.of(head, rest, joints, faces)


def bands(head):
    """Each band of lashes in the order the fringe has them: the eye, which lid, the lid's edge, and which of the lid's bands."""
    return [(eye, which, edge, band) for eye in expressions.eyes(head) for which, edge in (("upper", eye.upper), ("lower", eye.lower)) for band in range(2)]


def test_two_bands_run_along_each_of_the_four_lids(head, made):
    rest, joints, faces, fringe = made
    counts = [len(edge) for _, _, edge, _ in bands(head)]
    assert len(counts) == 8 and all(len(leans) == 2 for leans in lashes.LEAN.values())
    assert len(fringe.vertices) == lashes.ROWS * sum(counts) and len(fringe.quads) == (lashes.ROWS - 1) * sum(count - 1 for count in counts)
    assert fringe.quads.min() == 0 and fringe.quads.max() == len(fringe.vertices) - 1
    assert fringe.uvs.min() == 0.0 and 1.0 <= fringe.uvs[:, 0].max() < 1.01 and fringe.uvs[:, 1].max() == 1.0 and set(fringe.faces) == set(faces)
    # Every lash is rooted a hair's breadth off a vertex of a lid's edge, in the order of the edge.
    first = 0
    for _, _, edge, band in bands(head):
        roots = fringe.vertices[first : first + len(edge)]
        assert np.allclose(np.linalg.norm(roots - rest[edge], axis=1), lashes.OFF * (band + 1))
        assert np.allclose(fringe.uvs[first : first + len(edge), 0], np.linspace(0, 1, len(edge)) + band * 0.5 / lashes.ACROSS)
        assert np.array_equal(fringe.grows_from[first : first + lashes.ROWS * len(edge)], np.tile(edge, lashes.ROWS))
        first += lashes.ROWS * len(edge)


def test_lashes_run_out_from_the_eye_and_curl_away_from_the_other_lid(head, made):
    rest, joints, _, fringe = made
    first, tips = 0, {}
    for eye, which, edge, band in bands(head):
        centre, most = joints[eye.joint], lashes.UPPER if which == "upper" else lashes.LOWER
        count = len(edge)
        rows = fringe.vertices[first : first + lashes.ROWS * count].reshape(lashes.ROWS, count, 3)
        long = np.linalg.norm(rows[1] - rows[0], axis=1) + np.linalg.norm(rows[2] - rows[1], axis=1)
        # As long as lashes are: longest past the middle of the lid, shorter at its ends, and upper longer than lower.
        assert long.max() == pytest.approx(most, rel=0.02) and long[0] < 0.5 * long.max() and long[-1] < 0.7 * long.max()
        assert count // 3 < long.argmax() < count - 2
        # Each row is further from the middle of the eye than the one before it, and the tips are in front of the roots.
        far = np.linalg.norm(rows - centre, axis=2)
        assert (far[1] > far[0]).all() and (far[2] > far[1]).all() and (rows[2][:, 2] > rows[0][:, 2]).all()
        # The first band of the upper lashes has its tips above its roots at rest, with the eye open, and that of the lower below.
        rise = rows[2][:, 1] - rows[0][:, 1]
        if band == 0:
            assert (rise[2:-2] > 0).all() if which == "upper" else (rise[2:-2] < 0).all()
        tips[(eye.side, which, band)] = rows[2]
        first += lashes.ROWS * count
    # A lid's two bands part from one another toward their tips, by a millimetre or more: seen along the lid they are a fan.
    for (side, which, band), ends in tips.items():
        if band == 0:
            apart = np.linalg.norm(ends - tips[(side, which, 1)], axis=1)
            assert apart[len(apart) // 2] > 0.001 and apart.max() < 0.008


def test_the_lashes_of_a_closed_lid_come_down_with_it_and_point_down_over_the_cheek(head, made):
    rest, joints, faces, fringe = made
    closed = fringe.vertices + fringe.faces["eyes_closed"]
    first = 0
    for _, which, edge, band in bands(head):
        count = len(edge)
        mine = slice(first, first + lashes.ROWS * count)
        was = fringe.vertices[mine].reshape(lashes.ROWS, count, 3)
        now = closed[mine].reshape(lashes.ROWS, count, 3)
        # Still rooted on the lid's edge, wherever that has gone.
        assert np.allclose(np.linalg.norm(now[0] - (rest + faces["eyes_closed"])[edge], axis=1), lashes.OFF * (band + 1))
        middle = slice(count // 3, 2 * count // 3)
        if which == "upper":
            # The upper lid has come down, and where its lashes pointed up they now point less up, or down.
            assert (now[0][middle, 1] < was[0][middle, 1] - 0.004).all()
            assert ((now[2] - now[0])[middle, 1] < (was[2] - was[0])[middle, 1] - 0.001).all()
        else:
            # The lower lid hardly moves, and its lashes with it.
            assert np.abs(fringe.faces["eyes_closed"][mine]).max() < 0.004
        first += lashes.ROWS * count
    # A face that leaves the lids alone leaves the lashes alone.
    assert np.abs(fringe.faces["jaw_clench"]).max() < 1e-4
