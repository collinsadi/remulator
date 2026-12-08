"""A skin made by rule: where blood and pigment show, on a tone that is the sleeper's own."""

import numpy as np
import pytest

from remulator_assets import skin, uvspace

# A deep brown and a light skin, as what each reflects of red, green and blue in linear light.
DEEP = (0.1301, 0.0513, 0.0252)
LIGHT = (0.58, 0.36, 0.26)


@pytest.fixture(scope="module")
def layout(head) -> uvspace.Layout:
    return uvspace.skin_layout(head, 512)


@pytest.fixture(scope="module")
def made(head, layout) -> skin.Skin:
    return skin.skin_of(head, head.shape(), layout, DEEP, 27)


def where(head, layout, *names: str, least: float = 0.9) -> np.ndarray:
    """The texels that lie well inside some parts of the face."""
    share = np.zeros(len(head.vertices))
    for name in names:
        share = np.maximum(share, head.group(name))
    return (layout.of(share.astype(np.float64)) > least) & layout.covered


def test_light_and_what_a_screen_shows_turn_into_each_other():
    assert skin.for_a_screen(np.array([0.0, 1.0, 2.0, -1.0])).tolist() == [0, 255, 255, 0]
    # Middle grey on a screen is a fifth of the light.
    assert skin.for_a_screen(np.array([0.2140])).tolist() == [127]
    shown = np.arange(256)
    assert np.array_equal(skin.for_a_screen(skin.in_light(shown)), shown)
    assert np.allclose(skin.in_light(np.array([101, 64, 44])), DEEP, atol=5e-4)


def test_each_part_of_the_face_has_its_own_blood_and_pigment(head):
    parts = skin.at_vertices(head)
    assert parts.shape == (len(head.vertices), 5)

    def of(name: str) -> np.ndarray:
        return parts[head.group(name) > 0.99].mean(axis=0)

    lips, cheek, brow_side, ear, nose = of("upper_lip"), of("left_cheek_region"), of("left_orbital_region"), of("ears"), of("nose_region")
    # Blood: the lips most, then the ears, the cheeks, the nose. Pigment: most round the eyes, least on the lips.
    assert lips[0] > ear[0] > cheek[0] > nose[0] > 0
    assert brow_side[1] > ear[1] > 0 > lips[1]
    # The lips are the shiniest part, the cheeks flush the most, and an ear is the thinnest.
    assert lips[2] < nose[2] < 0 and cheek[3] > 0.8 > ear[3] > nose[3] > lips[3]
    assert ear[4] == pytest.approx(parts[:, 4].min())
    # The lips are laid over the region of the mouth they lie in, and are not lost under it.
    assert lips[0] == pytest.approx(skin.PARTS["upper_lip"][0]) and lips[0] > 5 * skin.PARTS["upper_lip_region"][0]
    # A vertex that is in no part is plain skin: the back of the head.
    behind = head.vertices[:, 2] < -0.05
    assert np.array_equal(np.unique(parts[behind], axis=0), [[0.0, 0.0, 0.0, 0.0, 1.0]])


def test_the_skin_is_its_tone_with_the_face_showing_through(head, layout, made):
    assert made.colour.shape == (512, 512, 3) and made.colour.dtype == np.uint8
    tone = skin.for_a_screen(np.array(DEEP)).astype(float)
    # Over the back of the head, where nothing is said, it is the tone, mottled a little.
    plain = layout.covered & (layout.of(head.vertices[:, 2].astype(np.float64)) < -0.05)
    assert np.abs(made.colour[plain].mean(axis=0) - tone).max() < 2.5
    assert 0.5 < made.colour[plain].std(axis=0).max() < 6
    # The lips are redder than the cheeks, the cheeks than the back of the head: red against green.
    def redness(texels: np.ndarray) -> float:
        light = skin.in_light(made.colour[texels]).mean(axis=0)
        return float(light[0] / light[1])

    lips, cheeks = where(head, layout, "upper_lip", "lower_lip"), where(head, layout, "left_cheek_region", "right_cheek_region")
    assert redness(lips) > 1.1 * redness(cheeks) and redness(cheeks) > 1.1 * redness(plain)
    # Round the eyes the skin is a little darker than on the cheeks: more, and it is a bruise.
    eyes = where(head, layout, "left_orbital_region", "right_orbital_region")
    cheek_light, eye_light = made.colour[cheeks].sum(axis=1).mean(), made.colour[eyes].sum(axis=1).mean()
    assert 0.96 * cheek_light < eye_light < 0.99 * cheek_light
    # The lining of the mouth is not skin: it is the same wet red on any sleeper.
    lining = where(head, layout, "mouth_sock")
    assert np.abs(made.colour[lining].mean(axis=0) - skin.for_a_screen(skin.LINING)).max() < 2


def test_the_other_pictures_say_where_skin_shines_flushes_and_lets_light_through(head, layout, made):
    lips = where(head, layout, "upper_lip", "lower_lip")
    nose, cheeks, ears = where(head, layout, "nose_region"), where(head, layout, "left_cheek_region", "right_cheek_region"), where(head, layout, "ears")
    plain = layout.covered & (layout.of(head.vertices[:, 2].astype(np.float64)) < -0.05)
    assert made.roughness[lips].mean() < made.roughness[nose].mean() < made.roughness[cheeks].mean() <= made.roughness[plain].mean() + 3
    assert abs(made.roughness[plain].mean() - 255 * skin.DULL) < 4
    assert made.flush[cheeks].mean() > 240 > made.flush[nose].mean() > made.flush[plain].mean() and made.flush[plain].max() <= 2
    assert made.thickness[ears].mean() < 45 < 100 < made.thickness[nose].mean() < 140 and made.thickness[plain].min() >= 253
    for picture in (made.roughness, made.flush, made.thickness):
        assert picture.shape == (512, 512) and picture.dtype == np.uint8


def test_the_seed_decides_the_mottling_and_nothing_else(head, layout, made):
    again = skin.skin_of(head, head.shape(), layout, DEEP, 27)
    assert all(np.array_equal(getattr(made, name), getattr(again, name)) for name in ("colour", "roughness", "flush", "thickness"))
    other = skin.skin_of(head, head.shape(), layout, DEEP, 28)
    changed = np.abs(other.colour.astype(int) - made.colour.astype(int))[layout.covered]
    assert 0.3 < changed.mean() < 4 and changed.max() < 30
    assert np.array_equal(other.flush, made.flush) and np.array_equal(other.thickness, made.thickness)


def test_another_tone_is_another_skin_with_the_same_face(head, layout, made):
    light = skin.skin_of(head, head.shape(), layout, LIGHT, 27)
    plain = layout.covered & (layout.of(head.vertices[:, 2].astype(np.float64)) < -0.05)
    assert np.abs(light.colour[plain].mean(axis=0) - skin.for_a_screen(np.array(LIGHT))).max() < 3
    # What depends on the face and not on the tone is the same.
    assert np.array_equal(light.flush, made.flush) and np.array_equal(light.thickness, made.thickness) and np.array_equal(light.roughness, made.roughness)


def test_the_pictures_reach_a_little_past_the_edge_of_the_skin(layout, made):
    # A texture is read between its texels: just off the skin the picture must not fall to black.
    edge = ~layout.covered
    for down, across in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        beside = np.roll(layout.covered, (down, across), axis=(0, 1))
        just_off = edge & beside
        assert made.colour[just_off].sum(axis=1).min() > 60
    far = np.zeros_like(edge)
    far[-8:] = True
    assert not made.colour[far & edge].any()
