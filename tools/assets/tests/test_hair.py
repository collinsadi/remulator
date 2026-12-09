"""Where hair grows on a head: inside a hairline drawn through the head's own sites, and along the brows."""

import re
from pathlib import Path

import numpy as np
import pytest

from remulator_assets import hair, sites, uvspace

ENGINE_CONTACT = Path(__file__).resolve().parents[3] / "packages" / "engine" / "src" / "lens" / "contact.ts"


def sets_of_the_engine() -> tuple[set[str], set[str]]:
    """The sites the engine holds to be on bare skin in everyone, and those it holds to be at the hairline."""
    text = ENGINE_CONTACT.read_text(encoding="utf-8")
    bare = re.search(r"const BARE = new Set<Place>\(\[(.*?)\]\)", text, re.DOTALL)
    line = re.search(r"const HAIRLINE = new Set<Place>\(\[(.*?)\]\)", text, re.DOTALL)
    assert bare and line
    return set(re.findall(r"'(\w+)'", bare[1])), set(re.findall(r"'(\w+)'", line[1]))


@pytest.fixture(scope="module")
def heads(head, sampler):
    """A few heads at rest, each with its frame of sites and its joints: the model's middle head, and those of three seeds."""
    made = []
    for identity in (None, sampler.identity(27), sampler.identity(4), sampler.identity(61)):
        rest = np.asarray(head.shape(identity), dtype=np.float64)
        made.append((rest, np.asarray(head.joints_of(identity), dtype=np.float64), sites.measure(head, rest)))
    return made


def test_a_head_is_seen_from_the_middle_of_its_ring_of_sites(heads):
    for _, _, frame in heads:
        seen = hair.seen_from(frame)
        round_, above = seen.of(np.stack([frame.sites[name] for name in ("Fpz", "T7", "Oz", "T8", "Cz", "Nz", "Iz")]))
        assert abs(round_[0]) < 1 and 80 < round_[1] < 100 and abs(abs(round_[2]) - 180) < 1 and -100 < round_[3] < -80
        assert np.abs(above[:4]).max() < 10 and above[4] > 80 and above[5] < -8 and above[6] < -8
        for first, second in ((seen.front, seen.left), (seen.front, seen.up), (seen.left, seen.up)):
            assert abs(first @ second) < 1e-12
        assert np.allclose(np.cross(seen.front, seen.left), seen.up)


def test_the_hairline_runs_round_from_the_forehead_to_the_nape_through_the_sites(heads):
    for _, _, frame in heads:
        rounds, aboves = hair.line_of(frame)
        assert rounds[0] == 0 and rounds[-1] == 180 and (np.diff(rounds) > 0).all()
        seen = hair.seen_from(frame)
        forehead, nape = seen.of(frame.sites["AFz"][None])[1][0], seen.of(frame.sites["Iz"][None])[1][0]
        assert aboves[0] == pytest.approx(forehead - 2.0) and aboves[-1] < nape - 15
        # It is highest over the forehead and comes down in front of the ear, where a sideburn ends.
        assert aboves.argmax() == 0 and aboves[:7].min() < aboves[0] - 35


def test_the_sites_the_engine_holds_to_be_bare_are_bare_and_the_rest_are_under_hair(heads):
    bare, line = sets_of_the_engine()
    assert {"Fpz", "Fp1", "TP9", "M2"} <= bare and {"AFz", "F7"} <= line
    for rest, _, frame in heads:
        grown = hair.at_sites(frame, 9)
        assert set(grown) == set(frame.sites) and len(grown) == 77
        for name, much in grown.items():
            if name in bare:
                assert much <= 0.02, name
            elif name not in line:
                assert much >= 0.98, name
        # A site at the hairline has the line within reach of it: hair on one side of it and none on the other.
        about = hair.scalp(rest, frame, 9)
        for name in line:
            near = np.linalg.norm(rest - frame.sites[name], axis=1) < 0.03
            assert about[near].min() < 0.1 and about[near].max() > 0.9, name


