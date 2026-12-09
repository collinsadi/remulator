"""A head of the model, built in Blender with no window, written as glTF, and read back.

The mesh in its five parts, a morph target for each face a sleeper makes, one skin of four joints,
the head's own frame of electrode sites, and nothing turned or moved on the way from the model's
file to the file the web loads. The head may be the model's middle one, the one a seed gives, or a
sleeper's: the numbers of its recipe, brought to the size the recipe names.
"""

import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import cast, expressions, eyeball, glb, gnm, inputs, png, recipes, sites, uvspace
from . import hair as hairs
from . import lashes as lash
from . import skin as skins
from .paths import OUT_DIR, TOOL_DIR, WORK_DIR

# A written number may differ from the model's by this much: positions are kept as 32-bit numbers.
CLOSE = 2e-6
# How many texels a side the pictures of a skin are, and the picture of an eye.
SKIN_SIZE = 2048
EYE_SIZE = 1024
# And the picture of where hair grows, on the skin's square.
HAIR_SIZE = 1024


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
    # How old the sleeper is, is the engine's to say: the skin shows it.
    return build(recipe.name, recipe.identity, path, recipe.circumference, recipe.skin, recipe.seed, recipe.hair, cast.who(recipe.name).age)


@dataclass(frozen=True)
class Made:
    """A head worked out and not yet built: its shape at rest, its joints, its faces and what was measured on it."""

    rest: np.ndarray  # (V, 3)
    joints: np.ndarray  # (4, 3)
    faces: dict[str, np.ndarray]  # each (V, 3), from rest
    frame: sites.Frame
    eyes: dict[str, dict[str, float]]
    notes: dict[str, object]  # what the file says of the head beyond its mesh
    lashes: lash.Fringe


def made(
    identity: np.ndarray | None,
    circumference: float | None = None,
    skinned: bool = False,
    hair: tuple[float, float, float] | None = None,
    seed: int = 0,
    age: float | None = None,
) -> Made:
    """Work a head out from its numbers.

    With a `circumference` it is made larger or smaller, evenly, until it is that far round. A
    head that is to be `skinned` says which pictures lie beside it, and one with `hair` of a
    colour says where hair grows on it, its hairline wandering as `seed` decides. A skin of an
    `age` that shows has one picture more: the relief of its lines.
    """
    head = inputs.head()
    rest = head.shape(identity)
    joints = head.joints_of(identity)
    faces = expressions.faces(head, rest, joints, inputs.sampler())
    frame = sites.measure(head, rest)
    if circumference is not None:
        by = circumference / frame.circumference
        rest, joints = rest * by, joints * by
        faces = {face: offsets * by for face, offsets in faces.items()}
        # Measured again at its new size: an electrode is as wide on a large head as on a small one,
        # so the sites behind the ears do not simply move out with the rest.
        frame = sites.measure(head, rest)
    eyes = {eye.side: expressions.eye_shape(rest, joints, eye) for eye in expressions.eyes(head)}
    notes: dict[str, object] = {"frame": frame.notes(), "eyes": eyes}
    if skinned:
        # Two pictures go out beside the head that glTF has no place for. The head says what they are called.
        beside: dict[str, object] = {"flush": "flush.png", "thickness": "thickness.png"}
        if skins.years_shown(age) > 0:
            # A third, for a skin that shows its years: how deep its lines are, and how deep the deepest the picture can hold is, in metres.
            beside |= {"relief": "relief.png", "reliefDeep": skins.RELIEF}
        notes["skin"] = beside
    if hair is not None:
        # Where hair grows is a picture beside the head. What colour it is, and how much of a full head of it grows at each site, are said here.
        notes["hair"] = {"grows": "hair.png", "colour": [float(one) for one in hair], "at": hairs.at_sites(frame, seed)}
    return Made(rest, joints, faces, frame, eyes, notes, lash.of(head, rest, joints, faces))


