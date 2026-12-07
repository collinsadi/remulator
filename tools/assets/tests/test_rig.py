"""MakeHuman's rig as it is read here: joints that are points, and what ties each vertex to them."""

import json
from pathlib import Path

import numpy as np
import pytest

from remulator_assets import makehuman, rig
from remulator_assets.makehuman import Build, NotAFigure
from test_makehuman import small

# A rig for the small figure: one joint at a corner of its box, one half-way between two corners,
# one at the middle of its cube, and one at another corner.
BONES = {
    "top": {"head": {"strategy": "CUBE", "cube_name": "joint-top"}, "parent": "mid"},
    "side": {"head": {"strategy": "VERTEX", "vertex_index": 1}, "parent": "base"},
    "base": {"head": {"strategy": "VERTEX", "vertex_index": 0}, "parent": ""},
    "mid": {"head": {"strategy": "MEAN", "vertex_indices": [0, 6]}, "parent": "base"},
}
TIED = {
    "base": [[0, 1.0], [1, 1.0], [4, 2.0], [5, 0.5]],
    "mid": [[2, 1.0], [3, 1.0], [5, 0.5]],
    "top": [[6, 1.0], [7, 1.0]] + [[vertex, 1.0] for vertex in range(8, 16)],
    "side": [[1, 1.0]],
}


def rigged(folder: Path, bones: dict = BONES, tied: dict = TIED) -> makehuman.Figure:
    figure = makehuman.load(small(folder))
    (folder / "rigs" / "standard").mkdir(parents=True)
    (folder / "rigs" / "standard" / "rig.default.json").write_text(json.dumps(bones), encoding="utf-8")
    (folder / "rigs" / "standard" / "weights.default.json").write_text(json.dumps({"weights": tied}), encoding="utf-8")
    return figure


def test_a_rig_is_read_with_each_joint_after_the_one_above_it(tmp_path):
    figure = rigged(tmp_path)
    read = rig.load(figure)
    assert read.names == ("base", "mid", "top", "side") and read.parents == (-1, 0, 1, 0)
    joints = read.joints_of(figure.vertices)
    assert np.allclose(joints[0], figure.vertices[0]) and np.allclose(joints[3], figure.vertices[1])
    assert np.allclose(joints[1], (figure.vertices[0] + figure.vertices[6]) / 2)
    assert np.allclose(joints[2], figure.joints_of(figure.vertices)["top"])
    # A joint moves with the vertices that say where it is.
    assert np.allclose(read.joints_of(figure.vertices * 2.0), joints * 2.0)


def test_every_vertex_is_tied_to_joints_by_weights_that_add_up_to_one(tmp_path):
    read = rig.load(rigged(tmp_path))
    assert read.weights.shape == (16, 4) and np.allclose(read.weights.sum(axis=1), 1.0)
    assert read.weights[4].tolist() == [1.0, 0.0, 0.0, 0.0] and read.weights[1].tolist() == [0.5, 0.0, 0.0, 0.5]
    assert read.weights[5].tolist() == [0.5, 0.5, 0.0, 0.0]


def test_a_joint_left_out_gives_what_it_held_to_the_nearest_kept_joint_above_it(tmp_path):
    read = rig.load(rigged(tmp_path))
    fewer = read.folded({"base", "mid"})
    assert fewer.names == ("base", "mid") and fewer.parents == (-1, 0)
    assert np.allclose(fewer.weights.sum(axis=1), 1.0)
    assert fewer.weights[6].tolist() == [0.0, 1.0] and fewer.weights[1].tolist() == [1.0, 0.0]
    # A joint kept below one left out hangs from the nearest kept joint above.
    skipped = read.folded({"base", "top", "side"})
    assert skipped.names == ("base", "top", "side") and skipped.parents == (-1, 0, 0)
    assert skipped.weights[2].tolist() == [1.0, 0.0, 0.0]
    with pytest.raises(ValueError, match="nothing kept"):
        read.folded({"mid", "top"})
    with pytest.raises(KeyError):
        read.folded({"base", "tail"})


def test_no_vertex_keeps_more_ties_than_a_file_may_hold():
    weights = np.array([[0.3, 0.25, 0.2, 0.15, 0.1], [0.0, 0.0, 1.0, 0.0, 0.0], [0.2, 0.2, 0.2, 0.2, 0.2]])
    kept = rig.at_most(weights, 4)
    assert (np.count_nonzero(kept, axis=1) <= 4).all() and np.allclose(kept.sum(axis=1), 1.0)
    assert np.allclose(kept[0], np.array([0.3, 0.25, 0.2, 0.15, 0.0]) / 0.9) and kept[1].tolist() == [0.0, 0.0, 1.0, 0.0, 0.0]
    assert np.allclose(rig.at_most(weights[:, :3] / weights[:, :3].sum(axis=1, keepdims=True)).sum(axis=1), 1.0)


