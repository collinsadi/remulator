"""The poses a sleeper is seen in: written joint by joint, worked out for a sleeper, and set down."""

import re
from pathlib import Path

import numpy as np
import pytest

from remulator_assets import bedding, bodies, poses, rig
from remulator_assets.poses import POSES, Pose, Turn, aim, facing, steps

# A sleeper small enough to write here: a trunk, and on each side an arm of three joints with the three fingers a pose asks after.
NAMES = ("root", "spine01", "neck", "head") + tuple(
    f"{part}_{side}" for side in "LR" for part in ("upperarm01", "lowerarm01", "lowerarm02", "wrist", "finger2-1", "finger3-1", "finger3-2", "finger3-3", "finger5-1")
)
PARENTS = (-1, 0, 1, 2, 1, 4, 5, 6, 7, 7, 9, 10, 7, 1, 13, 14, 15, 16, 16, 18, 19, 16)


def little() -> np.ndarray:
    left = {
        "upperarm01": (0.2, 0.5, 0.0),
        "lowerarm01": (0.5, 0.5, 0.0),
        "lowerarm02": (0.6, 0.5, 0.0),
        "wrist": (0.8, 0.5, 0.0),
        "finger2-1": (0.9, 0.5, 0.03),
        "finger3-1": (0.9, 0.5, 0.0),
        "finger3-2": (0.94, 0.5, 0.0),
        "finger3-3": (0.97, 0.5, 0.0),
        "finger5-1": (0.9, 0.5, -0.03),
    }
    trunk = [(0.0, 0.0, 0.0), (0.0, 0.5, 0.0), (0.0, 0.6, 0.0), (0.0, 0.7, 0.0)]
    return np.array(trunk + list(left.values()) + [(-x, y, z) for x, y, z in left.values()])


def where(turns: np.ndarray, joints: np.ndarray, name: str) -> np.ndarray:
    turn, move = rig.turned(joints, PARENTS, turns)
    place = NAMES.index(name)
    return turn[place] @ joints[place] + move[place]


def test_a_turn_written_as_a_matrix_comes_back_as_the_same_axis_and_angle():
    random = np.random.default_rng(3)
    for _ in range(50):
        turn = random.normal(size=3)
        turn *= random.uniform(0.0, 3.1) / np.linalg.norm(turn)
        assert np.allclose(poses.as_vector(rig.rotation(turn)), turn, atol=1e-9)
    assert np.allclose(poses.as_vector(np.eye(3)), 0.0)
    # Half a turn has two names, an axis and its opposite: either gives the same turn back.
    half = poses.as_vector(rig.rotation(np.array([0.0, np.pi, 0.0])))
    assert np.allclose(rig.rotation(half), rig.rotation(np.array([0.0, np.pi, 0.0])), atol=1e-9)


def test_an_aim_points_a_limb_whatever_the_joints_above_it_have_done():
    joints = little()
    pose = Pose("", "root", {"L": "bed", "R": "bed"}, {"spine01": steps(("z", 30), ("x", 20)), "upperarm01_L": aim(0.0, -1.0, 0.0), "lowerarm01_L": aim(0.0, 0.0, 2.0)})
    turns = poses.turns_of(pose, NAMES, PARENTS, joints)
    upper = where(turns, joints, "lowerarm01_L") - where(turns, joints, "upperarm01_L")
    fore = where(turns, joints, "wrist_L") - where(turns, joints, "lowerarm01_L")
    assert np.allclose(upper / np.linalg.norm(upper), [0.0, -1.0, 0.0]) and np.allclose(fore / np.linalg.norm(fore), [0.0, 0.0, 1.0])
    assert np.linalg.norm(upper) == pytest.approx(0.3) and np.linalg.norm(fore) == pytest.approx(0.3)
    # The first joint lays the whole sleeper down, and an aim is still in the body's own axes: toward the feet is then along the bed.
    laid = Pose("", "root", {"L": "bed", "R": "bed"}, {**pose.turns, "root": steps(("x", -90))})
    turns = poses.turns_of(laid, NAMES, PARENTS, joints)
    upper = where(turns, joints, "lowerarm01_L") - where(turns, joints, "upperarm01_L")
    assert np.allclose(upper / np.linalg.norm(upper), [0.0, 0.0, 1.0])


