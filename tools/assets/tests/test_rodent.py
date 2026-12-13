"""The laboratory rat: its two files read, its poses, its coat, the places on its head, and the file the stage reads.

The readers are tried on small files made here. The rest is tried on the rat itself, where its files have been
fetched: npm run assets -- fetch rodent rodent-skin."""

import json
import struct

import numpy as np
import pytest

from remulator_assets import rodent
from remulator_assets.gnm import rotation
from remulator_assets.lock import load_lock
from remulator_assets.paths import CACHE_DIR
from remulator_assets.rig import turned

SKELETON = """<mujoco>
  <compiler angle="radian"/>
  <default>
    <joint type="hinge" limited="true"/>
    <default class="spine"><joint axis="0 1 0" range="-0.5 0.5"/></default>
  </default>
  <worldbody>
    <body name="torso" pos="0 0 0.05" childclass="spine">
      <body name="pelvis" pos="-0.03 0 0">
        <joint name="pelvis_bend" pos="0.01 0 0"/>
      </body>
    </body>
  </worldbody>
</mujoco>"""


def skin_file(points, faces, bones) -> bytes:
    """A skin in MuJoCo's binary form: each bone as its name, where it stood, how it was turned, and the points it holds."""
    data = struct.pack("<4i", len(points), 0, len(faces), len(bones))
    data += np.asarray(points, "<f4").tobytes() + np.asarray(faces, "<i4").tobytes()
    for name, bound, held in bones:
        data += name.encode("ascii").ljust(40, b"\0") + np.asarray(bound, "<f4").tobytes() + np.asarray([1, 0, 0, 0], "<f4").tobytes()
        data += struct.pack("<i", len(held)) + np.asarray([one for one, _ in held], "<i4").tobytes() + np.asarray([much for _, much in held], "<f4").tobytes()
    return data


# Two triangles, the second over the first point again from another place in the file: four points, one of them twice.
POINTS = [[0.0, 0.0, 0.0], [0.02, 0.0, 0.0], [0.0, 0.02, 0.0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.02]]
FACES = [[0, 1, 2], [3, 2, 4]]
BONES = [("torso", [0.0, 0.0, 0.05], [(0, 1.0), (1, 1.0), (2, 1.0), (3, 1.0)]), ("pelvis", [-0.03, 0.0, 0.05], [(4, 1.0)])]


def test_a_skeleton_is_read_with_its_hinges_as_its_classes_complete_them():
    torso, pelvis = rodent.read_bodies(SKELETON)
    assert (torso.name, torso.parent, torso.at, torso.hinges) == ("torso", None, (0.0, 0.0, 0.05), ())
    assert (pelvis.parent, pelvis.at) == ("torso", (-0.03, 0.0, 0.0))
    assert pelvis.hinges == (rodent.Hinge("pelvis_bend", (0.0, 1.0, 0.0), (0.01, 0.0, 0.0), -0.5, 0.5),)


@pytest.mark.parametrize(
    "change, said",
    [
        (lambda text: text.replace('angle="radian"', 'angle="degree"'), "radians"),
        (lambda text: text.replace('limited="true"', 'limited="false"'), "no range"),
        (lambda text: text.replace('name="pelvis" ', ""), "no name"),
        (lambda text: text.replace("</worldbody>", '<body name="other"/></worldbody>'), "one tree"),
        (lambda text: text.replace("<mujoco>", "<mujoco"), "not XML"),
    ],
)
def test_a_skeleton_that_is_not_the_rat_is_refused(change, said):
    with pytest.raises(rodent.NotARat, match=said):
        rodent.read_bodies(change(SKELETON))


def test_a_skin_is_read_with_how_much_each_bone_holds_each_point():
    skin = rodent.read_skin(skin_file(POINTS, FACES, BONES))
    assert skin.bones == ("torso", "pelvis")
    assert skin.points.shape == (5, 3) and skin.faces.tolist() == FACES
    assert skin.holds[:, 0].tolist() == [1, 1, 1, 1, 0] and skin.holds[:, 1].tolist() == [0, 0, 0, 0, 1]
    assert skin.bound[1].tolist() == pytest.approx([-0.03, 0.0, 0.05])


@pytest.mark.parametrize(
    "data, said",
    [
        (skin_file(POINTS, FACES, BONES)[:-4], "ends before"),
        (skin_file(POINTS, FACES, BONES) + b"\0\0\0\0", "goes on past"),
        (skin_file(POINTS, [[0, 1, 9]], BONES), "does not have"),
        (skin_file(POINTS, FACES, [BONES[0], ("pelvis", [0.0, 0.0, 0.0], [(4, 0.5)])]), "held wholly"),
    ],
)
def test_a_skin_that_is_not_whole_is_refused(data, said):
    with pytest.raises(rodent.NotARat, match=said):
        rodent.read_skin(data)