def test_hair_comes_in_over_a_few_millimetres_and_a_seed_only_moves_its_edge(heads):
    rest, _, frame = heads[1]
    first, second = hair.scalp(rest, frame, 3), hair.scalp(rest, frame, 4)
    assert first.min() == 0.0 and first.max() == 1.0
    assert np.array_equal(first, hair.scalp(rest, frame, 3))
    moved = first != second
    assert 0.005 < moved.mean() < 0.2
    # Whatever the seed, what differs is at the edge: no vertex is bare for one and fully grown for the other.
    assert not ((first == 0.0) & (second == 1.0)).any() and not ((first == 1.0) & (second == 0.0)).any()
    # The top and the back of the head are under hair, the face and the neck are not.
    seen = hair.seen_from(frame)
    round_, above = seen.of(rest)
    assert first[above > 40].min() == 1.0 and first[(np.abs(round_) < 25) & (above < 5)].max() == 0.0


def test_a_brow_lies_over_each_eye_and_nowhere_else(head, heads):
    for rest, joints, _ in heads:
        grown = hair.brows(rest, joints, head.joint_names, 5)
        skin = head.within("skin_exterior")
        assert grown.min() == 0.0 and grown[skin].max() > 0.8
        for side, sign in (("left", 1.0), ("right", -1.0)):
            eye = joints[head.joint_names.index(f"{side}_eye")]
            mine = skin & (grown > 0.5) & (rest[:, 0] * sign > 0)
            assert mine.sum() > 8
            # Above the eye and in front of it, from near the nose out past the eye's far corner.
            assert (rest[mine][:, 1] > eye[1] + 0.012).all() and (rest[mine][:, 1] < eye[1] + 0.036).all()
            assert (rest[mine][:, 2] > eye[2] - 0.03).all()
            reach = (rest[mine][:, 0] - eye[0]) * sign
            assert reach.min() < -0.008 and reach.max() > 0.012 and reach.min() > -0.03 and reach.max() < 0.032
        # None between the brows, on the lids or on the forehead.
        middle = skin & (np.abs(rest[:, 0]) < 0.006)
        assert grown[middle].max() < 0.3


def test_a_finer_brow_lies_inside_the_fuller_one(head, heads):
    for rest, joints, _ in heads:
        full = hair.brows(rest, joints, head.joint_names, 5)
        fine = hair.brows(rest, joints, head.joint_names, 5, hair.BROW_FULL["female"])
        # Nowhere does the finer brow grow more than the fuller, and it covers less of the skin.
        assert (fine <= full + 1e-9).all()
        assert 4 < (fine > 0.5).sum() < (full > 0.5).sum()
    # The thickest brow is the one every other is measured against.
    assert hair.BROW_FULL["male"] == 1.0 and 0.5 < hair.BROW_FULL["female"] < 1.0


def test_the_picture_is_the_scalp_in_red_and_the_brows_in_green_with_no_hair_on_an_ear_or_inside_the_head(head, heads):
    rest, joints, frame = heads[1]
    layout = uvspace.skin_layout(head, 256)
    picture = hair.picture(head, rest, joints, frame, layout, 27)
    assert picture.shape == (256, 256, 3) and picture.dtype == np.uint8 and picture[:, :, 2].max() == 0
    covered = layout.covered
    scalp = picture[:, :, 0][covered]
    assert 0.2 < (scalp > 127).mean() < 0.4 and ((scalp > 5) & (scalp < 250)).mean() < 0.06
    assert 20 < (picture[:, :, 1][covered] > 127).sum() < 0.01 * covered.sum()
    # No texel is both scalp and brow.
    assert not ((picture[:, :, 0] > 127) & (picture[:, :, 1] > 127)).any()
    ears = layout.of(head.group("ears").astype(np.float64))[covered] > 0.95
    inside = layout.of(1.0 - head.group("skin_exterior").astype(np.float64))[covered] > 0.95
    assert picture[covered][ears | inside][:, :2].max() <= 2
    assert np.array_equal(picture, hair.picture(head, rest, joints, frame, layout, 27))