def test_steps_are_made_in_the_axes_the_one_before_has_left_and_a_twist_is_about_the_limb():
    joints = little()
    turns = poses.turns_of(Pose("", "root", {"L": "bed", "R": "bed"}, {"root": steps(("x", -90), ("y", 90))}), NAMES, PARENTS, joints)
    assert np.allclose(rig.rotation(turns[0]), rig.rotation(np.radians([-90.0, 0, 0])) @ rig.rotation(np.radians([0, 90.0, 0])))
    # Lying on the left side: the left is down, the head still toward where it was when lying on the back.
    turned, _ = rig.turned(joints, PARENTS, turns)
    assert np.allclose(turned[0] @ [1.0, 0, 0], [0, -1.0, 0]) and np.allclose(turned[0] @ [0, 1.0, 0], [0, 0, -1.0])
    twisted = poses.turns_of(Pose("", "root", {"L": "bed", "R": "bed"}, {"lowerarm01_L": Turn(twist=90)}), NAMES, PARENTS, joints)
    assert np.allclose(where(twisted, joints, "wrist_L"), joints[NAMES.index("wrist_L")])
    assert np.allclose(where(twisted, joints, "finger2-1_L") - where(twisted, joints, "wrist_L"), [0.1, -0.03, 0.0])


def test_a_palm_is_turned_to_face_as_nearly_as_a_twist_can_bring_it_and_fingers_bend_toward_it():
    joints = little()
    pose = Pose("", "root", {"L": "bed", "R": "bed"}, {"lowerarm02_*": facing(0.0, -1.0, 0.0), "finger3-1_*": Turn(curl=90)})
    turns = poses.turns_of(pose, NAMES, PARENTS, joints)
    for side, out in (("L", 1.0), ("R", -1.0)):
        wrist = where(turns, joints, f"wrist_{side}")
        across = where(turns, joints, f"finger2-1_{side}") - where(turns, joints, f"finger5-1_{side}")
        palm = np.cross(where(turns, joints, f"finger5-1_{side}") - wrist, where(turns, joints, f"finger2-1_{side}") - wrist) * out
        assert np.allclose(palm / np.linalg.norm(palm), [0.0, -1.0, 0.0], atol=1e-9)
        assert np.allclose(np.abs(across), [0.0, 0.0, 0.06], atol=1e-9)
        # The finger's second joint has gone a quarter of the way round the first, toward where the palm faces.
        assert np.allclose(where(turns, joints, f"finger3-2_{side}") - where(turns, joints, f"finger3-1_{side}"), [0.0, -0.04, 0.0], atol=1e-9)


def test_both_sides_at_once_and_a_pose_the_other_way_round_are_mirror_images():
    joints = little()
    pose = Pose("one way", "root", {"L": "top", "R": "bed"}, {"spine01": steps(("y", 20)), "upperarm01_L": aim(0.3, -1.0, 0.4, twist=25), "lowerarm02_*": steps(("z", 15), ("x", 10))})
    other = pose.mirrored("the other")
    assert other.hands == {"L": "bed", "R": "top"} and other.about == "the other" and set(other.turns) == {"spine01", "upperarm01_R", "lowerarm02_*"}
    ours, theirs = poses.turns_of(pose, NAMES, PARENTS, joints), poses.turns_of(other, NAMES, PARENTS, joints)
    for place, name in enumerate(NAMES):
        twin = NAMES.index(name[:-1] + ("R" if name.endswith("L") else "L")) if name[-2:] in ("_L", "_R") else place
        assert np.allclose(theirs[twin], ours[place] * [1, -1, -1], atol=1e-9), name
    assert np.any(ours[NAMES.index("lowerarm02_R")])
    with pytest.raises(KeyError, match="does not have"):
        poses.turns_of(Pose("", "root", {}, {"tail": steps(("x", 10))}), NAMES, PARENTS, joints)
    with pytest.raises(ValueError, match="first joint"):
        poses.turns_of(Pose("", "root", {}, {"root": aim(0, 1, 0)}), NAMES, PARENTS, joints)
    with pytest.raises(KeyError, match="no limb"):
        poses.turns_of(Pose("", "root", {}, {"head": aim(0, 1, 0)}), NAMES, PARENTS, joints)


def test_a_hand_is_laid_level_and_brought_down_or_up_to_what_is_under_it():
    joints = little()
    hand = joints[[NAMES.index(name) for name in ("wrist_L", "finger2-1_L", "finger3-1_L", "finger3-3_L", "finger5-1_L")]]
    ties = np.zeros((len(hand), len(NAMES)))
    ties[:, NAMES.index("wrist_L")] = 1.0
    for start in (aim(1.0, 0.6, 0.0), aim(1.0, -0.9, 0.2)):
        turns = poses.turns_of(Pose("", "root", {}, {"lowerarm01_L": start, "wrist_L": aim(1.0, 0.5, 0.3)}), NAMES, PARENTS, joints)

        def above(tried: np.ndarray) -> float:
            return float(rig.posed(hand, ties, joints, PARENTS, tried)[:, 1].min() - 0.45)

        settled = poses.settled(turns, NAMES, PARENTS, joints, "L", above)
        assert poses.ABOVE <= above(settled) < poses.ABOVE + 0.012
        run = where(settled, joints, "finger3-1_L") - where(settled, joints, "wrist_L")
        assert abs(run[1]) < 0.01
        # Only the forearm and the wrist were turned to do it.
        changed = {NAMES[place] for place in range(len(NAMES)) if not np.allclose(settled[place], turns[place])}
        assert changed <= {"lowerarm01_L", "wrist_L"}


