"""A sleeper's body: MakeHuman's figure laid under the head, brought to meet it, dressed, and tied to one set of joints."""

import numpy as np
import pytest

from remulator_assets import bodies, cast, expressions, recipes, rig, sites


def test_the_nearest_of_some_points_are_found_nearest_first():
    among = np.array([[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 2.0, 0.0], [5.0, 5.0, 5.0]])
    places, far = bodies.nearest(np.array([[0.9, 0.1, 0.0], [0.0, 1.2, 0.0]]), among, 2)
    assert places.tolist() == [[1, 0], [2, 0]]
    assert np.allclose(far, [[np.hypot(0.1, 0.1), np.hypot(0.9, 0.1)], [0.8, 1.2]])
    places, far = bodies.nearest(among, among)
    assert places[:, 0].tolist() == [0, 1, 2, 3] and np.allclose(far, 0.0)


def test_a_surface_is_laid_where_a_head_is_by_one_scale_and_one_move():
    random = np.random.default_rng(5)
    # A lumpy cloud with no symmetry, and the same cloud made larger and moved.
    onto = random.normal(size=(900, 3)) * [0.08, 0.11, 0.09] + 0.03 * np.sin(random.normal(size=(900, 3)) * 3)
    points = onto[::3] * 1.07 + [0.01, -0.5, 0.02]
    scale, move = bodies.lay_under(points, onto, np.array([0.02, -0.49, 0.0]))
    assert scale == pytest.approx(1.07, abs=1e-6) and np.allclose(move, [0.01, -0.5, 0.02], atol=1e-6)


def test_a_move_known_at_anchors_carries_what_is_near_and_fades_with_distance():
    anchors = np.stack([np.linspace(0.0, 0.2, 41), np.zeros(41), np.zeros(41)], axis=1)
    moves = np.tile([0.0, 0.01, 0.0], (41, 1))
    at = np.array([[0.1, 0.0, 0.0], [0.1, 0.05, 0.0], [0.1, 0.1, 0.0], [0.1, 0.4, 0.0], [0.5, 0.0, 0.0]])
    carried = bodies.carried(at, anchors, moves, soft=0.012, reach=0.10)
    assert np.allclose(carried[0], [0.0, 0.01, 0.0]) and np.allclose(carried[1], [0.0, 0.005, 0.0])
    assert np.allclose(carried[2:], 0.0)
    # Where the anchors disagree a point takes after the nearer ones, and is never moved further than any of them.
    moves[:20] = [0.0, 0.0, 0.02]
    mixed = bodies.carried(np.array([[0.0, 0.0, 0.0], [0.2, 0.0, 0.0], [0.1, 0.0, 0.0]]), anchors, moves)
    assert mixed[0][2] > 0.019 and mixed[1][1] > 0.0099 and 0.0 < mixed[2][2] < 0.02
    assert np.linalg.norm(mixed, axis=1).max() <= 0.02 + 1e-12


def test_cloth_too_near_skin_or_under_it_is_moved_straight_out():
    skin = np.array([[x, 0.0, z] for x in np.linspace(-0.05, 0.05, 11) for z in np.linspace(-0.05, 0.05, 11)])
    outward = np.tile([0.0, 1.0, 0.0], (len(skin), 1))
    cloth = np.array([[0.0, 0.001, 0.0], [0.01, -0.002, 0.01], [0.02, 0.01, 0.0], [0.0, 0.05, 0.0]])
    moved = bodies.cleared(cloth, skin, outward, by=0.003, near=0.02)
    assert np.allclose(moved[:2, 1], 0.003) and np.allclose(moved[:2, [0, 2]], cloth[:2, [0, 2]])
    assert np.array_equal(moved[2:], cloth[2:])


def test_quads_that_share_vertices_however_far_along_hold_together():
    quads = np.array([[0, 1, 2, 3], [3, 4, 5, 6], [10, 11, 12, 13], [6, 7, 8, 9], [13, 14, 15, 16]])
    labels = bodies.held_together(quads)
    assert labels[0] == labels[1] == labels[3] != labels[2] == labels[4]


@pytest.fixture(scope="module")
def sam(head, figure):
    """Sam's head, the figure shaped for Sam, and the body that comes of them."""
    from remulator_assets import inputs

    try:
        suit = inputs.garment(bodies.SUIT)
    except FileNotFoundError:
        pytest.skip("MakeHuman's clothes have not been fetched: npm run assets -- fetch makehuman-system-assets")
    recipe, who = recipes.load("sam"), cast.who("sam")
    rest = np.asarray(head.shape(recipe.identity), dtype=np.float64)
    by = recipe.circumference / sites.measure(head, rest).circumference
    rest, joints = rest * by, np.asarray(head.joints_of(recipe.identity), dtype=np.float64) * by
    shape = figure.shape(figure.build_for(bodies.SEXES[who.sex], who.age, who.bmi))
    return rest, joints, shape, bodies.under(head, rest, joints, figure, shape, rig.load(figure), suit)


