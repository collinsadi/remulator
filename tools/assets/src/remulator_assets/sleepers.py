"""A whole sleeper, built in Blender with no window, written as glTF, and read back.

The head is the sleeper's head as `heads` builds it, with its faces, its sites and its skin. Under
it lies a body of the sleeper's sex, age and weight, as the engine's cast has them, in a top and
trousers. Head, hands, feet and cloth hang on one set of joints, and no joint is turned at rest.
"""

import json
from pathlib import Path

import numpy as np

from . import bedding, bodies, cast, glb, heads, inputs, limbs, png, poses, recipes, rig
from . import hair as hairs
from .expressions import normals
from .paths import OUT_DIR, TOOL_DIR, WORK_DIR

# What the cloth reflects of red, green and blue, in linear light: a top of a deep, greyed blue, and darker trousers.
# Neither is pale: under the one lamp of the fitting room pale cloth burns out, and it is the face that is to be looked at.
CLOTH = {"top": (0.085, 0.115, 0.175), "trousers": (0.03, 0.036, 0.052)}
# A written number may differ from what was worked out by this much: positions are kept as 32-bit numbers.
CLOSE = 4e-6


def worked_out(name: str) -> tuple[recipes.Recipe, heads.Made, bodies.Body]:
    """A sleeper of the cast as arrays: its recipe, its head, and the body under it."""
    recipe, who = recipes.load(name), cast.who(name)
    head, figure = inputs.head(), inputs.figure()
    one = heads.made(recipe.identity, recipe.circumference, True, recipe.hair, recipe.seed, who.age)
    sex = bodies.SEXES[who.sex]
    # A body made larger to suit its head weighs more for its height: the build is found for the body as it will stand.
    larger, _ = bodies.laid(head, one.rest, one.joints, figure, figure.shape(figure.build_for(sex, who.age, who.bmi)))
    build = figure.build_for(sex, who.age, who.bmi / larger)
    return recipe, one, bodies.under(head, one.rest, one.joints, figure, figure.shape(build), rig.load(figure), inputs.garment(bodies.SUIT))


def posed(one: heads.Made, body: bodies.Body, turns: np.ndarray) -> dict[str, np.ndarray]:
    """Every vertex that is drawn of a sleeper, as a pose leaves it: the head's, the body's, and each piece of cloth's."""
    drawn = np.unique(inputs.figure().quads[body.drawn])
    parts = {"head": (one.rest, body.head_ties), "body": (body.vertices[drawn], body.ties[drawn])}
    parts |= {piece.name: (piece.vertices, piece.ties) for piece in body.clothes}
    return {part: rig.posed(np.asarray(vertices, dtype=np.float64), ties, body.joints, body.joint_parents, turns) for part, (vertices, ties) in parts.items()}


# The joints a trunk goes with, and those a hand goes with.
_TRUNK = ("root", "spine", "neck", "clavicle", "shoulder", "pelvis")
_HAND = ("wrist", "metacarpal", "finger")


def lying(one: heads.Made, body: bodies.Body, told: dict[str, dict[str, object]], name: str) -> dict[str, np.ndarray]:
    """Every vertex that is drawn of a sleeper, in one of its poses and set down as the pose says: by part."""
    turns = np.zeros((len(body.joint_names), 3))
    for joint, turn in told[name]["turns"].items():
        turns[body.joint_names.index(joint)] = turn
    return {part: points + np.asarray(told[name]["move"]) for part, points in posed(one, body, turns).items()}


def all_over(body: bodies.Body, parts: dict[str, np.ndarray]) -> np.ndarray:
    """Points all over a posed sleeper's surface, close enough together to lay bedding on. (N, 3)."""
    figure = inputs.figure()
    drawn, compact = np.unique(figure.quads[body.drawn], return_inverse=True)
    points = [parts["head"], bedding.spread(parts["body"], compact.reshape(-1, 4), 3)]
    points += [bedding.spread(parts[piece.name], piece.quads, 6) for piece in body.clothes]
    return np.concatenate(points)


