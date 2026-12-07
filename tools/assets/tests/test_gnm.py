"""The head model as this tool reads it. These tests need the model's file and the sampler's weights
in the cache, and are skipped where they have not been fetched: nothing here asks the network."""

import numpy as np
import pytest

from remulator_assets import gnm
from remulator_assets.lock import load_lock
from remulator_assets.paths import CACHE_DIR

_SOURCES = load_lock()
_HEAD = CACHE_DIR / _SOURCES["gnm-head"].file
_UNPACKED = CACHE_DIR / f"genome-{_SOURCES['genome'].sha256[:12]}"
needs_inputs = pytest.mark.skipif(
    not _HEAD.exists() or not (_UNPACKED / ".unpacked").exists(),
    reason="the head model has not been fetched: npm run assets -- fetch gnm-head genome",
)


@pytest.fixture(scope="module")
def head() -> gnm.Head:
    from remulator_assets import inputs

    return inputs.head()


@pytest.fixture(scope="module")
def sampler() -> gnm.Sampler:
    from remulator_assets import inputs

    return inputs.sampler()


@needs_inputs
def test_the_model_is_the_one_this_was_written_for(head):
    assert head.version == "3.0"
    assert head.vertices.shape == (17821, 3)
    assert head.joint_names == ("neck", "head", "left_eye", "right_eye")
    assert head.joint_parents == (-1, 0, 1, 1)
    assert len(head.identity_names) == 253 and len(head.expression_names) == 383
    # The sleeper's left is +X: the face looks down +Z with Y up.
    assert head.joints[2][0] > 0 > head.joints[3][0]
    assert head.vertices[:, 2].max() > -head.vertices[:, 2].min()


@needs_inputs
def test_every_quad_is_in_one_part(head):
    parts = head.quad_parts()
    assert parts.min() == 0 and parts.max() == len(gnm.PARTS) - 1
    counts = np.bincount(parts)
    assert counts.sum() == len(head.quads)
    # Most of a head is skin.
    assert counts[gnm.PARTS.index("skin")] > 0.6 * len(head.quads)
    # Each part lies in its own unit square of the texture.
    assert head.quad_uvs.min() >= 0 and head.quad_uvs.max() <= 1


@needs_inputs
def test_a_head_is_the_template_plus_what_its_numbers_add(head):
    rng = np.random.default_rng(1)
    one, other = rng.normal(size=(2, 253)).astype(np.float32)
    assert np.array_equal(head.shape(), head.vertices)
    assert np.array_equal(head.shape(np.zeros(253)), head.vertices)
    both = head.shape(one + other) - head.vertices
    assert np.allclose(both, head.identity_offsets(one) + head.identity_offsets(other), atol=1e-5)
    with pytest.raises(ValueError, match="253 numbers"):
        head.shape(np.zeros(10))
    with pytest.raises(ValueError, match="383 numbers"):
        head.shape(None, np.zeros(10))


@needs_inputs
def test_the_blocks_of_expression_are_where_the_model_names_them(head):
    assert (head.block("left_eye_region").start, head.block("left_eye_region").stop) == (0, 100)
    assert (head.block("right_eye_region").start, head.block("right_eye_region").stop) == (100, 200)
    assert (head.block("lower_face_region").start, head.block("lower_face_region").stop) == (200, 350)
    assert (head.block("head", "identity").start, head.block("head", "identity").stop) == (0, 170)
    with pytest.raises(KeyError):
        head.block("forehead")


@needs_inputs
def test_a_turn_of_an_eye_moves_that_eye_and_nothing_else(head):
    rest, joints = head.shape(), head.joints_of()
    assert np.abs(head.posed(rest, joints, np.zeros((4, 3))) - rest).max() < 1e-6
    turns = np.zeros((4, 3))
    turns[2] = [0.0, np.radians(20), 0.0]
    turned = head.posed(rest, joints, turns)
    moved = np.linalg.norm(turned - rest, axis=1) > 1e-6
    eye = head.within("left_eye")
    assert moved.sum() > 500 and not moved[~eye].any()
    # It turns about its joint: every vertex keeps its distance from it.
    before = np.linalg.norm(rest[eye] - joints[2], axis=1)
    after = np.linalg.norm(turned[eye] - joints[2], axis=1)
    assert np.abs(before - after).max() < 1e-6
    # A turn to the sleeper's left about the upright axis carries the front of the eye toward +X.
    front = np.argmax(rest[:, 2] * eye)
    assert turned[front][0] > rest[front][0]


@needs_inputs
def test_a_turn_of_the_head_carries_the_eyes_with_it(head):
    rest, joints = head.shape(), head.joints_of()
    turns = np.zeros((4, 3))
    turns[1] = [0.0, np.radians(30), 0.0]
    turned = head.posed(rest, joints, turns)
    for eye, joint in (("left_eye", 2), ("right_eye", 3)):
        mask = head.within(eye)
        centre_before, centre_after = rest[mask].mean(axis=0), turned[mask].mean(axis=0)
        # The middle of the eye goes where a rigid turn about the head's joint sends it.
        expected = gnm.rotation(turns[1]) @ (centre_before - joints[1]) + joints[1]
        assert np.abs(centre_after - expected).max() < 1e-4, joint


@needs_inputs
def test_a_seed_is_a_head_and_another_seed_another(sampler):
    steer = np.full(sampler.traits, 1 / sampler.traits)
    one = sampler.identity(7, steer)
    assert one.shape == (253,) and np.isfinite(one).all()
    assert np.array_equal(one, sampler.identity(7, steer))
    assert not np.allclose(one, sampler.identity(8, steer))
    with pytest.raises(ValueError, match="weights"):
        sampler.identity(7, steer[:2])


@needs_inputs
def test_a_wink_closes_the_eye_it_names(head, sampler):
    left = np.linalg.norm(head.expression_offsets(sampler.expression("wink_left")), axis=1)
    right = np.linalg.norm(head.expression_offsets(sampler.expression("wink_right")), axis=1)
    sockets = {"left": head.within("left_orbital_region"), "right": head.within("right_orbital_region")}
    assert left[sockets["left"]].max() > 3 * left[sockets["right"]].max()
    assert right[sockets["right"]].max() > 3 * right[sockets["left"]].max()
    # A few millimetres: the lid's own travel.
    assert 0.003 < left.max() < 0.02
    with pytest.raises(ValueError):
        sampler.expression("wink")
