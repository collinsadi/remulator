"""The head spike: a head of the model, built in Blender with no window, written as glTF, and read back.

It shows the route from the model's file to a file the web can load: the mesh in its five parts,
a morph target for each face asked for, one skin of four joints, the head's own frame of electrode
sites, and nothing turned or moved on the way.
"""

import numpy as np

from . import glb, gnm, inputs, sites
from .paths import OUT_DIR, TOOL_DIR

# A few of the sampler's named faces, enough to see the eyes and the mouth move.
FACES = ("wink_left", "wink_right", "surprise", "happy", "squint")
# A written number may differ from the model's by this much: positions are kept as 32-bit numbers.
CLOSE = 2e-6


def run(seed: int | None = None) -> int:
    """Build the head, write it, and check what was written. Returns 0 if every check holds.

    With no seed it is the model's middle head. With one it is a head the sampler draws from that
    seed, steered evenly.
    """
    from .blender import export, scene
    from .blender.head import build

    head = inputs.head()
    sampler = inputs.sampler()
    identity = None if seed is None else sampler.identity(seed, np.full(sampler.traits, 1 / sampler.traits))
    rest = head.shape(identity)
    joints = head.joints_of(identity)
    faces = {name: head.expression_offsets(sampler.expression(name)) for name in FACES}
    frame = sites.measure(head, rest)

    scene.empty()
    # The mesh has a name of its own: "head" is one of its joints.
    body, rig = build(head, rest, joints, faces, "spike", {"frame": frame.notes()})
    path = export.gltf(OUT_DIR / "spike" / ("head.glb" if seed is None else f"head-{seed}.glb"), body, rig)
    print(f"Wrote {path.relative_to(TOOL_DIR)}, {path.stat().st_size / 1e6:.1f} MB")
    print(
        f"The head is {frame.circumference * 100:.1f} cm round, {frame.nasion_to_inion * 100:.1f} cm from nasion to inion"
        f" and {frame.ear_to_ear * 100:.1f} cm from ear to ear, with {len(frame.sites)} sites."
    )

    failures = check(path, head, rest, joints, faces, frame)
    for line in failures:
        print(f"FAIL  {line}")
    print("The file holds the head as the model gives it." if not failures else f"{len(failures)} checks failed.")
    return 0 if not failures else 1


def check(path, head: gnm.Head, rest: np.ndarray, joints: np.ndarray, faces: dict[str, np.ndarray], frame: sites.Frame) -> list[str]:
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