def test_a_pose_turns_a_joint_and_carries_what_is_below_it(tmp_path):
    figure = rigged(tmp_path)
    read = rig.load(figure)
    joints = read.joints_of(figure.vertices)
    still = rig.posed(figure.vertices, read.weights, joints, read.parents, np.zeros((4, 3)))
    assert np.allclose(still, figure.vertices)
    # A quarter turn of the middle joint about the axis that points at the viewer.
    turns = np.zeros((4, 3))
    turns[1] = [0.0, 0.0, np.pi / 2]
    moved = rig.posed(figure.vertices, read.weights, joints, read.parents, turns)
    assert np.allclose(moved[[0, 1, 4]], figure.vertices[[0, 1, 4]])
    for vertex in (2, 6, 9):
        arm = figure.vertices[vertex] - joints[1]
        assert np.allclose(moved[vertex], joints[1] + [-arm[1], arm[0], arm[2]])
    # A vertex tied half to a joint that turned goes half the way.
    assert np.allclose(moved[5], (figure.vertices[5] + joints[1] + np.array([-1.0, 1.0, 1.0]) * (figure.vertices[5] - joints[1])[[1, 0, 2]]) / 2)
    # A turn of the joint below is made in the axes the joint above has left it.
    turns[2] = [np.pi / 2, 0.0, 0.0]
    both = rig.posed(figure.vertices, read.weights, joints, read.parents, turns)
    turn, _ = rig.turned(joints, read.parents, turns)
    assert np.allclose(turn[2], turn[1] @ rig.rotation(turns[2]))
    assert not np.allclose(both[9], moved[9]) and np.allclose(both[2], moved[2])


@pytest.mark.parametrize(
    ("bones", "tied"),
    [
        ({**BONES, "side": {**BONES["side"], "parent": ""}}, TIED),
        ({**BONES, "side": {**BONES["side"], "parent": "nothing"}}, TIED),
        ({**BONES, "top": {"head": {"strategy": "CUBE", "cube_name": "joint-tail"}, "parent": "mid"}}, TIED),
        ({**BONES, "mid": {"head": {"strategy": "MEAN", "vertex_indices": [0, 99]}, "parent": "base"}}, TIED),
        (BONES, {**TIED, "tail": [[0, 1.0]]}),
        (BONES, {**TIED, "top": [[6, 1.0]]}),
    ],
)
def test_a_rig_that_does_not_hang_together_is_refused(tmp_path, bones, tied):
    with pytest.raises(NotAFigure):
        rig.load(rigged(tmp_path, bones, tied))
    with pytest.raises(NotAFigure, match="no rig"):
        rig.load(makehuman.load(tmp_path), "other")


@pytest.fixture(scope="module")
def whole(figure) -> rig.Rig:
    return rig.load(figure)


def test_makehumans_rig_ties_every_vertex_of_its_figure(figure, whole):
    assert len(whole.names) == len(set(whole.names)) == 163 and whole.names[0] == "root" and whole.parents[0] == -1
    assert all(parent < place for place, parent in enumerate(whole.parents))
    assert whole.weights.shape == (len(figure.vertices), 163) and np.allclose(whole.weights.sum(axis=1), 1.0)
    assert whole.weights.min() >= 0.0
    shape = figure.shape(Build(1.0, 40.0, weight=1.4))
    joints = dict(zip(whole.names, whole.joints_of(shape), strict=True))
    for name in ("upperarm01", "wrist", "lowerleg01", "foot", "finger3-2"):
        assert np.allclose(joints[f"{name}.L"] * [-1, 1, 1], joints[f"{name}.R"], atol=3e-4)
    # Up the spine, and down a leg.
    assert joints["spine05"][1] < joints["spine03"][1] < joints["spine01"][1] < joints["neck01"][1] < joints["head"][1]
    assert joints["upperleg01.L"][1] > joints["lowerleg01.L"][1] > joints["foot.L"][1]


def test_raising_an_arm_moves_that_arm_and_nothing_far_from_it(figure, whole):
    shape = figure.shape(Build(0.0, 30.0))
    joints = whole.joints_of(shape)
    turns = np.zeros((len(whole.names), 3))
    turns[whole.names.index("upperarm01.L")] = [0.0, 0.0, np.radians(50)]
    moved = rig.posed(shape, whole.weights, joints, whole.parents, turns)
    cubes = {name: figure.vertices_of(f"joint-{name}") for name in ("l-hand", "r-hand", "l-ankle", "head", "l-elbow")}
    went = {name: float(np.linalg.norm(moved[cube].mean(axis=0) - shape[cube].mean(axis=0))) for name, cube in cubes.items()}
    assert went["l-hand"] > 0.3 and went["l-elbow"] > 0.15
    assert max(went["r-hand"], went["l-ankle"], went["head"]) < 1e-9
    # The hand has gone up and stayed as far from the shoulder as it was.
    shoulder = joints[whole.names.index("upperarm01.L")]
    assert moved[cubes["l-hand"]].mean(axis=0)[1] > shape[cubes["l-hand"]].mean(axis=0)[1] + 0.2
    before = np.linalg.norm(shape[cubes["l-hand"]].mean(axis=0) - shoulder)
    assert np.linalg.norm(moved[cubes["l-hand"]].mean(axis=0) - shoulder) == pytest.approx(before, abs=1e-9)


def test_the_rig_without_a_face_still_ties_every_vertex(whole):
    body = {name for name in whole.names if not name.startswith(("levator", "oris", "special", "temporalis", "oculi", "orbicularis", "risorius", "tongue", "eye", "jaw", "toe", "breast"))}
    fewer = whole.folded(body)
    assert len(fewer.names) == len(body) < 100 and np.allclose(fewer.weights.sum(axis=1), 1.0)
    assert fewer.parents[fewer.names.index("head")] == fewer.names.index("neck03")
    assert (np.count_nonzero(rig.at_most(fewer.weights), axis=1) <= rig.TIES).all()
