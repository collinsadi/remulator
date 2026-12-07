"""The faces a sleeper's head can make: what each must do, and what it must leave alone.

These need the head model in the cache, and are skipped where it has not been fetched.
"""

import numpy as np
import pytest

from remulator_assets import expressions, gnm
from remulator_assets.expressions import Eye

NAMES = ("eyes_closed", "lids_up", "lids_down", "mouth_open", "brow_tension", "jaw_clench", "twitch")
# The parts of a head a face of the eyes has no business moving, and a face of the mouth likewise.
LOWER_FACE = ("upper_lip", "lower_lip", "chin_region", "teeth", "gums", "tongue", "mouth_sock")
UPPER_FACE = ("left_brow_region", "right_brow_region", "middle_brow_region", "forehead_region")


@pytest.fixture(scope="module")
def eyes(head) -> tuple[Eye, Eye]:
    return expressions.eyes(head)


@pytest.fixture(scope="module")
def heads(head, sampler) -> list[tuple[str, np.ndarray, np.ndarray, dict[str, np.ndarray]]]:
    """The model's middle head and two that seeds give, each with its joints and its faces."""
    out = []
    for label, identity in (("the middle head", None), ("seed 2", sampler.identity(2)), ("seed 27", sampler.identity(27))):
        vertices, joints = head.shape(identity).astype(np.float64), head.joints_of(identity).astype(np.float64)
        out.append((label, vertices, joints, expressions.faces(head, vertices, joints, sampler)))
    return out


def most(head: gnm.Head, offsets: np.ndarray, *groups: str) -> float:
    """The furthest a face moves any vertex of some groups."""
    return float(np.linalg.norm(offsets[head.within(*groups)], axis=1).max())


def into_the_eye(vertices: np.ndarray, joints: np.ndarray, eye: Eye, moved: np.ndarray) -> float:
    """How much further into an eye's surface the skin of its lids lies than it lay at rest: the worst of it."""
    centre = joints[eye.joint]
    surface = tuple(vertices[eye.ball[:, corner]] for corner in range(3))
    worst = 0.0
    for index in eye.lids:
        before = min(expressions._depth(surface, centre, vertices[index])[0], 0.0)
        after = expressions._depth(surface, centre, moved[index])[0]
        if np.isfinite(after):
            worst = max(worst, before - after)
    return worst


def test_the_eyes_are_found_on_the_mesh(head, eyes):
    left, right = eyes
    template = head.vertices
    assert (left.side, right.side) == ("left", "right")
    for eye, sign in ((left, 1), (right, -1)):
        assert len(eye.upper) == len(eye.lower) == 19
        assert (sign * template[np.concatenate([eye.upper, eye.lower])][:, 0] > 0).all()
        # Each edge runs from the corner by the nose outward, the upper above the lower.
        for edge in (eye.upper, eye.lower):
            assert (np.diff(np.abs(template[edge][:, 0])) > 0).all()
            assert abs(template[eye.inner][0]) < abs(template[edge[0]][0]) and abs(template[edge[-1]][0]) < abs(template[eye.outer][0])
        assert (template[eye.upper][:, 1] > template[eye.lower][:, 1]).all()
        # An open eye: about a centimetre between the lids at the middle, and two and a half from corner to corner.
        assert 0.007 < expressions.lid_gap(template, eye).max() < 0.012
        assert 0.02 < np.linalg.norm(template[eye.inner] - template[eye.outer]) < 0.03
        assert len(eye.ball) > 500 and len(eye.lids) > 300 and len(eye.around) > 500
        assert not np.isin(eye.lids, eye.around).any()
    # The two are each other's mirror image.
    assert np.array_equal(np.sort(head.mirror[left.upper]), np.sort(right.upper))


def test_a_head_makes_these_faces_and_no_others(heads):
    for label, vertices, _, faces in heads:
        assert tuple(faces) == NAMES, label
        for name, offsets in faces.items():
            assert offsets.shape == vertices.shape and offsets.dtype == np.float32 and np.isfinite(offsets).all(), (label, name)