def poses_of(one: heads.Made, body: bodies.Body) -> dict[str, dict[str, object]]:
    """The poses a sleeper is seen in, for this sleeper: what each joint is turned by, and the move that sets the sleeper down."""
    names = body.joint_names
    drawn = np.unique(inputs.figure().quads[body.drawn])
    cloth = {piece.name: piece for piece in body.clothes}
    # The top without its sleeves: what a hand laid on the belly lies on, and with the trousers what a lying sleeper lies on.
    trunk = cloth["top"].ties[:, [place for place, name in enumerate(names) if name.startswith(_TRUNK)]].sum(axis=1) > 0.6

    def hand(side: str) -> tuple[np.ndarray, np.ndarray]:
        of_hand = [place for place, name in enumerate(names) if name.startswith(_HAND) and name.endswith(f"_{side}")]
        held = body.ties[drawn][:, of_hand].sum(axis=1) > 0.5
        return body.vertices[drawn][held], body.ties[drawn][held]

    told: dict[str, dict[str, object]] = {}
    for name, pose in poses.POSES.items():
        turns = poses.turns_of(pose, names, body.joint_parents, body.joints)
        parts = posed(one, body, turns)
        lying = pose.rests_by != "root"
        level = min(parts["top"][trunk][:, 1].min(), parts["trousers"][:, 1].min())
        under = {"top": parts["top"][trunk], "trousers": parts["trousers"]}
        # Where the bed is: a hand moves neither the trunk nor the joint the sleeper is set down by.
        turn, move = rig.turned(body.joints, body.joint_parents, turns)
        by = names.index(pose.rests_by)
        onto_bed = poses.set_down(level, turn[by] @ body.joints[by] + move[by])
        for side, onto in pose.hands.items():
            rest, ties = hand(side)

            def above(tried: np.ndarray, rest: np.ndarray = rest, ties: np.ndarray = ties, onto: str = onto, onto_bed: np.ndarray = onto_bed) -> float:
                """How far the lowest point of the hand is above what it rests on."""
                points = rig.posed(rest, ties, body.joints, body.joint_parents, tried)
                if onto == "bed":
                    return float(points[:, 1].min() - level)
                if onto == "pillow":
                    # A hand sinks a little into a pillow. Off the pillow it comes down to the bed.
                    on_bed = points + onto_bed
                    return float((on_bed[:, 1] - np.maximum(bedding.stands(on_bed[:, 0], on_bed[:, 2]) - poses.SINKS, 0.0)).min())
                cloth_under = under[onto]
                near = ((points[:, None, [0, 2]] - cloth_under[None, :, [0, 2]]) ** 2).sum(axis=2) < poses.UNDER**2
                tops = np.where(near, cloth_under[None, :, 1], -np.inf).max(axis=1)
                return float((points[:, 1] - tops).min())

            turns = poses.settled(turns, names, body.joint_parents, body.joints, side, above)
        parts = posed(one, body, turns)
        turn, move = rig.turned(body.joints, body.joint_parents, turns)
        by = names.index(pose.rests_by)
        # One who lies, lies on the trunk and the legs. One who sits has the feet on the floor.
        down = poses.set_down(level if lying else min(part[:, 1].min() for part in parts.values()), turn[by] @ body.joints[by] + move[by])
        told[name] = {
            "about": pose.about,
            "turns": {joint: [round(float(one), 6) for one in turns[place]] for place, joint in enumerate(names) if np.any(turns[place])},
            "move": [round(float(one), 6) for one in down],
        }
        if not lying:
            # One who sits, sits on something: how high its top is above the floor, from the underside of the thighs.
            seated = parts["trousers"] + down
            told[name]["seat"] = round(float(seated[np.abs(seated[:, 2]) < 0.12][:, 1].min()), 4)
    return told


# The ways a sleeper lies, in the order a bed's sheets are built in: the first is how they are made, the rest are shapes they can take.
LYING = ("back", "left", "right", "front")
# The name of the picture, beside a bed's file, of how open one of its things is to the light from all round.
SHADE = "{}-shade.png"