def test_the_body_is_laid_under_the_head_at_a_size_people_are(head, figure, sam):
    rest, joints, shape, body = sam
    assert 0.95 < body.scale < 1.1 and 1.65 < figure.height(body.vertices) < 1.9
    theirs = figure.joints_of(body.vertices)
    for ours, name in (("left_eye", "l-eye"), ("right_eye", "r-eye")):
        assert np.linalg.norm(theirs[name] - joints[head.joint_names.index(ours)]) < 0.015
    # The head stays where it is, and the feet are a body's length below it.
    soles = body.vertices[figure.vertices_of("body")][:, 1].min()
    assert soles < rest[:, 1].min() - 1.2


def test_the_body_gives_way_to_meet_the_bib_and_nowhere_else(head, figure, sam):
    rest, _, shape, body = sam
    laid = shape * body.scale + body.move
    bib = rest[head.within("skin") & (np.asarray(head.weights[0]) >= 0.5)]
    upper = figure.quads_of("body") & (laid[figure.quads][:, :, 1].min(axis=1) > rest[:, 1].min() - 0.08)
    before = bodies.nearest(bib, bodies.surface(figure, laid, upper))[1][:, 0]
    after = bodies.nearest(bib, bodies.surface(figure, body.vertices, upper))[1][:, 0]
    # Measured against points of the surface a few millimetres apart, which is as near as it can be told.
    assert np.percentile(before, 95) > 0.012
    assert np.percentile(after, 95) < 0.006 and after.max() < 0.009 and np.median(after) < np.median(before)
    # No vertex is carried further than the two surfaces lay apart, and the hands and the feet are not moved at all.
    assert np.linalg.norm(body.vertices - laid, axis=1).max() <= before.max() + 1e-9
    far = np.concatenate([figure.vertices_of(f"joint-{name}") for name in ("l-hand", "r-hand", "l-ankle", "r-ankle", "pelvis")])
    assert np.array_equal(body.vertices[far], laid[far])


def test_one_set_of_joints_carries_the_body_and_the_head(head, sam):
    rest, joints, _, body = sam
    names = body.joint_names
    assert len(names) == len(set(names)) == 74 and names[0] == "root" and names[-3:] == ("head", "left_eye", "right_eye")
    assert all(parent < place for place, parent in enumerate(body.joint_parents))
    assert not any("." in name for name in names)
    above = {name: names[body.joint_parents[place]] for place, name in enumerate(names) if body.joint_parents[place] >= 0}
    assert (above["neck"], above["head"], above["left_eye"], above["right_eye"]) == ("spine01", "neck", "head", "head")
    assert (above["wrist_L"], above["foot_R"], above["clavicle_L"]) == ("lowerarm02_L", "lowerleg02_R", "spine01")
    # The head and the eyes turn where the head model has them, and the body's left is at +X as the head's is.
    for name in ("head", "left_eye", "right_eye"):
        assert np.array_equal(body.joints[names.index(name)], joints[head.joint_names.index(name)])
    assert body.joints[names.index("wrist_L")][0] > 0.3 > -0.3 > body.joints[names.index("wrist_R")][0]
    assert body.joints[names.index("neck")][1] < body.joints[names.index("head")][1] < body.joints[names.index("left_eye")][1]


def test_every_vertex_is_tied_to_at_most_four_joints_by_weights_that_add_up_to_one(head, sam):
    rest, _, _, body = sam
    for ties in (body.ties, body.head_ties, *(cloth.ties for cloth in body.clothes)):
        assert ties.shape[1] == len(body.joint_names) and ties.min() >= 0.0
        assert np.allclose(ties.sum(axis=1), 1.0) and np.count_nonzero(ties, axis=1).max() <= 4
    names = body.joint_names
    first = np.asarray(head.weights[0])
    own = [names.index(name) for name in ("head", "left_eye", "right_eye")]
    # What went wholly with the head or an eye still does. What went wholly with the head model's first joint goes with the body.
    assert np.allclose(body.head_ties[first == 0.0][:, own].sum(axis=1), 1.0)
    bust = body.head_ties[(first == 1.0) & head.within("skin")]
    assert np.allclose(bust[:, own].sum(axis=1), 0.0)
    held = {name: bust[:, place].sum() for place, name in enumerate(names)}
    assert sum(held[name] for name in ("neck", "spine01", "spine02", "clavicle_L", "clavicle_R", "shoulder01_L", "shoulder01_R")) > 0.97 * bust.sum()
    # On the left of the bib the ties are to the left's joints and not to the right's.
    left = body.head_ties[(first == 1.0) & head.within("skin") & (rest[:, 0] > 0.08)]
    assert left[:, names.index("clavicle_L")].sum() > 0 and left[:, names.index("clavicle_R")].sum() == 0


