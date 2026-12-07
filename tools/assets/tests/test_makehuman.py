"""MakeHuman's figure as it is read here: the base mesh, its shapes, and the body of a build."""

import gzip
import re
from collections import Counter
from pathlib import Path

import numpy as np
import pytest

from remulator_assets import makehuman
from remulator_assets.makehuman import FAT, MOST_FAT, Build, NotAFigure

ENGINE_CAST = Path(__file__).resolve().parents[3] / "packages" / "engine" / "src" / "model" / "cast.ts"

# A figure small enough to write here: a box for a body and a smaller box for a joint, in decimetres.
BOX = ((0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0), (0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1))
SIDES = ((1, 2, 3, 4), (5, 8, 7, 6), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 8, 4), (4, 8, 5, 1))


def small(folder: Path, shapes: dict[str, str] | None = None) -> Path:
    lines = ["# a small figure"]
    lines += [f"v {x * 10} {y * 20} {z * 5}" for x, y, z in BOX]
    lines += [f"v {4 + x} {30 + y} {2 + z}" for x, y, z in BOX]
    lines += ["vt 0 0", "vt 1 0", "vt 1 1", "vt 0 1", "g body"]
    lines += ["f " + " ".join(f"{corner}/{place + 1}" for place, corner in enumerate(side)) for side in SIDES]
    lines += ["g joint-top"]
    lines += ["f " + " ".join(f"{corner + 8}/{place + 1}" for place, corner in enumerate(side)) for side in SIDES]
    (folder / "3dobjs").mkdir(parents=True)
    (folder / "3dobjs" / "base.obj").write_text("\n".join(lines) + "\n", encoding="utf-8")
    for name, text in (shapes or {}).items():
        path = folder / "targets" / f"{name}.target.gz"
        path.parent.mkdir(parents=True, exist_ok=True)
        with gzip.open(path, "wt", encoding="utf-8") as file:
            file.write(text)
    return folder


def test_a_base_mesh_is_read_in_metres_with_its_groups_and_its_joints(tmp_path):
    figure = makehuman.load(small(tmp_path))
    assert figure.vertices.shape == (16, 3) and figure.quads.shape == (12, 4) and figure.groups == ("body", "joint-top")
    # Decimetres in the file, metres here.
    assert np.allclose(figure.vertices[:8].max(axis=0), [1.0, 2.0, 0.5])
    assert figure.vertices_of("body").tolist() == list(range(8)) and figure.joint_names == ("top",)
    assert np.allclose(figure.joints_of(figure.vertices)["top"], [0.45, 3.05, 0.25])
    assert figure.height(figure.vertices) == pytest.approx(2.0) and figure.volume(figure.vertices) == pytest.approx(1.0)
    with pytest.raises(KeyError):
        figure.quads_of("tail")


def test_a_shape_is_the_vertices_it_names_and_how_far_each_moves(tmp_path):
    figure = makehuman.load(small(tmp_path, {"part/taller": "# a comment\n2 0 5 0\n3 0 5 0\n6 0 5 0\n7 0 .5 -.25\n", "part/nothing": ""}))
    shape = figure.shape_named("part/taller")
    assert shape.vertices.tolist() == [2, 3, 6, 7] and np.allclose(shape.offsets[-1], [0.0, 0.05, -0.025])
    assert len(figure.shape_named("part/nothing").vertices) == 0
    with pytest.raises(NotAFigure, match="no shape"):
        figure.shape_named("part/wider")


@pytest.mark.parametrize("text", ["2 0 5\n", "2 0 5 0\n2 0 1 0\n", "16 0 5 0\n", "-1 0 5 0\n"])
def test_a_shape_that_is_not_one_is_refused(tmp_path, text):
    figure = makehuman.load(small(tmp_path, {"bad": text}))
    with pytest.raises(NotAFigure):
        figure.shape_named("bad")


def test_a_folder_without_a_figure_is_refused(tmp_path):
    with pytest.raises(NotAFigure, match="no base mesh"):
        makehuman.load(tmp_path)
    folder = small(tmp_path / "triangles")
    path = folder / "3dobjs" / "base.obj"
    path.write_text(path.read_text(encoding="utf-8") + "f 1/1 2/2 3/3\n", encoding="utf-8")
    with pytest.raises(NotAFigure, match="quads"):
        makehuman.load(folder)


def test_a_build_is_a_grown_body_within_what_the_model_can_shape():
    assert set(Build.__dataclass_fields__) == {"sex", "age", "muscle", "weight", "height"}
    for wrong in ({"sex": 1.2}, {"age": 12.0}, {"muscle": -0.1}, {"weight": 1.0 + MOST_FAT + 0.01}, {"height": 2.0}):
        with pytest.raises(ValueError):
            Build(**{"sex": 1.0, "age": 30.0, **wrong})