def bed_of(seed: int, one: heads.Made, body: bodies.Body, told: dict[str, dict[str, object]]) -> dict[str, dict[str, bedding.Sheet]]:
    """A sleeper's pillow and duvet for each way of lying: by the name of the thing, then by the pose."""
    over = {name: all_over(body, lying(one, body, told, name)) for name in LYING}
    return {
        "pillow": {name: bedding.pillow(points) for name, points in over.items()},
        "duvet": {name: bedding.duvet(points, seed) for name, points in over.items()},
    }


def write_bed(name: str, seed: int, one: heads.Made, body: bodies.Body, told: dict[str, dict[str, object]]) -> Path:
    """Build a sleeper's bed in Blender and write it beside the sleeper's file. Blender's scene is emptied first."""
    from .blender import bed as in_blender
    from .blender import export, scene

    sheets = bed_of(seed, one, body, told)
    # How open each point of the bed is to the light from all round, as a picture beside the file for each of its three things.
    pictures = bedding.shades({pose: all_over(body, lying(one, body, told, pose)) for pose in LYING}, sheets)
    folder = OUT_DIR / "sleepers" / name
    for thing, picture in pictures.items():
        png.write(folder / SHADE.format(thing), picture)
    scene.empty()
    made = [in_blender.mattress(SHADE.format("mattress")), *(in_blender.laid(thing, by_pose, SHADE.format(thing)) for thing, by_pose in sheets.items())]
    path = export.gltf(folder / "bed.gltf", *made)
    failures = check_bed(path, sheets)
    for line in failures:
        print(f"FAIL  {line}")
    if failures:
        raise ValueError(f"the bed written for {name} is not the bed that was worked out")
    return path


def check_bed(path: Path, sheets: dict[str, dict[str, bedding.Sheet]]) -> list[str]:
    """Everything about a written bed that is not as it was worked out."""
    document, binary = glb.read(path)
    failures: list[str] = []
    meshes = {mesh["name"]: mesh for mesh in document.get("meshes", [])}
    if set(meshes) != {"mattress", *sheets}:
        return [f"the bed's file holds {sorted(meshes)}, not a mattress and {sorted(sheets)}"]
    # Each thing names its picture, and the picture is there, with a tile for each way of lying.
    noted = {node["name"]: node.get("extras", {}) for node in document.get("nodes", [])}
    tall = {"mattress": len(bedding._grid(bedding.MATTRESS[2], bedding.MATTRESS[3], bedding.SEEN_CELL))}
    tall |= {thing: next(iter(by_pose.values())).points.shape[0] for thing, by_pose in sheets.items()}
    for thing, rows in tall.items():
        picture = path.parent / str(noted.get(thing, {}).get("shade", ""))
        if not picture.is_file() or png.read(picture).shape[0] != rows * len(LYING):
            failures.append(f"the {thing} has no picture of how open it is to the light, or not one with a tile for each of {LYING}")
    left, right, head, foot = bedding.MATTRESS
    block = glb.accessor(document, binary, meshes["mattress"]["primitives"][0]["attributes"]["POSITION"])
    reach = np.array([[left, -bedding.DEEP, head], [right, 0.0, foot]])
    if float(np.abs(np.stack([block.min(axis=0), block.max(axis=0)]) - reach).max()) > CLOSE:
        failures.append("the mattress is not written where a lying sleeper is set down")
    for thing, by_pose in sheets.items():
        mesh = meshes[thing]
        poses_named = list(by_pose)
        if mesh.get("extras", {}).get("targetNames", []) != poses_named[1:] or any(mesh.get("weights", [])):
            failures.append(f"the {thing} is not written with a shape for each of {poses_named[1:]}, all at rest")
            continue
        primitive = mesh["primitives"][0]
        positions = glb.accessor(document, binary, primitive["attributes"]["POSITION"])
        first = by_pose[poses_named[0]].vertices()
        source = heads.nearest(positions, first)
        if float(np.abs(positions - first[source]).max()) > CLOSE or len(np.unique(source)) != len(first):
            failures.append(f"the {thing} is not written where it was worked out")
        for target, pose in zip(primitive.get("targets", []), poses_named[1:], strict=True):
            moved = glb.accessor(document, binary, target["POSITION"])
            apart = float(np.abs(moved - (by_pose[pose].vertices() - first)[source]).max())
            if apart > CLOSE:
                failures.append(f"the {thing} for lying on the {pose} is off by {apart * 1000:.4f} mm")
    return failures