def test_closed_lids_meet(head, eyes, heads):
    for label, vertices, _, faces in heads:
        closed = vertices + faces["eyes_closed"]
        for eye in eyes:
            assert expressions.lid_gap(vertices, eye).max() > 0.007, (label, eye.side)
            assert expressions.lid_gap(closed, eye).max() < 0.0003, (label, eye.side)
            # And from the other side: no vertex of the lower edge is left standing clear of the upper.
            upper = closed[np.concatenate([[eye.inner], eye.upper, [eye.outer]])]
            apart = [np.linalg.norm(expressions._nearest_on(upper, closed[index]) - closed[index]) for index in eye.lower]
            assert max(apart) < 0.0003, (label, eye.side)
            # The upper lid does most of the closing, and the corners hardly move: the outer one a millimetre, as it does.
            assert np.linalg.norm(faces["eyes_closed"][eye.upper], axis=1).max() > 3 * np.linalg.norm(faces["eyes_closed"][eye.lower], axis=1).max()
            assert np.linalg.norm(faces["eyes_closed"][[eye.inner, eye.outer]], axis=1).max() < 0.002, (label, eye.side)
        # Closed in sleep and not squeezed shut: the brow and the cheek barely stir.
        assert most(head, faces["eyes_closed"], "left_brow_region", "right_brow_region") < 0.003, label
        assert most(head, faces["eyes_closed"], "left_cheek_region", "right_cheek_region") < 0.002, label


def test_lids_stay_closed_under_a_tense_brow(eyes, heads):
    for label, vertices, _, faces in heads:
        for eye in eyes:
            assert expressions.lid_gap(vertices + faces["eyes_closed"] + faces["brow_tension"], eye).max() < 0.0003, (label, eye.side)


def test_no_lid_goes_into_the_eye(eyes, heads):
    for label, vertices, joints, faces in heads:
        for eye in eyes:
            for name in ("eyes_closed", "lids_up", "lids_down", "brow_tension"):
                assert into_the_eye(vertices, joints, eye, vertices + faces[name]) < 0.0004, (label, eye.side, name)
            # On the way there a lid crosses the swell of the cornea, by less than a millimetre.
            # It is pushed out of it where the head is drawn.
            for share in (0.25, 0.5, 0.75):
                assert into_the_eye(vertices, joints, eye, vertices + share * faces["eyes_closed"]) < 0.001, (label, eye.side, share)


def test_the_lids_follow_a_look_up_and_a_look_down(eyes, heads):
    for label, vertices, _, faces in heads:
        for eye in eyes:
            middle = len(eye.upper) // 2
            up, down = faces["lids_up"], faces["lids_down"]
            # Up: the upper edge rises a good way and the lower a little, so the eye is wider.
            assert up[eye.upper[middle]][1] > 0.003 > up[eye.lower[middle]][1] > 0, (label, eye.side)
            assert expressions.lid_gap(vertices + up, eye).max() > expressions.lid_gap(vertices, eye).max() + 0.001
            # Down: the upper edge comes down with the eye, further than the lower, so the eye is narrower.
            assert down[eye.upper[middle]][1] < -0.004 and down[eye.lower[middle]][1] < 0, (label, eye.side)
            assert down[eye.upper[middle]][1] < down[eye.lower[middle]][1]
            assert 0.003 < expressions.lid_gap(vertices + down, eye).max() < expressions.lid_gap(vertices, eye).max() - 0.001