def painted(
    name: str,
    one: Made,
    body: object,
    tone: tuple[float, float, float],
    seed: int,
    folder: Path,
    age: float | None = None,
    brow: float = 1.0,
) -> list[str]:
    """Give a head that stands in Blender its skin and its eyes, of a tone, mottled as a seed decides and lined as an age does.

    `brow` is how thick its brows are against the thickest.

    The pictures the file names are written where the exporter takes them from, and those it
    has no place for into `folder`, beside where the file will be. Returns what is wrong with
    them, if anything is. Nothing but the head may stand in the scene: how open the skin is to
    the light is worked out from what is there.
    """
    from .blender import bake
    from .blender.head import dress

    head = inputs.head()
    layout = uvspace.skin_layout(head, SKIN_SIZE)
    skin = skins.skin_of(head, one.rest, layout, tone, seed, age)
    # How open each texel is to the light about it, from the head as it now stands in Blender.
    shut_in = bake.open_to_the_sky(body, "skin", SKIN_SIZE)
    opened = np.round(np.clip(layout.spread(np.where(layout.covered, shut_in, 0.0)), 0, 1) * 255).astype(np.uint8)
    work = WORK_DIR / name / "skin"
    dress(
        body,
        {
            "colour": png.write(work / "colour.png", skin.colour),
            "orm": png.write(work / "orm.png", np.dstack([opened, skin.roughness, np.zeros_like(opened)])),
            "eye": png.write(work / "eye.png", eyeball.picture(head, one.rest, one.joints, eyeball.eye_layout(head, EYE_SIZE), seed)),
        },
        head,
    )
    folder.mkdir(parents=True, exist_ok=True)
    for kind in ("flush", "thickness"):
        png.write(folder / f"{kind}.png", getattr(skin, kind))
    if skin.relief is not None:
        png.write(folder / "relief.png", skin.relief)
    if "hair" in one.notes:
        png.write(
            folder / "hair.png",
            hairs.picture(head, one.rest, one.joints, one.frame, uvspace.skin_layout(head, HAIR_SIZE), seed, brow),
        )
    return _unlikely(head, layout, shut_in)


def tidy(folder: Path) -> None:
    """Take away the pictures in a folder that no file in it names.

    A sleeper's folder is the sleeper's alone: a picture left in it by an earlier build, which
    nothing asks for any more, is not left to be served.
    """
    named: set[str] = set()
    for file in folder.glob("*.gltf"):
        named |= set(re.findall(r'"([\w.-]+\.png)"', file.read_text(encoding="utf-8")))
    for picture in folder.glob("*.png"):
        if picture.name not in named:
            picture.unlink()


def build(
    name: str,
    identity: np.ndarray | None,
    path: Path,
    circumference: float | None = None,
    tone: tuple[float, float, float] | None = None,
    seed: int = 0,
    hair: tuple[float, float, float] | None = None,
    age: float | None = None,
) -> int:
    """Build a head, write it, and check what was written. Returns 0 if every check holds.

    `name` is the mesh's, and must not be the name of a joint. With a `circumference` the head
    is made larger or smaller, evenly, until it is that far round. With a `tone` the head is
    given a skin of that tone, mottled as `seed` decides, and with a colour of `hair` a
    picture of where hair grows on it. Without them it is left plain.
    """
    from .blender import export, scene
    from .blender.head import build as in_blender

    head = inputs.head()
    one = made(identity, circumference, tone is not None, hair if tone is not None else None, seed, age)
    rest, joints, faces, frame, eyes = one.rest, one.joints, one.faces, one.frame, one.eyes

    scene.empty()
    body, rig = in_blender(head, rest, joints, faces, name, one.notes, one.lashes)
    failures: list[str] = []
    if tone is not None:
        failures += painted(name, one, body, tone, seed, path.parent, age)
    export.gltf(path, body, rig)
    tidy(path.parent)
    beside = sorted(one for one in path.parent.iterdir() if one != path and (one.stem == path.stem or one.suffix == ".png"))
    size = sum(one.stat().st_size for one in (path, *beside))
    print(f"Wrote {path.relative_to(TOOL_DIR)} and {len(beside)} files beside it, {size / 1e6:.1f} MB in all")
    print(
        f"The head is {frame.circumference * 100:.1f} cm round, {frame.nasion_to_inion * 100:.1f} cm from nasion to inion"
        f" and {frame.ear_to_ear * 100:.1f} cm from ear to ear, with {len(frame.sites)} sites."
    )

    failures += check(path, head, rest, joints, faces, frame, eyes, lashes=one.lashes)
    document = glb.read(path)[0]
    skin_material = next(one for one in document["materials"] if one["name"] == "skin")
    held = skin_material.get("pbrMetallicRoughness", {})
    if (tone is not None) != ("baseColorTexture" in held):
        failures.append("the skin has pictures where it should have none, or none where it should have them")
    if tone is not None:
        three = [held.get("metallicRoughnessTexture", {}).get("index"), skin_material.get("occlusionTexture", {}).get("index")]
        if three[0] is None or three[0] != three[1]:
            failures.append("how dull the skin is and how open it is to the light are not one picture in the file")
        named = [image.get("uri") for image in document.get("images", [])]
        if sorted(named) != ["colour.png", "eye.png", "orm.png"]:
            failures.append(f"the head's pictures are {named}, not colour.png, eye.png and orm.png beside it")
    for line in failures:
        print(f"FAIL  {line}")
    print("The file holds the head as the model gives it." if not failures else f"{len(failures)} checks failed.")
    return 0 if not failures else 1


