"""A head of the model, built in Blender with no window, written as glTF, and read back.

The mesh in its five parts, a morph target for each face a sleeper makes, one skin of four joints,
the head's own frame of electrode sites, and nothing turned or moved on the way from the model's
file to the file the web loads. The head may be the model's middle one, the one a seed gives, or a
sleeper's: the numbers of its recipe, brought to the size the recipe names.
"""

from pathlib import Path

import numpy as np

from . import expressions, glb, gnm, inputs, png, recipes, sites, uvspace
from . import skin as skins
from .paths import OUT_DIR, TOOL_DIR, WORK_DIR

# A written number may differ from the model's by this much: positions are kept as 32-bit numbers.
CLOSE = 2e-6
# How many texels a side the pictures of a skin are.
SKIN_SIZE = 2048


def middle() -> int:
    """The model's middle head."""
    return build("middle", None, OUT_DIR / "heads" / "middle.gltf")


def of_seed(seed: int) -> int:
    """The head a seed gives, at the size it comes."""
    return build(f"seed-{seed}", inputs.sampler().identity(seed), OUT_DIR / "heads" / f"seed-{seed}.gltf")


def of_sleeper(name: str) -> int:
    """A sleeper's head, from its recipe, at the size the recipe names."""
    recipe = recipes.load(name)
    path = OUT_DIR / "sleepers" / recipe.name / "head.gltf"
    return build(recipe.name, recipe.identity, path, recipe.circumference, recipe.skin, recipe.seed)


def build(
    name: str,
    identity: np.ndarray | None,
    path: Path,
    circumference: float | None = None,
    tone: tuple[float, float, float] | None = None,
    seed: int = 0,
) -> int:
    """Build a head, write it, and check what was written. Returns 0 if every check holds.

    `name` is the mesh's, and must not be the name of a joint. With a `circumference` the head
    is made larger or smaller, evenly, until it is that far round. With a `tone` the head is
    given a skin of that tone, mottled as `seed` decides. Without one it is left plain.
    """
    from .blender import export, scene
    from .blender.head import build as in_blender

    head = inputs.head()
    sampler = inputs.sampler()
    rest = head.shape(identity)
    joints = head.joints_of(identity)
    faces = expressions.faces(head, rest, joints, sampler)
    frame = sites.measure(head, rest)
    if circumference is not None:
        by = circumference / frame.circumference
        rest, joints = rest * by, joints * by
        faces = {face: offsets * by for face, offsets in faces.items()}
        # Measured again at its new size: an electrode is as wide on a large head as on a small one,
        # so the sites behind the ears do not simply move out with the rest.
        frame = sites.measure(head, rest)

    eyes = {eye.side: expressions.eye_shape(rest, joints, eye) for eye in expressions.eyes(head)}
    pictures: dict[str, Path] = {}
    if tone is not None:
        made = skins.skin_of(head, rest, uvspace.skin_layout(head, SKIN_SIZE), tone, seed)
        for kind in ("colour", "roughness", "flush", "thickness"):
            pictures[kind] = png.write(WORK_DIR / name / "skin" / f"{kind}.png", getattr(made, kind))

    scene.empty()
    body, rig = in_blender(head, rest, joints, faces, name, {"frame": frame.notes(), "eyes": eyes}, pictures)
    export.gltf(path, body, rig)
    beside = sorted(one for one in path.parent.iterdir() if one != path and (one.stem == path.stem or one.suffix == ".png"))
    size = sum(one.stat().st_size for one in (path, *beside))
    print(f"Wrote {path.relative_to(TOOL_DIR)} and {len(beside)} files beside it, {size / 1e6:.1f} MB in all")
    print(
        f"The head is {frame.circumference * 100:.1f} cm round, {frame.nasion_to_inion * 100:.1f} cm from nasion to inion"
        f" and {frame.ear_to_ear * 100:.1f} cm from ear to ear, with {len(frame.sites)} sites."
    )

    failures = check(path, head, rest, joints, faces, frame, eyes)
    skin_material = next(one for one in glb.read(path)[0]["materials"] if one["name"] == "skin")
    if (tone is not None) != ("baseColorTexture" in skin_material.get("pbrMetallicRoughness", {})):
        failures.append("the skin has pictures where it should have none, or none where it should have them")
    for line in failures:
        print(f"FAIL  {line}")
    print("The file holds the head as the model gives it." if not failures else f"{len(failures)} checks failed.")
    return 0 if not failures else 1


def keep(name: str, seed: int, circumference: float, tone: tuple[float, float, float]) -> int:
    """Write a sleeper's recipe: the numbers the seed gives, the seed, the size the head is to be and the tone of its skin."""
    recipe = recipes.Recipe(name, seed, circumference, tone, inputs.sampler().identity(seed))
    path = recipes.write(recipe)
    print(f"Wrote {path.relative_to(TOOL_DIR)}: the head of seed {seed}, to be {circumference * 100:.1f} cm round")
    return 0