def test_the_poses_are_the_five_ways_the_engine_has_a_sleeper_lie():
    assert list(POSES) == ["back", "left", "right", "front", "upright"]
    for pose in POSES.values():
        assert pose.about.endswith(".") and set(pose.hands) == {"L", "R"} and set(pose.hands.values()) <= set(poses.RESTS_ON)
        assert pose.rests_by in ("head", "root")
    assert POSES["right"].hands == {"L": POSES["left"].hands["R"], "R": POSES["left"].hands["L"]}


@pytest.fixture(scope="module")
def posed(sam):
    """Sam's head, his body, and his poses as they are told."""
    from remulator_assets import sleepers

    _, one, body = sam
    return one, body, sleepers.poses_of(one, body)


def laid(sam, name: str) -> dict[str, np.ndarray]:
    """Every part of the sleeper as a pose leaves it, set down."""
    from remulator_assets import sleepers

    one, body, told = sam
    turns = np.zeros((len(body.joint_names), 3))
    for joint, turn in told[name]["turns"].items():
        turns[body.joint_names.index(joint)] = turn
    parts = {part: points + told[name]["move"] for part, points in sleepers.posed(one, body, turns).items()}
    turn, move = rig.turned(body.joints, body.joint_parents, turns)
    parts["joints"] = np.einsum("jmn,jn->jm", turn, body.joints) + move + told[name]["move"]
    return parts