def test_points_in_one_place_are_made_one_and_a_face_is_kept_once():
    skin = rodent.read_skin(skin_file(POINTS, [*FACES, [2, 1, 0], [0, 3, 1]], BONES))
    one = rodent.joined(skin)
    assert len(one.points) == 4
    # The face written again the other way round is kept once, and the face whose corners became two points is gone.
    assert one.faces.tolist() == [[0, 1, 2], [0, 2, 3]]


def test_the_rat_is_set_out_in_gltf_axes_and_turned_by_its_hinges_within_their_ranges():
    rat = rodent.read(SKELETON, skin_file(POINTS, FACES, BONES))
    assert rat.joints == ("torso", "pelvis") and rat.parents == (-1, 0)
    # MuJoCo's x forward, y left and z up are glTF's z, x and y.
    assert rodent.gl([1.0, 2.0, 3.0]).tolist() == [2.0, 3.0, 1.0]
    assert np.allclose(rat.holds.sum(axis=1), 1.0)
    turns = rodent.turns_of(rat, {"pelvis_bend": 0.3})
    assert turns[1] == pytest.approx([0.3, 0.0, 0.0]) and turns[0] == pytest.approx([0.0, 0.0, 0.0])
    with pytest.raises(rodent.NotARat, match="not 0.600"):
        rodent.turns_of(rat, {"pelvis_bend": 0.6})
    with pytest.raises(rodent.NotARat, match="no hinge tail"):
        rodent.turns_of(rat, {"tail": 0.1})


def test_the_least_turn_takes_one_way_to_another_even_the_opposite_one():
    generator = np.random.default_rng(3)
    for _ in range(20):
        one, other = generator.normal(size=3), generator.normal(size=3)
        moved = rodent._rotation_between(one, other) @ one
        assert moved / np.linalg.norm(moved) == pytest.approx(other / np.linalg.norm(other), abs=1e-9)
    half = rodent._rotation_between(np.array([0.0, 0.0, 1.0]), np.array([0.0, 0.0, -1.0]))
    assert half @ np.array([0.0, 0.0, 1.0]) == pytest.approx([0.0, 0.0, -1.0], abs=1e-9)
    assert rotation(np.zeros(3)) == pytest.approx(rodent._rotation_between(np.ones(3), np.ones(3)))


# ---------------------------------------------------------------------------------------------- the rat itself


@pytest.fixture(scope="session")
def rat() -> rodent.Rat:
    sources = load_lock()
    skeleton, skin = CACHE_DIR / sources["rodent"].file, CACHE_DIR / sources["rodent-skin"].file
    if not (skeleton.exists() and skin.exists()):
        pytest.skip("the rat's files have not been fetched: npm run assets -- fetch rodent rodent-skin")
    return rodent.read(skeleton.read_text(encoding="utf-8"), skin.read_bytes())


@pytest.fixture(scope="session")
def poses(rat) -> dict[str, np.ndarray]:
    return {name: rodent.pose_turns(rat, name) for name in rodent.POSES}


def joints_at(rat: rodent.Rat, turns: np.ndarray) -> np.ndarray:
    turn, move = turned(rat.at, rat.parents, turns)
    return np.einsum("jab,jb->ja", turn, rat.at) + move


def test_the_rat_has_its_skeleton_and_a_skin_each_point_of_which_is_held_by_at_most_four_joints(rat):
    assert len(rat.joints) == 65 and rat.joints[rat.parents.index(-1)] == "torso"
    assert {"skull", "pelvis", "vertebra_C1", "vertebra_C30", "hand_L", "foot_R"} <= set(rat.joints)
    assert np.allclose(rat.holds.sum(axis=1), 1.0) and ((rat.holds > 0).sum(axis=1) <= 4).all()
    assert np.allclose(np.linalg.norm(rat.normals, axis=1), 1.0)
    # It faces +z, its left at +x, and stands about the size of an adult rat: some twenty centimetres to the root of its tail.
    nose, rump = rat.points[:, 2].max(), rat.at[rat.joint("vertebra_C1")][2]
    assert 0.15 < nose - rump < 0.3
    assert rat.at[rat.joint("hand_L")][0] > 0 > rat.at[rat.joint("hand_R")][0]


def test_each_pose_sets_the_rat_on_the_floor(rat, poses):
    for name, turns in poses.items():
        lowest = rodent.pose_points(rat, turns)[:, 1].min() + rodent.set_down(rat, turns)[1]
        assert lowest == pytest.approx(0.0, abs=1e-9), name


def test_a_sleeping_rat_lies_low_on_the_floor_and_not_up_on_its_legs(rat, poses):
    # An adult rat curled asleep is some 6 to 8 cm high; crouched awake, with its head up, half as high again.
    high = {name: float((rodent.pose_points(rat, turns) + rodent.set_down(rat, turns))[:, 1].max()) for name, turns in poses.items()}
    for name in ("curled", "slack"):
        assert high[name] < 0.085, (name, high[name])
        assert high[name] < 0.7 * high["awake"], (name, high)