def check(
    path: Path,
    head: gnm.Head,
    rest: np.ndarray,
    joints: np.ndarray,
    faces: dict[str, np.ndarray],
    frame: sites.Frame,
    eyes: dict[str, dict[str, float]],
) -> list[str]:
    """Everything about the written file that is not as the model has it, or not as the head was measured."""
    document, binary = glb.read(path)
    failures: list[str] = []
    meshes = document.get("meshes", [])
    if len(meshes) != 1:
        return [f"the file holds {len(meshes)} meshes, not one"]
    primitives = meshes[0]["primitives"]
    materials = [document["materials"][one["material"]]["name"] for one in primitives]
    if sorted(materials) != sorted(gnm.PARTS):
        failures.append(f"the mesh is drawn in {materials}, not once in each of {gnm.PARTS}")
    names = meshes[0].get("extras", {}).get("targetNames", [])
    if list(names) != list(faces):
        failures.append(f"the morph targets are {names}, not {list(faces)}")

    parts = head.quad_parts()
    for primitive, material in zip(primitives, materials, strict=True):
        if material not in gnm.PARTS:
            continue
        wanted = np.unique(head.quads[parts == gnm.PARTS.index(material)])
        positions = glb.accessor(document, binary, primitive["attributes"]["POSITION"])
        # Each written vertex is one of the model's, though a seam in the texture may write one twice.
        source = _nearest(positions, rest[wanted])
        apart = float(np.abs(positions - rest[wanted][source]).max())
        if apart > CLOSE:
            failures.append(f"{material}: a vertex lies {apart * 1000:.4f} mm from where the model has it")
        if len(np.unique(source)) != len(wanted):
            failures.append(f"{material}: {len(wanted) - len(np.unique(source))} of the model's vertices were not written")
        targets = primitive.get("targets", [])
        if len(targets) != len(faces):
            failures.append(f"{material}: {len(targets)} morph targets, not {len(faces)}")
            continue
        for target, (name, offsets) in zip(targets, faces.items(), strict=True):
            moved = glb.accessor(document, binary, target["POSITION"])
            apart = float(np.abs(moved - offsets[wanted][source]).max())
            if apart > CLOSE:
                failures.append(f"{material}: the face {name} is off by {apart * 1000:.4f} mm")

    skins = document.get("skins", [])
    if len(skins) != 1:
        failures.append(f"the file holds {len(skins)} skins, not one")
    else:
        nodes = document["nodes"]
        found = [nodes[index]["name"] for index in skins[0]["joints"]]
        if found != list(head.joint_names):
            failures.append(f"the joints are {found}, not {list(head.joint_names)}")
        for index, name, place in zip(skins[0]["joints"], head.joint_names, joints, strict=False):
            turn = nodes[index].get("rotation", [0, 0, 0, 1])
            if max(abs(turn[0]), abs(turn[1]), abs(turn[2])) > 1e-6:
                failures.append(f"the joint {name} is turned at rest: {turn}")
            apart = float(np.abs(_world(nodes, index) - place).max())
            if apart > CLOSE:
                failures.append(f"the joint {name} lies {apart * 1000:.4f} mm from where the model has it")

    noted = [node["extras"]["frame"] for node in document["nodes"] if "frame" in node.get("extras", {})]
    if len(noted) != 1:
        failures.append(f"the file holds {len(noted)} frames of sites, not one")
    else:
        wanted = frame.notes()
        written = noted[0].get("sites", {})
        if set(written) != set(wanted["sites"]):
            failures.append(f"the file names {len(written)} sites, not the {len(wanted['sites'])} that were measured")
        else:
            apart = max(float(np.abs(np.asarray(written[name]) - place).max()) for name, place in frame.sites.items())
            if apart > CLOSE:
                failures.append(f"a site is written {apart * 1000:.4f} mm from where it was measured")
        for length in ("circumference", "nasionToInion", "earToEar"):
            if abs(noted[0].get(length, 0.0) - wanted[length]) > CLOSE:
                failures.append(f"the head's {length} is written as {noted[0].get(length)}, not {wanted[length]}")

    shapes = [node["extras"]["eyes"] for node in document["nodes"] if "eyes" in node.get("extras", {})]
    if len(shapes) != 1 or set(shapes[0]) != set(eyes):
        failures.append("the file does not hold the shape of each eye, once")
    else:
        for side, shape in eyes.items():
            apart = max(abs(shapes[0][side].get(key, 0.0) - value) for key, value in shape.items())
            if apart > CLOSE:
                failures.append(f"the {side} eye's shape is written {apart * 1000:.4f} mm from what was measured")

    # A file says where a head's sites are, how its eyes are shaped and what its faces are called, and nothing else of its own.
    stray = [key for node in document["nodes"] for key in node.get("extras", {}) if key not in ("frame", "eyes")]
    stray += [key for mesh in meshes for key in mesh.get("extras", {}) if key != "targetNames"]
    stray += [key for key in document.get("scenes", [{}])[0].get("extras", {})]
    if stray:
        failures.append(f"the file carries notes it should not: {sorted(set(stray))}")
    return failures


def _nearest(points: np.ndarray, among: np.ndarray) -> np.ndarray:
    """For each point, the place in `among` of the one nearest to it."""
    out = np.empty(len(points), dtype=np.int64)
    for start in range(0, len(points), 2048):
        chunk = points[start : start + 2048]
        out[start : start + 2048] = ((chunk[:, None, :] - among[None, :, :]) ** 2).sum(axis=2).argmin(axis=1)
    return out


def _world(nodes: list[dict], index: int) -> np.ndarray:
    """Where a node sits, counting the moves of the nodes above it. Nothing in this file is turned or scaled."""
    parents = {child: place for place, node in enumerate(nodes) for child in node.get("children", [])}
    at = np.zeros(3)
    while index is not None:
        at = at + np.asarray(nodes[index].get("translation", [0, 0, 0]), dtype=np.float64)
        index = parents.get(index)
    return at