def only_bed(name: str) -> int:
    """Work a sleeper's bed out again and write it beside the sleeper's file, without building anything else."""
    recipe, one, body = worked_out(name)
    path = write_bed(recipe.name, recipe.seed, one, body, poses_of(one, body))
    print(f"Wrote {path.relative_to(TOOL_DIR)}: a mattress, and a pillow and a duvet for lying on the {', the '.join(LYING)}")
    return 0


def write_poses(name: str, one: heads.Made, body: bodies.Body) -> Path:
    path = OUT_DIR / "sleepers" / name / "poses.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(poses_of(one, body), indent=1) + "\n", encoding="utf-8")
    return path


def only_poses(name: str) -> int:
    """Work a sleeper's poses out again and write them beside the sleeper's file, without building anything else."""
    recipe, one, body = worked_out(name)
    path = write_poses(recipe.name, one, body)
    print(f"Wrote {path.relative_to(TOOL_DIR)}: {', '.join(poses.POSES)}")
    return 0


def of(name: str) -> int:
    """Build a sleeper of the cast from its recipe, write it, and check what was written. Returns 0 if every check holds."""
    from .blender import body as in_blender
    from .blender import export, scene
    from .blender.head import on_joints
    from .blender.rig import joints_of

    recipe, one, body = worked_out(name)
    head, figure = inputs.head(), inputs.figure()
    path = OUT_DIR / "sleepers" / recipe.name / "sleeper.gltf"

    scene.empty()
    joints = joints_of(f"{name}-rig", body.joint_names, body.joint_parents, body.joints)
    top = on_joints(head, one.rest, one.faces, name, joints, body.joint_names, body.head_ties, one.notes, one.lashes)
    # The skin is painted while the head stands alone: cloth near it would count as shade.
    # How old the sleeper is and of which sex is the engine's to say: the skin shows the one, and the brows the other.
    sleeper = cast.who(name)
    failures = heads.painted(
        name, one, top, recipe.skin, recipe.seed, path.parent, sleeper.age, hairs.BROW_FULL[sleeper.sex]
    )
    # The hands and the feet are painted by the head's rule, in its tone.
    painted = limbs.skin_of(figure, body, recipe.skin, recipe.seed)
    work = WORK_DIR / name / "skin"
    open_ = np.full_like(painted.roughness, 255)
    pictures = {
        "colour": png.write(work / "body.png", painted.colour),
        "orm": png.write(work / "body-orm.png", np.dstack([open_, painted.roughness, np.zeros_like(open_)])),
    }
    rest = [in_blender.skin(figure, body, f"{name}-body", joints, painted, pictures)]
    bib = head.within("skin") & (np.asarray(head.weights[0]) >= 0.5)
    under = (np.asarray(one.rest, dtype=np.float64)[bib], normals(head, one.rest)[bib])
    rest += [in_blender.cloth(piece, joints, body.joint_names, CLOTH[piece.name], under) for piece in body.clothes]
    export.gltf(path, top, *rest, joints)
    write_poses(recipe.name, one, body)

    beside = sorted(one for one in path.parent.iterdir() if one != path and (one.stem == path.stem or one.suffix == ".png"))
    size = sum(one.stat().st_size for one in (path, *beside))
    tall = figure.height(body.vertices)
    print(f"Wrote {path.relative_to(TOOL_DIR)} and {len(beside)} files beside it, {size / 1e6:.1f} MB in all")
    print(
        f"{name.capitalize()} stands {tall:.2f} m and weighs about {figure.volume(body.vertices) * 1000:.0f} kg"
        f" (a body mass index of {figure.bmi(body.vertices):.1f}), on {len(body.joint_names)} joints."
    )
    failures += heads.check(path, head, one.rest, body.joints, one.faces, one.frame, one.eyes, name, body.joint_names, one.lashes)
    failures += check(path, figure, body, name, one.rest)
    # The bed is built last: Blender's scene is emptied for it.
    write_bed(recipe.name, recipe.seed, one, body, poses_of(one, body))
    heads.tidy(path.parent)
    for line in failures:
        print(f"FAIL  {line}")
    print("The file holds the sleeper as it was worked out." if not failures else f"{len(failures)} checks failed.")
    return 0 if not failures else 1