def test_a_face_of_the_eyes_leaves_the_mouth_alone_and_a_face_of_the_mouth_the_brow(head, heads):
    for label, _, _, faces in heads:
        for name in ("eyes_closed", "lids_up", "lids_down", "brow_tension"):
            assert most(head, faces[name], *LOWER_FACE) < 1e-7, (label, name)
            assert most(head, faces[name], "ears") < 1e-7, (label, name)
        for name in ("mouth_open", "twitch", "jaw_clench"):
            assert most(head, faces[name], *UPPER_FACE) < 0.0005, (label, name)
            assert most(head, faces[name], "upper_teeth_and_gums", "ears", "eyes") < 1e-7, (label, name)
        # Nothing moves the back of the head or the neck's foot.
        behind = head.vertices[:, 2] < -0.02
        for name, offsets in faces.items():
            assert np.linalg.norm(offsets[behind], axis=1).max() < 1e-7, (label, name)


def test_teeth_and_tongue_go_with_the_jaw_and_do_not_bend(head, heads):
    teeth, tongue = head.within("lower_teeth_and_gums"), head.within("tongue")
    for label, vertices, _, faces in heads:
        opened = vertices + faces["mouth_open"]
        for part in (teeth, tongue):
            before = np.linalg.norm(vertices[part][:, None] - vertices[part][None, ::37], axis=2)
            after = np.linalg.norm(opened[part][:, None] - opened[part][None, ::37], axis=2)
            assert np.abs(before - after).max() < 2e-6, label
        # The front teeth part by a centimetre and a half or so, and go down and back.
        front = np.flatnonzero(teeth)[np.argmax(vertices[teeth][:, 2])]
        assert 0.012 < np.linalg.norm(faces["mouth_open"][front]) < 0.022, label
        assert faces["mouth_open"][front][1] < -0.01 and faces["mouth_open"][front][2] < 0, label
        # The chin goes with them, and the upper lip mostly stays.
        assert most(head, faces["mouth_open"], "chin_region") > 0.012, label
        assert most(head, faces["mouth_open"], "upper_lip") < 0.5 * most(head, faces["mouth_open"], "lower_lip"), label
        # The lids are not dragged open or shut by it.
        assert most(head, faces["mouth_open"], "left_orbital_region", "right_orbital_region") < 0.002, label


def test_a_tense_brow_comes_down_and_in(head, eyes, heads):
    for label, _, _, faces in heads:
        tense = faces["brow_tension"]
        for eye, sign in zip(eyes, (1, -1), strict=True):
            brow = head.within(f"{eye.side}_brow_region")
            assert 0.002 < np.linalg.norm(tense[brow], axis=1).max() < 0.007, (label, eye.side)
            # Down, and toward the nose.
            assert tense[brow][:, 1].mean() < -0.0005 and sign * tense[brow][:, 0].mean() < 0, (label, eye.side)
            assert np.linalg.norm(tense[np.concatenate([eye.upper, eye.lower])], axis=1).max() < 0.0006, (label, eye.side)


def test_clenched_teeth_show_in_both_cheeks_and_nowhere_else(head, heads):
    label, vertices, _, faces = heads[0]
    clench = faces["jaw_clench"]
    moved = np.linalg.norm(clench, axis=1) > 1e-6
    assert 200 < moved.sum() < 1500
    assert np.linalg.norm(clench, axis=1).max() == pytest.approx(expressions.CLENCH, rel=0.05)
    # Over the cheek in front of each ear, out of the surface, the same on both sides.
    assert (np.abs(vertices[moved][:, 0]) > 0.035).all() and (vertices[moved][:, 1] < 0.29).all()
    outward = expressions.normals(head, vertices)
    assert ((clench[moved] * outward[moved]).sum(axis=1) > 0).all()
    assert np.abs(np.linalg.norm(clench, axis=1) - np.linalg.norm(clench[head.mirror], axis=1)).max() < 0.0002


def test_a_twitch_is_small_and_on_one_side(head, heads):
    for label, vertices, _, faces in heads:
        twitch = faces["twitch"]
        skin = head.within("skin_exterior")
        left = np.linalg.norm(twitch[skin & (vertices[:, 0] > 0.01)], axis=1).max()
        right = np.linalg.norm(twitch[skin & (vertices[:, 0] < -0.01)], axis=1).max()
        assert 0.001 < left < 0.004 and right < 0.6 * left, label
        assert most(head, twitch, "lower_teeth_and_gums", "tongue") < 1e-7, label