def hands_of(sam, parts: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    from remulator_assets import inputs

    _, body, _ = sam
    drawn = np.unique(inputs.figure().quads[body.drawn])
    hands = {}
    for side in "LR":
        # From the knuckles out: the wrist itself is inside the cuff.
        beyond = [place for place, name in enumerate(body.joint_names) if name.startswith(("metacarpal", "finger")) and name.endswith(f"_{side}")]
        hands[side] = parts["body"][body.ties[drawn][:, beyond].sum(axis=1) > 0.5]
    return hands


def test_every_pose_is_told_as_turns_of_joints_the_sleeper_has_and_a_move(posed):
    sam = posed
    _, body, told = sam
    assert list(told) == list(POSES)
    for name, pose in told.items():
        assert set(pose) <= {"about", "turns", "move", "seat"} and pose["about"] == POSES[name].about
        assert set(pose["turns"]) <= set(body.joint_names) and len(pose["move"]) == 3
        angles = {joint: np.degrees(np.linalg.norm(turn)) for joint, turn in pose["turns"].items()}
        assert all(0 < angle < 185 for angle in angles.values())
        assert max(angle for joint, angle in angles.items() if joint.startswith("finger")) < 40
    assert "seat" in told["upright"] and "seat" not in told["back"]


def test_on_the_back_the_sleeper_lies_level_with_a_hand_on_the_belly(posed):
    sam = posed
    _, body, _ = sam
    parts = laid(sam, "back")
    names = body.joint_names
    # The trunk and the legs lie on the level of Y = 0, the heels near it, and the head where a pillow would hold it.
    assert min(parts["top"][:, 1].min(), parts["trousers"][:, 1].min()) > -0.02
    assert abs(parts["trousers"][:, 1].min()) < 0.02 and 0.0 <= parts["body"][parts["body"][:, 2] > 0.5][:, 1].min() < 0.05
    assert 0.03 < parts["head"][:, 1].min() < 0.12
    # Face up, head toward -Z, and the head's joint over the middle.
    nose = parts["joints"][names.index("left_eye")] - parts["joints"][names.index("head")]
    assert nose[1] > 0.05 and parts["joints"][names.index("foot_L")][2] > 1.0
    assert np.allclose(parts["joints"][names.index("head")][[0, 2]], 0.0, atol=1e-6)
    hands = hands_of(sam, parts)
    assert 0.002 < hands["R"][:, 1].min() < 0.02
    # The left hand lies on the top: above the trunk, over it, and clear of the cloth by a few millimetres.
    assert hands["L"][:, 1].min() > 0.15 and np.abs(hands["L"][:, 0]).min() < 0.14
    places, far = bodies.nearest(hands["L"], parts["top"])
    assert 0.002 < far.min() < 0.02


def test_on_a_side_the_shoulder_and_the_hip_both_come_down_and_the_other_side_is_its_mirror_image(posed):
    sam = posed
    _, body, _ = sam
    names = body.joint_names
    left, right = laid(sam, "left"), laid(sam, "right")
    for parts, down in ((left, "L"), (right, "R")):
        up = "R" if down == "L" else "L"
        # The side lain on is under the other, shoulder and hip alike.
        for joint in ("upperarm01", "upperleg01"):
            assert parts["joints"][names.index(f"{joint}_{down}")][1] < parts["joints"][names.index(f"{joint}_{up}")][1] - 0.1
        assert abs(parts["trousers"][:, 1].min()) < 0.02 and -0.02 < parts["top"][:, 1].min() < 0.03
        assert 0.07 < parts["head"][:, 1].min() < 0.16
        # The head has come down to where a pillow holds it: the skull's side, above the neck, is under the pillow's full height.
        skull = parts["head"][parts["head"][:, 2] < -0.02]
        assert bedding.PLUMP - 0.04 < skull[:, 1].min() < bedding.PLUMP - 0.005
        hands = hands_of(sam, parts)
        # The hand of the arm lain on is on the pillow by the face, a little way into it. The other lies on the bed.
        on_pillow = hands[down]
        stands = bedding.stands(on_pillow[:, 0], on_pillow[:, 2])
        assert (stands > 0.05).mean() > 0.6
        assert 0.002 < (on_pillow[:, 1] - np.maximum(stands - poses.SINKS, 0.0)).min() < 0.02
        assert 0.002 < hands[up][:, 1].min() < 0.02
    # No sleeper is quite the same on both sides, the head least of all: to within a centimetre.
    for part in ("top", "trousers", "body"):
        low, high = left[part].min(axis=0), left[part].max(axis=0)
        assert np.allclose(right[part].min(axis=0), [-high[0], low[1], low[2]], atol=0.012)
        assert np.allclose(right[part].max(axis=0), [-low[0], high[1], high[2]], atol=0.012)
    # On the left side the face looks toward +X.
    assert (left["joints"][names.index("left_eye")] - left["joints"][names.index("head")])[0] > 0.05


def test_on_the_front_the_face_is_turned_aside_and_the_hands_lie_on_the_bed(posed):
    sam = posed
    _, body, _ = sam
    names = body.joint_names
    parts = laid(sam, "front")
    # The chest is under the back: the spine's joints lie above the top's lowest cloth by most of a trunk.
    assert parts["joints"][names.index("spine02")][1] > parts["top"][:, 1].min() + 0.08
    assert abs(parts["top"][:, 1].min()) < 0.02 and parts["trousers"][:, 1].min() > -0.02
    eyes = (parts["joints"][names.index("left_eye")] + parts["joints"][names.index("right_eye")]) / 2 - parts["joints"][names.index("head")]
    assert abs(eyes[0]) > 0.06 and parts["head"][:, 1].min() > -0.02
    # The neck is bent back to where a pillow holds the head: neither on the bed nor above the pillow.
    skull = parts["head"][parts["head"][:, 2] < -0.02]
    assert 0.06 < skull[:, 1].min() < bedding.PLUMP - 0.03
    for hand in hands_of(sam, parts).values():
        assert 0.002 < hand[:, 1].min() < 0.02


def test_upright_the_sleeper_sits_with_the_feet_on_the_floor_and_the_hands_on_the_thighs(posed):
    sam = posed
    _, body, told = sam
    names = body.joint_names
    parts = laid(sam, "upright")
    assert min(points[:, 1].min() for part, points in parts.items() if part != "joints") == pytest.approx(0.0, abs=1e-6)
    assert parts["body"][:, 1].min() < 0.001 and 0.35 < told["upright"]["seat"] < 0.55
    assert np.allclose(parts["joints"][names.index("root")][[0, 2]], 0.0, atol=1e-6)
    assert 1.15 < parts["joints"][names.index("head")][1] < 1.45
    # The thighs are nearly level and the shins nearly upright.
    for side in "LR":
        hip, knee, ankle = (parts["joints"][names.index(f"{joint}_{side}")] for joint in ("upperleg01", "lowerleg01", "foot"))
        assert abs(hip[1] - knee[1]) < 0.06 and knee[2] > hip[2] + 0.3
        assert np.linalg.norm((knee - ankle)[[0, 2]]) < 0.08
    for hand in hands_of(sam, parts).values():
        # The cloth is coarse: the nearest of its vertices may be a few centimetres along the thigh from the hand.
        places, far = bodies.nearest(hand, parts["trousers"])
        assert 0.002 < far.min() < 0.035 and hand[:, 1].min() > told["upright"]["seat"]


def test_one_who_lies_on_the_front_has_the_head_turned_as_far_as_the_engine_takes_it_to_be():
    # The engine works out which electrodes are lain on from how far the head is turned. The pose that is seen has it turned as far.
    contact = Path(__file__).resolve().parents[3] / "packages" / "engine" / "src" / "params" / "contact.ts"
    said = re.search(r"'contact\.prone_turn',\s*([0-9.]+)", contact.read_text(encoding="utf-8"))
    assert said and float(said[1]) == poses.PRONE_TURN