def check(path: Path, figure, body: bodies.Body, name: str, rest: np.ndarray) -> list[str]:
    """Everything about the body and the cloth in a written file that is not as they were worked out.

    The hands and feet are written vertex for vertex. The cloth is written finer than it was
    worked out, and smoothed: it is held to lying where the worked-out cloth lies, to being
    tied to the joints, and to standing clear of the head model's skin. `rest` is the head at rest.
    """
    document, binary = glb.read(path)
    failures: list[str] = []
    meshes = {mesh["name"]: mesh for mesh in document.get("meshes", [])}
    drawn = np.unique(figure.quads[body.drawn])
    wanted = {f"{name}-body": (body.vertices[drawn], body.ties[drawn], "body", True)}
    wanted |= {piece.name: (piece.vertices, piece.ties, piece.name, False) for piece in body.clothes}
    if set(meshes) != {name, *wanted}:
        return [f"the file holds the meshes {sorted(meshes)}, not the head, the body and each piece of cloth"]
    skins = document.get("skins", [])
    order = [document["nodes"][index]["name"] for index in skins[0]["joints"]] if len(skins) == 1 else []
    head = inputs.head()
    bib = head.within("skin") & (np.asarray(head.weights[0]) >= 0.5)
    outward = normals(head, rest)
    for mesh, (vertices, ties, material, exact) in wanted.items():
        primitives = meshes[mesh]["primitives"]
        if len(primitives) != 1 or document["materials"][primitives[0]["material"]]["name"] != material:
            failures.append(f"{mesh} is not drawn once, in {material}")
            continue
        held = primitives[0]["attributes"]
        positions = glb.accessor(document, binary, held["POSITION"])
        source = heads.nearest(positions, vertices)
        apart = float(np.linalg.norm(positions - vertices[source], axis=1).max())
        if exact and apart > CLOSE:
            failures.append(f"{mesh}: a vertex lies {apart * 1000:.4f} mm from where it was worked out")
        if exact and len(np.unique(source)) != len(vertices):
            failures.append(f"{mesh}: {len(vertices) - len(np.unique(source))} of its vertices were not written")
        if not exact:
            # Made finer, a piece of cloth has about four times the vertices, each within a quad's reach of one it was worked out with.
            if not 3.5 * len(vertices) < len(np.unique(positions, axis=0)) < 6 * len(vertices):
                failures.append(f"{mesh} was written with {len(positions)} vertices for the {len(vertices)} it was worked out with")
            if apart > 0.06:
                failures.append(f"{mesh}: a vertex lies {apart * 100:.1f} cm from the cloth as it was worked out")
            places, far = bodies.nearest(positions, rest[bib])
            stands = np.einsum("nd,nd->n", positions - rest[bib][places[:, 0]], outward[bib][places[:, 0]])
            near = far[:, 0] < bodies.NEAR
            if near.any() and stands[near].min() < bodies.CLEAR / 2:
                failures.append(f"{mesh} comes within {stands[near].min() * 1000:.1f} mm of the skin of the head model")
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
            if abs(written.sum(axis=1) - 1.0).max() > 1e-4:
                failures.append(f"{mesh}: what ties a vertex to the joints does not add up to one")
            apart = float(np.abs(written - ties[source]).max())
            if exact and apart > 1e-4:
                failures.append(f"{mesh}: a vertex is tied to a joint by {apart:.5f} more or less than was worked out")
    return failures