def test_a_sleeping_rat_s_tail_lies_on_the_floor_around_it_clear_of_its_body(rat, poses):
    tail = [place for place, name in enumerate(rat.joints) if name.startswith("vertebra_C")]
    owner = rat.holds.argmax(axis=1)
    for name in ("curled", "slack"):
        turns = poses[name]
        points = rodent.pose_points(rat, turns)
        body = points[~np.isin(owner, tail)]
        floor = body[:, 1].min()
        # Its root comes down from the rump over the first few centimetres: from halfway along, it lies on the floor.
        joints = joints_at(rat, turns)[tail[len(tail) // 2 :]]
        assert (joints[:, 1] < floor + 0.006).all(), name
        nearest = np.linalg.norm(joints[:, None, :] - body[None, :, :], axis=2).min(axis=1)
        assert (nearest > 0.0015).all(), (name, nearest.min())


def test_a_hinge_a_pose_names_keeps_its_angle_as_the_rest_of_the_tail_is_laid(rat):
    angles = rodent.laid(rat, {"vertebra_C1_extend": 0.1}, (0.0, 0.0, 0.0), "extend", sweeps=1)
    assert angles["vertebra_C1_extend"] == 0.1
    assert {"vertebra_C2_extend", "vertebra_C27_extend"} <= set(angles)


def test_the_coat_is_bare_at_the_nose_and_paws_long_on_the_back_and_short_about_the_eyes_and_on_the_ears(rat):
    fur = rodent.fur_of(rat)
    tip = rat.points[:, 2].max()
    nose = rat.points[:, 2] > tip - rodent._NOSE_BARE
    assert nose.sum() > 3 and (fur[nose] == 0.0).all()
    paws = [rat.joint(name) for name in rat.joints if name.startswith(("hand", "finger", "foot", "toe"))]
    held = rat.holds[:, paws].sum(axis=1) > 0.97
    assert held.sum() > 50 and (fur[held] < 0.0004).all()
    assert fur.max() == pytest.approx(0.008, abs=1e-4)
    for at, _ in rodent._sockets(rat):
        near = np.linalg.norm(rat.points - at, axis=1) < rodent._EYE_SHORT
        assert near.any() and (fur[near] <= rodent._EYE_COAT + 1e-12).all()
    skull = rat.holds[:, rat.joint("skull")] > 0.5
    ears = skull & (rat.points[:, 1] > rodent._EAR_ABOVE) & (np.abs(rat.points[:, 0]) > 0.004)
    assert ears.any() and (fur[ears] <= rodent._EAR_COAT).all()


def test_the_places_on_the_head_are_where_a_rat_has_them(rat):
    head = rodent.head_of(rat)
    left, right = (np.array(eye["at"]) for eye in head["eyes"])
    assert left[0] > 0.006 and right[0] < -0.006 and abs(left[0] + right[0]) < 0.002
    assert np.array(head["eyes"][0]["facing"])[0] > 0.5 and np.array(head["eyes"][1]["facing"])[0] < -0.5
    cap = np.array(head["cap"]["at"])
    assert abs(cap[0]) < 0.003 and cap[1] > left[1] and cap[2] < left[2]
    assert np.array(head["cap"]["facing"])[1] > 0.5
    for pad in head["whiskers"]:
        assert pad["at"][2] > left[2] + 0.015
    assert head["nose"][2] > max(pad["at"][2] for pad in head["whiskers"])


def test_the_file_the_stage_reads_has_the_skin_its_joints_its_coat_and_the_head_s_places(rat):
    description, data = rodent.describe(rat)
    json.dumps(description)
    assert description["buffers"][0]["byteLength"] == len(data) and len(data) % 4 == 0
    attributes = description["meshes"][0]["primitives"][0]["attributes"]
    assert set(attributes) == {"POSITION", "NORMAL", "TANGENT", "JOINTS_0", "WEIGHTS_0", "_FUR"}
    sizes = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    widths = {5121: 1, 5123: 2, 5126: 4}
    for accessor in description["accessors"]:
        view = description["bufferViews"][accessor["bufferView"]]
        assert accessor["count"] * sizes[accessor["type"]] * widths[accessor["componentType"]] == view["byteLength"]
        assert view["byteOffset"] + view["byteLength"] <= len(data)
    assert [node["name"] for node in description["nodes"][:-1]] == list(rat.joints)
    assert set(description["nodes"][-1]["extras"]["head"]) == {"joint", "eyes", "whiskers", "cap", "nose"}


def test_the_file_of_poses_tells_each_what_it_is_and_how_far_the_rat_is_moved_to_the_floor(rat):
    told = rodent.poses_of(rat)
    assert set(told) == {"awake", "curled", "slack"}
    for pose in told.values():
        assert pose["about"] and pose["turns"] and len(pose["move"]) == 3
        assert set(pose["turns"]) <= set(rat.joints)
