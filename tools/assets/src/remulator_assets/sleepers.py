"""A whole sleeper, built in Blender with no window, written as glTF, and read back.

The head is the sleeper's head as `heads` builds it, with its faces, its sites and its skin. Under
it lies a body of the sleeper's sex, age and weight, as the engine's cast has them, in a top and
trousers. Head, hands, feet and cloth hang on one set of joints, and no joint is turned at rest.
"""

from pathlib import Path

import numpy as np

from . import bodies, cast, glb, heads, inputs, recipes, rig
from .paths import OUT_DIR, TOOL_DIR
from .skin import DULL

# What the cloth reflects of red, green and blue, in linear light: a washed blue top, and darker trousers.
CLOTH = {"top": (0.30, 0.36, 0.46), "trousers": (0.09, 0.11, 0.16)}
# A written number may differ from what was worked out by this much: positions are kept as 32-bit numbers.
CLOSE = 4e-6


def of(name: str) -> int:
    """Build a sleeper of the cast from its recipe, write it, and check what was written. Returns 0 if every check holds."""
    from .blender import body as in_blender
    from .blender import export, scene
    from .blender.head import on_joints
    from .blender.rig import joints_of

    recipe, who = recipes.load(name), cast.who(name)
    head, figure = inputs.head(), inputs.figure()
    one = heads.made(recipe.identity, recipe.circumference, skinned=True)
    sex = bodies.SEXES[who.sex]
    # A body made larger to suit its head weighs more for its height: the build is found for the body as it will stand.
    larger, _ = bodies.laid(head, one.rest, one.joints, figure, figure.shape(figure.build_for(sex, who.age, who.bmi)))
    build = figure.build_for(sex, who.age, who.bmi / larger)
    body = bodies.under(head, one.rest, one.joints, figure, figure.shape(build), rig.load(figure), inputs.garment(bodies.SUIT))
    path = OUT_DIR / "sleepers" / recipe.name / "sleeper.gltf"

    scene.empty()
    joints = joints_of(f"{name}-rig", body.joint_names, body.joint_parents, body.joints)
    top = on_joints(head, one.rest, one.faces, name, joints, body.joint_names, body.head_ties, one.notes)
    # The skin is painted while the head stands alone: cloth near it would count as shade.
    failures = heads.painted(name, one, top, recipe.skin, recipe.seed, path.parent)
    rest = [in_blender.skin(figure, body, f"{name}-body", joints, recipe.skin, DULL)]
    rest += [in_blender.cloth(piece, joints, body.joint_names, CLOTH[piece.name]) for piece in body.clothes]
    export.gltf(path, top, *rest, joints)

    beside = sorted(one for one in path.parent.iterdir() if one != path and (one.stem == path.stem or one.suffix == ".png"))
    size = sum(one.stat().st_size for one in (path, *beside))
    tall = figure.height(body.vertices)
    print(f"Wrote {path.relative_to(TOOL_DIR)} and {len(beside)} files beside it, {size / 1e6:.1f} MB in all")
    print(
        f"{name.capitalize()} stands {tall:.2f} m and weighs about {figure.volume(body.vertices) * 1000:.0f} kg"
        f" (a body mass index of {figure.bmi(body.vertices):.1f}), on {len(body.joint_names)} joints."
    )
    failures += heads.check(path, head, one.rest, body.joints, one.faces, one.frame, one.eyes, name, body.joint_names)
    failures += check(path, figure, body, name)
    for line in failures:
        print(f"FAIL  {line}")
    print("The file holds the sleeper as it was worked out." if not failures else f"{len(failures)} checks failed.")
    return 0 if not failures else 1


def check(path: Path, figure, body: bodies.Body, name: str) -> list[str]:
    """Everything about the body and the cloth in a written file that is not as they were worked out."""
    document, binary = glb.read(path)
    failures: list[str] = []
    meshes = {mesh["name"]: mesh for mesh in document.get("meshes", [])}
    drawn = np.unique(figure.quads[body.drawn])
    wanted = {f"{name}-body": (body.vertices[drawn], body.ties[drawn], "body")}
    wanted |= {piece.name: (piece.vertices, piece.ties, piece.name) for piece in body.clothes}
    if set(meshes) != {name, *wanted}:
        return [f"the file holds the meshes {sorted(meshes)}, not the head, the body and each piece of cloth"]
    skins = document.get("skins", [])
    order = [document["nodes"][index]["name"] for index in skins[0]["joints"]] if len(skins) == 1 else []
    for mesh, (vertices, ties, material) in wanted.items():
        primitives = meshes[mesh]["primitives"]
        if len(primitives) != 1 or document["materials"][primitives[0]["material"]]["name"] != material:
            failures.append(f"{mesh} is not drawn once, in {material}")
            continue
        held = primitives[0]["attributes"]
        positions = glb.accessor(document, binary, held["POSITION"])
        source = heads.nearest(positions, vertices)
        apart = float(np.abs(positions - vertices[source]).max())
        if apart > CLOSE:
            failures.append(f"{mesh}: a vertex lies {apart * 1000:.4f} mm from where it was worked out")
        if len(np.unique(source)) != len(vertices):
            failures.append(f"{mesh}: {len(vertices) - len(np.unique(source))} of its vertices were not written")
        if "JOINTS_0" not in held or "WEIGHTS_0" not in held or "JOINTS_1" in held:
            failures.append(f"{mesh} is not tied to the joints, or is tied to more than four at a vertex")
            continue
        # What ties each written vertex to the joints, set out as the build has it.
        written = np.zeros((len(positions), len(body.joint_names)))
        which = glb.accessor(document, binary, held["JOINTS_0"]).astype(np.int64)
        much = glb.accessor(document, binary, held["WEIGHTS_0"]).astype(np.float64)
        if order:
            places = np.array([body.joint_names.index(joint) for joint in order])
            for column in range(4):
                np.add.at(written, (np.arange(len(positions)), places[which[:, column]]), much[:, column])
            apart = float(np.abs(written - ties[source]).max())
            if apart > 1e-4:
                failures.append(f"{mesh}: a vertex is tied to a joint by {apart:.5f} more or less than was worked out")
    return failures