def test_the_figure_stands_in_the_heads_axes(figure):
    assert figure.vertices.shape == (19158, 3) and figure.quads.shape == (18486, 4)
    assert 1.6 < figure.height(figure.vertices) < 1.75
    joints = figure.joints_of(figure.vertices)
    # Y is up, the face looks down +Z, and the figure's left is at +X.
    assert joints["head"][1] > joints["pelvis"][1] > joints["l-knee"][1] > joints["l-ankle"][1]
    assert joints["l-eye"][2] > joints["head"][2] + 0.05
    assert joints["l-eye"][0] > 0 > joints["r-eye"][0]
    for name in ("eye", "hand", "knee", "shoulder"):
        assert np.allclose(joints[f"l-{name}"] * [-1, 1, 1], joints[f"r-{name}"], atol=2e-4)


def test_the_body_is_one_closed_surface(figure):
    edges = Counter()
    for quad in figure.quads[figure.quads_of("body")]:
        for a, b in zip(quad, np.roll(quad, -1), strict=True):
            edges[(min(a, b), max(a, b))] += 1
    assert set(edges.values()) == {2}


def test_the_sets_of_sex_and_age_are_mixed_in_equal_parts(figure):
    for build, ages in ((Build(1.0, 25.0), 1), (Build(0.0, 44.5), 2), (Build(1.0, 31.0), 2)):
        shares = figure.shares(build)
        sets = [share for name, share in shares.items() if "/universal-" not in name and "/" in name and name.count("/") == 1 and name.startswith("macrodetails/")]
        assert len(sets) >= 2 * ages and sum(sets) == pytest.approx(1.0)
        # Within an age every set has the same share.
        counted = Counter(round(share, 9) for share in sets)
        assert len(counted) == ages and len(set(counted.values())) == 1
        for name in shares:
            assert (figure.folder / "targets" / f"{name}.target.gz").is_file()


def test_a_grown_body_is_a_young_adults_until_25_and_ages_evenly_after(figure):
    young = figure.shape(Build(1.0, 25.0))
    assert np.array_equal(figure.shape(Build(1.0, 18.0)), young)
    old = figure.shape(Build(1.0, 90.0))
    assert np.allclose(figure.shape(Build(1.0, 57.5)), (young + old) / 2, atol=1e-12)
    assert np.array_equal(figure.shape(Build(1.0, 100.0)), old)
    assert figure.height(old) < figure.height(young)


def test_a_man_stands_taller_than_a_woman_and_both_as_people_do(figure):
    woman, man = figure.shape(Build(0.0, 30.0)), figure.shape(Build(1.0, 30.0))
    assert 1.52 < figure.height(woman) < 1.68 < figure.height(man) < 1.85
    # A body made of both in equal parts lies between them.
    assert np.allclose(figure.shape(Build(0.5, 30.0)), (woman + man) / 2, atol=1e-12)


def test_weight_adds_room_and_no_height(figure):
    bodies = [figure.shape(Build(0.0, 40.0, weight=weight)) for weight in (0.0, 0.5, 1.0, 1.5, 2.0, 1.0 + MOST_FAT)]
    rooms = [figure.volume(body) for body in bodies]
    assert all(later > earlier * 1.05 for earlier, later in zip(rooms, rooms[1:], strict=False))
    assert max(figure.height(body) for body in bodies) - min(figure.height(body) for body in bodies) < 0.003
    # A body weighs about what water of its size does: a woman of the usual build, 45 to 60 kilograms.
    assert 0.045 < rooms[1] < 0.060


def test_past_makehumans_own_heaviest_weight_is_fat_on_every_part(figure):
    heaviest, heavier = figure.shares(Build(1.0, 25.0, weight=1.0)), figure.shares(Build(1.0, 25.0, weight=1.5))
    assert not any(name in heaviest for name, _ in FAT)
    for name, measure in FAT:
        assert heavier[name] == pytest.approx(0.5 * measure)
    # What the broad shapes give stays as it was at the heaviest.
    assert {name: share for name, share in heavier.items() if name.startswith("macrodetails/")} == heaviest
    # Fat goes on both sides alike.
    sided = [name for name, _ in FAT if "/l-" in name or "/r-" in name]
    assert sorted(name.replace("/l-", "/r-") for name in sided if "/l-" in name) == sorted(name for name in sided if "/r-" in name)
    body = figure.shape(Build(1.0, 25.0, weight=2.0))
    joints = figure.joints_of(body)
    assert np.allclose(joints["l-elbow"] * [-1, 1, 1], joints["r-elbow"], atol=2e-4)


def test_every_sleeper_of_the_cast_has_a_build_of_its_body_mass_index(figure):
    cast = ENGINE_CAST.read_text(encoding="utf-8")
    sleepers = re.findall(r"id: '(\w+)'.*?age: (\d+),\s+sex: '(\w+)'.*?bmi: ([\d.]+)", cast, re.DOTALL)
    assert len(sleepers) == 6
    for name, age, sex, bmi in sleepers:
        build = figure.build_for({"female": 0.0, "male": 1.0}[sex], float(age), float(bmi))
        assert figure.bmi(figure.shape(build)) == pytest.approx(float(bmi), abs=0.02), name
    with pytest.raises(ValueError, match="body mass index"):
        figure.build_for(1.0, 31.0, 45.0)
    with pytest.raises(ValueError, match="body mass index"):
        figure.build_for(0.0, 31.0, 12.0)
