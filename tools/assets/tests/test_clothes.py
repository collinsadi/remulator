"""MakeHuman's clothes as they are read here: a garment hangs on the figure and follows its shape."""

from pathlib import Path

import numpy as np
import pytest

from remulator_assets import clothes, makehuman
from remulator_assets.makehuman import Build, NotAFigure
from test_makehuman import small

# A garment small enough to write here: two squares of cloth that hang off the small figure's box,
# one from its bottom corners and one from its top.
FITTING = """# a small garment
name cloth
obj_file cloth.obj
x_scale 0 1 10.0
y_scale 0 3 20.0
z_scale 0 4 5.0
verts 0
0 1 2 1.0 0.0 0.0 0.0 0.0 1.0
0 1 2 0.0 1.0 0.0 0.0 0.0 1.0
0 1 2 0.0 0.0 1.0 0.0 0.0 1.0
0 1 3 0.0 0.0 1.0 0.0 0.0 1.0
6
7
6 7 2 0.5 0.5 0.0 0.0 2.0 0.0
6 7 2 0.25 0.25 0.5 -1.0 0.0 0.0
delete_verts
0 - 2 5 7 - 7
"""
MESH = "v 0 0 0\n" * 8 + "vt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nf 1/1 2/2 3/3 4/4\nf 5/1 6/2 7/3 8/4\n"


def garment_in(folder: Path, fitting: str = FITTING, mesh: str = MESH) -> Path:
    folder.mkdir(parents=True)
    (folder / "cloth.mhclo").write_text(fitting, encoding="utf-8")
    (folder / "cloth.obj").write_text(mesh, encoding="utf-8")
    return folder


@pytest.fixture
def little(tmp_path) -> makehuman.Figure:
    return makehuman.load(small(tmp_path / "figure"))


def test_a_garment_hangs_between_three_vertices_of_the_figure_and_a_little_way_off(tmp_path, little):
    cloth = clothes.load(garment_in(tmp_path / "cloth"), little)
    assert cloth.name == "cloth" and cloth.quads.tolist() == [[0, 1, 2, 3], [4, 5, 6, 7]] and len(cloth.uvs) == 4
    fitted = cloth.fitted(little.vertices)
    # The first four lie half a decimetre in front of the box's bottom corners: the offsets are decimetres.
    assert np.allclose(fitted[:4], little.vertices[[0, 1, 2, 3]] + [0.0, 0.0, 0.1])
    # A vertex named alone sits on the figure's own.
    assert np.allclose(fitted[4:6], little.vertices[[6, 7]])
    assert np.allclose(fitted[6], (little.vertices[6] + little.vertices[7]) / 2 + [0.0, 0.2, 0.0])


def test_a_garment_follows_the_figures_shape_and_stands_off_it_in_proportion(tmp_path, little):
    cloth = clothes.load(garment_in(tmp_path / "cloth"), little)
    # A figure twice as broad and three times as deep.
    larger = little.vertices * [2.0, 1.0, 3.0]
    fitted = cloth.fitted(larger)
    assert np.allclose(fitted[:4], larger[[0, 1, 2, 3]] + [0.0, 0.0, 0.3])
    assert np.allclose(fitted[7], 0.25 * larger[6] + 0.25 * larger[7] + 0.5 * larger[2] + [-0.2, 0.0, 0.0])


def test_a_garment_says_what_it_covers_and_what_it_is_sewn_from(tmp_path, little):
    cloth = clothes.load(garment_in(tmp_path / "cloth"), little)
    assert np.flatnonzero(cloth.covers).tolist() == [0, 1, 2, 5, 7]
    assert [piece.tolist() for piece in cloth.pieces()] == [[0], [1]]
    # What ties the cloth to the joints is the mix of what ties the vertices it hangs from.
    ties = np.zeros((len(little.vertices), 2))
    ties[:4, 0] = 1.0
    ties[4:, 1] = 1.0
    mixed = cloth.weights(ties)
    assert np.allclose(mixed[0], [1.0, 0.0]) and np.allclose(mixed[4], [0.0, 1.0]) and np.allclose(mixed[7], [0.5, 0.5])


