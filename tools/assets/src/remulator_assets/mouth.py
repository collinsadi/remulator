"""The inside of a sleeper's mouth: the colour of its teeth, its gums and its tongue, by rule.

When a sleeper's mouth falls open the teeth, the gums and the tongue are seen. The model gives
their shapes, and marks which vertices are gum. Their colours are given here, at the vertices:
teeth the colour of ivory and not of paper, gums and tongue the colour of the blood in them.
And all of it darker the further back in the mouth it lies, where little light arrives: the
front teeth are seen, the back of the tongue is nearly lost.

Numbers here were set by eye against lit pictures. None is a measurement.
"""

import numpy as np

from . import gnm

# What each reflects of red, green and blue, in linear light.
TOOTH = (0.58, 0.51, 0.39)
GUM = (0.34, 0.095, 0.095)
TONGUE = (0.36, 0.105, 0.10)
# How dull each is, from 0 (a mirror) to 1 (chalk): enamel shines, and the rest is wet.
DULL = {"teeth": 0.3, "tongue": 0.48}
# How much of the light at the front teeth reaches the back of the mouth, and how fast it falls off on the way.
DEEP = 0.1
FALL = 1.6


def tints(head: gnm.Head) -> np.ndarray:
    """A colour for every vertex of a head, by which what its part reflects is multiplied: (V, 4), all ones but in the mouth.

    The teeth with their gums, and the tongue, have no colour of their own as parts, so there the
    tint is the colour: a tooth's, a gum's, the tongue's, or between two where one meets the
    other, and darker toward the back of the mouth.
    """
    out = np.ones((len(head.vertices), 4))
    teeth = head.within("upper_teeth_and_gums", "lower_teeth_and_gums")
    tongue = head.within("tongue") & ~teeth
    gum = np.clip(head.group("gums"), 0.0, 1.0)[teeth, None]
    out[teeth, :3] = np.array(TOOTH) * (1 - gum) + np.array(GUM) * gum
    out[tongue, :3] = TONGUE
    # How far forward each lies, from the back of the mouth (0) to the front teeth (1), on the model's middle head.
    inside = teeth | tongue
    forward = head.vertices[inside, 2].astype(np.float64)
    forward = (forward - forward.min()) / (forward.max() - forward.min())
    out[inside, :3] *= (DEEP + (1 - DEEP) * forward**FALL)[:, None]
    return out