def test_an_eye_is_a_ball_with_a_smaller_ball_standing_out_of_its_front(eyes, heads):
    for label, vertices, joints, _ in heads:
        for eye in eyes:
            shape = expressions.eye_shape(vertices, joints, eye)
            assert set(shape) == {"radius", "corneaAhead", "corneaRadius"}
            # The eye is about three centimetres across, and its cornea stands a millimetre and a half out of it.
            assert 0.013 < shape["radius"] < 0.016, (label, eye.side)
            proud = shape["corneaAhead"] + shape["corneaRadius"] - shape["radius"]
            assert 0.001 < proud < 0.003, (label, eye.side)
            assert shape["corneaRadius"] < 0.6 * shape["radius"], (label, eye.side)
            # Every vertex of the eye's surface lies on one ball or the other, to a seventh of a millimetre where the two meet.
            away = vertices[np.unique(eye.ball)] - joints[eye.joint]
            on_eye = np.abs(np.linalg.norm(away, axis=1) - shape["radius"])
            on_cornea = np.abs(np.linalg.norm(away - [0, 0, shape["corneaAhead"]], axis=1) - shape["corneaRadius"])
            assert np.minimum(on_eye, on_cornea).max() < 0.00015, (label, eye.side)


def test_a_closed_lid_rises_over_the_cornea(eyes, heads):
    for label, vertices, joints, faces in heads:
        closed = vertices + faces["eyes_closed"]
        for eye in eyes:
            shape = expressions.eye_shape(vertices, joints, eye)
            away = closed[eye.lids] - joints[eye.joint]
            far = np.linalg.norm(away, axis=1)
            off = np.degrees(np.arccos(away[:, 2] / far))
            level = np.abs(np.degrees(np.arcsin(away[:, 1] / far))) < 14
            # Over the middle of the cornea the skin of the lid stands higher off the eye than beside it,
            # by about what the cornea stands out, a millimetre and a half: less where the lid is
            # itself thicker toward its corners.
            over = np.median((far - shape["radius"])[(off < 9) & level])
            beside = np.median((far - shape["radius"])[(off > 26) & (off < 40) & level])
            assert 0.0006 < over - beside < 0.0026, (label, eye.side, over - beside)


def test_the_swell_of_a_lid_is_the_height_of_the_cornea_under_it(eyes, heads):
    _, vertices, joints, _ = heads[0]
    eye = eyes[0]
    shape = expressions.eye_shape(vertices, joints, eye)
    centre = joints[eye.joint]
    high = shape["corneaAhead"] + shape["corneaRadius"] - shape["radius"]

    def at(degrees: float, out: float) -> np.ndarray:
        turn = np.radians(degrees)
        return centre + (shape["radius"] + out) * np.array([np.sin(turn), 0.0, np.cos(turn)])

    lid = 0.0035
    rise = expressions.swell(np.array([at(off, lid) for off in (0, 10, 20, 30, 45, 90, 180)]), centre, shape)
    assert rise[0] == pytest.approx(high, abs=2e-5)
    assert (np.diff(rise) < 0).all() and rise[3] < 0.0001 and rise[-1] < 1e-9
    # Skin further from the eye takes less of it, and the brow none.
    further = expressions.swell(np.array([at(0, out) for out in (0.004, expressions.LID, 0.008, expressions.BROW, 0.02)]), centre, shape)
    assert further[0] == pytest.approx(high, abs=2e-5) and further[1] == pytest.approx(further[0], abs=1e-9)
    assert further[2] == pytest.approx(further[0] / 2, rel=1e-6)
    assert abs(further[3]) < 1e-12 and further[4] == 0