@pytest.mark.parametrize(
    ("fitting", "mesh"),
    [
        (FITTING.replace("obj_file cloth.obj", "obj_file other.obj"), MESH),
        (FITTING.replace("x_scale 0 1 10.0\n", ""), MESH),
        (FITTING.replace("6 7 2 0.5", "6 99 2 0.5"), MESH),
        (FITTING.replace("0 - 2 5", "0 - 99 5"), MESH),
        (FITTING.replace("\n6\n7\n", "\n6 7\n7\n"), MESH),
        (FITTING, MESH.replace("v 0 0 0\n", "", 1)),
        (FITTING, MESH + "f 1/1 2/2 3/3\n"),
    ],
)
def test_a_garment_that_does_not_hang_together_is_refused(tmp_path, little, fitting, mesh):
    with pytest.raises(NotAFigure):
        clothes.load(garment_in(tmp_path / "cloth", fitting, mesh), little)
    with pytest.raises(NotAFigure, match="fitting files"):
        clothes.load(tmp_path, little)


@pytest.fixture(scope="module")
def suit(figure) -> clothes.Garment:
    from remulator_assets import inputs

    try:
        return inputs.garment("male_casualsuit02")
    except FileNotFoundError:
        pytest.skip("MakeHuman's clothes have not been fetched: npm run assets -- fetch makehuman-system-assets")


def test_the_suit_is_a_top_and_trousers_that_cover_the_body_and_leave_the_hands_feet_and_head(figure, suit):
    shape = figure.shape(Build(1.0, 30.0))
    joints = figure.joints_of(shape)
    cloth = suit.fitted(shape)
    pieces = suit.pieces()
    assert len(pieces) == 2
    trousers, top = sorted(pieces, key=lambda quads: cloth[suit.quads[quads]][..., 1].mean())
    reach = cloth[suit.quads[top]].reshape(-1, 3)
    # The top: from below the waist to the base of the neck, and out along the arms to the wrists.
    assert reach[:, 1].min() < joints["spine-4"][1] and joints["spine-1"][1] < reach[:, 1].max() < joints["head"][1]
    assert joints["l-elbow"][0] < reach[:, 0].max() < joints["l-hand"][0] + 0.06
    legs = cloth[suit.quads[trousers]].reshape(-1, 3)
    assert legs[:, 1].min() < joints["l-ankle"][1] + 0.08 and legs[:, 1].max() > joints["pelvis"][1]
    # What it covers is left undrawn. The hands, the feet and the head are not covered.
    for name in ("l-finger-3-2", "r-finger-1-3", "l-toe-1-2", "head"):
        cube = figure.vertices_of(f"joint-{name}")
        body = figure.vertices_of("body")
        nearest = body[((shape[body] - shape[cube].mean(axis=0)) ** 2).sum(axis=1).argmin()]
        assert not suit.covers[nearest], name
    covered = figure.vertices_of("body")[suit.covers[figure.vertices_of("body")]]
    assert 2500 < len(covered) < 6000
    assert joints["l-ankle"][1] < shape[covered][:, 1].min() and shape[covered][:, 1].max() < joints["neck"][1]


def test_the_suit_lies_on_bodies_of_every_build(figure, suit):
    body = figure.vertices_of("body")
    for build in (Build(0.0, 24.0, weight=0.8), Build(1.0, 31.0, weight=1.1), Build(1.0, 52.0, weight=1.9), Build(0.0, 80.0, weight=0.2)):
        shape = figure.shape(build)
        cloth = suit.fitted(shape)
        # Every vertex of the cloth is near the body, and everything the cloth is said to cover is near the cloth.
        off = np.array([np.sqrt(((shape[body] - point) ** 2).sum(axis=1).min()) for point in cloth[::7]])
        assert off.max() < 0.06 and np.median(off) < 0.025
        under = np.array([np.sqrt(((cloth - point) ** 2).sum(axis=1).min()) for point in shape[body[suit.covers[body]]][::13]])
        assert under.max() < 0.08
