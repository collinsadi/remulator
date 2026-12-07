"""The inside of a mouth: teeth the colour of ivory, gums and tongue the colour of the blood in them."""

import numpy as np

from remulator_assets import mouth


def test_only_the_mouth_is_tinted_and_a_gum_is_redder_than_a_tooth(head):
    tints = mouth.tints(head)
    assert tints.shape == (len(head.vertices), 4) and np.all(tints[:, 3] == 1.0)
    teeth = head.within("upper_teeth_and_gums", "lower_teeth_and_gums")
    tongue = head.within("tongue") & ~teeth
    assert np.all(tints[~(teeth | tongue)] == 1.0) and 1000 < teeth.sum() < len(head.vertices) / 2 and tongue.sum() > 100
    gums = teeth & (head.group("gums") > 0.99)
    enamel = teeth & (head.group("gums") < 0.01)
    assert gums.sum() > 100 and enamel.sum() > 100
    # Whatever the light on them, a tooth keeps a tooth's colour and a gum a gum's: red to green as each has it.
    assert np.allclose(tints[gums][:, 0] / tints[gums][:, 1], mouth.GUM[0] / mouth.GUM[1])
    assert np.allclose(tints[enamel][:, 0] / tints[enamel][:, 1], mouth.TOOTH[0] / mouth.TOOTH[1])
    assert np.allclose(tints[tongue][:, 0] / tints[tongue][:, 2], mouth.TONGUE[0] / mouth.TONGUE[2])
    # No tint is brighter than the colour itself, and the front teeth have all of it.
    assert tints[enamel][:, 0].max() == mouth.TOOTH[0] and (tints[teeth | tongue][:, :3] <= np.maximum(mouth.TOOTH, mouth.TONGUE)).all()


def test_the_mouth_is_darker_the_further_back_it_lies(head):
    tints = mouth.tints(head)
    teeth = head.within("upper_teeth_and_gums", "lower_teeth_and_gums") & (head.group("gums") < 0.01)
    forward = head.vertices[:, 2]
    front, back = teeth & (forward > np.percentile(forward[teeth], 90)), teeth & (forward < np.percentile(forward[teeth], 10))
    assert tints[back][:, 0].max() < 0.5 * tints[front][:, 0].min()
    tongue = head.within("tongue")
    assert tints[tongue][:, 0].min() < 0.25 * mouth.TONGUE[0] and tints[tongue][:, 0].min() >= mouth.DEEP * mouth.TONGUE[0] - 1e-9
    # Darker in step with how far back: of two teeth vertices, the one further back is never the brighter.
    order = np.argsort(forward[teeth])
    assert (np.diff(tints[teeth][order][:, 0]) >= -1e-12).all()


def test_teeth_are_ivory_and_not_paper_and_the_rest_is_red_and_wet():
    red, green, blue = mouth.TOOTH
    assert 0.7 > red > green > blue > 0.3
    for colour in (mouth.GUM, mouth.TONGUE):
        assert colour[0] > 2.5 * colour[1] and colour[0] < 0.5
    assert mouth.DULL["teeth"] < mouth.DULL["tongue"] < 0.5