def test_what_is_drawn_of_the_body_is_its_hands_and_its_feet(figure, sam):
    _, _, _, body = sam
    drawn = figure.quads[body.drawn]
    assert not (body.drawn & ~figure.quads_of("body")).any()
    labels = bodies.held_together(drawn)
    middles = sorted(tuple(np.round(body.vertices[np.unique(drawn[labels == one])].mean(axis=0), 1)) for one in np.unique(labels))
    assert len(middles) == 4
    # Two feet, one each side, and two hands above them.
    assert middles[0][0] < 0 < middles[3][0] and middles[1][0] < 0 < middles[2][0]
    wrist, ankle = (body.joints[body.joint_names.index(name)][1] for name in ("wrist_L", "foot_L"))
    heights = body.vertices[np.unique(drawn)][:, 1]
    assert ((np.abs(heights - wrist) < 0.3) | (np.abs(heights - ankle) < 0.3)).all()
    # Nothing drawn is under the cloth's list of what it covers.
    from remulator_assets import inputs

    assert not inputs.garment(bodies.SUIT).covers[np.unique(drawn)].any()


def test_the_sleeper_is_dressed_in_a_top_and_trousers_that_clear_the_skin(head, sam):
    rest, _, _, body = sam
    assert [cloth.name for cloth in body.clothes] == ["trousers", "top"]
    trousers, top = body.clothes
    assert trousers.vertices[:, 1].mean() < top.vertices[:, 1].mean()
    for cloth in body.clothes:
        assert cloth.quads.max() == len(cloth.vertices) - 1 and cloth.quad_uvs.max() == len(cloth.uvs) - 1
    skin = head.within("skin") & (np.asarray(head.weights[0]) >= 0.5)
    outward = expressions.normals(head, rest)
    places, far = bodies.nearest(top.vertices, rest[skin])
    stands = np.einsum("nd,nd->n", top.vertices - rest[skin][places[:, 0]], outward[skin][places[:, 0]])
    near = far[:, 0] < bodies.NEAR
    assert near.sum() > 50 and stands[near].min() >= bodies.CLEAR - 1e-9
    # The lower edge of the head model, all the way round, lies under the top: cloth is near it, and outside it.
    low = rest[skin][:, 1] < rest[skin][:, 1].min() + 0.01
    places, far = bodies.nearest(rest[skin][low], top.vertices)
    assert far.max() < 0.03
    assert (np.einsum("nd,nd->n", top.vertices[places[:, 0]] - rest[skin][low], outward[skin][low]) > 0).all()
    # And the collar stands well above that edge.
    assert top.vertices[:, 1].max() > rest[skin][:, 1].min() + 0.06


def test_turning_the_head_leaves_the_shoulders_and_the_collar_where_they_are(head, sam):
    rest, _, _, body = sam
    turns = np.zeros((len(body.joint_names), 3))
    turns[body.joint_names.index("head")] = [0.0, np.radians(40), 0.0]
    moved = rig.posed(rest, body.head_ties, body.joints, body.joint_parents, turns)
    went = np.linalg.norm(moved - rest, axis=1)
    first = np.asarray(head.weights[0])
    assert went[first == 0.0].max() > 0.05 and went[first == 1.0].max() < 1e-9
    top = body.clothes[1]
    assert np.abs(rig.posed(top.vertices, top.ties, body.joints, body.joint_parents, turns) - top.vertices).max() < 1e-9


def test_raising_an_arm_takes_the_hand_and_the_sleeve_with_it_and_the_bib_under_the_cloth(head, figure, sam):
    rest, _, _, body = sam
    names = body.joint_names
    turns = np.zeros((len(names), 3))
    turns[names.index("upperarm01_L")] = [0.0, 0.0, np.radians(60)]
    turns[names.index("clavicle_L")] = [0.0, 0.0, np.radians(15)]
    top = body.clothes[1]
    posed = {
        "body": rig.posed(body.vertices, body.ties, body.joints, body.joint_parents, turns),
        "top": rig.posed(top.vertices, top.ties, body.joints, body.joint_parents, turns),
        "head": rig.posed(rest, body.head_ties, body.joints, body.joint_parents, turns),
    }
    hand = figure.vertices_of("joint-l-hand")
    assert posed["body"][hand].mean(axis=0)[1] > body.vertices[hand].mean(axis=0)[1] + 0.25
    # The cuff is as near the wrist as it was.
    before = bodies.nearest(body.vertices[hand].mean(axis=0)[None], top.vertices)[1][0, 0]
    after = bodies.nearest(posed["body"][hand].mean(axis=0)[None], posed["top"])[1][0, 0]
    assert abs(after - before) < 0.01
    # The face has not moved, and the shoulder of the bib has gone up with the shoulder of the top.
    first = np.asarray(head.weights[0])
    assert np.abs(posed["head"] - rest)[first == 0.0].max() < 1e-9
    shoulder = (first == 1.0) & head.within("skin") & (rest[:, 0] > 0.10)
    assert (posed["head"][shoulder][:, 1] - rest[shoulder][:, 1]).mean() > 0.005
    places, far = bodies.nearest(posed["head"][shoulder], posed["top"])
    assert far.max() < 0.035