def _unlikely(head: gnm.Head, layout: uvspace.Layout, shut_in: np.ndarray) -> list[str]:
    """What is wrong with a picture of how open the skin is to the light, if anything is."""

    def over(*names: str) -> float:
        share = np.zeros(len(head.vertices))
        for name in names:
            share = np.maximum(share, head.group(name))
        return float(shut_in[(layout.of(share.astype(np.float64)) > 0.9) & layout.covered].mean())

    wrong = []
    if over("forehead_region") < 0.95:
        wrong.append(f"the forehead is in the open, and the bake has it {over('forehead_region'):.2f} open")
    if over("mouth_sock") > 0.4 or over("eye_sockets") > 0.4:
        wrong.append("the lining of the mouth and of the lids is shut in, and the bake has it in the open")
    if not over("forehead_region") > over("ears") > over("mouth_sock"):
        wrong.append("an ear should be less open than the forehead and more than the inside of the mouth")
    return wrong


def keep(name: str, seed: int, circumference: float, tone: tuple[float, float, float], hair: tuple[float, float, float]) -> int:
    """Write a sleeper's recipe: the numbers the seed gives, the seed, the size the head is to be, the tone of its skin and the colour of its hair."""
    recipe = recipes.Recipe(name, seed, circumference, tone, hair, inputs.sampler().identity(seed))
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
    among: str | None = None,
    joint_names: tuple[str, ...] | None = None,
    lashes: lash.Fringe | None = None,
) -> list[str]:
    """Everything about the written file that is not as the model has it, or not as the head was measured.

    A file holds a head alone, on the head model's own joints. Or, with `among`, it holds a
    whole sleeper: the head is then the mesh of that name among others, and `joints` and
    `joint_names` are the sleeper's.
    """
    document, binary = glb.read(path)
    failures: list[str] = []
    meshes = [mesh for mesh in document.get("meshes", []) if among is None or mesh.get("name") == among]
    if len(meshes) != 1:
        return [f"the file holds {len(meshes)} meshes of a head, not one"]
    joint_names = joint_names or head.joint_names
    primitives = meshes[0]["primitives"]
    materials = [document["materials"][one["material"]]["name"] for one in primitives]
    parts = (*gnm.PARTS, "lashes") if lashes is not None else gnm.PARTS
    if sorted(materials) != sorted(parts):
        failures.append(f"the mesh is drawn in {materials}, not once in each of {parts}")
    names = meshes[0].get("extras", {}).get("targetNames", [])
    if list(names) != list(faces):
        failures.append(f"the morph targets are {names}, not {list(faces)}")
    if any(meshes[0].get("weights", [])):
        failures.append(f"the head is written making faces at rest: {meshes[0]['weights']}")

    parts = head.quad_parts()
    # The lashes are checked as the model's own parts are: as vertices at rest, and what each face does to them.
    if lashes is not None:
        rest = np.concatenate([rest, lashes.vertices])
        faces = {name: np.concatenate([offsets, lashes.faces[name]]) for name, offsets in faces.items()}
    for primitive, material in zip(primitives, materials, strict=True):
        if material == "lashes" and lashes is not None:
            wanted = np.arange(len(rest) - len(lashes.vertices), len(rest))
        elif material in gnm.PARTS:
            wanted = np.unique(head.quads[parts == gnm.PARTS.index(material)])
        else:
            continue
        positions = glb.accessor(document, binary, primitive["attributes"]["POSITION"])
        # Each written vertex is one of the model's, though a seam in the texture may write one twice.
        source = nearest(positions, rest[wanted])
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
        if found != list(joint_names):
            failures.append(f"the joints are {found}, not {list(joint_names)}")
        for index, name, place in zip(skins[0]["joints"], joint_names, joints, strict=False):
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

    # A file says where a head's sites are, how its eyes are shaped, what its faces are called and which pictures
    # lie beside it, and nothing else of its own.
    grown = [node["extras"]["hair"] for node in document["nodes"] if "hair" in node.get("extras", {})]
    if len(grown) > 1 or (grown and (set(grown[0]) != {"grows", "colour", "at"} or set(grown[0]["at"]) != set(frame.sites))):
        failures.append("the file does not say where hair grows as a picture, a colour and a number for each site, once")
    stray = [key for node in document["nodes"] for key in node.get("extras", {}) if key not in ("frame", "eyes", "skin", "hair")]
    stray += [key for mesh in meshes for key in mesh.get("extras", {}) if key != "targetNames"]
    stray += [key for key in document.get("scenes", [{}])[0].get("extras", {})]
    if stray:
        failures.append(f"the file carries notes it should not: {sorted(set(stray))}")
    return failures


def nearest(points: np.ndarray, among: np.ndarray) -> np.ndarray:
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
